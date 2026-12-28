import { bookingActions, setupBookingActions } from './lib/client/booking-actions.js?v=history-2';
import { setupVisit, showStatus } from './lib/client/visit.js?v=booking-9';
import { appointmentMinutes, formatTime, timeMinutes } from './lib/time.js?v=3-hour-visits';
import { setupDatePicker } from './lib/client/date-picker.js?v=startup-10';
import { renderIcons, revealStudioContent } from './lib/client/studio-design.js?v=3';
import { setupOwnerCalendar } from './lib/client/owner-calendar.js?v=2';
import { compressImage } from './lib/client/compress-image.js?v=1';
import { setupExtraBooking } from './lib/client/extra-booking.js?v=appointments-1';
import { cancellationDeadline } from './lib/booking-cancellation.js';

(() => {
  const form = document.getElementById('booking-form');
  const dateInput = form.elements.date;
  const timeSlots = document.getElementById('time-slots');
  const successPanel = document.getElementById('booking-success');
  const bookingError = document.getElementById('booking-error');
  let settings = null;
  let selectedTime = '';
  let adminKey = sessionStorage.getItem('jules-admin-key') || '';
  let adminRequests = [];
  const needsReview = row => row.status === 'pending' || Boolean(row.change);
  let bookingPage = 0;
  const pendingUpdates = new Set();
  function setBusy(id, busy) {
    if (busy) pendingUpdates.add(id);
    else pendingUpdates.delete(id);
    const card = document.querySelector('[data-booking-card="' + CSS.escape(id) + '"]');
    if (!card) return;
    card.setAttribute('aria-busy', String(busy));
    card.querySelectorAll('button').forEach(button => { button.disabled = busy; });
  }
  const bookingsPerPage = 5;

  const api = async (path, options = {}) => {
    const response = await fetch(path, {
      ...(!options.method || options.method === 'GET' ? {signal:AbortSignal.timeout(20000)} : {}),
      ...options,
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
    });
    const body = await response.json().catch(() => ({ error: 'The server returned an invalid response.' }));
    if (!response.ok) {
      const error = new Error(body.error || 'Something went wrong. Please try again.');
      error.status = response.status;
      throw error;
    }
    return body;
  };
  const auth = () => ({ 'x-admin-key': adminKey });
  let portfolio;
  let loadOwnerReviews;
  const manilaDate = date => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(date);
  const ownerCalendar = setupOwnerCalendar(() => manilaDate(new Date()), openCalendarBooking);
  const escapeHTML = value => String(value || '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  document.getElementById('share-url').value = location.href.split('#')[0];
  const datePicker = setupDatePicker({ api, input: dateInput, today: manilaDate(new Date()), onSelect: fillSlots });
  renderIcons();
  const visit = setupVisit(form,api,auth);
  revealStudioContent(document.querySelector('.studio-hero-copy'));
  setupExtraBooking({
    api, auth, today: () => manilaDate(new Date()),
    onManualSaved(result) {
      document.getElementById('booking-filter').value = result.status;
      bookingPage = 0;
      renderRequests();
      refreshBookingAvailability();
    },
  });


  const slotNote = document.getElementById('slot-note');
  async function fillSlots() {
    const selectedDate = dateInput.value;
    selectedTime = '';
    visit.schedule();
    timeSlots.replaceChildren();
    if (!selectedDate) {
      document.getElementById('slot-note').textContent = '';
      timeSlots.replaceChildren();
      return;
    }

    timeSlots.innerHTML = '<span class="slot-placeholder">Loading available times…</span>';
    document.getElementById('slot-note').textContent = 'Checking availability…';
    try {
      const result = await api(`/api/bookings?date=${encodeURIComponent(selectedDate)}`);
      if (dateInput.value !== selectedDate) return;
      if (!result.slots.length) {
        datePicker.markUnavailable(selectedDate);
        timeSlots.innerHTML = '<span class="slot-placeholder">No open times on this date</span>';
        document.getElementById('slot-note').textContent = 'Please choose another date.';
        return;
      }
      timeSlots.replaceChildren(...result.slots.map(time => {
        const button = document.createElement('button');
        button.className = 'time-option';
        button.type = 'button';
        button.setAttribute('aria-pressed', 'false');
        button.textContent = formatTime(time);
        button.addEventListener('click', () => {
          selectedTime = time;
          visit.schedule(selectedDate,time);
          timeSlots.querySelectorAll('.time-option').forEach(option => {
            option.setAttribute('aria-pressed', String(option === button));
          });
          const day = new Date(selectedDate + 'T12:00:00+08:00').toLocaleDateString('en-PH', {
            weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Asia/Manila',
          });
          const overnight = timeMinutes(time) + appointmentMinutes >= 1440 ? ' (next day)' : '';
          slotNote.textContent = day + ' · ' + formatTime(time) + ' – ' + formatTime(time, appointmentMinutes) + overnight + '. Jules will confirm your request by email.';
          revealStudioContent(slotNote, 4);
        });
        return button;
      }));
      document.getElementById('slot-note').textContent = `${result.slots.length} start times available. Each appointment lasts ${appointmentMinutes / 60} hours.`;
    } catch (error) {
      if (dateInput.value !== selectedDate) return;
      timeSlots.innerHTML = `<span class="slot-placeholder">${escapeHTML(error.message)}</span>`;
      document.getElementById('slot-note').textContent = error.message;
    }
  }

  async function refreshBookingAvailability() {
    datePicker.refresh();
    await fillSlots();
  }

  function showBookingError(message) {
    bookingError.textContent = message;
    bookingError.hidden = false;
    bookingError.focus();
  }

  form.elements.reference.addEventListener('change', () => {
    const file = form.elements.reference.files[0];
    document.getElementById('file-name').textContent = file
      ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB selected`
      : 'JPG, PNG, or WebP. Maximum 8 MB.';
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    bookingError.hidden = true;
    if (!dateInput.value) {
      document.getElementById('slot-note').textContent = 'Choose an available date to continue.';
      document.getElementById('booking-month').focus();
      return;
    }
    if (!selectedTime) {
      document.getElementById('slot-note').textContent = 'Choose one of the available start times to continue.';
      (timeSlots.querySelector('.time-option') || timeSlots).focus();
      return;
    }
    const file = form.elements.reference.files[0];
    if (file && file.size > 8 * 1024 * 1024) {
      showBookingError('Choose a reference photo smaller than 8 MB.');
      return;
    }

    const submit = form.querySelector('[type="submit"]');
    const submitContent = [...submit.childNodes];
    const bookingDate = dateInput.value;
    const bookingTime = selectedTime;
    submit.disabled = true;
    submit.textContent = 'Sending request…';
    try {
      const photoData = file ? await compressImage(file) : '';
      const result = await api('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          name: form.elements.name.value.trim(),
          email: form.elements.email.value.trim(),
          date: bookingDate,
          time: bookingTime,
          notes: visit.notes(),
          photoName: file?.name || '',
          photoData
        })
      });
      form.hidden = true;
      showStatus(result.status || 'pending');
      successPanel.hidden = false;
      document.body.classList.add('receipt-view');
      const statusLink = document.getElementById('success-booking-link');
      const changeLink = document.getElementById('success-change-link');
      const cancelLink = document.getElementById('success-cancel-link');
      statusLink.hidden = changeLink.hidden = !result.id;
      const start = Date.parse(`${bookingDate}T${bookingTime}:00+08:00`);
      cancelLink.hidden = !result.id || Date.now() > cancellationDeadline(start);
      if (result.id) {
        statusLink.href = `booking-status.html#${encodeURIComponent(result.id)}`;
        document.getElementById('chat-success').hidden = false;
        document.getElementById('chat-success').dataset.booking = result.id;
        changeLink.href = `${statusLink.href}/change`;
        cancelLink.href = `${statusLink.href}/cancel`;
      }
      revealStudioContent(successPanel);
      const messages = result.receiptSent
        ? ['We emailed your receipt. Jules will email you again if she confirms your appointment.']
        : ['We saved your request but couldn’t verify receipt delivery. Keep your private booking link to check for updates.'];
      if (!result.notificationSent) messages.push('Jules’ email alert could not be sent, so please contact her directly about your request.');
      document.getElementById('success-message').textContent = messages.join(' ');
      const date = new Date(`${bookingDate}T12:00:00+08:00`);
      const appointment = document.getElementById('success-appointment');
      appointment.dateTime = `${bookingDate}T${bookingTime}+08:00`;
      appointment.textContent = `${date.toLocaleDateString(undefined, {
        weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila'
      })}`;
      const startLabel = document.createElement('span');
      startLabel.textContent = formatTime(bookingTime);
      appointment.append(startLabel);
      document.getElementById('success-email').textContent = form.elements.email.value.trim();
      datePicker.refresh();
      document.getElementById('booking-success-title').focus({ preventScroll:true });
      window.scrollTo({top:0,behavior:'instant'});
    } catch (error) {
      showBookingError(error.message);
      if (/time|date|available|booked/i.test(error.message)) {
        await refreshBookingAvailability();
      }
    } finally {
      submit.disabled = false;
      submit.replaceChildren(...submitContent);
    }
  });

  for (const home of document.querySelectorAll('[data-dashboard]')) {
    home.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      home.closest('dialog')?.close();
      if (!successPanel.hidden) {
        successPanel.hidden = true;
        document.body.classList.remove('receipt-view');
        form.reset();
        form.hidden = false;
        form.elements.reference.dispatchEvent(new Event('change'));
        datePicker.clear();
        fillSlots();
      }
      history.replaceState(null, '', location.pathname + location.search);
      document.querySelector('.studio-logo').focus({preventScroll:true});
      window.scrollTo({top:0,behavior:'instant'});
    });
  }

  const dialog = document.getElementById('admin-dialog');
  const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)');
  const showInstall = () => {
    const inApp = installed.matches || navigator.standalone || document.referrer.startsWith('android-app://');
    document.querySelectorAll('.studio-install').forEach(link => { link.hidden = !!inApp; });
  };
  showInstall();
  installed.addEventListener('change', showInstall);
  window.addEventListener('appinstalled', () => {
    document.querySelectorAll('.studio-install').forEach(link => { link.hidden = true; });
  });

  // The owner can try both paths locally. No payment or appointment API is used.
  function setupDepositPreview(panel) {
    const amount = panel.querySelector('[type=number]');
    const file = panel.querySelector('[type=file]');
    const optional = panel.querySelector('[type=checkbox]');
    const qr = panel.querySelector('img');
    const step = qr.parentElement;
    const submit = panel.querySelector('button');
    const status = panel.querySelector('output');
    let imageURL;
    function update() {
      step.hidden = !optional.checked;
      const valid = amount.value && amount.validity.valid;
      step.querySelector('b').textContent = valid
        ? 'Downpayment ' + amount.valueAsNumber.toLocaleString('en-PH', {style:'currency',currency:'PHP'})
        : 'Enter a downpayment amount above.';
      submit.textContent = optional.checked ? 'Simulate downpayment' : 'Continue without payment';
      submit.disabled = optional.checked && (!valid || qr.hidden);
      status.textContent = optional.checked && qr.hidden ? 'Choose a QR image to test this step.' : '';
    }
    function clearImage() {
      if (imageURL) URL.revokeObjectURL(imageURL);
      imageURL = null;
      qr.hidden = true;
      qr.removeAttribute('src');
    }
    file.onchange = () => {
      clearImage();
      update();
      const photo = file.files[0];
      if (!photo) return;
      if (!['image/png','image/jpeg','image/webp'].includes(photo.type) || photo.size > 8 * 1024 * 1024) {
        status.textContent = 'Choose a JPG, PNG or WebP up to 8 MB.';
        return;
      }
      imageURL = URL.createObjectURL(photo);
      qr.src = imageURL;
    };
    qr.onload = () => { qr.hidden = false; update(); };
    qr.onerror = () => { clearImage(); update(); status.textContent = 'Cannot open this image.'; };
    optional.onchange = amount.oninput = update;
    submit.onclick = () => {
      status.textContent = optional.checked
        ? 'Test complete. A payment would need verification. No booking was made.'
        : 'Test complete. The request would go to Jules without payment.';
    };
    const reset = () => {
      clearImage();
      file.value = amount.value = '';
      optional.checked = false;
      update();
    };
    panel.ontoggle = () => { if (!panel.open) reset(); };
    dialog.addEventListener('close', () => { panel.open = false; reset(); });
  }
  setupDepositPreview(dialog.querySelector('.deposit-preview'));

  const sidebar = document.getElementById('admin-sidebar');
  const drawer = document.getElementById('admin-drawer');
  const menuButton = document.getElementById('admin-menu');
  const ownerNavigation = document.getElementById('admin-navigation');
  const ownerMenu = ownerNavigation.querySelector('.admin-nav');
  const ownerTabs = [...ownerMenu.querySelectorAll('.admin-tab')];
  const shortcuts = ['requests', 'calendar', 'messages', 'portfolio']
    .map(name => ownerMenu.querySelector(`[data-tab="${name}"]`));
  const compactDashboard = matchMedia('(max-width: 760px)');
  const ownerButton = document.getElementById('admin-open');
  const signInDialog = document.getElementById('owner-sign-in');
  const signInForm = document.getElementById('owner-sign-in-form');
  const passwordInput = document.getElementById('owner-password');
  const signInError = document.getElementById('owner-sign-in-error');
  const signInStatus = document.getElementById('owner-sign-in-status');
  const passwordToggle = document.getElementById('owner-password-toggle');
  let signInRequest;

  function placeOwnerNavigation() {
    const host = compactDashboard.matches ? drawer : sidebar;
    if (ownerNavigation.parentElement === host) return;
    const focused = ownerNavigation.contains(document.activeElement)
      || menuButton.parentElement.contains(document.activeElement) || drawer.open;
    if (drawer.open) {
      drawer.close();
      menuButton.setAttribute('aria-expanded', 'false');
    }
    host.append(ownerNavigation);
    // Move the original controls so deep links, unread counts and active state stay in sync.
    if (compactDashboard.matches) menuButton.before(...shortcuts);
    else ownerMenu.append(...ownerTabs);
    if (dialog.open && focused) {
      const active = ownerTabs.find(tab => tab.classList.contains('active'));
      const target = compactDashboard.matches && !shortcuts.includes(active) ? menuButton : active;
      target?.focus({ preventScroll: true });
    }
  }
  compactDashboard.addEventListener('change', placeOwnerNavigation);
  placeOwnerNavigation();
  // Give the conversation the available height when the phone keyboard opens.
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', () => {
    dialog.classList.toggle('keyboard-open', viewport.scale === 1 && innerHeight - viewport.height > 100);
  });
  menuButton.addEventListener('click', () => {
    drawer.showModal();
    menuButton.setAttribute('aria-expanded', 'true');
  });
  document.getElementById('admin-drawer-close').addEventListener('click', () => drawer.close());
  drawer.addEventListener('close', () => menuButton.setAttribute('aria-expanded', String(drawer.open)));
  drawer.addEventListener('click', event => {
    if (event.target !== drawer) return;
    const box = drawer.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) drawer.close();
  });

  function openOwnerDashboard() {
    dialog.showModal();
    if (dialog.querySelector('[data-page="lookbook"].active')) visit.manage();
    document.getElementById('request-list').textContent = 'Loading bookings…';
    renderAdmin().catch(() => {
      document.getElementById('request-list').textContent = 'The dashboard could not load. Please reopen it to try again.';
    });
  }

  async function verifyOwner(password, controller = new AbortController()) {
    let expired = false;
    const timeout = setTimeout(() => { expired = true; controller.abort(); }, 10000);
    try {
      await api('/api/bookings?verify-owner=1', { headers: { 'x-admin-key': password }, signal: controller.signal });
    } catch (error) {
      if (expired) throw new Error('Sign-in took too long. Please try again.');
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  ownerButton.addEventListener('click', async () => {
    if (!adminKey) {
      signInDialog.showModal();
      return;
    }
    ownerButton.disabled = true;
    try {
      await verifyOwner(adminKey);
      openOwnerDashboard();
    } catch (error) {
      if (error.status === 401) {
        adminKey = '';
        sessionStorage.removeItem('jules-admin-key');
      } else {
        signInError.textContent = error.message;
      }
      signInDialog.showModal();
    } finally {
      ownerButton.disabled = false;
    }
  });

  signInForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (signInRequest) return;
    const submit = event.submitter || signInForm.querySelector('[type="submit"]');
    const password = passwordInput.value;
    passwordInput.blur();
    signInError.textContent = '';
    passwordInput.removeAttribute('aria-invalid');
    signInStatus.textContent = 'Signing in…';
    submit.disabled = true;
    const controller = new AbortController();
    signInRequest = controller;
    try {
      await verifyOwner(password, controller);
      if (controller.signal.aborted || !signInDialog.open) return;
      adminKey = password;
      sessionStorage.setItem('jules-admin-key', adminKey);
      signInDialog.close();
      openOwnerDashboard();
    } catch (error) {
      if (signInDialog.open && error.name !== 'AbortError') {
        signInError.textContent = error.message;
        if (error.status === 401) {
          passwordInput.setAttribute('aria-invalid', 'true');
          passwordInput.focus();
          passwordInput.select();
        }
      }
    } finally {
      submit.disabled = false;
      signInStatus.textContent = '';
      if (signInRequest === controller) signInRequest = undefined;
    }
  });

  passwordToggle.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    passwordToggle.textContent = show ? 'Hide' : 'Show';
  });

  document.getElementById('owner-sign-in-cancel').addEventListener('click', () => signInDialog.close());
  signInDialog.addEventListener('close', () => {
    signInRequest?.abort();
    signInForm.reset();
    passwordInput.type = 'password';
    passwordInput.removeAttribute('aria-invalid');
    passwordToggle.textContent = 'Show';
    signInStatus.textContent = '';
    signInError.textContent = '';
  });
  document.getElementById('admin-close').addEventListener('click', () => dialog.close());
  let dismissingBookingMenu = false;
  dialog.addEventListener('pointerdown', event => {
    dismissingBookingMenu = event.target === dialog && Boolean(dialog.querySelector('.visit-options:popover-open'));
  }, true);
  dialog.addEventListener('click', event => {
    if (event.target === dialog && !dismissingBookingMenu) dialog.close();
    dismissingBookingMenu = false;
    const editable = 'input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]';
    if (dialog.contains(document.activeElement) && document.activeElement.matches(editable) && !event.target.closest(editable)) {
      document.activeElement.blur();
    }
  });

  function activateAdminTab(tab, refresh = true) {
    menuButton.classList.toggle('active', !shortcuts.includes(tab));
    if (shortcuts.includes(tab)) menuButton.removeAttribute('aria-current');
    else menuButton.setAttribute('aria-current', 'true');
    ownerTabs.forEach(item => {
      item.classList.toggle('active', item === tab);
      if (item === tab) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    document.querySelectorAll('.admin-page').forEach(page => page.classList.toggle('active', page.dataset.page === tab.dataset.tab));
    const page = document.querySelector('.admin-page.active');
    if (drawer.open) {
      drawer.close();
      menuButton.setAttribute('aria-expanded', 'false');
      const heading = page.querySelector('h2');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    dialog.scrollTo({ top: 0, behavior: 'instant' });
    revealStudioContent(page, 4);
    if (tab.dataset.tab === 'lookbook') visit.manage();
    if (tab.dataset.tab === 'portfolio') portfolio?.loadOwner();
    if (tab.dataset.tab === 'reviews') {
      loadOwnerReviews ??= import('./lib/client/satisfaction.js?v=review-permission').then(({ setupOwnerReviews }) => setupOwnerReviews(auth));
      loadOwnerReviews.then(load => load()).catch(() => {
        loadOwnerReviews = undefined;
        document.getElementById('owner-review-status').textContent = 'Reviews could not load. Try opening this section again.';
      });
    }
    if (tab.dataset.tab === 'calendar') renderRequests();
    if (tab.dataset.tab === 'requests' && refresh) renderRequests();
  }
  ownerTabs.forEach(tab => tab.addEventListener('click', () => activateAdminTab(tab)));

  window.addEventListener('chat-booking', event => openCalendarBooking(event.detail));
  const search = document.getElementById('client-search');
  search.addEventListener('input',()=>{bookingPage=0;renderRequestCards()});
  function openCalendarBooking(id) {
    search.value = '';
    const booking = adminRequests.find(row => row.id === id);
    if (!booking) return;
    const filter = document.getElementById('booking-filter');
    filter.value = needsReview(booking) ? 'pending' : booking.status;
    const index = requestsForFilter(filter.value).findIndex(row => row.id === id);
    if (index < 0) return;
    bookingPage = Math.floor(index / bookingsPerPage);
    activateAdminTab(document.querySelector('[data-tab="requests"]'), false);
    renderRequestCards();
    const card = [...document.querySelectorAll('[data-booking-card]')].find(item => item.dataset.bookingCard === id);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  const previousBookingPage = document.getElementById('booking-page-previous');
  const nextBookingPage = document.getElementById('booking-page-next');
  const deleteBookingDialog = document.getElementById('booking-delete-dialog');
  const referenceDialog = document.getElementById('booking-reference-viewer');
  const referenceImage = document.getElementById('booking-reference-image');
  const referenceTitle = document.getElementById('booking-reference-title');
  const referenceDownload = document.getElementById('booking-reference-download');
  const referenceFormat = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
  document.getElementById('booking-reference-close').addEventListener('click', () => referenceDialog.close());
  referenceDialog.addEventListener('close', () => {
    referenceImage.removeAttribute('src');
    referenceDownload.removeAttribute('href');
  });

  function referenceThumbnail(photo, replacement = false) {
    if (!referenceFormat.test(photo || '')) return '';
    const label = replacement ? 'View replacement photo' : 'View reference photo';
    return `<button type="button" class="reference-preview" data-reference="${replacement ? 'replacement' : 'original'}">
      <img class="reference-thumb" src="${escapeHTML(photo)}" alt="" loading="lazy" decoding="async" />
      <span>${label}</span>
    </button>`;
  }
  const rescheduleDialog = document.getElementById('reschedule-dialog');
  const rescheduleForm = document.getElementById('reschedule-form');
  const rescheduleDate = rescheduleForm.elements.date;
  const rescheduleTime = rescheduleForm.elements.time;
  const rescheduleFlex = rescheduleForm.elements.flexTime;
  const rescheduleStatus = document.getElementById('reschedule-status');
  const rescheduleSubmit = rescheduleForm.querySelector('[type="submit"]');
  const rescheduleClose = document.getElementById('reschedule-close');
  let bookingToMove;
  let slotRequest = 0;
  const flexibleBooking = row => row?.kind === 'manual' || row?.kind === 'urgent';

  async function loadRescheduleTimes() {
    const request = ++slotRequest;
    const date = rescheduleDate.value;
    if (flexibleBooking(bookingToMove)) {
      rescheduleSubmit.disabled = !date || !rescheduleFlex.value;
      rescheduleStatus.textContent = date && rescheduleFlex.value ? `${formatTime(rescheduleFlex.value)} selected.` : 'Choose a date and start time.';
      return;
    }
    rescheduleTime.replaceChildren(new Option('Choose a start time', ''));
    rescheduleTime.disabled = rescheduleSubmit.disabled = true;
    if (!date || !bookingToMove) { rescheduleStatus.textContent = 'Choose a new date.'; return; }
    rescheduleStatus.textContent = 'Checking available times…';
    try {
      const { slots } = await api(`/api/bookings?date=${encodeURIComponent(date)}&reschedule=${encodeURIComponent(bookingToMove.id)}`, { headers: auth() });
      if (request !== slotRequest) return;
      const choices = slots.filter(time => date !== bookingToMove.date || time !== bookingToMove.time);
      rescheduleTime.append(...choices.map(time => new Option(formatTime(time), time)));
      rescheduleTime.disabled = !choices.length;
      rescheduleStatus.textContent = choices.length ? '' : 'No other times on this date. Choose another date.';
    } catch (error) {
      if (request === slotRequest) rescheduleStatus.textContent = error.message;
    }
  }

  rescheduleDate.addEventListener('change', loadRescheduleTimes);
  rescheduleTime.addEventListener('change', () => { rescheduleSubmit.disabled = !rescheduleTime.value; });
  rescheduleFlex.addEventListener('input', loadRescheduleTimes);
  rescheduleClose.addEventListener('click', () => rescheduleDialog.close());
  rescheduleDialog.addEventListener('close', () => { slotRequest++; bookingToMove = undefined; });
  rescheduleDialog.addEventListener('cancel', event => { if (rescheduleClose.disabled) event.preventDefault(); });
  rescheduleForm.addEventListener('submit', async event => {
    event.preventDefault();
    const flexible = flexibleBooking(bookingToMove);
    const time = flexible ? rescheduleFlex.value : rescheduleTime.value;
    if (!bookingToMove || !time) return;
    const { id, date: originalDate, time: originalTime } = bookingToMove;
    const body = JSON.stringify({ action: 'reschedule', id, originalDate, originalTime, date: rescheduleDate.value, time });
    rescheduleDate.disabled = rescheduleTime.disabled = rescheduleFlex.disabled = rescheduleSubmit.disabled = rescheduleClose.disabled = true;
    rescheduleStatus.textContent = 'Saving the new appointment time…';
    let saved = false;
    try {
      const result = await api('/api/bookings', { method: 'PATCH', headers: auth(), body });
      saved = true;
      rescheduleStatus.textContent = result.emailSent ? 'Booking moved and client emailed.' : 'Booking moved. Email delivery could not be verified.';
      await Promise.all([renderRequests(), refreshBookingAvailability()]);
    } catch (error) {
      rescheduleStatus.textContent = error.message;
    } finally {
      rescheduleDate.disabled = rescheduleSubmit.disabled = saved;
      rescheduleTime.disabled = saved || flexible;
      rescheduleFlex.disabled = saved || !flexible;
      rescheduleClose.disabled = false;
      if (saved) rescheduleClose.focus();
    }
  });
  let bookingToDelete;
  deleteBookingDialog.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const id = bookingToDelete;
    bookingToDelete = undefined;
    deleteBookingDialog.close();
    if (!id || event.submitter?.value !== 'delete') return;
    setBusy(id, true);
    try {
      await api('/api/bookings', { method: 'DELETE', headers: auth(), body: JSON.stringify({ id }) });
      await renderRequests();
      await refreshBookingAvailability();
      focusBookingFilter();
    } catch (error) {
      alert(error.message);
    } finally { setBusy(id, false); }
  });
  const bookingFilter = document.getElementById('booking-filter');
  const statusButtons = dialog.querySelectorAll('[data-booking-filter]');
  statusButtons.forEach(button => button.addEventListener('click', () => {
    bookingFilter.value = button.dataset.bookingFilter;
    bookingFilter.dispatchEvent(new Event('change'));
  }));
  bookingFilter.addEventListener('change', () => {
    bookingPage = 0;
    renderRequestCards();
  });
  const reviewChanges = document.getElementById('review-changes');
  const cancellationNotice = document.getElementById('client-cancellation-notice');
  const viewCancellations = document.getElementById('view-client-cancellations');
  function focusBookingFilter() {
    const active = dialog.querySelector('[data-booking-filter][aria-pressed="true"]:not([hidden])');
    if (compactDashboard.matches) (active || search).focus();
    else bookingFilter.focus();
  }
  reviewChanges.addEventListener('click', () => {
    document.getElementById('booking-filter').value = 'pending';
    bookingPage = 0;
    renderRequestCards();
    document.querySelector('#request-list [data-review]')?.focus();
  });
  const pullIndicator = document.getElementById('owner-pull-indicator');
  const pullLabel = document.getElementById('owner-pull-label');
  const pullThreshold = 65;
  let pullStart;
  let refreshingOwner = false;
  let pullTimer;

  function showPullMessage(message) {
    clearTimeout(pullTimer);
    pullIndicator.hidden = false;
    if (pullLabel.textContent !== message) pullLabel.textContent = message;
  }

  dialog.addEventListener('touchstart', event => {
    if (!compactDashboard.matches || dialog.scrollTop > 1 || refreshingOwner || event.touches.length !== 1 ||
        !dialog.querySelector('[data-page="requests"]').classList.contains('active') ||
        event.target.closest('input, select, textarea')) {
      pullStart = undefined;
      return;
    }
    const touch = event.touches[0];
    pullStart = { x: touch.clientX, y: touch.clientY, distance: 0 };
  }, { passive: true });

  dialog.addEventListener('touchmove', event => {
    if (!pullStart) return;
    if (event.touches.length !== 1 || dialog.scrollTop > 1) {
      pullStart = undefined;
      pullIndicator.hidden = true;
      return;
    }
    const touch = event.touches[0];
    const dx = Math.abs(touch.clientX - pullStart.x);
    const dy = touch.clientY - pullStart.y;
    if (dy < -8 || (dx > 12 && dx > dy)) {
      pullStart = undefined;
      pullIndicator.hidden = true;
      return;
    }
    pullStart.distance = dy;
    if (dy < 10) { pullIndicator.hidden = true; return; }
    if (event.cancelable) event.preventDefault();
    pullIndicator.classList.add('is-pulling');
    pullIndicator.style.setProperty('--pull-offset', `${Math.min(dy, pullThreshold)}px`);
    showPullMessage(dy >= pullThreshold ? 'Release to refresh' : 'Pull to refresh');
  }, { passive: false });

  dialog.addEventListener('touchend', async () => {
    if (!pullStart) return;
    const ready = pullStart.distance >= pullThreshold;
    pullStart = undefined;
    pullIndicator.classList.remove('is-pulling');
    if (!ready) { pullIndicator.hidden = true; return; }
    refreshingOwner = true;
    pullIndicator.classList.add('is-loading');
    showPullMessage('Refreshing bookings…');
    try {
      showPullMessage(await renderRequests() ? 'Bookings updated' : 'Could not refresh. Pull down to try again.');
    } finally {
      refreshingOwner = false;
      pullIndicator.classList.remove('is-loading');
      pullTimer = setTimeout(() => { pullIndicator.hidden = true; }, 2000);
    }
  });
  dialog.addEventListener('touchcancel', () => {
    pullStart = undefined;
    if (!refreshingOwner) pullIndicator.hidden = true;
  });
  previousBookingPage.addEventListener('click', () => showBookingPage(-1));
  nextBookingPage.addEventListener('click', () => showBookingPage(1));

  function showBookingPage(direction) {
    bookingPage += direction;
    renderRequestCards();
    const activated = direction < 0 ? previousBookingPage : nextBookingPage;
    if (activated.disabled) (direction < 0 ? nextBookingPage : previousBookingPage).focus();
  }

  async function renderAdmin() {
    const tasks = [renderRequests(), renderAvailability()];
    if (portfolio && document.querySelector('[data-page="portfolio"]').classList.contains('active')) tasks.push(portfolio.loadOwner());
    await Promise.all(tasks);
  }

  async function renderRequests() {
    const list = document.getElementById('request-list');
    try {
      adminRequests = await api('/api/bookings', { headers: auth() });
      ownerCalendar.update(adminRequests);
      document.getElementById('pending-count').textContent = adminRequests.filter(needsReview).length;
      const changes = adminRequests.filter(row => row.change).length;
      reviewChanges.hidden = changes === 0;
      reviewChanges.textContent = changes === 1 ? 'Review 1 change request' : `Review ${changes} change requests`;
      document.getElementById('confirmed-count').textContent = adminRequests.filter(row => row.status === 'confirmed').length;
      document.getElementById('cancelled-count').textContent = adminRequests.filter(row => row.status === 'cancelled').length;
      const clientCancellations = requestsForFilter('client-cancelled').length;
      cancellationNotice.hidden = clientCancellations === 0;
      document.getElementById('client-cancellation-count').textContent = clientCancellations;
      const message = clientCancellations === 1 ? '1 booking cancelled by a client' : `${clientCancellations} bookings cancelled by clients`;
      if (cancellationNotice.textContent !== message) cancellationNotice.textContent = message;
      document.getElementById('completed-count').textContent = adminRequests.filter(row => row.status === 'completed').length;
      const focusedBooking = document.activeElement?.dataset.bookingCard;
      renderRequestCards();
      if (focusedBooking) {
        [...list.querySelectorAll('[data-booking-card]')].find(card => card.dataset.bookingCard === focusedBooking)?.focus({ preventScroll: true });
      }
      return true;
    } catch (error) {
      ownerCalendar.update([], error.message);
      document.getElementById('booking-pages').hidden = true;
      list.innerHTML = `<div class="empty-state">${escapeHTML(error.message)}</div>`;
      return false;
    }
  }

  function requestsForFilter(value) {
    if (value === 'client-cancelled') return adminRequests.filter(row => row.status === 'cancelled' && row.customerCancellationReason);
    const priority = row => row.kind === 'urgent' && row.status === 'pending' ? 2 : Number(Boolean(row.change));
    return value === 'pending'
      ? adminRequests.filter(needsReview).sort((a, b) => priority(b) - priority(a))
      : adminRequests.filter(row => row.status === value);
  }

  function renderRequestCards() {
    const list = document.getElementById('request-list');
    const filter = bookingFilter;
    statusButtons.forEach(button => {
      button.setAttribute('aria-pressed', String(filter.value === button.dataset.bookingFilter));
    });
    viewCancellations.hidden = cancellationNotice.hidden && filter.value !== 'client-cancelled';
    const query=search.value.trim().toLowerCase();
    const requests = requestsForFilter(filter.value).filter(row=>!query || (row.name+' '+row.email).toLowerCase().includes(query));
    const pageCount = Math.ceil(requests.length / bookingsPerPage);
    bookingPage = Math.max(0, Math.min(bookingPage, pageCount - 1));
    document.getElementById('booking-pages').hidden = pageCount < 2;
    previousBookingPage.disabled = bookingPage === 0;
    nextBookingPage.disabled = bookingPage >= pageCount - 1;
    document.getElementById('booking-page-status').textContent = pageCount > 1 ? `Page ${bookingPage + 1} of ${pageCount}` : '';
    if (!requests.length) {
      const empty = query ? 'No matches in this filter. Try a different name or email.' : filter.value === 'pending' ? 'No bookings need review.'
        : filter.value === 'client-cancelled' ? 'No bookings have been cancelled by clients.' : `No ${filter.value} bookings yet.`;
      list.innerHTML = `<div class="empty-state">${empty}</div>`;
      return;
    }
    const start = bookingPage * bookingsPerPage;
    list.innerHTML = requests.slice(start, start + bookingsPerPage).map(row => {
        const date = new Date(`${row.date}T12:00:00+08:00`);
        const readableDate = date.toLocaleDateString(undefined, {
          weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila'
        });
        const statusText = { pending: 'Awaiting Confirmation', confirmed: 'Confirmed', cancelled: 'Cancelled', completed: 'Completed', declined: 'Declined' }[row.status];
        const urgent = row.kind === 'urgent' && row.status === 'pending';
        const duration = row.duration ?? appointmentMinutes;
        const nextDay = timeMinutes(row.time) + duration >= 1440 ? ' next day' : '';
        const change = row.change;
        const feedback = row.feedback;
        const completion = row.status === 'completed' ? `<section class="availability-card">
          <h3>Completion and feedback</h3>
          <p>${feedback?.emailError ? escapeHTML(feedback.emailError) : feedback?.sentAt ? 'Completion email sent.' : 'Completion email delivery is unverified.'}
          ${feedback?.sentAt ? `<br>Last sent ${escapeHTML(new Date(feedback.sentAt).toLocaleString(undefined, { timeZone: 'Asia/Manila' }))}` : ''}</p>
          <p>${feedback?.rating ? `${feedback.rating} out of 5 stars · ${feedback.approved ? 'Published' : feedback.consent ? 'Awaiting approval' : 'Private feedback'}` : 'No review on file.'}</p>
          ${feedback?.note ? `<p>${escapeHTML(feedback.note)}</p>` : ''}
          <button class="button secondary" type="button" data-completion="resend-completion" data-booking="${escapeHTML(row.id)}">Resend completion email</button>
        </section>` : '';
        const canComplete = row.status === 'confirmed' && new Date(`${row.date}T${row.time}:00+08:00`) <= new Date();
        const review = change ? `<section class="availability-card">
          <h3>Requested change</h3>
          <p>${change.date ? `New time: ${escapeHTML(change.date)} at ${formatTime(change.time)}` : 'Keep the current appointment time.'}</p>
          ${referenceThumbnail(change.photoData, true)}
          <div class="request-actions">
            <button class="button primary" type="button" data-review="approve-change" data-booking="${escapeHTML(row.id)}">Approve change</button>
            <button class="button secondary" type="button" data-review="decline-change" data-booking="${escapeHTML(row.id)}">Decline change</button>
          </div><p class="muted" role="status"></p>
        </section>` : '';
        return `<article class="request-card" data-booking-card="${escapeHTML(row.id)}" tabindex="-1" aria-label="Booking for ${escapeHTML(row.name)}">
          <div class="request-head"><strong>${escapeHTML(row.name)}</strong><span class="status-pill ${urgent ? 'urgent-request' : change ? 'change-requested' : escapeHTML(row.status)}">${urgent ? 'Urgent request' : change ? 'Change requested' : statusText}</span></div>
          <div class="visit-info">
            <div><span data-icon="calendar-days"></span><span>${escapeHTML(readableDate)}</span></div>
            <div><span data-icon="clock"></span><span>${formatTime(row.time)}–${formatTime(row.time, duration)}${nextDay}</span></div>
            <div><span data-icon="mail"></span><a href="mailto:${encodeURIComponent(row.email)}">${escapeHTML(row.email)}</a></div>
          </div>
          ${row.photoName ? '<p>Reference: ' + escapeHTML(row.photoName) + '</p>' : ''}
          ${row.notes ? '<p>' + escapeHTML(row.notes) + '</p>' : ''}
          ${row.customerCancellationReason ? `<p><strong>Cancelled by client.</strong> Reason: ${escapeHTML(row.customerCancellationReason)}</p>` : ''}
          ${referenceThumbnail(row.photoData)}
          ${review}
          ${completion}
          ${bookingActions(escapeHTML(row.id), escapeHTML(row.name), row.status, canComplete)}
        </article>`;
      }).join('');
    renderIcons(list);
    setupBookingActions(list);
    list.querySelectorAll('[data-booking-card]').forEach(card => {
      if (pendingUpdates.has(card.dataset.bookingCard)) setBusy(card.dataset.bookingCard, true);
    });
    list.querySelectorAll('[data-completion]').forEach(button => button.addEventListener('click', async () => {
      setBusy(button.dataset.booking, true);
      try {
        const result = await api('/api/bookings', {
          method: 'PATCH', headers: auth(),
          body: JSON.stringify({ id: button.dataset.booking, action: button.dataset.completion })
        });
        if (button.dataset.completion === 'complete') {
          document.getElementById('booking-filter').value = 'completed';
          bookingPage = 0;
        }
        await renderRequests();
        if (!result.emailSent) alert('The appointment is completed. Email delivery could not be verified. You can retry from Completed.');
        else if (button.dataset.completion === 'resend-completion') alert('Completion email sent.');
      } catch (error) { alert(error.message); }
      finally { setBusy(button.dataset.booking, false); }
    }));

    list.querySelectorAll('[data-reference]').forEach(button => button.addEventListener('click', () => {
      const row = requests.find(item => item.id === button.closest('[data-booking-card]').dataset.bookingCard);
      const changed = button.dataset.reference === 'replacement';
      const photo = changed ? row.change : row;
      const format = referenceFormat.exec(photo.photoData)?.[1];
      if (!format) return;
      const label = changed ? 'Replacement reference photo' : 'Reference photo';
      const name = (photo.photoName || 'nail-reference').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]/gu, '-').slice(0, 90);
      referenceTitle.textContent = label;
      referenceImage.alt = label;
      referenceImage.src = photo.photoData;
      referenceDownload.href = photo.photoData;
      referenceDownload.download = `${name || 'nail-reference'}.${format === 'jpeg' ? 'jpg' : format}`;
      referenceDialog.showModal();
    }));

    list.querySelectorAll('[data-review]').forEach(button => button.addEventListener('click', async () => {
      const row = requests.find(item => item.id === button.dataset.booking);
      const review = button.closest('section');
      const status = review.querySelector('[role="status"]');
      setBusy(row.id, true);
      status.textContent = 'Saving your decision…';
      try {
        const result = await api('/api/bookings', { method: 'PATCH', headers: auth(), body: JSON.stringify({
          id: row.id, changeId: row.change.id, action: button.dataset.review,
        }) });
        await Promise.all([renderRequests(), refreshBookingAvailability()]);
        focusBookingFilter();
        if (!result.emailSent) alert('Your decision was saved. Email delivery could not be verified.');
      } catch (error) {
        status.textContent = error.message;
      } finally { setBusy(row.id, false); }
    }));

    list.querySelectorAll('[data-reschedule]').forEach(button => button.addEventListener('click', () => {
      bookingToMove = requests.find(row => row.id === button.dataset.reschedule);
      const flexible = flexibleBooking(bookingToMove);
      document.getElementById('reschedule-slot-field').hidden = flexible;
      document.getElementById('reschedule-flex-field').hidden = !flexible;
      rescheduleTime.disabled = flexible;
      rescheduleFlex.disabled = !flexible;
      rescheduleFlex.value = '';
      const today = manilaDate(new Date());
      rescheduleDate.disabled = false;
      rescheduleDate.min = today;
      rescheduleDate.value = bookingToMove.date >= today ? bookingToMove.date : today;
      document.getElementById('reschedule-current').textContent = `${bookingToMove.name} · ${bookingToMove.date} at ${formatTime(bookingToMove.time)}`;
      rescheduleDialog.showModal();
      loadRescheduleTimes();
    }));

    list.querySelectorAll('[data-delete-booking]').forEach(button => button.addEventListener('click', () => {
      const booking = requests.find(row => row.id === button.dataset.deleteBooking);
      bookingToDelete = booking.id;
      document.getElementById('booking-delete-client').textContent = booking.name;
      deleteBookingDialog.showModal();
    }));

    list.querySelectorAll('[data-status]').forEach(button => button.addEventListener('click', async () => {
        if(button.dataset.status==='cancelled' && !window.confirm(button.textContent.trim()+'? This releases the time slot and emails the client.'))return;
        setBusy(button.dataset.id, true);
        try {
          const result = await api('/api/bookings', {
            method: 'PATCH', headers: auth(),
            body: JSON.stringify({ id: button.dataset.id, status: button.dataset.status })
          });
          if (!result.emailSent) {
            alert(`The booking is ${result.status}. Email delivery could not be verified.\n\n${result.emailError || 'Check Apps Script Executions for the latest doPost entry.'}`);
          }
          await renderRequests();
          await refreshBookingAvailability();
        } catch (error) {
          alert(error.message);
        } finally {
          setBusy(button.dataset.id, false);
        }
      }));
  }

  async function renderAvailability() {
    try {
      settings = await api('/api/availability');
      const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const grid = document.getElementById('weekday-grid');
      grid.innerHTML = weekdays.map((day, index) => `<button class="day-toggle ${settings.openDays.includes(index) ? 'on' : ''}" data-day="${index}" type="button" aria-pressed="${settings.openDays.includes(index)}">${day}</button>`).join('');
      grid.querySelectorAll('[data-day]').forEach(button => button.addEventListener('click', () => {
        const day = Number(button.dataset.day);
        settings.openDays = settings.openDays.includes(day)
          ? settings.openDays.filter(value => value !== day)
          : [...settings.openDays, day];
        button.classList.toggle('on', settings.openDays.includes(day));
        button.setAttribute('aria-pressed', String(settings.openDays.includes(day)));
      }));

      const opening = document.getElementById('opening-time');
      opening.replaceChildren();
      for (let hour = 8; hour <= 16; hour++) {
        const value = `${String(hour).padStart(2, '0')}:00`;
        opening.add(new Option(formatTime(value), value));
      }
      opening.value = settings.openingTime;
      for (const id of ['block-start', 'block-end']) {
        const select = document.getElementById(id);
        select.options.length = 1;
        select.disabled = false;
        for (let hour = 0; hour < 24; hour++) {
          for (const minute of ['00', '30']) {
            const value = `${String(hour).padStart(2, '0')}:${minute}`;
            select.add(new Option(formatTime(value), value));
          }
        }
      }
      renderBlockedDates();
    } catch (error) {
      document.querySelector('[data-page="availability"] .muted').textContent = error.message;
    }
  }

  let rollover;
  function renderBlockedDates() {
    const today = manilaDate(new Date());
    document.getElementById('block-date').min = today;
    clearTimeout(rollover);
    const midnight = Date.parse(today + 'T00:00:00+08:00') + 86400000;
    rollover = setTimeout(renderBlockedDates, Math.max(1000, midnight - Date.now() + 100));
    const list = document.getElementById('blocked-dates');
    const blocks = [...settings.blocked, ...(settings.timeBlocks || [])]
      .filter(item => item.date >= today)
      .sort((a,b) => a.date.localeCompare(b.date) || (a.start || '').localeCompare(b.start || ''));
    list.innerHTML = blocks.length
      ? blocks.map((item, index) => `<div class="blocked-item"><span>${escapeHTML(item.date)} · ${item.start ? `${formatTime(item.start)}–${formatTime(item.end)}` : 'Full day'}${item.note ? ` · ${escapeHTML(item.note)}` : ''}</span><button data-unblock="${index}" type="button">Remove</button></div>`).join('')
      : '<p class="muted small">No availability blocked.</p>';
    list.querySelectorAll('[data-unblock]').forEach(button => button.addEventListener('click', async () => {
      const index = Number(button.dataset.unblock);
      const item = blocks[index];
      button.disabled = true;
      try {
        if (item.start) {
          await updateTimeBlock('remove', item);
        } else {
          const blocked = settings.blocked.filter(block => block.date !== item.date);
          settings = await api('/api/availability', { method: 'PUT', headers: auth(), body: JSON.stringify({ ...settings, blocked }) });
        }
        renderBlockedDates();
        await refreshBookingAvailability();
      } catch (error) {
        alert(error.message);
      } finally {
        button.disabled = false;
      }
    }));
  }

  async function updateTimeBlock(action, block) {
    const result = await api('/api/availability', { method: 'PATCH', headers: auth(), body: JSON.stringify({ ...block, action }) });
    settings.timeBlocks = result.timeBlocks;
  }

  document.getElementById('save-availability').addEventListener('click', async () => {
    try {
      settings.openingTime = document.getElementById('opening-time').value;
      settings = await api('/api/availability', { method: 'PUT', headers: auth(), body: JSON.stringify(settings) });
      await refreshBookingAvailability();
      alert('Availability saved.');
    } catch (error) {
      alert(error.message);
    }
  });

  document.getElementById('block-date-btn').addEventListener('click', async event => {
    const field = document.getElementById('block-date');
    field.min = manilaDate(new Date());
    if (!field.reportValidity()) return;
    const date = field.value;
    if (!settings || settings.blocked.some(item => item.date === date)) {
      alert('Choose a date that is not already blocked.');
      return;
    }
    const startInput = document.getElementById('block-start');
    const endInput = document.getElementById('block-end');
    const start = startInput.value;
    const end = endInput.value;
    if ((start || end) && (!start || !end || start >= end)) {
      alert('Choose a start time and a later end time.');
      return;
    }
    const item = { date, note: document.getElementById('block-reason').value.trim() };
    const button = event.currentTarget;
    button.disabled = true;
    try {
      if (start) {
        await updateTimeBlock('add', { ...item, start, end });
      } else {
        const blocked = [...settings.blocked, item];
        settings = await api('/api/availability', { method: 'PUT', headers: auth(), body: JSON.stringify({ ...settings, blocked }) });
      }
      startInput.value = '';
      endInput.value = '';
      document.getElementById('block-date').value = '';
      document.getElementById('block-reason').value = '';
      renderBlockedDates();
      await refreshBookingAvailability();
    } catch (error) {
      alert(error.message);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('make-qr').addEventListener('click', () => {
    const input = document.getElementById('share-url');
    const value = input.value.trim() || location.href.split('#')[0];
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid URL');
      const imageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=480x480&format=png&data=${encodeURIComponent(url.href)}`;
      document.getElementById('qr-image').src = imageUrl;
      document.getElementById('qr-download').href = imageUrl;
      document.getElementById('qr-caption').textContent = url.href;
      document.getElementById('qr-wrap').hidden = false;
    } catch {
      alert('Enter a valid website link first.');
    }
  });

  const notesWall = document.getElementById('home-love-notes');
  const loadNotesWall = () => import('./lib/client/home-love-notes.js?v=shared-love-notes').then(({ setupHomeLoveNotes }) =>
    setupHomeLoveNotes(notesWall)).catch(() => {
    document.getElementById('home-love-notes-status').textContent = 'Love notes could not load right now.';
  });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      loadNotesWall();
    }, { rootMargin: '320px 0px' });
    observer.observe(notesWall);
  } else loadNotesWall();

  import('./lib/client/portfolio.js?v=startup-10').then(({ setupPortfolio }) => {
    portfolio = setupPortfolio({ api, auth, compressImage });
    if (dialog.open && document.querySelector('[data-page="portfolio"]').classList.contains('active')) portfolio.loadOwner();
  }).catch(() => {
    document.getElementById('portfolio-status').textContent = 'The portfolio could not load. Refresh the page to try again.';
  });
})();
