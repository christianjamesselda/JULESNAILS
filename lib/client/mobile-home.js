const phone = matchMedia('(max-width:760px)');
const tabs = document.querySelector('.mobile-tabs');
const links = [...tabs.querySelectorAll('a')];
const sections = links.map(link => document.querySelector(link.hash));
const hero = document.querySelector('.studio-hero');
const hand = hero.querySelector('.hand-feature');
const manicure = document.getElementById('manicure-sheet');
const explore = document.getElementById('explore');

// Reuse one viewer. A closed dialog keeps the 3D loader off the mobile landing screen.
function placeViewer() {
  if (phone.matches) manicure.append(hand);
  else {
    if (manicure.open) manicure.close();
    hero.append(hand);
  }
}
placeViewer();
phone.addEventListener('change', placeViewer);
document.getElementById('show-manicure').addEventListener('click', () => manicure.showModal());

for (const dialog of document.querySelectorAll('.mobile-sheet')) {
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-chat]')?.addEventListener('click', () => dialog.close());
}
document.querySelector('.mobile-alerts').addEventListener('click', () => {
  document.getElementById('notifications-sheet').showModal();
});
tabs.querySelector('[aria-controls="bookings-sheet"]').addEventListener('click', () => {
  // Only expose an existing receipt in this document. Never persist a private booking URL.
  const current = document.getElementById('recent-visit');
  const source = document.querySelector('#extra-booking-link[href]:not([hidden])');
  current.hidden = !source;
  if (source) current.href = source.href;
  else current.removeAttribute('href');
  document.getElementById('bookings-sheet').showModal();
});

let pending = false;
function updateLocation() {
  pending = false;
  if (!phone.matches) return;
  const marker = Math.min(innerHeight * .28, 190);
  const selected = sections[2].getBoundingClientRect().top <= marker ? 2
    : explore.getBoundingClientRect().top <= marker ? 1 : 0;
  links.forEach((link, i) => {
    if (selected === i) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  });
}
function scheduleLocation() {
  if (phone.matches && !pending) {
    pending = true;
    requestAnimationFrame(updateLocation);
  }
}
window.addEventListener('scroll', scheduleLocation, {passive:true});
window.addEventListener('resize', scheduleLocation);
new ResizeObserver(scheduleLocation).observe(document.querySelector('main'));
