import { acceptInvite, getUser, login, logout, onAuthChange, recoverPassword, refreshSession, requestPasswordRecovery } from '@netlify/identity';
import { categoryIconMarkup, escapeHTML, formatCOP, loadCategoryIcons } from '../public/assets/ui.js';
import { categoryIconOptions, categoryIconSvg, defaultCategoryIcon, maxCategoryIconBytes } from '../public/assets/catalogo-iconos.js';
import { whatsappInvitation } from '../public/assets/whatsapp-invitation.js';

const element = id => document.getElementById(id);
const field = (form, name) => form.elements.namedItem(name);
const access = element('access');
const workspace = element('workspace');
const loginForm = element('login-form');
const recoveryForm = element('recovery-form');
const passwordForm = element('password-form');
const uploadForm = element('upload-form');
const uploadCategory = element('upload-category');
const uploadSize = element('upload-size');
const inventoryCategory = element('inventory-category');
const inventoryList = element('inventory-list');
const editDialog = element('edit-dialog');
const removeDialog = element('remove-dialog');
const categoryList = element('category-list');
const categoryForm = element('category-form');
const whatsappForm = element('whatsapp-form');
const whatsappInvite = field(whatsappForm, 'invite');
const whatsappEnabled = field(whatsappForm, 'enabled');
const reloadWhatsApp = element('reload-whatsapp');
const iconDialog = element('category-icon-dialog');
const iconForm = element('category-icon-form');
const cancelIcon = element('cancel-category-icon');
const selectAll = element('select-all');
const selected = new Set();
const blankCatalog = () => ({ categories: [], products: [] });
let catalog = blankCatalog();
let visible = [];
let queue = [];
let uploadBusy = false;
let editing = [];
let removing;
let identityAction;
let publishedIconCategories = [];
let editingCategory;
let whatsappLoad;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function notice(id, message = '', tone = '') {
  const target = element(id);
  target.textContent = message;
  target.hidden = !message;
  target.classList.toggle('error', tone === 'error');
  target.classList.toggle('success', tone === 'success');
}

async function api(path, { method = 'GET', body } = {}) {
  const options = { method, cache: 'no-store', credentials: 'same-origin' };
  if (body instanceof FormData) options.body = body;
  else if (body) {
    options.body = JSON.stringify(body);
    options.headers = { 'Content-Type': 'application/json' };
  }
  let response;
  try {
    response = await fetch(`/api/${path}`, options);
    if (response.status === 401 && path !== 'admin/session' && await refreshSession()) {
      response = await fetch(`/api/${path}`, options);
    }
  } catch {
    throw new ApiError(0, 'No hay conexión con el catálogo. Comprueba tu conexión e intenta de nuevo.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && !workspace.hidden) {
      showAccess('login', 'Tu sesión terminó. Inicia sesión nuevamente.', 'error');
    }
    throw new ApiError(response.status, result.error || 'No pudimos completar la solicitud. Intenta de nuevo.');
  }
  return result;
}

function showAccess(mode, message, tone) {
  element('loading').hidden = true;
  workspace.hidden = true;
  access.hidden = false;
  if (mode !== 'password') identityAction = undefined;
  for (const dialog of [editDialog, removeDialog, iconDialog]) if (dialog.open) dialog.close();
  element('access-title').textContent = mode === 'recovery' ? 'Recuperar contraseña' : mode === 'password' ? 'Establecer contraseña' : 'Administración del catálogo';
  element('access-description').textContent = mode === 'recovery' ? 'Ingresa el correo de tu cuenta autorizada.' : mode === 'password'
    ? 'Elige una contraseña nueva para tu cuenta.' : 'Ingresa con tu cuenta autorizada para gestionar las fotos y los precios.';
  loginForm.hidden = mode !== 'login';
  recoveryForm.hidden = mode !== 'recovery';
  passwordForm.hidden = mode !== 'password';
  notice('access-feedback', message, tone);
}

async function openWorkspace() {
  const { email } = await api('admin/session');
  element('loading').hidden = true;
  access.hidden = true;
  workspace.hidden = false;
  element('session-info').textContent = email || 'Sesión de administración activa';
  if (!element('whatsapp-group').hidden) loadWhatsAppGroup();
  await refreshCatalog();
  if (!element('categories').hidden) await loadPublishedIconCategories();
}

function handleSubmit(form, callback) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button:not([type="button"])');
    if (button.disabled) return;
    button.disabled = true;
    try {
      await callback(form);
    } finally {
      button.disabled = false;
      if (form === uploadForm) syncQueue();
    }
  });
}

function signInError(error) {
  if (error instanceof ApiError) return error.message;
  if (error.status === 429) return 'Demasiados intentos. Espera unos minutos antes de volver a intentar.';
  return 'No pudimos iniciar sesión. Verifica tus datos y el estado de tu invitación.';
}

handleSubmit(loginForm, async form => {
  notice('access-feedback');
  try {
    await login(field(form, 'email').value.trim(), field(form, 'password').value);
    form.reset();
    await openWorkspace();
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) await logout().catch(() => {});
    notice('access-feedback', signInError(error), 'error');
  }
});

element('show-recovery').onclick = () => {
  field(recoveryForm, 'email').value = field(loginForm, 'email').value;
  showAccess('recovery');
  field(recoveryForm, 'email').focus();
};
for (const button of document.querySelectorAll('[data-back-login]')) button.onclick = () => showAccess('login');

handleSubmit(recoveryForm, async form => {
  try {
    await requestPasswordRecovery(field(form, 'email').value.trim());
  } catch (error) {
    if (error.status === 429 || !error.status || error.status >= 500) {
      notice('access-feedback', 'No pudimos solicitar el enlace ahora. Intenta de nuevo más tarde.', 'error');
      return;
    }
  }
  form.reset();
  showAccess('login', 'Si el correo pertenece a una cuenta, recibirás un enlace de recuperación.', 'success');
});

handleSubmit(passwordForm, async form => {
  if (!identityAction) return;
  const { token, type } = identityAction;
  try {
    const complete = type === 'invite' ? acceptInvite : recoverPassword;
    await complete(token, field(form, 'password').value);
  } catch {
    notice('access-feedback', 'No pudimos guardar la contraseña. Verifica que el enlace siga vigente.', 'error');
    return;
  }
  form.reset();
  identityAction = undefined;
  try {
    await openWorkspace();
  } catch (error) {
    if (error.status === 403) await logout().catch(() => {});
    showAccess('login', error.status === 403 ? 'La contraseña se guardó. Tu cuenta aún no tiene permisos de administración.' : signInError(error), 'error');
  }
});

function clearWorkspace() {
  catalog = blankCatalog();
  selected.clear();
  queue.forEach(item => URL.revokeObjectURL(item.preview));
  queue = [];
  inventoryList.replaceChildren();
  element('upload-queue').replaceChildren();
  categoryList.replaceChildren();
  publishedIconCategories = [];
  categoryForm.reset();
  whatsappForm.reset();
  whatsappForm.hidden = true;
  whatsappInvite.setCustomValidity('');
  createIconPicker();
  uploadForm.reset();
  showAccess('login');
}

element('logout').onclick = async () => {
  await logout().catch(() => {});
  clearWorkspace();
};
onAuthChange(event => { if (event === 'logout' && !workspace.hidden) clearWorkspace(); });

for (const button of document.querySelectorAll('[data-section]')) {
  button.onclick = () => {
    for (const tab of document.querySelectorAll('[data-section]')) {
      const current = tab === button;
      if (current) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
      element(tab.dataset.section).hidden = !current;
    }
    if (button.dataset.section === 'categories') loadPublishedIconCategories();
    if (button.dataset.section === 'whatsapp-group' && whatsappForm.hidden) loadWhatsAppGroup();
  };
}

function loadWhatsAppGroup() {
  if (whatsappLoad) return whatsappLoad;
  reloadWhatsApp.hidden = true;
  notice('whatsapp-feedback', 'Cargando configuración…');
  whatsappLoad = api('admin/whatsapp-group').then(settings => {
    if (workspace.hidden) return;
    whatsappInvite.value = settings.invite;
    whatsappEnabled.checked = settings.enabled;
    whatsappForm.hidden = false;
    notice('whatsapp-feedback');
  }).catch(error => {
    notice('whatsapp-feedback', error.message, 'error');
    reloadWhatsApp.hidden = false;
  }).finally(() => { whatsappLoad = undefined; });
  return whatsappLoad;
}

function readWhatsAppInvite() {
  const invite = whatsappInvitation(whatsappInvite.value);
  whatsappInvite.setCustomValidity(invite ? '' : 'Ingresa un enlace de invitación válido de chat.whatsapp.com.');
  return whatsappInvite.reportValidity() ? invite : null;
}

reloadWhatsApp.onclick = loadWhatsAppGroup;
whatsappInvite.oninput = () => whatsappInvite.setCustomValidity('');
element('test-whatsapp').onclick = () => {
  const invite = readWhatsAppInvite();
  if (invite) window.open(invite, '_blank', 'noopener,noreferrer');
};

handleSubmit(whatsappForm, async () => {
  const invite = readWhatsAppInvite();
  if (!invite) return;
  const enabled = whatsappEnabled.checked;
  notice('whatsapp-feedback', 'Guardando cambios…');
  try {
    await api('admin/whatsapp-group', { method: 'PUT', body: { invite, enabled } });
    notice('whatsapp-feedback', enabled ? 'Enlace guardado. Los dos botones del catálogo están activos.' :
      'Cambios guardados. Los dos botones están desactivados.', 'success');
  } catch (error) {
    notice('whatsapp-feedback', error.message, 'error');
  }
});

function setOptions(select, items, empty = 'Selecciona…') {
  const before = select.value;
  select.replaceChildren(new Option(empty, ''), ...items.map(item => new Option(item.name, item.id)));
  if (items.some(item => item.id === before)) select.value = before;
}

function showSizes() {
  const category = catalog.categories.find(item => item.id === uploadCategory.value);
  setOptions(uploadSize, category?.sizes || []);
  uploadSize.disabled = !category || uploadBusy;
}

function renderCategoryList() {
  const rows = new Map(catalog.categories.map(category => [category.id, category]));
  for (const category of publishedIconCategories) if (!rows.has(category.id)) rows.set(category.id, category);
  categoryList.innerHTML = [...rows.values()].map(category => `<li>
    <span class="icon-swatch">${categoryIconMarkup(category)}</span>
    <div><strong>${escapeHTML(category.name)}</strong><small>${escapeHTML(category.sizes.map(size => size.name).join(' · '))}</small></div>
    <button class="button secondary" type="button" data-edit-icon="${escapeHTML(category.id)}" aria-label="Editar icono de ${escapeHTML(category.name)}">Editar icono</button>
  </li>`).join('');
  loadCategoryIcons(categoryList);
}

async function loadPublishedIconCategories() {
  try {
    const categories = await api('admin/category-icons');
    if (workspace.hidden) return;
    if (categories.length || publishedIconCategories.length) {
      publishedIconCategories = categories;
      renderCategoryList();
    }
    notice('category-list-feedback');
  } catch (error) {
    notice('category-list-feedback', error.message, 'error');
  }
}

async function refreshCatalog() {
  try {
    catalog = await api('catalog');
    const activeIds = new Set(catalog.products.map(product => product.id));
    for (const id of selected) if (!activeIds.has(id)) selected.delete(id);
    setOptions(uploadCategory, catalog.categories);
    setOptions(inventoryCategory, catalog.categories, 'Todas las categorías');
    setOptions(element('size-category'), catalog.categories);
    showSizes();
    renderInventory();
    renderCategoryList();
    element('workspace-error').hidden = true;
    element('sections').hidden = false;
  } catch (error) {
    element('workspace-error-text').textContent = error.message;
    element('workspace-error').hidden = false;
    element('sections').hidden = true;
  }
}

element('reload-catalog').onclick = refreshCatalog;
uploadCategory.onchange = showSizes;

function syncQueue() {
  element('publish-photos').disabled = uploadBusy || !queue.length;
  element('photos').disabled = uploadBusy;
  element('logout').disabled = uploadBusy;
  const list = element('upload-queue');
  list.hidden = !queue.length;
  list.innerHTML = queue.map((item, index) => `<li><img src="${item.preview}" alt="" loading="lazy"><div><strong>${escapeHTML(item.title)}</strong><small>${escapeHTML(item.state || 'Lista para cargar')}</small></div>${uploadBusy ? '' : `<button class="button secondary" type="button" data-discard="${index}" aria-label="Quitar ${escapeHTML(item.title)} de la carga">Quitar</button>`}</li>`).join('');
}

element('photos').onchange = event => {
  let rejected = 0;
  for (const file of event.target.files) {
    if (queue.length >= 50 || !file.size || file.size > 10 * 1024 * 1024 || !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      rejected += 1;
      continue;
    }
    queue.push({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file),
      title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 100) || 'Diseño' });
  }
  event.target.value = '';
  notice('upload-feedback', rejected ? `${rejected} ${rejected === 1 ? 'foto no se agregó' : 'fotos no se agregaron'}. Verifica el formato, el tamaño y el límite de 50.` : '', 'error');
  syncQueue();
};

element('upload-queue').onclick = event => {
  const button = event.target.closest('[data-discard]');
  if (!button || uploadBusy) return;
  const [item] = queue.splice(Number(button.dataset.discard), 1);
  URL.revokeObjectURL(item.preview);
  syncQueue();
};

function readPrices(form) {
  const retail = Number(field(form, 'retail').value);
  const wholesale = Number(field(form, 'wholesale').value);
  if (!Number.isInteger(retail) || !Number.isInteger(wholesale) || wholesale < 1 || retail < wholesale) {
    throw new Error('Ingresa precios enteros. El precio al mayor no puede superar el precio al detal.');
  }
  return { retail, wholesale };
}

handleSubmit(uploadForm, async form => {
  if (!queue.length) return;
  let prices;
  try { prices = readPrices(form); } catch (error) { notice('upload-feedback', error.message, 'error'); return; }
  const sizeId = uploadSize.value;
  const pending = [...queue];
  const progress = element('upload-progress');
  let finished = 0;
  let saved = 0;
  uploadBusy = true;
  for (const control of [uploadCategory, uploadSize, field(form, 'retail'), field(form, 'wholesale')]) control.disabled = true;
  notice('upload-feedback', 'Guardando fotografías…');
  progress.hidden = false;
  progress.max = pending.length;
  progress.value = 0;
  syncQueue();

  async function worker() {
    while (pending.length) {
      const item = pending.shift();
      const body = new FormData();
      body.set('photo', item.file);
      for (const [key, value] of Object.entries({ sizeId, title: item.title, ...prices })) body.set(key, value);
      try {
        await api(`admin/products/${item.id}`, { method: 'PUT', body });
        saved += 1;
        queue = queue.filter(queued => queued !== item);
        URL.revokeObjectURL(item.preview);
      } catch (error) {
        item.state = error.message;
      }
      progress.value = ++finished;
      syncQueue();
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(3, pending.length) }, worker));
    if (saved > 0 && !workspace.hidden) await refreshCatalog();
    notice('upload-feedback', `${saved} de ${finished} fotos guardadas.${queue.length ? ' Revisa las fotos pendientes y vuelve a intentarlo.' : ''}`, queue.length ? 'error' : 'success');
  } finally {
    uploadBusy = false;
    for (const control of [uploadCategory, field(form, 'retail'), field(form, 'wholesale')]) control.disabled = false;
    showSizes();
    progress.hidden = true;
    syncQueue();
  }
});

function renderInventory() {
  const choices = inventoryCategory.value ? catalog.categories.filter(category => category.id === inventoryCategory.value) : catalog.categories;
  const sizeLabels = new Map(choices.flatMap(category => category.sizes.map(size => [size.id, `${category.name} · ${size.name}`])));
  const query = element('inventory-search').value.trim().toLocaleLowerCase('es');
  visible = catalog.products.filter(product => sizeLabels.has(product.sizeId) && product.title.toLocaleLowerCase('es').includes(query));
  inventoryList.innerHTML = visible.map(product => {
    const title = escapeHTML(product.title);
    return `<li><div class="item-main"><label class="check-target"><input type="checkbox" data-select="${product.id}" aria-label="Seleccionar ${title}" ${selected.has(product.id) ? 'checked' : ''}></label><img src="${escapeHTML(product.image)}" alt="" loading="lazy"><div class="item-info"><strong>${title}</strong><small>${escapeHTML(sizeLabels.get(product.sizeId))}</small><small>Mayor ${formatCOP(product.wholesale)} · Detal ${formatCOP(product.retail)}</small></div></div><div class="item-actions"><button type="button" class="button secondary" data-edit="${product.id}" aria-label="Editar precios de ${title}">Editar precios</button><button type="button" class="button remove" data-remove="${product.id}" aria-label="Retirar ${title}">Retirar</button></div></li>`;
  }).join('');
  syncSelection();
}

function syncSelection() {
  const count = visible.filter(product => selected.has(product.id)).length;
  selectAll.checked = Boolean(visible.length) && count === visible.length;
  selectAll.indeterminate = count > 0 && count < visible.length;
  selectAll.disabled = !visible.length;
  element('inventory-count').textContent = `${visible.length} ${visible.length === 1 ? 'referencia' : 'referencias'} · ${selected.size} en la selección`;
  element('bulk-prices').disabled = !selected.size;
  element('bulk-prices').textContent = selected.size ? `Editar precios (${selected.size})` : 'Editar precios';
}

for (const [id, event] of [['inventory-search', 'input'], ['inventory-category', 'change']]) {
  element(id).addEventListener(event, () => { selected.clear(); renderInventory(); });
}
inventoryList.onchange = event => {
  if (!event.target.dataset.select) return;
  if (event.target.checked) selected.add(event.target.dataset.select);
  else selected.delete(event.target.dataset.select);
  syncSelection();
};
selectAll.onchange = () => {
  for (const input of inventoryList.querySelectorAll('[data-select]')) {
    input.checked = selectAll.checked;
    if (input.checked) selected.add(input.dataset.select);
    else selected.delete(input.dataset.select);
  }
  syncSelection();
};

function showEdit(ids) {
  editing = ids;
  const product = ids.length === 1 && catalog.products.find(item => item.id === ids[0]);
  const form = element('edit-form');
  field(form, 'retail').value = product ? product.retail : '';
  field(form, 'wholesale').value = product ? product.wholesale : '';
  element('edit-context').textContent = product ? product.title : `Los nuevos precios se aplicarán a ${ids.length} referencias.`;
  notice('edit-feedback');
  editDialog.showModal();
}

element('bulk-prices').onclick = () => showEdit([...selected]);
inventoryList.onclick = event => {
  const button = event.target.closest('button');
  if (button?.dataset.edit) showEdit([button.dataset.edit]);
  if (button?.dataset.remove) {
    removing = catalog.products.find(item => item.id === button.dataset.remove);
    if (!removing) return;
    element('remove-context').textContent = `«${removing.title}» dejará de aparecer en el catálogo y en el inventario activo.`;
    notice('remove-feedback');
    removeDialog.showModal();
  }
};

for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close();

handleSubmit(element('edit-form'), async form => {
  try {
    const { updated } = await api('admin/prices', { method: 'PATCH', body: { ids: editing, ...readPrices(form) } });
    editDialog.close();
    selected.clear();
    await refreshCatalog();
    notice('inventory-feedback', `Precios guardados en ${updated} ${updated === 1 ? 'referencia' : 'referencias'}.`, 'success');
  } catch (error) { notice('edit-feedback', error.message, 'error'); }
});

handleSubmit(element('remove-form'), async () => {
  if (!removing) return;
  try {
    await api(`admin/products/${removing.id}`, { method: 'DELETE' });
    removeDialog.close();
    await refreshCatalog();
    notice('inventory-feedback', 'Referencia retirada del catálogo.', 'success');
  } catch (error) { notice('remove-feedback', error.message, 'error'); }
});

function setupIconPicker(form, getCategory) {
  const picker = form.querySelector('[data-icon-picker]');
  picker.append(element('category-icon-picker').content.cloneNode(true));
  const select = field(form, 'icon');
  const file = field(form, 'iconFile');
  const preview = picker.querySelector('[data-icon-preview]');
  const creating = form === categoryForm;
  select.append(new Option(creating ? 'Automático según el nombre' : 'Icono actual · elige uno nuevo', creating ? 'automatic' : ''),
    ...categoryIconOptions.map(([key, name]) => new Option(name, key)), new Option('Subir icono personalizado', 'custom'));
  let previewUrl;

  function render() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
    const custom = select.value === 'custom';
    file.closest('label').hidden = !custom;
    file.disabled = !custom;
    file.required = custom;
    const chosenFile = custom ? file.files[0] : null;
    const badFile = chosenFile && (!chosenFile.size || chosenFile.size > maxCategoryIconBytes || !/\.(jpe?g|png|webp)$/i.test(chosenFile.name));
    file.setCustomValidity(badFile ? 'Elige un icono JPG, PNG o WebP de hasta 2 MB.' : '');
    if (chosenFile && !badFile) {
      previewUrl = URL.createObjectURL(chosenFile);
      preview.innerHTML = `<img src="${previewUrl}" alt="">`;
    } else if (!select.value && getCategory()) {
      preview.innerHTML = categoryIconMarkup(getCategory());
      loadCategoryIcons(preview);
    } else {
      const preset = select.value === 'automatic' ? defaultCategoryIcon(getCategory()) : select.value;
      preview.innerHTML = categoryIconSvg(preset);
    }
  }

  select.onchange = render;
  file.onchange = () => { render(); file.reportValidity(); };
  if (creating) field(form, 'name').addEventListener('input', () => { if (select.value === 'automatic') render(); });
  render();
  return render;
}

const createIconPicker = setupIconPicker(categoryForm, () => ({ name: field(categoryForm, 'name').value }));
const editIconPicker = setupIconPicker(iconForm, () => editingCategory);
const saveIconButton = iconForm.querySelector('button:not([type="button"])');

categoryList.onclick = event => {
  const button = event.target.closest('[data-edit-icon]');
  if (!button) return;
  const id = button.dataset.editIcon;
  editingCategory = catalog.categories.find(category => category.id === id) || publishedIconCategories.find(category => category.id === id);
  if (!editingCategory) return;
  element('category-icon-context').textContent = editingCategory.name;
  iconForm.reset();
  notice('category-icon-feedback');
  editIconPicker();
  iconDialog.showModal();
};

cancelIcon.onclick = () => { if (!saveIconButton.disabled) iconDialog.close(); };
iconDialog.oncancel = event => { if (saveIconButton.disabled) event.preventDefault(); };
iconDialog.onclose = () => {
  editingCategory = undefined;
  iconForm.reset();
  editIconPicker();
};

handleSubmit(iconForm, async form => {
  const id = editingCategory.id;
  cancelIcon.disabled = true;
  notice('category-icon-feedback');
  try {
    await api(`admin/category-icons/${encodeURIComponent(id)}`, { method: 'PUT', body: new FormData(form) });
    iconDialog.close();
    renderCategoryList();
    categoryList.querySelector(`[data-edit-icon="${CSS.escape(id)}"]`)?.focus();
    notice('categories-feedback', 'Icono guardado.', 'success');
  } catch (error) { notice('category-icon-feedback', error.message, 'error'); }
  finally { cancelIcon.disabled = false; }
});

handleSubmit(categoryForm, async form => {
  const body = new FormData(form);
  body.delete('sizes');
  for (const size of field(form, 'sizes').value.split(/\r?\n/).map(value => value.trim()).filter(Boolean)) body.append('sizes', size);
  try {
    await api('admin/categories', { method: 'POST', body });
    form.reset();
    createIconPicker();
    await refreshCatalog();
    notice('categories-feedback', 'Categoría creada.', 'success');
  } catch (error) { notice('categories-feedback', error.message, 'error'); }
});

handleSubmit(element('size-form'), async form => {
  try {
    await api('admin/sizes', { method: 'POST', body: { categoryId: field(form, 'categoryId').value, name: field(form, 'name').value } });
    field(form, 'name').value = '';
    await refreshCatalog();
    notice('categories-feedback', 'Medida o tipo agregado.', 'success');
  } catch (error) { notice('categories-feedback', error.message, 'error'); }
});

async function start() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const type = hash.has('invite_token') ? 'invite' : 'recovery';
  const token = hash.get(`${type}_token`);
  if (token) {
    history.replaceState(null, '', location.pathname);
    identityAction = { type, token };
    showAccess('password');
    return;
  }
  try {
    await getUser();
    await openWorkspace();
  } catch (error) {
    showAccess('login', error.status === 401 ? '' : signInError(error), 'error');
  }
}

start();
