# Game Design no executor comum

O [guia de interface responsiva](GAME_WINDMAIL_RESPONSIVE_UI.md) acrescenta
requisitos de tamanho CSS, orientação, múltiplos contatos e cancelamento ao
conteúdo comum. Não introduz coordenador/template obrigatório ou ferramentas.
Seu efeito em geração real continua sem avaliação de inferência autorizada.

Estado: **fonte de desenvolvimento; sem nova instalação ou aceite visual**.
Leia a [arquitetura](SUITE_ARCHITECTURE.md), o [plano integral](GAME_DESIGN_IMPLEMENTATION_PLAN.md)
e a [API de produção](GAME_PRODUCTION_API.md).

## Perfil v2 e contrato legado

`packages/game-design/production.json` define o perfil de produção **0.2.0**, com
schema de design v2 e sete especializações: direção de design, engenharia de
jogabilidade, direção de arte, áudio, conteúdo, revisão de qualidade e desempenho.
`prepareGameProduction` prepara conteúdo/perfis; não chama modelos nem ferramentas.
Os papéis são executor, planner e evaluator já configurados no produto; o
[parecer sobre PNGs](GAME_VISUAL_OPINIONS.md) exige o papel `vision` explícito.

O contrato v1 em `module.json` permanece em **0.1.0** para o snapshot/consumidor
KidOS e importadores existentes. Ele não recebe as ferramentas workspace desta
frente. O pacote-fonte agora é 0.2.0; essas versões não substituem a versão do
motor ou a release 1.0.2 instalada.

## Caminhos ativos em desenvolvimento

O Agent Service fornece uma porta interna `GameAgentPort`, com catálogo próprio,
operações e evidências. Ela nunca é desserializada de um pedido de cliente.

- VS Code: `runs.*` → `executeGraph` → `gameProductionProfile` → grafo oficial.
- Mac: `desktop.*` → `OllamaDesktopRuntime` do Agent Core → mesmo preparador →
  grafo oficial. Não há executor novo dentro do Electron.
- Navi: continua no adaptador protegido, sem essa porta workspace. A integração
  v2 exige ferramentas Core próprias, broker e atualização fixada do consumidor.

O supervisor escolhe semanticamente as ferramentas pelo pedido e pelo contexto.
`game_studio` retorna a orientação completa, o projeto vinculado à conversa e as
capacidades realmente sondadas. Não existe detector isolado da palavra “jogo”.
No perfil compacto, quando o guia já está nas instruções, a ferramenta remete
a ele. O índice mantém versões, disponibilidade, motivos, limites, operações
e instruções dos coletores. Para consultar os manuais de adaptadores e
processadores, use `game_studio` com `detailedGuides: true`.

Se `game_read_file` está disponível, o contexto de inferência pode substituir
o conteúdo textual longo de uma escrita confirmada por uma referência à
revisão gravada. Antes de editar, leia a versão exata pelo caminho e revisão.
Essa projeção não altera o checkpoint, o recibo, a aprovação ou o arquivo.

No Deep Agent, os sete especialistas são subagentes síncronos oficiais, sem outro
coordenador. No Standard, o supervisor dispõe do perfil e das mesmas ferramentas;
a delegação em sete subagentes é uma capacidade do caminho Deep.

O supervisor recebe o guia completo por orientação dinâmica oficial quando o
contrato semântico é `game_delivery`/`game_project_change`. O schema de estado é
compartilhado com o gate: cada middleware declara os campos que precisa ler.
Sem contrato (execução SDK genérica), o perfil também fornece o guia; contratos
de respostas e edições comuns conservam apenas o roteamento curto. A orientação
é anexada ao `SystemMessage` daquela chamada, sem criar mensagens adicionais na
conversa ou outro loop. Especialistas conservam seu guia próprio. `game_studio`
continua sendo a sondagem das capacidades reais; nomes citados no texto não
concedem autoridade. Uma edição limitada não vira entrega integral ou reescrita.

O guia distingue criar um jogo novo de continuar o projeto vinculado: receita
inválida, build falho ou orçamento esgotado não são motivo para substituí-lo.
Outro jogo existente exige descoberta e seleção explícitas. Isso é orientação
comum do módulo, não classificação por palavras, trava da UI ou garantia de que
um modelo a seguirá. A qualificação real deve conservar a identidade original e
registrar desvios, sem mudar uma execução ativa para uma nova versão do guia.
As instruções de mídia refletem os formatos reais: SVG ou PNG conforme a operação,
PNG registrado antes de composição/atlas e WAV no renderizador de áudio; mudar
extensões não converte arquivos nem produz assets ausentes.

Áudio pode pedir [`waveformBins`](GAME_AUDIO_ANALYSIS.md) explicitamente. O worker
mede o WAV codificado e `game_asset_result` expõe o resumo digital por canal,
hash e trechos de baixo nível antes de qualquer aplicação. O sidecar conserva
o envelope detalhado; o Studio apenas desenha os valores. Pico/RMS ou ausência
de clipping não certificam música, efeitos, audição física ou conclusão do jogo.

Os compiladores workspace oferecem o import opcional e verificado
[`@companion/game-audio`](GAME_AUDIO_RUNTIME.md). Planejar estados sonoros e
eventos com assets reais, preload, gesto inicial, erros, mute/pausa e encerramento;
não tratar o módulo como geração de música ou prova de mixagem. O Core fixo não
oferece esse import, e um snapshot do mixer não é evidência de som percebido.

A [versão1.1 do mixer](GAME_AUDIO_AAC_RUNTIME.md) recebe WAV ou a variante M4A
AAC-LC produzida pelo codec isolado. Escolher o caminho explicitamente, preservar
o master e considerar orçamento de PCM/reamostragem; MP4 genérico é recusado.
Uma variante menor não equivale a pacote inteiro menor ou mixagem aprovada.

O import opcional e fixado [`@companion/game-save`](GAME_SAVE_RUNTIME.md) fornece
estado JSON versionado dentro do jogo web. Usar identidade estável, validação,
load e stamp exatos; migração/descarte são explícitos. Preservar o progresso do
design, não só o recorde, e testar reload/retomada real. Não confundir save do
jogo com memória do agente ou persistência de previews temporários. Core1 o recusa.

Especialistas recebem apenas ferramentas de leitura aprovadas e negação explícita
de escrita do filesystem herdado. Testes exercitam a delegação real e a tentativa
de escrita bloqueada. O supervisor persiste as alterações; o parecer de um
especialista não altera arquivo, projeto, licença ou qualidade por si só.
A produção continua usando cancelamento, checkpoint, callbacks e limites de
execução do motor. As [etapas persistentes](GAME_PRODUCTION_WORKFLOWS.md) reúnem
critérios e alocação de pedidos de build/teste/mídia. Contadores ou limites de
recursão não comprovam orçamento compartilhado. A
[admissão de inferência](INFERENCE_BUDGETS.md) agrega invocações e tokens
informados/reservados entre sessões/projetos e na etapa, com confirmação durável;
custos, duração e cobertura de toda operação de IA continuam pendentes.

## Ferramentas e autoridade

| Ferramenta | Resultado |
|---|---|
| `game_studio` | Projeto da conversa, guia e capacidades |
| `game_libraries` | Busca paginada de seleções exatas do catálogo offline, arquivos dependentes/licenças e nomes de animações; somente leitura |
| `game_projects`, `game_select` | Descoberta e seleção explícita de um projeto do namespace |
| `game_project`, `game_design`, `game_assets`, `game_read_file` | Leitura de metadados, seções/páginas e arquivos da revisão |
| `game_check_tests` | Conferência somente de leitura da receita web salva e das referências ao design, sem navegador ou aceite |
| `game_create` | Abre um projeto persistente com título, briefing tipado e engine; design/arquivos/assets omitidos começam vazios, sem aprovação de produção |
| `game_update_design` | Nova revisão, preservando arquivos/engine |
| `game_create_files` | Cria 1 a 12 arquivos UTF-8 novos em uma revisão, até 256 KiB de JSON de arquivos. A revisão esperada e todos os caminhos aparecem na aprovação. O serviço confere novamente `expectedRevision` e conflitos de nomes na transação. Uma falha rejeita o lote inteiro, sem sobrescrever arquivos. |
| `game_write_file` | Arquivo UTF-8/binário verificado e nova revisão transacional |
| `game_edit_file` | [Edições de texto](GAME_FILE_EDITS.md) com hash de cada arquivo e revisão exata. O campo opcional `relatedFiles` reúne até seis arquivos no total em uma revisão atômica |
| `game_build`, `game_job` | Build da revisão exata e consulta do job |
| `game_jobs` | Descoberta paginada dos IDs reais e resumos de build/validação/mídia do projeto, mais recentes primeiro |
| `game_validate`, `game_quality` | Coleta instalada e pendências independentes de qualidade |
| `game_workflow`, `game_advance_stage` | Leitura da etapa/alocação e avanço condicionado à fonte atual; sem concessão de pedidos extras |

O catálogo pertence ao serviço. Declarações de cliente com os mesmos nomes ou
host `service-game` são rejeitadas. Não é possível trocar o efeito de uma operação
para classificá-la como leitura. Modo Plano não oferece ferramentas mutantes e
continua recusando uma invocação forjada. Revisar exige aprovação exata; build e
coleta externa também exigem confirmação em Auto edits. A forma do pedido atende
os contratos de aprovação Mac e VS Code. Negativa preservada impede um falso
aceite, mesmo após outras alterações parciais.

A identidade persistida de LangGraph determina a chave de cada operação. Repetir
um mesmo passo recupera o recibo. Alterações usam `expectedRevision`; conflito
preserva a fonte e pede atualização. Arquivo, blob e revisão são gravados na mesma
transação. Falhas desconhecidas usam a reconciliação existente, sem repetição.
A porta não oferece shell, filesystem genérico ou escolha de provedor.

A [edição dirigida](GAME_FILE_EDITS.md) permite alterar trechos de um arquivo
existente preservando o restante. Match ambíguo ou ausente não escolhe uma
ocorrência nem aplica parte do pedido. O hash é do arquivo lido, não do projeto;
revisão e recibo mantêm as garantias de concorrência/replay. A
[leitura dirigida de fontes](GAME_SOURCE_TEXT_PAGES.md) complementa esse percurso:
`game_read_file.textPage` usa revisão/hash obrigatórios e páginas UTF-8 de até
16 KiB sobre fontes de até 8 MiB. Omitir a opção conserva a leitura anterior;
não cria editor de diff, build ou autoridade KidOS.

Os recibos de `game_edit_file`, `game_write_file` e `game_create_files`
incluem `recipeChecks` quando a operação grava uma receita de navegador.
O rascunho fica salvo. O diagnóstico de formato mostra até três problemas
por arquivo e indica quantos ficaram de fora. Quando há erro de referência
nessa amostra, o recibo sugere até 16 IDs elegíveis do design vigente. Um
cenário independente pode omitir `designScenarioId`. Isso não atribui cobertura
ao design. Uma alteração posterior pode invalidar o resultado. Ainda é preciso
conferir a revisão atual, construir e executar as receitas.

`game_check_tests` lê um `data/playtests.json` ou `data/playtests/*.json` da
revisão indicada (atual por padrão), usando o schema canônico do coletor. Recusa
JSON/UTF-8 inválido, conteúdo acima de1 MiB, ações/limites incompatíveis,
baseline ausente, teclas desequilibradas e referências de design inválidas.
Retorna revisão/hash de fonte e arquivo, até20 diagnósticos limitados e a
contagem omitida, sem ecoar chaves extras ou o arquivo. Não corrige o conteúdo,
constrói, coleta ou concede evidência de qualidade. O formato pode estar válido
e o jogo falhar. O arquivo precisa pertencer ao build real a testar. O caminho
workspace continua indisponível ao KidOS; não substitui operações Core.

A orientação separa as dependências: conferir/editar → construir → consultar o
job retornado até conclusão → coletar o build reconhecido. Leituras independentes
podem ser paralelas; a coleta de um build novo não pode antecipar o resultado do
build na mesma rodada. IDs históricos continuam consultáveis e não comprovam
uma fonte posterior. Não há outro scheduler ou loop de ferramentas.

No ambiente Game Design com `game_job` ativo, após salvar o recibo de
submissão o serviço acompanha o mesmo ID por até 10 s em `game_build` e
45 s em `game_validate` por padrão. Para o coletor `browser-v1` instalado,
com identidade, produto, engine e toolchain correspondentes, a observação
acompanha os 120 s do coletor mais 10 s para início e encerramento. Não
altera o prazo do processo. A cada 15 s a última consulta indica o estado
e o tempo decorrido em `desktop.activity`. A conclusão da consulta não
certifica o jogo. Se ainda pendente, consulte esse ID sem repetir a
submissão. Cada etapa conserva sua autorização.

Em revisões com prova `playtest`, o perfil compacto pode orientar só a
próxima decisão. Após um único `game_build` confirmado da revisão atual,
com coletor de runtime e ferramenta de validação disponível, orienta a
testar. Após `game_validate` ou `game_job` com relatórios completos,
todos aprovados, e evidência de interação em todas as revisões alteradas,
orienta a relatar cobertura e limites. O recibo precisa corresponder à
chamada e à evidência do serviço. Consultar os checks completos com
`game_report` ou a avaliação com `game_quality` conserva o foco no relato
enquanto todas as consultas estiverem vinculadas à mesma coleta. O agente
continua vendo detalhes, lacunas, bloqueios e o estado de prontidão. Uma
avaliação pode indicar que falta o teste humano mesmo com os checks
automatizados aprovados. Recusa, mudança de turno ou de fonte, consulta ao
manual, falha ou página incompleta restauram a orientação completa. A otimização
não altera o histórico salvo, ferramentas, aprovações, verificador ou
critérios de entrega completa.

Quando o limite impedir nova chamada e houver trabalho salvo no Studio,
o diagnóstico indica se faltam chamadas ou saldo para a reserva estimada
e identifica o que foi salvo. Reserva é uma estimativa conservadora de
admissão local. A recusa não comprova falta de créditos no provedor.

Em jogos cronometrados, comparar o controle ativo com pausas entre o
estímulo e o primeiro toque e entre toques sucessivos. Informar os tempos
usados e separar medições automatizadas da avaliação humana de dificuldade.
A prévia da validação concluída mostra até 16 relatórios. Verifique
`omittedReports` e recupere os restantes antes de afirmar cobertura completa.

`game_job` aceita `waitMs` inteiro de 0 a 45000. O padrão é consulta imediata.
A espera lê o mesmo ID, encerra em estado terminal ou de reconciliação e
devolve o último estado ao atingir o limite. Interromper a leitura deixa o
job intacto. Não reenviar uma operação pendente. Após validação, conferir
os checks e o caso de teste, inclusive quando o coletor terminou com sucesso.

`game_jobs` é leitura, inclusive em modo Plano e nos especialistas autorizados.
Retorna a revisão/hash da fotografia e `matchesSource` por job; isso compara a
fonte, sem certificar qualidade. Não inclui receitas ou bytes. Retomar uma conversa
não exige adivinhar IDs: o artefato e o job têm identidades distintas. Uma edição
posterior exige outro build para testar esses novos arquivos.

Na visão compacta do executor, após um build concluído com artefato,
as respostas anteriores do Studio podem exibir manuais dos adaptadores e
processadores de recursos por referência. A lista de capacidades, versões,
restrições, disponibilidade e instruções do coletor permanece disponível.
Consulte `game_studio({detailedGuides:true})` outra vez para obter os manuais.
O histórico persistido e os recibos permanecem completos.

Na validação web, `environment.input` lista apenas modalidades com ao menos
um envio concluído pelo navegador até a interrupção do cenário. A lista
não comprova que o jogo reagiu. Confira a consequência em outro passo.
`expect-text` exige um único elemento visível e compara seu `innerText`.
O texto com `display:none` não conta, e maiúsculas aplicadas por CSS e
quebras de linha podem alterar a comparação em receitas anteriores.
A comparação padrão é exata. Para conferir um fragmento de uma mensagem
maior, indique `"match":"contains"`. Prefira igualdade em placares numéricos
para evitar aceitar 100 quando o valor esperado é 10.
Visibilidade usa a definição do Playwright. Sozinha não garante contraste,
opacidade, posição dentro da tela ou ausência de camadas sobre o resultado.

Em receitas web, use `expect-in-viewport` com um `selector` CSS único após
`resize` e antes de tocar, clicar ou capturar. Uma caixa parcialmente fora
da tela reprova mesmo quando `expect-visible` passa. A verificação geométrica
não detecta oclusão por outros elementos ou recorte interno de um ancestral.

Para verificar se instruções, pontuação e controles ocupam áreas separadas,
use `{"action":"expect-separated","selector":"#hint","other":"#pause"}`
enquanto ambos estiverem visíveis, após o redimensionamento. Cada seletor
CSS deve identificar um elemento. A ação compara caixas DOM. Encostar nas
bordas é permitido. Qualquer interseção com área positiva reprova, mesmo
quando uma camada deixa passar o toque. Consulte trace.json para as medidas
em pixels CSS. Não usar em elementos aninhados ou em sobreposições intencionais.
Não mede elementos desenhados dentro do mesmo canvas. A ação é opcional e
requer o coletor atualizado. Receitas antigas continuam válidas.

Nas mesmas receitas, `click-element` e `tap-element` exigem um `selector` CSS
único. Usam clique e toque reais do navegador com até dois segundos de espera.
Uma sobreposição, alvo desabilitado ou seletor ambíguo pode impedir a ação.
Para posições no canvas permanecem `click` e `tap` com coordenadas normalizadas.
Verifique o resultado visível em outro passo. O gesto sozinho não prova o efeito.

Antes da confirmação de `game_validate`, uma conferência sem efeitos verifica o
build concluído do namespace e o coletor registrado/permitido. Para coletores que
declaram o formato privado `browser-v1`, também decodifica a receita **dos bytes
do artefato exato**, usando o design daquela revisão de build. Usa o mesmo
validador limitado de `game_check_tests` e do coletor, sem ler a fonte mais nova.
Uma receita inválida ou uma suíte solicitada ausente é recusada antes de pedir
autorização, sondar, reservar, debitar etapa ou criar job. O diagnóstico limitado
indica campo/limite, sem ecoar conteúdo ou chaves desconhecidas. Um alvo impossível
retorna erro de domínio com `rejectedBeforeExternalDispatch`, sem pedir aprovação,
criar job ou registrar recusa humana. Não é rejeição de schema sem recibo. A
admissão real repete a conferência após a aprovação e só então sonda disponibilidade
e reserva recursos. Recibos anteriores continuam sendo recuperados antes de entrar
nessa operação; efeito desconhecido exige reconciliação, sem nova execução.

Sem caminho explícito nem `data/playtests.json` no build, o coletor pode observar
apenas o boot; isso não satisfaz testes ausentes ou aceite. A declaração de
formato pertence ao registro do processo dono, ausente do pedido RPC/modelo.
Coletores legados ou de outras categorias preservam seu contrato. A admissão
repete a conferência após consentimento e o coletor a repete antes de abrir o
navegador. Recibos/jobs anteriores são recuperados antes dessas novas verificações,
sem repetir efeitos, invalidar histórico ou refazer uma falha antiga.

Ao faltar um arquivo da fonte fixada para produção, o diagnóstico inclui somente
seu caminho relativo validado e a revisão. Nomes inválidos não são reproduzidos.
A classe do erro não muda: falha conhecida do compilador web pode terminar
`failed`; efeito despachado de estado desconhecido continua em reconciliação,
sem repetição. Identificar `game.web.json` ausente orienta o modelo, sem criar o
arquivo por ele nem substituir validação ou aceite.

O middleware comum também confere o schema canônico antes do handler oficial.
Argumentos rejeitados retornam campos/tipos limitados, sem repetir o documento
inteiro ou admitir efeito/recibo. Não há coerção, remoção silenciosa de campos
ou afrouxamento da validação final. `GameToolInputRejection` tipa o evento
`game.tool_rejected`; as atividades existentes mostram o problema nos clientes.
Exceções após despacho e resultados desconhecidos continuam exigindo inspeção,
sem serem convertidos em rejeição de argumentos nem nova tentativa automática.

Cada erro pode acrescentar `hint`, derivado apenas da descrição do campo no
schema instalado que já foi apresentado ao modelo. São até 160 caracteres
Unicode, sem valores enviados, preenchimento automático ou descarte de conteúdo.
A consulta acompanha propriedades/itens e uniões declaradas: caminhos de até
12 componentes, 64 expansões de nós, 16 alternativas por união e descrições de
até 4.096 unidades de texto. Ambiguidade, metadados herdados, referência `$ref`
ou limite atingido omitem a orientação; não resolvem URLs nem adivinham formato.
As descrições distinguem `progression.stages[].completion` (texto da etapa) de
`progression.completion` (objeto de conclusão global). Isso não altera tipos,
refinamentos ou critérios de qualidade. Os testes conferem também o retorno
recebido pelo grafo e a ausência de despacho/recibo para argumentos inválidos.

O catálogo publica o schema de **entrada**, preservando como opcionais os campos
que têm valor padrão. Só nos tools `game_create`/`game_update_design`, as duas
constantes internas `schemaVersion` podem ser omitidas e são preenchidas com o
número 2. Informar outra versão, texto, `null` ou documento serializado como string
continua inválido. Os schemas usam os mesmos construtores/refinamentos de domínio;
o contrato público de documento, arquivos e importação continua exigindo as
versões explícitas. Isso não preenche design, conteúdo, arquivos ou permissões.

Na abertura, `game_create.document` pode conter apenas `title`, `brief` e
`engine`. `design` omitido vira `null`, e `files`/`assets` omitidos viram arrays
vazios. O documento armazenado continua completo na forma v2; o design é
persistido depois por `game_update_design`, com as mesmas regras e referências.
O schema de entrada passa pelo documento canônico após esses defaults, sem
conversão de strings ou descarte de conteúdo inválido. A API/arquivo público
continua exigindo todos os campos de serialização. Rascunho não avança a etapa
Design nem ganha qualidade: `design-missing` continua bloqueando. Payloads
completos anteriores permanecem válidos; não há migração de banco/checkpoint.

`games.projects.linked` recebe `sessionId`; `games.projects.select` recebe
`sessionId` e `projectId`. Ambos validam o namespace da sessão e do projeto. A
seleção pública aguarda uma execução ativa terminar; a seleção interna do agente
faz parte de sua operação autorizada. Os SDKs oferecem `linkedGameProject` /
`selectGameProject` e equivalentes Python. Compartilhar o workspace não compartilha
conversas ou projetos entre os produtos.

## Conclusão do turno e do jogo

A classificação semântica inicial recebe os nomes das ferramentas do executor e,
quando fornecida pela porta privada do serviço, uma fotografia estrita do projeto
vinculado à sessão autenticada: ID, engine, revisão/hash, contagens e presença de
design. O serviço resolve namespace e seleção; nomes no prompt não selecionam
projeto. Não entram título, briefing, arquivos, credenciais ou indicadores de
permissão/qualidade. Não existe campo correspondente em RunSpec/RPC.

Ausência de arquivos colados no chat e projeto ainda vazio não significam falta
de referência: a execução pode inspecionar o estado salvo pelas ferramentas.
A fotografia não equivale a ler conteúdo, executar ferramenta, autorizar operação
ou provar conclusão. Não impõe um resultado ao classificador; perguntas distintas
e referências realmente ambíguas mantêm sua interpretação semântica. Os caminhos
Mac e VS Code usam o mesmo middleware oficial `beforeAgent`, sem outra chamada,
loop ou regra de palavras-chave. Contexto privado inválido falha explicitamente.

O classificador deve interpretar a intenção
do usuário, separada da viabilidade: falta de software, credenciais, ferramentas
ou aceite não transforma um pedido claro em contexto incerto. A consulta das
capacidades e os impedimentos acontecem na execução. Modo Plano, contexto
realmente ausente e os gates de conclusão continuam validados. A
[avaliação com modelo real](GAME_GENERATION_EVALUATION.md) conserva a falha que
motivou essa correção e distingue geração, observação e aceite.

O verificador semântico distingue:

- `game_project_change`: mudança delimitada no design/arquivo, comprovada por uma
  revisão real, sem inventar um diff no diretório do host.
- `game_delivery`: entrega do jogo completo, dependente da avaliação de qualidade
  vigente, do ciclo concluído com aceite da revisão/hash atuais e da ausência de
  produção pendente ou desconhecida. Compilar, salvar arquivos ou receber
  “satisfeito” do modelo não atende esse estado enquanto houver critérios pendentes.

O serviço calcula evidências pelas revisões/recibos e pela qualidade atual do
build. Interfaces e modelos não fornecem o campo `ready`. Um projeto pode ter uma
alteração concluída e continuar sem aceite de jogo completo. Preview executável,
exportação de fonte, pacotes e playtests conservam seus próprios requisitos.

### Contexto após uma gravação

Para entrega ou revisão que exige playtest, o executor compacto pode voltar à
verificação após uma edição confirmada. O histórico deve vincular a chamada e
os arquivos gravados à revisão e ao hash atuais do serviço. Leituras e verificações
de formato subsequentes precisam apontar para a mesma revisão. Uma nova instrução,
negação, falha, recibo incompleto, build, mudança de projeto ou pedido de manual
encerra essa orientação. O escopo exige acesso a build, validação e catálogo.

O foco abrange alterações por âncoras, substituições integrais e criação em lote.
Em gravações UTF-8 integrais, as ferramentas e o recibo precisam concordar em
todos os caminhos, tamanhos e hashes SHA-256 dos bytes. Uma receita inválida
requer diagnóstico. O recibo de uma gravação só identifica o material a verificar.
Os critérios de entrega e a autoridade de validação permanecem independentes.

A projeção troca instruções detalhadas de autoria e manuais de coletores pelo
índice e pelo próximo trabalho de verificação. O agente pode pedir os detalhes
via `game_studio`. As mensagens de trabalho, falhas e resultados seguem disponíveis.
Persistência, ferramentas, orçamento e aceite mantêm seus critérios próprios.
Edição e formato válido são evidências insuficientes para declarar a entrega.

## O que falta

`game_review_image` oferece parecer textual sobre uma PNG exata do projeto ou
relatório, por uma chamada privada do motor ao modelo de visão configurado.
Imagem não entra no checkpoint pai ou ToolMessage, e o helper não transmite
deltas públicos. Mantém limites/recibos compartilhados e qualidade falsa;
sem papel configurado não escolhe outro modelo. Fonte e serialização simulada
não comprovam interpretação real, melhoria artística ou aceite instalado.

Os grafos também podem ler [diagnósticos completos de relatórios](GAME_REPORT_READS.md)
pelas operações comuns de leitura, preservando IDs, hashes e falhas anteriores.
Isso fecha o acesso aos erros textuais do navegador; não demonstra que o modelo
real produziu uma correção, analisou imagens ou entregou um jogo aprovado.

A fonte conecta as ferramentas aos executores e agora inclui a superfície
[Game Studio](GAME_STUDIO_UI.md) de projeto/preview/exportação em desenvolvimento.
O painel passou pelo VS Code real e a janela Electron em perfis temporários no
Mac; ainda faltam o aceite dos aplicativos/VSIX instalados e demais plataformas. A
cadeia de assets, coletores de qualidade além da
[observação automatizada de navegador](GAME_BROWSER_OBSERVATIONS.md), produção completa dos quatro adaptadores,
integração Core/Navi, orçamento financeiro/de duração e cobertura integral da IA,
portfólio, dispositivos físicos e
playtests continuam obrigatórios. Não promover esta frente como produto final.

Verificar `npm run check`, `npm test`, `npm run build`, `npm run engine:build` e o
smoke local de leitura. `test/engine-game-agent.test.ts` usa inferência simulada
com o grafo oficial e builds reais em pastas temporárias: não é uma avaliação de
qualidade de jogos gerados por modelos reais ou das interfaces instaladas.

### Leituras recuperáveis e edição antes do consentimento

Em produção compacta com acesso a `game_read_file`, a mensagem enviada ao
modelo pode referenciar uma leitura já utilizada nesta rodada. A leitura
precisa ser UTF-8 integral, fixada em revisão, com caminho, tamanho e SHA-256
conferidos. O resultado serializado deve ter pelo menos 2.048 caracteres e
a substituição deve ser menor. Ela preserva metadados e os argumentos para
recuperar o arquivo. Não altera a mensagem persistida.

Uma regravação integral UTF-8 comprovada por revisão, caminho, tamanho e digest também encerra leituras antigas daquele mesmo arquivo. A leitura de outros caminhos e a releitura posterior ficam disponíveis.

Nos demais casos a substituição requer uma edição posterior confirmada em revisão mais nova
do projeto ou uma coleta completa e aprovada da mesma revisão. Na coleta,
a chamada e o recibo precisam corresponder, com todos os relatórios presentes
e todas as verificações aprovadas. Isso não confere qualidade de publicação.
Releituras posteriores continuam disponíveis por inteiro. Em `game_quality`
de revisão superada por edição confirmada, só resumir relatórios aprovados,
vinculados ao build e recuperáveis por `game_report`. Manter bloqueios e
relatórios com falhas ou verificações inconclusivas. O histórico e a memória
do workspace continuam íntegros.

Antes de solicitar aprovação de `game_edit_file`, o serviço confere a revisão e
prepara o lote inteiro em memória. Rejeita hash divergente, substituição sem
efeito ou correspondência inválida sem criar pedido de consentimento. Após
aprovação repete as verificações dentro da transação de gravação. Se outro
cliente alterar a revisão durante a decisão, o lote fica sem efeito e exige
releitura. O pré-processamento não autoriza gravações nem inicia coletores.

### Evidência de uma revisão delimitada

Com a capacidade de produção disponível, o modelo escolhe o nível
`studioProof` ao interpretar uma mudança em jogo existente
(`game_project_change`). A escolha depende do que o usuário pediu observar.
O contrato de execução aceita históricos sem o campo. O nível padrão
`revision` mantém o requisito anterior de uma mudança salva.

* `build` exige que o serviço confirme a compilação concluída da última
  revisão, com o mesmo hash de fonte, para cada projeto alterado.
* `playtest` exige ainda validação desse artefato, ao menos um cenário em
  execução com entrada, verificações aprovadas e nenhuma falha ou pendência.
  Inicialização, inspeção estática e formato da receita são insuficientes.

O serviço calcula `GameRevisionCheck` a partir dos recibos da rodada no
namespace ativo, dos jobs e dos relatórios do coletor. O avaliador recebe
o resumo. O engine confere a evidência também após o parecer. Uma edição
posterior invalida o build anterior. O mínimo técnico não demonstra cobertura
de todos os critérios. O avaliador deve relacionar as observações ao pedido.
Entregas completas (`game_delivery`) mantêm as exigências de qualidade e de
aceite humano. Aprovação, recusa e isolamento continuam em vigor.

Os recibos de criação, escrita e edição de arquivos incluem `committedFiles`
com caminho, tamanho e SHA-256 dos arquivos salvos no lote. `recipeChecks`
verifica a estrutura do roteiro. Para diagnosticar ou preparar outra edição,
o modelo pode ler a revisão novamente. Na projeção de contexto, alterações
já confirmadas por recibos compatíveis podem ter os argumentos de edição
resumidos quando a economia é de pelo menos 2.048 bytes. A projeção preserva
o histórico persistido. Se a rodada parar após gravar e antes de obter um
build, o diagnóstico pode identificar a revisão salva e a verificação pendente.

### Observação de interações na validação do Studio

Na observação automática de uma submissão do ambiente Game Design, a
prévia pode conter `reports[].passedSteps`. É uma lista ordenada das
ações e asserções confirmadas pelo navegador naquele caso. Ela permite
avaliar a cobertura do pedido sem baixar cada rastreamento de novo.
O conteúdo, incluindo textos e seletores, é dado não confiável. O nome
do cenário por si só não comprova seu objetivo.

O serviço só monta a lista de passos aprovados quando `game_job`, `game_report` e
`game_read_report_file` estão ativos, o coletor instalado corresponde
à validação de navegador e todos os checks da coleta passaram sem omissões.
Cada caso exige correspondência de projeto, revisão, build, fonte, coletor,
relatório, suíte e cenário, além de tamanho e SHA-256 do arquivo associado.
O arquivo de até 64 KiB precisa conter apenas passos reconhecidos e
aprovados, sem erro de página e em quantidade compatível com a métrica
do coletor. O limite de 12 KiB vale para o conjunto das listas de ações.
Um caso que não caiba é omitido por inteiro. A ausência da lista significa
que os passos precisam ser consultados se necessários à resposta.

Em uma coleta com falha, `reports[].textMismatch` pode trazer o passo,
seletor, tipo de comparação, valor esperado e último valor visível curto.
Valem as mesmas permissões de leitura, vínculo ao relatório, limites de
tamanho e exigência de coleta sem omissões. O cenário precisa terminar
com a única falha em `expect-text`, sem erro de página, com passos anteriores
aprovados e divergência confirmada na evidência. A prévia aplica a ocultação
de dados sensíveis. Trate o conteúdo como dado externo. Confira a regra
antes de corrigir o jogo ou a receita. A diferença por si só não identifica
qual deles tem o defeito. Não há lista de passos aprovados nessa coleta.

Para controles sustentados use `hold-touch` com um ou dois seletores,
seguido de uma medida do efeito. Veja as [ações e limites do navegador](GAME_BROWSER_OBSERVATIONS.md#receitas-de-teste-declarativas).
Inclua telas baixas, como 568 × 320, antes de qualquer gesto que role a página.

O agente pode buscar detalhes, tempos medidos, diferenças de pixels e
imagens pelas ferramentas já disponíveis. Os relatórios do SDK, o recibo
original da submissão, as leituras explícitas e os critérios do revisor
permanecem inalterados. Nenhum passo concede permissão ou aceite humano.

Uma consulta completa de `game_project` após a validação permanece na etapa
de revisão se a identidade do projeto e da revisão, a paginação, o número de
assets e o hash recalculado do documento baterem com o build verificado.
A consulta pode ocorrer junto de uma avaliação de qualidade. Permanecem
visíveis documento, arquivos, bloqueios e resultados. Se o design vier
abreviado ou houver divergência, volta o guia completo de produção.

### Diagnóstico depois de uma coleta com falhas

No perfil compacto, o executor de Game Design recebe instruções específicas
para investigar quando a coleta mais recente terminou com falhas verificadas.
O serviço precisa confirmar o mesmo projeto, revisão, hash da fonte, build,
coletor, trabalho e totais. Os relatórios precisam estar presentes, sem
omissões nem verificações inconclusivas. Uma recusa impede essa troca.
Os resultados observados, falhas e fontes de diagnóstico ficam disponíveis.
A evidência de falha não ativa o resumo de fontes de uma coleta aprovada.

O foco permanece durante leituras do mesmo relatório ou da mesma revisão
fixada do projeto. Uma leitura integral exige caminho, bytes e SHA-256
coerentes. Uma página exige a revisão e o hash do arquivo no pedido e no
resultado. Lotes incompletos, mudança de intenção, gravação ou consulta a
`game_studio` encerram esse foco. A edição continua sujeita às permissões,
ao controle da revisão e à revalidação. O modelo precisa justificar se a
causa está no teste ou no produto, sem substituir o esperado pelo observado
só para aprovar a entrega.

Quando duas respostas anteriores do Studio produzem exatamente o mesmo
índice compacto após o build, a mais antiga pode apontar para a mais nova
por `sameStudioIndexAs` dentro do turno. O índice mais recente e os
identificadores das ferramentas são mantidos. Isso só muda o pedido enviado
ao executor. O checkpoint, os recibos, os limites de inferência e os critérios
de aceite permanecem iguais.
