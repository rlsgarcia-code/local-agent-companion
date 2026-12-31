# Criação de Mídia e Artefatos no Mac

- Objetivo aceito, prévia local para avaliação. Companion macOS ativo, base local dev/mac-0.13.22-media 0ccf0cd, branch feat/mac-creation-artifacts, worktrees/companion/engine-creation. Coordenação Codex. Preservar checkouts com edições e builds existentes.
- Engine coordena descoberta, permissão, execução, persistência e recibos. Uma coordenação para packages/contracts/src, agent-core/src, agent-service/src, client-ts/src, client-python, desktop/{main,preload,runtime-client,renderer}, adaptadores locais, scripts e testes. Fonte técnica VideoMaker/ferramentas somente para levantamento dos adaptadores. Sem imports entre checkouts.
- Negociação opcional, escopo de projeto e Home, modo Plano sem efeitos. Manter app-media-v1, outros clientes e ambiente antigo. Artefatos em dados próprios e reversão desativando a capacidade. Manter teclado, temas e dimensões da lateral.
- Aceite inicial: instalar modelo aprovado isolado, gerar e reabrir duas imagens, revisar no chat e reutilizar a aceita em outra conversa do projeto. Conferir isolamento, retomada e erros. Ver plano e entregas em https://chatgpt.com/space/page_b7c4b8da04ac819197230b57e2db9a89
- Registrar evidência local, contratos, impactos e pendências. Distribuição, assinatura e troca do aplicativo principal são etapas separadas.

## Testar a prévia isolada

Abra `Abrir Criacao de Midia.command` na raiz desta árvore já compilada. O iniciador usa Electron de desenvolvimento e motor local de teste, com dados em `.cache/creation-preview`. Feche a janela para encerrar o motor desse perfil. O perfil e os pesos ficam no Mac. Preserve essa pasta entre testes. Os pesos e os ambientes Python ficam fora do Git. Para recompilar em um checkout com dependências de desenvolvimento, use Node 22, prepare o SDK de testes e gere os dois bundles.

```sh
npm run compile:tests
npm run engine:build
npm run desktop:build
./Abrir\ Criacao\ de\ Midia.command
```

Escolha Home ou uma pasta de teste e confira o modelo de conversa. Para repetir a prova local, selecione Ollama com qwen3-coder:30b em execução. Em Artefatos → Geradores, confira os perfis. Para instalar, escolha uma pasta de pesos contendo as subpastas de packages/agent-service/creation/models.json. O instalador confere tamanho e SHA-256, usa Python 3.12, uv e FFmpeg do Homebrew e pode acessar a rede para dependências fixadas. O suporte desta prévia cobre Apple Silicon.

1. Em Criação de Mídia, peça “Gere uma imagem de uma ponte de madeira na neblina com FLUX e guarde em Artefatos”. Abra Entrada, confira a origem e gere uma variação. Aceite uma, coloque a outra em espera, reinicie e procure a ponte em uma conversa do mesmo projeto. Confira que a versão em espera só aparece para o agente se for indicada.
2. Em outro projeto, confirme o isolamento. Compartilhe uma versão aceita explicitamente. No projeto de destino, copie essa referência. Teste também uma solicitação de imagem no Assistente, em Game Design e em Músicas e Vídeos sem trocar de ambiente. Use Plano para conferir que a operação de geração fica indisponível.
3. Escolha a personagem e um vídeo próprio. Confirme o intervalo e a finalidade do guia, peça recorte mudo, profundidade e variações LTX. Compare os quadros iniciais, o guia e a tomada. Marque um intervalo e peça uma alteração. Confira se o original foi preservado e se as dependências apontam para a versão escolhida.
4. Peça uma narração curta e um efeito, misture com a tomada e confira os arquivos separados. Em outro ensaio, interrompa uma etapa local e reabra. Confira se a etapa retomada produziu uma única versão. Recuse um envio externo antes da transferência. Cada nova tentativa externa exige confirmação própria.
5. Em um projeto descartável, peça uma alteração em um arquivo de texto. Confira a cópia e o relatório. Aceitar a cópia a guarda no acervo. Decisões na galeria atuam sobre a cópia. A captura é limitada às rodadas completas elegíveis, até 100 mudanças, texto de até 1 MiB por arquivo e exclusão de caminhos sensíveis. Relatórios avulsos exigem ao menos 240 caracteres.

## Contrato e operação

A capacidade opcional `project-artifacts-v1` usa `workspace.creation` no cliente TypeScript do desktop. O motor aplica o escopo do projeto ou da Home. O agente descobre `creation_catalog`, `artifact_search` e `artifact_generate` conforme o ambiente, as capacidades e o efeito necessário. O registro de execução exige evidência do resultado. Os comandos de revisão pertencem à interface do usuário. Os demais produtos da suíte continuam nos contratos anteriores. A prévia atende o Companion macOS. Falta validar o SDK distribuído e os demais consumidores.

O catálogo informa entradas, parâmetros, revisão, estado, espaço em disco e perfis indisponíveis. As instalações são locais por perfil do Mac. A fila recupera etapas locais persistidas e confere arquivos concluídos antes de retomar. O grafo completo de uma conversa interrompida ainda depende do agente para planejar as próximas etapas. Um envio externo interrompido requer revisão.

## Evidência desta árvore no Mac

- Motor darwin-arm64 e desktop de desenvolvimento compilados. Passaram 202 testes de criação, ambientes, conclusão, serviço, comunicação e mídia. Electron abriu a galeria, exibiu uma imagem de 768 × 512 previamente copiada para o perfil, conferiu o aceite após reinício e mostrou 21 entradas no catálogo. O iniciador também abriu a janela com a compilação final.
- O instalador da interface foi exercitado com FLUX. O restante do perfil de teste foi preparado com ambientes locais reaproveitados, verificando versões, commits de origem dos pacotes Git, importações e SHA-256 dos pesos. O teste do catálogo encontrou os 18 perfis locais prontos, incluindo operações auxiliares. Uma reinstalação integral offline via uv falhou por dependências ausentes no cache. O instalador recebe pesos existentes. Download retomável de pesos e instalação independente completa permanecem pendentes.
- Qwen3-Coder 30B local, pedido de uma ponte, ensaios individuais com um FLUX disponível e limite de uma geração. Na rodada final, o padrão levou 36,743 s e o Deep levou 93,715 s, com um ID válido por agente. Invocação direta da ferramenta pelo Codex em 11,835 s. A medição direta exclui interpretação e escolha da ferramenta. Testes do agente e da janela usaram acervos de teste separados. A execução real com os 18 perfis disponíveis e a cadeia inteira pelo chat ainda exigem teste.
- Foram executados os geradores locais de imagem, vídeo, voz, efeitos e processamento. Após preparar o perfil, repeti FLUX, câmera 2D, Kokoro e mixagem por chamadas ao serviço. O vínculo da imagem pelo usuário foi exigido antes da animação. A prova de áudio usa fala curta e efeitos. A transcrição de teste trocou palavras. Conferir inteligibilidade, tempos e timbre.
- Duas tomadas LTX de 120 quadros com e sem guia tiveram diferença média de 38,321 em escala de cinza de 0 a 255. Correlação exploratória de variação temporal com o guia de 0,060 contra 0,159 no controle. A prova demonstra mudança de saída. A aderência do gesto continua pendente. A origem do ensaio foi sintética local. O percurso de referência autorizada do YouTube pela biblioteca até o vídeo final precisa de validação integrada.
- Faltam testes reais pagos da OpenAI, dos serviços HTTP opcionais Prisma e Órbita e da automação completa de revisão de cenas e reuso entre conversas. A pré-catalogação local inclui indícios visuais e metadados. A cobertura de busca semântica ainda exige avaliação. As funções de retomada e isolamento têm cobertura por testes de integração e precisam do ensaio de desligamento físico.
- Para reverter a avaliação, encerre a janela e abra o Companion habitual. Esta árvore não participa do processo de publicação. A adoção exige revisão do Mac de teste, pacote assinado e autorização de implantação.

## Candidata local para o aplicativo principal

- Alvo aprovado pelo usuário, bloco companion-macos, branch dev/mac-0.13.23-creation-quality sobre b13ac4a. Base do Mac 0.13.22 em 0ccf0cd. Motor e SDKs 1.1.23 com protocolo 1.0 e versão mínima de app-media-v1 mantida em 1.1.22.
- Integrar a rodada B126 da árvore test/environment-product-quality sobre 36b1cdb. Arquivos do motor, validação, fluxo de mídia local, cliente Mac, testes e recibos históricos em docs/quality. Reconciliar contexto e seleção de ferramentas, critérios de evidência e testes de conclusão. Manter Game Design em espera.
- Verificar tipagem, build, testes incluindo retomada, isolamento, assinatura do motor, assinatura do pacote, ativação em estado ocioso, dados existentes, modelos e caminho de retorno antes de considerar instalado. Preservar a árvore de origem e o LAC Test.

## Sequência no Mac · candidata 0.13.24

Blocos Companion macOS e motor. Base 63c8fe1, ramo dev/mac-0.13.24-creation-sequence,
SDK e motor 1.1.24. Continuam o protocolo 1.0 e a capacidade project-artifacts-v1.
Mudam o catálogo, os papéis de referência, o limite de quadros e a consulta de recibos.
O desktop recebe decisões, mostra o progresso e reproduz o resultado. O motor local
valida insumos, permissões, versões, etapas e publicação.

### Uso

- Em Criação de Mídia, escolha uma imagem aceita ou indique a versão na conversa.
  Para fixar também o fim, use LTX com duas imagens distintas nos papéis
  `inputs.base` e `inputs.endFrame`. A segunda imagem é uma condição do modelo
  e aparece também como último quadro do vídeo entregue, com o recorte da saída.
- Peça uma única tomada, por exemplo “Anime esta imagem por 12 segundos, com câmera
  fixa”. Em `artifact_generate`, use `frames: 288`. Para durações longas são 24 fps
  e até 2.160 quadros (90 s). Até 145 quadros permanece a chamada curta.
  Acima desse limite LTX aceita blocos de oito e Wan de quatro quadros.
- Para movimento guiado, autorize o intervalo exato e a finalidade no chat,
  gere `slice` e `depth`, depois LTX com `inputs.base`, `inputs.guide` e os
  mesmos quadros e resolução. A guia contém vídeo de profundidade.
  O último quadro de controle repete o último autorizado. O LTX com guia usa
  apenas a imagem inicial, sem imagem final adicional.
- O motor distribui os quadros em janelas balanceadas de até 120. Cada passagem
  entrega um quadro de ligação extra usado como entrada da seguinte.
  A semente avança por trecho. A montagem mantém os tempos a 24 fps sem exibir
  o quadro de ligação duas vezes. A continuidade do personagem pode variar.
- Em Artefatos → Entrada, confira o vídeo completo, os trechos e o registro de
  intervalos, sementes e hashes. O recibo identifica `finalVideoId`.
  O vídeo é mudo. Para uma trilha separada use o perfil de mixagem.
  `artifact_search` aceita o UUID do recibo na rodada que criou o item e,
  depois de aceito, em outras conversas do projeto. A consulta por ID confirma
  o registro. A revisão visual e a decisão de aceitar são do autor.
- Ao reabrir o mesmo pedido local interrompido, o motor revalida os arquivos,
  as permissões e a revisão do gerador. Retoma o prefixo íntegro. Cancelar
  explicitamente descarta a geração em curso. A publicação ocorre em uma
  transação depois da validação do vídeo completo.

### Validação local

`python3 -IB test/video_sequence_test.py` requer Python 3.11+, FFmpeg e FFprobe.
Usa geradores simulados, decodificação real, intervalos guiados, retomada e
montagem até 90 s. `test/creation.test.ts` cobre permissões, limites,
recuperação do recibo e idempotência. Testes com pesos locais no Mac usam
um perfil isolado e referências sintéticas. Assinatura, instalação e avaliação
visual de uma cena do usuário têm aceite separado.

## Direção e pós LTX no Apple Silicon · revisão local

Objetivo e aceite. Dar ao agente as escolhas de direção e correção por plano, restritas ao que o adaptador executa. Conferir com catálogo, pedidos inválidos, duas imagens, guia, preservação de quadros, som, falha e retomada. Ver [manual, limites e evidências](LTX_DIRECAO_E_POS.md) e [leituras aplicadas](LTX_LEITURAS.md).

Bloco Engine · coordenação única nesta árvore `worktrees/companion/engine-creation`, ramo `dev/mac-0.13.24-creation-sequence`, sobre a base indicada no manual. Contrato opcional de criação em `packages/contracts/src/creation.ts`, direção em agent-core, autorização e executor em agent-service, worker Python e testes em test/. Consumidores consultam o catálogo do motor que está executando. Preservar histórico, escopos, revisão, guias e consentimentos. Órbita serve de referência externa, sem imports ou alteração de produto. Esta etapa entrega fonte e provas locais. Assinatura, instalação, integração no aplicativo principal e aceite do autor exigem evidências próprias.

## Direção e pós por intenção · ensaios locais no Companion

Objetivo aceito: [plano de direção](./PLANO_ONTOLOGIA_DIRECAO_LTX.md), sete entregas com provas no Mac. Coordenação Codex, motor compartilhado e Companion macOS. Ramo dev/mac-0.13.24-creation-sequence em worktrees/companion/engine-creation sobre 51019f0. Plano do autor já presente e node_modules local preservados. Contratos em packages/contracts/src, interpretação em packages/agent-core/src, catálogo, isolamento e execução em packages/agent-service, seleção e revisão em desktop, adaptadores de mídia, testes e docs. Uma coordenação nessas fronteiras. Aceite por efeito e execução real no perfil isolado com fontes de teste. Manter compatibilidade opcional, SDK, escopo, aprovações, app-media-v1, outros clientes, versão de uso diário e arquivos existentes. Sem ativar provedores, instalar sobre o aplicativo do autor ou publicar.

[Provas no Mac e pendências das sete entregas](VALIDACAO_DIRECAO_MAC.md).

## Continuidade e Mac · 0.13.25

Pedido do autor: corrigir degradação acumulada, repetir a geração em duas etapas e inspecionar antes de atualizar o Mac principal. Blocos motor e Companion macOS. Coordenação Codex, dev/mac-0.13.25-continuity sobre d792a01, worktrees/companion/engine-creation. Algoritmo em creation/video_sequence.py, worker.py e video_local.py, testes locais, catálogo, versões e documentação. Preservar contratos opcionais, perfis e autorizações para cada fonte. Comparar 1.440 quadros contra o original, testar retomada, revisar a emenda e separar entrega, assinatura, instalação, reversão e decisão artística. Assinatura autorizada pelo usuário para esta branch pública em candidato só do Mac. Sem main ou release.
