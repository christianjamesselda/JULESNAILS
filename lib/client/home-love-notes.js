import { createPublishedNotes } from './satisfaction.js?v=shared-love-notes';

const rotationDelay = 4000;
const turnCleanupDelay = 900;

export async function setupHomeLoveNotes(wall) {
  const track = wall.querySelector('#home-published-reviews');
  const status = wall.querySelector('#home-love-notes-status');
  const announcement = wall.querySelector('#home-love-notes-announcement');
  const notes = createPublishedNotes(track);
  await notes.load();
  track.hidden = !track.childElementCount;
  status.hidden = !track.hidden;
  if (track.hidden) { status.textContent = 'No published notes yet.'; return; }

  const canObserve = 'IntersectionObserver' in window;
  let visible = !canObserve;
  let pointerDown = false;
  let current = 0;
  let timer;
  let turnTimer;
  let loading;

  const playing = () => track.childElementCount > 1 && visible &&
    !pointerDown && !track.closest('[inert]') && !track.matches(':focus-visible') && !document.hidden;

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

  function finishTurn() {
    clearTimeout(turnTimer);
    track.querySelector('.is-lifting')?.classList.remove('is-lifting');
    track.querySelector('.is-settling')?.classList.remove('is-settling');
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
      finishTurn();
      const previous = track.children[current];
      current = next;
      selectNote();
      if (automatic) {
        previous.classList.add('is-lifting');
        track.children[current].classList.add('is-settling');
        turnTimer = setTimeout(finishTurn, turnCleanupDelay);
      } else {
        announcement.textContent = `Love note ${current + 1}`;
      }
    }
    schedule();
  }

  track.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    advance(event.key === 'ArrowDown' ? 1 : -1);
  });
  track.addEventListener('animationend', event => {
    if (event.target.parentElement === track && event.target.classList.contains('is-lifting')) finishTurn();
  });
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
  document.addEventListener('visibilitychange', schedule);
  document.addEventListener('chat-visibility', schedule);
  if (canObserve) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    }, { threshold: .25 }).observe(track);
  }
  selectNote();
  schedule();
}
