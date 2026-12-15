'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, History } from 'lucide-react';
import { BACKUP_REMINDER_DAYS, backupDue, createBackup, parseBackup } from '../backup';
import { csv, STORAGE_LIMIT_BYTES, type Data, type Profile } from '../data';
import { csvMoney, displayDate, download, number, text, today } from '../format';
import { DEFAULT_DEPOSIT_PERCENT } from '../orders';
import type { ReadCatalogPhotos } from '../photos';
import { DEFAULT_MINIMUM_MARGIN } from '../pricing';
import { DEFAULT_PRINT_HOURS_PER_DAY } from '../print-queue';
import { compactHistory, historySize } from '../history';
import type { AutoBackups, Notify, Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

const kilobytes = (bytes: number) => bytes < 1_000_000
  ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

export function Settings({ data, busy, save, notify, installApp, readPhotos, onPhotosRestored, autoBackups, restoreAutoBackup }: {
  data: Data; busy: boolean; save: Save; notify: Notify; installApp?: () => Promise<void>;
  readPhotos: ReadCatalogPhotos; onPhotosRestored: () => void;
  autoBackups: AutoBackups; restoreAutoBackup: (id: number, label: string) => Promise<boolean>;
}) {
  const latest = useRef(data);
  latest.current = data;
  const backupAge = backupDue(data, today());
  const lastBackup = data.settings.backupDownloadedAt;
  const [backupBusy, setBackupBusy] = useState(false);
  const [preparedBackup, setPreparedBackup] = useState<Blob | null>(null);
  const exportRequest = useRef<AbortController | null>(null);
  const activePrinters = data.printers.filter(printer => !printer.archived);
  const size = useMemo(() => historySize(data, today()), [data]);
  const defaultPrinterId = activePrinters.find(printer => printer.id === data.settings.defaultPrinterId)?.id ?? '';

  useEffect(() => () => exportRequest.current?.abort(), []);

  async function downloadBackup(file: Blob) {
    await download(`buzzy-backup-${today()}.json`, file, 'application/json');
    // Remember the day, so the reminder in Pendências waits another month.
    const current = latest.current;
    if (current.settings.backupDownloadedAt !== today()) {
      void save({ ...current, settings: { ...current.settings, backupDownloadedAt: today() } }, 'Backup baixado. Guarde o arquivo fora da conta.');
    }
  }

  async function exportBackup() {
    if (exportRequest.current || backupBusy || busy) return;
    const request = new AbortController();
    exportRequest.current = request;
    setBackupBusy(true);
    setPreparedBackup(null);
    try {
      const backup = await createBackup(data, readPhotos, request.signal);
      const file = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      if ((navigator as Navigator & { standalone?: boolean }).standalone) setPreparedBackup(file);
      else await downloadBackup(file);
    } catch {
      if (!request.signal.aborted) notify({ message: 'Não foi possível baixar o backup completo. Tente novamente.', error: true });
    } finally {
      exportRequest.current = null;
      if (!request.signal.aborted) setBackupBusy(false);
    }
  }

  function exportSales() {
    download('buzzy-vendas.csv', csv([
      ['Data', 'Produto', 'Unidades', 'Receita (BRL)', 'Custo (BRL)', 'Taxas e impostos (BRL)', 'Lucro (BRL)', 'Origem', 'Custo estimado'],
      ...data.sales.map(x => [x.date, x.name, x.units, csvMoney(x.revenue), csvMoney(x.cost), csvMoney(x.fees),
        csvMoney(x.revenue - x.cost - x.fees), x.orderId ? 'Encomenda' : 'Manual', x.estimated ? 'Sim' : 'Não'])
    ]), 'text/csv;charset=utf-8');
  }

  function exportCatalog() {
    download('buzzy-catalogo.csv', csv([
      ['Produto', 'Canal', 'Unidades por lote', 'Custo do lote (BRL)', 'Preço final por unidade (BRL)', 'Taxas (BRL)', 'Estimativa', 'Taxas não confirmadas'],
      ...data.products.map(x => [x.name, x.channel, x.units, csvMoney(x.cost), csvMoney(x.price), csvMoney(x.fees),
        x.estimated ? 'Sim' : 'Não', x.taxPending ? 'Sim' : 'Não'])
    ]), 'text/csv;charset=utf-8');
  }

  async function restore(values: FormData, form: HTMLFormElement) {
    if (backupBusy || busy) return;
    const file = values.get('backup');
    if (!(file instanceof File) || file.size === 0) {
      notify({ message: 'Selecione um backup JSON.', error: true });
      return;
    }
    setBackupBusy(true);
    let backup: ReturnType<typeof parseBackup>;
    try {
      backup = parseBackup(JSON.parse(await file.text()));
    } catch {
      setBackupBusy(false);
      notify({ message: 'O arquivo não contém um backup válido da Buzzy Cost.', error: true });
      return;
    }
    try {
      if (!form.isConnected || !window.confirm(backup.photos === undefined
        ? 'Restaurar os cadastros e configurações deste backup antigo? As fotos atuais serão mantidas.'
        : 'Restaurar os cadastros, configurações e fotos do backup selecionado?')) return;
      if (await save(backup.data, 'Backup restaurado.', backup.photos)) {
        if (backup.photos !== undefined) onPhotosRestored();
        setPreparedBackup(null);
        form.reset();
      }
    } finally {
      setBackupBusy(false);
    }
  }

  return <>
    <PageTitle title="Configurações" description="Gerencie os padrões de precificação e os arquivos da sua base." />
    <div className="dashboard-grid">
      <section className="panel"><h2>Padrões de precificação</h2>
        <form key={JSON.stringify(data.settings)} onSubmit={submitData(async values => {
          await save({ ...data, settings: { ...data.settings, energy: number(values, 'energy'), target: number(values, 'target'),
            minimumMargin: number(values, 'minimumMargin'), defaultPackaging: number(values, 'defaultPackaging'),
            defaultFinishing: number(values, 'defaultFinishing'), defaultPrinterId: text(values, 'defaultPrinterId') || undefined,
            taxRate: number(values, 'taxRate') || undefined, laborRate: number(values, 'laborRate') || undefined,
            printHoursPerDay: number(values, 'printHoursPerDay') || undefined,
            profile: text(values, 'profile') as Profile } }, 'Configurações salvas.');
        })}>
          <Select label="Impressora padrão" name="defaultPrinterId" defaultValue={defaultPrinterId}
            options={[{ id: '', name: 'Primeira impressora ativa' }, ...activePrinters]} />
          <Numeric label="Energia (R$/kWh)" name="energy" value={data.settings.energy} />
          <Numeric label="Margem padrão (%)" name="target" value={data.settings.target} max={99.99} step={0.01} />
          <Numeric label="Margem para negociar (%)" name="minimumMargin"
            value={data.settings.minimumMargin ?? DEFAULT_MINIMUM_MARGIN} max={99.99} step={0.01} />
          <div className="fields">
            <Numeric label="Embalagem padrão por peça (R$)" name="defaultPackaging"
              value={data.settings.defaultPackaging ?? 0} step={0.01} required={false} />
            <Numeric label="Acabamento padrão por peça (R$)" name="defaultFinishing"
              value={data.settings.defaultFinishing ?? 0} step={0.01} required={false} />
          </div>
          <p>Os valores padrão entram nas novas cotações. Você pode ajustá-los por peça em Mais opções.</p>
          <div className="fields">
            <Numeric label="Imposto sobre a venda (%)" name="taxRate" value={data.settings.taxRate ?? 0}
              max={99.99} step={0.01} required={false} />
            <Numeric label="Valor da sua hora de trabalho (R$)" name="laborRate" value={data.settings.laborRate ?? 0}
              step={0.01} required={false} />
          </div>
          <p>O imposto incide sobre a receita, como uma taxa a mais em cada venda. No Simples Nacional, use a alíquota efetiva do DAS.
            No MEI, deixe em zero: o DAS é fixo e pode entrar em Outros custos. Com o valor da hora, a Calculadora pede os minutos de
            trabalho manual (pós-processamento, montagem, pintura) e calcula a mão de obra.</p>
          <Numeric label="Horas de impressão por dia, por impressora" name="printHoursPerDay"
            value={data.settings.printHoursPerDay ?? DEFAULT_PRINT_HOURS_PER_DAY} min={0.5} max={24} step={0.5} />
          <p>Usado na fila de impressão das Encomendas para prever a conclusão e o risco de atraso.</p>
          <Select label="Perfil" name="profile" defaultValue={data.settings.profile} options={['Pessoa física', 'Pessoa jurídica'].map(name => ({ id: name, name }))} />

          <Submit busy={busy}>Salvar configurações</Submit>
        </form>
      </section>
      <section className="panel"><h2>Atendimento e pagamentos</h2>
        <form key={JSON.stringify(data.settings)} onSubmit={submitData(async values => {
          await save({ ...data, settings: { ...data.settings, pixKey: text(values, 'pixKey') || undefined,
            depositPercent: number(values, 'depositPercent'), leadDays: number(values, 'leadDays'),
            validityDays: number(values, 'validityDays') } }, 'Configurações de atendimento salvas.');
        })}>
          <Field label="Chave Pix" name="pixKey" maxLength={160} defaultValue={data.settings.pixKey}
            placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" autoComplete="off" />
          <Numeric label="Sinal pedido ao aprovar (%)" name="depositPercent" value={data.settings.depositPercent ?? DEFAULT_DEPOSIT_PERCENT} max={100} step={1} />
          <div className="fields">
            <Numeric label="Prazo de entrega padrão (dias)" name="leadDays" value={data.settings.leadDays ?? 7} max={365} step={1} />
            <Numeric label="Validade do orçamento (dias)" name="validityDays" value={data.settings.validityDays ?? 7} min={1} max={365} step={1} />
          </div>
          <p>A chave Pix e o sinal entram nas mensagens prontas das encomendas e no botão Receber. O prazo e a validade preenchem
            os orçamentos, inclusive o orçamento rápido da Calculadora. Use 0 no sinal para cobrar tudo na entrega.</p>
          <Submit busy={busy}>Salvar atendimento</Submit>
        </form>
      </section>
      <section className="panel"><h2>Exportação e backup</h2>
        <p>O backup em JSON inclui cadastros, preços, vendas, configurações e fotos do catálogo. Baixe um por mês e guarde fora da conta,
          no computador ou em uma nuvem.</p>
        <p className={backupAge !== null ? 'backup-age backup-age-old' : 'backup-age'}>
          {lastBackup ? `Último backup baixado em ${displayDate(lastBackup)}` : 'Nenhum backup baixado ainda'}
          {backupAge !== null && backupAge !== 'never' ? ` · faz ${backupAge} dias` : ''}
          {backupAge === 'never' ? '. Baixe o primeiro.' : backupAge !== null ? '. Baixe um novo.' : '.'}
          {' '}O lembrete em Pendências aparece depois de {BACKUP_REMINDER_DAYS} dias sem backup.</p>
        <div className="row">
          <Button onClick={exportSales}><Download /> Vendas CSV</Button>
          <Button onClick={exportCatalog}><Download /> Catálogo CSV</Button>
          {preparedBackup
            ? <Button onClick={() => void downloadBackup(preparedBackup)} disabled={busy || backupBusy}><Download /> Salvar arquivo de backup</Button>
            : <Button onClick={() => void exportBackup()} disabled={busy || backupBusy}><Download /> Baixar backup</Button>}
          {exportRequest.current && <span role="status">Preparando backup…</span>}
        </div>
        <form className="section" onSubmit={submitData(restore)}>
          <Field label="Restaurar backup" type="file" name="backup" accept=".json,application/json" required />
          <p>A restauração substitui os dados atuais pelos do arquivo. Backups antigos continuam aceitos e preservam as fotos da conta.</p>
          <Submit busy={busy || backupBusy}>Restaurar dados</Submit>
        </form>
      </section>
      <AutoBackupList copies={autoBackups} busy={busy} restore={restoreAutoBackup} />
      <section className="panel data-size"><h2>Tamanho dos dados</h2>
        <p>Seus dados ocupam <strong>{kilobytes(size.bytes)}</strong> de {kilobytes(STORAGE_LIMIT_BYTES)}{' '}
          ({Math.floor(size.bytes / STORAGE_LIMIT_BYTES * 100)}% do limite), com {size.records.toLocaleString('pt-BR')} registros de baixa no estoque.
          Quanto menor, mais rápido o app salva. Perto de 75% o Início avisa.</p>
        {size.removable > 0 ? <>
          <p>Dá para juntar {size.removable.toLocaleString('pt-BR')} registros de mais de um ano: as baixas de cada encomenda, venda e
            produção viram uma só. O estoque e os relatórios dos últimos 12 meses não mudam. Baixe um backup antes, por segurança.</p>
          <Button disabled={busy} onClick={() => {
            if (window.confirm(`Juntar ${size.removable} registros antigos do histórico de estoque? O estoque não muda.`)) {
              void save(compactHistory(data, today()), 'Histórico antigo compactado.');
            }
          }}>Compactar histórico antigo</Button>
        </> : <p>Nada para compactar por enquanto: o histórico de mais de um ano é juntado aqui quando existir.</p>}
      </section>
    </div>
    <section className="panel install-help">
      <h2>Instalar o Buzzy Cost</h2>
      <p>O app usa a mesma conta e o mesmo catálogo. É necessária conexão à internet.</p>
      {installApp && <Button variant="primary" onClick={() => void installApp()}><Download aria-hidden="true" /> Instalar app</Button>}
      <div className="dashboard-grid install-platforms">
        <div>
          <h3>Windows</h3>
          <p><strong>Edge</strong> · Abra o menu ⋯, vá em Mais ferramentas e Aplicativos. Escolha Instalar este site como um aplicativo.</p>
          <p><strong>Chrome</strong> · Abra o menu ⋮, vá em Transmitir, salvar e compartilhar e escolha Instalar esta página como um app.</p>
        </div>
        <div>
          <h3>iPhone</h3>
          <ol>
            <li>Abra o Buzzy Cost no Safari e entre no site privado.</li>
            <li>Toque em Compartilhar e em Adicionar à Tela de Início.</li>
            <li>Ative Abrir como App da Web se aparecer e toque em Adicionar.</li>
          </ol>
        </div>
      </div>
    </section>
  </>;
}

const copyDate = (value: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit',
  year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));

/** Weekly copies the app keeps in the account by itself. */
function AutoBackupList({ copies, busy, restore }: {
  copies: AutoBackups; busy: boolean; restore: (id: number, label: string) => Promise<boolean>;
}) {
  return <section className="panel auto-backups" aria-labelledby="auto-backups-title">
    <h2 id="auto-backups-title"><History aria-hidden="true" /> Cópias automáticas na conta</h2>
    <p>Uma vez por semana, ao abrir o app, uma cópia dos dados fica guardada na sua conta. As 4 mais recentes ficam disponíveis.
      Fotos não entram na cópia: elas continuam na conta.</p>
    {copies === 'demo' ? <p className="empty">Na demonstração não há cópias automáticas.</p>
      : copies === 'loading' ? <p className="empty" role="status">Verificando as cópias…</p>
      : copies === 'unavailable' ? <p className="empty">As cópias automáticas ainda não estão ativas nesta conta. Use Baixar backup enquanto isso.</p>
      : copies.length === 0 ? <p className="empty">A primeira cópia é feita quando houver dados salvos.</p>
      : <ul className="record-list">{copies.map((copy, index) => {
        const label = copyDate(copy.createdAt);
        return <li key={copy.id}>
          <span><strong>{label}</strong>{index === 0 && <small>Mais recente</small>}</span>
          <Button size="small" disabled={busy} aria-label={`Restaurar cópia de ${label}`} onClick={() => {
            if (window.confirm(`Voltar os dados para a cópia de ${label}? O que mudou depois dela sai do app. ` +
              'Você pode desfazer logo em seguida.')) void restore(copy.id, label);
          }}>Restaurar</Button>
        </li>;
      })}</ul>}
  </section>;
}
