import type { Data, Order } from './data';

type Settings = Data['settings'];
import { displayDate, money } from './format';
import { DEFAULT_DEPOSIT_PERCENT, orderPayment, type OrderStage } from './orders';

export type MessageTemplate = { id: string; name: string; text: string };

export const depositAmount = (total: number, percent = DEFAULT_DEPOSIT_PERCENT) => Math.round(total * percent) / 100;

function pixLine(settings: Pick<Settings, 'pixKey'>, amount: number) {
  if (amount <= 0) return '';
  return settings.pixKey ? `Valor: ${money(amount)} · Pix: ${settings.pixKey}` : `Valor: ${money(amount)}`;
}

/** Ready-to-send WhatsApp messages for each step of an order, the one for its current step first. */
export function orderMessages(order: Order, settings: Pick<Settings, 'pixKey' | 'depositPercent'>): MessageTemplate[] {
  const hello = order.customer ? `Olá, ${order.customer.split(' ')[0]}!` : 'Olá!';
  const piece = order.items ? order.name : `${order.name} (${order.units} un.)`;
  const { paid, balance } = orderPayment(order);
  const deposit = Math.min(balance, depositAmount(order.total, settings.depositPercent ?? DEFAULT_DEPOSIT_PERCENT));
  const due = order.dueDate ? ` A previsão de entrega é ${displayDate(order.dueDate)}.` : '';
  const join = (...lines: string[]) => lines.filter(Boolean).join('\n\n');

  const all: Record<OrderStage | 'payment' | 'review', MessageTemplate> = {
    file: { id: 'file', name: 'Pedido confirmado', text: join(
      `${hello} Seu pedido de ${piece} está confirmado na Buzzy 3D Lab.${due}`,
      paid <= 0 && deposit > 0 ? `Para iniciar, peço um sinal de ${money(deposit)}.` : '',
      paid <= 0 && deposit > 0 ? pixLine(settings, deposit) : '',
      'Qualquer dúvida, é só chamar.') },
    queued: { id: 'queued', name: 'Arquivo aprovado', text: join(
      `${hello} O arquivo de ${piece} está pronto e seu pedido entrou na fila de impressão.${due}`) },
    printing: { id: 'printing', name: 'Em produção', text: join(
      `${hello} Seu pedido de ${piece} já está sendo impresso. Aviso assim que ficar pronto!`) },
    ready: { id: 'ready', name: 'Pedido pronto', text: join(
      `${hello} Seu pedido de ${piece} está pronto na Buzzy 3D Lab. Vamos combinar a entrega?`,
      balance > 0 ? `Falta acertar ${money(balance)}.` : '',
      balance > 0 ? pixLine(settings, balance) : '') },
    delivered: { id: 'delivered', name: 'Obrigado pela compra', text: join(
      `${hello} Obrigado pela compra de ${piece}! Espero que tenha gostado.`,
      'Se puder, me mande uma foto da peça em uso ou deixe sua avaliação. Isso ajuda muito o meu trabalho.') },
    payment: { id: 'payment', name: 'Lembrete de pagamento', text: join(
      `${hello} Passando para lembrar do valor de ${money(balance)} referente a ${piece}.`,
      pixLine(settings, balance), 'Obrigado!') },
    review: { id: 'review', name: 'Pedir avaliação', text: join(
      `${hello} Tudo certo com ${order.name}?`,
      'Se puder, deixe sua avaliação ou me marque numa foto. Isso ajuda muito a Buzzy 3D Lab a crescer!') }
  };
  const keys: (keyof typeof all)[] = [order.status];
  if (balance > 0 && order.status !== 'file') keys.push('payment');
  for (const key of ['file', 'queued', 'printing', 'ready', 'delivered', 'review'] as const) {
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.map(key => all[key]);
}
