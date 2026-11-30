'use client';

import { Download, Smartphone } from 'lucide-react';
import { csv, parseData, type Data, type Profile } from '../data';
import { csvMoney, download, number, text, today } from '../format';
import { DEFAULT_MINIMUM_MARGIN } from '../pricing';
import type { Notify, Save } from '../use-workspace';
import { Button } from './ui/button';
import { PageTitle } from './ui/display';
import { Field, Numeric, Select, Submit, submitData } from './ui/form';

export function Settings({ data, busy, save, notify }: {
  data: Data; busy: boolean; save: Save; notify: Notify;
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
            minimumMargin: number(values, 'minimumMargin'), profile: text(values, 'profile') as Profile } }, 'Configurações salvas.');
        })}>
          <Numeric label="Energia (R$/kWh)" name="energy" value={data.settings.energy} />
          <Numeric label="Margem padrão (%)" name="target" value={data.settings.target} max={99.99} step={0.01} />
          <Numeric label="Margem para negociar (%)" name="minimumMargin"
            value={data.settings.minimumMargin ?? DEFAULT_MINIMUM_MARGIN} max={99.99} step={0.01} />
          <Select label="Perfil" name="profile" defaultValue={data.settings.profile} options={['Pessoa física', 'Pessoa jurídica'].map(name => ({ id: name, name }))} />
          <p>Inclua encargos aplicáveis na taxa do canal ou no custo do lote após confirmá-los.</p>
          <Submit busy={busy}>Salvar configurações</Submit>
        </form>
      </section>
      <section className="panel"><h2>Exportação e backup</h2>
        <p>Baixe os registros em CSV ou conserve uma cópia da base completa em JSON.</p>
        <div className="row">
          <Button onClick={exportSales}><Download /> Vendas CSV</Button>
          <Button onClick={exportCatalog}><Download /> Catálogo CSV</Button>
          <Button onClick={() => download(`buzzy-backup-${today()}.json`, JSON.stringify(data, null, 2), 'application/json')}><Download /> Baixar backup</Button>
        </div>
        <form className="section" onSubmit={submitData(restore)}>
          <Field label="Restaurar backup" type="file" name="backup" accept=".json,application/json" required />
          <p>A restauração substitui os cadastros, as configurações e as vendas. As fotos ficam salvas na conta e são associadas ao produto pelo seu identificador.</p>
          <Submit busy={busy}>Restaurar dados</Submit>
        </form>
      </section>
    </div>
    <section className="panel install-help">
      <h2 className="row"><Smartphone size={18} aria-hidden="true" /> Instalar no iPhone</h2>
      <ol>
        <li>Abra a Buzzy Cost no Safari e entre no Site privado.</li>
        <li>Toque em Compartilhar e em Adicionar à Tela de Início.</li>
        <li>Ative Abrir como App da Web se aparecer e toque em Adicionar.</li>
      </ol>
      <p>O ícone abre o mesmo sistema. Use a conta do Supabase para acessar seus dados. É necessária conexão à internet.</p>
    </section>
  </>;
}
