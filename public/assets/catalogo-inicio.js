import { categoryIconSvg, defaultCategoryIcon } from './catalogo-iconos.js';
import { startCategoryCarousel } from './catalogo-carrusel.js';
import { categoryIconMarkup, escapeHTML, loadCategoryIcons } from './ui.js';

const searchIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
const chevron = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const pauseIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M9 5v14m6-14v14"/></svg>';
const resultLimit = 24;

export const categoryLink = category => `#categoria/${encodeURIComponent(category.id)}`;
export const categoryMeasuresLink = category => `#medidas/${encodeURIComponent(category.id)}`;
export const sizeLink = (category, size) => `#producto/${encodeURIComponent(category.id)}/${encodeURIComponent(size.route)}`;

export function catalogTitle(category, size) {
  if (!size || size.name === 'Ver referencias') return category.name;
  if (category.name === 'Sábanas' && size.name === '1.40 m') return `${category.name} matrimoniales ${size.name}`;
  return `${category.name} ${size.name}`;
}

const words = value => (String(value).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/×/g, 'x')
  .match(/\d+(?:[.,]\d+)?|[a-z]+/g) ?? []).map(token => /^\d/.test(token) ? String(Number(token.replace(',', '.'))) : token);
const matches = (query, tokens) => query.every(term => tokens.some(token => /^\d/.test(term) ? token === term : token.startsWith(term)));

export function indexCatalog({ categories, products }) {
  const bySize = new Map();
  for (const product of products) {
    if (!bySize.has(product.sizeId)) bySize.set(product.sizeId, []);
    bySize.get(product.sizeId).push(product);
  }
  return new Map(categories.map(category => {
    const categoryWords = words(category.name);
    let count = 0;
    let cover;
    const measures = category.sizes.map(size => {
      const measureWords = words(size.name === 'Ver referencias' ? `${category.name} ${size.name}` : catalogTitle(category, size));
      const designs = (bySize.get(size.id) ?? []).map(product => {
        const number = String(++count).padStart(2, '0');
        const title = `Diseño ${number}`;
        return { product, number, title, tokens: [...measureWords, ...words(`${title} ${product.title}`)] };
      });
      cover ||= designs.find(({ product }) => product.image)?.product.image;
      return { size, designs, tokens: measureWords };
    });
    return [category.id, { category, measures, cover, tokens: categoryWords }];
  }));
}

function searchCatalog(entries, query) {
  const suggestions = [];
  const designsFound = [];
  let total = 0;
  for (const { category, measures, tokens } of entries) {
    if (matches(query, tokens)) {
      suggestions.push({ href: categoryLink(category), label: category.name, detail: 'Categoría' });
      total += 1;
      continue;
    }
    for (const { size, designs, tokens: measureWords } of measures) {
      const href = sizeLink(category, size);
      if (matches(query, measureWords)) {
        suggestions.push({ href, label: size.name, detail: category.name });
        total += 1;
        continue;
      }
      for (const { product, title, tokens: designWords } of designs) {
        if (!matches(query, designWords)) continue;
        if (designsFound.length < resultLimit) {
          designsFound.push({ href: `${href}/${encodeURIComponent(product.id)}`, label: title, detail: `${category.name} · ${size.name}` });
        }
        total += 1;
      }
    }
  }
  return { results: suggestions.concat(designsFound).slice(0, resultLimit), total };
}

function shortcuts(entries) {
  return ['sabanas', 'edredones', 'cobijas', 'cortinas'].map(name => {
    const entry = entries.find(({ tokens }) => tokens.join(' ') === name);
    if (!entry) return '';
    const { category, measures } = entry;
    const sheetsSize = name === 'sabanas' && measures.find(({ size }) => words(size.name).join(' ') === '1.4 m')?.size;
    return `<a href="${sheetsSize ? sizeLink(category, sheetsSize) : categoryLink(category)}">${categoryIconSvg(defaultCategoryIcon(category))}<span>${escapeHTML(category.name)}${sheetsSize ? '<small>1.40</small>' : ''}</span></a>`;
  }).join('');
}

function thumbnail(source, width) {
  const photo = new URL(source, location.href);
  const url = new URL('/.netlify/images', photo.origin);
  url.search = new URLSearchParams({ url: photo.pathname + photo.search, w: width, h: width * 0.8, fit: 'cover', fm: 'webp', q: '72' });
  return escapeHTML(url.href);
}

function categoryCard({ category, cover }) {
  const icon = defaultCategoryIcon(category);
  const photo = cover ? `<img class="carousel-photo" src="${thumbnail(cover, 200)}" srcset="${thumbnail(cover, 400)} 2x" data-original="${escapeHTML(cover)}" width="200" height="160" alt="" loading="lazy" decoding="async">` : '';
  return `<a class="carousel-card" href="${categoryLink(category)}"><span class="carousel-media"><span class="carousel-placeholder">${categoryIconSvg(icon, { size: 38 })}</span>${photo}</span><span class="carousel-label">${categoryIconMarkup(category)}<span>${escapeHTML(category.name)}</span></span></a>`;
}

function searchMarkup(inputId, resultsId, quickLinks = '') {
  return `<search class="catalog-search">
    <h2>${searchIcon} <label for="${inputId}">¿Qué estás buscando?</label></h2>
    <form class="catalog-search-form">
      <button type="submit" aria-label="Buscar">${searchIcon}</button>
      <input id="${inputId}" type="search" placeholder="Buscar productos, medidas…" autocomplete="off" maxlength="100" aria-controls="${resultsId}">
    </form>
    ${quickLinks ? `<div class="catalog-shortcuts" role="group" aria-label="Accesos directos">${quickLinks}</div>` : ''}
    <div class="catalog-results" id="${resultsId}" hidden></div>
    <p class="catalog-sr-only" role="status"></p>
  </search>`;
}

function connectCatalogSearch(search, readEntries) {
  const input = search.querySelector('input');
  const resultsPanel = search.querySelector('.catalog-results');
  const status = search.querySelector('[role="status"]');
  function updateResults() {
    const query = words(input.value);
    resultsPanel.hidden = !query.length;
    if (!query.length) {
      resultsPanel.replaceChildren();
      status.textContent = '';
      return;
    }
    const entries = readEntries();
    if (!entries) {
      status.textContent = 'El catálogo todavía no está disponible.';
      resultsPanel.innerHTML = '<p>El catálogo todavía no está disponible.</p>';
      return;
    }
    const { results, total } = searchCatalog(entries, query);
    status.textContent = total === 1 ? '1 resultado' : `${total} resultados`;
    resultsPanel.innerHTML = total ? `<ul>${results.map(({ href, label, detail }) => `
      <li><a href="${href}"><span><strong>${escapeHTML(label)}</strong><small>${escapeHTML(detail)}</small></span>${chevron}</a></li>`).join('')}</ul>${total > results.length ? '<p>Añade otra palabra o una medida para afinar tu búsqueda.</p>' : ''}` : '<p>No encontramos coincidencias. Prueba con una categoría o una medida, como «1.40».</p>';
  }
  input.addEventListener('input', event => { if (!event.isComposing) updateResults(); });
  input.addEventListener('compositionend', updateResults);
  input.form.addEventListener('submit', event => {
    event.preventDefault();
    updateResults();
    (resultsPanel.querySelector('a') ?? input).focus();
  });
  return { input, updateResults };
}

export function renderHeaderSearch(panel, readEntries) {
  panel.innerHTML = searchMarkup('header-catalog-query', 'header-catalog-results');
  return connectCatalogSearch(panel.querySelector('search'), readEntries);
}

export function renderCatalogHome(view, groups) {
  const entries = [...groups.values()];
  const quickLinks = shortcuts(entries);
  view.innerHTML = `<div class="catalog-discovery-band"><div class="catalog-discovery">
    ${searchMarkup('catalog-query', 'catalog-results', quickLinks)}
    <section class="category-carousel" aria-labelledby="carousel-title">
      <h2 id="carousel-title">Explora nuestras categorías</h2>
      ${entries.length ? `<div class="carousel-frame">
        <div class="carousel-track" id="carousel-track">${entries.map(categoryCard).join('')}</div>
        <button class="carousel-arrow carousel-prev" type="button" aria-label="Categoría anterior" aria-controls="carousel-track" hidden>${chevron}</button>
        <button class="carousel-arrow carousel-next" type="button" aria-label="Siguiente categoría" aria-controls="carousel-track" hidden>${chevron}</button>
      </div><div class="carousel-controls" hidden><div class="carousel-dots" aria-hidden="true">${entries.map(() => '<span></span>').join('')}</div><button class="carousel-pause" type="button" aria-label="Pausar carrusel" aria-controls="carousel-track" aria-pressed="false">${pauseIcon}</button></div>` : '<p class="carousel-empty">Pronto encontrarás nuevas categorías.</p>'}
    </section>
  </div></div>
  <section class="main" id="categorias-destacadas" aria-labelledby="fixed-category-title">
    <div class="intro"><div class="eyebrow">Explora</div><h2 id="fixed-category-title">Categorías destacadas</h2><p>Encuentra rápido lo que necesitas para tu hogar o tu negocio.</p></div>
    <div class="cards">${entries.map(({ category }) => `
      <a class="category" href="${categoryMeasuresLink(category)}"><span class="icon">${categoryIconMarkup(category)}</span><h3>${escapeHTML(category.name)}</h3><p>${escapeHTML(category.description)}</p><span class="arrow" aria-hidden="true">›</span></a>`).join('')}</div>
  </section>`;
  loadCategoryIcons(view.querySelector('#categorias-destacadas'));

  connectCatalogSearch(view.querySelector('.catalog-search'), () => entries);

  const carousel = view.querySelector('.category-carousel');
  const track = carousel.querySelector('.carousel-track');
  if (!track) return () => {};
  track.addEventListener('error', event => {
    const image = event.target;
    if (!image.classList.contains('carousel-photo')) return;
    if (!image.dataset.original) {
      image.hidden = true;
      return;
    }
    image.removeAttribute('srcset');
    image.src = image.dataset.original;
    delete image.dataset.original;
  }, true);
  loadCategoryIcons(track);
  return startCategoryCarousel(carousel, count => {
    const template = document.createElement('template');
    template.innerHTML = entries.slice(0, count).map(categoryCard).join('');
    for (const clone of template.content.children) {
      clone.setAttribute('aria-hidden', 'true');
      clone.tabIndex = -1;
    }
    loadCategoryIcons(template.content);
    return template.content;
  });
}
