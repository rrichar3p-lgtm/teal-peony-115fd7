const pesos = new Intl.NumberFormat('es-CO');

export function formatCOP(amount) {
  return `$${pesos.format(amount)}`;
}

export function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}
