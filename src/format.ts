export const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format;
export const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format;
export const csvMoney = (value: number) => Number(value.toFixed(2));
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
export const displayDate = (value: string) => value.split('-').reverse().join('/');
export const searchKey = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');

export function text(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim();
}

export function number(form: FormData, key: string) {
  return Number(form.get(key));
}

export async function download(name: string, content: BlobPart, type: string) {
  const file = new File([content], name, { type });
  const installedIOS = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (installedIOS && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }
  const href = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function formatQuoteMessage(name: string, units: number, unitPrice: number) {
  return [
    'Orçamento Buzzy 3D Lab',
    `Peça: ${name.trim().replace(/\s+/g, ' ')}`,
    `Quantidade: ${units} ${units === 1 ? 'unidade' : 'unidades'}`,
    `Valor por peça: ${money(unitPrice)}`,
    `Total: ${money(units * unitPrice)}`
  ].join('\n');
}
