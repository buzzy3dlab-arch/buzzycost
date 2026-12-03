export const PHOTO_MAX_BYTES = 200_000;

export type Photos = {
  read: (productId: string) => Promise<string | null>;
  write: (productId: string, image: string | null) => Promise<void>;
};

export type ReadCatalogPhotos = (productIds: string[], signal: AbortSignal) => Promise<Map<string, string>>;

export function isProductPhoto(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 28 && value.length <= PHOTO_MAX_BYTES &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export async function prepareProductPhoto(file: File) {
  if (file.size === 0 || file.size > 20_000_000) throw new Error('Escolha uma imagem de até 20 MB.');
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) throw new Error('Escolha uma foto em JPEG, PNG ou WebP.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error('Não foi possível abrir a imagem. Escolha uma foto em JPEG, PNG ou WebP.');
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context || !image.naturalWidth || !image.naturalHeight) throw new Error('Não foi possível preparar a imagem.');
    for (const size of [800, 600, 400]) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.64, 0.48]) {
        const photo = canvas.toDataURL('image/jpeg', quality);
        if (isProductPhoto(photo)) return photo;
      }
    }
    throw new Error('Não foi possível compactar essa foto. Tente uma imagem menor.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
