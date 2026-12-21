import { animate } from '../../vendor/studio.js?v=4';
const stage = document.querySelector('.hand-stage'),
  success = document.querySelector('.hand-success');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.createElement('canvas');
canvas.setAttribute('aria-hidden', 'true');
// Render a short studio-light sweep, then sleep until the next interaction.
let idleTimer,
  idleStart = -Infinity;
const saveData = navigator.connection?.saveData;
function pauseIdle() {
  clearTimeout(idleTimer);
  idleStart = -Infinity;
}
function queueIdle() {
  clearTimeout(idleTimer);
  if (saveData || reduced.matches || host !== stage || drag || !visible || document.hidden || failed) return;
  idleTimer = setTimeout(() => {
    if (document.querySelector('dialog[open]')) {
      queueIdle();
      return;
    }
    idleStart = performance.now();
    schedule();
  }, 6400);
}
let pendingWave = false;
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
  gesture = -Infinity,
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
  const elapsed = Math.min(90, t - last);
  last = t;
  const motion = !reduced.matches;
  const celebrating = host === success;
  const progress = Math.max(0, Math.min(1, (t - started) / (celebrating ? 2600 : 1400)));
  const amount = motion && !celebrating ? scroll : 0;
  const ease = motion ? 1 - Math.exp(-elapsed / 135) : 1;
  const x = turn + amount * 0.42 + (motion && !celebrating ? mx : 0),
    y = tilt - amount * 0.13 + (motion && !celebrating ? my : 0);
  yaw += (x - yaw) * ease;
  pitch += (y - pitch) * ease;
  const entrance = motion ? (1 - progress) ** 3 : 0;
  const sway = motion && !celebrating ? Math.sin(amount * Math.PI) : 0;
  const wave = motion && !drag ? Math.min(1, Math.max(0, (t - gesture) / 1650)) : 1;
  const flick = Math.sin(wave * Math.PI);
  const idle =
    motion && !celebrating && !drag && wave === 1 && progress === 1
      ? Math.min(1, Math.max(0, (t - idleStart) / 2800))
      : 1;
  const drift = Math.sin(Math.PI * idle) ** 2;
  const shimmer = motion ? (wave < 1 ? wave : progress < 1 ? progress : idle) : 1;
  const sweep = celebrating && motion ? Math.sin(progress * Math.PI) : 0;
  try {
    viewer.draw(
      host.clientWidth,
      host.clientHeight,
      yaw + drift * 0.075 + 0.41 * flick + 0.045 * sway - 0.22 * entrance + 0.24 * sweep,
      pitch + 0.018 * sway,
      4 * drift + 6 * flick + 5 * sway - amount * 14,
      1.1 * drift + 1.8 * sway + 4 * sweep + flick * 3,
      0.06 * entrance - 0.15 * amount + flick * 0.14 * Math.sin(2 * Math.PI * wave),
      shimmer,
      wave,
    );
  } catch {
    fallback();
    return;
  }
  if ((motion && (progress < 1 || wave < 1 || idle < 1)) || Math.abs(x - yaw) + Math.abs(y - pitch) > 0.0002)
    schedule();
  else queueIdle();
}
function interactive() {
  if (host === stage && viewer && !failed && !reduced.matches) {
    stage.tabIndex = 0;
    stage.setAttribute('role', 'button');
    stage.setAttribute('aria-label', 'Animate the rose gel manicure');
  } else {
    stage.removeAttribute('tabindex');
    stage.removeAttribute('role');
    stage.setAttribute('aria-label', 'Jules Nail Studio manicure');
  }
}
function fallback() {
  pauseIdle();
  failed = true;
  canvas.remove();
  interactive();
  host.classList.remove('live');
}
function reset() {
  turn = tilt = mx = my = 0;
  gesture = -Infinity;
  schedule();
}
function mount(next) {
  pauseIdle();
  host.classList.remove('live');
  host = next;
  host.prepend(canvas);
  started = performance.now();
  yaw = pitch = 0;
  reset();
  host.classList.add('live');
  interactive();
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
    const { createViewer } = await import('./viewer.js?v=studio-motion');
    viewer = await createViewer(canvas);
    if (!viewer) {
      fallback();
      return;
    }
    mount(stage);
    if (pendingWave) {
      pendingWave = false;
      waveHand();
    }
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
    if (!visible) pauseIdle();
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
document.addEventListener('visibilitychange', () => {
  pauseIdle();
  schedule();
});
window.addEventListener('pagehide', (e) => {
  pauseIdle();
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
reduced.addEventListener('change', () => {
  pauseIdle();
  interactive();
  schedule();
});
const feature = stage.parentElement;

function onScroll() {
  const rect = stage.getBoundingClientRect();
  if (rect.top > innerHeight || rect.bottom < 0) return;
  scroll = Math.min(1, Math.max(0, Math.min(scrollY, innerHeight * 0.5 - rect.top)) / (rect.height * 0.66));
  schedule();
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();
function waveHand() {
  if (reduced.matches || host !== stage) return;
  if (!viewer) {
    pendingWave = true;
    return;
  }
  pauseIdle();
  gesture = performance.now();
  schedule();
}
stage.onkeydown = (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (!e.repeat) waveHand();
  }
};
stage.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  pauseIdle();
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
  if (Math.hypot(dx, dy) < 9) waveHand();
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
