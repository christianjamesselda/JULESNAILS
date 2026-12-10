import { ArrowDown, ArrowRight, ArrowUp, ChevronDown, createElement, Image, Trash2, Upload, X } from '../vendor/studio.js?v=4';

// Extra Lucide icon nodes use the same SVG factory and stroke as the studio bundle.
const icons = {
  'arrow-down': ArrowDown, 'arrow-right': ArrowRight, 'arrow-up': ArrowUp, 'chevron-down': ChevronDown, image: Image, trash: Trash2, upload: Upload, x: X,
  ellipsis: [5, 12, 19].map(cx => ['circle', { cx, cy: 12, r: 1 }]),
  pencil: [['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z' }], ['path', { d: 'm15 5 4 4' }]],
  eye: [['path', { d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
  'eye-off': [
    ['path', { d: 'M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49' }],
    ['path', { d: 'M14.084 14.158a3 3 0 0 1-4.242-4.242' }],
    ['path', { d: 'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143' }],
    ['path', { d: 'm2 2 20 20' }],
  ],
};

export function icon(name) {
  return createElement(icons[name], { class: 'studio-icon', 'stroke-width': 1.5, 'aria-hidden': 'true', focusable: 'false' });
}

export const lookbookEndpoint = '/api/lookbook';
export const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
export const lookbookImageURL = (id, full = false) => `${lookbookEndpoint}?image=${encodeURIComponent(id)}&size=${full ? 'full' : 'thumb'}`;

export function element(tag, classes, text) {
  const node = document.createElement(tag);
  if (classes) node.className = classes;
  if (text) node.textContent = text;
  return node;
}

export function button(text, style = 'secondary', iconName) {
  const control = element('button', `button ${style}`, text);
  control.type = 'button';
  if (iconName) control.prepend(icon(iconName));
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
