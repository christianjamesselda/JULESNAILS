const icons = {
  volume: 'M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q6 7 0 14',
  exit: 'M10 4H4v16h6 M9 12h12m-5-5 5 5-5 5',
  bin: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  history: 'M4 10a8.5 8.5 0 1 1 1 7M4 5v5h5m3-3v5l3 2',
  next: 'm9 5 7 7-7 7',
  bell: 'M18 9a6 6 0 0 0-12 0c0 5-3 6-3 8h18c0-2-3-3-3-8M10 20q2 3 4 0',
  bolt: 'M13 2 4 14h7l-1 8 10-13h-8z',
  image: 'M3 4h18v16H3zM3 17l6-6 4 4 4-5 4 5M15 8v.1',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'm15 5-7 7 7 7',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 16v-5M12 7.5v.2',
  send: 'M12 20V4M5 11l7-7 7 7',
  reply: 'M9 5 3 11l6 6M3 11h10q8 0 8 9',
  copy: 'M8 8h13v13H8zM4 15H3V3h12v1',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
};
const icon = (name) =>
  `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const time = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (d) => new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
const excerpt = (m) => m.body?.slice(0, 80) || 'Inspiration photo';
const replace = (el, html) => {
  if (el._html !== html) {
    el.innerHTML = html;
    el._html = html;
  }
};
export function create(host, owner, appointment) {
  const root = host.attachShadow({ mode: 'open' }),
    $ = (s) => root.querySelector(s);
  const dashboard = document.querySelector('#admin-dialog');
  // Some Safari privacy modes block storage even when the page can still use cookies.
  let storage;
  try {
    storage = window.localStorage;
    storage.setItem('jules-storage-check', '1');
    storage.removeItem('jules-storage-check');
  } catch {
    storage = {
      getItem(key) { return this[key] ?? null; },
      setItem(key, value) { this[key] = String(value); },
      removeItem(key) { delete this[key]; },
    };
  }
  // The shadow stylesheet loads independently. Keep Close within reach even on a stalled request.
  root.innerHTML = `<style>
    [hidden]{display:none!important}
    .float{position:fixed;inset:8vh 3vw auto;width:94vw;max-height:80vh;overflow:auto;z-index:1500;background:#fffafb}
    .float header{display:flex;align-items:center}
    .float .identity{flex:1}
    .float [data-hide]{min-width:44px;min-height:44px}
  </style><link rel="stylesheet" href="/chat.css?v=chat-15">
 ${owner ? '' : `<button type="button" class="launch" aria-expanded="false" aria-label="Chat with Jules" title="Chat with Jules">
   <svg viewBox="0 0 36 36" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
     <g class="message-mark">
       <path d="M22.2 5.6C20.8 5.2 19.4 5 17.8 5 9 5 2 10.7 2 18c0 3.4 1.5 6.3 4.1 8.6.1 2.1-.6 4.1-2.1 6.1 3.3-.2 6-1.1 8.1-2.7 1.8.6 3.7.9 5.7.9 8.8 0 15.8-5.7 15.8-12.9 0-1.7-.4-3.3-1.1-4.8"/>
       <g fill="currentColor" stroke="none">
         <circle cx="11.8" cy="18" r="1.55"/><circle cx="17.8" cy="18" r="1.55"/><circle cx="23.8" cy="18" r="1.55"/>
       </g>
       <path class="sparkle" fill="#C77692" stroke="none" d="M29 .5C29.9 5.3 30.7 6.1 35.5 7 30.7 7.9 29.9 8.7 29 13.5 28.1 8.7 27.3 7.9 22.5 7 27.3 6.1 28.1 5.3 29 .5Z"/>
     </g>
     <path class="close-mark" d="M8 8l20 20M28 8 8 28"/>
   </svg>
   <b aria-hidden="true"></b>
 </button>`}
 <section class="${owner ? 'desk' : 'float'}" ${owner ? '' : 'hidden'}>
 ${owner ? `<aside><label class="search">${icon('search')}<input type="search" placeholder="Search clients" aria-label="Search clients"></label><select aria-label="Filter conversations">${['All Messages', 'Unread', 'Inquiries', 'Pending Bookings', 'Confirmed', 'Completed', 'Archived'].map((s) => `<option>${s}</option>`).join('')}</select><button data-settings>${icon('settings')} Chat settings</button><div class="list">Loading…</div></aside>` : ''}
 <main><header>${owner ? `<button data-back aria-label="Back to inbox">${icon('back')}</button>` : ''}<b class="avatar">J</b><div class="identity"><strong>Jules Nail Studio</strong><small>Studio messages</small></div><button data-alerts hidden aria-label="Message notifications" title="Message notifications">${icon('bell')}</button><button data-info aria-label="Details and shared photos">${icon('info')}</button>${owner ? '' : `<button data-hide aria-label="Minimize chat">${icon('close')}</button>`}</header>
 <form hidden><h2>Let’s talk nails</h2><p>Use your booking email to keep your messages and appointments together.</p><input name="guest" placeholder="Your name" aria-label="Your name" required maxlength="80" autocomplete="name"><input name="email" aria-label="Email" placeholder="Email" type="email" required maxlength="120" autocomplete="email"><button class="rose">Email my private link</button><p role="status"></p></form>
 <button class="phone-prompt" data-alerts hidden>Get phone alerts for replies</button>
 <div class="card"></div><div class="history" tabindex="0" aria-label="Messages">${owner ? 'Select a conversation' : 'Loading…'}</div>
 <button hidden class="latest">New messages ↓</button><div class="typing" hidden><i></i><i></i><i></i></div>
 <footer hidden>${owner ? '<button data-quick aria-expanded="false">' + icon('bolt') + ' Quick replies</button>' : ''}<div class="suggest" ${owner ? 'hidden' : ''}></div><div class="quote"></div><div class="files"></div><div class="bar">
 <button data-pick aria-label="Attach photos"><svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5" fill="none"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="2"/><path d="m4 18 5-5 3 3 5-6 4 5"/></svg></button>
 <input type="file" accept="image/jpeg,image/webp,image/png" multiple hidden>
 <textarea rows="1" maxlength="3000" aria-label="Message" placeholder="Write a message..."></textarea>
 <button class="rose send" aria-label="Send message">${icon('send')}</button></div></footer>
 </main><article hidden></article></section><div class="toast" role="status" hidden></div>
 <button class="message-banner" hidden role="status"><b>Jules Nail Studio</b><span>New message · Open chat</span></button>
 <dialog class="alerts" aria-labelledby="alerts-title"><h2 id="alerts-title">Message notifications</h2><p role="status"></p>
 <button data-previews hidden aria-pressed="false">Show message previews</button>
 <small data-warning hidden>Anyone who can see your notifications may read the message, including on the lock screen.</small>
 <button class="rose" data-push>Allow notifications</button><button data-dismiss>Close</button></dialog>
 <dialog class="light"></dialog><dialog class="settings"></dialog>`;
  const fallback = $('style');
  const stylesheet = $('link');
  stylesheet.addEventListener('load', () => fallback.remove(), {once:true});
  const panel = $('section'),
    log = $('.history'),
    input = $('textarea'),
    toast = $('.toast'),
    info = $('article'),
    form = $('form');
  let booking = appointment,
    id = null,
    data,
    rows = [],
    more = false,
    list = [],
    active = owner,
    reply,
    files = [],
    nonce,
    busy = false,
    loading = false,
    version = 0,
    lastType = 0,
    timer,
    toastTimer,
    failed = false,
    initialized = false;
  // Keep a single chat entry point wherever the inline action is in view.
  const entry = owner ? null : document.querySelector('#chat-success, #booking-details [data-chat]');
  const launcher = $('.launch');
  const mobileTab = !owner && document.getElementById('tab-chat');
  const mobileLayout = matchMedia('(max-width:760px)');
  function syncChatBackground() {
    if (!mobileTab) return;
    const fullscreen = active && mobileLayout.matches;
    for (const node of document.querySelectorAll('body > :is(header,main,footer,.mobile-tabs)')) {
      node.inert = fullscreen;
    }
    document.dispatchEvent(new Event('chat-visibility'));
    if (fullscreen) {
      panel.setAttribute('role','dialog');
      panel.setAttribute('aria-modal','true');
      panel.setAttribute('aria-label','Chat with Jules');
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
      panel.removeAttribute('aria-label');
    }
  }
  if (mobileTab) {
    host.classList.add('tabbed-chat');
    mobileLayout.addEventListener('change', syncChatBackground);
  }
  let unread = 0;
  function labelLauncher() {
    const label = active ? 'Close chat' : 'Chat with Jules' + (unread ? ', ' + unread + ' unread' : '');
    if (launcher.title === label) return;
    launcher.setAttribute('aria-label', label);
    launcher.title = label;
  }
  function unreadCount(count) {
    if (unread === Number(count || 0)) return;
    unread = Number(count || 0);
    launcher.querySelector('b').textContent = unread > 99 ? '99+' : unread || '';
    labelLauncher();
    if (mobileTab) {
      mobileTab.toggleAttribute('data-unread', unread > 0);
      mobileTab.setAttribute('aria-label', unread ? `Chat, ${unread} unread` : 'Chat');
      document.querySelector('.mobile-alerts').toggleAttribute('data-unread', unread > 0);
      document.getElementById('mobile-inbox-status').textContent = unread
        ? `You have ${unread} unread message${unread === 1 ? '' : 's'} from Jules.`
        : 'You’re up to date with messages from Jules.';
    }
    if (!entry) return;
    if (count) entry.dataset.chatUnread = count;
    else delete entry.dataset.chatUnread;
  }
  if (!owner) {
    const bookingForm=document.querySelector('#booking-form');
    if(bookingForm)new IntersectionObserver(([item])=>{
      document.body.classList.toggle('booking-in-view',item.isIntersecting);
    }).observe(bookingForm);

    if(entry)new IntersectionObserver(([item])=>{
      launcher.hidden = item.isIntersecting;
    }).observe(entry);
  }
  const drafts = new Map();
  const note = (s) => {
    toast.textContent = s;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 5000);
  };
  const error = (e) => note(e.message || 'Please retry.');
  async function api(action, params = {}) {
    const headers = { 'content-type': 'application/json' };
    if (owner) headers['x-admin-key'] = sessionStorage.getItem('jules-admin-key') || '';
    const r = await fetch(action === 'image' ? data.mediaUrl : '/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, id, booking, ...params }),
      signal: AbortSignal.timeout?.(['guest','sync','list'].includes(action) ? 15000 : 30000),
    });
    const result = r.headers.get('content-type')?.includes('application/json')
      ? await r.json().catch(() => null) : null;
    if (result === null) {
      throw Object.assign(new Error('Chat is temporarily unavailable. Please try again.'), { status: r.status });
    }
    if (!r.ok) throw Object.assign(new Error(result.error || 'Chat unavailable'), { status: r.status });
    return result;
  }
  const visible = () =>
    active && !document.hidden && (owner ? dashboard.open && host.closest('.active') : !dashboard?.open);
  const bottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 64;
  const scroll = () => {
    log.scrollTop = log.scrollHeight;
    $('.latest').hidden = true;
  };
  const bubble = (m, i) => {
    const mine = m.studio === owner;
    const images = data.media.filter((p) => p.message == m.id);
    return `${!i || day(rows[i - 1].created) !== day(m.created) ? `<small class="date">${day(m.created)}</small>` : ''}
 <div class="bubble ${mine ? 'pink' : ''}" data-mid="${m.id}">
 ${m.reply ? `<button class="quoted" data-jump="${m.reply}">↳ ${esc(m.quote?.slice(0, 70) || 'Inspiration photo')}</button>` : ''}
 ${images.map(thumb).join('')}<div class="body">${esc(m.body)}</div>
 <small>${time(m.created)} ${mine ? (BigInt(data.seen ?? 0) >= BigInt(m.id) ? 'Seen' : BigInt(data.delivered ?? 0) >= BigInt(m.id) ? 'Delivered' : 'Sent') : ''}</small>
 <span class="tools"><button data-reply="${m.id}" aria-label="Reply">${icon('reply')}</button>${m.body ? `<button data-copy="${m.id}" aria-label="Copy message">${icon('copy')}</button>` : ''}</span></div>`;
  };
  const thumb = (p) =>
    `<button class="thumb" data-photo="${p.id}"><img alt="Nail inspiration" data-image="${p.id}"></button>`;
  const cache = new Map();
  const observer = new IntersectionObserver((entries) =>
    entries.forEach(async ({ target: t, isIntersecting: v }) => {
      if (!v) return;
      observer.unobserve(t);
      const key = t.dataset.image;
      try {
        if (!cache.has(key))
          cache.set(
            key,
            api('image', { image: key }).then((r) => r.src),
          );
        t.src = await cache.get(key);
        if (cache.size > 80) cache.delete(cache.keys().next().value);
      } catch {
        cache.delete(key);
        t.alt = 'Tap to open';
      }
    }),
  );
  function pictures(el) {
    el.querySelectorAll('img[data-image]:not([src])').forEach((t) => observer.observe(t));
  }
  function card(b) {
    return `<div><b>${esc(b.kind)} appointment · ${esc(b.status)}</b><br>${esc(b.day)} · ${esc(b.hour)} ${owner ? `<button data-view="${b.id}">View Booking</button>` : `<a target="_blank" rel="noopener" href="/booking-status.html#${b.id}">View Appointment</a>`}</div>`;
  }
  function render(older = false) {
    const pinned = bottom(),
      height = log.scrollHeight,
      top = log.scrollTop;
    const cfg = data.config,
      book = data.bookings.find((x) => x.id === booking) || data.bookings[0];
    $('header [data-alerts]').hidden = !data.push;
    $('.phone-prompt').hidden = owner || !data.push || (optedIn() && subscription && window.Notification?.permission === 'granted');
    $('header strong').textContent = owner ? data.name : 'Jules Nail Studio';
    $('.avatar').textContent = owner ? data.name[0]?.toUpperCase() : 'J';
    $('.identity small').textContent = owner
      ? data.guest
        ? 'New inquiry'
        : data.email || 'Client'
      : book
        ? 'Appointment chat'
        : 'Ask about designs & bookings';
    form.hidden = true;
    log.hidden = false;
    $('footer').hidden = false;
    replace($('.card'), book ? card(book) : '');
    const welcome = owner ? '' : `<div class="bubble body welcome">${esc(cfg.welcome)}</div>`;
    const html =
      (more ? '<button data-older>Earlier messages ↑</button>' : welcome) + rows.map(bubble).join('');
    if (log._html !== html) {
      observer.disconnect();
      replace(log, html);
      pictures(log);
      pictures(info);
      if (older) log.scrollTop = top + log.scrollHeight - height;
      else if (pinned || !initialized) scroll();
      else log.scrollTop = top;
    }
    $('.typing').hidden = !data.typing;
    if (owner) $('[data-quick]').hidden = !cfg.quick.length;
    replace(
      $('.suggest'),
      (owner ? cfg.quick : rows.length ? [] : cfg.starters)
        .map((s, i) => `<button data-fill="${i}" title="${esc(s)}">${esc(s)}</button>`)
        .join(''),
    );
    if (!info.hidden && info.dataset.count !== String(data.media.length)) details();
  }
  function details() {
    info.dataset.count = String(data.media.length);
    const notes = info.querySelector('textarea')?.value ?? data.notes;
    const archive = info.querySelector('input')?.checked ?? data.archived;
    replace(
      info,
      `<div class="detail-head"><h3>Chat details</h3><button data-info aria-label="Close chat details">${icon('close')}</button></div>
 <div class="contact"><span aria-hidden="true">${owner ? esc(data.name[0]?.toUpperCase()) : 'J'}</span><div><strong>${owner ? esc(data.name) : 'Jules Nail Studio'}</strong>${data.email ? '<small>' + esc(data.email) + '</small>' : ''}</div></div>
 <div class="options">
   <button data-sound role="switch" aria-checked="${storage.chatSound === 'on'}">${icon('volume')}<span>Chat sound</span><i aria-hidden="true"></i></button>
   ${data.push ? '<button data-alerts>' + icon('bell') + '<span>Message notifications</span>' + icon('next') + '</button>' : ''}
 </div>
 ${data.bookings.length ? '<div class="appointments"><h4>Appointments</h4>' + data.bookings.map(b => card(b) + (owner ? '<small>' + esc(b.id) + '</small>' : '')).join('') + '</div>' : ''}
 ${owner ? `<div class="client-notes"><label>Private notes<textarea rows="3" maxlength="5000" placeholder="Add a note for the studio">${esc(notes)}</textarea></label>
 <div><label><input type="checkbox" ${archive ? 'checked' : ''}> Archived</label><button class="rose" data-save>Save</button></div></div>` : ''}
 <div class="shared"><h4>Shared photos</h4>${data.media.length ? '<div class="photos">' + data.media.map(thumb).join('') + '</div>' : '<p>No photos yet</p>'}</div>
 <div class="options actions">
 ${owner ? '<button data-delete-thread>' + icon('bin') + '<span>Delete conversation</span></button>' : `
 ${data.guest ? '<button data-recover>' + icon('history') + '<span>Recover an earlier chat</span>' + icon('next') + '</button>' : data.scoped ? '' : '<button data-logout>' + icon('exit') + '<span>Sign out on all devices</span></button>'}
 <button data-end>${icon('exit')}<span>End chat on this device</span></button>`}
 </div>
 ${owner ? '' : data.guest ? '<p>Guest chats stay on this device for 7 days. Book here to link this chat to your appointment.</p>' : data.scoped ? '<p>Keep your booking link private. It opens this appointment and chat.</p>' : ''}`,
    );
    pictures(info);
  }
  function inbox() {
    const query = $('aside input').value.toLowerCase(),
      filter = $('aside select').selectedIndex;
    const filtered = list.filter(
      (t) =>
        (t.name + ' ' + t.email).toLowerCase().includes(query) &&
        (filter === 6
          ? t.archived
          : !t.archived &&
            [
              true,
              t.unread,
              !t.statuses,
              ...['pending', 'confirmed', 'completed'].map((s) => t.statuses?.includes(s)),
            ][filter]),
    );
    replace(
      $('.list'),
      filtered
        .map(
          (t) =>
            `<button class="thread ${id === t.id ? 'chosen' : ''}" data-thread="${t.id}"><b><span class="initial">${esc(t.name[0]?.toUpperCase())}</span> ${esc(t.name)} ${t.unread ? '<span class="count" aria-label="' + t.unread + ' unread">' + t.unread + '</span>' : ''}</b><small>${day(t.updated)} · ${time(t.updated)}</small><span>${t.photo ? icon('image') : ''}${esc(t.body || (t.photo ? 'Photo' : 'New conversation'))}</span><small>${esc(t.statuses?.[0] || 'Inquiry')}</small></button>`,
        )
        .join('') || '<p>No conversations yet</p>',
    );
    document.querySelector('#chat-count').textContent = list.reduce((n, t) => n + t.unread, 0) || '';
  }
  let sound;
  let bannerTimer;
  const alertTarget = () => owner ? 'owner' : id;
  // Keep the original subscription where possible. An endpoint belongs to one
  // conversation only, even when the phone opens another private booking link.
  let alertKey, previewKey, disabledKey, alertScope, profileTarget;
  function chooseProfile(separate = false) {
    const target = alertTarget();
    if (!target || (!separate && target === profileTarget)) return;
    const root = storage.getItem('jules-alerts');
    const second = owner ? 'jules-owner-alerts' : 'jules-alerts-' + target;
    const isolated = separate || storage.getItem(second + '-scope') ||
      (owner ? root !== 'owner' : root && root !== target);
    alertKey = isolated ? second : 'jules-alerts';
    alertScope = !isolated ? '/' : owner ? '/inbox-alerts/' : '/reply-alerts/' + target + '/';
    if (isolated) storage.setItem(second + '-scope','1');
    previewKey = alertKey + '-previews';
    disabledKey = alertKey + '-off';
    profileTarget = target;
    checkedTarget = subscription = null;
    nextCheck = 0;
  }
  const optedIn = () => alertTarget() && storage.getItem(alertKey) === alertTarget();
  const previewsOn = () => optedIn() && storage.getItem(previewKey) === alertTarget();
  let subscription, checkedTarget;
  async function alertRegistration() {
    const reg = await navigator.serviceWorker.register('/chat-sw.js', {
      scope:alertScope, updateViaCache:'none'
    });
    if (!reg.active) {
      const worker = reg.installing || reg.waiting;
      if (worker) await new Promise((resolve, reject) => {
        const timer = setTimeout(reject, 12000);
        function ready() {
          if (!['activated','redundant'].includes(worker.state)) return;
          clearTimeout(timer);
          worker.removeEventListener('statechange', ready);
          if (worker.state === 'activated') resolve();
          else reject();
        }
        worker.addEventListener('statechange', ready);
        ready();
      });
    }
    return reg;
  }
  async function registerAlerts(allowNew, preview = previewsOn()) {
    const target = alertTarget(), key = data.push;
    const reg = await alertRegistration();
    let sub = await reg.pushManager.getSubscription();
    if (target !== alertTarget()) return false;
    const existing = sub?.options?.applicationServerKey;
    if (existing && btoa(String.fromCharCode(...new Uint8Array(existing))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'') !== key.replace(/=+$/,'')) {
      if (!allowNew) return false;
      await sub.unsubscribe();
      sub = null;
    }
    if (!sub && allowNew) sub = await reg.pushManager.subscribe({
      userVisibleOnly:true, applicationServerKey:key
    });
    if (!sub || target !== alertTarget()) return false;
    try {
      await api('subscribe', {subscription:sub, preview});
    } catch (error) {
      if (error.status !== 409 || target !== alertTarget() || alertScope !== '/') throw error;
      chooseProfile(true);
      return registerAlerts(allowNew, preview);
    }
    if (target !== alertTarget()) return false;
    storage.setItem(alertKey,target);
    storage.removeItem(disabledKey);
    if (preview) storage.setItem(previewKey,target);
    else storage.removeItem(previewKey);
    checkedTarget = target;
    nextCheck = Date.now() + 15 * 60 * 1000;
    subscription = sub;
    $('.phone-prompt').hidden = true;
    return true;
  }
  let restoring = false, nextCheck = 0;
  function restoreAlerts() {
    // A fresh guest or booking can have a different thread on the same phone.
    // Use the existing device permission only for the open client conversation.
    // A new conversation starts with generic text and never inherits previews.
    const connect = !owner && (active || (storage.julesChat && !booking)) && !document.hidden && !dashboard?.open && id &&
      !storage.getItem(disabledKey) && storage.getItem(alertKey) !== 'owner';
    if (!data.push || (!optedIn() && !connect) || restoring || !('PushManager' in window) ||
        (checkedTarget === alertTarget() && Date.now() < nextCheck) ||
        window.Notification?.permission !== 'granted' || !navigator.serviceWorker) return;
    const target = alertTarget();
    restoring = true;
    registerAlerts(true).catch(() => {
      if (target !== alertTarget()) return;
      checkedTarget = target;
      nextCheck = Date.now() + 30000;
      subscription = null;
    }).finally(() => { restoring = false; });
  }

  // Show the OS alert even if push registration failed or the page just resumed.
  async function notifyReply(row) {
    const target = id;
    if (!target || !row?.studio || storage.getItem(disabledKey) ||
        window.Notification?.permission !== 'granted' || !navigator.serviceWorker) return;
    const mid = String(row.id);
    const tag = 'jules-chat-' + mid;
    const report = async () => {
      if (id !== target || storage.getItem(disabledKey) || storage.getItem(tag)) return;
      let reg = await navigator.serviceWorker.getRegistration(alertScope);
      if (!reg?.active || reg.scope !== new URL(alertScope,location.origin).href) reg = await alertRegistration();
      if (id !== target || storage.getItem(disabledKey)) return;
      const existing = await reg.getNotifications?.({tag}).catch(() => []);
      if (!existing?.length) {
        const preview = previewsOn() ? Array.from(row.body || 'Sent a photo').slice(0,140).join('') : '';
        await reg.showNotification('Jules Nail Studio', {
          body: preview ? 'Jules: ' + preview : 'Jules sent you a message',
          icon:'/assets/icon-192.png',badge:'/assets/alert-badge.png',tag,
          vibrate:[180,90,180],data:'chat'
        });
      }
      storage.setItem(tag, String(Date.now()));
    };
    try {
      if (navigator.locks) await navigator.locks.request(tag,report);
      else await report();
    } catch {
      if (active && id === target) note('Phone alert unavailable. Tap the bell to reconnect.');
    }
  }
  function alertOnce(key, text) {
    const run = () => {
      if (storage.getItem('chat-alert-' + key)) return;
      storage.setItem('chat-alert-' + key, '1');
      if (owner) note(text);
      else if (!active && !document.hidden && !dashboard?.open) {
        $('.message-banner').hidden = false;
        clearTimeout(bannerTimer);
        bannerTimer = setTimeout(() => $('.message-banner').hidden = true, 5500);
      }
      if (sound && storage.chatSound === 'on') {
        const o = sound.createOscillator(),
          g = sound.createGain();
        g.gain.value = 0.04;
        o.connect(g).connect(sound.destination);
        o.start();
        o.stop(sound.currentTime + 0.14);
      }
    };
    if (navigator.locks) navigator.locks.request('jules-alert', run);
    else run();
  }
  root.addEventListener('click', () => {
    if (window.AudioContext && storage.chatSound === 'on') {
      sound ??= new AudioContext();
      if (sound.state === 'suspended') sound.resume().catch(() => {});
    }
  });
  let recovering = false;
  let acknowledged;
  let previous,
    again = false;
  async function refresh() {
    clearTimeout(timer);
    if (loading) {
      again = true;
      return;
    }
    loading = true;
    const v = version;
    try {
      if (owner) {
        if (!dashboard.open) return;
        const fresh = await api('list');
        if (v !== version) return;
        if (id && !busy && !fresh.some(t => t.id === id)) {
          forgetThread(id);
          return;
        }
        if (previous)
          for (const t of fresh) {
            const old = previous.find((p) => p.id === t.id);
            if ((!old || (t.unread && old.last !== t.last)) && !t.studio)
              alertOnce(
                t.id + t.last,
                (old ? 'New message from ' : 'New conversation · ') + t.name + (t.photo ? ' · Photo' : ''),
              );
          }
        list = previous = fresh;
        inbox();
        if (v !== version || !id || !visible()) return;
      } else if (!active && !storage.julesChat) return;
      if (recovering) return;
      if (!owner && active && !booking && !id && !storage.julesChat) {
        const start = async () => {
          if (!storage.julesChat) {
            await api('guest');
            storage.julesChat = Date.now();
          }
        };
        if (navigator.locks) await navigator.locks.request('jules-guest', start);
        else await start();
      }
      const last = rows.at(-1)?.id;
      const result = await api('sync', {
        start: active,
        after: last,
        delivered: last,
        read: visible() && bottom() && document.hasFocus() && last !== acknowledged ? last : undefined,
      });
      if (v !== version) return;
      id = result.id;
      data = result;
      chooseProfile();
      restoreAlerts();
      if (managePhone && active) {
        managePhone = false;
        if (data.push) $('header [data-alerts]').click();
        else note('Phone alerts are unavailable. Please check chat here.');
      }
      if (!result.unread) acknowledged = last;
      if (!owner) {
        unreadCount(data.unread);
        if (!storage.julesChat) storage.julesChat = Date.now();
        if (data.unread) {
          const replies = data.rows.filter(row => row.studio).slice(-data.unread);
          const latest = replies.at(-1);
          if (latest && (initialized || Date.now() - Date.parse(latest.created) < 3600000)) {
            notifyReply(latest);
            if (initialized) alertOnce(id + latest.id, 'Jules sent you a message');
          }
        }
      }
      if (!last || data.more) {
        rows = data.rows;
        more = data.more;
      } else if (data.rows.length) {
        if (!bottom()) $('.latest').hidden = false;
        rows.push(...data.rows);
      }
      render();
      initialized = true;
      failed = false;
    } catch (e) {
      if (v !== version) return;
      if (!owner && e.status === 401) {
        unreadCount(0);
        info.hidden = true;
        info.innerHTML = '';
        info._html = null;
        light.close();
        cache.clear();
        replace(log, '');
        replace($('.card'), '');
        data = null;
        rows = [];
        id = null;
        if (!booking && active && !failed) {
          failed = true;
          try {
            const start = async () => {
              try {
                await api('sync', { id: null });
              } catch (err) {
                if (err.status !== 401) throw err;
                await api('guest');
              }
            };
            if (navigator.locks) await navigator.locks.request('jules-guest', start);
            else await start();
            again = true;
          } catch (err) {
            error(err);
            failed = false;
          }
          return;
        }
        if (!active) {
          failed = false;
          form.hidden = false;
          return;
        }
        form.hidden = false;
        log.hidden = true;
        $('footer').hidden = true;
        failed = true;
      } else if (!owner && active && !data && form.hidden) {
        replace(log, '<p role="status">Could not connect to chat.</p><button data-retry>Try again</button>');
        failed = true;
      } else if (!failed) {
        error(e);
        failed = true;
      }
    } finally {
      loading = false;
      if (v !== version || again) {
        again = false;
        timer = setTimeout(refresh, 0);
      } else if (owner ? dashboard.open : form.hidden && (active || storage.julesChat))
        timer = setTimeout(refresh, document.hidden ? 20000 : visible() && id ? 2200 : 8500);
    }
  }
  async function older() {
    const v = version;
    const r = await api('sync', { before: rows[0].id });
    if (v !== version) return;
    rows = [...r.rows, ...rows.filter((m) => !r.rows.some((n) => n.id === m.id))];
    more = r.more;
    render(true);
  }
  function forgetThread(removed) {
    booking = null;
    list = previous = list.filter(t => t.id !== removed);
    cache.clear();
    light.close();
    light.replaceChildren();
    select(null);
    drafts.delete(removed);
    inbox();
    replace(log, 'Select a conversation');
    $('aside input').focus({preventScroll:true});
  }

  function select(next) {
    if (busy) return;
    if (id && owner) drafts.set(id, { files, reply, value: input.value, nonce });
    recovering = false;
    version++;
    acknowledged = null;
    id = next;
    profileTarget = null;
    rows = [];
    initialized = false;
    data = null;
    more = false;
    failed = false;
    const draft = owner && drafts.get(id);
    files = draft?.files || [];
    reply = draft?.reply;
    input.value = draft?.value || '';
    nonce = draft?.nonce;
    info.hidden = true;
    info.innerHTML = '';
    info._html = null;
    panel.classList.toggle('selected', !!id);
    replace(log, 'Loading…');
    replace($('.card'), '');
    $('footer').hidden = true;
    $('.typing').hidden = true;
    preview();
    refresh();
  }
  let managePhone = false;
  function open(target, phone = false) {
    managePhone = phone;
    $('.message-banner').hidden = true;
    if (active && !phone && (!target || target === booking)) return;
    resize();
    host.classList.add('chat-open');
    panel.hidden = false;
    active = true;
    syncChatBackground();
    launcher.setAttribute('aria-expanded', 'true');
    labelLauncher();
    if (!booking && !data) {
      form.hidden = true;
      log.hidden = false;
      failed = false;
    }
    if (target && target !== booking) {
      booking = target;
      select(null);
    } else refresh();
    if (data && !$('.latest').hidden) note('New messages below');
    else if (data && !log.scrollTop) scroll();

    if (!form.hidden && !mobileLayout.matches) form.elements.guest.focus();
    else if (data && !mobileLayout.matches) input.focus();
    else if (mobileTab && mobileTab.getClientRects().length) $('[data-hide]').focus({preventScroll:true});
  }
  async function verify(token) {
    try {
      await api('verify', { token });
      storage.julesChat = Date.now();
      open();
    } catch {
      open();
      note('Link expired or already used. Request another link.');
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const msg = form.querySelector('p[role]'),
      button = form.querySelector('button');
    button.disabled = true;
    msg.textContent = 'Sending…';
    try {
      await api('login', { name: form.elements.guest.value, email: form.elements.email.value });
      msg.textContent =
        'Check your inbox for a private link. Open it within 15 minutes, then return here to continue booking.';
    } catch (e) {
      msg.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };

  function preview() {
    $('.quote').innerHTML = reply ? `<button data-cancel>× Replying to ${esc(excerpt(reply))}</button>` : '';
    $('.files').innerHTML = files
      .map(
        (f, i) =>
          `<button data-remove="${i}" aria-label="Remove photo ${i + 1}"><img src="${f.preview}" alt=""> ×</button>`,
      )
      .join('');
  }
  const picker = $('[type=file]');
  async function attach(items) {
    if (busy || !data) return;
    busy = true;
    try {
      for (const f of items) {
        if (
          files.length >= data.maxImages ||
          f.size > data.maxMB * 1048576 ||
          !['image/jpeg', 'image/png', 'image/webp'].includes(f.type)
        )
          throw Error(`Choose up to ${data.maxImages} JPG, PNG or WebP photos, each up to ${data.maxMB} MB.`);
        const bitmap = await createImageBitmap(f);
        function encode(edge, q) {
          const c = document.createElement('canvas'),
            scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
          c.width = Math.max(1, Math.round(bitmap.width * scale));
          c.height = Math.max(1, Math.round(bitmap.height * scale));
          const ctx = c.getContext('2d');
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(bitmap, 0, 0, c.width, c.height);
          return c.toDataURL('image/jpeg', q);
        }
        let photo = encode(2200, 0.92);
        for (const size of [1750, 1400, 1100]) {
          if (photo.length <= Math.min(4100000, (data.maxMB * 1048576 * 4) / 3)) break;
          photo = encode(size, 0.85);
        }
        files.push({ photo, preview: encode(300, 0.8) });
        bitmap.close();
        preview();
      }
    } catch (e) {
      error(e);
    } finally {
      busy = false;
      picker.value = '';
    }
  }
  picker.onchange = () => attach([...picker.files]);
  panel.ondragover = (e) => e.preventDefault();
  panel.ondrop = (e) => {
    e.preventDefault();
    attach([...e.dataTransfer.files]);
  };
  async function send() {
    if (busy || !data || (!input.value.trim() && !files.length)) return;
    busy = input.disabled = true;
    const btn = $('.send');
    try {
      nonce ??= crypto.randomUUID();
      for (const [i, f] of files.entries()) {
        btn.textContent = i + 1 + '/' + files.length;
        f.id ??= (await api('upload', { photo: f.photo, preview: f.preview })).id;
      }
      if (!owner && !restoring) {
        nextCheck = 0;
        restoreAlerts();
      }
      const sent = await api('send', { body: input.value, reply: reply?.id, images: files.map((f) => f.id), nonce });
      if (owner && sent.phone === 'unregistered') note('Reply saved. No phone has enabled alerts for this chat.');
      if (owner && sent.phone === 'failed') note('Reply saved. Phone delivery failed. Ask the client to reconnect alerts.');
      input.value = '';
      input.style.height = '';
      files = [];
      reply = nonce = null;
      preview();
      scroll();
      refresh();
      btn.innerHTML = icon('send');
    } catch (e) {
      error(e);
      btn.textContent = 'Retry';
    } finally {
      busy = input.disabled = false;
      if (visible() && !mobileLayout.matches) input.focus({preventScroll:true});
    }
  }
  input.oninput = () => {
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
    if (Date.now() - lastType > 2200) {
      lastType = Date.now();
      api('typing').catch(() => {});
    }
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !matchMedia('(pointer:coarse)').matches) {
      e.preventDefault();
      send();
    }
  };
  // Keep the newest reply visible as the keyboard and composer change height.
  let followLatest = true;
  new ResizeObserver(() => {
    if (active && followLatest && log.clientHeight && !bottom()) scroll();
  }).observe(log);
  log.onscroll = () => {
    followLatest = bottom();
    if (followLatest) $('.latest').hidden = true;
  };
  const light = $('.light');
  let imageIndex = 0;
  async function show(index) {
    const all = data.media;
    imageIndex = (index + all.length) % all.length;
    const key = all[imageIndex].id;
    if (!light.open) light.showModal();
    light.textContent = 'Loading photo…';
    const { src } = await api('image', { image: key, full: true });
    if (data.media[imageIndex]?.id !== key) return;
    light.innerHTML = `<button data-close>Close ×</button><button data-prev aria-label="Previous photo">‹</button> ${imageIndex + 1}/${all.length} <button data-next aria-label="Next photo">›</button><a download="Jules.jpg">Download</a><button data-zoom>Zoom</button><div><img alt="Nail inspiration"></div>${owner && data.bookings.length ? `<select aria-label="Appointment">${data.bookings.map((b) => `<option value="${b.id}">${esc(b.day)} ${esc(b.hour)}</option>`).join('')}</select><button data-reference="${key}">Use as design reference</button>` : ''}`;
    light.querySelector('img').src = light.querySelector('a').href = src;
  }
  let touch;
  light.ontouchstart = (e) => (touch = e.touches[0].clientX);
  light.ontouchend = (e) => {
    const dx = e.changedTouches[0].clientX - touch;
    if (Math.abs(dx) > 65 && !light.querySelector('.zoom')) show(imageIndex + (dx < 0 ? 1 : -1)).catch(error);
  };
  const settings = $('.settings');
  async function configure() {
    const cfg = data?.config || (await api('config'));
    settings.innerHTML = `<h2>Chat settings</h2><label>Welcome<textarea rows="6">${esc(cfg.welcome)}</textarea></label><label>Suggested questions · one per line<textarea rows="5">${esc(cfg.starters.join('\n'))}</textarea></label><label>Quick replies · one per line<textarea rows="9">${esc(cfg.quick.join('\n'))}</textarea></label><button data-config>Save changes</button><button data-dismiss>Cancel</button>`;
    settings.showModal();
  }
  let hold;
  log.onpointerdown = (e) => {
    const el = e.target.closest('[data-mid]');
    if (el && e.pointerType === 'touch')
      hold = setTimeout(() => el.querySelector('[data-reply]').click(), 550);
  };
  log.onpointermove = log.onpointerup = log.onpointercancel = () => clearTimeout(hold);
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const d = btn.dataset;
    try {
      if ('retry' in d) {
        replace(log, 'Connecting...');
        failed = false;
        return refresh();
      }
      if (btn.matches('.message-banner')) return open();
      if (btn.matches('.launch')) {
        if (active) $('[data-hide]').click();
        else open();
        return;
      }
      if ('deleteThread' in d && owner && id && data && !busy) {
        const removed = id;
        const name = data.name || 'this client';
        if (!confirm('Permanently delete the conversation with ' + name + '? Messages, shared chat photos and private chat notes will be removed for both sides. Bookings will stay. This cannot be undone.')) return;
        busy = btn.disabled = true;
        try {
          await api('delete-thread', {id:removed,confirm:removed,booking:null});
        } finally { busy = btn.disabled = false; }
        if (id === removed) forgetThread(removed);
        note('Conversation deleted. Bookings kept.');
        return;
      }
      if ('end' in d && !owner && !busy) {
        if (!confirm('Clear this chat and drafts from this device? Jules keeps the studio record. Guest chats may be unrecoverable.')) return;
        busy = true;
        try {
          if (optedIn()) {
            const sub = await (await alertRegistration()).pushManager.getSubscription();
            if (sub) await api('unsubscribe',{endpoint:sub.endpoint});
            storage.removeItem(previewKey);
            storage.setItem(disabledKey,'1');
            storage.removeItem(alertKey);
            subscription = checkedTarget = null;
          }
          await api('guest', { id:null, booking:null, fresh:true });
        } finally { busy = false; }
        booking = null;
        storage.julesChat = Date.now();
        form.reset();
        cache.clear();
        light.replaceChildren();
        unreadCount(0);
        $('[data-hide]').click();
        select(null);
        return;
      }
      if ('recover' in d) {
        recovering = true;
        info.hidden = true;
        form.hidden = false;
        log.hidden = true;
        $('footer').hidden = true;
        form.elements.guest.focus();
      }
      if (btn.matches('.latest')) scroll();
      if (btn.matches('.send')) send();
      if ('hide' in d) {
        managePhone = false;
        root.activeElement?.blur();
        if (location.hash === '#chat') history.replaceState(null, '', location.pathname + location.search);
        host.classList.remove('chat-open');
        panel.hidden = true;
        active = false;
        syncChatBackground();
        launcher.setAttribute('aria-expanded', 'false');
        labelLauncher();
        if (recovering) {
          recovering = false;
          form.hidden = true;
          log.hidden = false;
          $('footer').hidden = !data;
        }
        const target = mobileTab && mobileTab.getClientRects().length ? mobileTab : launcher.hidden ? entry : launcher;
        target?.focus({preventScroll:true});
      }
      if ('back' in d) select(null);
      if (d.thread) {
        booking = null;
        select(d.thread);
      }
      if (d.view) window.dispatchEvent(new CustomEvent('chat-booking', { detail: d.view }));
      if ('info' in d && data) {
        info.hidden = !info.hidden;
        if (!info.hidden) details();
      }
      if ('save' in d) {
        await api('notes', {
          notes: info.querySelector('textarea').value,
          archived: info.querySelector('input').checked,
        });
        note('Saved');
        info.hidden = true;
        refresh();
      }
      if ('older' in d) await older();
      if (d.jump) {
        while (more && !log.querySelector('[data-mid="' + d.jump + '"]')) await older();
        const target = log.querySelector('[data-mid="' + d.jump + '"]');
        target?.scrollIntoView({ block: 'center' });
        target?.querySelector('button')?.focus({ preventScroll: true });
      }
      if (d.reply) {
        reply = rows.find((m) => m.id == d.reply);
        preview();
        input.focus();
      }
      if (d.copy) {
        await navigator.clipboard.writeText(rows.find((m) => m.id == d.copy).body);
        note('Copied');
      }
      if ('cancel' in d && !busy) {
        reply = null;
        preview();
      }
      if ('pick' in d) picker.click();
      if (d.remove && !busy) {
        files.splice(+d.remove, 1);
        preview();
      }
      if ('quick' in d) {
        $('.suggest').hidden = !$('.suggest').hidden;
        btn.setAttribute('aria-expanded', String(!$('.suggest').hidden));
      }
      if (d.fill && !busy) {
        if (owner) {
          $('.suggest').hidden = true;
          $('[data-quick]').setAttribute('aria-expanded', 'false');
        }
        input.value = (owner ? data.config.quick : data.config.starters)[d.fill];
        input.oninput();
        input.focus();
      }
      if (d.photo) await show(data.media.findIndex((m) => m.id === d.photo));
      if ('close' in d) light.close();
      if ('prev' in d) await show(imageIndex - 1);
      if ('next' in d) await show(imageIndex + 1);
      if ('zoom' in d) light.querySelector('img').classList.toggle('zoom');
      if (d.reference && confirm('Replace this appointment’s reference photo?')) {
        await api('reference', { image: d.reference, booking: light.querySelector('select').value });
        light.close();
        note('Design reference saved');
      }
      if ('settings' in d) await configure();
      if ('dismiss' in d) settings.close();
      if ('config' in d) {
        const [welcome, starters, quick] = [...settings.querySelectorAll('textarea')].map((t) => t.value);
        const lines = (s) =>
          s
            .split('\n')
            .map((v) => v.trim())
            .filter(Boolean);
        await api('settings', { welcome, starters: lines(starters), quick: lines(quick) });
        settings.close();
        note('Chat settings saved');
        refresh();
      }
      if ('sound' in d) {
        storage.chatSound = storage.chatSound === 'on' ? 'off' : 'on';
        btn.setAttribute('aria-checked', String(storage.chatSound === 'on'));
      }
      const alerts = $('.alerts');
      const message = $('.alerts p');
      const enable = $('.alerts [data-push]');
      const previews = $('.alerts [data-previews]');
      function showPreviews(visible) {
        previews.hidden = $('.alerts [data-warning]').hidden = !visible;
        previews.setAttribute('aria-pressed', String(!!previewsOn()));
        previews.textContent = previewsOn() ? 'Hide message previews' : 'Show message previews';
      }
      if ('previews' in d) {
        previews.disabled = enable.disabled = true;
        try {
          if (!await registerAlerts(false, !previewsOn())) throw Error();
          showPreviews(true);
          message.textContent = previewsOn() ? 'Message previews are on.' : 'Message previews are off.';
        } catch { message.textContent = 'Could not save your choice. Please try again.'; }
        finally { previews.disabled = enable.disabled = false; }
        return;
      }
      if ('dismiss' in d) return alerts.close();
      if ('alerts' in d) {
        const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
        const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const install = ios && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;
        const denied = supported && Notification.permission === 'denied';
        enable.hidden = install || !supported || denied;
        enable.disabled = true;
        enable.textContent = 'Allow notifications';
        message.textContent = install ? 'In Safari, tap Share, then Add to Home Screen. Open Jules from the Home Screen and tap the bell again.'
          : !supported ? 'This browser does not support phone notifications. You can still see new messages here.'
          : denied ? 'Allow notifications for this site in your browser or device settings, then try again.'
          : 'Checking this device…';
        showPreviews(false);
        alerts.showModal();
        if (enable.hidden) return;
        try {
          const on = Notification.permission === 'granted' && optedIn() && await registerAlerts(true);
          showPreviews(on);
          enable.dataset.enabled = on ? 'yes' : 'no';
          enable.textContent = on ? 'Turn off on this device' : 'Allow notifications';
          enable.classList.toggle('rose', !on);
          message.textContent = on ? 'Notifications are on for this device.'
            : 'Get an alert when ' + (owner ? 'a client sends a message' : 'Jules replies or confirms, changes or cancels a linked booking') + ', even when the site is closed. Message text stays private.';
        } catch {
          enable.dataset.enabled = 'no';
          message.textContent = 'Could not verify notifications. Tap Allow notifications to reconnect.';
        } finally { enable.disabled = false; }
        return;
      }
      if ('push' in d) {
        enable.disabled = true;
        try {
          if (enable.dataset.enabled === 'yes') {
            await api('unsubscribe',{endpoint:subscription.endpoint});
            storage.removeItem(previewKey);
            storage.setItem(disabledKey,'1');
            storage.removeItem(alertKey);
            showPreviews(false);
            await subscription.unsubscribe();
            subscription = checkedTarget = null;
            $('.phone-prompt').hidden = owner;
            message.textContent = 'Notifications turned off on this device.';
          } else {
            if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
              message.textContent = 'Notifications are off. You can allow them later in device settings.';
              return;
            }
            if (!await registerAlerts(true)) throw Error();
            showPreviews(true);
            message.textContent = 'Notifications are on for this device.';
          }
          const on = !!subscription && optedIn();
          enable.dataset.enabled = on ? 'yes' : 'no';
          enable.textContent = on ? 'Turn off on this device' : 'Allow notifications';
          enable.classList.toggle('rose', !on);
        } catch {
          message.textContent = 'Could not update alerts. Check your connection and notification settings, then try again.';
        } finally { enable.disabled = false; }
        return;
      }
      if ('logout' in d) {
        await api('logout');
        storage.setItem(disabledKey,'1');
        storage.removeItem(previewKey);
        storage.removeItem(alertKey);
        storage.removeItem('julesChat');
        select(null);
      }
    } catch (e) {
      if (light.open) light.close();
      if (settings.open) settings.close();
      error(e);
    }
  });
  if (owner) {
    $('aside input').oninput = $('aside select').onchange = inbox;
    new MutationObserver(refresh).observe(host.parentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !owner && !light.open && !settings.open && !panel.hidden) {
      if (!info.hidden) info.hidden = true;
      else $('[data-hide]').click();
    }
  });
  window.addEventListener('online', () => { nextCheck = 0; refresh(); });
  window.addEventListener('offline', () => note('Offline · Your draft is here. Retry when connected.'));
  document.addEventListener('visibilitychange', refresh);
  // Safari fires scroll and resize together while the address bar or keyboard moves.
  let frame, lastHeight, lastTop;
  function resize() {
    const viewport = window.visualViewport;
    const height = Math.round(viewport?.height || innerHeight);
    const top = Math.max(0, Math.round(viewport?.offsetTop || 0));
    if (height === lastHeight && top === lastTop) return;
    lastHeight = height;
    lastTop = top;
    if (owner) {
      dashboard.style.setProperty('--chat-height',height + 'px');
      dashboard.style.setProperty('--chat-offset',top + 'px');
    }
    host.toggleAttribute('compact', height < 550);
    host.style.setProperty('--vh', height + 'px');
    host.style.setProperty('--top', top + 'px');
  }
  function scheduleResize() {
    if (frame || (owner ? !dashboard.open : !active)) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      resize();
    });
  }
  resize();
  window.visualViewport?.addEventListener('resize', scheduleResize);
  window.visualViewport?.addEventListener('scroll', scheduleResize);
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      scheduleResize();
      refresh();
    }
  });
  refresh();
  return {
    open,
    verify,
    refresh,
    reset: () => select(null),
    booking: async (target) => {
      try {
        const r = await api('open', { booking: target });
        booking = target;
        select(r.id);
      } catch (e) {
        error(e);
      }
    },
  };
}
