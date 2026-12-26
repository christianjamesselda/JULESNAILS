import { formatTime } from '../time.js';
﻿const phone = matchMedia('(max-width:760px)');
const tabs = document.querySelector('.mobile-tabs');
const links = [...tabs.querySelectorAll('a')];
const sections = links.map(link => document.querySelector(link.hash));
const explore = document.getElementById('explore');

for (const dialog of document.querySelectorAll('.mobile-sheet')) {
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
  dialog.querySelectorAll('[data-chat]').forEach(button => button.addEventListener('click', () => dialog.close()));
}
document.querySelector('.mobile-alerts').addEventListener('click', () => {
  document.getElementById('notifications-sheet').showModal();
});
const historySheet = document.getElementById('bookings-sheet');
const list = document.getElementById('history-list');
const status = document.getElementById('history-status');
const refresh = document.getElementById('history-refresh');
const forget = document.getElementById('history-forget');
const labels = {pending:'Waiting for confirmation',confirmed:'Confirmed',cancelled:'Cancelled',declined:'Declined',completed:'Done'};
const dateFormat = new Intl.DateTimeFormat('en-PH',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'Asia/Manila'});
let request;
let timer;
function stopHistory(){
  clearTimeout(timer);
  request?.abort();
}
async function loadHistory(clear = false){
  stopHistory();
  const controller = request = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),12000);
  refresh.disabled = forget.disabled = true;
  if(clear || !list.children.length) status.textContent = clear ? 'Clearing...' : 'Checking bookings...';
  try {
    const response = await fetch('/api/my-bookings', {
      cache:'no-store', signal:controller.signal,
      ...(clear ? {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'forget'})} : {})
    });
    if (!response.ok) throw Error();
    const visits = clear ? [] : await response.json();
    if (request !== controller || !historySheet.open) return;
    const cards = visits.map(visit=>{
      const card = document.createElement('li');
      const date = document.createElement('strong');
      date.textContent = dateFormat.format(new Date(visit.date+'T12:00:00+08:00')) + ' · ' + formatTime(visit.time);
      const badge = document.createElement('span');
      badge.dataset.state = visit.status;
      badge.textContent = labels[visit.status] || 'Check your email';
      card.append(date,badge);
      return card;
    });
    list.replaceChildren(...cards);
    forget.hidden = !cards.length;
    status.textContent = cards.length ? 'Newest requests first' : 'No bookings saved on this device yet.';
  } catch {
    if (controller === request) status.textContent = clear ? 'Could not clear history. Try again.' : 'Could not refresh. Check your connection.';
  } finally {
    clearTimeout(timeout);
    if (controller === request) {
      refresh.disabled = forget.disabled = false;
      if (historySheet.open && !document.hidden && list.children.length) timer = setTimeout(()=>loadHistory(),30000);
    }
  }
}
function openHistory(){
  if (!historySheet.open) historySheet.showModal();
  historySheet.scrollTop = 0;
  loadHistory();
}
for (const trigger of document.querySelectorAll('[data-history], [aria-controls="bookings-sheet"]')) {
  trigger.addEventListener('click',()=>{
    trigger.closest('dialog')?.close();
    openHistory();
  });
}
refresh.onclick = ()=>loadHistory();
forget.onclick = ()=>{
  if (confirm('Clear all visits from this device? This cannot be undone. Your bookings and email links will stay active.')) loadHistory(true);
};
historySheet.addEventListener('close',()=>{
  stopHistory();
  list.replaceChildren();
  forget.hidden = true;
});
document.addEventListener('visibilitychange',()=>{
  if (!historySheet.open) return;
  if (document.hidden) clearTimeout(timer);
  else if (!refresh.disabled) loadHistory();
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

if (location.hash === '#bookings') tabs.querySelector('[aria-controls=bookings-sheet]').click();
