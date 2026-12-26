import { peso, lookbookImageURL, element } from './lookbook-elements.js?v=3';
import { formatTime } from '../time.js?v=3-hour-visits';

export const statusLabels = {
  pending: 'Awaiting confirmation', confirmed: 'Confirmed', completed: 'Completed',
  cancelled: 'Cancelled', declined: 'Declined', rescheduled: 'Rescheduled'
};

export function showStatus(status) {
  const badge = document.getElementById('receipt-status');
  badge.hidden = !statusLabels[status];
  badge.className = 'status-pill ' + status;
  badge.textContent = statusLabels[status] || '';
}

export function setupVisit(form, api, auth) {
  const steps = form.querySelectorAll('.visit-steps li');
  const summary = form.querySelector('#visit-summary');
  const choice = form.querySelector('#collection-choice');
  const trigger = document.getElementById('lookbook-open');
  const name = form.elements.name, email = form.elements.email;
  const selection = () => choice.value ? choice.selectedOptions[0].textContent : '';
  let when = '';
  function update(){
    const current = !when ? 0 : name.value.trim() && email.validity.valid ? 2 : 1;
    steps.forEach((step,index)=>{
      if(index===current) step.setAttribute('aria-current','step');
      else step.removeAttribute('aria-current');
      step.classList.toggle('done', index<current);
    });
    summary.hidden = !when;
    summary.textContent = [when,selection()].filter(Boolean).join(' · ');
  }
  for (const field of [name,email]) {
    const error = document.createElement('small');
    error.id = 'hint-' + field.name;
    error.className = 'field-error';
    field.after(error);
    field.setAttribute('aria-describedby',error.id);
    const validate = () => {
      if(field===name) field.setCustomValidity(name.value.trim() ? '' : 'Enter your name.');
      error.textContent = field.validity.valid ? '' : field===name ? 'Enter your name.' : 'Enter a valid email address for your receipt.';
      field.setAttribute('aria-invalid',String(!field.validity.valid));
    };
    field.addEventListener('blur',validate);
    field.addEventListener('invalid',validate);
    field.addEventListener('input',()=>{if(error.textContent) validate();update()});
  }
  choice.addEventListener('change',update);
  let manager, browse;
  const featured = document.getElementById('featured-designs');
  const cards = document.getElementById('featured-list');
  const all = document.getElementById('view-designs');
  const state = document.getElementById('featured-state');
  function showFeatured(list) {
    const covers = list.filter(c => c.coverId).slice(0, 2);
    cards.replaceChildren(...covers.map(collection => {
      const card = element('button', 'featured-card');
      card.type = 'button';
      card.setAttribute('aria-haspopup', 'dialog');
      const image = new Image();
      image.alt = '';
      image.loading = 'lazy';
      image.src = lookbookImageURL(collection.coverId);
      image.onerror = () => image.replaceWith(element('span','missing-cover','View collection'));
      card.append(image, element('span', 'design-name', collection.coverName || collection.name),
        element('span','design-price',peso.format(collection.price)));
      card.addEventListener('click', () => browse(collection));
      return card;
    }));
    featured.hidden = !list.length;
    state.textContent = '';
    all.hidden = !list.length;
    all.textContent = 'View all →';
    all.onclick = () => trigger.click();
  }
  async function loadCollections(){
    featured.setAttribute('aria-busy','true');
    try {
      const list=(await api('/api/lookbook')).filter(c=>c.published && c.count>0);
      if(list.length && !browse){
        const {setupNailLookbook}=await import('./nail-lookbook.js?v=studio-home-1');
        browse=setupNailLookbook(api);
      }
      const previous = choice.value;
      choice.replaceChildren(new Option('Decide with Jules',''), ...list.map(c=>new Option(c.name+' · '+peso.format(c.price),c.id)));
      choice.value=list.some(c=>c.id===previous)?previous:'';
      trigger.hidden=choice.parentElement.hidden=!list.length;
      showFeatured(list);
      update();
    } catch {
      trigger.hidden = true;
      cards.replaceChildren();
      state.textContent = 'Designs couldn’t load. You can still book a visit.';
      featured.hidden = all.hidden = false;
      all.textContent = 'Retry';
      all.onclick = loadCollections;
    } finally { featured.setAttribute('aria-busy','false'); }
  }
  loadCollections();
  document.getElementById('choose-design').addEventListener('click',()=>{
    const id=document.getElementById('choose-design').dataset.collection;
    if(![...choice.options].some(o=>o.value===id))return;
    choice.value=id;
    update();
    document.getElementById('lookbook-gallery').close();
    document.getElementById('booking-month').focus();
  });
  return {
    async manage(){
      const preview = document.getElementById('owner-price-preview');
      if (!preview.firstChild) {
        const panel = document.createElement('details');
        panel.id = 'estimate';
        panel.innerHTML = '<summary>Price list &amp; calculator (preview)</summary><div></div>';
        preview.append(panel);
        document.getElementById('admin-dialog').addEventListener('close', () => panel.remove(), {once:true});
        panel.ontoggle = async () => {
          if (!panel.open || panel.dataset.loading) return;
          panel.dataset.loading = 'true';
          const body = panel.querySelector('div');
          body.textContent = 'Loading preview...';
          try {
            const [{setupPrices}, prices] = await Promise.all([
              import('./prices.js?v=owner-preview'),
              api('/api/owner-prices', {headers:auth()})
            ]);
            if (!panel.isConnected) return;
            setupPrices(panel, prices);
            panel.ontoggle = null;
          } catch {
            body.textContent = 'Preview unavailable. Close and reopen to retry.';
            delete panel.dataset.loading;
          }
        };
      }
      try{
        manager ??= import('./lookbook-manager.js?v=petal').then(({setupLookbookManager})=>setupLookbookManager({api,auth,onChange:loadCollections}));
        await (await manager)();
      }catch{
        manager=null;
        document.getElementById('lookbook-manager-status').textContent='Could not load collections. Reopen this section to retry.';
      }
    },
    schedule(date,time) {
      when=time?new Date(date+'T12:00:00+08:00').toLocaleDateString('en-PH',{weekday:'short',month:'long',day:'numeric',timeZone:'Asia/Manila'})+' · '+formatTime(time):'';
      update();
    },
    notes(){
      const text=[selection() && 'Design reference: '+selection(),form.elements.notes.value.trim()].filter(Boolean).join('\n');
      if(text.length>700) throw Error('Shorten your notes by '+(text.length-700)+' characters to include this design.');
      return text;
    }
  };
}
