import { createPublishedNotes } from './satisfaction.js?v=inline-love-notes';

const rotationDelay = 4000;

export async function setupHomeLoveNotes(wall) {
  const track = wall.querySelector('#home-published-reviews');
  const status = wall.querySelector('#home-love-notes-status');
  const announcement = wall.querySelector('#home-love-notes-announcement');
  const notes = createPublishedNotes(track);
  await notes.load();
  track.hidden = !track.childElementCount;
  status.hidden = !track.hidden;
  if (track.hidden) { status.textContent = 'No published notes yet.'; return; }

  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const canObserve = 'IntersectionObserver' in window;
  let visible = !canObserve;
  let hovered = false;
  let pointerDown = false;
  let current = 0;
  let timer;
  let loading;

  const playing = () => track.childElementCount > 1 && visible &&
    !hovered && !pointerDown && !track.matches(':focus-visible') && !document.hidden;

  function selectNote() {
    [...track.children].forEach((card, index) => {
      card.classList.toggle('is-current', index === current);
      if (index !== current) card.setAttribute('aria-hidden', 'true');
      else card.removeAttribute('aria-hidden');
    });
  }

  function schedule() {
    clearTimeout(timer);
    if (playing()) timer = setTimeout(() => advance(1, true), rotationDelay);
  }

  function loadMore() {
    if (!notes.hasMore) return;
    loading ??= notes.load().then(selectNote).catch(() => {
      // Keep the loaded notes visible. Try again on the next visit to the end.
    }).finally(() => { loading = undefined; });
    return loading;
  }

  function turnPaper(top, underneath) {
    if (typeof top.animate !== 'function') return;
    top.classList.add('is-lifting');
    const topAngle = getComputedStyle(top).getPropertyValue('--note-angle').trim();
    const nextAngle = getComputedStyle(underneath).getPropertyValue('--note-angle').trim();
    const lift = top.animate([
      { transform: `perspective(800px) translateY(0) rotateX(0) rotateZ(${topAngle})` },
      { transform: 'perspective(800px) translateY(-8%) rotateX(18deg) rotateZ(-4deg)', offset: .28 },
      { transform: 'perspective(800px) translateY(-48%) rotateX(27deg) rotateZ(-8deg)', offset: .64 },
      { transform: 'perspective(800px) translateY(-120%) rotateX(12deg) rotateZ(-11deg)' },
    ], { duration: 760, easing: 'cubic-bezier(.42,0,.72,1)', fill: 'forwards' });
    underneath.animate([
      { transform: `translateY(8px) rotate(${nextAngle}) scale(.97)` },
      { transform: `translateY(0) rotate(${nextAngle}) scale(1)` },
    ], { duration: 620, easing: 'cubic-bezier(.18,.72,.25,1)' });
    lift.finished.catch(() => {}).finally(() => {
      top.classList.remove('is-lifting');
      lift.cancel();
    });
  }

  async function advance(direction, automatic = false) {
    if (direction > 0 && current >= track.childElementCount - 2 && notes.hasMore) {
      const pending = loadMore();
      if (current === track.childElementCount - 1) await pending;
    }
    if (automatic && !playing()) return;
    const count = track.childElementCount;
    const next = (current + direction + count) % count;
    if (next !== current) {
      const previous = track.children[current];
      current = next;
      selectNote();
      if (!automatic) announcement.textContent = `Love note ${current + 1}`;
      else if (motion.matches) turnPaper(previous, track.children[current]);
    }
    schedule();
  }

  track.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    advance(event.key === 'ArrowDown' ? 1 : -1);
  });
  track.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') { hovered = true; schedule(); }
  });
  track.addEventListener('pointerleave', () => { hovered = false; schedule(); });
  track.addEventListener('pointerdown', () => { pointerDown = true; schedule(); });
  function releasePointer() {
    if (!pointerDown) return;
    pointerDown = false;
    schedule();
  }
  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);
  track.addEventListener('focusin', schedule);
  track.addEventListener('focusout', () => requestAnimationFrame(schedule));
  motion.addEventListener('change', () => {
    if (motion.matches) return;
    track.querySelectorAll('.is-lifting, .is-current').forEach(card => {
      card.getAnimations().forEach(animation => animation.cancel());
    });
  });
  document.addEventListener('visibilitychange', schedule);
  if (canObserve) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    }, { threshold: .25 }).observe(track);
  }
  selectNote();
  schedule();
}
