const imageScale = 1.13;
const settlingTime = 65;

export function setupHeroParallax(frame, imageArea = () => frame) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 760px)');
  let frameRequest = null;
  let needsMeasurement = true;
  let target = 0;
  let offset;
  let lastTime;

  function requestUpdate() {
    needsMeasurement = true;
    if (frameRequest === null && !reduced.matches && !frame.hidden) {
      frameRequest = requestAnimationFrame(update);
    }
  }

  function update(now) {
    frameRequest = null;
    if (frame.hidden || reduced.matches) {
      offset = lastTime = undefined;
      return;
    }
    if (needsMeasurement) {
      needsMeasurement = false;
      const bounds = imageArea()?.getBoundingClientRect();
      if (!bounds?.height) {
        offset = lastTime = undefined;
        return;
      }
      const scroll = window.scrollY;
      const viewport = window.innerHeight;
      const top = bounds.top + scroll;
      const start = Math.max(0, top - viewport);
      const end = top + bounds.height;
      const progress = Math.max(0, Math.min(1, (scroll - start) / Math.max(1, end - start)));
      // Limit travel to the extra image area created by scaling.
      const availableTravel = Math.max(0, bounds.height * (imageScale - 1) / 2 - 1);
      const halfTravel = Math.min(compact.matches ? 10 : 22, availableTravel);
      target = (2 * progress - 1) * halfTravel;
      if (bounds.bottom <= 0 || bounds.top >= viewport) offset = target;
    }

    const elapsed = lastTime === undefined ? 16 : Math.min(50, now - lastTime);
    const remaining = target - (offset ?? target);
    const settled = Math.abs(remaining) < 0.12;
    offset = settled ? target : offset + remaining * (1 - Math.exp(-elapsed / settlingTime));
    frame.style.setProperty('--hero-parallax-y', `${offset.toFixed(2)}px`);
    lastTime = settled ? undefined : now;
    if (!settled) frameRequest = requestAnimationFrame(update);
  }

  function syncPreference() {
    if (frameRequest !== null) cancelAnimationFrame(frameRequest);
    frameRequest = null;
    offset = lastTime = undefined;
    frame.classList.toggle('has-parallax', !reduced.matches);
    frame.style.removeProperty('--hero-parallax-y');
    requestUpdate();
  }

  frame.style.setProperty('--hero-parallax-scale', imageScale);
  window.addEventListener('scroll', requestUpdate, { passive: true });
  window.addEventListener('resize', requestUpdate);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(requestUpdate).observe(frame);
  if (reduced.addEventListener) reduced.addEventListener('change', syncPreference);
  else reduced.addListener(syncPreference);
  syncPreference();
  return requestUpdate;
}
