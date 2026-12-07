import type { Data } from './data';

export type SetupPage = 'printers' | 'channels' | 'settings';
export type SetupStep = { id: string; title: string; detail: string; done: boolean; page?: SetupPage; action?: string };

/** What a new account still needs before the prices can be trusted, in the order to do it. */
export function setupSteps(data: Data): SetupStep[] {
  const printers = data.printers.filter(printer => !printer.archived);
  const channels = data.channels.filter(channel => !channel.archived);
  return [
    { id: 'printer', title: 'Confira sua impressora', page: 'printers', action: 'Abrir impressoras',
      detail: 'Toque em Editar, informe quanto pagou e a potência, e desmarque “Potência ou vida útil estimada”.',
      done: printers.some(printer => !printer.estimated) },
    { id: 'channel', title: 'Confirme as taxas da venda direta', page: 'channels', action: 'Abrir canais',
      detail: 'Se usa maquininha, informe a taxa. Se não cobra taxa, deixe 0. Depois marque “Taxas conferidas no canal”.',
      done: channels.length > 0 && channels.every(channel => channel.confirmed) },
    { id: 'pix', title: 'Cadastre sua chave Pix', page: 'settings', action: 'Abrir configurações',
      detail: 'Ela entra nos orçamentos e nas cobranças. Ali também ficam o sinal, o prazo e a validade padrão.',
      done: Boolean(data.settings.pixKey) },
    { id: 'quote', title: 'Faça a primeira cotação',
      detail: 'Informe o peso e o tempo do fatiador aqui embaixo e envie o orçamento no WhatsApp.',
      done: data.products.length > 0 || data.proposals.length > 0 }
  ];
}

export const showSetup = (data: Data) => !data.settings.setupDismissed && setupSteps(data).some(step => !step.done);
