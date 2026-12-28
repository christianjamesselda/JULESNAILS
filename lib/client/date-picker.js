import { moveSelection } from './studio-design.js?v=3';

const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdayFormat = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' });
const dayObject = date => new Date(`${date}T12:00:00Z`);
const dateKey = day => day.toISOString().slice(0, 10);

function shiftMonth(month, amount) {
  const day = dayObject(`${month}-01`);
  day.setUTCMonth(day.getUTCMonth() + amount);
  return day.getUTCFullYear() <= 9999 ? dateKey(day).slice(0, 7) : null;
}

function daysInMonth(month) {
  const days = [];
  const day = dayObject(`${month}-01`);
  while (dateKey(day).slice(0, 7) === month) {
    days.push(new Date(day));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return days;
}

export function setupDatePicker({ api, input, today, onSelect }) {
  const picker = document.querySelector('.date-picker');
  const trigger = document.getElementById('booking-month');
  const heading = document.getElementById('booking-month-text');
  const strip = document.getElementById('date-strip');
  const indicator = document.createElement('span');
  indicator.className = 'date-selection';
  indicator.setAttribute('aria-hidden', 'true');
  indicator.hidden = true;
  const previous = document.getElementById('date-previous');
  const next = document.getElementById('date-next');
  const calendar = document.getElementById('booking-calendar');
  const monthSelect = document.getElementById('calendar-month');
  const calendarDays = document.getElementById('calendar-days');
  const todayMonth = today.slice(0, 7);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const nativePopover = typeof calendar.showPopover === 'function';
  const availability = new Map();
  let stripMonth = todayMonth;
  let headingMonth = todayMonth;
  let calendarMonth = todayMonth;
  let drag;
  let suppressClick = false;
  let indicatorX;

  const behavior = () => reduced.matches ? 'instant' : 'smooth';
  const visibleMonths = () => [stripMonth, shiftMonth(stripMonth, 1)].filter(Boolean);

  function setHeading(month) {
    headingMonth = month;
    heading.textContent = monthFormat.format(dayObject(`${month}-01`));
  }

  function status(id, dates, months) {
    const note = document.getElementById(id);
    const states = months.map(month => availability.get(month));
    let message = '';
    if (states.some(state => state?.loading)) message = 'Checking available dates…';
    else if (states.some(state => state?.failed)) message = 'Some dates could not load.';
    else if (states.every(state => state?.dates) && !dates.some(button => !button.disabled)) message = 'No available dates in this view.';
    note.textContent = message;
    note.hidden = !message;
    if (id === 'date-status') {
      const service = document.getElementById('service-status');
      if (service) service.hidden = !states.every(state => state?.failed && !state.dates);
    }
    if (states.some(state => state?.failed)) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'button secondary';
      retry.textContent = 'Retry dates';
      retry.onclick = () => months.forEach(month => {
        if (availability.get(month)?.failed) loadMonth(month, true);
      });
      note.append(' ', retry);
    }
  }

  function updateIndicator(animate = false) {
    const selected = strip.querySelector('[aria-pressed="true"] .date-number');
    if (!selected) {
      indicator.hidden = true;
      indicatorX = undefined;
      return;
    }
    const trackBounds = strip.getBoundingClientRect();
    const numberBounds = selected.getBoundingClientRect();
    const x = Math.round(numberBounds.left - trackBounds.left + strip.scrollLeft);
    const y = Math.round(numberBounds.top - trackBounds.top);
    const from = animate && !indicator.hidden ? getComputedStyle(indicator).transform : null;
    const distance = Math.abs(x - (indicatorX ?? x));
    indicatorX = x;
    indicator.hidden = false;
    moveSelection(indicator, distance <= strip.clientWidth ? from : null, `translate(${x}px, ${y}px)`, distance);
  }

  function syncDates(animate = false) {
    for (const container of [strip, calendarDays]) {
      container.querySelectorAll('[data-date]').forEach(button => {
        const date = button.dataset.date;
        const state = availability.get(date.slice(0, 7));
        button.dataset.availability = date < today ? 'past' : !state?.dates ? 'loading' : state.dates.has(date) ? 'open' : 'unavailable';
        button.disabled = date < today || !state?.dates?.has(date);
        button.setAttribute('aria-pressed', String(date === input.value && !button.disabled));
      });
    }
    status('date-status', [...strip.querySelectorAll('[data-date]')], visibleMonths());
    status('calendar-status', [...calendarDays.querySelectorAll('[data-date]')], [calendarMonth]);
    updateIndicator(animate);
  }

  async function loadMonth(month, force = false) {
    const cached = availability.get(month);
    if (cached?.loading || (!force && cached?.dates && Date.now() - cached.time < 45000)) return;
    const state = { loading: true, dates: cached?.dates };
    availability.set(month, state);
    syncDates();
    try {
      const result = await api(`/api/bookings?month=${month}`);
      state.dates = new Set(result.dates);
      state.time = Date.now();
    } catch {
      state.failed = true;
    } finally {
      state.loading = false;
      syncDates();
    }
  }

  function dayButton(day, isCard) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.date = dateKey(day);
    button.setAttribute('aria-label', dayFormat.format(day));
    if (isCard) {
      const weekday = document.createElement('span');
      weekday.textContent = weekdayFormat.format(day);
      const number = document.createElement('strong');
      number.className = 'date-number';
      number.textContent = day.getUTCDate();
      button.append(weekday, number);
    } else {
      button.textContent = day.getUTCDate();
    }
    button.addEventListener('click', () => selectDate(button.dataset.date, !isCard));
    return button;
  }

  function updateArrows() {
    previous.disabled = strip.scrollLeft < 2 && stripMonth === todayMonth;
    next.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2 && !shiftMonth(visibleMonths().at(-1), 1);
  }

  function renderStrip(month) {
    stripMonth = month;
    setHeading(month);
    const months = visibleMonths();
    indicator.hidden = true;
    strip.replaceChildren(indicator, ...months.flatMap(daysInMonth)
      .filter(day => dateKey(day) >= today).map(day => dayButton(day, true)));
    strip.scrollLeft = 0;
    months.forEach(month => loadMonth(month));
    syncDates();
    updateArrows();
  }

  function centerDate(date) {
    const card = strip.querySelector(`[data-date="${date}"]`);
    if (!card) return;
    const trackBounds = strip.getBoundingClientRect();
    const bounds = card.getBoundingClientRect();
    strip.scrollBy({ left: bounds.left - trackBounds.left - (trackBounds.width - bounds.width) / 2, behavior: behavior() });
  }

  function selectDate(date, fromCalendar) {
    if (date < today || !availability.get(date.slice(0, 7))?.dates?.has(date)) return;
    if (!strip.querySelector(`[data-date="${date}"]`)) renderStrip(date.slice(0, 7));
    input.value = date;
    setHeading(date.slice(0, 7));
    syncDates(true);
    if (fromCalendar) closeCalendar();
    centerDate(date);
    onSelect();
  }

  function navigate(direction) {
    const atStart = strip.scrollLeft < 2;
    const atEnd = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2;
    if ((direction < 0 && atStart) || (direction > 0 && atEnd)) {
      const month = shiftMonth(direction < 0 ? stripMonth : visibleMonths().at(-1), direction);
      if (month && month >= todayMonth) {
        renderStrip(month);
        if (direction < 0) strip.scrollLeft = strip.scrollWidth;
      }
    } else {
      strip.scrollBy({ left: direction * strip.clientWidth * 0.85, behavior: behavior() });
    }
  }
  previous.addEventListener('click', () => navigate(-1));
  next.addEventListener('click', () => navigate(1));
  strip.addEventListener('scroll', updateArrows, { passive: true });
  new ResizeObserver(() => {
    updateArrows();
    updateIndicator();
  }).observe(strip);

  strip.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    suppressClick = false;
    drag = { start: event.clientX, offset: strip.scrollLeft, id: event.pointerId, moved: false };
  });
  strip.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id || !(event.buttons & 1)) return;
    const distance = event.clientX - drag.start;
    if (!drag.moved && Math.abs(distance) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      strip.setPointerCapture(event.pointerId);
      strip.classList.add('is-dragging');
    }
    strip.scrollLeft = drag.offset - distance;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    strip.addEventListener(type, () => {
      if (!drag) return;
      suppressClick = drag.moved;
      drag = undefined;
      strip.classList.remove('is-dragging');
    });
  }
  strip.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  function setMonthOptions(month) {
    const windowStart = shiftMonth(month, -11);
    const firstMonth = windowStart < todayMonth ? todayMonth : windowStart;
    if (monthSelect.options[0]?.value !== firstMonth) {
      const options = [];
      for (let offset = 0; offset < 24; offset++) {
        const value = shiftMonth(firstMonth, offset);
        if (!value) break;
        options.push(new Option(monthFormat.format(dayObject(`${value}-01`)), value));
      }
      monthSelect.replaceChildren(...options);
    }
    monthSelect.value = month;
  }

  function renderCalendar(month) {
    const sameMonth = calendarMonth === month && calendarDays.childElementCount > 0;
    calendarMonth = month;
    setMonthOptions(month);
    if (sameMonth) {
      loadMonth(month);
      syncDates();
      return;
    }
    const days = daysInMonth(month);
    const offset = (days[0].getUTCDay() + 6) % 7;
    const blanks = Array.from({ length: offset }, () => {
      const blank = document.createElement('span');
      blank.setAttribute('aria-hidden', 'true');
      return blank;
    });
    calendarDays.replaceChildren(...blanks, ...days.map(day => dayButton(day, false)));
    loadMonth(month);
    syncDates();
  }

  monthSelect.addEventListener('change', () => renderCalendar(monthSelect.value));

  function closeCalendar() {
    if (nativePopover) calendar.hidePopover();
    else {
      calendar.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    }
    trigger.focus({ preventScroll: true });
  }
  document.getElementById('calendar-close').addEventListener('click', closeCalendar);
  if (nativePopover) {
    calendar.hidden = false;
    calendar.addEventListener('beforetoggle', event => {
      if (event.newState === 'open') renderCalendar(headingMonth);
    });
  } else {
    calendar.classList.add('calendar-fallback');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('click', () => {
      if (!calendar.hidden) return closeCalendar();
      renderCalendar(headingMonth);
      calendar.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      monthSelect.focus();
    });
    document.addEventListener('click', event => {
      if (!calendar.hidden && !picker.contains(event.target)) closeCalendar();
    });
    calendar.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeCalendar();
    });
  }

  renderStrip(todayMonth);
  return {
    refresh() {
      for (const month of new Set([...visibleMonths(), calendarMonth])) loadMonth(month, true);
    },
    clear() {
      input.value = '';
      renderStrip(todayMonth);
    },
    markUnavailable(date) {
      availability.get(date.slice(0, 7))?.dates?.delete(date);
      syncDates();
    },
  };
}
