import { getDeployStore, getStore } from '@netlify/blobs';
import { getDatabase } from '@netlify/database';
import { verifyRequestOrigin } from '@netlify/identity';
import type { Context } from '@netlify/server';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/netlify-db';
import sharp from 'sharp';
import { categories, products, sizes } from '../../db/schema.ts';
import { categoryIconSvg, hasCategoryIcon, maxCategoryIconBytes } from '../../public/assets/catalogo-iconos.js';
import { whatsappInvitation } from '../../public/assets/whatsapp-invitation.js';

const connect = () => drizzle({ client: getDatabase() });
let databaseClient: ReturnType<typeof connect> | undefined;
const db = () => databaseClient ??= connect();
const maxImageBytes = 10 * 1024 * 1024;
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const productId = /^(?:sabana-\d{2}|[\da-f-]{36})$/;
const publicCatalogUrl = 'https://duquehogardistribuidora.netlify.app/api/catalog';
const active = isNull(products.deletedAt);
const imageStore = (name: string) => getStore({ name, consistency: 'strong' });
const categoryIconStoreName = 'catalog-category-icons';
const isLive = (context: Context) => context.deploy.context === 'production' && context.deploy.published;
const categoryIconStore = (context: Context) => isLive(context) ? imageStore(categoryIconStoreName) :
  getDeployStore({ name: categoryIconStoreName, deployID: context.deploy.id, consistency: 'strong' });
const whatsappGroupStoreName = 'catalog-whatsapp-group';
const whatsappGroupStore = (context: Context) => isLive(context) ? imageStore(whatsappGroupStoreName) :
  getDeployStore({ name: whatsappGroupStoreName, deployID: context.deploy.id, consistency: 'strong' });
const defaultWhatsAppGroup = { invite: 'https://chat.whatsapp.com/LF0RVDoeBpTF0dOMkGaLYs', enabled: true };
const isCategoryId = (id: string) => /^[0-7]$/.test(id) || uuid.test(id);

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

async function requireAdmin(request: Request, context: Context) {
  if (request.method !== 'GET') {
    try {
      verifyRequestOrigin(request);
    } catch {
      throw new HttpError(403, 'La solicitud no proviene del panel.');
    }
  }
  const token = context.cookies.get('nf_jwt');
  if (!token || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    throw new HttpError(401, 'Inicia sesión para administrar el catálogo.');
  }
  const siteUrl = context.site.url || process.env.URL;
  if (!siteUrl) throw new HttpError(503, 'No pudimos verificar tu sesión.');
  const canonical = new URL(siteUrl);
  canonical.protocol = 'https:';
  const incoming = new URL(request.url);
  const deploySuffix = context.site.name ? `--${context.site.name}.netlify.app` : '';
  const knownOrigin = incoming.protocol === 'https:' && !incoming.port &&
    (incoming.origin === canonical.origin || (deploySuffix && incoming.hostname.endsWith(deploySuffix)));
  const endpoint = new URL('/.netlify/identity/user', knownOrigin ? incoming : canonical);
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  const browserCookies = knownOrigin ? request.headers.get('cookie') : null;
  if (browserCookies) headers.set('Cookie', browserCookies);
  const result = await fetch(endpoint, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const identityResponse = result?.headers.get('content-type')?.includes('application/json');
  if (identityResponse && (result?.status === 401 || result?.status === 403)) {
    throw new HttpError(401, 'Tu sesión ya no es válida. Inicia sesión nuevamente.');
  }
  if (!result?.ok || !identityResponse) throw new HttpError(503, 'No pudimos verificar tu sesión.');
  const user = await result.json();
  if (!user.id || !Array.isArray(user.app_metadata?.roles) || !user.app_metadata.roles.includes('admin')) {
    throw new HttpError(403, 'Tu cuenta no tiene permisos para administrar el catálogo.');
  }
  return { email: user.email };
}

async function boundedBody(request: Request, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) {
    throw new HttpError(413, 'El archivo o la solicitud supera el tamaño permitido.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'La solicitud está vacía.');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new HttpError(413, 'El archivo o la solicitud supera el tamaño permitido.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}

async function readJson(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    throw new HttpError(415, 'El formato de la solicitud no es válido.');
  }
  const body = await boundedBody(request, 128 * 1024);
  try {
    const data = JSON.parse(body.toString());
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError();
    return data as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'La solicitud no es válida.');
  }
}

async function readWhatsAppGroup(context: Context) {
  const settings = await whatsappGroupStore(context).get('settings', { type: 'json' });
  if (settings === null) return defaultWhatsAppGroup;
  const invite = whatsappInvitation(settings?.invite);
  if (!invite || typeof settings?.enabled !== 'boolean') throw new HttpError(503, 'No pudimos cargar la configuración del grupo.');
  return { invite, enabled: settings.enabled };
}

async function saveWhatsAppGroup(request: Request, context: Context) {
  const data = await readJson(request);
  const invite = whatsappInvitation(data.invite);
  if (!invite) throw new HttpError(400, 'Ingresa un enlace de invitación válido de chat.whatsapp.com.');
  if (typeof data.enabled !== 'boolean') throw new HttpError(400, 'Indica si los botones deben mostrarse.');
  const settings = { invite, enabled: data.enabled };
  await whatsappGroupStore(context).setJSON('settings', settings);
  return json(settings);
}

function label(value: unknown, field: string, max: number, optional = false) {
  if (typeof value !== 'string') throw new HttpError(400, `Verifica el campo «${field}».`);
  const text = value.trim();
  if ((!text && !optional) || text.length > max) throw new HttpError(400, `Verifica el campo «${field}».`);
  return text;
}

function prices(retailValue: unknown, wholesaleValue: unknown) {
  const isPrice = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 999_999_999;
  if (!isPrice(retailValue) || !isPrice(wholesaleValue) || wholesaleValue > retailValue) {
    throw new HttpError(400, 'Ingresa precios enteros en COP. El precio al mayor no puede superar el precio al detal.');
  }
  return { retail: retailValue, wholesale: wholesaleValue };
}

async function catalog() {
  const database = db();
  const [categoryRows, sizeRows, productRows] = await Promise.all([
    database.select().from(categories).orderBy(asc(categories.position), asc(categories.name)),
    database.select().from(sizes).orderBy(asc(sizes.position), asc(sizes.name)),
    database.select().from(products).where(active).orderBy(desc(products.createdAt), asc(products.id)),
  ]);
  const categoriesById = new Map(categoryRows.map(({ id, name, description }) => [id, { id, name, description, sizes: [] as typeof sizeRows }]));
  for (const size of sizeRows) categoriesById.get(size.categoryId)?.sizes.push(size);
  return {
    categories: [...categoriesById.values()],
    products: productRows.map(({ id, sizeId, title, retail, wholesale, imageKey, imageStore }) => ({
      id, sizeId, title, retail, wholesale, image: imageStore ? `/api/catalog/photos/${id}` : imageKey,
    })),
  };
}

async function readPublishedCatalog(): Promise<Awaited<ReturnType<typeof catalog>>> {
  const response = await fetch(publicCatalogUrl, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new HttpError(503, 'No pudimos cargar el catálogo público en la vista previa.');
  return response.json();
}

async function previewCatalog() {
  const productCatalog = await readPublishedCatalog();
  return {
    ...productCatalog,
    products: productCatalog.products.map(product => ({
      ...product,
      image: new URL(product.image, publicCatalogUrl).href,
      originalImage: product.image.startsWith('/api/catalog/photos/')
        ? `/api/catalog/preview-photos/${product.id}`
        : product.image,
    })),
  };
}

async function previewPhoto(id: string) {
  const response = await fetch(new URL(`/api/catalog/photos/${id}`, publicCatalogUrl), {
    redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  const type = response.headers.get('Content-Type');
  if (!response.ok || !type?.startsWith('image/')) {
    await response.body?.cancel();
    throw new HttpError(response.status === 404 ? 404 : 503, 'La fotografía no está disponible.');
  }
  return new Response(response.body, { headers: {
    'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300',
  } });
}

async function photo(id: string) {
  const [product] = await db().select({ key: products.imageKey, store: products.imageStore })
    .from(products).where(and(eq(products.id, id), active));
  if (!product?.store) throw new HttpError(404, 'La fotografía no está disponible.');
  const stream = await imageStore(product.store).get(product.key, { type: 'stream' });
  if (!stream) throw new HttpError(404, 'La fotografía no está disponible.');
  return new Response(stream, { headers: {
    'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300',
  } });
}

async function categoryIconInput(request: Request) {
  const contentType = request.headers.get('content-type');
  if (!contentType?.startsWith('multipart/form-data;')) return readJson(request);
  const body = await boundedBody(request, maxCategoryIconBytes + 32 * 1024);
  const form = await new Response(new Uint8Array(body), { headers: { 'Content-Type': contentType } }).formData().catch(() => null);
  if (!form) throw new HttpError(400, 'La carga del icono no tiene un formato válido.');
  return { name: form.get('name'), description: form.get('description'), sizes: form.getAll('sizes'),
    icon: form.get('icon'), iconFile: form.get('iconFile') };
}

async function renderCategoryIcon(selection: unknown, file: unknown, allowAutomatic = false) {
  if (allowAutomatic && (selection == null || selection === 'automatic')) return null;
  if (selection !== 'custom') {
    if (typeof selection !== 'string' || !hasCategoryIcon(selection)) {
      throw new HttpError(400, 'Selecciona un icono de la lista.');
    }
    return sharp(Buffer.from(categoryIconSvg(selection, { color: '#78b7ff', size: 192 }))).webp({ lossless: true }).toBuffer();
  }
  if (!(file instanceof File) || !file.size || file.size > maxCategoryIconBytes) {
    throw new HttpError(400, 'Selecciona un icono JPG, PNG o WebP de hasta 2 MB.');
  }
  try {
    const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16_000_000 });
    const { format } = await source.metadata();
    if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw new TypeError();
    return await source.rotate().resize(192, 192, { fit: 'contain', background: '#00000000' }).webp({ quality: 86 }).toBuffer();
  } catch {
    throw new HttpError(415, 'No pudimos abrir el icono. Usa JPG, PNG o WebP de hasta 16 megapíxeles.');
  }
}

function saveCategoryIcon(context: Context, id: string, image: Buffer) {
  return categoryIconStore(context).set(id, new Blob([new Uint8Array(image)], { type: 'image/webp' }));
}

async function categoryIcon(context: Context, id: string) {
  const stream = await categoryIconStore(context).get(id, { type: 'stream' }) ??
    (isLive(context) ? null : await imageStore(categoryIconStoreName).get(id, { type: 'stream' }));
  return new Response(stream, { status: stream ? 200 : 204, headers: {
    ...(stream ? { 'Content-Type': 'image/webp' } : {}), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  } });
}

async function updateCategoryIcon(request: Request, context: Context, id: string) {
  const [localCategory] = await db().select({ id: categories.id }).from(categories).where(eq(categories.id, id));
  if (!localCategory && (context.deploy.context !== 'deploy-preview' ||
    !(await readPublishedCatalog()).categories.some(category => category.id === id))) {
    throw new HttpError(404, 'La categoría seleccionada no existe.');
  }
  const data = await categoryIconInput(request);
  const image = await renderCategoryIcon(data.icon, data.iconFile);
  if (image) await saveCategoryIcon(context, id, image);
  return json({ id });
}

async function addCategory(request: Request, context: Context) {
  const data = await categoryIconInput(request);
  const name = label(data.name, 'categoría', 80);
  const description = label(data.description ?? '', 'descripción', 160, true);
  if (!Array.isArray(data.sizes) || !data.sizes.length || data.sizes.length > 20) {
    throw new HttpError(400, 'Ingresa entre una y veinte medidas o tipos.');
  }
  const names = data.sizes.map(value => label(value, 'medida o tipo', 70));
  const categoryId = crypto.randomUUID();
  const newSizes = names.map((name, position) => {
    const id = crypto.randomUUID();
    return { id, route: id, categoryId, name, position };
  });
  const image = await renderCategoryIcon(data.icon, data.iconFile, true);
  if (image) await saveCategoryIcon(context, categoryId, image);
  try {
    await db().transaction(async transaction => {
      await transaction.insert(categories).values({ id: categoryId, name, description });
      await transaction.insert(sizes).values(newSizes);
    });
  } catch (error) {
    if (image) {
      const saved = await db().select({ id: categories.id }).from(categories).where(eq(categories.id, categoryId)).catch(() => null);
      if (saved && !saved.length) await categoryIconStore(context).delete(categoryId).catch(() => {});
    }
    throw error;
  }
  return json({ id: categoryId }, 201);
}

async function addSize(request: Request) {
  const data = await readJson(request);
  const categoryId = label(data.categoryId, 'categoría', 36);
  const name = label(data.name, 'medida o tipo', 70);
  const id = crypto.randomUUID();
  await db().insert(sizes).values({ id, route: id, name, categoryId });
  return json({ id }, 201);
}

async function upload(request: Request, context: Context, id: string) {
  const contentType = request.headers.get('content-type');
  if (!contentType?.startsWith('multipart/form-data;')) throw new HttpError(415, 'Selecciona una fotografía.');
  const body = await boundedBody(request, maxImageBytes + 64 * 1024);
  const form = await new Response(new Uint8Array(body), { headers: { 'Content-Type': contentType } }).formData().catch(() => null);
  if (!form) throw new HttpError(400, 'La carga no tiene un formato válido.');
  const sizeId = label(form.get('sizeId'), 'medida o tipo', 36);
  const title = label(form.get('title'), 'nombre de la referencia', 100);
  const price = prices(Number(form.get('retail')), Number(form.get('wholesale')));
  const file = form.get('photo');
  if (!(file instanceof File) || !file.size || file.size > maxImageBytes) {
    throw new HttpError(400, 'Selecciona una fotografía de hasta 10 MB.');
  }
  const database = db();
  const [existing] = await database.select({ id: products.id, deletedAt: products.deletedAt }).from(products).where(eq(products.id, id));
  if (existing) {
    if (existing.deletedAt) throw new HttpError(409, 'Esta referencia ya fue retirada; elige la fotografía de nuevo.');
    return json({ id });
  }
  const [size] = await database.select({ id: sizes.id }).from(sizes).where(eq(sizes.id, sizeId));
  if (!size) throw new HttpError(400, 'La medida seleccionada no existe.');

  let image: Buffer;
  try {
    const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 50_000_000 });
    const { format } = await source.metadata();
    if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw new TypeError();
    image = await source.rotate().resize(1400, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
  } catch {
    throw new HttpError(415, 'No pudimos abrir la foto. Usa JPG, PNG o WebP de hasta 50 megapíxeles.');
  }

  const store = context.deploy.context === 'production' && context.deploy.published ? 'catalog-photos' : 'catalog-preview-photos';
  const key = crypto.randomUUID();
  const blobs = imageStore(store);
  await blobs.set(key, new Blob([new Uint8Array(image)], { type: 'image/webp' }));
  try {
    const inserted = await database.insert(products).values({ id, sizeId, title, ...price, imageKey: key, imageStore: store })
      .onConflictDoNothing({ target: products.id }).returning({ id: products.id });
    if (!inserted.length) await blobs.delete(key).catch(() => {});
    return json({ id }, inserted.length ? 201 : 200);
  } catch (error) {
    const resolved = await database.select({ key: products.imageKey }).from(products).where(eq(products.id, id)).catch(() => null);
    if (resolved?.[0]?.key === key) return json({ id });
    if (resolved) await blobs.delete(key).catch(() => {});
    throw error;
  }
}

async function updatePrices(request: Request) {
  const data = await readJson(request);
  if (!Array.isArray(data.ids) || !data.ids.length || data.ids.length > 1000 ||
    data.ids.some(value => typeof value !== 'string' || !productId.test(value))) {
    throw new HttpError(400, 'Selecciona entre 1 y 1000 referencias.');
  }
  const updated = await db().update(products).set(prices(data.retail, data.wholesale))
    .where(and(active, inArray(products.id, [...new Set<string>(data.ids)]))).returning({ id: products.id });
  if (!updated.length) throw new HttpError(404, 'No hay referencias activas en la selección.');
  return json({ updated: updated.length });
}

async function remove(id: string) {
  const removed = await db().update(products).set({ deletedAt: new Date() })
    .where(and(eq(products.id, id), active)).returning({ id: products.id });
  if (!removed.length) throw new HttpError(404, 'La referencia ya no está disponible.');
  return json({ id });
}

function databaseCode(error: unknown) {
  for (const candidate of [error instanceof Error ? error.cause : undefined, error]) {
    if (candidate && typeof candidate === 'object' && 'code' in candidate && typeof candidate.code === 'string') {
      return candidate.code;
    }
  }
}

export default async function handler(request: Request, context: Context) {
  const { pathname } = new URL(request.url);
  const { method } = request;
  try {
    if (pathname === '/api/catalog' && method === 'GET') {
      if (request.headers.get('X-Catalog-View') === 'public' && context.deploy.context === 'deploy-preview') {
        return json(await previewCatalog());
      }
      return json(await catalog());
    }
    if (pathname === '/api/catalog/whatsapp-group' && method === 'GET') {
      const settings = await readWhatsAppGroup(context);
      return json(settings.enabled ? settings : { enabled: false });
    }
    const previewPhotoId = pathname.match(/^\/api\/catalog\/preview-photos\/([^/]+)$/)?.[1];
    if (method === 'GET' && context.deploy.context === 'deploy-preview' && previewPhotoId && uuid.test(previewPhotoId)) {
      return await previewPhoto(previewPhotoId);
    }
    const photoId = pathname.match(/^\/api\/catalog\/photos\/([^/]+)$/)?.[1];
    if (method === 'GET' && photoId && uuid.test(photoId)) {
      return await photo(photoId);
    }
    const iconId = pathname.match(/^\/api\/catalog\/category-icons\/([^/]+)$/)?.[1];
    if (method === 'GET' && iconId && isCategoryId(iconId)) return await categoryIcon(context, iconId);
    if (pathname.startsWith('/api/admin/')) {
      const user = await requireAdmin(request, context);
      if (method === 'GET' && pathname === '/api/admin/session') return json(user);
      if (pathname === '/api/admin/whatsapp-group') {
        if (method === 'GET') return json(await readWhatsAppGroup(context));
        if (method === 'PUT') return await saveWhatsAppGroup(request, context);
      }
      if (method === 'POST' && pathname === '/api/admin/categories') return await addCategory(request, context);
      if (method === 'GET' && pathname === '/api/admin/category-icons') {
        return json(context.deploy.context === 'deploy-preview' ? (await readPublishedCatalog()).categories : []);
      }
      const categoryId = pathname.match(/^\/api\/admin\/category-icons\/([^/]+)$/)?.[1];
      if (method === 'PUT' && categoryId && isCategoryId(categoryId)) return await updateCategoryIcon(request, context, categoryId);
      if (method === 'POST' && pathname === '/api/admin/sizes') return await addSize(request);
      if (method === 'PATCH' && pathname === '/api/admin/prices') return await updatePrices(request);
      const match = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
      const id = match?.[1];
      if (method === 'PUT' && id && uuid.test(id)) return await upload(request, context, id);
      if (method === 'DELETE' && id && productId.test(id)) return await remove(id);
    }
    return json({ error: 'No encontramos esta página.' }, 404);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    const code = databaseCode(error);
    if (code === '23505') return json({ error: 'Ya existe una categoría o medida con ese nombre.' }, 409);
    if (code === '23503') return json({ error: 'La categoría o medida seleccionada ya no existe.' }, 409);
    console.error('Catalog request failed', { requestId: context.requestId, code });
    return json({ error: 'No pudimos completar la solicitud. Intenta de nuevo.' }, 503);
  }
}
