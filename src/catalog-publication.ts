import { filamentNames } from './catalog';
import type { Product } from './data';
import { money, searchKey } from './format';
import type { ReadCatalogPhotos } from './photos';

const brandLogo = '/brand/buzzy-3d-lab-branco.png';
const accent = '#ff7b21';
const ink = '#151515';

function productName(product: Product) {
  return product.name.trim().replace(/\s+/g, ' ');
}

function materialName(product: Product) {
  const type = product.inputs?.filament?.type;
  return type === 'pla' || type === 'petg' ? filamentNames[type] : '';
}

export function publicationPrice(product: Product) {
  return `${money(product.price)} por peça`;
}

export function socialCaption(product: Product, includePrice: boolean) {
  const material = materialName(product);
  return [
    productName(product),
    material ? `Peça impressa em 3D em ${material} pela Buzzy 3D Lab.` : 'Peça impressa em 3D pela Buzzy 3D Lab.',
    ...(product.description?.trim() ? [product.description.trim()] : []),
    ...(includePrice ? [publicationPrice(product)] : []),
    'Para saber mais ou encomendar, envie uma mensagem.',
    '#Buzzy3DLab #Impressao3D'
  ].join('\n\n');
}

export function socialFilename(product: Product) {
  const slug = searchKey(productName(product)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
  return `buzzy-${slug || 'peca'}.png`;
}

export function fitImage(width: number, height: number, x: number, y: number, boxWidth: number, boxHeight: number) {
  const scale = Math.min(boxWidth / width, boxHeight / height);
  const w = width * scale;
  const h = height * scale;
  return [x + (boxWidth - w) / 2, y + (boxHeight - h) / 2, w, h] as const;
}

async function loadImage(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function wrapName(ctx: CanvasRenderingContext2D, name: string, width: number) {
  const lines = [''];
  for (const word of name.split(' ')) {
    const current = lines.at(-1)!;
    const combined = current ? `${current} ${word}` : word;
    if (ctx.measureText(combined).width <= width) {
      lines[lines.length - 1] = combined;
      continue;
    }
    if (current) lines.push('');
    for (const char of word) {
      const part = lines.at(-1)!;
      if (part && ctx.measureText(part + char).width > width) lines.push(char);
      else lines[lines.length - 1] = part + char;
    }
  }
  return lines;
}

export async function createSocialImage(product: Product, photo: string | null, includePrice: boolean) {
  const [logo, image] = await Promise.all([loadImage(brandLogo), photo ? loadImage(photo) : null]);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('O navegador não conseguiu preparar a arte.');

  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 12);
  ctx.drawImage(logo, ...fitImage(logo.naturalWidth, logo.naturalHeight, 64, 46, 298, 120));
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f7ad79';
  ctx.font = '700 25px Arial, sans-serif';
  ctx.fillText('IMPRESSÃO 3D', 1016, 128);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#262322';
  ctx.fillRect(64, 194, 952, 660);
  if (image) ctx.drawImage(image, ...fitImage(image.naturalWidth, image.naturalHeight, 64, 194, 952, 660));
  else {
    ctx.fillStyle = '#ded3ca';
    ctx.textAlign = 'center';
    ctx.font = '500 33px Arial, sans-serif';
    ctx.fillText('Foto sob consulta', 540, 535);
    ctx.textAlign = 'left';
  }

  const name = productName(product);
  let titleSize = 62;
  ctx.font = `700 ${titleSize}px Arial, sans-serif`;
  let title = wrapName(ctx, name, 952);
  while (title.length > 3 && titleSize > 31) {
    titleSize -= 3;
    ctx.font = `700 ${titleSize}px Arial, sans-serif`;
    title = wrapName(ctx, name, 952);
  }
  ctx.fillStyle = '#fff';
  title.forEach((line, index) => ctx.fillText(line, 64, 929 + index * (titleSize + 8), 952));
  const material = materialName(product);
  const info = [material && `Material ${material}`, includePrice && publicationPrice(product)].filter(Boolean).join('  ·  ');
  if (info) {
    ctx.fillStyle = '#ffad76';
    ctx.font = '700 33px Arial, sans-serif';
    ctx.fillText(info, 64, Math.min(1180, Math.max(1120, 989 + (title.length - 1) * (titleSize + 8))), 952);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(64, 1214, 952, 3);
  ctx.fillStyle = '#fff';
  ctx.font = '600 31px Arial, sans-serif';
  ctx.fillText('Encomendas por mensagem', 64, 1272);

  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('Não foi possível gerar a imagem.'));
  }, 'image/png'));
}

export function pdfText(text: string) {
  return text.replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/\s/g, ' ').replace(/[^\x20-\xFF]/g, '');
}

export async function loadPdfBrand() {
  const logo = await loadImage(brandLogo);
  const logoCanvas = document.createElement('canvas');
  logoCanvas.width = 480;
  logoCanvas.height = Math.round(480 * logo.naturalHeight / logo.naturalWidth);
  const logoContext = logoCanvas.getContext('2d');
  if (!logoContext) throw new Error('O navegador não conseguiu preparar o PDF.');
  logoContext.drawImage(logo, 0, 0, logoCanvas.width, logoCanvas.height);
  return { data: logoCanvas.toDataURL('image/png'), width: logoCanvas.width, height: logoCanvas.height };
}

export async function createCatalogPdf(products: Product[], includePrices: boolean, readPhotos: ReadCatalogPhotos, signal: AbortSignal) {
  const [{ jsPDF }, logo] = await Promise.all([import('jspdf'), loadPdfBrand()]);
  const doc = new jsPDF({ format: 'a4', unit: 'mm', compress: true });
  doc.setProperties({ title: 'Catálogo Buzzy 3D Lab', author: 'Buzzy 3D Lab' });
  const hasDescriptions = products.some(product => product.description?.trim());
  const perPage = hasDescriptions ? 4 : 6;
  const cardHeight = hasDescriptions ? 109 : 72;
  const perBatch = perPage * 4;
  const pageCount = Math.ceil(products.length / perPage);

  function pageHeader(page: number) {
    if (page > 1) doc.addPage();
    doc.setFillColor(ink);
    doc.rect(0, 0, 210, 45, 'F');
    doc.setFillColor(accent);
    doc.rect(0, 43.5, 210, 1.5, 'F');
    doc.addImage(logo.data, 'PNG', ...fitImage(logo.width, logo.height, 13, 9, 55, 25), 'buzzy-brand', 'FAST');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor('#ffffff');
    doc.setFontSize(22);
    doc.text('Catálogo', 197, 23, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('Peças impressas em 3D', 197, 31, { align: 'right' });
    doc.setTextColor('#555555');
    doc.text(`${page} / ${pageCount}`, 197, 291, { align: 'right' });
  }

  for (let start = 0; start < products.length; start += perBatch) {
    signal.throwIfAborted();
    const batch = products.slice(start, start + perBatch);
    const photos = await readPhotos(batch.map(product => product.id), signal);
    signal.throwIfAborted();
    batch.forEach((product, index) => {
      const position = start + index;
      const slot = position % perPage;
      if (slot === 0) pageHeader(Math.floor(position / perPage) + 1);
      const x = 13 + slot % 2 * 95;
      const y = 52 + Math.floor(slot / 2) * (cardHeight + 6);
      doc.setFillColor('#f5f3f0');
      doc.roundedRect(x, y, 89, cardHeight, 3, 3, 'F');
      const photo = photos.get(product.id);
      let hasPhoto = false;
      if (photo) {
        try {
          const image = doc.getImageProperties(photo);
          doc.addImage(photo, 'JPEG', ...fitImage(image.width, image.height, x + 4, y + 3, 81, 37), undefined, 'FAST');
          hasPhoto = true;
        } catch {
          // Keep the rest of the catalog printable if one saved image cannot be decoded.
        }
      }
      if (!hasPhoto) {
        doc.setTextColor('#61564f');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text('Foto sob consulta', x + 44.5, y + 24, { align: 'center' });
      }
      doc.setTextColor(ink);
      doc.setFont('helvetica', 'bold');
      const name = pdfText(productName(product)) || 'Peça impressa em 3D';
      let size = 13;
      doc.setFontSize(size);
      let lines: string[] = doc.splitTextToSize(name, 81);
      while (lines.length > (size <= 9 ? 5 : 4) && size > 7) {
        size -= 1;
        doc.setFontSize(size);
        lines = doc.splitTextToSize(name, 81);
      }
      doc.text(lines, x + 4, y + 47, { lineHeightFactor: 1.1 });
      doc.setFont('helvetica', 'normal');
      const description = product.description && pdfText(product.description.trim());
      if (description) {
        const descriptionTop = y + 52 + (lines.length - 1) * size * 0.39;
        const space = y + cardHeight - 13 - descriptionTop;
        let descriptionSize = 9;
        doc.setFontSize(descriptionSize);
        let descriptionLines: string[] = doc.splitTextToSize(description, 81);
        while ((descriptionLines.length - 1) * descriptionSize * 0.39 > space && descriptionSize > 7) {
          descriptionSize -= 0.5;
          doc.setFontSize(descriptionSize);
          descriptionLines = doc.splitTextToSize(description, 81);
        }
        const maxLines = Math.max(1, Math.floor(space / (descriptionSize * 0.39)) + 1);
        if (descriptionLines.length > maxLines) {
          descriptionLines = descriptionLines.slice(0, maxLines);
          descriptionLines[maxLines - 1] = descriptionLines[maxLines - 1].slice(0, -3).trimEnd() + '...';
        }
        doc.text(descriptionLines, x + 4, descriptionTop, { lineHeightFactor: 1.1 });
      }
      doc.setFontSize(9);
      const material = materialName(product);
      if (material) doc.text(material, x + 4, y + cardHeight - 6);
      if (includePrices) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor('#a13b03');
        doc.text(pdfText(publicationPrice(product)), x + 85, y + cardHeight - 6, { align: 'right' });
      }
    });
  }
  return doc.output('blob');
}
