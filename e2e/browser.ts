/**
 * Browser checks for the built app (`out/`): opens the demo with realistic data at phone, tablet and desktop widths,
 * walks every page, opens the windows (dialogs) and looks for layout problems: buttons or text sticking out of cards,
 * cut text, overlapping buttons, sideways scrolling. Also runs a few flows end to end (order details, Desfazer, an order from a waiting quote, buying more of a filament color).
 *
 *   npm run build && npm run test:browser            all widths
 *   npm run test:browser -- --quick                  one phone and one desktop width
 *   npm run test:browser -- --width 390 --shots shots  one width, saving screenshots
 */
import { createServer, type Server } from 'node:http';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { sampleBackup } from './sample-data.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const site = join(root, 'out');
const auditScript = join(root, 'e2e', 'layout-audit.js');

const pages = ['Início', 'Calculadora', 'Vendas', 'Encomendas', 'Catálogo', 'Orçamentos', 'Clientes', 'Insumos', 'Mercado', 'Impressoras', 'Canais', 'Configurações'];
/** Views inside a page that replace its content: each one is checked too. */
const pageViews: Record<string, string[]> = { Encomendas: ['Fila', 'Semana'] };
const sizes = [
  { width: 360, height: 780, mobile: true }, { width: 390, height: 844, mobile: true }, { width: 768, height: 1024, mobile: true },
  { width: 1024, height: 768 }, { width: 1280, height: 800 }, { width: 1366, height: 768 }, { width: 1500, height: 900 }, { width: 1920, height: 1080 }
];
/** Buttons that open a window; each one found on a page is opened and checked. */
const openers = /^(Nova|Novo|Abrir ficha|Abrir orçamento|Registrar venda|Adicionar|Receber|Pagamentos|Mensagens|Conferir lucro|Falhou|Pesar|Comprar|Editar|Histórico|Opções do catálogo|Ver detalhes|Informar|Fechamento|Ver análise|Importar preços)/;

const args = process.argv.slice(2);
const option = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const quick = args.includes('--quick');
const onlyWidth = option('--width');
const shots = option('--shots');
const chosen = sizes.filter(size => onlyWidth ? String(size.width) === onlyWidth : !quick || size.width === 390 || size.width === 1366);
/** Windows are opened at these widths only (all of them with --width): enough to cover phone and desktop. */
const dialogWidths = new Set(onlyWidth ? chosen.map(size => size.width) : [390, 1366]);

const problems: string[] = [];
let opened = 0;
const report = (where: string, issues: string[]) => { for (const issue of issues) problems.push(`[${where}] ${issue}`); };

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.woff2': 'font/woff2'
};

function serve(): Promise<{ server: Server; url: string }> {
  const server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://local').pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(site, path);
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      response.end(await readFile(file));
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    resolve({ server, url: `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/` });
  }));
}

async function go(page: Page, name: string) {
  // The sidebar is hidden on phones; its buttons still navigate.
  const found = await page.evaluate(`(() => {
    const button = [...document.querySelectorAll('nav[aria-label="Menu principal"] button')]
      .find(button => button.textContent.trim().startsWith(${JSON.stringify(name)}));
    button?.click();
    return Boolean(button);
  })()`);
  if (!found) throw new Error(`o menu sumiu ao abrir ${name}: a tela anterior travou o app`);
  await page.waitForTimeout(400);
  await page.evaluate('window.scrollTo(0, 0)');
}

async function audit(page: Page): Promise<string[]> {
  if (!await page.evaluate('typeof window.buzzyLayoutAudit === "function"')) await page.addScriptTag({ path: auditScript });
  return page.evaluate('window.buzzyLayoutAudit()');
}

async function open(browser: Browser, url: string, size: typeof sizes[number]) {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1,
    isMobile: Boolean(size.mobile), hasTouch: Boolean(size.mobile) });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('dialog', dialog => void dialog.accept());
  await page.goto(url);
  await page.getByRole('button', { name: 'Abrir demonstração' }).click();
  await page.getByRole('heading', { name: 'Início', exact: true }).waitFor();
  await go(page, 'Configurações');
  await page.locator('input[name=backup]').setInputFiles({ name: 'amostra.json', mimeType: 'application/json', buffer: Buffer.from(sampleBackup()) });
  await page.getByRole('button', { name: 'Restaurar dados' }).click();
  await page.getByText('Backup restaurado.').waitFor();
  return { context, page, errors };
}

async function screenshot(page: Page, name: string) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `${name.replace(/[^\wÀ-ú-]+/g, '_')}.png`), fullPage: true });
}

async function checkDialogs(page: Page, width: number, mobile: boolean, name: string) {
  await go(page, name);
  const labels: string[] = await page.evaluate(`[...new Set([...document.querySelectorAll('main button')]
    .filter(button => button.getClientRects().length)
    .map(button => (button.getAttribute('aria-label') || button.textContent).replace(/\\s+/g, ' ').trim())
    .filter(label => ${openers}.test(label))
    .map(label => label.replace(/ de .*$/, '')))]`);
  // Several cards share an opener (Editar for each roll): three of a kind are enough.
  const kinds = new Map<string, number>();
  const chosenLabels = labels.filter(label => {
    const kind = openers.exec(label)?.[1] ?? label;
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    return kinds.get(kind)! <= 3;
  });
  opened += chosenLabels.length;
  for (const label of chosenLabels) {
    await go(page, name);
    if (name === 'Encomendas' && mobile) {
      const stage = /Falhou/.test(label) ? 'printing' : /Receber|Pagamentos/.test(label) ? 'ready' : 'queued';
      await page.getByLabel('Etapa do quadro').selectOption(stage);
    }
    const button = page.locator('main button:visible').filter({ hasText: new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })
      .or(page.locator(`main button[aria-label^="${label}"]:visible`)).first();
    if (!await button.count()) continue;
    try {
      await button.click({ timeout: 3000 });
    } catch {
      report(`${width} ${name} › ${label}`, ['o botão não pôde ser clicado (algo está por cima dele)']);
      continue;
    }
    await page.waitForTimeout(400);
    report(`${width} ${name} › ${label}`, await audit(page));
    await screenshot(page, `${width}-${name}-${label}`);
    for (let open = await page.locator('dialog[open]').count(); open > 0; open--) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }
  }
}

/** Tapping an order card opens its details; deleting a payment there offers Desfazer, which brings it back. */
async function checkFlows(page: Page, width: number, mobile: boolean) {
  const where = `${width} fluxos`;
  await go(page, 'Encomendas');
  if (mobile) await page.getByLabel('Etapa do quadro').selectOption('printing');
  await page.locator('.order-card:visible').filter({ hasText: 'Pago em parte' }).first().locator('.order-open').click();
  const details = page.locator('dialog[open]');
  if (!await details.getByLabel('Status').count()) report(where, ['o cartão da encomenda não abriu os detalhes']);
  report(`${where} › detalhes da encomenda`, await audit(page));
  await details.getByRole('button', { name: 'Receber' }).click();
  const payments = page.locator('dialog[open] button[aria-label^="Excluir pagamento"]');
  const before = await payments.count();
  await payments.first().click();
  const toast = page.locator('.undo-toast');
  await toast.waitFor();
  report(`${where} › aviso Desfazer`, await audit(page));
  if (await payments.count() !== before - 1) report(where, ['o pagamento não foi excluído']);
  await toast.getByRole('button', { name: 'Desfazer' }).click();
  await page.waitForTimeout(300);
  if (await payments.count() !== before) report(where, ['Desfazer não trouxe o pagamento de volta']);
  for (let open = await page.locator('dialog[open]').count(); open > 0; open--) await page.keyboard.press('Escape');
}

/** Buying more of a color already registered: the rolls land on its card, even dated before the last weighing,
 * and Novo filamento with the same color points to that card instead of creating a second one. */
async function checkBuyFlow(page: Page, width: number) {
  const where = `${width} comprar filamento`;
  await go(page, 'Insumos');
  const card = (name: string) => page.locator('article.roll-card').filter({ has: page.locator(`[aria-label="Editar ${name}"]`) });
  const weight = async (name: string) => Number((await card(name).locator('.roll-weight strong').innerText()).replace(/\D/g, ''));
  const dialog = page.locator('dialog[open]').last();
  const save = () => dialog.getByRole('button', { name: /Salvar|Registrar/ }).last().click();
  const before = await weight('Preto PLA');
  await card('Preto PLA').getByRole('button', { name: 'Comprar' }).click();
  await dialog.getByLabel('Rolos', { exact: true }).fill('2');
  await dialog.getByLabel('Data da compra').fill('2026-12-05');
  if (!await dialog.locator('input[name=includedInCount]').count()) report(where, ['sem a opção "já estavam na balança" para data anterior à pesagem']);
  // A price typed the Brazilian way keeps its cents: 99,90 must not become 9990.
  const price = dialog.getByLabel('Valor de cada rolo (R$)');
  await price.fill('');
  await price.click();
  await page.keyboard.type('99,90');
  if (await price.inputValue() !== '99.90') report(where, [`valor digitado 99,90 ficou ${await price.inputValue()}`]);
  report(`${where} › compra`, await audit(page));
  await save();
  await page.waitForTimeout(400);
  if (await weight('Preto PLA') !== before + 2000) report(where, [`saldo ${await weight('Preto PLA')} g, esperado ${before + 2000} g`]);
  await page.getByRole('button', { name: 'Novo filamento' }).click();
  await dialog.getByLabel('Nome', { exact: true }).fill('PLA Rosa');
  const match = dialog.locator('.filament-match');
  if (!await match.count()) report(where, ['Novo filamento não avisou que a cor Rosa já existe']);
  report(`${where} › cor repetida`, await audit(page));
  const rosa = await weight('Rosa');
  await match.getByRole('button', { name: 'Registrar compra em Rosa' }).click();
  await save();
  await page.waitForTimeout(400);
  if (await weight('Rosa') !== rosa + 1000) report(where, [`Rosa ficou com ${await weight('Rosa')} g, esperado ${rosa + 1000} g`]);
  for (let open = await page.locator('dialog[open]').count(); open > 0; open--) await page.keyboard.press('Escape');
}

/** A new order for a customer with a waiting quote offers the quote; deleting the order puts it back with Desfazer. */
async function checkOrderFlow(page: Page, width: number, mobile: boolean) {
  const where = `${width} encomenda do orçamento`;
  await go(page, 'Encomendas');
  await page.getByRole('button', { name: /^Nova encomenda/ }).first().click();
  const dialog = page.locator('dialog[open]').last();
  await dialog.getByLabel('Cliente (opcional)').fill('ana paula');
  const offer = dialog.locator('.order-quote-match');
  if (!await offer.count()) return report(where, ['a Nova encomenda não mostrou o orçamento em aberto da cliente']);
  report(where, await audit(page));
  await offer.getByRole('button', { name: 'Usar este orçamento' }).first().click();
  await page.waitForTimeout(500);
  for (let open = await page.locator('dialog[open]').count(); open > 0; open--) await page.keyboard.press('Escape');
  // A quote without a catalog piece starts in Arquivo.
  if (mobile) await page.getByLabel('Etapa do quadro').selectOption('file');
  const cards = page.locator('.order-card:visible').filter({ hasText: 'Vaso espiral' });
  if (await cards.count() !== 1) return report(where, [`${await cards.count()} encomendas Vaso espiral depois de usar o orçamento`]);
  await cards.first().locator('.order-open').click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Editar' }).first().click();
  await page.locator('dialog[open]').last().getByRole('button', { name: 'Excluir encomenda' }).click();
  await page.locator('.undo-toast').waitFor();
  if (await cards.count() !== 0) report(where, ['a encomenda não foi excluída']);
  await page.locator('.undo-toast').getByRole('button', { name: 'Desfazer' }).click();
  await page.waitForTimeout(300);
  for (let open = await page.locator('dialog[open]').count(); open > 0; open--) await page.keyboard.press('Escape');
  if (await cards.count() !== 1) report(where, ['Desfazer não trouxe a encomenda de volta']);
}

/** The next step sits on the card: a finished print goes to Pronta in one tap, without opening the order. */
async function checkNextStep(page: Page, width: number, mobile: boolean) {
  const where = `${width} próximo passo`;
  await go(page, 'Encomendas');
  if (mobile) await page.getByLabel('Etapa do quadro').selectOption('printing');
  const card = page.locator('.orders-printing .order-card').first();
  const name = await card.getAttribute('aria-label');
  await card.getByRole('button', { name: 'Impressão pronta' }).click();
  await page.waitForTimeout(400);
  if (mobile) await page.getByLabel('Etapa do quadro').selectOption('ready');
  const ready = page.locator('.orders-ready .order-card').filter({ has: page.locator(`[aria-label="Ver detalhes de ${name}"]`) });
  if (!await ready.count()) return report(where, [`${name} não foi para Pronta`]);
  if (!await ready.getByRole('button', { name: 'Marcar como entregue' }).count()) report(where, ['o cartão pronto não oferece Marcar como entregue']);
  report(where, await audit(page));
}

/** Opening a notice clears its page's number, and the order it opened does not open again on the next visit. */
async function checkNotices(page: Page, width: number) {
  const where = `${width} avisos`;
  const badge = () => page.evaluate(`(() => {
    const button = [...document.querySelectorAll('nav[aria-label="Menu principal"] button')]
      .find(button => button.textContent.trim().startsWith('Encomendas'));
    return button?.querySelector('.nav-badge')?.textContent ?? '';
  })()`) as Promise<string>;
  await go(page, 'Início');
  if (!await badge()) return report(where, ['a amostra deveria ter avisos novos em Encomendas']);
  await page.locator('.attention-item').filter({ hasText: 'Encomenda atrasada' }).first().click();
  await page.waitForTimeout(500);
  const left = await badge();
  if (left) report(where, [`depois de abrir um aviso, Encomendas ainda mostra ${left}`]);
  await page.locator('dialog[open]').getByRole('button', { name: 'Fechar' }).first().click();
  await go(page, 'Início');
  await go(page, 'Encomendas');
  if (await page.locator('dialog[open]').count()) report(where, ['a encomenda aberta pelo aviso abriu de novo ao voltar a Encomendas']);
  report(where, await audit(page));
}

/** A product seen in the market gets a score and a profit per hour once its data and a price are in. */
async function checkMarket(page: Page, width: number) {
  const where = `${width} mercado`;
  await go(page, 'Mercado');
  await page.getByRole('button', { name: 'Novo produto' }).click();
  const dialog = page.locator('dialog[open]').last();
  await dialog.getByLabel('Produto', { exact: true }).fill('Porta-chaves de parede');
  await dialog.getByLabel('Peso no fatiador (g)').fill('20');
  await dialog.getByLabel('Minutos', { exact: true }).fill('45');
  await dialog.getByLabel('Procura', { exact: true }).selectOption('very-high');
  await dialog.getByLabel('Anúncios concorrentes').fill('3');
  await dialog.getByLabel('Produção', { exact: true }).selectOption('easy');
  await dialog.getByLabel('Licença do modelo').selectOption('own');
  await dialog.getByRole('button', { name: 'Salvar produto' }).click();
  await dialog.getByText('Registre um preço').waitFor();
  const price = dialog.getByLabel('Preço (R$)');
  await price.click();
  await page.keyboard.type('39,90');
  await dialog.getByLabel('Vendedor (opcional)').fill('Loja Exemplo');
  await dialog.getByRole('button', { name: 'Registrar preço' }).click();
  await dialog.getByText('Boa oportunidade').waitFor();
  report(where, await audit(page));
  await screenshot(page, `${width}-Mercado-fluxo`);
  await dialog.getByRole('button', { name: /^Excluir preço/ }).click();
  await dialog.getByText('Registre um preço').waitFor();
  await page.locator('.undo-toast').getByRole('button', { name: 'Desfazer' }).click();
  await dialog.getByText('Boa oportunidade').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Importar preços' }).click();
  await dialog.getByLabel('Arquivo CSV').setInputFiles({ name: 'precos.csv', mimeType: 'text/csv',
    buffer: Buffer.from('produto;fonte;preco\nPorta-chaves de parede;Shopee;35,00\nProduto importado;ML;abc\nProduto importado;ML;20') });
  await dialog.getByText('2 preços novos, 1 produto novo').waitFor();
  report(`${where} › importar`, await audit(page));
  await dialog.getByRole('button', { name: 'Importar', exact: true }).click();
  await page.locator('.market-card').filter({ hasText: 'Produto importado' }).waitFor();
}

async function main() {
  try { await stat(join(site, 'index.html')); } catch { throw new Error('Rode npm run build antes: a pasta out/ não existe.'); }
  const { server, url } = await serve();
  const browser = await chromium.launch();
  try {
    for (const size of chosen) {
      const started = Date.now();
      const { context, page, errors } = await open(browser, url, size);
      try {
        if (dialogWidths.has(size.width)) await checkNotices(page, size.width)
          .catch((error: Error) => report(`${size.width} avisos`, [error.message.split('\n')[0]]));
        for (const name of pages) {
          await go(page, name);
          report(`${size.width} ${name}`, await audit(page));
          await screenshot(page, `${size.width}-${name}`);
          for (const view of pageViews[name] ?? []) {
            const tab = page.locator('.orders-views button').filter({ hasText: new RegExp(`^\\s*${view}`) });
            if (!await tab.count()) { report(`${size.width} ${name}`, [`sem a aba ${view}`]); continue; }
            await tab.click();
            await page.waitForTimeout(200);
            report(`${size.width} ${name} › ${view}`, await audit(page));
            await screenshot(page, `${size.width}-${name}-${view}`);
          }
        }
        if (dialogWidths.has(size.width)) {
          for (const name of pages) await checkDialogs(page, size.width, Boolean(size.mobile), name);
          await checkFlows(page, size.width, Boolean(size.mobile))
            .catch((error: Error) => report(`${size.width} fluxos`, [error.message.split('\n')[0]]));
          await checkOrderFlow(page, size.width, Boolean(size.mobile))
            .catch((error: Error) => report(`${size.width} encomenda do orçamento`, [error.message.split('\n')[0]]));
          await checkBuyFlow(page, size.width)
            .catch((error: Error) => report(`${size.width} comprar filamento`, [error.message.split('\n')[0]]));
          await checkMarket(page, size.width)
            .catch((error: Error) => report(`${size.width} mercado`, [error.message.split('\n')[0]]));
          await checkNextStep(page, size.width, Boolean(size.mobile))
            .catch((error: Error) => report(`${size.width} próximo passo`, [error.message.split('\n')[0]]));
        }
      } catch (error) {
        // A crash in a screen takes the whole app down: say so instead of failing on the next click.
        report(`${size.width} o app parou de responder`, [(error as Error).message.split('\n')[0]]);
      }
      report(`${size.width} erros`, errors);
      console.log(`${size.width}px: ${pages.length} páginas${dialogWidths.has(size.width) ? `, ${opened} janelas` : ''} em ${((Date.now() - started) / 1000).toFixed(1)} s`);
      opened = 0;
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (problems.length) {
    console.error(`\n${problems.length} problema(s) de layout:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log('\nNenhum problema de layout encontrado.');
}

main().catch(error => { console.error(error); process.exit(1); });
