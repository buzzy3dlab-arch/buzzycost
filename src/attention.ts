import { dataBytes, STORAGE_LIMIT_BYTES, type Data, type Order } from './data';
import { decimal, displayDate, money } from './format';
import { dueMaintenance } from './maintenance';
import { marketNotices } from './market';
import { costPending } from './month-close';
import { orderDeadline, orderPayment, readyToPrint } from './orders';
import { printQueue } from './print-queue';
import { proposalFollowUp, proposalNumber } from './proposals';
import { backupDue } from './backup';
import type { LiveNotice } from './printer-live';
import { lowStockAlert, orderStockNeeds, supplyStock, supplyUnit } from './supplies';

export type AttentionPage = 'orders' | 'proposals' | 'supplies' | 'dashboard' | 'printers' | 'settings' | 'market';
export type AttentionTarget =
  | { type: 'order'; id: string }
  | { type: 'proposal'; id: string }
  | { type: 'page'; page: AttentionPage };

export type AttentionItem = {
  id: string; page: AttentionPage; severity: 'high' | 'medium' | 'low';
  title: string; detail: string; action: string; target: AttentionTarget; version?: string;
};

/** Supplies missing for an order, given the current stock. */
export function orderSupplyShortage(order: Order, data: Data, reserved = new Map<string, number>()) {
  const missing: { supplyId: string; name: string; missing: number; unit: string }[] = [];
  for (const [supplyId, need] of orderStockNeeds(order, data.supplies)) {
    const supply = data.supplies.find(item => item.id === supplyId);
    if (!supply) continue;
    const available = supplyStock(supply).quantity - (reserved.get(supplyId) ?? 0);
    if (need > available) missing.push({ supplyId, name: supply.name, missing: need - Math.max(0, available), unit: supplyUnit(supply) });
  }
  return missing;
}

/** Orders still to produce that the stock cannot cover, reserving supplies by due date. */
export function supplyShortages(data: Data) {
  const reserved = new Map<string, number>();
  const shortages = new Map<string, ReturnType<typeof orderSupplyShortage>>();
  const waiting = data.orders.filter(order => order.status === 'file' || order.status === 'queued')
    .sort((a, b) => (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') || a.updatedAt.localeCompare(b.updatedAt));
  for (const order of waiting) {
    const missing = orderSupplyShortage(order, data, reserved);
    if (missing.length) shortages.set(order.id, missing);
    for (const [supplyId, need] of orderStockNeeds(order, data.supplies)) reserved.set(supplyId, (reserved.get(supplyId) ?? 0) + need);
  }
  return shortages;
}

const severityOrder = { high: 0, medium: 1, low: 2 };

/** Everything that needs an action today, most urgent first. */
export function attentionItems(data: Data, day: string): AttentionItem[] {
  const items: AttentionItem[] = [];
  const queue = printQueue(data, day);
  const shortages = supplyShortages(data);
  const who = (order: Order) => order.customer ? ` · ${order.customer}` : '';

  for (const order of data.orders) {
    const deadline = orderDeadline(order, day);
    const target = { type: 'order', id: order.id } as const;
    if (deadline === 'late') {
      items.push({ id: `late-${order.id}`, page: 'orders', severity: 'high', version: order.dueDate, title: `Encomenda atrasada: ${order.name}`,
        detail: `Prazo ${displayDate(order.dueDate!)}${who(order)}`, action: 'Ver encomenda', target });
    } else if (deadline === 'today') {
      items.push({ id: `today-${order.id}`, page: 'orders', severity: 'high', version: order.dueDate, title: `Entrega hoje: ${order.name}`,
        detail: `${order.units} un.${who(order)}`, action: 'Ver encomenda', target });
    } else if (queue.entries.get(order.id)?.late) {
      items.push({ id: `risk-${order.id}`, page: 'orders', severity: 'medium', version: order.dueDate, title: `Risco de atraso: ${order.name}`,
        detail: `Previsão ${displayDate(queue.entries.get(order.id)!.finishOn!)}, prazo ${displayDate(order.dueDate!)}`,
        action: 'Ver encomenda', target });
    }
    const missing = shortages.get(order.id);
    if (missing) {
      items.push({ id: `supply-${order.id}`, page: 'supplies', severity: 'high', title: `Faltam insumos para ${order.name}`,
        version: JSON.stringify(missing.map(item => item.supplyId).sort()),
        detail: missing.map(item => `${item.name}: faltam ${item.missing} ${item.unit}`).join(' · '), action: 'Ver insumos',
        target: { type: 'page', page: 'supplies' } });
    }
    const { balance } = orderPayment(order);
    if (order.status === 'ready') {
      items.push({ id: `ready-${order.id}`, page: 'orders', severity: 'medium', title: `Pronta para entregar: ${order.name}`,
        detail: `Avise ${order.customer ?? 'o cliente'} e marque como Entregue.${balance > 0 ? ` Falta receber ${money(balance)}.` : ''}`,
        action: 'Ver encomenda', target });
    } else if (order.status === 'delivered' && balance > 0) {
      items.push({ id: `receive-${order.id}`, page: 'orders', severity: 'high', title: `A receber: ${order.name}`,
        detail: `Entregue e falta receber ${money(balance)}${who(order)}`, action: 'Ver encomenda', target });
    } else if (readyToPrint(order)) {
      items.push({ id: `file-${order.id}`, page: 'orders', severity: 'low', title: `Arquivo pronto: ${order.name}`,
        detail: 'Já está fatiado. Mova para A produzir.', action: 'Ver encomenda', target });
    }
  }

  for (const proposal of data.proposals) {
    const followUp = proposalFollowUp(proposal, day);
    if (!followUp) continue;
    items.push({ id: `proposal-${proposal.id}`, page: 'proposals', severity: followUp === 'expiring' ? 'medium' : 'low', version: proposal.validUntil,
      title: `${followUp === 'expiring' ? 'Orçamento vencendo' : 'Orçamento sem resposta'}: ${proposal.name}`,
      detail: `${proposalNumber(proposal)} · ${proposal.customer} · validade ${displayDate(proposal.validUntil)}`,
      action: 'Lembrar cliente', target: { type: 'proposal', id: proposal.id } });
  }

  for (const { supply, quantity, unit } of lowStockAlert(data.supplies)?.items ?? []) {
    items.push({ id: `low-${supply.id}`, page: 'supplies', severity: 'medium', version: quantity <= 0 ? 'empty' : 'low',
      title: `Estoque baixo: ${supply.name}`,
      detail: `${quantity} ${unit} em estoque${supply.minimum !== undefined ? ` · mínimo ${supply.minimum}` : ''}`,
      action: 'Ver lista de compras', target: { type: 'page', page: 'supplies' } });
  }

  for (const { printer, task, since } of dueMaintenance(data)) {
    items.push({ id: `care-${printer.id}-${task.id}`, page: 'printers', severity: 'medium', version: String(task.doneAtHours),
      title: `Manutenção: ${task.name}`, detail: `${printer.name} · ${decimal(since)} h desde a última (a cada ${decimal(task.everyHours)} h)`,
      action: 'Ver impressoras', target: { type: 'page', page: 'printers' } });
  }

  for (const notice of marketNotices(data, day)) {
    items.push({ ...notice, page: 'market', action: 'Ver mercado', target: { type: 'page', page: 'market' } });
  }

  const estimated = data.sales.filter(costPending).length;
  if (estimated) {
    items.push({ id: 'estimated-sales', page: 'dashboard', severity: 'low', version: String(estimated),
      title: estimated === 1 ? '1 venda com custo a conferir' : `${estimated} vendas com custo a conferir`,
      detail: 'O lucro delas ainda é estimado. Confira o lucro na encomenda ou informe o custo da venda.', action: 'Ver vendas',
      target: { type: 'page', page: 'dashboard' } });
  }

  // Saving stops at the limit, so warn well before it.
  const used = dataBytes(data) / STORAGE_LIMIT_BYTES;
  if (used >= 0.75) {
    items.push({ id: 'storage', page: 'settings', severity: used >= 0.9 ? 'high' : 'medium', version: used >= 0.9 ? '90' : '75',
      title: `Dados em ${Math.floor(used * 100)}% do limite`,
      detail: 'Ao chegar a 100%, o app não salva mais. Baixe um backup e veja em Configurações o que dá para reduzir.',
      action: 'Ver configurações', target: { type: 'page', page: 'settings' } });
  }

  const backup = backupDue(data, day);
  if (backup !== null) {
    items.push({ id: 'backup', page: 'settings', severity: 'low', version: data.settings.backupDownloadedAt,
      title: backup === 'never' ? 'Nenhum backup baixado ainda' : `Último backup baixado há ${backup} dias`,
      detail: 'Baixe um backup e guarde fora da conta, no computador ou em uma nuvem.', action: 'Baixar backup',
      target: { type: 'page', page: 'settings' } });
  }

  return items.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
}

/** Changes in the notice itself matter; a change in display text need not call attention again. */
const attentionKey = (item: AttentionItem) => JSON.stringify([item.id, item.severity, item.version]);

export function unseenAttention(items: readonly AttentionItem[], seen: ReadonlySet<string>) {
  return items.filter(item => !seen.has(attentionKey(item)));
}

/** Keep acknowledgements only while the condition is active. */
export function retainSeenAttention(items: readonly AttentionItem[], seen: ReadonlySet<string>) {
  return new Set(items.map(attentionKey).filter(key => seen.has(key)));
}

export function acknowledgeAttention(seen: ReadonlySet<string>, items: readonly AttentionItem[]) {
  return new Set([...seen, ...items.map(attentionKey)]);
}

/** Badge counts per section; low-severity items stay in the attention list. */
export function attentionCounts(items: readonly AttentionItem[]) {
  const counts: Partial<Record<AttentionPage, number>> = {};
  for (const item of items) {
    if (item.severity !== 'low') counts[item.page] = (counts[item.page] ?? 0) + 1;
  }
  return counts;
}

/** Adds the notices of the printer bridge to the list, keeping the most urgent first. */
export function withLiveNotices(items: AttentionItem[], notices: readonly LiveNotice[]): AttentionItem[] {
  if (!notices.length) return items;
  const live = notices.map((notice): AttentionItem => notice.id.startsWith('live-done-')
    ? { ...notice, page: 'orders', action: 'Ver encomendas', target: { type: 'page', page: 'orders' } }
    : { ...notice, page: 'printers', action: 'Ver impressora', target: { type: 'page', page: 'printers' } });
  return [...live, ...items].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
}

/** Tells once per search that the radar found products that were not in the one before. */
export function withRadarNotice(items: AttentionItem[], run: number, names: readonly string[]): AttentionItem[] {
  const notice: AttentionItem = { id: 'market-radar', page: 'market', severity: 'medium', version: String(run),
    title: names.length === 1 ? '1 produto novo em alta no radar' : `${names.length} produtos novos em alta no radar`,
    detail: names.slice(0, 3).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : ''),
    action: 'Ver mercado', target: { type: 'page', page: 'market' } };
  return [notice, ...items].sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
}
