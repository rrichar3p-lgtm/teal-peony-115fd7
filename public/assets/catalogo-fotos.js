export const photoSelectionControls = `<div class="photo-selection">
  <label class="photo-select-all"><input class="photo-check" type="checkbox"><span class="photo-check-mark" aria-hidden="true"></span>Seleccionar todas</label>
  <button class="photo-deselect" type="button" disabled>Deseleccionar</button>
  <output class="photo-selection-count" aria-live="polite">0 seleccionadas</output>
</div>`;

const maxBatchFiles = 10;
const maxBatchBytes = 20 * 1024 * 1024;
const extensions = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/avif': 'avif' };

async function readPhoto(product, signal) {
  const response = await fetch(product.originalImage ?? product.image, { signal });
  if (!response.ok) throw new Error('Image unavailable');
  const blob = await response.blob();
  const extension = extensions[blob.type];
  if (!blob.size || !extension) throw new Error('Invalid image');
  const name = new URL(product.image, location.href).pathname.split('/').at(-1);
  const filename = /^[\w-]+\.(?:webp|jpe?g|png|gif|avif)$/i.test(name) ? name : `foto-${product.id}.${extension}`;
  return new File([blob], filename, { type: blob.type });
}

async function* readPhotos(photos, signal) {
  for (let index = 0; index < photos.length; index += 3) {
    signal.throwIfAborted();
    const files = await Promise.all(photos.slice(index, index + 3).map(photo => readPhoto(photo, signal)));
    signal.throwIfAborted();
    yield* files;
  }
}

export function startPhotoSelection() {
  const root = document.documentElement;
  const bar = document.querySelector('#photo-actions');
  const status = bar.querySelector('.photo-actions-status');
  const share = bar.querySelector('.photo-share');
  const download = bar.querySelector('.photo-download');
  const shareLabel = share.querySelector('span');
  const downloadLabel = download.querySelector('span');
  const unavailable = 'Este navegador no puede compartir estas fotos como archivos. Descárgalas, extrae el ZIP si aparece y adjúntalas en WhatsApp.';
  let selected = [];
  let operation;
  let savedDownload;
  let shareOffset = 0;
  let shareFiles = [];
  let shareCount = 0;

  function measureBar() {
    if (!bar.hidden) root.style.setProperty('--photo-bar-height', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
  }

  new ResizeObserver(measureBar).observe(bar);

  function render() {
    const count = selected.length;
    bar.hidden = count === 0;
    root.classList.toggle('has-photo-selection', count > 0);
    const downloadText = savedDownload ? savedDownload.name.endsWith('.zip') ? 'Guardar ZIP' : 'Guardar fotografía' : 'Descargar seleccionadas';
    downloadLabel.textContent = `${downloadText} (${count})`;
    shareLabel.textContent = `Compartir imágenes por WhatsApp (${count})`;
    for (const button of [share, download]) button.setAttribute('aria-disabled', String(Boolean(operation)));
    measureBar();
  }

  function setSelection(photos) {
    operation?.abort();
    operation = undefined;
    if (savedDownload) URL.revokeObjectURL(savedDownload.url);
    savedDownload = undefined;
    shareOffset = shareCount = 0;
    shareFiles = [];
    selected = photos;
    status.textContent = '';
    render();
  }

  async function run(action, failure) {
    if (operation || !selected.length) return;
    const controller = new AbortController();
    operation = controller;
    render();
    try {
      await action(controller.signal);
    } catch {
      if (!controller.signal.aborted) status.textContent = failure;
    } finally {
      if (operation === controller) {
        controller.abort();
        operation = undefined;
        render();
      }
    }
  }

  function readyToShare(limit = shareFiles.length) {
    let bytes = 0;
    const oversized = shareFiles.findIndex(file => (bytes += file.size) > maxBatchBytes);
    shareCount = oversized < 0 ? limit : Math.min(limit, Math.max(1, oversized));
    while (shareCount && !navigator.canShare({ files: shareFiles.slice(0, shareCount) })) {
      shareCount = Math.floor(shareCount / 2);
    }
    if (!shareCount) {
      status.textContent = unavailable;
      return;
    }
    const remaining = selected.length - shareOffset;
    status.textContent = shareCount === remaining
      ? 'Fotos listas. Vuelve a tocar el botón y elige WhatsApp.'
      : `Lote listo: ${shareCount} de ${remaining} fotos pendientes. Vuelve a tocar el botón y elige WhatsApp.`;
  }

  async function prepareShare(signal) {
    status.textContent = 'Preparando las fotografías para compartir…';
    const files = [];
    for await (const file of readPhotos(selected.slice(shareOffset, shareOffset + maxBatchFiles), signal)) files.push(file);
    signal.throwIfAborted();
    shareFiles = files;
    readyToShare();
  }

  share.onclick = () => run(async signal => {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      status.textContent = unavailable;
      return;
    }
    if (!shareCount) {
      if (shareFiles.length) readyToShare();
      else await prepareShare(signal);
      return;
    }
    status.textContent = 'Elige WhatsApp y confirma el envío en la aplicación.';
    try {
      await navigator.share({ files: shareFiles.slice(0, shareCount) });
    } catch (error) {
      if (signal.aborted) return;
      if (error.name === 'AbortError') status.textContent = 'No se completó el uso compartido. Puedes volver a intentarlo.';
      else if (shareCount > 1 && (error.name === 'TypeError' || error.name === 'DataError')) readyToShare(Math.floor(shareCount / 2));
      else status.textContent = unavailable;
      return;
    }
    signal.throwIfAborted();
    shareOffset += shareCount;
    shareFiles = shareFiles.slice(shareCount);
    shareCount = 0;
    if (shareOffset === selected.length) {
      shareOffset = 0;
      status.textContent = 'No quedan lotes pendientes. Comprueba el envío en WhatsApp.';
    } else if (shareFiles.length) {
      readyToShare();
    } else {
      await prepareShare(signal);
    }
  }, 'No pudimos preparar este lote. Revisa tu conexión y vuelve a intentarlo.');

  download.onclick = () => run(async signal => {
    if (savedDownload) {
      const link = document.createElement('a');
      link.href = savedDownload.url;
      link.download = savedDownload.name;
      document.body.append(link);
      link.click();
      link.remove();
      return;
    }
    status.textContent = 'Preparando la descarga de las fotografías…';
    const files = readPhotos(selected, signal);
    let blob;
    let name;
    if (selected.length === 1) {
      ({ value: blob } = await files.next());
      name = blob.name;
    } else {
      const { zipPhotos } = await import('./catalogo-fotos-zip.js');
      blob = await zipPhotos(files, signal);
      name = 'fotos-distribuidora-duque.zip';
    }
    signal.throwIfAborted();
    savedDownload = { url: URL.createObjectURL(blob), name };
    status.textContent = 'Descarga lista. Toca el botón de guardar.';
  }, 'No pudimos preparar la descarga. Revisa tu conexión y vuelve a intentarlo.');

  return {
    reset: () => setSelection([]),
    connect(container, photos) {
      const boxes = [...container.querySelectorAll('.photo-select input')];
      const selectAll = container.querySelector('.photo-select-all input');
      const deselect = container.querySelector('.photo-deselect');
      const count = container.querySelector('.photo-selection-count');

      function sync() {
        const marked = photos.filter((photo, index) => boxes[index].checked);
        const quantity = marked.length;
        selectAll.checked = quantity === photos.length;
        selectAll.indeterminate = quantity > 0 && quantity < photos.length;
        deselect.disabled = quantity === 0;
        count.value = `${quantity} ${quantity === 1 ? 'seleccionada' : 'seleccionadas'}`;
        setSelection(marked);
      }

      function markAll(checked) {
        for (const box of boxes) box.checked = checked;
        sync();
      }

      selectAll.onchange = () => markAll(selectAll.checked);
      deselect.onclick = () => markAll(false);
      for (const box of boxes) box.onchange = sync;
    },
  };
}
