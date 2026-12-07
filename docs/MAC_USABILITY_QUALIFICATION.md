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
