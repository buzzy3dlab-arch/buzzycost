# Buzzy Cost | Buzzy 3D Lab

**Ideas in Motion**

Gestão e precificação de produtos de impressão 3D, em português brasileiro. O dashboard consolida as vendas registradas e permite filtrar por período. O catálogo pode ser filtrado por nome e canal. Cada consulta salva automaticamente o preço, o custo e as taxas no catálogo. Recalcular com o mesmo nome, canal e quantidade atualiza a cotação anterior e conserva a foto. Para registrar uma venda a partir do catálogo, revise os valores preenchidos para o lote antes de salvar.

A Calculadora é a tela inicial. A seção de vendas fica no menu completo, em **Mais** no celular.

## Configuração local

1. Instale Node.js 22.12+ e execute `npm ci`.
2. Copie `.env.example` para `.env.local` e preencha `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` com a chave pública `sb_publishable_…` do projeto. Use `NEXT_PUBLIC_SUPABASE_URL` para informar a URL do projeto.
3. Aplique a migração em `supabase/migrations/` pelo Supabase CLI ou SQL Editor. A primeira migração atualiza a tabela inicial `buzzy_data` do projeto Buzzy Cost, acrescentando a revisão e mantendo os registros existentes. A segunda cria uma tabela separada para as fotos. Em outras instalações com uma tabela homônima, confira o esquema e as políticas antes de aplicar.
4. Habilite o provedor de e-mail no Supabase Auth e crie ou convide os usuários autorizados pelo painel do Supabase.
5. Execute `npm run dev`. Quando a configuração pública está ausente, a tela oferece uma demonstração em memória. Exporte um backup para conservar os dados da demonstração.

## Vercel

Importe o repositório como projeto Next.js e configure as duas variáveis públicas nos ambientes aplicáveis antes de iniciar o build. `npm run build` gera a exportação estática em `out`. Para prévias sem acesso aos dados de produção, use um projeto Supabase separado ou mantenha as duas variáveis vazias. Use exclusivamente a chave publicável no frontend. Nunca coloque chaves `sb_secret_…` ou `service_role` em variáveis `NEXT_PUBLIC_*`.

A tabela armazena um documento JSON por usuário. As políticas de RLS restringem leitura, inserção e atualização ao titular autenticado. O campo `revision` detecta edição concorrente e a tela permite recarregar antes de tentar salvar novamente. O JSON exportado contém os dados comerciais da conta e deve ser guardado em local privado. A restauração valida o formato e substitui a base após confirmação. Os CSVs usam ponto e vírgula e vírgula decimal.

## Instalação como app

No Windows, abra o endereço privado no Edge ou Chrome. Use **Configurações → Instalar app** quando o navegador oferecer esse botão. No Edge, também é possível usar o menu **⋯ → Mais ferramentas → Aplicativos → Instalar este site como um aplicativo**. No Chrome, use **⋮ → Transmitir, salvar e compartilhar → Instalar esta página como um app**.

No iPhone, abra o endereço privado no Safari, toque em Compartilhar e selecione Adicionar à Tela de Início. Ative Abrir como App da Web se a opção aparecer. A versão instalada usa a mesma conta e os mesmos dados. O app precisa de internet para autenticar e acessar a base. No modo instalado, os arquivos exportados podem ser enviados para Arquivos por meio do compartilhamento do iOS.

## Fotos do catálogo e filamento

O botão **Foto** abre a imagem sob demanda. É possível escolher, trocar ou remover uma foto por cotação. As fotos são compactadas no aparelho e salvas na tabela privada `buzzy_product_photos`. O backup JSON guarda os identificadores. Ao restaurar na mesma conta, a cotação recupera a foto já salva nesse identificador. O arquivo JSON não carrega as imagens.

Selecione PLA (R$ 130/kg), PETG (R$ 100/kg) ou Outro para informar o valor por kg. A escolha fica salva na cotação e vale para todas as cores do lote. Inclua o peso das peças, suportes e purga. Os cadastros de filamento e os movimentos antigos continuam no backup para preservar os registros históricos.

## Cotação rápida

Informe o peso total, o tempo em horas e minutos e o canal. O lote precisa ter pelo menos um minuto de impressão. A calculadora mostra na hora o custo de produção, o preço ideal e o preço de negociação por peça. Por padrão, a margem fica em pelo menos 40% a partir do preço de negociação, incluindo as taxas do canal e seu arredondamento. Ajuste esse percentual em **Configurações**. Use **Mais opções** para mudar a quantidade ou incluir mão de obra, embalagem, outros custos, desconto ou material extra.

Em **Configurações**, informe a embalagem e o acabamento padrão por peça. Os padrões começam em zero e entram nas novas cotações após configurar. Você pode ajustar esses dois valores em **Mais opções**. As cotações já salvas com dados de impressão recuperam os próprios custos.

O preço ideal e o preço de negociação mostram o lucro estimado em reais. O **lucro por hora de impressão** divide o lucro do lote pelo tempo de impressão, descontados os custos e as taxas. Ele aparece no resultado, na simulação de oferta e no catálogo quando a cotação tem um tempo maior que zero. Use **Simular oferta** para conferir lucro e margem no preço final oferecido pelo cliente. **Comparar canais** mostra o preço ideal de Venda direta e Nuvemshop e o lucro se cobrar o mesmo valor nos dois. A comparação usa a oferta preenchida ou o preço ideal da cotação atual.

Use **Copiar preço** para levar o valor por peça para a loja. Com desconto previsto, o botão copia o preço de tabela. Para guardar a cotação, informe o nome da peça e use **Salvar no catálogo**.

Use **Copiar orçamento** na calculadora ou no catálogo para obter uma mensagem com nome da peça, quantidade, preço final por peça e total. Na calculadora, informe primeiro o nome da peça. Se houver desconto previsto, o orçamento usa o valor final. Em **Simular oferta**, use **Copiar orçamento da oferta** para mandar um orçamento com o preço digitado nessa simulação.

As novas cotações guardam os dados da impressão. Em **Catálogo**, use **Recalcular** para abrir a calculadora preenchida. Cotações anteriores recuperam os dados disponíveis, como o nome, a quantidade e o canal quando reconhecido. Informe o peso e o tempo uma vez para guardar a cotação completa.

Em **Catálogo → Revisar preços**, compare o preço salvo com o ideal calculado com os custos de impressão e as taxas atuais. A revisão preserva a meta e os custos específicos da cotação, com opção de aplicar a embalagem e o acabamento padrão quando configurados. A margem no preço salvo é comparada com a margem de negociação atual. Use **Recalcular** para levar os dados da revisão à calculadora e salvar se quiser atualizar o catálogo.

## Nuvemshop

Em **Canais de venda → Nuvemshop**, consulte as taxas base de cartão, Pix e boleto, e configure o plano da loja e o prazo do cartão para novas cotações. O cartão começa com a referência do plano Começo em 30 dias.

Na Calculadora, escolha **Venda direta** ou **Nuvemshop** em **Onde vai vender?**. A opção Nuvemshop usa cartão por padrão. Em **Mais opções**, também é possível escolher Pix ou boleto. Abra **Plano da loja e taxas** para informar uma taxa extra de parcelamento quando a loja arcar com esse custo. Alterações no plano e no prazo feitas na calculadora também são salvas ao guardar uma cotação Nuvemshop.

Nos planos Essencial, Impulso e Escala, a opção de outro provedor soma o percentual da Nuvemshop às taxas que você informar. A tarifa fixa é cobrada uma vez por pedido. A cobrança de saque é por transferência e pode ser rateada em **Outros custos do lote**. As referências oficiais ficam disponíveis no formulário.

## Premissas e cálculo

- Creality Hi a R$ 3.000, PLA a R$ 130/kg, energia a R$ 1/kWh, margem padrão ajustável de 55% e perfil Pessoa física.
- A potência média inicial de 150 W e a vida útil de 5.000 h são estimativas editáveis. Substitua pelos parâmetros da sua operação.
- O canal Venda direta começa com taxas de R$ 0 e 0% **não confirmadas**. A taxa fixa é aplicada uma vez por lote vendido, e a taxa percentual incide sobre a receita com desconto. Confirme as regras de cada canal antes de salvar uma cotação comercial. O perfil Pessoa física ou jurídica é cadastral. Encargos conhecidos podem ser incluídos na taxa ou nos custos do lote.
- Material soma peças, suportes e purga de cada cor, em gramas. Energia usa potência média em kW × horas × tarifa. Depreciação usa valor de aquisição ÷ vida útil × horas. A reserva incide sobre material, energia e depreciação. Mão de obra e outros custos são lançados por lote, e a embalagem, por unidade.
- Para margem, o preço-base do lote é `(custo + tarifa fixa) / (1 − taxa percentual − margem)`. Para markup, é `(custo × (1 + markup) + tarifa fixa) / (1 − taxa percentual)`. O preço de tabela antecipa o desconto. O valor final é arredondado para cima por unidade, com ajuste quando o arredondamento da taxa reduzir a meta. Markup e margem efetivos são calculados após o desconto e as taxas.

## Verificação

`npm test` cobre custos, margem, markup, purga, desconto, arredondamento, entradas inválidas, formato do backup, exportação CSV, saldo de estoque e consolidação financeira. Use `npm run typecheck` para verificar os tipos e `npm run build` para validar a versão de produção.
