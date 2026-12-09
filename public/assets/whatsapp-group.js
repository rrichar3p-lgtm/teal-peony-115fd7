import { whatsappInvitation } from './whatsapp-invitation.js';

const intro = document.querySelector('#whatsapp-group-intro');
const floatingLink = document.querySelector('#whatsapp-group-floating');
const links = document.querySelectorAll('[data-whatsapp-group]');
const catalogHeader = document.querySelector('.catalog-header');
const bannerActions = intro.closest('.actions');
const mobileBanner = window.matchMedia('(max-width: 649px)');
let refreshing = false;

export function scrollToCatalogTop() {
  window.scrollTo(0, 0);
}

function keepFloatingLinkClear() {
  if (floatingLink.hidden || !mobileBanner.matches) return;
  const banner = bannerActions.getBoundingClientRect();
  const floating = floatingLink.getBoundingClientRect();
  const overlaps = banner.height > 0 && banner.left < floating.right && banner.right > floating.left
    && banner.top < floating.bottom && banner.bottom > floating.top;
  floatingLink.classList.toggle('is-over-banner-actions', overlaps);
}

function displayInvitation(invite) {
  const active = Boolean(invite);
  for (const link of links) {
    if (invite) link.href = invite;
    else link.removeAttribute('href');
  }
  intro.hidden = floatingLink.hidden = !active;
  document.documentElement.classList.toggle('with-whatsapp-group', active);
  keepFloatingLinkClear();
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
  const bannerResize = new ResizeObserver(keepFloatingLinkClear);
  bannerResize.observe(catalogHeader);
  bannerResize.observe(bannerActions);
  bannerResize.observe(floatingLink);
  window.addEventListener('scroll', keepFloatingLinkClear, { passive: true });
  window.addEventListener('resize', keepFloatingLinkClear);
  refreshInvitation();
  window.addEventListener('pageshow', refreshInvitation);
  document.addEventListener('visibilitychange', refreshInvitation);
  window.setInterval(refreshInvitation, 30000);
}
