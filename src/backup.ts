import { parseData, type Data } from './data';
import { isProductPhoto, type ReadCatalogPhotos } from './photos';

const format = 'buzzy-cost-backup';
const photoBatchSize = 12;

export type BackupPhotos = Record<string, string>;

export async function createBackup(data: Data, readPhotos: ReadCatalogPhotos, signal: AbortSignal) {
  const ids = data.products.map(product => product.id);
  const photos = new Map<string, string>();
  for (let start = 0; start < ids.length; start += photoBatchSize) {
    signal.throwIfAborted();
    const images = await readPhotos(ids.slice(start, start + photoBatchSize), signal);
    for (const [id, image] of images) photos.set(id, image);
  }
  signal.throwIfAborted();
  return { format, version: 1, data, photos: Object.fromEntries(photos) };
}

export function parseBackup(value: unknown): { data: Data; photos?: BackupPhotos } {
  if (typeof value !== 'object' || value === null || !('format' in value)) return { data: parseData(value) };
  if (value.format !== format || !('version' in value) || value.version !== 1 ||
      !('data' in value) || !('photos' in value) || !value.photos ||
      typeof value.photos !== 'object' || Array.isArray(value.photos)) {
    throw new Error('Formato de backup inválido.');
  }

  const data = parseData(value.data);
  const ids = new Set(data.products.map(product => product.id));
  const entries: [string, string][] = [];
  for (const [id, image] of Object.entries(value.photos)) {
    if (!ids.has(id) || !isProductPhoto(image)) throw new Error('O backup contém uma foto inválida.');
    entries.push([id, image]);
  }
  return { data, photos: Object.fromEntries(entries) };
}
