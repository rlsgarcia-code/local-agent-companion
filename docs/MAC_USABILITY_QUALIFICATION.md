# Estabilização do uso do Companion macOS

Blocos `engine`, `companion-macos` e `contracts-sdk`. Base `ef7c185`, branch
`fix/macos-usability`. As fontes estão no motor, serviço, contrato desktop e
host macOS. A versão inicial é candidata de desenvolvimento do Local Companion
Test. A promoção do aplicativo principal depende dos resultados abaixo.

## Falha reproduzida

No Ollama local 0.40.16, o executor qwen3-coder:30b devolveu
`<function=list_workspace>` em `choices[].delta.content` e finalizou com
`stop`. Nenhum `tool_calls` veio nessa resposta. Em uma sonda com o argumento
`directory` declarado, o mesmo Ollama devolveu um `tool_calls` estruturado,
inclusive com streaming. O argumento também permite listar uma subpasta do
workspace. Chamadas antigas sem argumento continuam usando a raiz.

O gate do LangChain compartilha o limite de duas correções entre protocolo e
evidência. Apenas chamadas estruturadas passam pelo ToolNode. O classificador
identifica pedidos que dependem de ler o workspace, e o gate usa resultados
reais da execução. Uma recusa com orientação é aceita apenas no perfil Mac
desktop. Conversas legadas continuam consultáveis e passam a aceitar novos
pedidos após confirmar a pasta.

## Qualificação

- Execute `npm run check`, `npm run engine:check`, compile os testes e use o
  Node fixado no manifesto para os testes do engine e SDK.
- Execute `scripts/test-editor-service.mjs` com o executável do VS Code e
  perfil descartável. O provedor simulado exercita Padrão, Deep e reconexão.
- Execute `scripts/qualify-mac-usability.mjs` após gerar ambos os bundles. O
  ensaio usa o app Electron, Ollama real e workspaces descartáveis. Exija três
  análises consecutivas, uma recusa sem escrita e um único diff com teste
  executado. O seletor de pasta nativo tem resposta simulada no ensaio.
  Use `--approve-edit` para repetir apenas a edição aprovada e seu teste.
- Execute os smokes de preview Docker e navegador separado. Confirme o uso
  pelo app instalado, incluindo fontes, formulário, recusa, envio único e
  recuperação antes da promoção.
- Registre commit, hashes dos bundles, tempos observados, evidências,
  dependências ausentes e resultados. Um passo que estoura o prazo de
  qualificação não é aceito mesmo quando houve progresso intermediário.

## Evidência de 7 de dezembro de 2026

- Local Companion Test `0.13.8.4` instalado e aberto. A assinatura local do
  launcher passa em `codesign --verify --strict`. O manifesto do motor
  ativo tem SHA-256 `923f6f21858131da1fd8e0152b5e7f45172df236e2b098156f86d5a13ad257c8`.
- A integração nativa do VS Code passou em Padrão, Deep e reconexão com
  inferência simulada. O smoke Electron passou com navegador separado,
  preenchimento, confirmação descartada e uma submissão observada.
- A suíte compilada serial terminou com 871 aprovados, zero falhas e um
  ignorado. Um teste Chromium expirou na rodada concorrente e passou no
  ensaio isolado e na rodada serial. Os 42 testes de repositório passaram.
- No Mac com Ollama real, o primeiro ensaio recuperou uma chamada textual,
  listou a pasta e leu o README.md. A resposta final excedeu 420 s. Os logs
  mostraram recargas de dois modelos concorrentes no Ollama. Em um novo
  ensaio com a candidata `0.13.8.2`, três análises consecutivas passaram
  em 444 s, 442 s e 539 s. As respostas citaram arquivos lidos durante as
  execuções. A terceira rodada recuperou duas chamadas em formato inválido.
  A troca de pasta atualizou a árvore. O envio do cenário de edição expirou
  depois da troca de conversa, e o ensaio passou a aguardar essa transição
  antes de preencher o compositor. A latência compromete o uso interativo.
- Na candidata `0.13.8.3`, o ensaio de troca de workspace confirmou que o
  Qwen citou o arquivo sentinela da segunda pasta sem trazer dados da
  primeira. Um teste separado do app confirmou que o CSV anexado ao
  compositor da primeira conversa não apareceu na nova conversa.
- O ensaio com Qwen abriu a aprovação de edição. O motor registrou a
  recusa com orientação e o arquivo ficou intacto. A classificação dessa
  tarefa como plano expôs uma saída antecipada que ignorava a recusa.
  A candidata `0.13.8.4` verifica a recusa antes dessa saída. Os 33
  testes direcionados do gate, workspace e navegador passaram.
- A versão `0.13.8.4` passou na edição aprovada com Qwen real em 545 s.
  O app pediu duas aprovações, alterou um arquivo, executou o teste no Docker
  e mostrou o código de saída zero. A classificação inicial como plano
  persistiu nesse cenário. A suíte serial dessa revisão repetiu 871 testes
  aprovados, zero falhas e um ignorado.
- O comando Node com rede desativada passou com a imagem local
  `node:22-bookworm-slim`. Um ensaio pelo motor compartilhado com inferência
  simulada verificou duas aprovações distintas, um único arquivo alterado e
  um teste executado no Docker real. O primeiro smoke de preview não encontrou
  `alpine/socat:1.8.0.3` e o download pelo daemon ficou sem progresso.
  Após carregar o artefato oficial ARM64 com SHA-256 verificado, o smoke
  passou com resposta em localhost e bloqueio de saída do contêiner.

A promoção continua condicionada à latência do fluxo interativo e à
qualificação integral pelo app, incluindo retomada após fechar a janela e
verificação de formulário de ponta a ponta. Formulários dos ensaios são
fictícios; a página externa da captura não participou da validação.

## Latência e configuração de provedor em 8 de dezembro de 2026

O trabalho continua na branch `fix/macos-usability`, base `d936c8c`, nos
blocos macOS, engine e contratos SDK. O ajuste de listagem e escopo se aplica
ao agente macOS no motor; o gatilho de inspeção é opcional para outros clientes.

- No `eldoria-minecraft`, a listagem recursiva produziu um recibo de 58.465
  bytes. O próximo pedido ao Ollama 0.40.21 tinha 27.532 tokens e ficou
  4 min 50 s processando a entrada até o cancelamento. O teste observou
  somente tempos, estados e tamanhos do caso original.
- A listagem do agente agora retorna os filhos imediatos e pagina por 64
  nomes ou 6 KB. A busca e a árvore do painel mantêm suas entradas separadas.
  A inspeção classificada como resposta recebe ferramentas de leitura, e
  um comando nativo recusado antes de iniciar por falta de justificativa
  retorna um resultado conhecido ao agente.
- A tela mostra o provedor ativo e mantém as mudanças em edição até salvar.
  Na troca, os papéis do provedor anterior ficam fora do rascunho e a
  pesquisa web começa desativada. O teste da tela no Electron usou
  IPC, chave e catálogo simulados. O ajuste de largura mantém Enviar
  acessível com o painel aberto na faixa intermediária.
- No Electron com Qwen real, `scripts/qualify-mac-usability.mjs
  --architecture-only` concluiu a análise de um workspace descartável com
  800 arquivos auxiliares em 11,4 s. Houve leitura confirmada de código
  e resposta visível sem marcas de protocolo. O ensaio mediu essa pasta,
  cuja escala e fontes diferem do workspace original.
- O Local Companion Test `0.13.8.9` está instalado, com launcher assinado
  localmente e motor ativo de SHA-256
  `0ffa2aebf0323084db340043ce8034ccd40a773686e5489857b89915d4471ccb`.
- A suíte serial da revisão imediatamente anterior teve 873 testes
  aprovados, um ignorado e zero falhas. Após o ajuste final de streaming,
  os 14 testes direcionados passaram, incluindo a marca dividida entre
  trechos. O smoke local de roteamento e os 42 testes de repositório passaram.

### Arraste e a espera após leitura de arquivos

Na execução das 10:34 no workspace `companion-platform`, a listagem
retornou 470 bytes. As leituras completas chegaram a 42 KB cada. A última
chamada acumulou 40.561 tokens e levou 5 minutos. A execução foi registrada
como concluída às 10:41.

A candidata Test `0.13.8.10` permite arrastar pelo cabeçalho da conversa e
do painel lateral, preserva os cliques nos botões e mostra a etapa atual
acima do compositor, com tempo desde a última atualização e atalho para o
painel. O agente macOS Padrão recebe trechos de até 4.000 unidades UTF-16
por leitura, com deslocamento para continuar. A leitura de arquivos
usada por edição e outros consumidores continua integral.

Foram aprovados 37 testes direcionados, incluindo a paginação de arquivos
com caracteres Unicode. O ensaio Electron com eventos simulados verificou
as regiões de arraste, cliques, tempo sem atualização e pausa para aprovação.
O ensaio de leitura com Qwen real, em projeto descartável, terminou em 45,6 s.
O smoke de roteamento e os 42 testes de repositório também passaram.
O launcher instalado passa na verificação de assinatura local. SHA-256 do
manifesto ativo `5ee6efcf8be6473e4e966b9fc60a9513166135fbca9eed390607ca055f0ee3d4`.

### Catálogo OpenAI

Na Test `0.13.8.10`, o cache de modelos da OpenAI ficava vazio após
reabrir o processo e os dois seletores dependiam de atualização manual.
O filtro de modelos também precedia famílias com suporte documentado
a Chat Completions. Na `0.13.8.11`, ambos os seletores carregam
`GET /v1/models` pelo SDK e motor existentes. A atualização do catálogo
preserva o modelo ativo. A escolha explícita no seletor rápido grava
a seleção personalizada. Embeddings continuam disponíveis apenas nos
papéis avançados, e modelos especializados ficam fora do seletor de conversa.

Foram aprovados 28 testes direcionados e os 42 testes de repositório.
O ensaio Electron verificou carregamento automático com catálogo vazio,
erro HTTP 403 simulado, atualização manual e escolha explícita. A
assinatura local e a versão do launcher instalado foram verificadas.
A resposta da conta real da OpenAI permanece pendente: o processo estava
aberto, mas a automação nativa não conseguiu identificar sua janela.

### Ferramentas OpenAI no GPT‑6.2

- **Objetivo e bloco:** permitir que o Companion macOS faça a investigação do
  workspace, mostre a resposta em streaming e valide a entrega com o modelo
  escolhido. Bloco principal `companion-macos`, com alteração no motor compartilhado.
- **Fonte:** `fix/macos-usability`, base `dc9e051`. A mudança está em
  `provider-models.ts`, `model-context.ts`, `desktop-runtime.ts` e
  `task-completion.ts`, no pacote `agent-core`.
- **Fronteira:** o GPT‑6.2 Sol e Astra, inclusive snapshots datados, usam a API
  Responses no perfil macOS com OpenAI direta. O SDK oficial transmite chamadas,
  resultados e JSON Schema. O checkpoint local preserva o raciocínio criptografado
  entre chamadas, com `store: false`. A busca web nativa está disponível para
  tarefas de leitura quando habilitada e usa a configuração de domínios do usuário.
  O modelo escolhido, as permissões de ferramentas, os contratos de IPC e as rotas
  dos demais perfis continuam sob as mesmas autoridades.
- **Aceite automatizado:** o motor macOS padrão leu um README de fixture com
  `read_file`, devolveu o resultado e o item de raciocínio à API simulada e
  entregou texto em streaming. O avaliador utilizou JSON Schema. O mesmo teste
  conferiu a ausência ou presença de `web_search` de acordo com o toggle. Um
  teste confirmou que HTTP 400 encerra a tentativa. O smoke de LiteLLM e os 42
  testes do repositório passaram.
- **Instalação Test:** o launcher `0.13.8.12` foi aberto com assinatura local
  verificada. O motor ativo reportou o SHA-256 de manifesto
  `6db2c75821a1e862518774176302c44a536949f1e1d05d1b77276ba8a436c7ea`.
  A instalação preservou o estado e guardou o launcher anterior para rollback.
  O aceite com inferência de uma conta real da OpenAI está pendente.

Referências: [migração do GPT‑6.2 para Responses](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-6.2-sol#migration-quickstart),
[funções](https://developers.openai.com/api/docs/guides/function-calling),
[estado da conversa](https://developers.openai.com/api/docs/guides/conversation-state) e
[SDK oficial para Node.js](https://github.com/openai/openai-node).

### Formatação da resposta em streaming

- **Objetivo e bloco:** renderizar Markdown durante a geração e nas respostas
  salvas do Companion macOS. Base `0e19122` em `fix/macos-usability`.
- **Apresentação:** títulos, listas, tabelas, ênfase e código usam o mesmo
  estilo durante e após a geração. A atualização de texto é agrupada por quadro
  e reaproveita os blocos já exibidos. As tabelas largas rolam dentro da resposta.
- **Fronteira:** apresentação em `desktop/renderer/`. O build inclui o parser e
  sua licença MIT. HTML do modelo é exibido como texto e imagens do modelo
  não carregam recursos. Links exigem clique e usam os fluxos existentes de
  Arquivos e Web. O motor e os contratos de execução usam o mesmo artefato.
- **Verificação:** testes do parser cobrem tabela, código incompleto, HTML
  e destinos de links. O ensaio Electron com eventos simulados conferiu o
  Markdown enquanto o indicador de resposta estava ativo, a transição para
  a resposta final, links e leitura em modo escuro e na janela estreita em
  modo claro.
- **Instalação Test:** o launcher `0.13.8.13` foi instalado e aberto, com
  assinatura local verificada. O processo do motor permaneceu ativo e a
  execução que aguardava reconciliação foi preservada.

### Reconexão do motor durante leitura do workspace

- **Objetivo e fonte:** corrigir, em `companion-macos`, `engine` e
  `contracts-sdk`, a recuperação após perda do processo. Branch
  `fix/macos-usability`, base `71830b5`.
- **Diagnóstico:** o SDK perdeu a conexão local durante a rodada. Após reiniciar,
  o motor encontrou dois recibos iniciados de `read_file` e um de
  `list_workspace` e os tratou como efeitos incertos. Os registros consultados
  não identificaram o motivo pelo qual o processo anterior parou.
- **Fronteira:** o motor reconhece as leituras locais verificadas pelo perfil Mac
  Padrão e guarda seus recibos como `interrupted_read`. O replay exige o
  checkpoint, os mesmos argumentos e o mesmo workspace. Escritas, comandos,
  ferramentas de outros perfis e recibos sem identidade continuam exigindo
  reconciliação quando o resultado é incerto. A retomada explícita reutiliza a
  rodada, incluindo a seleção original de provedor. O cliente não inicia nova
  inferência ao reabrir uma rodada que aguarda o usuário. Os observadores do
  painel acompanham todos os resultados das ferramentas paralelas.
- **Verificação:** o teste com SDK OpenAI simulado fechou o serviço depois de
  gravar o recibo iniciado, reabriu o SQLite e retomou a mesma rodada. Verificou
  a concessão de credencial em memória após reinício, a entrega ao modelo do
  resultado vinculado à chamada original e a liberação do workspace. Os testes
  também cobrem lote misto de leitura/escrita, cancelamento e falha de ferramenta
  paralela enquanto outra segue ativa.
- **Instalação Test:** `0.13.8.14` com assinatura local verificada e motor
  ativo de SHA-256
  `5612ad6c29dd801e0551e61d0ab0b30cece174ae5078a048fe12a1b700d2cda6`.
  O banco do app mostra a rodada original em `awaiting_host`,
  à espera de Retomar. Não houve nova inferência na conta do usuário durante
  a instalação.

Referência: [persistência e checkpoints do LangGraph](https://docs.langchain.com/oss/javascript/langgraph/persistence).

### Identificação do provedor no painel de execução

- **Objetivo e fonte:** exibir o provedor usado pela rodada no Companion macOS.
  Branch `fix/macos-usability`, base `c341327`. Mudança em
  `packages/agent-core/src/desktop-runtime.ts` e `desktop/renderer`.
- **Diagnóstico:** a rodada retomada foi concluída com OpenAI e executor
  `gpt-6.2-sol`. A especificação durável registrou a rota oficial da OpenAI.
  O painel exibia “Modelo local respondeu” para qualquer provedor e o prompt
  do agente citava Ollama mesmo na execução OpenAI.
- **Correção:** os eventos novos exibem o provedor da rodada e o alias usado.
  Rótulos antigos sem identificação do provedor aparecem com texto neutro.
  A apresentação do estado inicial e o rodapé também refletem a configuração.
- **Verificação:** 33 testes direcionados e smoke de roteamento LiteLLM.
  A assinatura local do launcher Test `0.13.8.15` e o manifesto ativo do motor
  foram verificados. SHA-256
  `b5e426b8f05b7aa5746cef8bc5ef2f362f9c36fe2f890df8eb944a50a23f1103`.

### Memória de leituras e pesquisas do workspace

- **Objetivo e fonte:** bloco `companion-macos`, com motor e SDK compartilhados.
  Branch `fix/macos-usability`, base `8712aa6`. A aba **Memória** organiza as
  leituras por pasta, arquivo e pergunta, e as consultas Web por pergunta.
- **Contrato:** `workspace.memory.list` filtra por tipo, caminho e palavras
  e pagina por cursor. `workspace.memory.get` abre um registro. O serviço
  delimita ambos pelo registro autenticado do workspace. A interface usa
  IPC restrito à janela principal. As rotas são aditivas e exclusivas do Mac.
- **Registro:** leituras de texto bem-sucedidas de `read_file` no Padrão e no
  workspace do Deep, resultados SearXNG e consultas/fontes que a OpenAI
  disponibiliza são gravados no SQLite local. A resposta concluída da rodada
  é associada aos seus registros. O armazenamento deduplica por rodada e
  chamada, limita os trechos a 24.000 unidades UTF-16 e a resposta a 64.000.
  Arquivos reconhecidos como sensíveis são excluídos da memória. O histórico
  começa na versão instalada e não reconstrói consultas antigas.
- **Recuperação:** a ferramenta `recall_workspace_context` lista registros
  e recupera detalhes por ID. O contexto da rodada recebe seis referências
  recentes, com caminho ou consulta, pergunta e data. Os registros são
  históricos, e o agente continua podendo ler e pesquisar com as permissões
  existentes. A busca local não exige embeddings nem outra chamada ao provedor.
- **Verificação:** testes do motor cobrem captura, associação da resposta,
  reinício, deduplicação, paginação, isolamento e pesquisa web hospedada.
  O ensaio Electron conferiu árvore, pesquisa, filtro e modal.
- **Instalação Test:** `0.13.8.16` aberta e com assinatura local verificada.
  SHA-256 do manifesto ativo
  `44c17502be9a7c8c08fe72ae35b0808c747bc02f3964aacaa8be9e574bbeac52`.

### Histórico de conversas delimitado pela pasta

- **Objetivo e fonte.** Bloco `companion-macos`, branch
  `fix/macos-usability`, base `b17f02f`. Na troca de pasta, a conversa ativa,
  as conversas fixadas e a busca usam apenas o histórico do workspace atual.
- **Persistência e contrato.** `desktop/state-store.ts` valida a pasta ativa
  ao recuperar uma conversa e limita o histórico projetado por
  `desktop/main.ts`. O renderer reinicia o filtro e as atividades da pasta
  anterior e conserva os rascunhos por conversa. O atalho **Conversas sem
  pasta** abre o histórico legado, onde o usuário pode vincular cada conversa
  a uma pasta escolhida. O IPC do desktop acrescenta a disponibilidade desse
  histórico. O código do motor e o contrato do SDK permanecem iguais.
- **Verificação.** A suíte passou com 886 testes unitários e de integração,
  42 testes de repositório e um teste pulado. A regressão cobre reabertura,
  seleção e fixação fora da pasta e resposta tardia em outra conversa.
  O Electron executou o build candidato com perfil descartável, picker de
  teste e motor local. Validou a ida e volta entre duas pastas, o rascunho,
  o bloqueio de seleção por IPC e o vínculo explícito de conversa antiga.
- **Instalação Test.** `0.13.8.17` aberta e com assinatura local verificada.
  O motor continuou no mesmo processo, com SHA-256 de manifesto
  `44c17502be9a7c8c08fe72ae35b0808c747bc02f3964aacaa8be9e574bbeac52`.

### Continuação de uma fonte arquivada pelo agente

Em `recall_workspace_context`, a vista `source` retorna até 10.000 unidades
UTF-16 por chamada. `nextSourceOffset` avança dentro do trecho armazenado
com o mesmo ID e `sourceOffset`. A página tem limites próprios em `sourceWindow`.
A faixa do arquivo original usa as unidades da leitura. Os números não são
intercambiáveis. O armazenamento guarda até 24.000 unidades. `storageTruncated`
indica que só uma parte da leitura ficou disponível. A última página isolada
continua parcial. Ao trocar ou remover a fonte, a próxima página permanece
histórica ou deixa de existir. Essa consulta usa o arquivo já armazenado,
sujeito ao isolamento do workspace e à verificação de versão a cada chamada.
O contrato público, os dados persistidos e os clientes permanecem compatíveis.

### Cobertura de leituras no contexto do executor

Em leituras locais do Deep, o serviço confere a janela de linhas que o
middleware do SDK entregou. O início é zero e o fim é exclusivo. Uma página
de linhas 61 a 210 é registrada com início 60 e fim 210. Avisos, cortes,
inconsistências e formatos desconhecidos conservam a cobertura indeterminada.
A leitura padrão usa o intervalo UTF-16 do artefato. A recuperação da fonte
distingue a cobertura registrada da parte disponível após o corte do texto.
O recorte histórico no prompt conserva a faixa e a referência de recuperação.
A validade atual segue sujeita à conferência de versão na pasta autorizada.
Sem alteração de dados antigos, permissão, retomada ou contrato público.

### Consulta seletiva da memória do workspace

- **Objetivo e fonte.** Blocos `companion-macos` e `engine`, branch
  `fix/macos-usability`, base `17b2bae`. Os modais de arquivo e Web
  abrem com o conteúdo da consulta. **Contexto da rodada** revela a
  pergunta original e a síntese compartilhada pelas leituras da rodada.
- **Ferramenta.** Em `packages/agent-core/src/workspace-memory.ts`,
  `recall_workspace_context` aceita `view` ao consultar por ID.
  `source` (padrão) retorna o trecho ou os resultados arquivados,
  `round_context` retorna a pergunta original e os metadados da leitura,
  e `round_answer` retorna a síntese final. Os registros existentes
  continuam disponíveis no mesmo workspace. O esquema SQLite e o SDK
  conservam a forma anterior.
- **Verificação.** O teste do agente compara os campos retornados em cada
  modo, inclusive o tamanho do trecho e a ausência de um registro. No
  Electron, o teste do modal verificou a abertura padrão, o acionamento por
  teclado, a reabertura em outro documento e a consulta Web. A suíte
  passou com 887 testes unitários e de integração, 42 de repositório
  e um pulado.
- **Instalação Test.** `0.13.8.18` aberta, assinatura local verificada e
  motor ativo com SHA-256 de manifesto
  `f6d91f6bcd521f645930ba8f4bc92e9ad22080842d76b3d161dd077606f518c5`.

### Resposta específica por trecho lido

- **Objetivo e fonte.** Blocos `engine` e `companion-macos`, branch
  `fix/macos-usability`, base `f8112aa`. Depois de verificar uma rodada,
  o runtime gera uma resposta para cada leitura de arquivo elegível. A
  invocação LangChain recebe a pergunta original e um único trecho salvo
  com até 16.000 unidades UTF-16. Usa o provedor e o avaliador configurados,
  sem ferramentas, histórico, outros documentos ou síntese da rodada.
- **Execução e armazenamento.** As análises opcionais usam a contabilidade
  da rodada sem pedir renovação de orçamento. Há até duas análises simultâneas
  e um prazo total de 60 s. O SQLite reserva o ID da leitura antes de
  invocar o modelo para evitar repetições automáticas após interrupção. A
  resposta específica usa uma tabela aditiva e isolamento por workspace.
  Leituras antigas, sem evidência ou cuja análise não termina conservam o
  trecho e exibem a ausência de resposta específica.
- **Interface e contrato.** O modal de leitura abre em **Resposta sobre o
  trecho**. Os controles **Contexto da rodada** e **Trecho lido** revelam
  respectivamente a síntese compartilhada e a fonte bruta. O campo aditivo
  `sourceAnswer` separa as duas respostas. A ferramenta
  `recall_workspace_context` usa `source_answer` por padrão para arquivos.
  As outras vistas e o comportamento de consultas Web são preservados.
- **Verificação.** Testes de armazenamento e motor confirmam uma invocação
  isolada por trecho, persistência sem duplicação e recuperação de uma leitura
  interrompida com o provedor simulado. O Electron confirmou duas respostas
  distintas e controles recolhidos ao abrir o modal.
- **Instalação Test.** `0.13.8.19` aberta, assinatura local verificada e motor
  ativo com SHA-256 de manifesto
  `2d5f4c5f9e4ad35c88ff9db3ef0ee421326af784b0cd09ebaab84d5c9cae12f6`.

### Arquivar, restaurar e excluir conversas no Mac

- **Objetivo e fonte.** Bloco `companion-macos`, branch
  `fix/macos-usability`, base `4adb4fa`. O menu de cada conversa preserva
  a opção de fixar e acrescenta arquivamento e exclusão. **Arquivadas** mostra
  as conversas arquivadas da pasta atual. O usuário pode ler o histórico
  arquivado e restaurar a conversa para voltar a enviar mensagens.
- **Persistência e limites.** `desktop/state-store.ts` persiste o estado de
  arquivo e escolhe outra conversa da mesma pasta ao arquivar ou excluir a
  ativa. A exclusão exige confirmação nativa e remove a conversa do histórico
  do desktop. Relatórios de execução, recibos, memória do workspace e dados
  existentes de migração continuam em seus respectivos repositórios locais.
  Arquivamento e exclusão preservam a conversa que tem execução pendente.
  O contrato do desktop ganha um campo opcional. O build do motor é o mesmo.
- **Verificação.** O teste de persistência cobre reabertura, isolamento entre
  pastas, restauração, fixação e exclusão. O Electron executou os handlers
  reais do menu e da persistência com escolhas nativas simuladas e perfil
  descartável. Verificou leitura arquivada, cancelamento da confirmação e
  exclusão confirmada sem afetar a conversa de outro workspace.
- **Instalação Test.** `0.13.8.20` aberta, assinatura local verificada. O
  mesmo processo do motor permanece ativo com SHA-256 de manifesto
  `2d5f4c5f9e4ad35c88ff9db3ef0ee421326af784b0cd09ebaab84d5c9cae12f6`.

### Timeout ao interpretar um pedido com OpenAI

- **Objetivo e fonte.** Blocos `engine` e `companion-macos`, branch
  `fix/macos-usability`, base `ece627a`. Na ocorrência do workspace
  `ar-panorai`, o motor registrou `request_timeout` após aproximadamente
  10 s, antes de executar ferramentas. O SDK não preservou informação
  suficiente para identificar a causa original do transporte.
- **Correção.** O runtime Mac permite uma única nova invocação da classificação
  inicial da OpenAI quando o callback oficial identifica o timeout. Ela usa
  o mesmo modelo, rota, pedido, orçamento e sinal de cancelamento. A opção
  não se aplica a ferramentas, avaliação final, erros HTTP ou outros
  provedores. Uma falha terminal encerra a atividade de interpretação.
  Na interface, a chegada de uma resposta final com falha encerra também
  atividades ainda marcadas como ativas na conversa.
- **Verificação.** 40 testes direcionados passaram. O OpenAI simulado atingiu
  timeout de conexão na primeira chamada e concluiu a leitura na segunda.
  Os grafos Standard e Deep também cobriram timeout terminal e a política
  de tentativa do Ollama. O Electron verificou a indicação de falha e o
  envio novamente disponível.
- **Instalação Test.** `0.13.8.21` aberta e assinatura local verificada,
  motor ativo com SHA-256 de manifesto
  `b6096f38d39a7319fab4a731da1a99d92bb791770f03c2eb1c3957ce787d23c9`.

Referência: [modelos e recuperação de conexão no LangChain](https://docs.langchain.com/oss/javascript/langchain/models#connection-resilience).

### Gestão da memória do workspace

- **Objetivo e fonte.** Blocos `engine` e `companion-macos`, branch
  `fix/macos-usability`, base `da45502`. A árvore mostra a pergunta de cada
  leitura com data e hora. A posição do trecho continua nos detalhes da fonte.
- **Operações.** `workspace.memory.delete` apaga um registro pelo ID e
  `workspace.memory.clear` limpa leituras e pesquisas web do workspace
  autenticado. O motor remove as respostas específicas associadas e mantém
  a síntese de uma rodada enquanto algum registro dessa rodada ainda existir.
  As operações usam transação, recusam workspaces ocupados e preservam
  conversas, arquivos do projeto e recibos de execução.
- **Interface.** A janela principal pede confirmação nativa e confere o
  workspace escolhido antes da ação. **Apagar registro** fica no modal.
  **Limpar memória** vale para os dois tipos de memória e todos os registros,
  mesmo com filtro ou paginação. A ferramenta do agente continua só de leitura.
- **Verificação.** O teste do motor cobriu isolamento, remoção de respostas,
  limpeza idempotente e proteção de rodadas ativas. O Electron verificou
  dois registros com a mesma pergunta, cancelamento, exclusão individual
  e limpeza das duas categorias com filtro ativo, usando registros simulados.
- **Instalação Test.** `0.13.8.22` aberta e assinada localmente. Motor
  ativo com SHA-256 de manifesto
  `f2085480460af878cec212c880b276ea94ebf8f96f00a4ed9f275acc6baf6fb9`.

### Atalhos das ações para a memória

- **Objetivo e fonte.** Blocos `engine` e `companion-macos`, branch
  `fix/macos-usability`, base `2c2a32c`. O evento de uma leitura bem-sucedida
  ganha o ID opcional do registro de memória depois da gravação. O vínculo
  usa o identificador da chamada da ferramenta. Pesquisas web também recebem
  vínculo quando o motor salva um registro, incluindo a pesquisa hospedada.
- **Interface e contrato.** **Ver na memória** abre o registro diretamente
  na atividade ao vivo ou no painel aberto pelo botão **Ações** da resposta.
  O ID fica salvo com as atividades, incluindo a projeção reconstruída ao
  retomar uma rodada. O trecho pode ser aberto antes de terminar a análise.
  O modal aberto recebe a resposta salva ao fim da rodada. A consulta usa
  apenas o motor local e o workspace autenticado. Registros apagados exibem
  aviso ao abrir. Atividades antigas sem ID continuam disponíveis.
- **Verificação.** O teste do motor associou a leitura recuperada após
  reinício ao registro correto antes do evento terminal. O teste do desktop
  verificou que o ID sobrevive ao reabrir o histórico. O Electron confirmou
  o atalho em execução, a atualização do modal, o acesso pelo histórico e
  a mensagem de registro removido, com dados simulados.
- **Instalação Test.** `0.13.8.23` aberta e assinada localmente. O motor
  ativo usa SHA-256 de manifesto
  `f07590e7eccdc7f0c2adfe418eefb85f9f6b3694e8b1cf9cef5abecb24dab3b5`.

Referência: [mensagens de ferramenta no LangChain](https://docs.langchain.com/oss/javascript/langchain/messages#tool-message).

### Resposta sobre o trecho durante a execução

- **Objetivo e fonte.** Blocos `engine` e `companion-macos`, branch
  `fix/macos-usability`, base `c6a3180`. A gravação da leitura aciona a análise
  da memória enquanto o agente continua a rodada. Cada análise usa a pergunta
  original e o trecho daquele arquivo.
- **Execução e interface.** O motor reaproveita o avaliador configurado e a
  contabilidade da rodada, com até duas análises simultâneas e sem solicitar
  renovação de orçamento. O modelo roda fora do contexto do grafo principal.
  O modal indica quando a análise ou a síntese ainda está em andamento e
  consulta o registro ao chegar a notificação de atualização da atividade.
  A gravação continua vinculada ao registro e ao workspace no SQLite. O motor
  preserva a leitura quando a análise opcional falha ou é interrompida.
- **Verificação.** Os testes direcionados cobrem a gravação antes do estado
  terminal e a retomada de uma leitura interrompida. O Electron confirmou
  a resposta específica no modal antes da conclusão e a síntese na sequência.
- **Instalação Test.** `0.13.8.24` aberta e assinada localmente, com SHA-256
  de manifesto do motor
  `41ad635c7aef34b71b940cc84b0a0ae279037702581b551a5b72fdc0b0b9a7d0`.

### Pergunta orientada ao documento e contexto reutilizável

- **Objetivo e fonte.** Blocos `engine` e `companion-macos`, branch
  `fix/macos-usability`, base `54d758d`. A leitura Standard pode enviar
  uma pergunta própria em `read_file`. A análise trabalha com a pergunta
  da rodada, o caminho do arquivo, o trecho e o contexto histórico salvo
  apenas para aquele caminho e workspace. Leituras sem pergunta própria,
  incluindo as do Deep, recebem uma pergunta específica nessa análise.
- **Memória e contrato.** O evaluador usa saída estruturada do LangChain
  para persistir pergunta, resposta sobre o trecho e contexto do documento.
  O contexto é histórico e pode ser reaproveitado pela análise seguinte
  ou consultado com `recall_workspace_context` na vista
  `document_context`. As colunas novas são aditivas. Apagar uma leitura
  remove o contexto associado a ela. Consultas antigas continuam legíveis.
- **Interface.** A lista prioriza a pergunta específica. No modal,
  **Pergunta ao documento** e **Contexto do documento** ficam separados da
  solicitação geral e da síntese em **Contexto da rodada**. O caminho serve
  como pista inicial enquanto não houver contexto salvo.
- **Verificação.** Testes de motor cobrem contexto por caminho, pergunta
  específica, busca, isolamento e retomada. O Electron verificou a pista
  e a atualização dos campos durante a rodada.
- **Instalação Test.** `0.13.8.25`, SHA-256 do manifesto de motor
  `9d073a5f9ddf56a0d88a5c50dbe62d13c2864668ddfcb74b6869ab248441317c`.

Referência: [saída estruturada do LangChain](https://docs.langchain.com/oss/javascript/langchain/models#structured-output).

### Planejamento da pergunta antes da leitura

- **Objetivo e fonte.** Blocos `engine` e `companion-macos`, branch
  `fix/macos-usability`, base `ce8499b`. Antes da leitura, o avaliador
  configurado recebe o pedido da rodada, o caminho relativo, o nome, a
  extensão, as pastas e o resumo histórico daquele arquivo no workspace.
  Na primeira leitura, usa a estrutura do caminho como pista. O modelo
  formula a pergunta e a análise posterior usa somente o trecho lido
  como evidência para respondê-la.
- **Execução e contrato.** O planejamento atende às leituras do workspace
  no Standard e no Deep. Usa o provedor e o orçamento da rodada e pode
  fazer uma chamada extra por caminho e sugestão distintos. Um recibo
  permite reaproveitar a pergunta e evita repetir uma chamada cujo
  resultado se perdeu em um reinício. A leitura pode prosseguir se o
  planejamento ficar indisponível. A análise posterior pode usar a
  sugestão do agente ou formular a pergunta com o trecho já disponível.
  O contexto e os resultados continuam no contrato existente de memória.
- **Verificação.** O teste com provedor simulado conferiu o conteúdo
  enviado ao modelo antes da leitura com e sem resumo salvo, a retomada
  após interrupção e o reaproveitamento da pergunta na resposta específica.
  A suíte aprovou 935 testes e pulou um teste opcional de navegador.
- **Instalação Test.** `0.13.8.26` aberta, com assinatura local verificada
  e motor ativo com SHA-256 de manifesto
  `4ac931d07f9e3d66403ffe33e20ea4521bebe41d1bc6e3be84202499026817b1`.

### Continuidade, recuperação de memória e progresso

- **Fonte e escopo.** Blocos `engine` e `companion-macos`, branch
  `fix/macos-usability`, base `f01c176`. O motor considera o objetivo
  pendente e as capacidades atuais do navegador na interpretação. O Mac
  oferece continuação no mesmo chat após habilitar a capacidade indicada.
  Aprovações em uma execução ativa mantêm os recibos e o checkpoint existentes.
  O verificador da execução distingue inspeção, clique e observação posterior.
- **Memória.** O executor recebe até seis registros relevantes filtrados
  pelo objetivo e pelo pedido da rodada. A recuperação valida a identidade
  do arquivo quando o registro contém metadados de versão. Registros antigos
  continuam históricos. O serviço reaproveita a resposta específica para
  trecho e pergunta iguais e preserva ambos os registros no histórico.
- **Progresso.** O Mac recebe atividades de interpretação, busca de memória,
  preparação da leitura e verificação. O motor libera a conversa quando
  salva a resposta. A fila opcional de análise roda no serviço usando a
  alocação existente. A aba Memória mostra as análises pendentes e o modal
  atualiza o registro. Após reinício, análises interrompidas aparecem como
  indisponíveis e mantêm o trecho, a pergunta e qualquer resultado já salvo.
- **Compatibilidade.** Campos opcionais e colunas aditivas preservam
  conversas e registros existentes. Eventos de texto e cursores mantêm
  o contrato. O perfil Mac continua responsável pelas permissões do navegador.
  Referências de implementação: [streaming](https://docs.langchain.com/oss/javascript/langchain/streaming)
  e [HITL](https://docs.langchain.com/oss/javascript/langchain/human-in-the-loop).
- **Verificação.** A suíte aprovou 938 testes e pulou um teste opcional.
  O motor exercitou navegador simulado nos agentes Standard e Deep,
  recuperação de leitura após reinício e análise que termina depois da
  resposta. O Electron conferiu o botão de continuação, mudança de fase,
  atualização da memória e Markdown ao vivo com dados simulados.
  Uma regressão adicional no transporte Responses confirmou que o executor
  recebe o contexto antes de escolher a ferramenta e conclui com uma consulta
  a um registro atual, sem fazer nova leitura do arquivo.
- **Instalação Test.** `0.13.8.27` aberta, com assinatura local verificada
  e manifesto ativo com SHA-256
  `fdb68306a4977469982e9223e6eaba2b86f1d006d50c6ca567d2dbde80221554`.
  A latência com provedores reais depende de uma rodada de aceite.

### Coluna de execução ao lado da conversa

- **Fonte e escopo.** Bloco `companion-macos`, branch
  `fix/macos-usability`, base `8c8aa0a`. A coluna de execução fica entre
  a conversa e o painel de contexto. Abre ao iniciar uma rodada ou pelo
  botão de execução no cabeçalho. Cada painel tem controle de fechamento
  próprio. Atividade, alterações e comandos ficam na coluna de execução,
  incluindo os atalhos nos resultados salvos.
- **Verificação.** 61 testes direcionados passaram. O Electron demonstrou
  coexistência com Web, Arquivos e Memória, fechamento independente,
  acesso aos resultados salvos e Markdown ao vivo. A geometria foi
  verificada na janela ampla e na largura mínima de 980 px.
- **Instalação Test.** `0.13.8.28` aberta com assinatura local verificada.
  Reutiliza o manifesto de motor da versão anterior.

### Esquema de saída estruturada da interpretação

- **Fonte e escopo.** Bloco `engine`, branch `fix/macos-usability`,
  base `1a9c255`. A OpenAI rejeitava a interpretação antes de executar
  ferramentas porque `target` não constava de `required`.
- **Correção.** Os esquemas de interpretação e revisão aceitam um alvo
  concreto ou `null`. A geração do JSON Schema inclui todas as propriedades
  em `required`. O parser mantém os valores padrão para entradas antigas
  sem esses campos. O motor mantém o mesmo provedor e transporte.
  [Requisitos de saída estruturada da OpenAI](https://developers.openai.com/api/docs/guides/structured-outputs#all-fields-must-be-required)
- **Verificação.** As regressões inspecionam o JSON emitido pelo SDK em
  Chat Completions e Responses. Exercitam interpretação sem alvo, revisão
  com alvo e continuidade até a leitura de arquivo, com provedores simulados.
  Os 37 testes direcionados passaram.
- **Instalação Test.** `0.13.8.29` aberta com assinatura local verificada
  e motor ativo com manifesto SHA-256
  `3a6965217bc534dc3692aee6abf80cd68830ad6c30944ec246518647463fbca1`.

### Recuperação de conexão na interpretação

- **Fonte e escopo.** Bloco `engine`, cliente desktop, branch
  `fix/macos-usability`, base `88949e5`. O recibo da rodada no Mac
  registrou `connection_interrupted` com `ECONNRESET` antes de acionar
  qualquer ferramenta. A origem da queda não foi identificada.
- **Correção.** O runtime reutiliza a segunda tentativa da interpretação
  inicial com OpenAI quando a conexão cai. A coluna de execução mostra a
  nova tentativa na fase de interpretação. A rodada continua com a mesma
  configuração e a regra se limita à etapa anterior ao uso de ferramentas.
- **Verificação.** 93 testes passaram. O transporte simulado confirmou
  resposta em streaming e conclusão após a reconexão, falha terminal após
  duas quedas e erro HTTP 400 sem nova tentativa. A validação também cobriu
  o timeout existente e a classificação de falhas do motor.
- **Instalação Test.** `0.13.8.30` aberta com assinatura local verificada
  e motor ativo com manifesto SHA-256
  `ae12ad254feabadb92f562faf998e08e3fdad6e5b57a23f41dbe27bb632bef8c`.
  O aceite com uma chamada real à OpenAI segue pendente.

### Serialização dos esquemas estruturados do motor

- **Objetivo e fonte.** Desbloquear a interpretação do pedido no Mac
  quando a OpenAI rejeita a representação de `target`. Bloco `engine`,
  repositório Companion, branch `fix/macos-usability`, base `8c2937e`.
- **Correção.** O adaptador envia JSON Schema explícito, sem referências
  a definições reutilizadas, com propriedades obrigatórias e `target`
  aceitando texto ou `null`. O Zod continua validando as respostas e
  aplicando os valores anteriores para entradas legadas. O adaptador
  atende interpretação, revisão, verificação e memória de arquivos.
  A mudança é interna ao motor e independe da interface ou do endpoint.
- **Aceite e verificação.** Os testes inspecionam o corpo HTTP emitido pelo
  SDK em Chat Completions e Responses, incluindo interpretação, revisão,
  verificação e memória. Reproduziram a falha antes da correção e passaram
  com o novo adaptador. Os 65 testes direcionados e os 42 de repositório
  passaram. As chamadas aos provedores foram simuladas.
- **Instalação Test.** `0.13.8.31` aberta com assinatura local verificada
  e manifesto do motor ativo com SHA-256
  `823bfc13c4a562dfc6be2a9bb1efa1316786b69dc38a94a62a36d2678e19b20e`.
  O aceite com a OpenAI real segue pendente.

### Propostas de correção na conversa

- **Objetivo e fonte.** Entregar o diagnóstico e a correção proposta na
  conversa, preservando os arquivos. Blocos `engine` e `companion-macos`,
  repositório Companion, branch `fix/macos-usability`, base `31cc35b`.
- **Causa.** A rodada instalada com OpenAI foi classificada como `plan`.
  Após a primeira verificação, a orientação genérica de recuperação pedia
  uma alteração e as ferramentas de escrita ainda estavam disponíveis.
  O usuário recusou a edição, que apareceu concluída porque a recusa foi
  registrada como saída bem-sucedida. A rodada registrou zero alterações.
  O chat comum acrescentava também uma instrução de Game Studio ao pedido.
- **Entrega.** O motor usa o contrato semântico para restringir propostas
  às ferramentas de inspeção registradas no Mac e avaliar a resposta
  escrita. Recusas das ferramentas desktop são resultados de erro no
  grafo e em seus recibos, com a orientação livre associada à chamada
  correspondente. O chat comum envia o texto e as fontes compartilhadas
  pelo usuário. O catálogo do perfil de produção contém a orientação
  específica de Game Studio. O contrato de IPC e o catálogo dos outros
  clientes foram preservados.
- **Verificação.** 67 testes direcionados e 42 testes de repositório
  passaram. A regressão simula o diagnóstico, a revisão da proposta e uma
  tentativa indevida de edição. Confirma leitura, ausência de aprovação,
  arquivo intacto e proposta entregue. O teste de reconexão confirma o
  recibo de recusa e a orientação livre para uma edição solicitada.
- **Instalação Test.** `0.13.8.32` aberta com assinatura local verificada
  e manifesto de motor ativo com SHA-256
  `da5c026dfe2fb0ffe7d608d61461f1953b46edf2dd97a747a1f119266120d731`.
  A rodada corrigida com OpenAI real segue pendente.

### Conclusão de propostas após uma recusa

- **Objetivo e fonte.** Preservar a resposta escrita e as restrições da
  decisão do usuário. Bloco `engine`, perfil macOS, repositório Companion,
  branch `fix/macos-usability`, base `4f8f41b`. Mudanças internas ao motor,
  sem migração nem API pública nova.
- **Causa observada.** Uma recusa abortava a verificação mesmo quando a
  resposta escrita já podia ser sustentada por outras evidências. Em uma
  rodada instalada posterior, sem recusa, o verificador ainda exigiu uma
  implementação de uma proposta já classificada como plano. O Mac
  descartou a resposta escrita ao apresentar o resultado incompleto.
- **Correção.** No Mac, propostas e respostas de inspeção continuam
  sujeitas às permissões da rodada e podem usar outras evidências após
  uma recusa. A verificação recebe o pedido e evidências pertinentes ao
  texto. Quando a verificação falha, o Mac conserva a resposta disponível,
  sinalizada como não verificada. Implementações com aprovação recusada
  mantêm o bloqueio.
- **Verificação.** 111 testes direcionados e 42 do repositório passaram.
  Regressões cobrem evidência alternativa depois de recusa, preservação
  de proposta quando a revisão bloqueia e reconexão em edição recusada.
- **Instalação Test.** `0.13.8.33` aberta com assinatura local verificada
  e manifesto ativo `1dcaa4d85a716e663c948b1b2175bc539f1e699ab06f857a6e876f0aac98f3a0`.
  O novo comportamento ainda aguarda uma rodada com a OpenAI real.

### Memória de trabalho do workspace

- **Objetivo e fonte.** Organizar a evolução do trabalho em uma árvore de
  frentes, rodadas e registros vinculados a evidências. Blocos `engine`,
  `contracts-sdk` e `companion-macos`, branch `fix/macos-usability`,
  base `d1a787b`. A captura começa nas próximas rodadas do perfil de
  workspace do Mac. Uma rodada pode referenciar uma fonte anterior ao
  recuperar explicitamente seu registro.
- **Motor.** O serviço guarda uma entrada por rodada. A síntese agendada
  usa o avaliador configurado e o orçamento existente. Sem credencial,
  orçamento ou após interrupção, a rodada segue navegável com síntese
  indisponível. O índice local combina associação à conversa e termos
  do histórico. Só um trecho declarado pelo usuário pode constar como
  direção. A ferramenta `recall_workspace_work` navega a árvore e
  `recall_workspace_context` consulta as evidências. Leituras novas do
  Standard guardam o intervalo exato. Registros antigos ou leituras
  sem intervalo completo declaram cobertura desconhecida.
- **Mac e compatibilidade.** A aba **Memória → Trabalho** expõe o panorama,
  a linha do tempo, correções e remoção com revisão. Excluir uma fonte
  invalida a síntese dependente. A migração SQLite é aditiva. Os métodos
  privados de outros perfis e as permissões de ferramentas preservam
  o contrato existente.
- **Validação.** 104 testes direcionados e 42 de repositório passaram.
  O Electron com perfil descartável confirmou o estado inicial vazio,
  navegação, correção e abertura de evidência no modal. O teste do
  serviço confirmou a conclusão antes da síntese e o reaproveitamento
  da direção em outra conversa.
- **Instalação Test.** `0.13.8.34` aberta com assinatura local verificada
  e motor ativo com manifesto SHA-256
  `c7d7d260fb2d9254b098169cc499ef9f753e5bc966911f148d63a7092ca03387`.
  As 89 fontes instaladas continuam no banco, e a nova árvore começa
  vazia. A qualidade da organização com o provedor real aguarda aceite.

### 16/12/2026 — Local Companion Test 0.13.8.35

Base `990bd05`, branch `fix/macos-usability`. Escopo em `agent-core`,
`agent-service`, contratos e desktop macOS. O aplicativo principal, VS Code
instalado e KidOS não foram atualizados. A mudança nos contratos é aditiva.

- A opção **Approve for me** ao lado do modo vale por um envio. Na execução
  real, o arquivo mudou de `northwind-old` para `northwind-new` e o teste
  Docker retornou `NORTHWIND_CHECK_PASSED`. Dois pedidos padrão atendidos
  sem modal. Primeiro feedback em 857 ms e conclusão em 78,51 s.
- A primeira candidata classificou essa edição como plano. A versão instalada
  revisa semanticamente o escopo de planos do Ollama fora do modo Plano.
  A revisão usa a intenção do usuário. As permissões continuam independentes.
- Na amostra histórica do Power BI, 14 edições e 11 comandos seriam elegíveis.
  Os 3 pedidos de rede permaneceriam manuais. A redução de 28 para 3 é uma
  simulação, condicionada à seleção explícita no início da rodada.
- Uma cópia do ZIP já existente foi reempacotada em Docker sem rede. CRC,
  JSON, 53 entradas, 3 páginas, 30 visuais e 6 tabelas conferidos.
  O inventário detectou o arquivo de 43.602 bytes e seu hash. O teste
  determinístico separado exercitou entrega parcial e interrupção de
  revisão sem evidência nova. A criação do projeto desde o início e a
  abertura no Power BI Desktop para Windows não foram reexecutadas.
- Em **Memória → Trabalho**, abra a frente para consultar seu estado e
  a rodada para inspecionar comandos e artefatos. Dez temas sintéticos
  distintos recuperaram a frente esperada em nova conversa. As cotações
  salvas permaneceram históricas. Falta medir paráfrases, tarefas com
  vocabulário sobreposto e pesquisas de preço ao vivo.

#### Medição com Electron, Ollama e qwen3-coder:30b

Uma execução de arquitetura por versão em projeto Northwind descartável.
Tempos desde o envio até a mensagem do usuário aparecer e até o fim da
resposta. Chamadas e tokens disponíveis na base nesse instante.

| Test | Primeiro feedback | Duração | Chamadas com uso / total | Entrada | Saída | Entrada em cache |
|---|---:|---:|---:|---:|---:|---:|
| .34 | 814 ms | 63,203 s | 15/16 | 34.487 | 1.273 | indisponível |
| .35 final | 872 ms | 45,192 s | 9/10 | 24.430 | 835 | 20.350 |

A .34 entregou a resposta. O ensaio antigo só aceitava a atividade
“Lendo arquivo” e falhou ao observar “Arquivo lido”. O histórico do
serviço confirmou as leituras. A versão final aceita os dois estados.
Queda observada de 28,5% na duração e 29,2% na entrada informada.
A primeira candidata intermediária levou 70,907 s. A amostra e a cobertura
de telemetria são insuficientes para inferir custo monetário, mediana
ou ganho em tarefas recorrentes.

Para reproduzir, aponte `COMPANION_FIXTURE_DESKTOP` ao diretório
`desktop-dist` da candidata. Com Node 22, use
`COMPANION_FIXTURE_ARCHITECTURE_RUNS=1 node scripts/qualify-mac-usability.mjs --architecture-only`
e `node scripts/qualify-mac-usability.mjs --approve-edit --run-consent`.
Esses ensaios criam perfis temporários e precisam de Ollama e Docker locais.

Assinatura local verificada em `/Applications/Local Companion Test.app`.
O launcher de desenvolvimento depende da árvore local
`.cache/mac-usability-0.13.8.35-r2`. O manifesto do motor ativo confere
com o usado nos dois ensaios finais.
- SHA-256 do manifesto do motor 1.1.8 `e99e15855c6de54f390f16773f6eb368b856647561f1c9f26709194d13898cde`
- SHA-256 do desktop main.cjs `a467a39df9f9dc64cd7a467f0a55d3af830316e0a81ea36633bc057cae16c4f3`

#### Cobertura e pendências

`npm run check`, `npm run engine:check`, build, roteamento LiteLLM local
e suíte completa passaram. Foram 911 testes de unidade e integração e
42 de repositório. O teste opcional de navegador pulado na suíte passou
separadamente. A suíte de memória recompilada com o caso adicional das
dez frentes passou nos seis testes. O Electron isolado confirmou o filtro
da prova de um procedimento e a visualização do relatório da rodada com
dados sintéticos. Os ensaios de formulário local, prévia Docker e bloqueio
de saída passaram. A geração integral de jogo por modelo, as APIs externas
com credenciais reais e a aceitação humana continuam fora desta medição.

### Validação de entregas geradas no Companion Test .36

Base `0c7ec63`, branch `fix/macos-usability`. Blocos engine, contracts-sdk
e cliente Mac. A versão anterior aceitou um pacote com erro de referência
de tema e avisos de layout, embora os comandos do gerador tivessem sucesso.
O aceite exige que defeitos detectados cheguem ao executor antes do parecer
de conclusão e que uma entrega alterada perca a comprovação anterior.

O middleware de conclusão oferece ao cliente uma etapa opcional para
verificar os arquivos observados em `workspace_change`. O cliente desktop
envia ao adaptador Docker uma cópia temporária dos arquivos selecionados.
A ferramenta de validação é fixada pelo empacotador. A configuração do
modelo, o pedido e os arquivos do usuário não escolhem o executável.
O cliente mantém a aprovação de comando e o escopo da execução.
O provedor continua recebendo somente os dados da tarefa e os diagnósticos
limitados pelo fluxo normal. O verificador local não recebe credenciais.

O contrato `DesktopReport.validations` é opcional. Guarda até quatro
resultados com hash do conjunto, escopo e diagnóstico. A memória de trabalho
pode referenciar essas provas separadamente dos comandos. Só um comando
bem-sucedido e sem rede pode fundamentar um procedimento de uma rodada
verificada. O VS Code mantém o fluxo anterior sem instalar o adaptador.

#### Preparação e teste offline

Com Docker e a imagem local `node:22-bookworm-slim`, em ambiente de build
limpo, preparar dependências pelo lock com acesso ao npm uma vez. Usar o
ID imutável retornado pelo Docker para a plataforma de destino.

```sh
npm ci --prefix scripts/artifact-validator --ignore-scripts --no-fund --no-audit
export COMPANION_VALIDATOR_IMAGE_ID="$(docker build -q --network=none --pull=false -t companion-artifact-validator:1 scripts/artifact-validator)"
node scripts/artifact-validator/smoke.mjs
node scripts/build-engine.mjs --output=.cache/novo-candidato/engine-dist
```

O runtime usa `--pull=never`, sem rede e com montagem somente para leitura.
A ausência da imagem configurada deixa a validação pendente. Builds sem
ID preservam o fluxo comum para ZIP e sinalizam pendência para PBIP solto.
A varredura usa os itens observados na rodada e pastas Report e SemanticModel
irmãs do PBIP. A cópia é limitada a 96 MiB. O ZIP tem limites de extração,
checagem de CRC e comparação dos projetos de mesmo nome na cópia e no pacote.
Os diagnósticos da CLI PBIR 0.5.0 retornam como dados ao agente, dentro das
duas tentativas de reparo já existentes. Um conjunto idêntico com erro ou aviso
interrompe a repetição. A checagem offline usa `--no-schema`. Ela não comprova
conformidade integral dos schemas, atualização das consultas, execução de DAX,
renderização ou abertura no Power BI Desktop.

#### Evidência local de 16 de dezembro

Uma execução OpenAI autorizada no Electron .36, em diretório vazio e perfil
isolado, com oito mensagens de contexto e o pedido original. Docker e
aprovação padrão limitados à rodada. O executor gerou e revisou os arquivos
sem intervenções externas. A primeira revisão encontrou ausência de
`.platform` e risco de corte nos filtros. Após regeneração, a CLI indicou
três avisos de altura de texto. A primeira candidata registrava também
esse resultado como falha. O executor ajustou o gerador e refez o pacote.
A terceira revisão passou, a mensagem terminou com `verified` e a memória
chegou a `ready` com os três recibos.

Duração até a conclusão de 672,727 s contra 269,036 s no ensaio .35 com
defeito. Houve 55 chamadas registradas até o término, 54 com uso informado.
Foram 1.683.593 tokens de entrada incluindo 1.354.730 de cache e 28.404 de
saída. A síntese de memória posterior está fora dessa medição. Houve 62
eventos de pesquisa registrada. O custo e as repetições continuam altos.

A inspeção externa do pacote final conferiu 50 arquivos com schema disponível,
seis expressões M, 33 referências, 39 visuais e cinco relações. O recurso
de tema não declarava schema. Os 61 itens do ZIP passaram no CRC e a cópia
do projeto coincidiu com a pasta. Essas verificações externas complementam
o escopo do validador embarcado. Não houve execução em Windows.

A revisão local final .36-r4 omite a imagem privada da lista de execução,
evita repetir aprovação com conteúdo inválido inalterado, agrupa os
diagnósticos por regra, distingue avisos de erros e apresenta o recibo
antes do relato anterior do agente. A síntese recebe o objetivo da rodada
e a prioridade da prova final. O ensaio anterior registrou na síntese uma
pendência da CLI que já havia sido resolvida. Não houve nova inferência
após esses ajustes. O adaptador final foi testado com Docker e as duas saídas
intactas. Rejeitou a .35 e aprovou a .36 com o mesmo SHA-256 de conjunto
`8e2ad5b8324e9dddaf80973acbeebf41754489d9a4529095b10ced04c64c5de3`.

Suíte na revisão intermediária com 916 testes aprovados e 42 de repositório,
um opcional de navegador exercitado separadamente. Na revisão final passaram
os 26 casos focados, build, verificação de tipos e controles offline.
Instalação local ad hoc apenas no Local Companion Test 0.13.8.36, assinatura
conferida e manifesto ativo
`508667d8b64af2955819a55caa615a393583cb885a6981c56ec4a032cec2e93a`.
A imagem local da revisão final é
`sha256:597b4049b65fa9031bd5820588c65df3a8af796bb0fd77e7814ce1771d100251`.

<a id="validacao-37"></a>
## 16/12/2026 · Test 0.13.8.37 · Validação descoberta pelo agente

[Plano e critérios de promoção](AGENT_VALIDATION_PLAN.md). Branch `fix/macos-usability`, base de implementação `3c5a895`.
O cliente macOS verifica a capacidade `workspace-validation-procedures-v1`.
Contratos de relatório mantêm os campos anteriores e aceitam registros sem prova estruturada.
Não há método novo no SDK Python nem ampliação de permissão para VS Code ou KidOS.

### Como usar

Com Docker ativo e uma imagem local adequada, peça ao agente padrão ou Deep para
verificar uma propriedade observável do projeto. Em Revisar, confira os alvos,
o comando e a imagem antes de autorizar. O modo Plano continua sem execução.
Para conferir de novo, abra outra conversa no mesmo workspace e peça a reexecução
do teste sem editar arquivos. Procure o novo evento de validação e a prova
da rodada. Em **Memória → Trabalho → Procedimentos**, consulte origem, escopo,
limites e provas, corrija a descrição, desative, reative ou apague o registro.

O modelo identifica critérios, examina testes, CI, documentação, arquivos e
imagens locais e decide qual verificação propor. A memória fornece até três
sugestões e `recall_workspace_work` permite buscar procedimentos ativos e
expandir cada um por ID. Uma sugestão antiga não dá permissão nem prova um
resultado atual. Imagens ausentes ou diferentes ficam sinalizadas.

O motor executa `run_validation` sem rede ou download, com argumentos diretos,
imagem por digest, cópia delimitada somente leitura e área temporária descartável.
A cópia admite até 96 MiB e 3.000 entradas visitadas, com limite de 60 s no
contêiner. A seleção de dependências é explícita. O agente precisa escolher um
recorte menor se atingir esses limites. O recibo liga rodada, chamada, critérios,
ambiente, comando, observação e versões das entradas e dos alvos. A revisão
semântica deve reconhecer os IDs exatos e o motor confere novamente as versões.
Só provas aceitas em rodada verificada podem originar procedimentos na síntese.
Tentativas de reparo são limitadas e falhas repetidas sem progresso interrompem o ciclo.

### Evidências

- Compilação, checagem de tipos, verificação do motor e empacotamento passaram.
  A suíte principal teve 920 aprovados e um teste opcional de captura real
  ignorado. Mais 42 testes de repositório e o teste de roteamento passaram.
  Os 51 casos focados integram a suíte principal.
- Para repetir os controles, depois de `npm run compile:tests`, rode
  `node scripts/smoke-agent-validation.mjs` com Docker, imagem Node local e
  Chromium disponíveis. Nove cenários passaram, com planos prescritos e
  ferramentas reais. Três módulos com a mesma extensão exercitam resultado
  de API, clique de interface e revisão empacotada. Cada caso inclui defeito,
  conserto, recuperação pela ferramenta em sessão nova e alteração do teste
  que invalida a prova. Chromium conferiu o clique de forma independente.
- A imagem histórica externa de regressão rejeitou o PBIP defeituoso,
  aceitou o corrigido e rejeitou uma cópia empacotada desatualizada. Isso
  preserva a referência para comparação. A descoberta autônoma de cobertura
  equivalente para esse projeto continua sem demonstração.
- Prova cega com OpenAI, em dois chats sintéticos sem web na primeira build
  .37, antes da revisão r3. O agente encontrou o teste local de uma agenda
  iCalendar, mediu −30 minutos, preservou o início, corrigiu o término e
  confirmou 30 minutos. Dois procedimentos foram gravados. A primeira rodada
  levou 38,304 s. A segunda levou 11,869 s, recuperou a memória e conferiu
  os horários por leitura, sem reexecutar o teste. Foram 22 chamadas incluindo
  síntese, 72.597 tokens de entrada, 45.735 deles em cache, e 3.672 de saída.
- Na r3, pedidos de revalidação com critérios de validação estruturados
  seguem pelo fluxo de execução isolada, sem ferramentas de edição.
  Casos com modelo controlado cobrem agente padrão e Deep, inclusive recusa
  de ID de prova alheio. A interface abriu os procedimentos e o detalhe de
  prova sem credenciais. Em cópia do banco sintético, um teste dirigido
  recuperou o procedimento pela ferramenta, comparou comando, imagem e
  hashes de entradas e alvos, mediu 30 minutos em Docker e obteve outro
  recibo com a agenda intacta. O cálculo do hash do comando mudou desde a
  primeira build experimental. As dependências entram no hash da cópia.

### Ativação e pendências

Local Companion Test 0.13.8.37 aberto e verificado com assinatura local ad hoc,
motor 1.1.8 e manifesto `93dcc68361f8de38ac12bfdadfa480bb5758f7349e408cd1eae9fc208167fef6`.
A .36 permanece disponível para reversão com o motor ocioso, sem apagar a
memória ou repetir pedidos. O aplicativo principal permanece inalterado.

A classificação da intenção e a suficiência do teste ainda dependem dos modelos.
Falta repetir a decisão autônoma de reexecução com inferência na r3, demonstrar
paridade de descoberta nos casos históricos e medir pesquisas em amostras
pareadas. A contagem de buscas hospedadas ocorre após a chamada. O ensaio
sem web não mede a meta de redução de 30%. Promoção pendente.
