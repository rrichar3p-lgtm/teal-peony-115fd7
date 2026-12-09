import { categoryIcons } from './catalogo-iconos.js';
import { escapeHTML, formatCOP } from './ui.js';

const view = document.querySelector('#view');
const hero = document.querySelector('.hero');
const menu = document.querySelector('#menu');
const navigation = document.querySelector('#navlinks');
const photoDialog = document.querySelector('#photoDialog');
const largePhoto = document.querySelector('#largePhoto');
const genericIcon = '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12h8m-4-4v8"/>';
const orderWhatsApp = 'https://wa.me/573143741101';
let catalog;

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
  view.innerHTML = `<div class="intro"><div class="eyebrow">Explora</div><h2>Categorías destacadas</h2><p>Encuentra rápido lo que necesitas para tu hogar o tu negocio.</p></div><div class="cards">${catalog.categories.map(category => `
    <a class="category" href="#categoria/${encodeURIComponent(category.id)}"><span class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${categoryIcons[Number(category.id)] || genericIcon}</svg></span><h3>${escapeHTML(category.name)}</h3><p>${escapeHTML(category.description)}</p><span class="arrow" aria-hidden="true">›</span></a>`).join('')}</div>`;
}

function showCategory(category) {
  hero.hidden = true;
  view.innerHTML = `<a class="back" href="#categorias">‹ Todas las categorías</a><div class="intro"><div class="eyebrow">Catálogo</div><h2>${escapeHTML(category.name)}</h2><p>${escapeHTML(category.description)}</p></div><div class="cards">${category.sizes.map(size => `
    <a class="sub" href="#producto/${encodeURIComponent(category.id)}/${encodeURIComponent(size.route)}">${escapeHTML(size.name)}<span>›</span></a>`).join('')}</div>`;
  window.scrollTo(0, 0);
}

function showProducts(category, size) {
  hero.hidden = true;
  const earlierSizes = new Set(category.sizes.slice(0, category.sizes.indexOf(size)).map(item => item.id));
  const items = [];
  let earlierCount = 0;
  for (const product of catalog.products) {
    if (product.sizeId === size.id) items.push(product);
    else if (earlierSizes.has(product.sizeId)) earlierCount += 1;
  }
  const heading = `<a class="back" href="#categoria/${encodeURIComponent(category.id)}">‹ Volver a ${escapeHTML(category.name)}</a><div class="intro"><div class="eyebrow">${escapeHTML(category.name)}</div><h2>${escapeHTML(size.name)}</h2></div>`;
  if (!items.length) {
    view.innerHTML = heading + '<div class="empty"><strong>Sin referencias disponibles</strong><p>Pronto encontrarás nuevos diseños para esta categoría.</p></div>';
  } else {
    const designs = items.map((product, index) => {
      const number = String(earlierCount + index + 1).padStart(2, '0');
      return { product, number, title: `Diseño ${number}` };
    });
    view.innerHTML = heading + `<p class="gallery-count">${items.length} ${items.length === 1 ? 'diseño' : 'diseños'} · Precios en pesos colombianos (COP)</p><div class="gallery">${designs.map(({ product, number, title }, index) => {
      const message = `Hola, quiero pedir este producto:\nCategoría: ${category.name}\nMedida: ${size.name}\nDiseño: ${number}`;
      const orderUrl = `${orderWhatsApp}?text=${encodeURIComponent(message)}`;
      return `<article class="product-card"><button class="product-photo" data-index="${index}" type="button" aria-label="Ampliar ${title}"><img src="${escapeHTML(product.image)}" alt="${title}" loading="${index < 4 ? 'eager' : 'lazy'}" decoding="async" width="960" height="1280"></button><div class="product-info"><h3>${title}</h3><div class="price-line"><span>Al detal</span><strong>${formatCOP(product.retail)}</strong></div><div class="price-line wholesale"><span>Al mayor</span><strong>${formatCOP(product.wholesale)}</strong></div><a class="product-order" href="${orderUrl}" target="_blank" rel="noopener" aria-label="Pedir por WhatsApp: ${title}">Pedir por WhatsApp</a></div></article>`;
    }).join('')}</div>`;
    for (const button of view.querySelectorAll('[data-index]')) {
      button.onclick = () => {
        const { product, title } = designs[Number(button.dataset.index)];
        largePhoto.src = product.image;
        largePhoto.alt = `${category.name} · ${size.name} · ${title}`;
        document.querySelector('#photoCaption').textContent = `${title} · Detal ${formatCOP(product.retail)} · Mayor ${formatCOP(product.wholesale)}`;
        photoDialog.showModal();
      };
    }
  }
  window.scrollTo(0, 0);
}

function route() {
  if (!catalog) return;
  const [page, categoryId, sizeId] = location.hash.slice(1).split('/');
  const category = catalog.categories.find(item => item.id === categoryId);
  const size = category?.sizes.find(item => item.route === sizeId);
  if (page === 'producto' && size) showProducts(category, size);
  else if (page === 'categoria' && category) showCategory(category);
  else {
    home();
    if (page === 'categorias') requestAnimationFrame(() => document.querySelector('#categorias').scrollIntoView());
    else if (page === 'inicio') window.scrollTo(0, 0);
  }
}

async function loadCatalog() {
  view.innerHTML = '<p class="gallery-count" role="status">Cargando catálogo…</p>';
  try {
    const response = await fetch('/api/catalog', { cache: 'no-store', headers: { 'X-Catalog-View': 'public' } });
    if (!response.ok) throw new Error();
    catalog = await response.json();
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
}
