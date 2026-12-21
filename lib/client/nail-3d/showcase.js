import { animate } from '../../vendor/studio.js?v=4';
const stage = document.querySelector('.hand-stage'),
  success = document.querySelector('.hand-success');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const controls = stage.querySelector('.hand-controls'),
  pause = document.querySelector('#hand-pause');
const canvas = document.createElement('canvas');
canvas.setAttribute('aria-hidden', 'true');
let viewer,
  loading = false,
  visible = false,
  failed = false,
  paused = false,
  drag,
  raf,
  last = 0;
let yaw = 0,
  pitch = 0,
  turn = 0,
  tilt = 0,
  mx = 0,
  my = 0,
  rest = 0,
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
  const motion = !reduced.matches && !paused;
  const celebrating = host === success;
  const progress = Math.max(0, Math.min(1, (t - started) / (celebrating ? 2600 : 1400)));
  const idle = motion && !drag && t > rest && !celebrating;
  const cycle = t * 0.00082;
  const scroll = idle ? Math.max(0, -stage.getBoundingClientRect().top / stage.clientHeight) : 0;
  const ease = motion ? 0.2 : 1;
  const x = turn + (motion && !celebrating ? mx : 0),
    y = tilt + (motion && !celebrating ? my : 0);
  yaw += (x - yaw) * ease;
  pitch += (y - pitch) * ease;
  const entrance = motion ? (1 - progress) ** 3 : 0;
  const sway = idle ? Math.sin(cycle) : 0;
  const sweep = celebrating && motion ? Math.sin(progress * Math.PI) : 0;
  try {
    viewer.draw(
      host.clientWidth,
      host.clientHeight,
      yaw + 0.045 * sway - 0.22 * entrance + 0.24 * sweep,
      pitch + 0.018 * sway,
      5 * sway + scroll * 10,
      0.38 * sway + 4 * sweep,
      0.06 * entrance + 0.035 * scroll,
    );
  } catch {
    fallback();
    return;
  }
  if ((motion && (!celebrating || progress < 1)) || Math.abs(x - yaw) + Math.abs(y - pitch) > 0.0002)
    schedule();
}
function fallback() {
  failed = true;
  controls.hidden = true;
  canvas.remove();
  host.classList.remove('live');
}
function reset() {
  turn = tilt = mx = my = 0;
  rest = performance.now() + 2200;
  schedule();
}
function mount(next) {
  host.classList.remove('live');
  host = next;
  host.prepend(canvas);
  started = performance.now();
  yaw = pitch = 0;
  reset();
  controls.hidden = next !== stage;
  host.classList.add('live');
  if (!reduced.matches && !paused)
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
      !paused &&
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
function motionPreference() {
  pause.hidden = reduced.matches;
  schedule();
}
reduced.addEventListener('change', motionPreference);
motionPreference();
pause.onclick = () => {
  paused = !paused;
  pause.textContent = paused ? 'Play' : 'Pause';
  schedule();
};
document.querySelector('#hand-reset').onclick = reset;
for (const b of controls.querySelectorAll('[data-turn]'))
  b.onclick = () => {
    turn += Number(b.dataset.turn) * 0.38;
    rest = performance.now() + 1800;
    schedule();
  };
canvas.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, turn, tilt };
  mx = my = 0;
};
canvas.onpointermove = (e) => {
  if (!drag || !e.isPrimary) return;
  turn = drag.turn + (e.clientX - drag.x) * 0.009;
  tilt = Math.max(-0.65, Math.min(0.65, drag.tilt + (e.clientY - drag.y) * 0.006));
  schedule();
};
canvas.onlostpointercapture = () => {
  drag = null;
  rest = performance.now() + 1700;
  schedule();
};
stage.parentElement.onpointermove = (e) => {
  if (drag || e.pointerType !== 'mouse' || paused || reduced.matches) return;
  const b = stage.parentElement.getBoundingClientRect();
  mx = ((e.clientX - b.left) / b.width - 0.5) * 0.22;
  my = ((e.clientY - b.top) / b.height - 0.5) * 0.16;
  schedule();
};
stage.parentElement.onpointerleave = () => {
  mx = my = 0;
  schedule();
};
