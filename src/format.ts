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

export function download(name: string, content: string, type: string) {
  const href = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
