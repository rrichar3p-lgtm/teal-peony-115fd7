import { escapeHTML, formatCOP } from './ui.js';
import { categoryLink, categoryMeasuresLink, indexCatalog, renderCatalogHome, sizeLink } from './catalogo-inicio.js';
import { photoSelectionControls, startPhotoSelection } from './catalogo-fotos.js';
import { scrollToCatalogTop, startWhatsAppGroup } from './whatsapp-group.js';

const view = document.querySelector('#view');
const hero = document.querySelector('.hero');
const menu = document.querySelector('#menu');
const navigation = document.querySelector('#navlinks');
const photoDialog = document.querySelector('#photoDialog');
const largePhoto = document.querySelector('#largePhoto');
const orderWhatsApp = 'https://wa.me/573143741101';
const photoSelection = startPhotoSelection();
let catalog;
let groups;
let disposeHome;

menu.onclick = () => {
  navigation.hidden = !navigation.hidden;
  menu.setAttribute('aria-expanded', String(!navigation.hidden));
};
navigation.addEventListener('click', () => {
  navigation.hidden = true;
  menu.setAttribute('aria-expanded', 'false');
});
document.querySelector('#closePhoto').onclick = () => photoDialog.close();
photoDialog.addEventListener('close', () => largePhoto.removeAttribute('src'));

function home() {
  hero.hidden = false;
  if (disposeHome) return;
  view.parentElement.classList.add('catalog-home');
  disposeHome = renderCatalogHome(view, groups);
}

function leaveHome() {
  hero.hidden = true;
  disposeHome?.();
  disposeHome = undefined;
  view.parentElement.classList.remove('catalog-home');
}

function showCategory(category) {
  leaveHome();
  const measures = groups.get(category.id).measures;
  const featured = measures.find(({ designs }) => designs.length);
  view.innerHTML = `<a class="back" href="#categorias">‹ Todas las categorías</a><div class="intro"><div class="eyebrow">Catálogo</div><h2>${escapeHTML(category.name)}</h2><p>${escapeHTML(category.description)}</p></div>${measures.length > 1 ? `<nav class="category-measures" aria-label="Medidas y referencias">${measures.map(({ size }) => `
    <a href="${sizeLink(category, size)}">${escapeHTML(size.name)}</a>`).join('')}</nav>` : ''}${featured ? `<h3 class="featured-measure">${escapeHTML(featured.size.name === 'Ver referencias' ? 'Referencias disponibles' : featured.size.name)}</h3>` : ''}<div id="category-products"></div>`;
  renderProducts(view.querySelector('#category-products'), category, featured?.size, featured?.designs ?? []);
  scrollToCatalogTop();
}

function showCategoryMeasures(category) {
  leaveHome();
  const href = categoryMeasuresLink(category);
  view.innerHTML = `<a class="back" href="#categorias-destacadas">‹ Todas las categorías</a><div class="intro"><div class="eyebrow">Catálogo</div><h2>${escapeHTML(category.name)}</h2><p>${escapeHTML(category.description)}</p></div><div class="cards">${category.sizes.map(size => `
    <a class="sub" href="${href}/${encodeURIComponent(size.route)}">${escapeHTML(size.name)}<span>›</span></a>`).join('')}</div>`;
  scrollToCatalogTop();
}

function showProducts(category, size, productId, backLink = categoryLink(category)) {
  leaveHome();
  const { designs } = groups.get(category.id).measures.find(measure => measure.size === size);
  view.innerHTML = `<a class="back" href="${backLink}">‹ Volver a ${escapeHTML(category.name)}</a><div class="intro"><div class="eyebrow">${escapeHTML(category.name)}</div><h2>${escapeHTML(size.name)}</h2></div><div id="size-products"></div>`;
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
  container.innerHTML = `<p class="gallery-count">${designs.length} ${designs.length === 1 ? 'diseño' : 'diseños'} · Precios en pesos colombianos (COP)</p>${photoSelectionControls}<div class="gallery">${designs.map(({ product, number, title }, index) => {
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
    route();
  } catch {
    view.innerHTML = '<div class="empty" role="status"><strong>No pudimos cargar el catálogo.</strong><p><button type="button" class="btn primary">Reintentar</button></p></div>';
    view.querySelector('button').onclick = loadCatalog;
  }
}

const callback = new URLSearchParams(location.hash.slice(1));
if (callback.has('invite_token') || callback.has('recovery_token')) location.replace(`/admin/${location.hash}`);
else {
  window.addEventListener('hashchange', route);
  loadCatalog();
  startWhatsAppGroup();
}
