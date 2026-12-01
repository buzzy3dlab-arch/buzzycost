'use client';

import { Download } from 'lucide-react';
import { csv, parseData, type Data, type Profile } from '../data';
import { csvMoney, download, number, text, today } from '../format';
import { DEFAULT_MINIMUM_MARGIN } from '../pricing';
import type { Notify, Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

export function Settings({ data, busy, save, notify, installApp }: {
  data: Data; busy: boolean; save: Save; notify: Notify; installApp?: () => Promise<void>;
}) {
  function exportSales() {
    download('buzzy-vendas.csv', csv([
      ['Data', 'Produto', 'Unidades', 'Receita (BRL)', 'Custo (BRL)', 'Taxas (BRL)', 'Lucro (BRL)'],
      ...data.sales.map(x => [x.date, x.name, x.units, csvMoney(x.revenue), csvMoney(x.cost), csvMoney(x.fees),
        csvMoney(x.revenue - x.cost - x.fees)])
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
    const file = values.get('backup');
    if (!(file instanceof File) || file.size === 0 || file.size > 4_000_000) {
      notify({ message: 'Selecione um backup JSON de até 4 MB.', error: true });
      return;
    }
    let backup: Data;
    try {
      backup = parseData(JSON.parse(await file.text()));
    } catch {
      notify({ message: 'O arquivo não contém um backup válido da Buzzy Cost.', error: true });
      return;
    }
    if (window.confirm('Substituir todos os dados atuais pelo backup selecionado?') &&
      await save(backup, 'Backup restaurado.')) form.reset();
  }

  return <>
    <PageTitle title="Configurações" description="Gerencie os padrões de precificação e os arquivos da sua base." />
    <div className="dashboard-grid">
      <section className="panel"><h2>Padrões de precificação</h2>
        <form key={JSON.stringify(data.settings)} onSubmit={submitData(async values => {
          await save({ ...data, settings: { ...data.settings, energy: number(values, 'energy'), target: number(values, 'target'),
            minimumMargin: number(values, 'minimumMargin'), defaultPackaging: number(values, 'defaultPackaging'),
            defaultFinishing: number(values, 'defaultFinishing'), profile: text(values, 'profile') as Profile } }, 'Configurações salvas.');
        })}>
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
          <Select label="Perfil" name="profile" defaultValue={data.settings.profile} options={['Pessoa física', 'Pessoa jurídica'].map(name => ({ id: name, name }))} />
          <p>Inclua encargos aplicáveis na taxa do canal ou no custo do lote após confirmá-los.</p>
          <Submit busy={busy}>Salvar configurações</Submit>
        </form>
      </section>
      <section className="panel"><h2>Exportação e backup</h2>
        <p>O backup em JSON inclui cadastros, preços, vendas e configurações. As fotos ficam armazenadas separadamente na sua conta.</p>
        <div className="row">
          <Button onClick={exportSales}><Download /> Vendas CSV</Button>
          <Button onClick={exportCatalog}><Download /> Catálogo CSV</Button>
          <Button onClick={() => download(`buzzy-backup-${today()}.json`, JSON.stringify(data, null, 2), 'application/json')}><Download /> Baixar backup</Button>
        </div>
        <form className="section" onSubmit={submitData(restore)}>
          <Field label="Restaurar backup" type="file" name="backup" accept=".json,application/json" required />
          <p>A restauração substitui os cadastros, as configurações e as vendas. As fotos existentes na conta continuam associadas ao identificador de cada produto.</p>
          <Submit busy={busy}>Restaurar dados</Submit>
        </form>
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
