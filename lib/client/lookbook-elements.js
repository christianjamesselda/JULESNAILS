export const lookbookEndpoint = '/api/lookbook';
export const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
export const lookbookImageURL = (id, full = false) => `${lookbookEndpoint}?image=${encodeURIComponent(id)}&size=${full ? 'full' : 'thumb'}`;

export function element(tag, classes, text) {
  const node = document.createElement(tag);
  if (classes) node.className = classes;
  if (text) node.textContent = text;
  return node;
}

export function button(text, style = 'secondary') {
  const control = element('button', `button ${style}`, text);
  control.type = 'button';
  return control;
}

export function imageThumbnail(alt) {
  const image = element('img');
  image.alt = alt;
  image.loading = 'lazy';
  image.decoding = 'async';
  image.width = 480;
  image.height = 480;
  return image;
}
