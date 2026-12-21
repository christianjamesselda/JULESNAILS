import { lookbookEndpoint, lookbookImageURL, peso } from '../lookbook-elements.js?v=2';
import { animate } from '../../vendor/studio.js?v=4';
const stage = document.querySelector('.hand-stage'),
  success = document.querySelector('.hand-success');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.createElement('canvas');
canvas.setAttribute('aria-hidden', 'true');
let viewer,
  loading = false,
  visible = false,
  failed = false,
  drag,
  raf,
  last = 0;
let yaw = 0,
  pitch = 0,
  turn = 0,
  tilt = 0,
  mx = 0,
  my = 0,
  scroll = 0,
  gesture = 0,
  started = 0,
  host = stage;

function schedule() {
  if (viewer && visible && !document.hidden && !raf && !failed) raf = requestAnimationFrame(render);
}
function render(t) {
  raf = 0;
  if (!visible || document.hidden || failed) return;
  if (t - last < 32) {
    schedule();
    return;
  }
  last = t;
  const motion = !reduced.matches;
  const celebrating = host === success;
  const progress = Math.max(0, Math.min(1, (t - started) / (celebrating ? 2600 : 1400)));
  const amount = motion && !celebrating ? scroll : 0;
  const ease = motion ? 0.2 : 1;
  const x = turn + amount * 0.42 + (motion && !celebrating ? mx : 0),
    y = tilt - amount * 0.13 + (motion && !celebrating ? my : 0);
  yaw += (x - yaw) * ease;
  pitch += (y - pitch) * ease;
  const entrance = motion ? (1 - progress) ** 3 : 0;
  const sway = motion && !celebrating ? Math.sin(amount * Math.PI) : 0;
  const flick = motion && !celebrating ? gesture : 0;
  gesture *= 0.86;
  const sweep = celebrating && motion ? Math.sin(progress * Math.PI) : 0;
  try {
    viewer.draw(
      host.clientWidth,
      host.clientHeight,
      yaw + 0.045 * sway - 0.22 * entrance + 0.24 * sweep,
      pitch + 0.018 * sway,
      5 * sway - amount * 14,
      1.8 * sway + 4 * sweep + flick * 3,
      0.06 * entrance + -0.15 * amount + flick * 0.17,
    );
  } catch {
    fallback();
    return;
  }
  if (
    (motion && (progress < 1 || Math.abs(flick) > 0.001)) ||
    Math.abs(x - yaw) + Math.abs(y - pitch) > 0.0002
  )
    schedule();
}
function fallback() {
  failed = true;
  canvas.remove();
  host.classList.remove('live');
}
function reset() {
  turn = tilt = mx = my = 0;
  gesture = 0;
  schedule();
}
function mount(next) {
  host.classList.remove('live');
  host = next;
  host.prepend(canvas);
  started = performance.now();
  yaw = pitch = 0;
  reset();
  host.classList.add('live');
  if (!reduced.matches)
    animate(
      canvas,
      { opacity: [0, 1], transform: ['translateY(20px)', 'translateY(0px)'] },
      { duration: 1.35, ease: [0.22, 1, 0.36, 1] },
    );
  schedule();
}
async function start() {
  if (loading || viewer || failed) return;
  loading = true;
  try {
    const { createViewer } = await import('./viewer.js');
    viewer = await createViewer(canvas);
    if (!viewer) {
      fallback();
      return;
    }
    mount(stage);
  } catch {
    fallback();
  } finally {
    loading = false;
  }
}
const observer = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (
      e.target === success &&
      e.isIntersecting &&
      viewer &&
      !failed &&
      host !== success &&
      !reduced.matches &&
      innerWidth >= 768
    )
      mount(success);
    if (e.target === stage && e.isIntersecting && host !== stage) mount(stage);
    if (e.target !== host) continue;
    visible = e.isIntersecting;
    if (visible) {
      start();
      schedule();
    }
  }
});
observer.observe(stage);
observer.observe(success);
const resize = new ResizeObserver(schedule);
resize.observe(stage);
resize.observe(success);
document.addEventListener('visibilitychange', schedule);
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) {
    observer.disconnect();
    resize.disconnect();
    viewer?.dispose();
  }
});
window.addEventListener('pageshow', schedule);
canvas.onwebglcontextlost = (e) => {
  e.preventDefault();
  fallback();
};
canvas.onwebglcontextrestored = () => {
  failed = false;
  mount(host);
};
reduced.addEventListener('change', schedule);
const feature = stage.parentElement;
const card = feature.querySelector('.featured-look');
const open = card.querySelector('#featured-open');
const pages = card.querySelector('.look-pages');
let looks = [],
  index = 0,
  step = 0;

function select(next, direction = 0) {
  if (!looks.length) return;
  index = ((next % looks.length) + looks.length) % looks.length;
  const look = looks[index];
  open.collection = look;
  const photo = look.photo;
  open.querySelector('img').replaceWith(photo);
  open.querySelector('strong').textContent = look.name;
  open.querySelector('span').textContent = 'Guide price ' + peso.format(look.price);
  [...pages.children].forEach((button, i) => button.setAttribute('aria-pressed', i === index));
  if (direction && !reduced.matches) {
    gesture = direction;
    open.getAnimations().forEach((a) => a.cancel());
    open.animate(
      [
        { opacity: 0.55, transform: 'translateX(' + direction * 16 + 'px) rotate(' + direction * 3 + 'deg)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 340, easing: 'ease-out' },
    );
  }
  schedule();
}

function onScroll() {
  const rect = stage.getBoundingClientRect();
  if (rect.top > innerHeight || rect.bottom < 0) return;
  const distance = Math.min(scrollY, Math.max(0, innerHeight * 0.42 - rect.top));
  scroll = Math.min(1, distance / (rect.height * 0.58));
  const next = Math.round(scroll * Math.max(0, looks.length - 1));
  if (looks.length && step !== next && !drag && !reduced.matches) {
    select(index + next - step, Math.sign(next - step));
  }
  step = next;
  schedule();
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
async function loadLooks() {
  const response = await fetch(lookbookEndpoint);
  if (!response.ok) return;
  const list = (await response.json()).filter((c) => c.published && c.count && c.coverId).slice(0, 3);
  const loaded = await Promise.all(
    list.map(async (look) => {
      const photo = new Image();
      photo.draggable = false;
      photo.alt = look.coverAlt || '';
      photo.src = lookbookImageURL(look.coverId) + '&v=' + encodeURIComponent(look.coverVersion);
      try {
        await photo.decode();
        return { ...look, photo };
      } catch {
        return null;
      }
    }),
  );
  looks = loaded.filter(Boolean);
  if (!looks.length) return;
  if (looks.length > 1)
    looks.forEach((look, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Show ' + look.name);
      dot.onclick = () => select(i, Math.sign(i - index));
      pages.append(dot);
    });
  card.hidden = false;
  select(0);
  onScroll();
}
loadLooks().catch(() => {});
stage.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  stage.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY };
  mx = my = 0;
};
stage.onpointermove = (e) => {
  if (!drag || !e.isPrimary) return;
  turn = Math.max(-0.9, Math.min(0.9, (e.clientX - drag.x) * 0.009));
  tilt = Math.max(-0.45, Math.min(0.45, (e.clientY - drag.y) * 0.006));
  schedule();
};
stage.onpointerup = (e) => {
  if (!drag || !e.isPrimary) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) select(index - Math.sign(dx), -Math.sign(dx));
  else if (Math.hypot(dx, dy) < 7) select(index + 1, 1);
};
stage.onpointercancel = stage.onlostpointercapture = () => {
  drag = null;
  turn = tilt = 0;
  schedule();
};
feature.onpointermove = (e) => {
  if (drag || e.pointerType !== 'mouse' || reduced.matches) return;
  const b = stage.parentElement.getBoundingClientRect();
  mx = ((e.clientX - b.left) / b.width - 0.5) * 0.22;
  my = ((e.clientY - b.top) / b.height - 0.5) * 0.16;
  schedule();
};
feature.onpointerleave = () => {
  mx = my = 0;
  schedule();
};
