import { compressImage } from './compress-image.js?v=lookbook';
import { element, button } from './lookbook-elements.js';

const acceptsPhotos = /^image\/(jpeg|png|webp|avif|heic|heif)$/i;

function validatePhoto(file) {
  if (!acceptsPhotos.test(file.type) && !(file.type === '' && /\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name))) {
    throw new Error('Choose a JPEG, PNG, WebP, AVIF or HEIC photo.');
  }
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('Choose a photo under 20 MB.');
}

async function preparePhoto(file) {
  validatePhoto(file);
  let image;
  let thumbnail;
  try {
    image = await compressImage(file, 1500, 'image/webp', .83);
    thumbnail = await compressImage(file, 480, 'image/webp', .75);
  } catch {
    throw new Error('This photo could not be opened. Try a JPEG or PNG copy.');
  }
  if (image.length > 2_000_000 || thumbnail.length > 400_000) throw new Error('The compressed photo is too large.');
  return { image, thumbnail };
}

function label(text, control, classes = 'field') {
  const wrapper = element('label', classes, text);
  wrapper.append(control);
  return wrapper;
}

function textField(title, name, value, maxLength, multiline = false) {
  const input = element(multiline ? 'textarea' : 'input');
  input.name = name;
  input.maxLength = maxLength;
  input.value = value || '';
  if (multiline) input.rows = 3;
  return label(title, input);
}

function visibility(published) {
  const input = element('input');
  input.type = 'checkbox';
  input.name = 'published';
  input.checked = published;
  const wrapper = element('label', 'consent');
  wrapper.append(input, element('span', '', 'Publish to the lookbook'));
  return wrapper;
}

function editorForm(submitText, onSubmit) {
  const form = element('form', 'lookbook-editor-form');
  const submit = button(submitText, 'primary');
  submit.type = 'submit';
  form.addEventListener('submit', event => {
    event.preventDefault();
    onSubmit(new FormData(form), submit);
  });
  return { form, submit };
}

export function collectionEditor(collection, save) {
  const { form, submit } = editorForm('Save collection', (data, control) => save(control, () => ({
    action: 'save-collection', id: collection.id, name: data.get('name'), price: Number(data.get('price')),
    description: data.get('description'), published: data.has('published'),
  })));
  const name = textField('Collection name', 'name', collection.name, 80);
  name.firstElementChild.required = true;
  name.firstElementChild.autofocus = true;
  const price = element('input');
  Object.assign(price, { name: 'price', type: 'number', min: '1', max: '1000000', step: '1', required: true, value: collection.price ?? '' });
  form.append(name, label('Price in pesos', price), textField('Description (optional)', 'description', collection.description, 500, true),
    visibility(Boolean(collection.published)), submit);
  return form;
}

export function designImageEditor(photo, collectionId, collections, save) {
  const { form, submit } = editorForm('Save design', (data, control) => save(control, async () => ({
    action: 'save-photo', id: photo.id, collectionId: data.get('collection'), name: data.get('name'),
    description: data.get('description'), alt: data.get('alt'), published: data.has('published'),
    ...(replacement.files[0] ? await preparePhoto(replacement.files[0]) : {}),
  })));
  const select = element('select');
  select.name = 'collection';
  select.append(...collections.map(collection => new Option(collection.name, collection.id, false, collection.id === collectionId)));
  const replacement = element('input');
  replacement.type = 'file';
  replacement.accept = 'image/*';
  const preview = element('img', 'lookbook-replacement');
  preview.hidden = true;
  preview.alt = 'Replacement photo preview';
  let url;
  replacement.addEventListener('change', () => {
    if (url) URL.revokeObjectURL(url);
    const selected = replacement.files[0];
    url = selected ? URL.createObjectURL(selected) : undefined;
    preview.hidden = !url;
    if (url) preview.src = url;
    else preview.removeAttribute('src');
  });
  form.append(textField('Design name (optional)', 'name', photo.name, 80),
    textField('Description (optional)', 'description', photo.description, 500, true),
    textField('Image description for screen readers (optional)', 'alt', photo.alt, 150),
    label('Price collection', select), label('Replace photo (optional)', replacement), preview,
    visibility(photo.published), submit);
  return { form, dispose: () => { if (url) URL.revokeObjectURL(url); } };
}

export function bulkImageUploader({ api, auth, ownerThumbnail, status, upload, setBusy, done, changed }) {
  const form = element('form', 'lookbook-editor-form');
  const controls = element('fieldset', 'lookbook-upload-controls');
  controls.append(element('legend', 'studio-sr-only', 'Upload photos'));
  const drop = element('div', 'lookbook-drop-zone');
  const picker = element('input');
  picker.type = 'file';
  picker.multiple = true;
  picker.accept = 'image/*';
  picker.id = 'lookbook-photo-files';
  drop.append(label('Choose photos or drag them here', picker), element('p', 'muted', 'Up to 20 MB per photo.'));
  const library = element('details', 'lookbook-library');
  const choices = element('div', 'lookbook-import-list');
  library.append(element('summary', '', 'Use photos from Nail Art Portfolio'), choices);
  const previews = element('ul', 'lookbook-upload-previews');
  const meter = element('progress');
  meter.setAttribute('aria-label', 'Photo upload progress');
  meter.hidden = true;
  const submit = button('Upload photos', 'primary');
  submit.type = 'submit';
  const publish = visibility(false);
  controls.append(drop, library, previews, publish, submit);
  form.append(controls, meter);
  const queue = new Map();
  let pending = false;
  let libraryLoaded = false;

  function addFile(file) {
    validatePhoto(file);
    const id = `${file.name}:${file.size}:${file.lastModified}`;
    if (queue.has(id)) return;
    const url = URL.createObjectURL(file);
    const preview = element('li');
    const image = element('img');
    image.alt = '';
    image.src = url;
    const remove = button('Remove');
    remove.setAttribute('aria-label', `Remove ${file.name}`);
    remove.addEventListener('click', () => removeFile(id));
    preview.append(image, element('span', '', file.name), remove);
    previews.append(preview);
    queue.set(id, { file, url, preview });
  }

  function removeFile(id) {
    const item = queue.get(id);
    item.preview.remove();
    URL.revokeObjectURL(item.url);
    queue.delete(id);
  }

  function addFiles(files) {
    const rejected = [];
    for (const file of files) {
      try { addFile(file); }
      catch (error) { rejected.push(`${file.name}: ${error.message}`); }
    }
    status.textContent = rejected.join(' ');
  }
  picker.addEventListener('change', () => { addFiles(picker.files); picker.value = ''; });
  drop.addEventListener('dragover', event => { event.preventDefault(); if (!pending) drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', event => { if (!drop.contains(event.relatedTarget)) drop.classList.remove('is-over'); });
  drop.addEventListener('drop', event => {
    event.preventDefault();
    drop.classList.remove('is-over');
    if (!pending) addFiles(event.dataTransfer.files);
  });

  library.addEventListener('toggle', async () => {
    if (!library.open || libraryLoaded) return;
    libraryLoaded = true;
    choices.textContent = 'Loading portfolio…';
    try {
      const photos = await api('/api/portfolio?manage=1', { headers: auth() });
      choices.replaceChildren();
      photos.forEach((photo, index) => {
        const name = photo.title || `Portfolio photo ${index + 1}`;
        const choice = element('label', 'lookbook-import-photo');
        const checkbox = element('input');
        checkbox.type = 'checkbox';
        checkbox.name = 'portfolioPhoto';
        checkbox.value = photo.id;
        const image = ownerThumbnail(`/api/portfolio?manage=1&id=${photo.id}`, name);
        choice.append(checkbox, image, element('span', '', name));
        choices.append(choice);
      });
      if (!photos.length) choices.textContent = 'There are no portfolio photos yet.';
    } catch (error) { choices.textContent = error.message; libraryLoaded = false; }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending) return;
    const sourcePhotos = [...choices.querySelectorAll('input:checked')];
    const total = queue.size + sourcePhotos.length;
    if (!total) { status.textContent = 'Choose one or more photos to upload.'; return; }
    let uploaded = 0;
    const errors = [];
    const published = publish.querySelector('input').checked;
    pending = controls.disabled = true;
    setBusy(true);
    meter.hidden = false;
    meter.max = total;
    meter.value = 0;
    async function send(name, file, clear) {
      status.textContent = `Preparing photo ${meter.value + 1} of ${total}…`;
      try {
        await upload({ ...await preparePhoto(await file()), published });
        uploaded++;
        clear();
      } catch (error) { errors.push(`${name}: ${error.message}`); }
      meter.value++;
    }
    try {
      for (const [key, item] of queue) await send(item.file.name, () => item.file, () => removeFile(key));
      for (const choice of sourcePhotos) {
        const name = choice.parentElement.lastElementChild.textContent;
        await send(name, async () => {
          const response = await fetch(`/api/portfolio?manage=1&id=${choice.value}`, { headers: auth() });
          if (!response.ok) throw new Error('Could not read this portfolio photo.');
          return new File([await response.blob()], name + '.jpg', { type: 'image/jpeg' });
        }, () => { choice.checked = false; });
      }
      if (uploaded) await changed();
      const success = `${uploaded} of ${total} ${total === 1 ? 'photo' : 'photos'} uploaded.`;
      if (errors.length) status.textContent = [success, ...errors].join(' ');
      else done(success);
    } finally {
      pending = controls.disabled = false;
      setBusy(false);
    }
  });
  return { form, dispose: () => { for (const item of queue.values()) URL.revokeObjectURL(item.url); } };
}
