import { getSql, json, methodNotAllowed, requireAdmin } from '../../lib/shared.js';
import { ensureLookbook, validatedLookbookImage, widenLookbookPrices } from '../../lib/nail-lookbook.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validId = value => typeof value === 'string' && uuid.test(value);
const field = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const notFound = () => json({ error: 'This collection or photo is no longer available.' }, 404);
const invalid = error => json({ error }, 400);
const saved = row => row ? json({ ok: true }) : notFound();

async function listCollections(sql, owner) {
  return sql`SELECT c.id, c.name, c.price, c.description, c.published,
    (SELECT count(*)::integer FROM nail_lookbook_images i WHERE i.collection_id=c.id AND (${owner} OR i.published)) AS count,
    cover.id AS "coverId", cover.alt AS "coverAlt", cover.name AS "coverName", cover.version AS "coverVersion"
    FROM nail_lookbook_collections c LEFT JOIN LATERAL (
      SELECT i.id, i.alt, i.name, i.version FROM nail_lookbook_images i WHERE i.collection_id=c.id AND (${owner} OR i.published)
      ORDER BY (i.id IS DISTINCT FROM c.cover_id), i.sort_order, i.id LIMIT 1
    ) cover ON true WHERE ${owner} OR (c.published AND cover.id IS NOT NULL) ORDER BY c.sort_order, c.id`;
}

async function readImage(sql, request, id, owner, full) {
  if (!validId(id)) return notFound();
  const variant = full ? 'full' : 'thumb';
  const validator = new RegExp(`^(?:W/)?"([a-f0-9-]{36})-${variant}"$`, 'i');
  const versions = (request.headers.get('If-None-Match') || '').split(',')
    .map(tag => validator.exec(tag.trim())?.[1]).filter(validId);
  const [photo] = await sql`SELECT i.version, CASE WHEN NOT ${owner} AND i.version=ANY(${versions}::uuid[]) THEN NULL
    WHEN ${full} THEN i.image_data ELSE i.thumbnail_data END AS data
    FROM nail_lookbook_images i JOIN nail_lookbook_collections c ON c.id=i.collection_id
    WHERE i.id=${id}::uuid AND (${owner} OR (i.published AND c.published))`;
  if (!photo) return notFound();
  const headers = new Headers({ 'Cache-Control': owner ? 'no-store' : 'private, no-cache', 'X-Content-Type-Options': 'nosniff' });
  if (!owner) headers.set('ETag', `"${photo.version}-${variant}"`);
  if (!photo.data) return new Response(null, { status: 304, headers });
  const [type, data] = photo.data.split(',');
  headers.set('Content-Type', type.slice(5, -7));
  return new Response(Uint8Array.from(atob(data), byte => byte.charCodeAt(0)), { headers });
}

async function readLookbook(sql, request, params, owner) {
  if (params.has('image')) return readImage(sql, request, params.get('image'), owner, params.get('size') === 'full');
  if (!params.has('collection')) {
    try {
      return json(await listCollections(sql, owner));
    } catch (error) {
      if (error?.code !== '42P01') throw error;
      if (!owner) return json([]);
      await ensureLookbook(sql);
      return json(await listCollections(sql, owner));
    }
  }
  const id = params.get('collection');
  const offset = Number(params.get('offset') ?? 0);
  if (!validId(id)) return notFound();
  if (!Number.isSafeInteger(offset) || offset < 0) return invalid('Invalid photo page.');
  const [collection] = await sql`SELECT id FROM nail_lookbook_collections WHERE id=${id}::uuid AND (${owner} OR published)`;
  if (!collection) return notFound();
  const rows = await sql`SELECT i.id, i.name, i.description, i.alt, i.published FROM nail_lookbook_images i
    JOIN nail_lookbook_collections c ON c.id=i.collection_id WHERE i.collection_id=${id}::uuid
      AND (${owner} OR (c.published AND i.published)) ORDER BY i.sort_order, i.id LIMIT 25 OFFSET ${offset}`;
  return json({ photos: rows.slice(0, 24), more: rows.length > 24 });
}

async function saveCollection(sql, body) {
  const { id, price, published } = body;
  const name = field(body.name, 80);
  const description = field(body.description, 500);
  if (!name || !Number.isInteger(price) || price < 1 || price > 2_147_483_647 || typeof published !== 'boolean') {
    return invalid('Enter a collection name and a whole-peso price.');
  }
  if (id != null && !validId(id)) return invalid('Invalid collection.');
  const write = () => id == null
    ? sql`INSERT INTO nail_lookbook_collections (name, price, description, published)
        VALUES (${name}, ${price}, ${description}, ${published}) RETURNING id`
    : sql`UPDATE nail_lookbook_collections SET name=${name}, price=${price}, description=${description},
        published=${published}, updated_at=now() WHERE id=${id}::uuid RETURNING id`;
  let rows;
  try {
    rows = await write();
  } catch (error) {
    if (error?.code !== '23514' || price <= 1_000_000) throw error;
    await widenLookbookPrices(sql);
    rows = await write();
  }
  return id == null ? json(rows[0], 201) : saved(rows[0]);
}

async function savePhoto(sql, body) {
  const { id, collectionId, published, image, thumbnail } = body;
  if (!validId(collectionId) || typeof published !== 'boolean') return invalid('Choose a collection and a publication status.');
  const replacing = image !== undefined || thumbnail !== undefined;
  if ((id == null || replacing) && (!validatedLookbookImage(image, 2_000_000) || !validatedLookbookImage(thumbnail, 400_000))) {
    return invalid('Upload a supported photo within the compressed size limit.');
  }
  const name = field(body.name, 80);
  const description = field(body.description, 500);
  const alt = field(body.alt, 150);
  if (id == null) {
    const [created] = await sql`INSERT INTO nail_lookbook_images (collection_id, name, description, alt, published, image_data, thumbnail_data)
      SELECT id, ${name}, ${description}, ${alt}, ${published}, ${image}, ${thumbnail}
      FROM nail_lookbook_collections WHERE id=${collectionId}::uuid RETURNING id`;
    return created ? json(created, 201) : notFound();
  }
  if (!validId(id)) return invalid('Invalid photo.');
  const imageFields = replacing ? sql`image_data=${image}, thumbnail_data=${thumbnail}, version=gen_random_uuid(),` : sql``;
  const [updated] = await sql`WITH moved AS (
    UPDATE nail_lookbook_images SET collection_id=${collectionId}::uuid, name=${name}, description=${description},
    alt=${alt}, published=${published}, ${imageFields} updated_at=now()
    WHERE id=${id}::uuid AND EXISTS (SELECT 1 FROM nail_lookbook_collections WHERE id=${collectionId}::uuid)
    RETURNING id, collection_id
  ), reset_cover AS (
    UPDATE nail_lookbook_collections c SET cover_id=NULL, updated_at=now() FROM moved
    WHERE c.cover_id=moved.id AND c.id<>moved.collection_id
  ) SELECT id FROM moved`;
  return saved(updated);
}

async function reorder(sql, body) {
  const { id, target, collectionId } = body;
  if (!validId(id) || !validId(target) || id === target || (collectionId != null && !validId(collectionId))) {
    return invalid('Choose two items in the same list.');
  }
  const table = collectionId ? sql`nail_lookbook_images` : sql`nail_lookbook_collections`;
  const scope = collectionId ? sql`WHERE collection_id=${collectionId}::uuid` : sql``;
  const rows = await sql`WITH ranked AS (SELECT id, row_number() OVER (ORDER BY sort_order, id) AS rank FROM ${table} ${scope}),
    bounds AS (SELECT origin.rank AS start, target.rank AS finish FROM ranked origin, ranked target
      WHERE origin.id=${id}::uuid AND target.id=${target}::uuid)
    UPDATE ${table} item SET sort_order=CASE WHEN item.id=${id}::uuid THEN bounds.finish
      WHEN bounds.start < bounds.finish THEN ranked.rank-1 ELSE ranked.rank+1 END, updated_at=now()
    FROM ranked, bounds WHERE item.id=ranked.id AND ranked.rank BETWEEN least(bounds.start,bounds.finish)
    AND greatest(bounds.start,bounds.finish) RETURNING item.id`;
  return saved(rows[0]);
}

async function writeLookbook(sql, body) {
  if (body?.action === 'save-collection') return saveCollection(sql, body);
  if (body?.action === 'save-photo') return savePhoto(sql, body);
  if (body?.action === 'reorder') return reorder(sql, body);
  const { id, action, photoId } = body || {};
  if (!validId(id)) return invalid('Invalid lookbook item.');
  if (action === 'publish-collection' && typeof body.published === 'boolean') {
    const [row] = await sql`UPDATE nail_lookbook_collections SET published=${body.published}, updated_at=now()
      WHERE id=${id}::uuid RETURNING id`;
    return saved(row);
  }
  if (action === 'set-cover' && validId(photoId)) {
    const [row] = await sql`UPDATE nail_lookbook_collections c SET cover_id=${photoId}::uuid, updated_at=now()
      WHERE id=${id}::uuid AND EXISTS (SELECT 1 FROM nail_lookbook_images i WHERE i.id=${photoId}::uuid AND i.collection_id=c.id)
      RETURNING id`;
    return saved(row);
  }
  if (action === 'delete-collection') {
    const [row] = await sql`DELETE FROM nail_lookbook_collections WHERE id=${id}::uuid RETURNING id`;
    return saved(row);
  }
  if (action === 'delete-photo') {
    const [row] = await sql`WITH removed AS (DELETE FROM nail_lookbook_images WHERE id=${id}::uuid RETURNING id, collection_id),
      reset_cover AS (UPDATE nail_lookbook_collections c SET cover_id=NULL, updated_at=now()
        FROM removed WHERE c.id=removed.collection_id AND c.cover_id=removed.id)
      SELECT id FROM removed`;
    return saved(row);
  }
  return invalid('Invalid lookbook action.');
}

export async function onRequest({ request, env }) {
  const params = new URL(request.url).searchParams;
  if (!['GET', 'POST'].includes(request.method)) return methodNotAllowed('GET, POST');
  const owner = request.method === 'POST' || params.get('manage') === '1';
  if (owner && !requireAdmin(request, env)) return json({ error: 'Owner sign-in is required.' }, 401);
  const sql = getSql(env);
  if (!sql) return json({ error: 'The Nail Lookbook is temporarily unavailable.' }, 503);
  try {
    if (request.method === 'GET') return await readLookbook(sql, request, params, owner);
    const body = await request.json().catch(() => null);
    return await writeLookbook(sql, body);
  } catch (error) {
    if (error?.code === '42P01' && !owner) return notFound();
    if (error?.code === '42P01' || error?.code === '42501') {
      return json({ error: 'The Lookbook needs database setup. Run the Nail Lookbook block in schema.sql.' }, 503);
    }
    if (error?.code === '23503') return notFound();
    console.error('Nail Lookbook request failed.', error?.code || error?.name);
    return json({ error: 'The Nail Lookbook could not load or save. Please try again.' }, 503);
  }
}
