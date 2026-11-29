export const initial = () => ({
  version: 1,
  settings: { energy: 1, target: 50, profile: 'Pessoa física' },
  printers: [{ id: 'creality-hi', name: 'Creality Hi', price: 3000, watts: 150, life: 5000, estimated: true }],
  filaments: [{ id: 'pla', name: 'PLA · Amarelo', price: 130, color: '#facc15' }],
  channels: [{ id: 'direct', name: 'Venda direta', fee: 0, fixed: 0, confirmed: false }],
  products: [],
  sales: []
});

const str = value => typeof value === 'string' && value.trim() && value.length <= 160;
const num = value => Number.isFinite(value) && value >= 0 && value <= 1e12;
const signed = value => Number.isFinite(value) && Math.abs(value) <= 1e12;
const quantity = value => Number.isSafeInteger(value) && value > 0 && value <= 1000000;
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const collection = (list, valid) => Array.isArray(list) && list.length <= 10000 &&
  list.every(item => item && str(item.id) && valid(item)) && new Set(list.map(item => item.id)).size === list.length;

export function parseData(data) {
  if (data?.version !== 1 ||
      !num(data.settings?.energy) || !num(data.settings?.target) || data.settings.target >= 100 ||
      !['Pessoa física', 'Pessoa jurídica'].includes(data.settings.profile) ||
      !collection(data.printers, x => str(x.name) && num(x.price) && num(x.watts) && num(x.life) &&
        x.life > 0 && typeof x.estimated === 'boolean') ||
      !collection(data.filaments, x => str(x.name) && num(x.price) && /^#[0-9a-f]{6}$/i.test(x.color)) ||
      !collection(data.channels, x => str(x.name) && num(x.fee) && x.fee < 100 && num(x.fixed) &&
        typeof x.confirmed === 'boolean') ||
      !collection(data.products, x => str(x.name) && str(x.channel) && quantity(x.units) && num(x.cost) &&
        num(x.price) && num(x.fees) && typeof x.estimated === 'boolean' && typeof x.taxPending === 'boolean' && date(x.date)) ||
      !collection(data.sales, x => str(x.name) && quantity(x.units) && num(x.revenue) && num(x.cost) &&
        num(x.fees) && signed(x.revenue - x.cost - x.fees) && date(x.date))) {
    throw new Error('Backup inválido ou incompatível com esta versão.');
  }
  return data;
}

export function csv(rows) {
  return '\uFEFF' + rows.map(row => row.map(value => {
    const source = typeof value === 'number' ? String(value).replace('.', ',') : String(value);
    const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(source) ? "'" + source : source;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(';')).join('\r\n');
}
