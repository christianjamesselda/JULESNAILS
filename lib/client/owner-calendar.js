import { formatTime } from '../time.js?v=3-hour-visits';

const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' });
const keyFor = date => date.toISOString().slice(0, 10);
const dateFor = key => new Date(`${key}T12:00:00Z`);

export function setupOwnerCalendar(today, openBooking) {
  const panel = document.getElementById('owner-calendar');
  const monthLabel = document.getElementById('owner-calendar-month');
  const dayLabel = document.getElementById('owner-calendar-day');
  const days = document.getElementById('owner-calendar-days');
  const agenda = document.getElementById('owner-calendar-bookings');
  const status = document.getElementById('owner-calendar-status');
  let selected = today();
  let bookings = new Map();
  let error = '';
  let availability;

  function renderAgenda() {
    dayLabel.textContent = dayFormat.format(dateFor(selected));
    const rows = bookings.get(selected) || [];
    status.textContent = error || (rows.length ? '' : 'No bookings on this date.');
    status.hidden = !status.textContent;
    agenda.replaceChildren(...rows.map(row => {
      const item = document.createElement('li');
      const time = document.createElement('time');
      time.dateTime = `${row.date}T${row.time}+08:00`;
      time.textContent = formatTime(row.time);
      const name = document.createElement('button');
      name.type = 'button';
      name.className = 'owner-calendar-booking-link';
      name.textContent = row.name;
      name.setAttribute('aria-label', `Open booking for ${row.name} at ${time.textContent}`);
      name.addEventListener('click', () => openBooking(row.id));
      const state = document.createElement('span');
      state.textContent = row.status;
      state.className = 'owner-calendar-state';
      item.append(time, name, state);
      return item;
    }));
  }

  function render() {
    const focusedDate = days.contains(document.activeElement) && document.activeElement.dataset.date;
    const month = dateFor(`${selected.slice(0, 7)}-01`);
    monthLabel.textContent = monthFormat.format(month);
    const cursor = new Date(month);
    const offset = (month.getUTCDay() + 6) % 7;
    cursor.setUTCDate(1 - offset);
    const cells = [];
    const currentDay = today();
    while (cursor < month || cursor.getUTCMonth() === month.getUTCMonth()) {
      if (cursor < month) {
        const blank = document.createElement('span');
        blank.setAttribute('aria-hidden', 'true');
        cells.push(blank);
      } else {
        const key = keyFor(cursor);
        const count = bookings.get(key)?.length || 0;
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.date = key;
        button.setAttribute('aria-pressed', String(key === selected));
        if (key === currentDay) button.setAttribute('aria-current', 'date');
        const unavailable = availability && (!availability.openDays.includes(cursor.getUTCDay()) || availability.blocked.some(block => block.date === key));
        const limited = unavailable || availability?.timeBlocks?.some(block => block.date === key);
        button.toggleAttribute('data-limited', Boolean(limited));
        button.setAttribute('aria-label', `${dayFormat.format(cursor)}, ${count} ${count === 1 ? 'booking' : 'bookings'}${unavailable ? ', closed or blocked' : limited ? ', partially blocked' : ''}`);
        button.textContent = cursor.getUTCDate();
        if (count) {
          const badge = document.createElement('small');
          badge.textContent = count;
          button.append(badge);
        }
        cells.push(button);
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    days.replaceChildren(...cells);
    if (focusedDate) cells.find(cell => cell.dataset.date === focusedDate)?.focus({ preventScroll: true });
    renderAgenda();
  }

  days.addEventListener('click', event => {
    const button = event.target.closest('button[data-date]');
    if (!button) return;
    days.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    selected = button.dataset.date;
    button.setAttribute('aria-pressed', 'true');
    renderAgenda();
  });
  panel.querySelectorAll('[data-calendar-move]').forEach(button => button.addEventListener('click', () => {
    const amount = Number(button.dataset.calendarMove);
    const current = today();
    const month = dateFor(`${selected.slice(0, 7)}-01`);
    month.setUTCMonth(month.getUTCMonth() + amount);
    const first = keyFor(month);
    selected = !amount || first.slice(0, 7) === current.slice(0, 7) ? current : first;
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    render();
    if (motion.matches) {
      days.getAnimations().forEach(animation => animation.cancel());
      days.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    }
  }));

  return {
    setAvailability(settings) {
      availability = { ...settings };
      render();
    },
    update(rows, message = '') {
      error = message;
      bookings = new Map();
      for (const row of rows) {
        if (!bookings.has(row.date)) bookings.set(row.date, []);
        bookings.get(row.date).push(row);
      }
      for (const group of bookings.values()) group.sort((a, b) => a.time.localeCompare(b.time));
      render();
    },
  };
}
