# Buzzy Cost | Buzzy 3D Lab

**Ideas in Motion**

Gestão e precificação de produtos de impressão 3D, em português brasileiro. O catálogo pode ser filtrado por nome, canal e situação do preço. Use **Recalcular** no catálogo para abrir uma cotação e **Atualizar no catálogo** para guardar as mudanças na peça selecionada, preservando a foto. Use **Mais ações → Salvar como nova peça** para criar uma versão separada. A busca e os filtros são preservados ao voltar ao catálogo.

O Buzzy Cost abre em **Início**, que mostra o que pede ação agora e os avisos prioritários. No celular, a barra inferior dá acesso a **Início**, **Calculadora**, **Encomendas** e **Catálogo**. Abra **Mais → Vendas** para registrar vendas e consultar o financeiro.

## Primeiros passos

Enquanto a conta não está configurada, a Calculadora mostra **Primeiros passos** abaixo dos campos da cotação: conferir a impressora (preço, potência e desmarcar a estimativa), confirmar as taxas da venda direta, cadastrar a chave Pix e fazer a primeira cotação. Cada passo tem um botão que leva à tela certa e é marcado sozinho quando concluído. O quadro some ao terminar ou ao tocar em **Ocultar**.

## Insumos

A tela **Insumos** tem duas abas: **Filamentos**, contados em gramas, e **Outros insumos** (argolas, ímãs, embalagens), contados por unidade. Cada item aparece num cartão com o saldo, o custo e um aviso de **Acabando** quando fica abaixo do mínimo. A lista de compras de cada aba aparece logo abaixo dela. Itens arquivados ficam recolhidos no fim da aba.

Valores, pesos e quantidades podem ser digitados com vírgula, como no Brasil: 99,90 vira 99.90 no campo (antes o navegador apagava a vírgula e o valor virava 9990). Colar "R$ 1.234,56" também funciona. Na Calculadora e na conferência de lucro, a lista de filamentos segue a mesma ordem da tela Insumos (PLA, PETG, outro, cada tipo em ordem alfabética) e mostra quanto tem de cada cor.

Para tirar um filamento, abra o lápis (**Editar**): **Arquivar filamento** guarda o histórico e some das listas (comprar de novo reativa); **Excluir filamento** apaga tudo, com **Desfazer** por alguns segundos. Antes de excluir, o app avisa quantas peças do Catálogo e encomendas em aberto usam aquela cor e quanto ainda há em estoque, e sugere arquivar.

Em **Outros insumos → Novo insumo**, informe o nome do item, a quantidade comprada e o valor total pago. O custo unitário é o valor pago dividido pela quantidade. Use **Comprar** quando comprar o mesmo item novamente. O cadastro conserva o histórico e usa a compra mais recente como referência para novos usos.

Use o lápis no cartão do insumo para mudar o nome, o estoque mínimo e corrigir a quantidade, o valor e a data da **Última compra**. Na mesma tela, **Arquivar insumo** tira o item da Calculadora e da lista de compras sem perder o histórico, e **Excluir insumo** apaga o item com todo o histórico, avisando antes se alguma cotação ou encomenda em aberto o usa. Em **Histórico → Corrigir** (na linha da compra), é possível excluir uma compra lançada por engano enquanto nenhuma contagem de estoque a incluir.

Para auditar o estoque, marque **Mostrar só os sem contagem física** e use **Contar** em cada item. Informe quantas unidades encontrou, inclusive zero, e registre um motivo se precisar. O histórico guarda o saldo anterior e a quantidade contada. Compras posteriores entram no saldo. Em uma compra registrada na data da última contagem, marque **Esta compra já estava incluída na última contagem** quando as unidades já estiverem no saldo físico. Para registrar consumo, atualize a quantidade restante em **Contar**. O relógio no cartão abre o histórico de compras, baixas e contagens.

Na Calculadora, abra **Insumos** e informe quanto usa **por peça** ou **por lote**. O valor entra no custo de produção e na precificação. Ao salvar uma cotação, o custo de cada insumo fica registrado. Use **Recalcular → Insumos → Usar custo da última compra** para atualizar essa referência quando precisar. Os insumos também aparecem na conferência de lucro da encomenda vinculada.

## Orçamentos profissionais

Use **Mais ações → Orçamento com PDF e ajustes** na Calculadora ou **Gerar orçamento** no Catálogo. Confira o cliente, a descrição, a entrega prevista e a validade. Ajuste o **Valor final do orçamento** para registrar um preço negociado e confira o lucro estimado antes de salvar. O PDF mostra o valor final e reaproveita a foto disponível da peça quando a proposta está vinculada ao Catálogo. O custo e o preço de venda por peça aparecem no Catálogo interno.

Em **Orçamentos**, abra a proposta para baixar o PDF ou compartilhá-lo em aparelhos compatíveis. Quando o cliente responder que aprovou, use **Registrar aprovação**. O sistema cria uma única encomenda com o cliente, a quantidade, o prazo e o valor total. O orçamento e a encomenda ficam no backup da conta. A encomenda começa em **A produzir** quando o orçamento veio de uma peça do Catálogo e em **Arquivo** quando a peça ainda precisa ser modelada ou fatiada. Se você já criou a encomenda à mão em Encomendas, não use Registrar aprovação (criaria outra): escolha a encomenda em **Encomenda de ...** e toque em **Ligar à encomenda**; o orçamento fica aprovado. Orçamentos sem resposta 7 dias depois da validade passam a **Não aprovado**: saem dos lembretes e de Precisa de atenção. A lista abre em **Em aberto**, com os botões **Aprovados**, **Não aprovados** e **Todos**. Se o cliente voltar depois, abra o orçamento e use Registrar aprovação. **Excluir orçamento** apaga a proposta (com **Desfazer** por alguns segundos); se ela já virou encomenda, a encomenda continua.

### Orçamento rápido

Na Calculadora, depois de informar peso e tempo, preencha o nome da peça e o **Cliente** e toque em **Enviar orçamento no WhatsApp**. O orçamento é salvo com número, entrega e validade padrão e a conversa abre com a mensagem pronta (com o sinal e a chave Pix, se cadastrados). Use **Ver orçamento e PDF** para baixar o PDF quando o cliente pedir. O prazo de entrega e a validade padrão ficam em **Configurações → Atendimento e pagamentos** (7 dias cada, se não forem alterados).

### Orçamento com várias peças

Para cotar mais de uma peça para o mesmo cliente, calcule a primeira, dê o nome e toque em **Adicionar outra peça ao orçamento**. A calculadora limpa os campos para a próxima peça e o quadro **Orçamento com N peças** guarda as anteriores (dá para tirar uma peça ou **Esvaziar**). A cotação aberta entra junto ao enviar. **Enviar orçamento no WhatsApp** manda a lista de peças com o total, **Criar encomenda** cria uma encomenda única com todas as peças, e o PDF mostra uma tabela com quantidade e valor de cada uma. Desconto no valor final é dividido entre as peças.

## Encomendas

Use **Encomendas → Nova encomenda** e escolha a **Peça do catálogo** logo no topo (ou digite uma peça avulsa), ou use **Catálogo → Mais ações → Criar encomenda** para aproveitar nome, foto e preço da peça. Uma peça escolhida do catálogo ocupa a linha vazia, sem sobrar linha em branco para apagar. O valor total confirmado fica registrado na encomenda. A foto aparece no cartão enquanto está vinculada à peça no catálogo. Ao escolher um cliente que tem orçamento aguardando resposta, a Nova encomenda mostra esses orçamentos com **Usar este orçamento**: a encomenda sai do orçamento (peças, valor e prazo) e ele fica aprovado, sem duplicar. Para apagar uma encomenda feita por engano ou cancelada, abra **Editar** e use **Excluir encomenda** (com **Desfazer** por alguns segundos): o filamento e os insumos descontados voltam ao estoque, as peças prontas reservadas voltam à pronta-entrega, a venda sai de Vendas se ela já tinha sido entregue, os pagamentos registrados nela são apagados e o orçamento de origem volta a aguardar aprovação. Filamento perdido em falha de impressão continua fora do estoque.

Uma encomenda pode ter várias peças: use **Adicionar peça** ou **Adicionar do catálogo** no formulário. Em **Detalhes**, anote cor, tamanho, nome a gravar e acabamento; em **Link do arquivo**, cole o endereço do Drive, Printables ou foto de referência. Os detalhes da encomenda mostram as peças, as observações e o botão **Abrir arquivo**. A descrição do orçamento aprovado vira os detalhes da encomenda.

A tela abre no **Quadro**; as abas **Fila** e **Semana** ao lado mostram a fila de impressão e as entregas da semana, com o número de encomendas em risco de atraso e atrasadas. Logo abaixo das abas, uma linha resume as horas na fila, a data de conclusão e os atrasos. O cartão no quadro é curto: nome, cliente, valor, situação do pagamento, prazo e as etiquetas que pedem atenção (**Atrasada**, **Faltam insumos**, **Risco de atraso**, **Prazo a confirmar**, falhas e o progresso do checklist). O próximo passo aparece no próprio cartão, em um toque e sem abrir a encomenda: **Arquivo pronto · mover para A produzir**, **Iniciar impressão** (A produzir), **Impressão pronta** (Em produção), **Avisar cliente que está pronto** e **Marcar como entregue** (Pronta) e **Receber R$ X** (entregue com saldo). Toque no cartão para abrir os **detalhes**: peças, observações, link do arquivo, rolos, previsão, checklist, status, **Iniciar impressão**, **Receber**, **Mensagens**, **Falhou**, **Editar** e **Conferir lucro**. Os atalhos de outras telas (**Ver encomenda**, pendências, agenda) abrem os detalhes direto; depois de criar uma encomenda, o quadro só destaca o cartão novo.

Passe pelos estados **Arquivo**, **A produzir**, **Em produção**, **Pronta** e **Entregue**. No computador, arraste o cartão ou escolha o status nos detalhes. No celular, escolha a etapa que quer ver no quadro e mude o status nos detalhes da encomenda. Os prazos usam o calendário de São Paulo e sinalizam as encomendas em atraso ou que vencem hoje. As encomendas fazem parte do backup da conta.

Use **Conferir lucro** nos detalhes da encomenda para comparar o valor combinado com o custo de produção e as taxas da venda. O formulário sugere os dados da cotação para peças vinculadas. Em uma encomenda avulsa, informe o peso, o tempo e o canal da venda na própria conferência. Como na Calculadora, cada cor tem o seu peso e o seu rolo (**Outra cor**), e o custo usa o valor de cada rolo. As falhas registradas em **Falhou** aparecem à parte, em **Perdas com falhas**, e já descontam do lucro. Ajuste os outros custos quando necessário. O lucro conferido aparece nos detalhes e entra no backup da conta.

Em encomendas com várias peças, **Conferir lucro** mostra o lucro do pedido inteiro no topo e um campo **Peça a conferir**: confira uma peça de cada vez (peso, cores, tempo e custos daquela peça). Ao salvar, a janela passa para a próxima peça sem conferência. As taxas percentuais são calculadas sobre o total do pedido e a tarifa fixa do canal entra uma vez só, tanto no orçamento quanto na venda. O canal e o pagamento escolhidos na Calculadora valem para o orçamento inteiro. Quando todas as peças estão conferidas, os detalhes mostram **Lucro conferido**; peças sem cotação nem conferência aparecem em **Ainda sem custo**.

### Checklist, pagamentos e mensagens

Os detalhes da encomenda têm um checklist: **Arquivo pronto**, **Fatiado**, **Impresso**, **Acabamento** e **Embalado**. Quando uma encomenda em Arquivo tem o arquivo pronto e fatiado, aparece **Arquivo pronto · mover para A produzir**.

Use **Receber** para registrar o sinal e o restante, com a forma de pagamento (Pix, dinheiro, cartão, transferência) e a data. O botão sugere o sinal definido em Configurações (50% se não for alterado) e o valor que falta. O cartão mostra **A receber**, **Pago em parte** ou **Pago**. Ao marcar como Entregue uma encomenda com saldo, o sistema confirma e ela fica nas pendências como **A receber**. Encomendas entregues antes desta função contam como pagas.

**Mensagens** abre modelos prontos para cada etapa: pedido confirmado (com o sinal e a chave Pix), arquivo aprovado, em produção, pedido pronto (com o saldo), obrigado pela compra, pedido de avaliação e lembrete de pagamento. O modelo da etapa atual vem primeiro, o texto pode ser editado e o envio abre o WhatsApp do cliente cadastrado. Cadastre a chave Pix em **Configurações → Atendimento e pagamentos**.

## Vendas automáticas, estoque e fila

Ao mover uma encomenda para **Entregue**, a venda entra em **Vendas** com o valor combinado. O custo e as taxas vêm da conferência de lucro. Sem conferência, vêm da cotação da peça e a venda aparece como **Custo estimado**. Salvar a conferência depois atualiza a venda. Voltar a encomenda para outra etapa retira a venda.

Ao entrar em **Em produção**, a encomenda dá baixa nos insumos da cotação, ajustados à quantidade. Com a conferência de lucro, a baixa usa o consumo informado nela. Voltar para **A produzir** devolve os insumos ao estoque. O histórico do insumo mostra cada baixa. Uma contagem física cobre as baixas anteriores. Em **Editar nome e mínimo**, informe o estoque mínimo: os itens abaixo dele entram na **Lista de compras**, que pode ser copiada.

Em **Vendas → Registrar venda**, ao preencher pelo Catálogo uma peça cotada com insumos, a venda também dá baixa no estoque. A tela mostra quanto sai de cada insumo e quanto sobra. Desmarque **Dar baixa nos insumos desta venda** se as peças já estavam prontas e os insumos já tinham sido descontados. Excluir a venda devolve os insumos. A venda criada por uma encomenda entregue não desconta de novo, porque a baixa já aconteceu na produção.

### Filamento

Em **Insumos → Filamentos → Novo filamento**, cadastre cada cor com o nome (ex.: PLA Preto Voolt), o tipo, a cor, o peso de filamento do rolo cheio (1.000 g por padrão) e o valor pago pelo rolo. Em **Como está o rolo?**:

- **Lacrado**: informe quantos rolos fechados iguais você tem.
- **Já aberto**: pese o rolo inteiro na balança, com o carretel, e informe o peso do **carretel vazio** (200 g por padrão; carretel de plástico costuma pesar de 180 a 250 g, de papelão cerca de 140 g). O sistema mostra quanto filamento sobrou e guarda esse saldo. O custo por grama continua sendo o do rolo cheio. Com vários rolos abertos da mesma cor, toque em **Outro rolo aberto desta cor** e pese cada um no seu campo; o sistema desconta um carretel de cada rolo e soma tudo. Se também tiver rolos fechados dessa cor, informe em **Rolos lacrados desta cor**. Todos entram num só cartão, com o valor de cada rolo.

Com 6 ou mais itens, o campo **Buscar cor** (ou **Buscar insumo**, na outra aba) filtra os cartões pelo nome e pelo tipo: "preto" mostra todas as cores pretas, "velvet" todas as Velvet e "preto petg" só o PETG Preto. Os filamentos aparecem separados por tipo (**PLA**, **PETG** e **Outro**), cada bloco com quantos filamentos tem, o total em kg e quantos estão acabando, em ordem alfabética. Com mais de um tipo cadastrado, os botões **Todos / PLA / PETG** no topo mostram só o tipo escolhido. Cada cartão mostra a cor, o saldo em gramas com a barra do rolo, o custo por kg e quando foi pesado pela última vez. **Pesar** atualiza o saldo pela balança: com mais de um rolo da mesma cor, aparece um campo para cada rolo (dá para adicionar ou tirar campos; o rolo que acabou não entra). **O rolo acabou** zera o saldo. **Comprar** registra novos rolos pelo número de rolos, peso e valor de cada um, no mesmo cartão: o saldo soma os rolos, o custo por kg passa a ser o da compra nova e o aviso de acabando some. A compra entra no saldo mesmo com data anterior à última pesagem (ex.: rolos que chegaram antes, mas foram registrados depois); se esses rolos já estavam na balança, marque **Estes rolos já estavam na balança na pesagem de ...** para não contar duas vezes. O cartão mostra **+X g comprados depois** da pesagem. Comprar um filamento arquivado o reativa. Em **Novo filamento**, se o nome digitado for de uma cor que já existe (mesmo nome, ou as mesmas palavras do mesmo tipo, como "PLA Preto Voolt" e "Preto Voolt"), aparece o aviso com **Registrar compra em ...**, que abre a compra já com os rolos, o valor e a data digitados; com **Já aberto**, o botão é **Pesar ...**. Outra marca ou tom pode ser cadastrado separado. No topo da aba aparecem o total em kg, o número de filamentos e quanto foi pago pelo que sobrou. O aviso de acabando começa abaixo de 300 g e pode ser mudado no lápis do cartão, junto com o peso do carretel. Se digitou algo errado no cadastro, abra o lápis: em **Última compra** dá para corrigir o valor de cada rolo, o peso, o número de rolos e a data, e o custo por kg é recalculado. Para corrigir quanto sobrou no rolo, use **Pesar**. Fluxo recomendado para a baixa automática: na Calculadora, informe o peso de cada cor com o rolo usado, o tempo e os insumos e salve no Catálogo (salvar não mexe no estoque). Em **Encomendas → Nova encomenda → Adicionar do catálogo**, escolha a peça e salve. Ao colocar a encomenda **Em produção**, o sistema desconta as gramas de cada cor do seu rolo (proporcional à quantidade) e os insumos da cotação; o cartão mostra **Filamento: PLA Branco + PLA Preto**. Voltar a encomenda para A produzir devolve tudo ao estoque. Em **Filamento (baixa no estoque)** na encomenda, a opção padrão é **Do catálogo**; escolher outro rolo troca só a cor principal (útil quando o cliente pede a peça em outra cor) e **Não descontar filamento** não tira nada. Cotações sem rolo escolhido usam o rolo do mesmo tipo quando só existe um. Com várias cores do mesmo tipo, o sistema não adivinha: ao iniciar a impressão, pergunta **Qual filamento?** e mostra as cores com o estoque de cada uma (ou **Não descontar filamento**). Enquanto a cor não é escolhida, a encomenda não reserva filamento, então não aparece "faltam insumos" por causa de uma cor que ela não usa. Escolher ou trocar o rolo de uma encomenda já em produção devolve o filamento ao rolo anterior e desconta do novo. A baixa de uma encomenda só muda quando muda o que é produzido (etapa, rolo, quantidade, peças ou conferência de lucro): registrar pagamento, prazo, cliente ou detalhes não mexe no estoque, e arquivar um rolo que acabou não devolve as gramas que ele já deu às encomendas. Em **Registrar venda**, peças do Catálogo têm o campo **Filamento usado**. Quando o rolo fica abaixo do mínimo, ele aparece em **Precisa de atenção** e na **Lista de compras**. A lista de compras sugere quantos rolos comprar.

A **Fila de impressão** (aba **Fila** em Encomendas) soma o tempo das encomendas em aberto e prevê a conclusão de cada uma, considerando as impressoras ativas e as horas de impressão por dia definidas em Configurações. Encomendas que terminariam depois do prazo aparecem com **Risco de atraso**. As encomendas em Arquivo também entram na conta. Se uma encomenda com várias peças tem alguma peça sem tempo de impressão, a previsão vira **Previsão a partir de** com a etiqueta **Prazo a confirmar**, e os detalhes da encomenda ganham o atalho **Informar o tempo de …**, que abre a conferência direto naquela peça.

**Entregas da semana** (aba **Semana**) mostra as encomendas em aberto por dia (hoje, amanhã e os próximos dias), as atrasadas e quantas ficam para depois. Toque em uma encomenda para abri-la.

Logo abaixo, **Próximas impressões** mostra o que colocar na impressora agora: as encomendas em A produzir pela ordem do prazo, com o tempo, o cliente e os avisos de atraso ou falta de insumos. **Iniciar impressão** move a encomenda para Em produção e dá baixa nos insumos.

### Falhas de impressão

Quando uma impressão dá errado, toque em **Falhou** nos detalhes da encomenda em produção. Informe quantos gramas foram perdidos em cada rolo (o peso que o fatiador mostrava até a falha ou o peso da peça perdida), o tempo perdido e o que aconteceu. O filamento sai do estoque, o custo da perda entra na encomenda (lucro estimado, conferência e venda) e o tempo conta nas horas da impressora para a manutenção. O cartão mostra quantas falhas houve e os detalhes listam cada uma; tocar nelas permite excluir uma falha lançada por engano, devolvendo o filamento. Voltar a encomenda para A produzir não devolve o que foi perdido.

### Peças prontas (pronta-entrega)

No Catálogo, em **Mais ações → Peças prontas**, registre um lote impresso para ter a pronta-entrega. O filamento e os insumos saem do estoque na hora e as horas contam na impressora. O catálogo mostra quantas peças prontas cada peça tem. Cada peça do catálogo mostra o canal, o tamanho do lote (quando imprime mais de uma por vez), o preço e o custo por peça e o **Lucro por peça** com a margem em %. Em **Registrar venda** e em **Nova encomenda**, as prontas são usadas primeiro (dá para mudar a quantidade): só as peças que faltam imprimir descontam filamento e insumos e entram na fila. Uma encomenda feita toda com peças prontas já nasce em **Pronta**; se depois a quantidade aumentar, só as peças a mais descontam filamento e insumos. Excluir uma produção devolve os insumos. Uma produção cujas peças já foram usadas em encomendas ou vendas não pode ser excluída (o saldo ficaria negativo): a janela mostra quantas peças restam e sugere **Conferir estoque** se o número estiver errado.

Na mesma janela, **Conferir estoque** acerta o saldo para a quantidade de peças que você contou e ainda pode vender, inclusive zero. Deixe de fora as unidades reservadas para encomendas. A contagem fica no histórico e ajusta apenas o saldo de peças prontas. Use **Registrar produção** para lotes recém-impressos. A aprovação de um orçamento também reserva as peças prontas disponíveis.

### Previsão do estoque e relatório

Cada cartão de insumo mostra quanto está **reservado** para as encomendas ainda não iniciadas e quantos dias o estoque dura no ritmo dos últimos 30 dias. A lista de compras ganha **Vai acabar logo**: itens que a fila leva abaixo do mínimo ou que duram uma semana ou menos. Em **Vendas → Fechamento do mês**, **Filamento do mês** mostra quanto foi usado de cada cor, o custo e as perdas com falhas.

No Catálogo, as peças cujo rolo ou insumo ficou mais caro desde a cotação aparecem com o aviso do que subiu (por kg ou por unidade), o **custo de reposição por peça** e a **margem hoje** no preço salvo, e ficam no filtro **Custo subiu**. A revisão de preço usa a última compra de cada rolo e de cada insumo. Em **Mais ações → Detalhes da cotação** aparecem o custo salvo, o custo de reposição do lote e a margem no preço atual. Use **Revisar preço** para abrir a Calculadora com os custos de hoje e salvar o novo preço.

## Pendências e atalhos

No topo do **Início**, os cartões de **Agora** mostram: **Atrasadas** (em vermelho, com o nome das encomendas), **Filamento acabando** (em laranja, com as cores mais vazias primeiro e o saldo em gramas de cada uma, avisando também se há outros insumos acabando), **Entregas hoje**, **Prontas para entregar** e **A receber de entregues**. Toque no cartão para ir direto ao assunto: uma encomenda só abre os detalhes dela, várias abrem o quadro, e o filamento abre Insumos na lista de compras. O antigo aviso laranja que aparecia em todas as telas saiu: o estoque baixo fica no cartão do Início, nas Prioridades e no número do menu Insumos, sem repetir em cada tela.

Em **Início → Prioridades**, os quatro avisos mais urgentes aparecem primeiro. Use os filtros para ver só Encomendas, Insumos, Orçamentos ou Outros. **Ver mais** expande a lista. Toque em um aviso para abrir o registro ou a seção. Na Calculadora, **Ver todas** leva ao Início.

O menu conta só os avisos ainda não vistos. Estar numa tela conta como ter visto os avisos dela, de qualquer jeito que você chegou (pelo menu, tocando num aviso ou num atalho): tocar em **Encomenda atrasada** abre a encomenda e já limpa o número de Encomendas, e avisos novos que surgem enquanto você está na tela também não acumulam. Um aviso de orçamento abre o orçamento sobre a lista de Orçamentos. Ao voltar depois a uma tela pelo menu, ela abre normal, sem reabrir a encomenda ou o cliente do último atalho. Use **Marcar todos como vistos** em Prioridades para limpar tudo de uma vez. As pendências continuam no quadro até serem resolvidas. O app lembra os avisos vistos para essa conta no navegador que você usou.

Os insumos são reservados para as encomendas em **Arquivo** e **A produzir** pela ordem dos prazos. Quando o estoque não cobre uma encomenda, o cartão mostra **Faltam insumos** e o sistema confirma antes de colocá-la em produção.

Os registros levam uns aos outros: nos detalhes da encomenda, toque no cliente, na peça ou no número do orçamento. A ficha do cliente lista as encomendas e os orçamentos dele e permite criar uma encomenda já com o nome preenchido. A venda vinda de uma encomenda tem **Ver encomenda**. O orçamento aprovado leva direto à encomenda criada. Depois de salvar uma cotação, use **Criar encomenda** na própria Calculadora.

## Fechamento do mês

Em **Vendas → Fechamento do mês**, escolha o mês e veja as vendas, o lucro das vendas, as despesas, o **Lucro real** (o que sobrou depois das despesas), o **Recebido no mês** (pagamentos registrados e vendas avulsas) e o que está **A receber** nas encomendas. Use **Adicionar despesa** para lançar contas como MEI/DAS, internet, aluguel ou manutenção; marque **Repete todo mês** para contas fixas e use **Parar** quando deixar de pagar.

Vendas com custo estimado (encomenda entregue sem conferência) ou sem custo informado não deixam o lucro parecer maior do que é: o fechamento passa a mostrar **Lucro estimado das vendas** e **Resultado estimado**, com um aviso e o botão **Conferir vendas**. Ele filtra **Vendas registradas** pelo mês com **Só vendas com custo a conferir**. Em vendas de encomenda, use **Conferir na encomenda**; em vendas avulsas, **Informar custo** corrige o custo e as taxas da venda.

## Manutenção das impressoras

Em **Impressoras**, a coluna **Horas impressas** soma o tempo das encomendas que entraram em produção e das vendas do Catálogo. Em **Manutenção**, adicione tarefas sugeridas (limpar e lubrificar eixos, nivelar a mesa, trocar o bico, conferir correias) ou crie as suas, com o intervalo em horas, e informe as horas que a máquina já tinha. Quando uma tarefa vence, ela aparece em **Precisa de atenção**. Toque em **Feito** depois de fazer.

## Impressora em tempo real

O Início e Encomendas mostram a impressora ao vivo: o arquivo que está imprimindo, a porcentagem, quanto falta e a hora em que termina (no horário do Brasil), a camada e as temperaturas. Quanto falta começa pela estimativa do fatiador (lida do arquivo ou do nome dele, como `…_PLA_12h16m30s.gcode` do Creality Print) e passa a usar o ritmo real conforme a impressão avança; entre um envio e outro o app continua descontando o tempo. Quando a impressão termina e há encomendas em **Imprimindo**, aparece **Impressão concluída** em Precisa de atenção, para marcar as prontas. Pausa (por exemplo, filamento acabou) e erro também avisam, com o erro como urgente.

Funciona com impressoras Klipper/Moonraker, como a Creality Hi (o status fica em `http://IP-DA-IMPRESSORA:7125/printer/info`). O app roda na internet e não alcança a rede da sua casa, por isso um programa pequeno, a **ponte** (`buzzy-ponte.py`, só Python, sem instalar mais nada), roda num computador ligado no mesmo Wi-Fi. Ela só lê o status (não comanda a impressora), envia a cada 10 segundos enquanto imprime e a cada minuto quando está parada.

1. Aplique no Supabase a migração `20261215120000_buzzy_printer_live.sql`.
2. Em **Impressoras → acompanhar em tempo real**, informe o endereço da impressora (tela da impressora → Rede) e toque em **Baixar a ponte**.
3. Instale o Python em python.org (no Windows, marque **Add python.exe to PATH**) e dê dois cliques no `buzzy-ponte.py`. Deixe a janela aberta. Para iniciar com o Windows, coloque um atalho em `shell:startup`. O computador não pode entrar em suspensão.

O arquivo baixado tem uma chave que só serve para enviar o status daquela impressora: a conta guarda apenas o SHA-256 dela (tabela `buzzy_printer_bridges`) e a função `buzzy_printer_push` só grava o status da impressora daquela chave (tabela `buzzy_printer_status`, cada conta só lê o seu). **Baixar a ponte de novo** cria uma chave nova e a anterior para de funcionar; **Desconectar** apaga a chave e o status. Se o endereço da impressora mudar, a ponte procura a impressora na rede local sozinha. Para testar sem enviar nada, rode `python buzzy-ponte.py --teste`. Sem sinal da ponte por 3 minutos, o cartão mostra **Sem sinal da ponte**. Sem a migração, Impressoras avisa que ela falta e o resto do app funciona normalmente.

Se o app não mostrar o status, leia a janela da ponte. Ao abrir, ela confere a impressora e a conta e escreve `[ok]` no que funcionou e `[!!]` no que falta, em palavras: impressora sem resposta no endereço, migração não aplicada na conta, ponte trocada por outra (baixe de novo), certificados do Python ausentes no Mac (rode **Install Certificates.command** na pasta do Python) ou erro da conta com o código. Tudo também fica em `buzzy-ponte-log.txt`, na pasta da ponte. No Windows, se o duplo clique não abrir a janela ou ela fechar sozinha, abra a pasta, digite `cmd` na barra de endereço e rode `py buzzy-ponte.py`. Enquanto a ponte não envia nada, Impressoras continua mostrando os passos de instalação.

## Clientes e WhatsApp

Os nomes usados em encomendas e orçamentos entram em **Clientes** automaticamente. Cadastre o WhatsApp, o e-mail, o Instagram e observações. No Instagram, informe o @usuário ou o link do perfil. A ficha mostra um atalho para abrir o perfil. O **Último contato** usa a data do Brasil, mesmo para encomendas alteradas à noite. A lista mostra pedidos, o total em encomendas (todas, não só as entregues), quanto falta receber e clientes recorrentes. A ficha mostra o total em encomendas, o recebido e o a receber, as encomendas e só os orçamentos em aberto; os aprovados ficam recolhidos em **N orçamentos aprovados**, porque já aparecem como encomendas. Ao mudar o nome, as encomendas e os orçamentos acompanham.

No orçamento, use **Enviar no WhatsApp** para abrir a conversa com a mensagem pronta. Orçamentos que vencem em até 2 dias ou já venceram sem resposta ganham o botão **Lembrar cliente** e podem ser filtrados em Orçamentos. Encomendas prontas têm **Avisar cliente**. Os orçamentos novos são numerados em sequência (BZ-2026-0001). Os antigos mantêm o número original.

## Imposto e mão de obra por hora

Em **Configurações**, informe o **imposto sobre a venda** (por exemplo, a alíquota efetiva do Simples Nacional). Ele é somado às taxas do canal em todas as cotações, revisões e conferências. No MEI, deixe em zero e lance o DAS em Outros custos. Informe também o **valor da sua hora**: a Calculadora passa a pedir os minutos de trabalho manual do lote e calcula a mão de obra.

## Vendas

A tela abre em **Este mês** em **Período das vendas**, para a lista ficar curta; escolha **Todas as vendas**, **Mês passado** ou **Escolher datas** para ver outras. O gráfico **Evolução financeira** mostra sempre os últimos 12 meses, qualquer que seja o período escolhido. Além do resumo do período, a tela mostra as peças que mais lucraram (numa encomenda com várias peças, cada peça conta separada: o valor é o de cada peça, o custo se divide pelo custo de cada uma na cotação e as taxas pelo valor), o lucro por hora de impressão das peças do Catálogo e o valor das encomendas em aberto.

Ao excluir uma peça do Catálogo, a foto também é apagada. O aviso informa quando há encomendas ou orçamentos ligados a ela.

## Desfazer exclusão

Ao excluir uma venda, despesa, compra de insumo, pagamento, falha, produção de peças prontas, manutenção, insumo ou cotação do catálogo, aparece no rodapé **… excluída · Desfazer** por 10 segundos. **Desfazer** devolve os dados como estavam antes da exclusão (inclusive o estoque e a foto da peça). Por isso as exclusões simples não perguntam mais "tem certeza?"; o sistema só confirma antes quando a exclusão tem efeito que você precisa saber (venda que veio de encomenda, despesa mensal, insumo usado em cotações ou encomendas, peça com encomendas). Qualquer outra alteração salva depois fecha o Desfazer, para não apagar o que você fez em seguida.

## Backup automático e lembrete

Uma vez por semana, ao abrir o app com a conta conectada (ou ao salvar, se o app ficou aberto por dias), uma cópia dos dados fica guardada na própria conta (tabela privada `buzzy_backups`). As 4 cópias mais recentes aparecem em **Configurações → Cópias automáticas na conta**, com **Restaurar** em cada uma; a restauração também oferece **Desfazer**. As fotos não entram nessas cópias, porque continuam salvas na conta.

A cópia automática protege contra erros no uso do app, mas fica no mesmo lugar dos dados. Por isso, baixe também um arquivo em **Configurações → Baixar backup** e guarde fora da conta (computador ou nuvem). O app registra o dia do último download e, depois de 30 dias sem backup (ou se nunca baixou), mostra **Último backup baixado há N dias** nas pendências.

## Mercado

Em **Mercado** você acompanha produtos que pensa em produzir e vê quais compensam na sua impressora. O **radar automático** traz o que está em alta e atualiza os favoritos; você também pode cadastrar produtos e importar preços por CSV.

1. **Novo produto:** ligue a uma peça do catálogo (custo e tempo vêm dela, com os preços atuais) ou informe peso e tempo do fatiador. Escolha onde vender, para descontar as taxas do canal e o imposto.
2. **Pesquisar:** a ficha abre a busca pronta no Mercado Livre, Shopee, Google Trends, MakerWorld e Printables. Anote a procura, a quantidade de anúncios e a tendência.
3. **Registrar preço** ou **Importar preços:** preços da mesma fonte e vendedor formam o histórico daquele concorrente, com a variação.

- **Preço de mercado:** mediana do último preço de cada concorrente visto nos últimos 90 dias.
- **Lucro por hora de impressora:** lucro de uma peça vendida ao preço de mercado, dividido pelo tempo de impressão. A lista pode ser ordenada por ele.
- **Nota de 0 a 100:** demanda 30%, margem 25% (60% de margem vale a nota cheia), baixa concorrência 20% (nenhum anúncio vale 100 e mil anúncios valem 0), facilidade 15% e tendência 10%. Faltando algum dado, a nota usa os demais, desde que somem 60% do peso.
- **Oportunidade:** nota 70 ou mais, lucro positivo e licença própria ou que permite venda. A licença é a que você marcou: o app não confere o site do modelo.
- **Resultado real:** nas peças do catálogo, soma o que já foi vendido, inclusive em encomendas com várias peças.
- **Próximas datas:** calendário comemorativo do Brasil, com aviso 45 dias antes para os produtos marcados.
- **Avisos no Início:** oportunidades, concorrente que baixou o preço 10% ou mais, datas chegando e produtos sem conferência há mais de 30 dias.

O CSV tem as colunas `produto`, `fonte`, `vendedor`, `preco`, `data` e `link`; só `produto` e `preco` são obrigatórias. Os dados ficam junto com os demais da conta e entram no backup, sem migração no banco. Versões anteriores do app não conhecem o Mercado: salvar por uma delas apaga esses dados.

### Radar automático

Toda semana uma IA com busca na web procura o que está vendendo ou ganhando procura em impressão 3D no Brasil. O resultado aparece em **Mercado → Em alta na impressão 3D**, com o motivo e os links. Toque em **Favoritar** para acompanhar: nas pesquisas seguintes, o radar procura também um preço atual de cada favorito (até 20). Produtos novos geram aviso no Início.

São indícios, não números oficiais de venda. **Indício de venda** quer dizer quantidade vendida, avaliações ou posição em mais vendidos; **Modelo popular** é número de downloads ou curtidas, que não prova venda. O radar procura só no mercado de impressão 3D. O servidor descarta produto que a página não diz ser impresso em 3D, cujo link não veio da busca, que só aparece em catálogo, de data fora dos próximos 60 dias, e o terceiro com a mesma loja ou blog como prova. **Buscar modelo 3D** abre a busca do MakerWorld ou do Printables com o nome em inglês; confira a licença antes de vender. A foto vem da busca de imagens e carrega direto do site de origem; se ela sair do ar, o produto aparece sem foto. Ainda assim, preço e motivo ainda podem estar errados. Preços achados para os favoritos aparecem como **encontrado pela IA** e podem ser excluídos. Para a OpenAI vão só os nomes dos favoritos e dos produtos da pesquisa anterior.

Para ativar, com o [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) ligado ao projeto (`supabase link`):

1. Aplique `supabase/migrations/20261228210000_buzzy_market_radar.sql` no **SQL Editor**.
2. Em **Edge Functions → Secrets**, cadastre `OPENAI_API_KEY`. `OPENAI_MODEL` é opcional; o padrão é `gpt-6-luna`. Nunca coloque a chave no app nem na Vercel.
3. Publique a função: `supabase functions deploy market-radar`.
4. Libere a sua conta no SQL Editor. O limite padrão é de 10 pesquisas por mês, contando as que falham:

   ```sql
   insert into public.buzzy_market_radar_access (user_id)
     select id from auth.users where email = 'SEU_EMAIL';
   ```

5. Ative as extensões `pg_cron` e `pg_net` e agende para segunda-feira às 8h17 (11h17 UTC). O banco gera a senha do agendamento:

   ```sql
   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'radar_secret');
   select cron.schedule('market-radar', '17 11 * * 1', $$
     select net.http_post(
       url := 'https://SEU_PROJETO.supabase.co/functions/v1/market-radar',
       headers := jsonb_build_object('Content-Type', 'application/json',
         'x-radar-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'radar_secret')),
       body := '{}'::jsonb) $$);
   ```

Defina também um limite de gasto na conta da OpenAI. Cada pesquisa faz até 15 buscas na web, e a tela mostra o custo estimado pelos preços de dezembro de 2026.

## Configuração local

1. Instale Node.js 22.12+ e execute `npm ci`.
2. Copie `.env.example` para `.env.local` e preencha `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` com a chave pública `sb_publishable_…` do projeto. Use `NEXT_PUBLIC_SUPABASE_URL` para informar a URL do projeto.
3. Aplique as migrações em `supabase/migrations/` pelo Supabase CLI ou SQL Editor. Elas adicionam a revisão à tabela `buzzy_data`, criam a tabela privada das fotos, habilitam a restauração de cadastros e fotos em uma única transação criam a tabela `buzzy_backups` das cópias semanais (uma por semana, as 4 mais recentes, cada conta só vê as suas) e as tabelas da impressora em tempo real. Sem essa última migração o app funciona normalmente e Configurações avisa que as cópias automáticas ainda não estão ativas.
4. Habilite o provedor de e-mail no Supabase Auth e crie ou convide os usuários autorizados pelo painel do Supabase.
5. Execute `npm run dev`. Quando a configuração pública está ausente, a tela oferece uma demonstração em memória. Exporte um backup para conservar os dados da demonstração.

## Vercel

Importe o repositório como projeto Next.js e configure as duas variáveis públicas nos ambientes aplicáveis antes de iniciar o build. `npm run build` gera a exportação estática em `out`. Para prévias sem acesso aos dados de produção, use um projeto Supabase separado ou mantenha as duas variáveis vazias. Use exclusivamente a chave publicável no frontend. Nunca coloque chaves `sb_secret_…` ou `service_role` em variáveis `NEXT_PUBLIC_*`.

A tabela armazena um documento JSON por usuário. As políticas de RLS restringem leitura, inserção e atualização ao titular autenticado. O campo `revision` detecta edição concorrente. A tela permite recarregar os dados da conta e tentar salvar novamente com o rascunho atual. Guarde o backup e as fotos da conta em local privado. A restauração valida o formato e substitui a base após confirmação. Os CSVs usam ponto e vírgula e vírgula decimal.

## Tamanho dos dados

Em **Configurações → Tamanho dos dados**, veja quanto os dados ocupam e quanto isso representa do limite de 1,8 MB. A partir de 75% o Início mostra o aviso **Dados em N% do limite** (urgente a partir de 90%), porque ao chegar a 100% o app deixa de salvar. Com mais de um ano de uso, **Compactar histórico antigo** junta as baixas antigas de cada encomenda, venda e produção num registro só. O estoque, o que cada encomenda usou e os relatórios dos últimos 12 meses não mudam.

## Instalação como app

No Windows, abra o endereço privado no Edge ou Chrome. Use **Configurações → Instalar app** quando o navegador oferecer esse botão. No Edge, também é possível usar o menu **⋯ → Mais ferramentas → Aplicativos → Instalar este site como um aplicativo**. No Chrome, use **⋮ → Transmitir, salvar e compartilhar → Instalar esta página como um app**.

No iPhone, abra o endereço privado no Safari, toque em Compartilhar e selecione Adicionar à Tela de Início. Ative Abrir como App da Web se a opção aparecer. A versão instalada usa a mesma conta e os mesmos dados. O app precisa de internet para autenticar e acessar a base. No modo instalado, os arquivos exportados podem ser enviados para Arquivos por meio do compartilhamento do iOS.

## Fotos do catálogo e filamento

Toque na miniatura para abrir, trocar ou remover a foto. As fotos são compactadas no aparelho e salvas na tabela privada `buzzy_product_photos`. Cada foto é baixada uma vez por sessão: voltar ao Catálogo ou às Encomendas e salvar alterações reaproveitam as fotos já carregadas. O backup JSON inclui as fotos vinculadas às peças. A restauração de arquivos antigos mantém as fotos salvas na conta.

Em **Filamento**, escolha um rolo cadastrado em **Insumos → Filamentos** (o valor por kg vem da última compra dele) ou PLA genérico (R$ 130/kg), PETG genérico (R$ 100/kg) ou Outro para informar o valor por kg. Inclua o peso das peças, suportes e purga. Peça com várias cores? Toque em **Outra cor** e informe o peso e o rolo de cada uma, como o fatiador mostra por filamento; cada cor entra no custo com o valor do seu rolo. Os cadastros de filamento e os movimentos antigos continuam no backup para preservar os registros históricos.

## Cotação rápida

Informe o peso total, o tempo em horas e minutos, a quantidade e o canal. O lote precisa ter peso maior que zero e pelo menos um minuto de impressão. A calculadora mostra o custo de produção, o preço ideal por peça, o total e o preço mínimo para negociar. Por padrão, esse mínimo conserva pelo menos 40% de margem, incluindo as taxas do canal e o arredondamento. Ajuste a margem e a impressora padrão em **Configurações**. Use **Mais opções** para incluir mão de obra, embalagem, outros custos, desconto ou material extra. Mesmo fechado, **Mais opções** mostra em etiquetas o que está em uso na cotação (por exemplo embalagem, acabamento, reserva, margem, desconto, purga, outra impressora ou parcelamento), e cada grupo interno lista os seus valores ativos.

Em **Configurações**, informe a embalagem e o acabamento padrão por peça. Os padrões começam em zero e entram nas novas cotações após configurar. Você pode ajustar esses dois valores em **Mais opções**. As cotações já salvas com dados de impressão recuperam os próprios custos.

O preço ideal e o preço de negociação mostram o lucro estimado em reais. O **lucro por hora de impressão** divide o lucro do lote pelo tempo de impressão, descontados os custos e as taxas. Ele aparece no resultado, na simulação de oferta e no catálogo quando a cotação tem um tempo maior que zero. Use **Simular oferta** para conferir lucro e margem no preço final oferecido pelo cliente. **Comparar canais** mostra o preço ideal de Venda direta e Nuvemshop e o lucro se cobrar o mesmo valor nos dois. A comparação usa a oferta preenchida ou o preço ideal da cotação atual.

O resultado tem três ações: **Enviar orçamento no WhatsApp** (precisa do cliente), **Criar encomenda** (salva a peça no catálogo e abre a encomenda já com o cliente e o prazo padrão) e **Salvar no catálogo**. Em **Mais ações** ficam copiar o texto do orçamento, o orçamento com PDF e ajustes, salvar como nova peça, adicionar foto e ver o catálogo. Ao salvar uma encomenda criada fora de Encomendas, o sistema abre o quadro e destaca o cartão. Abra **Ver composição do preço** para copiar o valor por peça ou o preço de tabela antes do desconto.

### Valor do filamento em promoção

O valor por kg do filamento vem do cadastro do rolo (a última compra registrada em Insumos). Quando conseguir uma promoção, toque em **Digitar valor por kg** logo abaixo do filamento: aparece **Valor pago no filamento (R$/kg)**, já preenchido com o valor do cadastro, para trocar pelo valor da promoção (aceita vírgula, como 89,90). Com várias cores, cada cor com rolo próprio tem o seu campo; a cor em **Mesmo filamento da cor 1** usa o valor da cor 1. O valor digitado vale só para essa cotação: o cadastro do rolo, o estoque e as outras peças não mudam. Ele fica salvo na peça do Catálogo, volta ao **Recalcular**, vai para a encomenda e para a **Conferir lucro**, e a peça não ganha o aviso de filamento mais caro nem troca pelo preço atual do rolo na revisão de margem. **Usar o valor do cadastro** volta ao preço do rolo. Se a promoção for de rolos que você comprou, registre a compra em **Insumos → Comprar** com o valor pago: daí em diante todas as cotações com aquela cor já usam esse valor, sem digitar.

O orçamento traz nome, quantidade, preço final por peça e total. Em **Simular oferta**, você pode copiar o orçamento com o preço da oferta. A cópia fica indisponível com prejuízo e pede confirmação se o preço estiver abaixo da margem mínima. A Calculadora guarda o rascunho da conta neste aparelho até você salvar ou descartá-lo.

As novas cotações guardam os dados da impressão. Em **Catálogo**, use **Recalcular** para abrir a calculadora preenchida. Cotações anteriores recuperam os dados disponíveis, como o nome, a quantidade e o canal quando reconhecido. Informe o peso e o tempo uma vez para guardar a cotação completa.

Em **Catálogo → Revisar preços**, compare o preço salvo com o ideal calculado com os custos de impressão e as taxas atuais. A revisão preserva a meta e os custos específicos da cotação, com opção de aplicar a embalagem e o acabamento padrão quando configurados. A margem no preço salvo é comparada com a margem de negociação atual. Use **Recalcular** para levar os dados da revisão à calculadora e salvar se quiser atualizar o catálogo.

Use **Filtrar** para encontrar cotações abaixo da margem, com taxas a confirmar ou dados incompletos. Em **Editar peça**, altere a descrição, os insumos e os valores de mão de obra, embalagem, acabamento, reserva e outros custos. Confira o novo custo e escolha se deseja manter o preço salvo ou aplicar o preço sugerido. Para peças antigas com dados incompletos, use **Abrir na Calculadora** e complete os dados da impressão. Em **Catálogo em PDF**, marque as peças da coleção e escolha se deseja incluir os preços.

## Nuvemshop

Em **Canais de venda → Nuvemshop**, consulte as taxas base de cartão, Pix e boleto, e configure o plano da loja e o prazo do cartão para novas cotações. O cartão começa com a referência do plano Começo em 30 dias.

Na Calculadora, escolha **Venda direta** ou **Nuvemshop** em **Onde vai vender?**. A opção Nuvemshop usa cartão por padrão. Você também pode escolher Pix ou boleto. Abra **Plano da loja e taxas** para informar uma taxa extra de parcelamento quando a loja arcar com esse custo. Alterações no plano e no prazo feitas na Calculadora valem apenas para a cotação.

Impressoras e canais personalizados podem ser arquivados e reativados em seus cadastros. As cotações vinculadas continuam disponíveis para recálculo.

Nos planos Essencial, Impulso e Escala, a opção de outro provedor soma o percentual da Nuvemshop às taxas que você informar. A tarifa fixa é cobrada uma vez por pedido. A cobrança de saque é por transferência e pode ser rateada em **Outros custos do lote**. As referências oficiais ficam disponíveis no formulário.

## Premissas e cálculo

- Creality Hi a R$ 3.000, PLA a R$ 130/kg, energia a R$ 1/kWh, margem padrão ajustável de 55% e perfil Pessoa física.
- A potência média inicial de 150 W e a vida útil de 5.000 h são estimativas editáveis. Substitua pelos parâmetros da sua operação.
- O canal Venda direta começa com taxas de R$ 0 e 0% **não confirmadas**. A taxa fixa é aplicada uma vez por lote vendido, e a taxa percentual incide sobre a receita com desconto. Confirme as regras de cada canal antes de salvar uma cotação comercial. O perfil Pessoa física ou jurídica é cadastral. Encargos conhecidos podem ser incluídos na taxa ou nos custos do lote.
- **Lote e quantidade vendida.** Peso, tempo, mão de obra e outros custos da cotação são do lote inteiro (ex.: 70 peças por impressão). O Catálogo guarda o **preço por peça**. Vender outra quantidade (ex.: 28) usa sempre o preço por peça × quantidade, e o custo acompanha as peças: peso, tempo, mão de obra e outros custos proporcionais; embalagem, acabamento e insumos por peça × quantidade; insumo **por lote** (ex.: 1 saco por lote) continua inteiro. Isso vale na encomenda, no orçamento do Catálogo (que agora tem **Quantidade de peças**), na venda registrada, na fila de impressão, na baixa de filamento e insumos e na conferência de lucro. Na **Nova encomenda**, mudar a quantidade mantém o preço por peça, mesmo depois de digitar outro valor (a linha mostra **R$ X por peça**). Em **Registrar venda**, a quantidade começa em 1 e receita, custo e taxas acompanham a quantidade e o valor até você digitar outro. Na Calculadora, o campo **Peças no lote** é quantas peças saem com o peso e o tempo informados. Ao mudar a quantidade de uma peça do Catálogo (Recalcular) ou já salva, aparece o aviso **O peso e o tempo ainda são de 70 peças**: **Ajustar peso, tempo e custos do lote** recalcula tudo na proporção (o preço por peça fica igual); **Os valores já são de 28** mantém o que está digitado.
- Material soma peças, suportes e purga de cada cor, em gramas. Energia usa potência média em kW × horas × tarifa. Depreciação usa valor de aquisição ÷ vida útil × horas. A reserva incide sobre material, energia e depreciação. Mão de obra e outros custos são lançados por lote, e a embalagem, por unidade.
- Para margem, o preço-base do lote é `(custo + tarifa fixa) / (1 − taxa percentual − margem)`. Para markup, é `(custo × (1 + markup) + tarifa fixa) / (1 − taxa percentual)`. O preço de tabela antecipa o desconto. O valor final é arredondado para cima por unidade, com ajuste quando o arredondamento da taxa reduzir a meta. Markup e margem efetivos são calculados após o desconto e as taxas.

## Verificação

`npm test` cobre custos, margem, markup, purga, desconto, arredondamento, entradas inválidas, formato do backup, exportação CSV, saldo de estoque e consolidação financeira. `test/audit.test.ts` roda centenas de sequências aleatórias de uso real (criar encomendas com e sem peças prontas, mudar etapa, quantidade e rolo, registrar e apagar falhas, pagamentos, vendas, produções de peças prontas e excluir encomendas) e confere depois de cada passo que o estoque de filamento e insumos, as peças prontas e as vendas batem exatamente com as encomendas. Use `npm run typecheck` para verificar os tipos e `npm run build` para validar a versão de produção.

### Testes de navegador

Depois do `npm run build`, rode `npm run test:browser`. O teste abre a demonstração num navegador (Chromium, pelo Playwright), carrega uma oficina de exemplo (`e2e/sample-data.ts`: a Creality Hi, filamentos com nomes longos, encomendas em todas as etapas, pedido com várias peças, vendas e despesas) e passa por todas as telas em 8 larguras, de 360 px (celular) a 1920 px. Em uma largura de celular e uma de computador, também abre as janelas (Nova encomenda, Receber, Conferir lucro, Editar, detalhes da encomenda…) e testa os detalhes da encomenda e o **Desfazer**. Ele procura o que uma pessoa veria como defeito: botão ou texto saindo do cartão, texto cortado, botão menor que o conteúdo, botões sobrepostos e página rolando para o lado. Termina com **Nenhum problema de layout encontrado** ou com a lista de problemas e o lugar de cada um.

- `npm run test:browser -- --quick`: só 390 px e 1366 px.
- `npm run test:browser -- --width 390 --shots capturas`: uma largura, salvando as capturas de tela na pasta indicada.

Se o Chromium não estiver instalado, rode `npx playwright install chromium` uma vez.
