const paths = {
  check: '<path d="m5 12 4 4L19 6"/>',
  message: '<path d="M21 11.5a9 9 0 0 1-9 9c-1.6 0-3-.4-4.3-1L3 21l1.5-4.6A9 9 0 1 1 21 11.5Z"/>',
  more: '<path stroke-width="3.5" d="M5 12h.01M12 12h.01M19 12h.01"/>',
  move: '<path d="M8 2v4m8-4v4M3 10h17m-10 11H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v4"/><circle cx="17" cy="17" r="5"/><path d="M17 14v3l2 1"/>',
  decline: '<circle cx="12" cy="12" r="9.5"/><path d="m9 9 6 6m0-6-6 6"/>'
};

function icon(name) {
  if (!paths[name]) return `<span data-icon="${name}"></span>`;
  return `<svg class="studio-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

export function bookingActions(id, name, status, canComplete, onDevice) {
  const pending = status === 'pending';
  const confirmed = status === 'confirmed';
  const button = (attrs, mark, label, style = '') =>
    `<button type="button" class="visit-action ${style}" ${attrs}>${icon(mark)}${label}</button>`;
  const confirm = `data-status="confirmed" data-id="${id}"`;
  return `<div class="visit-actions">
    ${pending ? button(confirm, 'check', 'Confirm &amp; Email', 'visit-primary') : ''}
    ${canComplete ? button(`data-completion="complete" data-booking="${id}"`, 'check', 'Mark completed &amp; email', 'visit-primary') : ''}
    ${button(`data-message-client="${id}"`, 'message', 'Message Client')}
    <button class="visit-more" type="button" aria-expanded="false" aria-haspopup="dialog"
      aria-controls="options-${id}" aria-label="More actions for ${name}">${icon('more')}</button>
    <dialog class="visit-options" id="options-${id}" aria-label="Booking Actions">
      <h3>Booking Actions</h3>
      ${confirmed ? button(confirm, 'mail', 'Resend confirmation') : ''}
      ${pending || confirmed ? button(`data-reschedule="${id}"`, 'move', 'Reschedule') +
        button(`data-status="cancelled" data-id="${id}"`, 'decline', pending ? 'Decline Booking' : 'Cancel Booking', 'visit-separator') : ''}
      ${onDevice ? button(`data-hide-visit="${id}"`, 'decline', 'Remove from client history') : ''}
      ${button(`data-delete-booking="${id}"`, 'trash', 'Delete Booking', 'visit-delete')}
      <button type="button" class="visit-dismiss">Cancel</button>
    </dialog>
  </div>`;
}

const mobile = matchMedia('(width < 640px)');
function place(menu, trigger) {
  const r = trigger.getBoundingClientRect();
  const view = window.visualViewport;
  const x = view?.offsetLeft || 0;
  const y = view?.offsetTop || 0;
  const right = x + (view?.width || innerWidth);
  const bottom = y + (view?.height || innerHeight);
  const width = Math.min(220, right - x - 24);
  const above = r.top - y - 18;
  const below = bottom - r.bottom - 18;
  const upwards = below < menu.scrollHeight + 2 && above > below;
  const height = Math.min(menu.scrollHeight + 2, upwards ? above : below);
  menu.style.width = width + 'px';
  menu.style.maxHeight = height + 'px';
  menu.style.left = Math.max(x + 12, Math.min(r.right - width, right - width - 12)) + 'px';
  menu.style.top = (upwards ? r.top - height - 6 : r.bottom + 6) + 'px';
  menu.style.transformOrigin = upwards ? 'bottom right' : 'top right';
}

export function setupBookingActions(list) {
  for (const trigger of list.querySelectorAll('.visit-more')) {
    const menu = trigger.nextElementSibling;
    const dashboard = list.closest('#admin-dialog');
    const close = () => {
      if (menu.open) menu.close();
      else if (menu.matches(':popover-open')) menu.hidePopover();
    };
    function followTrigger() {
      if (!menu.matches(':popover-open') || !trigger.isConnected) return reset();
      const frame = dashboard.getBoundingClientRect();
      const button = trigger.getBoundingClientRect();
      if (button.bottom < frame.top || button.top > frame.bottom) close();
      else place(menu, trigger);
    }
    function reset() {
      trigger.setAttribute('aria-expanded', 'false');
      mobile.removeEventListener('change', close);
      window.removeEventListener('resize', close);
      dashboard.removeEventListener('scroll', followTrigger);
    }
    trigger.addEventListener('click', () => {
      if (menu.open || menu.matches(':popover-open')) return close();
      menu.removeAttribute('style');
      if (mobile.matches || !menu.showPopover) {
        menu.removeAttribute('popover');
        menu.showModal();
      } else {
        menu.popover = 'auto';
        menu.showPopover({source:trigger});
        place(menu, trigger);
        window.addEventListener('resize', close);
        dashboard.addEventListener('scroll', followTrigger);
      }
      mobile.addEventListener('change', close);
      trigger.setAttribute('aria-expanded', 'true');
      menu.querySelector('button').focus({preventScroll:true});
    });
    menu.addEventListener('beforetoggle', e => {
      if (e.newState === 'closed') reset();
    });
    menu.addEventListener('close', reset);
    menu.addEventListener('toggle', () => {
      if (!menu.open && !menu.matches(':popover-open')) reset();
    });
    menu.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
        trigger.focus({preventScroll:true});
      }
    });
    menu.addEventListener('click', e => {
      if (e.target.closest('button') || (e.target === menu && e.clientY < menu.getBoundingClientRect().top)) {
        close();
        trigger.focus({preventScroll:true});
      }
    }, true);
  }
}
