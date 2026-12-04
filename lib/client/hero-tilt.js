import { springValue } from '../vendor/studio.js?v=4';

const spring = { stiffness: 190, damping: 27, mass: 0.85 };
const normalized = value => Math.max(-1, Math.min(1, value));

export function setupHeroTilt(frame, imageArea = () => frame) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const rotateX = springValue(0, spring);
  const rotateY = springValue(0, spring);
  const scale = springValue(1, { ...spring, restDelta: 0.0001, restSpeed: 0.001 });
  let touchPointer = null;

  rotateX.on('change', value => frame.style.setProperty('--hero-tilt-x', value.toFixed(3)));
  rotateY.on('change', value => frame.style.setProperty('--hero-tilt-y', value.toFixed(3)));
  scale.on('change', value => {
    const amount = Math.max(0, Math.min(1, (value - 1) / 0.03));
    frame.style.setProperty('--hero-tilt-scale', value.toFixed(4));
    frame.style.setProperty('--hero-tilt-shade', (amount * 0.42).toFixed(3));
    // Keep extra room for the far corner when tilt and scroll reach their limits together.
    frame.style.setProperty('--hero-tilt-travel', (1 - amount * 0.25).toFixed(3));
  });

  function reset() {
    touchPointer = null;
    if (reduced.matches) {
      rotateX.jump(0);
      rotateY.jump(0);
      scale.jump(1);
    } else {
      rotateX.set(0);
      rotateY.set(0);
      scale.set(1);
    }
  }

  function aim(event) {
    if (reduced.matches || frame.hidden) return;
    const bounds = imageArea()?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height || event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) {
      if (event.pointerType !== 'touch') reset();
      return;
    }
    const limit = event.pointerType === 'touch' ? 4 : 7;
    const x = normalized((event.clientX - bounds.left) / bounds.width * 2 - 1);
    const y = normalized((event.clientY - bounds.top) / bounds.height * 2 - 1);
    rotateX.set(y * limit);
    rotateY.set(-x * limit);
    scale.set(1.03);
  }

  const passive = { passive: true };
  frame.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || touchPointer !== null || reduced.matches) return;
    touchPointer = event.pointerId;
    aim(event);
  }, passive);
  frame.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' ? event.pointerId === touchPointer : touchPointer === null) aim(event);
  }, passive);
  frame.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch' && touchPointer === null) reset();
  }, passive);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    frame.addEventListener(type, event => {
      if (event.pointerId === touchPointer) reset();
    }, passive);
  }
  window.addEventListener('blur', reset);
  if (reduced.addEventListener) reduced.addEventListener('change', reset);
  else reduced.addListener(reset);
  return reset;
}
