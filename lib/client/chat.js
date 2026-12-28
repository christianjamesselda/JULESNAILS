const admin = document.querySelector('#admin-dialog');
const status = document.querySelector('.booking-status');
const hash = location.hash.slice(1);
let client, studio;
const mount = async (owner) => {
  if (owner ? studio : client) return owner ? studio : client;
  const { create } = await import('./conversation.js?v=chat-15');
  return owner
    ? (studio ??= create(document.querySelector('#inbox'), true))
    : (client ??= create(
        document.body.appendChild(document.createElement('div')),
        false,
        status ? hash.split('/')[0] : null,
      ));
};
document.addEventListener('click', async (e) => {
  const button = e.target.closest('[data-chat],[data-message-client]');
  if (!button) return;
  if (button.id === 'tab-chat') {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
  }
  if (button.dataset.messageClient) {
    document.querySelector('[data-tab=messages]').click();
    (await mount(true)).booking(button.dataset.messageClient);
  } else {
    if (!client) button.setAttribute('aria-busy', 'true');
    try {
      const box = await mount(false);
      box.open(button.dataset.booking, button.hasAttribute('data-phone'));
    } catch {
      window.alert('Chat could not load. Check your connection and reload the page.');
    } finally {
      button.removeAttribute('aria-busy');
    }
  }
});
if (admin) {
  new MutationObserver(async () => {
    if (admin.open) {
      const box = await mount(true);
      if (location.hash === '#inbox') document.querySelector('[data-tab=messages]').click();
      box.refresh();
    }
  }).observe(admin, { attributes: true, attributeFilter: ['open'] });
  if (hash === 'inbox') document.querySelector('#admin-open').click();
}
if (hash.startsWith('verify=')) {
  history.replaceState(null, '', location.pathname);
  (await mount(false)).verify(hash.slice(7));
} else if (hash === 'chat' || (status && hash.endsWith('/chat'))) (await mount(false)).open();
else mount(false).catch(() => {});
window.addEventListener('storage', (e) => {
  if (e.key === 'julesChat') mount(false).then((box) => box.reset());
});
