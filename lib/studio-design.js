import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, CalendarDays,
  ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock3, Image,
  Link2, Mail, Menu, RefreshCw, Trash2, Upload, UserRound, X, createElement, animate,
} from './vendor/studio.js?v=3';

const icons = {
  'arrow-down': ArrowDown, 'arrow-left': ArrowLeft, 'arrow-right': ArrowRight,
  'arrow-up': ArrowUp, 'arrow-up-right': ArrowUpRight, 'calendar-days': CalendarDays,
  'chevron-down': ChevronDown, 'chevron-left': ChevronLeft, 'chevron-right': ChevronRight,
  'circle-check': CircleCheck, clock: Clock3, image: Image, link: Link2, mail: Mail,
  menu: Menu, refresh: RefreshCw, trash: Trash2, upload: Upload, user: UserRound, x: X,
};

export function renderIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(node => {
    const icon = icons[node.dataset.icon];
    if (!icon) return;
    node.replaceWith(createElement(icon, {
      class: 'studio-icon', 'stroke-width': 1.5, 'aria-hidden': 'true', focusable: 'false',
    }));
  });
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export function revealStudioContent(node, distance = 10) {
  if (reduced.matches) return;
  animate(node, { opacity: [0.72, 1], transform: [`translateY(${distance}px)`, 'translateY(0)'] },
    { duration: 0.4, ease: [0.22, 1, 0.36, 1] });
}

export function moveSelection(node, from, to, distance) {
  node.getAnimations().forEach(animation => animation.cancel());
  node.style.transform = to;
  if (from && !reduced.matches && distance > 1) {
    animate(node, { transform: [from, to] }, { duration: 0.25, ease: [0.22, 1, 0.36, 1] });
  }
}
