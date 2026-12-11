import { categoryIconSvg, defaultCategoryIcon } from './catalogo-iconos.js';

const pesos = new Intl.NumberFormat('es-CO');

export function formatCOP(amount) {
  return `$${pesos.format(amount)}`;
}

export function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export function categoryIconMarkup(category, fallback = categoryIconSvg(defaultCategoryIcon(category))) {
  return `${fallback}<img data-category-icon="/api/catalog/category-icons/${encodeURIComponent(category.id)}" width="27" height="27" alt="" hidden>`;
}

export function loadCategoryIcons(container) {
  for (const image of container.querySelectorAll('img[data-category-icon]')) {
    image.addEventListener('load', () => {
      image.previousElementSibling.setAttribute('hidden', '');
      image.hidden = false;
    }, { once: true });
    image.src = image.dataset.categoryIcon;
    delete image.dataset.categoryIcon;
  }
}
