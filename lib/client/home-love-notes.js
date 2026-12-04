import { createPublishedNotes } from './satisfaction.js?v=inline-love-notes';

const rotationDelay = 2000;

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
  let visible = !('IntersectionObserver' in window);
  let hovered = false;
  let pointerDown = false;
  let current = 0;
  let timer;
  let scrollIdle;
  let loading;

  const playing = () => motion.matches && track.childElementCount > 1 && visible &&
    !hovered && !pointerDown && !track.matches(':focus-visible') && !document.hidden;

  function selectNote() {
    track.classList.toggle('is-stacked', motion.matches);
    [...track.children].forEach((card, index) => {
      card.classList.toggle('is-current', index === current);
      if (motion.matches && index !== current) card.setAttribute('aria-hidden', 'true');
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

  function liftPaper(card) {
    if (typeof card.animate !== 'function') return;
    card.classList.add('is-lifting');
    const animation = card.animate([
      { transform: getComputedStyle(card).transform, opacity: 1 },
      { transform: 'translateY(-110%) rotate(-7deg)', opacity: 0 },
    ], { duration: 440, easing: 'cubic-bezier(.3,0,.48,1)' });
    animation.finished.catch(() => {}).finally(() => card.classList.remove('is-lifting'));
  }

  async function advance(direction, automatic = false) {
    if (direction > 0 && current >= track.childElementCount - 2 && notes.hasMore) {
      const pending = loadMore();
      if (current === track.childElementCount - 1) await pending;
    }
    if (!motion.matches || (automatic && !playing())) return;
    const count = track.childElementCount;
    const next = (current + direction + count) % count;
    if (next !== current) {
      const previous = track.children[current];
      current = next;
      selectNote();
      if (automatic) liftPaper(previous);
      else announcement.textContent = `Love note ${current + 1}`;
    }
    schedule();
  }

  track.addEventListener('keydown', event => {
    if (!motion.matches || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    advance(event.key === 'ArrowDown' ? 1 : -1);
  });
  track.addEventListener('scroll', () => {
    if (motion.matches) return;
    clearTimeout(scrollIdle);
    scrollIdle = setTimeout(() => {
      if (track.scrollHeight - track.scrollTop - track.clientHeight < 160) loadMore();
    }, 150);
  }, { passive: true });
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
    track.querySelector('.is-lifting')?.getAnimations().forEach(animation => animation.cancel());
    selectNote();
    schedule();
  });
  document.addEventListener('visibilitychange', schedule);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    }, { threshold: .25 }).observe(track);
  }
  selectNote();
  schedule();
}
