# Plano de validação descoberta pelo agente e memória de procedimentos

**Implementação experimental no Local Companion Test 0.13.8.37** · Companion · `fix/macos-usability` · base `50749ce` · worktree `worktrees/companion/macos-usability`. Resultados e pendências em [qualificação da .37](MAC_USABILITY_QUALIFICATION.md#validacao-37). Responsável pela coordenação técnica, bloco `engine`. Integração com `contracts-sdk` e `companion-macos`.

**Critério de saída** — Apresentar ao Companion uma tecnologia que a equipe não cadastrou. O agente deve descobrir como verificar uma entrega, detectar um defeito real, corrigi-lo, testar novamente e recuperar o procedimento em outra conversa do mesmo workspace. A equipe não pode mudar código, instruções, imagens dedicadas ou cadastro de formatos para passar nesse teste.

## Diagnóstico da base

- [Revisão](../packages/agent-core/src/artifact-validation.ts), [inventário](../packages/agent-core/src/desktop-artifacts.ts) e [runtime](../packages/agent-core/src/desktop-runtime.ts) selecionam, priorizam e apresentam PBIP e ZIP pela extensão. O [build](../scripts/build-engine.mjs) fixa uma única imagem usada pelo [adaptador Docker](../packages/adapter-workspace/src/docker-sandbox.ts).
- O [middleware de conclusão](../packages/agent-core/src/task-completion.ts) já encaminha diagnósticos ao modelo. Preservar as duas tentativas de reparo, a interrupção sem progresso e a conferência da versão final. Hoje a revisão específica só ocorre em `workspace_change`.
- A [memória de trabalho](../packages/agent-service/src/work-memory.ts) já tem árvore, busca textual, nós `procedure` e `proofIds`. A promoção exige rodada verificada e um comando bem-sucedido sem rede entre as provas citadas. Falta demonstrar a ligação entre esse comando, a verificação pretendida e a versão entregue.
- [Ensaio .36](MAC_USABILITY_QUALIFICATION.md) registrou 672,727 s, 62 eventos de pesquisa e 1.683.593 tokens de entrada até o término. É uma observação individual. Usar comparações pareadas para medir a evolução.

## Fluxo proposto

O modelo decide o que testar e justifica a escolha. O adaptador executa sob as permissões vigentes. O serviço registra fatos. A revisão confronta esses fatos com o pedido. Usar o grafo LangChain/DeepAgents e os checkpoints atuais. As três responsabilidades podem usar os papéis de modelo já configurados, sem três agentes persistentes ou uma nova chamada obrigatória por etapa.

### 1. Fixar o contrato de entrega e a prova

**Arquivos** — `packages/contracts/src/{desktop,work-memory}.ts`, `agent-core/src/{task-completion,workspace-completion,run-evidence}.ts` e `agent-service/src/service.ts`.

- Dar IDs estáveis aos critérios da tarefa. O modelo propõe uma estratégia estruturada por critério verificável, com alvo, observação esperada, método, pré-requisitos, limites e justificativa. Separar requisitos do pedido de verificações complementares. O agente pode trocar o método com justificativa, sem apagar um critério após falha.
- Registrar um recibo por execução com IDs da rodada, critério e chamada, alvo, hashes das entradas e da entrega, versão do teste e ambiente, saída observada limitada, cobertura e estado. Apenas o serviço cria recibos. A síntese do modelo referencia IDs existentes. Manter campos novos opcionais e leitura dos relatórios antigos.
- Tratar criação, integridade, conformidade, comportamento e uso no ambiente de destino como dimensões independentes. Exigir somente o escopo contratado. Uma proposta escrita não aciona execução. Uma tarefa de execução sem edição também pode exigir prova.

**Aceite** — Um comando alheio com saída zero, uma mensagem de sucesso do gerador ou um teste antigo não satisfazem um critério. Cliente antigo consegue ler a rodada sem os campos novos.

**Revisão de comportamento.** O agente escolhe os testes a partir das operações
e dos riscos da entrega. Onde há concorrência, comparar o estado após mudanças
no mesmo item, em outro item e depois de uma remoção. O revisor recebe a saída
e, na mesma execução, amostras do início e do fim de até três entradas de texto
diretas de até 64 KiB. As entradas dividem um limite de 3.200 caracteres. O texto
é filtrado antes do recorte. Inspecionar o que foi efetivamente
verificado. Preservar o estado anterior durante uma falha e conseguir continuar
depois dela são observações distintas. Lacunas devem voltar ao ciclo normal de
reparo. Os trechos ficam em memória e podem faltar após retomada.

### 2. Descobrir e executar a estratégia

**Arquivos** — `agent-core/src/{desktop-runtime,artifact-validation,desktop-artifacts}.ts`, `adapter-workspace/src/docker-sandbox.ts` e grafo compartilhado.

1. Recuperar procedimentos candidatos e inspecionar evidências locais com `recall_workspace_work`, `recall_workspace_context`, `list_workspace`, `read_file`, `search_text` e `list_sandbox_images`. Considerar scripts, CI, documentação, ambiente, conteúdo da entrega e versões. Reavaliar após gerar arquivos em uma pasta inicialmente vazia.
2. Se faltar uma informação específica, consultar fontes oficiais quando a web estiver habilitada. Registrar a lacuna antes da busca e o que ela resolveu. Evitar consultas equivalentes sem evidência nova. Reservar orçamento de execução e reparo. Medir pesquisas hospedadas separadamente das chamadas controláveis pelo grafo.
3. Preferir testes existentes que cobrem o critério. Na ausência deles, descobrir ferramentas disponíveis ou escrever uma verificação independente em área temporária. Para um teste novo, quando viável, demonstrar que ele falha numa cópia defeituosa e passa na válida. Registrar cobertura parcial quando só houver uma aproximação.
4. Introduzir uma operação genérica `run_validation` sobre os adaptadores atuais. Recebe referências a critérios e alvos e uma operação tipada já permitida. O serviço resolve os caminhos e o ambiente, aplica a política de comandos e captura evidências. Reutilizar os fluxos de prévia e navegador para verificações interativas. Nenhuma instrução de CI, página ou memória concede permissão.
5. Preferir Docker local. Testar em cópia delimitada, com entradas somente leitura e diretório descartável para builds que escrevem. Preparação de dependências e acesso à rede mantêm aprovações próprias. Sem ferramenta autorizada, registrar o requisito faltante e oferecer uma alternativa de cobertura explícita.

**Aceite** — Escolher verificações diferentes para dois projetos com a mesma extensão e objetivos distintos. Executar um teste novo sem instalar componentes no Mac. Recusa de rede, links indiretos, segredo ou limite de cópia não produzem aprovação falsa.

### 3. Fechar o ciclo de reparo e retirar o acoplamento

- O avaliador recebe critérios, recibos atuais e resultados anteriores relevantes. O serviço rejeita prova ausente, obsoleta ou de outro alvo. Um erro obrigatório volta ao executor com diagnóstico agrupado. Aviso só impede a conclusão quando compromete um critério exigido. Verificação indisponível permanece pendente.
- Revalidar o que depende da mudança, incluindo cópias empacotadas. Se as dependências forem incertas, repetir o conjunto aplicável. Não repetir a mesma ação sobre as mesmas entradas após falha sem informação nova. Preservar a última entrega parcial e os motivos se o limite for atingido.
- Persistir o plano e o vínculo com os recibos nos mecanismos existentes. Na retomada, reconciliar operações sem confirmação antes de repetir efeitos. Cancelamento invalida tarefas pendentes. A resposta final, a UI e a memória usam o mesmo estado confirmado.
- Retirar padrões de extensão, pastas especiais, nomes de ferramentas e imagem fixa do caminho geral, inclusive do inventário e da apresentação. Priorizar alvos declarados e mudanças observadas. Conservar `scripts/artifact-validator` como referência externa de regressão. Nenhum formato deve exigir plugin, tabela de roteamento ou receita embutida. Preservar políticas obrigatórias de perfis protegidos e Game Design.

**Aceite** — Reproduzir os defeitos conhecidos do PBIP e do pacote desatualizado sem injetar a solução no prompt. Desligar a seleção antiga somente depois da paridade. Verificar por teste de arquitetura que a rota geral não depende dessa imagem nem dos formatos de referência.

### 4. Aprender e recuperar procedimentos no workspace

**Arquivos** — `agent-core/src/work-memory.ts`, `agent-service/src/{work-memory,service}.ts`, contratos e `desktop/renderer/`.

- Estender o nó `procedure` com objetivo, sinais de aplicabilidade, versões, passos parametrizados, observação esperada, limitações, provas, última confirmação e histórico de sucesso e falha. Remover credenciais e dados pessoais. Falhas úteis ficam como diagnóstico. Registros antigos permanecem consultáveis, sem promoção automática.
- O modelo propõe a síntese. O serviço promove somente passos com evidência vinculada ao critério em rodada verificada. Texto livre, saída de rede e comandos de preparação não viram prova. Falha da síntese não desfaz a entrega. Repetição e retomada não duplicam registros.
- Ampliar `recall_workspace_work` com filtro de procedimentos. Recuperar inicialmente até três resumos pela busca existente, priorizando compatibilidade, evidência e recência. O modelo examina detalhes sob demanda, decide se adapta ou descarta e testa de novo. Mudança de versão exige reavaliação. Nenhum comando salvo é reproduzido automaticamente.
- No Mac, mostrar progresso de descoberta, execução, reparo e conclusão. Em **Memória → Trabalho → Procedimentos**, permitir consultar origem, escopo, datas e provas, corrigir descrição, desativar ou apagar. Correção textual não altera o recibo. Exclusão retira o item da recuperação e respeita a política de retenção da origem. Isolar por namespace e workspace.

**Aceite** — Em conversa nova, recuperar o procedimento correto diante de alternativas parecidas, executar novamente e gravar nova prova. Em outro workspace ou após exclusão, nenhuma recuperação. Mudança de ferramenta força adaptação ou pendência explícita.

## Sequência de integração e medição

1. **Primeira entrega** — Contrato e fluxo vertical mínimo em modo experimental no Mac. Rodar fixtures locais e comparar com recibos antigos, sem duplicar comandos com efeitos. Garantir que o resultado antigo continue reproduzível.
2. **Segunda entrega** — Memória, reuso e controles da UI. Exercitar proposta, execução, alteração, recusa, cancelamento, queda e retomada nos agentes padrão e Deep. Testar regressão de VS Code e isolamento de KidOS. Mudança pública exige negociação compatível e testes dos SDKs TypeScript e Python.
3. **Terceira entrega** — Prova cega, retirada da rota fixa e qualificação no Local Companion Test. Manter rollback por versão de motor e leitor compatível com históricos. Reverter a ativação não apaga memórias nem repete operações. Aplicativo principal e publicação ficam fora desta etapa.

**Matriz mínima** — Uma API com teste que retorna sucesso sem cobrir o comportamento, uma aplicação web que compila mas falha na interação, um pacote com cópia antiga e um projeto desconhecido escolhido após congelar o código. Para cada um, comparar execução sem memória, conversa nova no mesmo workspace e mudança de versão. Incluir controles válidos e defeituosos. Um avaliador externo ao agente confere o resultado esperado.

**Critérios de promoção** — Nenhum falso sucesso nos defeitos semeados, nenhuma execução sem consentimento, nenhuma contaminação entre workspaces e recuperação demonstrada com prova nova. Medir taxa de conclusão correta, reparos, chamadas, pesquisas repetidas, tokens de entrada, cache e saída e tempo até resposta e conclusão. Meta inicial de reduzir em 30% a mediana de pesquisas repetidas nos casos de reuso, sem piorar a taxa de acerto. Repetir casos pareados antes de alegar ganho. Separar testes com modelo simulado, ferramentas reais e inferência paga autorizada.

### Escopo da evidência no desktop

O contrato separa critérios de aceitação de provas executáveis. Quando uma resposta
recebe IDs de validação ou uma execução exige esses IDs, o engine revisa o pedido
original sem fornecer a hipótese do primeiro classificador. A revisão escolhe
resposta, leitura, pesquisa ou verificação independente. Só a última pode expor
a validação isolada e exige critérios válidos e recibos aceitos. Uma revisão
inconsistente interrompe a classificação antes de executar ferramentas.

Para pesquisa solicitada, o avaliador recebe as URLs observadas nesta execução
pelo conector local ou pelo evento de pesquisa concluída do provedor. Texto
gerado, histórico e simples tentativas não contam como consulta. Sem fontes o
resultado fica incompleto. A pesquisa independe do controle de páginas. As regras
de edição, aprovação, prévia e interação com páginas continuam separadas.
