import { categoryIconMarkup, escapeHTML, formatCOP, loadCategoryIcons } from './ui.js';
import { catalogTitle, categoryLink, categoryMeasuresLink, indexCatalog, renderCatalogHome, renderHeaderSearch, sizeLink } from './catalogo-inicio.js';
import { photoSelectionControls, startPhotoSelection } from './catalogo-fotos.js';
import { scrollToCatalogTop, startWhatsAppGroup } from './whatsapp-group.js';

const view = document.querySelector('#view');
const hero = document.querySelector('.hero');
const menu = document.querySelector('#menu');
const navigation = document.querySelector('#navlinks');
const searchToggle = document.querySelector('#catalog-search-toggle');
const searchPanel = document.querySelector('#header-search-panel');
const photoDialog = document.querySelector('#photoDialog');
const largePhoto = document.querySelector('#largePhoto');
const orderWhatsApp = 'https://wa.me/573143741101';
const foldedSheetsIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.2 2.8a2 2 0 0 1 1.6 0L22 7a1.3 1.3 0 0 1 0 2.4l-9.2 4.2a2 2 0 0 1-1.6 0L2 9.4A1.3 1.3 0 0 1 2 7zM3.6 10.2l-1.6.7a1.3 1.3 0 0 0 0 2.4l9.2 4.2a2 2 0 0 0 1.6 0l9.2-4.2a1.3 1.3 0 0 0 0-2.4l-1.6-.7M3.6 14.1l-1.6.7a1.3 1.3 0 0 0 0 2.4l9.2 4.2a2 2 0 0 0 1.6 0l9.2-4.2a1.3 1.3 0 0 0 0-2.4l-1.6-.7"/></svg>';
const photoSelection = startPhotoSelection();
let catalog;
let groups;
let disposeHome;
const headerSearch = renderHeaderSearch(searchPanel, () => groups?.values());
document.querySelector('#header-whatsapp').href = document.querySelector('#navwa').href;

function setMenuOpen(open) {
  navigation.hidden = !open;
  menu.setAttribute('aria-expanded', String(open));
}

function setSearchOpen(open) {
  searchPanel.hidden = !open;
  searchToggle.setAttribute('aria-expanded', String(open));
  if (open) {
    setMenuOpen(false);
    headerSearch.input.focus({ preventScroll: true });
  }
}

menu.onclick = () => {
  setSearchOpen(false);
  setMenuOpen(navigation.hidden);
};
navigation.addEventListener('click', () => setMenuOpen(false));
searchToggle.onclick = () => setSearchOpen(searchPanel.hidden);
searchPanel.addEventListener('click', event => {
  if (!event.target.closest('.catalog-results a')) return;
  setSearchOpen(false);
  searchToggle.focus({ preventScroll: true });
});
document.addEventListener('click', event => {
  if (!searchPanel.hidden && !searchPanel.contains(event.target) && !searchToggle.contains(event.target)) setSearchOpen(false);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || searchPanel.hidden) return;
  event.preventDefault();
  setSearchOpen(false);
  searchToggle.focus({ preventScroll: true });
});
document.querySelector('#closePhoto').onclick = () => photoDialog.close();
photoDialog.addEventListener('close', () => largePhoto.removeAttribute('src'));

function home() {
  hero.hidden = false;
  if (disposeHome) return;
  view.parentElement.classList.remove('catalog-detail');
  view.parentElement.classList.add('catalog-home');
  disposeHome = renderCatalogHome(view, groups);
}

function leaveHome() {
  hero.hidden = true;
  disposeHome?.();
  disposeHome = undefined;
  view.parentElement.classList.remove('catalog-home');
  view.parentElement.classList.add('catalog-detail');
}

function catalogHeading({ category, title, count, backLink, backLabel, description }) {
  const icon = categoryIconMarkup(category, category.id === '0' ? foldedSheetsIcon : undefined);
  const backText = backLabel ? escapeHTML(backLabel) : `Volver a <strong>${escapeHTML(category.name)}</strong>`;
  return `<header class="catalog-heading">
    <a class="catalog-heading-back" href="${backLink}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12H4m7-7-7 7 7 7"/></svg><span>${backText}</span></a>
    <div class="catalog-heading-row">
      <span class="catalog-heading-icon" aria-hidden="true">${icon}</span>
      <div class="catalog-heading-copy">
        <h2>${escapeHTML(title)}</h2>
        <p class="catalog-heading-count">${count} ${count === 1 ? 'diseño disponible' : 'diseños disponibles'}</p>
        ${description ? `<p class="catalog-heading-description">${escapeHTML(description)}</p>` : ''}
      </div>
    </div>
  </header>`;
}

function showCategory(category) {
  leaveHome();
  const measures = groups.get(category.id).measures;
  const featured = measures.find(({ designs }) => designs.length) ?? (measures.length === 1 ? measures[0] : undefined);
  const designs = featured?.designs ?? [];
  const heading = catalogHeading({
    category, title: catalogTitle(category, featured?.size), count: designs.length, description: category.description,
    backLink: '#categorias', backLabel: 'Todas las categorías',
  });
  view.innerHTML = `${heading}${measures.length > 1 ? `<nav class="category-measures" aria-label="Medidas y referencias">${measures.map(({ size }) => `
    <a href="${sizeLink(category, size)}">${escapeHTML(size.name)}</a>`).join('')}</nav>` : ''}<div id="category-products"></div>`;
  loadCategoryIcons(view);
  renderProducts(view.querySelector('#category-products'), category, featured?.size, designs);
  scrollToCatalogTop();
}

function showCategoryMeasures(category) {
  leaveHome();
  const href = categoryMeasuresLink(category);
  const count = groups.get(category.id).measures.reduce((total, { designs }) => total + designs.length, 0);
  const heading = catalogHeading({
    category, title: category.name, count, description: category.description,
    backLink: '#categorias-destacadas', backLabel: 'Todas las categorías',
  });
  view.innerHTML = `${heading}<div class="cards">${category.sizes.map(size => `
    <a class="sub" href="${href}/${encodeURIComponent(size.route)}">${escapeHTML(size.name)}<span>›</span></a>`).join('')}</div>`;
  loadCategoryIcons(view);
  scrollToCatalogTop();
}

function showProducts(category, size, productId, backLink = categoryLink(category)) {
  leaveHome();
  const { designs } = groups.get(category.id).measures.find(measure => measure.size === size);
  view.innerHTML = `${catalogHeading({ category, title: catalogTitle(category, size), count: designs.length, backLink })}<div id="size-products"></div>`;
  loadCategoryIcons(view);
  const gallery = view.querySelector('#size-products');
  renderProducts(gallery, category, size, designs);
  const target = productId && gallery.querySelectorAll('[data-index]')[designs.findIndex(({ product }) => encodeURIComponent(product.id) === productId)];
  if (!target) scrollToCatalogTop();
  else requestAnimationFrame(() => {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
}

function renderProducts(container, category, size, designs) {
  if (!designs.length) {
    container.innerHTML = '<div class="empty"><strong>Sin referencias disponibles</strong><p>Pronto encontrarás nuevos diseños para esta categoría.</p></div>';
    return;
  }
  container.innerHTML = `${photoSelectionControls}<p class="gallery-count">Precios en pesos colombianos (COP)</p><div class="gallery">${designs.map(({ product, number, title }, index) => {
    const message = `Hola, quiero pedir este producto:\nCategoría: ${category.name}\nMedida: ${size.name}\nDiseño: ${number}`;
    const orderUrl = `${orderWhatsApp}?text=${encodeURIComponent(message)}`;
    return `<article class="product-card"><div class="product-media"><button class="product-photo" data-index="${index}" type="button" aria-label="Ampliar ${title}"><img src="${escapeHTML(product.image)}" alt="${title}" loading="${index < 4 ? 'eager' : 'lazy'}" decoding="async" width="960" height="1280"></button><label class="photo-select"><input class="photo-check" type="checkbox" aria-label="Seleccionar fotografía: ${title}"><span aria-hidden="true"></span></label></div><div class="product-info"><h3>${title}</h3><div class="price-line"><span>Al detal</span><strong>${formatCOP(product.retail)}</strong></div><div class="price-line wholesale"><span>Al mayor</span><strong>${formatCOP(product.wholesale)}</strong></div><a class="product-order" href="${orderUrl}" target="_blank" rel="noopener" aria-label="Pedir por WhatsApp: ${title}">Pedir por WhatsApp</a></div></article>`;
  }).join('')}</div>`;
  photoSelection.connect(container, designs.map(({ product }) => product));
  for (const button of container.querySelectorAll('[data-index]')) {
    button.onclick = () => {
      const { product, title } = designs[Number(button.dataset.index)];
      largePhoto.src = product.image;
      largePhoto.alt = `${category.name} · ${size.name} · ${title}`;
      document.querySelector('#photoCaption').textContent = `${title} · Detal ${formatCOP(product.retail)} · Mayor ${formatCOP(product.wholesale)}`;
      photoDialog.showModal();
    };
  }
}

function route() {
  if (!catalog) return;
  photoSelection.reset();
  const [page, categoryId, sizeId, productId] = location.hash.slice(1).split('/');
  const category = catalog.categories.find(item => encodeURIComponent(item.id) === categoryId);
  const size = category?.sizes.find(item => encodeURIComponent(item.route) === sizeId);
  if (page === 'producto' && size) showProducts(category, size, productId);
  else if (page === 'categoria' && category) showCategory(category);
  else if (page === 'medidas' && category) {
    if (size) showProducts(category, size, undefined, categoryMeasuresLink(category));
    else showCategoryMeasures(category);
  } else {
    home();
    if (page === 'categorias' || page === 'categorias-destacadas') requestAnimationFrame(() => document.getElementById(page).scrollIntoView());
    else if (page === 'inicio') scrollToCatalogTop();
  }
}

async function loadCatalog() {
  view.innerHTML = '<p class="gallery-count" role="status">Cargando catálogo…</p>';
  try {
    const response = await fetch('/api/catalog', { cache: 'no-store', headers: { 'X-Catalog-View': 'public' } });
    if (!response.ok) throw new Error();
    catalog = await response.json();
    groups = indexCatalog(catalog);
    headerSearch.updateResults();
    route();
  } catch {
    view.innerHTML = '<div class="empty" role="status"><strong>No pudimos cargar el catálogo.</strong><p><button type="button" class="btn primary">Reintentar</button></p></div>';
    view.querySelector('button').onclick = loadCatalog;
  }
}

const callback = new URLSearchParams(location.hash.slice(1));
if (callback.has('invite_token') || callback.has('recovery_token')) location.replace(`/admin/${location.hash}`);
else {
  window.addEventListener('hashchange', () => {
    setSearchOpen(false);
    route();
  });
  loadCatalog();
  startWhatsAppGroup();
}
