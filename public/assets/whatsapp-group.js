import { whatsappInvitation } from './whatsapp-invitation.js';

const catalogScroll = document.querySelector('#catalog-scroll');
const intro = document.querySelector('#whatsapp-group-intro');
const dock = document.querySelector('#whatsapp-group-dock');
const links = document.querySelectorAll('[data-whatsapp-group]');
const activeClass = 'with-whatsapp-group';
let refreshing = false;

export function scrollToCatalogTop() {
  const scrollTarget = document.body.classList.contains(activeClass) ? catalogScroll : window;
  scrollTarget.scrollTo(0, 0);
}

function displayInvitation(invite) {
  const wasActive = !dock.hidden;
  const active = Boolean(invite);
  for (const link of links) {
    if (invite) link.href = invite;
    else link.removeAttribute('href');
  }
  if (wasActive === active) return;

  const top = wasActive ? catalogScroll.scrollTop : window.scrollY;
  intro.hidden = dock.hidden = !active;
  document.body.classList.toggle(activeClass, active);
  if (active) catalogScroll.tabIndex = 0;
  else catalogScroll.removeAttribute('tabindex');
  const scrollTarget = active ? catalogScroll : window;
  scrollTarget.scrollTo({ top, behavior: 'instant' });
}

async function refreshInvitation() {
  if (refreshing || document.hidden) return;
  refreshing = true;
  try {
    const response = await fetch('/api/catalog/whatsapp-group', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) return;
    const settings = await response.json();
    displayInvitation(settings.enabled === true ? whatsappInvitation(settings.invite) : null);
  } catch {
    return;
  } finally {
    refreshing = false;
  }
}

export function startWhatsAppGroup() {
  refreshInvitation();
  window.addEventListener('pageshow', refreshInvitation);
  document.addEventListener('visibilitychange', refreshInvitation);
  window.setInterval(refreshInvitation, 30000);
}
