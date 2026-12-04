import { createPublishedNotes } from './satisfaction.js?v=inline-love-notes';

const rotationDelay = 6500;

export async function setupHomeLoveNotes(wall) {
  const track = wall.querySelector('#home-published-reviews');
  const status = wall.querySelector('#home-love-notes-status');
  const playback = wall.querySelector('#home-love-notes-playback');
  const notes = createPublishedNotes(track);
  await notes.load();
  track.hidden = !track.childElementCount;
  status.hidden = !track.hidden;
  if (track.hidden) { status.textContent = 'No published notes yet.'; return; }

  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let visible = !('IntersectionObserver' in window);
  let paused = false;
  let pointerDown = false;
  let hovered = false;
  let timer;
  let scrollIdle;
  let fold;
  let fetching = false;

  const spaceLeft = () => track.scrollWidth - track.clientWidth - track.scrollLeft;
  const canRotate = () => motion.matches && track.scrollWidth - track.clientWidth > 2;
  const playing = () => canRotate() && visible && !paused && !hovered && !pointerDown &&
    !track.matches(':focus-within') && !document.hidden;

  function schedule() {
    clearTimeout(timer);
    playback.hidden = !canRotate();
    if (playing()) timer = setTimeout(advance, rotationDelay);
    else fold?.cancel();
  }

  async function loadMore() {
    if (!notes.hasMore || fetching || spaceLeft() > track.clientWidth * .75) return;
    fetching = true;
    try { await notes.load(); }
    catch { /* Keep the loaded notes visible and retry on the next pass. */ }
    finally { fetching = false; schedule(); }
  }

  async function advance() {
    await loadMore();
    if (!playing()) return;
    const cards = [...track.children];
    const offset = card => card.offsetLeft - cards[0].offsetLeft;
    const nextIndex = cards.findIndex(card => offset(card) > track.scrollLeft + 4);
    const next = nextIndex >= 0 && spaceLeft() > 2 ? cards[nextIndex] : null;
    const current = cards[nextIndex < 0 ? cards.length - 1 : Math.max(0, nextIndex - 1)];
    if (typeof current.animate === 'function') {
      fold = current.animate([
        { opacity: 1, clipPath: 'polygon(0 0,100% 0,100% 100%,0 100%)', scale: '1' },
        { opacity: .55, clipPath: 'polygon(7% 3%,96% 0,90% 89%,15% 99%)', scale: '.96 .9', rotate: '-3deg' },
      ], { duration: 220, easing: 'ease-in-out' });
      await fold.finished.catch(() => {});
      fold = undefined;
    }
    if (playing()) track.scrollTo({ left: next ? offset(next) : 0, behavior: next ? 'smooth' : 'auto' });
    schedule();
  }

  track.addEventListener('scroll', () => {
    clearTimeout(timer);
    clearTimeout(scrollIdle);
    scrollIdle = setTimeout(() => { loadMore(); schedule(); }, 150);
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
  playback.addEventListener('click', () => {
    paused = !paused;
    playback.textContent = paused ? 'Resume rotation' : 'Pause rotation';
    schedule();
  });
  motion.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('resize', schedule, { passive: true });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    }, { threshold: .25 }).observe(track);
  }
  schedule();
}
