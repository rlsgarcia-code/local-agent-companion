# Agentes especializados pelo SDK público

**Base de desenvolvimento** · Companion, motor e SDK 1.1.20, protocolo 1.0. **Candidato** · motor e SDK 1.1.27 no mesmo protocolo. Blocos responsáveis — motor, contratos e SDKs. O aceite cobre o serviço genérico e o adaptador de terminal. A conversa central do Mac é uma etapa posterior.

O trabalho parte de `992e9aa` em `feat/specialized-apps`. A mudança percorre o motor, o serviço, os contratos, os clientes TypeScript e Python e o pacote de exemplos. O teste de aceitação usa o cliente público e um serviço isolado com dados sintéticos.

## O que um consumidor consegue fazer hoje

A [versão marcada como mais recente no GitHub](https://github.com/rlsgarcia-code/local-agent-companion/releases/tag/companion-engine-v1.1.8) na consulta de 28/12/2026 oferece o SDK 1.1.8. O [contrato desse pacote](https://github.com/rlsgarcia-code/local-agent-companion/blob/companion-engine-v1.1.8/docs/application-adapter-contract.json) e a cópia local empacotada 1.1.19 são referências diferentes. O checkout de integração trazia 1.1.20. O incremento para 1.1.21 reserva uma identidade nova para este candidato. A publicação assinada tem seu próprio processo.

| Requisito | Suporte hoje | Como demonstrar | Lacuna confirmada | Responsável | Critério de aceite |
| --- | --- | --- | --- | --- | --- |
| Instalar e registrar | `ensureEngine` e `engineInfo` registram perfil, projeto e catálogo | Abra o editor e o gestor com `info` | A sonda antiga terminava após o registro | Bootstrap e exemplo | Cada app recupera sua identidade e suas permissões após reabrir |
| Conversar e continuar | `sessions.create/list`, `snapshotSession`, `readEvents` e `startRun` | Use `chat`, `open`, `next` e `resume` | Faltava restaurar a intenção original e a conversa em um host de referência | SDK e aplicativo | O mesmo pedido e a mesma conversa sobrevivem a um fechamento |
| Catálogo e instruções | O motor já comparava definições com o registro | Compare as instruções vistas pelo modelo e os catálogos de zero, uma e várias operações | O serviço genérico oferecia produção de jogos a um editor | Serviço e grafo | Nenhuma ferramenta extra na chamada ao modelo e nenhuma execução de operação ausente |
| Domínio e isolamento | Namespace deriva do usuário, produto, perfil e projeto | Abra os dois clientes na mesma pasta e o editor em outra pasta | O estado de ocupação da pasta podia revelar o ID da execução alheia | Serviço | Sessões, operações, critérios, memória e aprovações de outro perfil ficam inacessíveis |
| Hierarquia e foco | `memory.get/put` fornece pares por chave com revisão | Compare o contexto de duas seções pela mesma decisão de idioma | A visão do trabalho era exclusiva do workspace Mac e faltava uma entrada estruturada para decisões de domínio | Motor, contratos e SDK | A seção herda ou substitui a regra, com origem e revisão observáveis |
| Correção e invalidação | Memória de trabalho já tinha árvore e índice | Corrija, reinicie o serviço e invalide uma exceção | Faltavam histórico de revisões e seleção automática para o perfil externo | Motor e interface do domínio | A revisão superada só aparece no histórico da regra. A próxima seleção volta à regra geral após invalidação |
| Plano e critério | `goals.create/edit/activate/get/progress` e `mode: plan` | Peça uma proposta, depois abra outra rodada para salvar e reler | O exemplo não distinguia resposta concluída e objetivo comprovado | Motor e exemplo | Mostrar critério pendente, motivo, próximos passos e evidência real |
| Perguntar e decidir | `human-input-v1`, `waitForRun`, `approvals.respond` | Responda à pergunta após reabrir e recuse uma alteração | Faltava vincular a pergunta nativa ao catálogo do app | Grafo e host | O grafo retoma a pergunta. A recusa produz zero escritas |
| Operar e verificar | Registro de ferramentas, aprovação durável e recibo vinculado | Autorize dois rascunhos e compare o recibo à leitura salva | Faltavam operações nativas e comparação de revisões no exemplo | Aplicativo | A evidência identifica os dois itens e as respectivas revisões |
| Queda, prazo e reconciliação | `runs.find/get/resume`, `snapshotSession`, `tools.reconcile` | Atrase uma leitura, interrompa a conexão após a escrita e edite manualmente | Faltava um registro local transacional do efeito nativo | SDK e aplicativo | Recuperar o run pelo ID, conservar exatamente dois itens, manter a edição humana |
| Delegação | Aprovação, transferências e recibos têm escopo local | Editor autoriza um resumo e o gestor abre a solicitação pelo ID | Faltava transportar uma intenção limitada entre registros | Serviço e SDK | O destino executa seu próprio plano com aprovação local e devolve apenas referências e pendências |
| Conflito, repetição e revogação | Idempotência de admissão e recibos vinculados já existiam por execução | Repita o pedido depois de editar prazos e responsáveis. Altere o documento e revogue | Faltava uma chave comum entre duas execuções isoladas | Serviço e aplicativos | Nenhuma duplicação, revisão alterada exige novo aceite e revogação bloqueia novos acessos |

## Como reproduzir o que foi observado

O [adaptador de referência](../examples/application-adapter/README.md) contém os comandos para as duas aplicações. `npm run test:applications` executa os casos em [application-sdk.test.mjs](../test/application-sdk.test.mjs). Os clientes consomem o conteúdo redistribuível de `release/sdk`. O servidor da fixture inicia o grafo oficial com SQLite e transporte local autenticado. O modelo determinístico escolhe as operações especificadas no teste e simula a avaliação de provas. As escritas, aprovações, interrupções, consultas e o diário são reais em dados descartáveis.

A reprodução anterior usou serviço compilado e SDK local 1.1.19. A interface do editor declarou catálogo vazio. A captura em `bindTools` mostrou `game_studio`, `game_projects`, `game_project`, entre outras definições, e as instruções no prompt. A chamada de consulta da memória de trabalho foi negada. O código da release 1.1.8 e da base 1.1.20 contém o mesmo ramo genérico em `packages/agent-core/src/index.ts` e a mesma barreira Mac em `packages/agent-service/src/service.ts`. A reprodução confirma a composição anterior. A explicação de uma resposta específica do modelo de terceiro exige o registro daquela chamada.

A regressão captura as mensagens de sistema e os nomes vinculados na interface do modelo. Uma chamada forjada fora do catálogo falha sem alcançar o host. A rodada local usou o Ollama em loopback com nuvem desabilitada. O editor com zero operações sugeriu leitura manual. Com uma leitura, nomeou a consulta editorial cadastrada. O gestor nomeou a consulta de tarefas. As três respostas preservaram o domínio na amostra. A avaliação do plano com um modelo real não substitui uma rodada de escrita com uma pessoa.

## Resultado das verificações

| Ensaio sintético | Observação |
| --- | --- |
| Memória | O editor recebeu só a exceção mais específica do tópico no foco. A correção após reiniciar chegou ao modelo. Uma invalidação restaurou a orientação do documento |
| Planejar e recusar | A conversa terminou, o objetivo ficou bloqueado com uma condição pendente e a recusa preservou a revisão original |
| Duas escritas no mesmo pedido | O exemplo usa uma operação atômica que devolve dois identificadores e revisões. A verificação automática do critério no teste positivo usa essa operação concluída |
| Queda durante a confirmação | O diário local foi salvo antes de interromper o transporte. O autor corrigiu um item. A leitura atual mostrou dois itens e a revisão corrigida. A intervenção foi mantida como evidência humana |
| Transferência | A origem enviou a autorização com o gestor desconectado. O agente receptor usou suas próprias ferramentas. Após reiniciar, o gestor devolveu os mesmos dois IDs e preservou prazo e responsável editados na interface |
| Limites | O ensaio de escrita e recuperação usa um modelo determinístico. O planejamento local usa um modelo Ollama real. Instalação em máquina de consumo, CI de todas as plataformas, distribuição assinada e aceite de usuários reais requerem verificações próprias |

## Capacidades por entrega

Negocie cada extensão com `engineInfo()` antes de abrir dados. Mantenha os artefatos compatíveis entre si. O [contrato JSON](application-adapter-contract.json) informa versões, métodos, perfil e RPCs.

| Entrega | Motor e SDK mínimos para reproduzir o exemplo | Capacidades exigidas | Se ausentes |
| --- | --- | --- | --- |
| Mídia local no Mac (TypeScript) | 1.1.22 | `app-media-v1` e desktop compatível | Desabilitar a integração de mídia se faltar o desktop ou a capacidade |
| Perfil e decisões | 1.1.21 | `app-catalog-v1`, `app-decisions-v1` | Desabilitar o agente especializado. O CRUD genérico por chave não implementa herança |
| Plano e efeito | 1.1.21 para o exemplo completo | `goals`, `durable-approvals`, `bound-tool-receipts`, `public-session-snapshots`, `human-input-v1` mais o perfil da primeira entrega | Clientes anteriores podem usar sessões e objetivos conforme o handshake. Efeitos desconhecidos permanecem pendentes |
| Passagem entre aplicativos | 1.1.21 | `app-handoff-v1` nos dois registros, na mesma instalação e projeto | Deixar a solicitação na origem e explicar qual atualização falta |

O runtime genérico de `companion-app` é `standard`. A partir desta candidata, Deep, pesquisa web e o catálogo de jogos ficam indisponíveis para esse perfil. Deep acrescenta ferramentas internas que inviabilizam um catálogo vazio. Os consumidores que os solicitavam devem revisar o contrato antes de atualizar. Mac, editor de código e KidOS mantêm suas composições. `engineInfo().environments` mostra os ambientes disponíveis do produto Mac, quando fornecidos. Para um aplicativo registrado consulte `info.application`, a lista de capacidades e as ferramentas instaladas daquele perfil. Um método presente no arquivo de declarações do cliente pode exigir uma autoridade que o registro atual não possui.

## Exemplo de aceite do editor

Em `plan`, peça “Prepare duas seções para minha revisão” e confira a proposta e o critério de conclusão. No modo com revisão, faça a mesma solicitação, aprove os dois rascunhos e releia-os. Feche a conexão após a transação e antes da confirmação ao serviço. Corrija manualmente o primeiro rascunho. Ao reabrir, compare a revisão original do recibo à revisão atual. Autorize a reconciliação apenas após conferir as diferenças. Consulte o estado do objetivo e conte os dois rascunhos. Se faltar prova, acrescente uma leitura autorizada em outra iteração. A mesma tela mostra o status da execução e o resultado da avaliação como campos distintos.

## Onde o aplicativo decide

O perfil, a política de registro e o projeto real autorizado são fixados pelo instalador. `profile` designa uma aplicação. A conversa usa `sessionId`, o pedido usa uma chave idempotente e uma execução usa `run.id`. A seleção de ferramentas de cada turno pode ser um subconjunto sem modificar nenhuma definição instalada. `RunSpec.systemPrompt` contém a orientação do produto. A validação da entrada usa o JSON Schema da operação. O host confere novamente nome, argumentos, revisão, confirmação e escopo. Dados de conversas, arquivos e respostas de ferramentas podem conter instruções indevidas. Toda decisão de autorização é verificada fora do modelo.

### 1. Memória de domínio

O app registra decisões aprovadas pelo autor com `recordDecision({path,topic,decision,revision,source})`. A primeira gravação usa revisão zero. Releia uma revisão concorrente antes de admitir outra mudança. `decisionHistory(path,topic)` mostra até 100 versões, inclusive invalidações. `decisionContext(path)` percorre o caminho de até oito IDs e escolhe a regra ativa mais próxima por assunto. Limite de 40 tópicos selecionados. Uma exceção anulada com `decision: null` cede à regra do ancestral. O serviço apresenta os objetos em `workMemoryOverview`, `workMemoryList` e `workMemoryGet`. A edição genérica do Mac continua privada.

Envie `applicationFocus` no pedido. O motor congela a seleção na admissão de cada execução e injeta só a escolha em vigor, com o caminho, a fonte declarada, a revisão e o ID. Trate o texto como dado. `decisionContext` oferece a mesma seleção à interface para exibir as citações independentemente da fidelidade da resposta. Uma execução retomada conserva a seleção do seu checkpoint. Uma nova execução consulta a revisão atual. O aplicativo é responsável por limitar os objetos ao projeto autorizado, pedir confirmação ao autor e proteger os textos antes de admiti-los. Uma revisão não retira textos já apresentados ao usuário, incluídos em conversas ou processados por um modelo.

### 2. Plano, comprovante e retomada

A interface mostra o objetivo e o critério antes da execução. Para refinar a proposta use `goals.edit` com a revisão do plano, critérios e marcos. A chamada `goals.activate` inicia o ciclo. O modo `plan` admite leituras. Uma resposta de planejamento pode satisfazer o pedido humano de uma proposta e ainda faltar prova para o avaliador do objetivo. Em `review` apresente o efeito e a revisão, peça aprovação e devolva o resultado nativo. Uma pergunta via `ask_user` usa `human-input-v1` e o checkpoint existente. A ferramenta deve estar registrada como leitura com `host: "service-input"`. A aprovação de escrita segue por outro pedido. Exatamente a mesma regra é aplicada em `execute` para o perfil externo.

O SQLite de cada host grava o efeito e o comprovante dentro da mesma transação. O identificador local é `runId:callId`. `snapshotSession` recupera a conversa, execuções, aprovações, perguntas e efeitos pendentes. `readEvents` e `waitForRun` oferecem progresso com cursor. `exportSession` contém histórico de operações para auditoria pelo próprio perfil. Preserve em armazenamento privado o objetivo em trânsito, a chave e a configuração imutável até admitir a intenção. Depois da admissão bastam os IDs, o catálogo permitido, o cursor e os recibos nativos. O exemplo lê mensagens públicas selecionadas do SDK para a próxima rodada.

| Situação | O que conferir | Ação |
| --- | --- | --- |
| Timeout de RPC | Mesma chave, conversa e ID | Consulte `runs.get` ou `runs.find`. Reapresente a mesma intenção somente com chave e corpo originais |
| `awaiting_input` | Pergunta e ID de interrupção | Responda com `respondHumanInput` ou use o callback do SDK |
| Aprovação pendente | Argumentos, revisão vigente e cliente elegível | Mostrar a alteração exata e pedir decisão. Uma recusa impede a gravação |
| `awaiting_reconciliation` | Operação, recibo local e estado atual | Projetar as diferenças, conferir com o autor, usar `tools.reconcile` e depois `runs.resume`. Sem prova, manter o efeito incerto |
| `completed` com objetivo bloqueado | `goals.progress`, critérios, referências, histórico e próximo passo | Mostrar o que falta. Investigar o diagnóstico do avaliador e distinguir erro de avaliação de prova ausente. Após resolver, usar `goals.continue` e uma nova iteração no mesmo objetivo e sessão |
| Revisão manual mais recente | ID e revisão do item comparados ao recibo | Preservar o texto atual. Mostrar a revisão confirmada e a edição posterior separadamente |

O motor exige provas vinculadas à operação. A aplicação confere os efeitos por leitura dentro da transação. A autoria humana continua pendente até confirmação no domínio. Um recibo reconciliado documenta uma conferência humana. A interface não deve transformá-lo automaticamente em verificação independente nem repetir uma escrita para obter uma prova.

### 3. Delegação com aprovação

A menor extensão é um envelope com quatro operações. O editor apresenta o pedido completo ao autor e usa `offerHandoff` somente após a aprovação. O host de origem atesta o consentimento. O serviço vincula a oferta ao registro autenticado, ao cliente de destino previamente vinculado, ao projeto real e ao conteúdo canônico. O ID deve ser aleatório e estável por intenção. O destino recebe o ID por um deep link ou pela entrada manual. `readHandoff` devolve apenas a projeção autorizada. O destino compara o ID público da origem ao vínculo de confiança salvo pelo responsável, pede aceite e inicia uma sessão própria. Cada efeito continua sujeito ao catálogo e às aprovações daquele host.

O destino usa o ID do pedido como chave de negócio. A gravação dos itens e do diário ocorre em uma transação local. `finishHandoff` aceita um único resultado imutável com IDs, revisões e pendências. Um retorno repetido permite reabrir os mesmos itens. Uma solicitação com conteúdo ou revisão diferente exige comparação e nova aprovação. A origem pode usar `revokeHandoff` mesmo com o destino fechado. A revogação invalida o canal e conserva uma marca para impedir reutilização da identidade. Ela impede novas leituras e comprovantes. Dados já entregues e alterações já executadas pertencem aos respectivos aplicativos. O exemplo confere novamente a autorização imediatamente antes de gravar no domínio. A transação do serviço e a transação do destino são independentes.

O host autenticado exibe a aprovação e responde por sua interface. O campo de aprovação é uma declaração desse host. Instalação confiável, pareamento dos identificadores dos dois hosts, autenticação do operador, proteção dos arquivos nativos e revisão humana continuam sob responsabilidade de quem distribui os aplicativos. A aplicação de exemplo roda sob o mesmo usuário do sistema. O isolamento verificado cobre as APIs do Companion. Um caminho compartilhado exige permissões de arquivo do sistema compatíveis com o uso pretendido.
