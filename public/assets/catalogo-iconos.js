const icons = {
  sabanas: ['Sábanas', '<path d="M3 18V6m18 12v-7a2 2 0 0 0-2-2H8v6m-5 0h18M3 9h5"/><path d="M3 18h18"/>'],
  edredones: ['Edredones', '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m3 9 6-6m-6 12L15 3M3 21 21 3M9 21 21 9m-6 12 6-6"/>'],
  cortinas: ['Cortinas', '<path d="M3 3h18M5 3v17c4-2 6-5 7-8-3-2-4-5-4-9M19 3v17c-4-2-6-5-7-8 3-2 4-5 4-9"/>'],
  cobijas: ['Cobijas', '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 15h16M8 18h8M8 7h8M8 10h8"/>'],
  almohadas: ['Almohadas', '<rect x="3" y="6" width="18" height="12" rx="4"/><path d="m3 6 3 3m15-3-3 3M3 18l3-3m15 3-3-3"/>'],
  toallas: ['Toallas', '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 14h16M4 17h16M8 6v5m4-5v5m4-5v5"/>'],
  bolsos: ['Bolsos escolares', '<rect x="5" y="6" width="14" height="15" rx="4"/><path d="M9 6V4a3 3 0 0 1 6 0v2M8 14h8v4H8zM5 10H3v7h2m14-7h2v7h-2"/>'],
  peluches: ['Oso de peluche', '<path d="M6 7a2.6 2.6 0 1 1 3-3.1m9 3.1a2.6 2.6 0 1 0-3-3.1M7.5 13.5c-2.7.5-4.2 2.1-3.5 3.5.4.8 1.4 1 2.6.5m9.9-4c2.7.5 4.2 2.1 3.5 3.5-.4.8-1.4 1-2.6.5M9.6 20.2a5.7 5.7 0 0 0 4.8 0"/><ellipse cx="12" cy="9" rx="6.3" ry="5.4"/><ellipse cx="12" cy="11" rx="2.2" ry="1.5"/><path d="M9.5 8.2h.1m4.8 0h.1M12 10.4v.5"/><ellipse cx="7.7" cy="19.2" rx="2.3" ry="2.6" transform="rotate(-20 7.7 19.2)"/><ellipse cx="16.3" cy="19.2" rx="2.3" ry="2.6" transform="rotate(20 16.3 19.2)"/>'],
  colchas: ['Colchas españolas', '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m12 6 6 6-6 6-6-6zM12 3v3m0 12v3M3 12h3m12 0h3"/>'],
  general: ['Icono genérico', '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12h8m-4-4v8"/>'],
};

const originalIcons = ['sabanas', 'cortinas', 'cobijas', 'almohadas', 'edredones', 'colchas', 'toallas', 'bolsos'];
const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
const namedIcons = new Map(Object.entries(icons).map(([key, [name]]) => [normalize(name), key]));
namedIcons.set('peluches', 'peluches');
namedIcons.set('protector de colchon', 'sabanas');

export const categoryIconOptions = Object.entries(icons).map(([key, [name]]) => [key, name]);
export const maxCategoryIconBytes = 2 * 1024 * 1024;

export function defaultCategoryIcon({ id, name }) {
  return namedIcons.get(normalize(name)) || (/^[0-7]$/.test(id) ? originalIcons[Number(id)] : 'general');
}

export function hasCategoryIcon(key) {
  return Object.hasOwn(icons, key);
}

export function categoryIconSvg(key, { color = 'currentColor', size = 24 } = {}) {
  const [, paths] = hasCategoryIcon(key) ? icons[key] : icons.general;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}
