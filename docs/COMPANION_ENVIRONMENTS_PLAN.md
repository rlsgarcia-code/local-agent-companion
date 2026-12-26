# Três ambientes no Companion

Plano de 26/12/2026 • candidato 0.13.18, engine 1.1.18 • branch `feat/companion-environments-v1`

**Objetivo.** Uma conversa pode trabalhar como Assistente, Game Design ou Músicas e Vídeos. O agente recebe um conjunto pequeno de ferramentas e consegue descobrir recursos adicionais autorizados para cumprir o pedido. O progresso e as evidências sobrevivem à interrupção.

**Base.** Companion, `feat/home-media`, `a856109aefb71ce2f63d9faaa8bb52c31d8b2a34`, em `worktrees/companion/home-media`.

**Responsáveis por bloco.** Engine coordena catálogo, execução e memória. Contracts/SDK coordena negociação e compatibilidade. Desktop Mac/Linux apresenta os ambientes. Game Design e Home fornecem perfis, adaptadores e provas. VS Code e KidOS preservam os contratos atuais até adesão explícita. Manter um responsável por contrato compartilhado.

## 1. Decisões de produto

Um seletor exclusivo por conversa. Assistente é o padrão para conversas novas e para o histórico sem ambiente. Desenvolvimento continua nele. Home e pasta de projeto determinam onde se trabalha. Standard e Deep determinam como executar. Modelo, Web, modo Plano/Revisar/Auto edits e aprovações seguem independentes.

| Ambiente | Disponível de início, se autorizado | Carregar conforme a tarefa | Painel em destaque |
|---|---|---|---|
| Assistente | Inspeção básica da pasta selecionada e memória pertinente | Edição, processos, Docker, validação, pesquisa, navegador e consultas externas ao domínio | Arquivos e contexto |
| Game Design | Projeto vinculado, revisão, etapa, consulta de capacidades e design | Edição do jogo, assets, build, preview, testes, comparação, exportação e consultas autorizadas à biblioteca | Game Studio |
| Músicas e Vídeos | Pesquisa no acervo, detalhes e estado do player | Coleções, reprodução, metadados, pesquisa externa e importação autorizada conforme suporte do host | Biblioteca e player |

Todos têm acesso ao controle de interação, descoberta, planejamento e recuperação de contexto conforme o escopo. Cancelamento e aprovações continuam disponíveis fora do modelo. A Home pode existir sem abrir a pasta de um projeto. A presença de uma Home autenticada não torna relevante o conteúdo da biblioteca inteira.

- Trocar o ambiente conserva a conversa e a pasta. Mostrar uma marca de transição no histórico. Oferecer nova conversa para começar sem o histórico anterior. Nunca anexar o conteúdo de outro workspace por troca de ambiente.
- Durante execução, espera, aprovação ou reconciliação, a escolha vale para o próximo pedido. Exibir ambiente em execução e próxima seleção separadamente. A retomada usa o estado original.
- O Studio oferece **Criar jogo** e **Continuar com o agente**. Ambos abrem o compositor com ambiente e vínculo visíveis. Criar um registro exige um pedido efetivo. Se faltar pasta, orientar a vinculação sem migrar conversas. Abrir a janela para inspecionar um jogo não muda a conversa.
- A Biblioteca oferece **Conversar sobre esta seleção** com referências explícitas. Uma fila em andamento continua tocando ao alternar de ambiente. O acesso manual aos painéis permanece independente do conjunto de ferramentas do modelo.
- Um pedido fora do foco pode utilizar capacidades complementares autorizadas na mesma rodada. Se exigir outro projeto, outra autoridade ou mudança de ambiente, mostrar a decisão ao usuário. A mudança do ambiente principal é sempre explícita.

**Escopo da primeira versão.** Assistente e Game Design consultam a Biblioteca sob demanda em modo de leitura. Para alterar o acervo ou a fila, selecione Músicas e Vídeos. O mesmo limite se aplica ao catálogo, aos argumentos das ferramentas e ao despacho. O serviço conserva a política anterior quando o cliente não negocia ambientes. O Assistente edita o workspace. Game Design edita as revisões do Studio. A prova de entrega continua independente da confirmação de uma edição.

## 2. O que aproveitar e corrigir

| Local na base | Situação e ação |
|---|---|
| [desktop/main.ts](../desktop/main.ts) e [contrato desktop](../packages/contracts/src/desktop.ts) | O envio fixa `workspace`. O contrato já entende `game-production`. Preservar o formato legado e negociar a nova seleção. |
| [Agent Service](../packages/agent-service/src/service.ts) | A admissão exclui jogos do vínculo Home e da memória de trabalho. A execução também exclui o relatório e a porta de trabalho. Separar esses ciclos da escolha de ferramentas e dos validadores de software. |
| [Runtime desktop](../packages/agent-core/src/desktop-runtime.ts) | A existência da Home injeta instruções e ferramentas de mídia em várias chamadas. Separar memória pessoal, orientação de domínio e operações. |
| [Conclusão da tarefa](../packages/agent-core/src/task-completion.ts) | Há filtros por prefixo e conhecimento direto de mídia. Reusar revisão dos efeitos, leituras prévias e evidências. Mover semântica das ações para os módulos. |
| [Grafo comum](../packages/agent-core/src/graph.ts) e [operações](../packages/agent-core/src/operations.ts) | Usar os grafos oficiais e recibos atuais. Restringir também o subagente geral, ferramentas nativas de Deep, aliases e chamadas manuais. |
| [Game Design](GAME_AGENT_PRODUCTION.md) e [Home](HOME_MEDIA.md) | Reaproveitar os sete especialistas, ferramentas, contratos de projeto, catálogo, coleções e player. Preservar as restrições de uso de cada adaptador. |

## 3. Contratos mínimos

1. **Negociação.** O serviço anuncia `environments-v1` em `engine.info` e informa ambientes suportados com motivos de indisponibilidade. O cliente atualizado envia uma seleção opcional versionada com ID estável (`assistant`, `game-design`, `media`) e referência de projeto quando aplicável. O serviço valida o vínculo com a sessão. Se vier também o perfil legado, validar consistência. Não aceitar listas de ferramentas, instruções ou permissões escolhidas pelo cliente.
2. **Compatibilidade.** Cliente antigo continua no caminho legado. Com engine antigo, o novo desktop mantém o fluxo legado identificado e desabilita as opções indisponíveis. Uma conversa especializada nunca roda silenciosamente como Assistente. Preservar os pedidos antigos e respectivos hashes de idempotência, inclusive retomadas. Atualizar schemas, SDKs, documentação de protocolo e testes de fronteira.
3. **Perfil instalado.** ID e versão, orientações curtas por papel, grupos iniciais e descobríveis, prioridades de memória, especialistas, contratos de evidência e sugestões de painel. Definições fornecidas pelo produto, sem plugins arbitrários ou instruções vindas de uma página.
4. **Grupo de capacidades.** ID estável, finalidade curta, operações, entradas e saídas tipadas, dependências, classe de efeito por ação, aprovações, produtor de evidência, disponibilidade e ferramentas subjacentes. Compilar a partir dos contratos e adaptadores registrados. Não duplicar schemas. Um player pode consultar estado ou alterar a fila com a mesma ferramenta. Validar a ação e os argumentos.
5. **Estado da rodada.** Fixar ambiente e versão, catálogo compatível, sessão, escopo autenticado, projeto e revisão, objetivo, grupos ativos, referências de memória, etapas, critérios, resultados, bloqueios e operações pendentes. Reaproveitar o estado do contrato, checkpoint e recibos por ID. Persistir apenas o complemento necessário. Não duplicar arquivos, histórico, chaves ou respostas completas.

O fluxo comum é **admissão → contexto inicial → interpretação → planejamento quando útil → execução e observação → verificação → resposta e memória**. Descoberta ocorre dentro do ciclo existente. Não acrescentar um classificador obrigatório ou um segundo executor.

## 4. Descoberta sob demanda

O serviço mantém o registro completo. O modelo recebe um índice breve de finalidades autorizadas, descrições do conjunto ativo e os schemas estritamente necessários. O intérprete precisa conhecer os resultados possíveis antes de escolher os critérios de conclusão. Distinguir no relatório operações disponíveis, expostas ao modelo, invocadas e confirmadas.

1. Na interpretação já existente, o modelo associa o objetivo a grupos do índice por ID e propõe os efeitos finais indispensáveis. Permitir transições para grupos descobríveis. Um grupo conhecido não precisa de chamada extra. Em uma pergunta simples, o agente pode responder diretamente.
2. Para uma necessidade posterior, oferecer uma ferramenta de controle `discover_capabilities` com objetivo, IDs opcionais e cursor. Sem IDs, listar resumos paginados e limites para o próprio modelo escolher. Com IDs, preparar o conjunto solicitado e suas dependências para a próxima chamada. A ferramenta não executa ações de domínio. Nenhum roteamento por palavras-chave, extensão, título ou prefixo de ferramenta.
3. A seleção efetiva é a interseção do registro do host, escopo, modo, contrato da tarefa e permissões do papel. Aplicar o mesmo filtro ao montar o prompt, antes do despacho e no serviço. Omitir itens proibidos. Informar pré-requisitos recuperáveis sem expor dados privados. Descobrir uma capacidade não aprova seu uso.
4. Efetivar a seleção na fronteira entre chamadas do modelo. Uma ação não pode usar uma descoberta ou leitura do mesmo lote. Paralelizar somente leituras independentes. Deduplicar descobertas pelo estado da rodada. Se uma repetição não acrescentar opções, devolver o bloqueio e solicitar direção quando faltar uma decisão humana.
5. Manter dependências e verificadores enquanto houver efeitos pendentes. Remover os demais grupos temporários ao concluir a etapa ou atingir o orçamento de contexto. Reexpor somente IDs e provas necessárias. O histórico de ferramentas não equivale a acesso atual.
6. Validar as limitações de binding dos dois runtimes em uma prova pequena. Preferir registro estável e filtragem por chamada com middleware. Conferir o payload realmente enviado aos provedores. Se algum runtime não admitir essa filtragem, manter a funcionalidade desativada nele até haver paridade. Não enviar todo o catálogo como alternativa silenciosa.

**Deep.** Aplicar o limite a `task`, ao subagente geral e aos especialistas, inclusive ferramentas nativas, aliases `companion_host_*` e permissões do backend. Um delegado herda um subconjunto do supervisor. Especialistas de jogos continuam somente leitura. Especialistas e suas descrições devem aparecer apenas quando pertinentes. Standard usa o mesmo catálogo e as mesmas políticas sem delegação.

**Exemplo de composição.** Em Game Design, o usuário solicita comparar duas faixas próprias para uma cena. O modelo encontra o grupo de consulta ao acervo, recebe somente os metadados necessários e compara opções. Aplicar um recurso ao jogo exigiria outra operação, com origem, direitos, revisão e autorização válidos. O ambiente e o player permanecem como estavam.

## 5. Memória, prompts e verificação

Separar escopo de armazenamento e relevância. Conservar os repositórios atuais. Acrescentar metadados opcionais de ambiente, projeto, origem e versão aos vínculos de trabalho, sem copiar a árvore da Home para cada pasta. Registros antigos sem ambiente continuam pesquisáveis no seu escopo original.

| Momento | Informação necessária |
|---|---|
| Antes de interpretar | Pedido, conversa pertinente, ambiente, seleção explícita, resumo curto da direção atual e índice de finalidades. |
| Após interpretar | Recuperar por objetivo e lacunas. Usar `recall_home_context`, `recall_workspace_work` e `recall_workspace_context` sob autorização. Reusar respostas atuais e recuperar trechos específicos quando necessário. |
| Planejamento | Critérios, decisões anteriores, procedimentos aplicáveis, operações possíveis, limites e dependências. Permitir plano interno em Standard e Deep sem mudar o modo de aprovação. |
| Execução e delegação | Somente etapa, orientação relevante, referências válidas, ferramentas ativas, evidências recentes e bloqueios. Delegados recebem apenas o recorte necessário. |
| Revisão e continuação | Objetivo original, todos os efeitos finais solicitados, referências verificadas, recibos por operação e lacunas. Prosseguir a partir da primeira dependência pendente. |
| Encerramento | Registrar decisões, fontes, resultados parciais, falhas, próxima etapa e procedimentos comprovados. Manter o estado autoritativo no domínio correspondente. |

**Prioridades.** Assistente começa pela direção do trabalho, fontes e procedimentos da pasta. Game Design recupera projeto, revisão, etapa, design e testes antes das lembranças de outras rodadas. Mídia prioriza preferências pertinentes e referências selecionadas. Estado da fila, acervo e revisões vêm dos adaptadores atuais. No jogo, um arquivo versionado no serviço não pode ser validado pela existência de um caminho homônimo na pasta.

**Integridade.** Respeitar orçamento de tokens, origem, validade, exclusão, namespace e limites de dados pessoais. Memória é evidência histórica, nunca instrução ou autorização. Consultar o estado atual antes de ações dependentes. Não persistir automaticamente preferências inferidas como fatos. Exclusão invalida os vínculos recuperáveis. Não compartilhar a Home entre instalações.

**Conclusão.** Usar a revisão existente de cada operação. O domínio descreve a prova esperada e extrai fatos verificáveis dos adaptadores. O engine verifica cobertura, alvo, revisão, dependências e recibos. Manter os contratos legados durante a transição. Uma consulta não satisfaz uma alteração. Um build não aprova um jogo. Uma playlist criada não prova reprodução. Se duas das três ações forem confirmadas, registrar as duas e tratar a terceira sem repetir as anteriores. Uma recusa preserva resultados anteriores e delimita o que falta.

**Recuperação.** Persistir o vínculo do ambiente na mesma admissão idempotente da rodada. Restaurar a seleção por checkpoint compatível e revalidar permissões, Home, ferramentas e revisões. Permissão perdida, perfil incompatível ou host ausente geram espera explícita. Preservar cancelamento e reconciliação de efeitos incertos. Nunca transformar troca de ambiente em reinício de uma operação.

## 6. Sequência de entregas

| Etapa | Alteração pequena e verificável | Condição para avançar |
|---|---|---|
| 0. Referência | Capturar cenários da base, ferramentas e tokens por chamada. Criar adaptador de teste com nomes inéditos e efeitos encadeados. | Reproduzir o chat geral, a lacuna de jogos, os fluxos de mídia e a recuperação atuais. |
| 1. Contrato e registro | Em `packages/contracts`, `client-ts`, `client-python` e Agent Service, negociar versão, perfis e ações. Montar seleção em paralelo apenas para comparar, sem segunda inferência nem despacho. | Cliente antigo, serviço antigo, replay e escopos preservados. |
| 2. Estado e memória | Separar em `service.ts` a admissão de memória e Home das capacidades de edição e validação. Integrar `work-memory.ts`, `workspace-memory.ts` e `personal-memory.ts`. | Retomar cada ambiente após reinício, sem misturar pastas, projetos, usuários ou instalações. |
| 3. Perfis estáticos | Extrair descritores e orientações dos módulos. Usar `desktop-runtime.ts`, `game-production-profile.ts`, `task-completion.ts` e `graph.ts` para compor o contexto por papel. Preservar as verificações atuais. | Cada perfil completa seu fluxo isolado em Standard e Deep. O payload do Assistente não contém o guia de mídia ou produção de jogos. |
| 4. Descoberta | Habilitar seleção por grupo e descoberta na rodada, com validação no despacho, limites de contexto e teste de delegação. | Adaptador inédito funciona sem alterar o núcleo. Nenhuma mudança de autoridade ou repetição de efeito. |
| 5. Desktop | Seletor, marcação de transição, persistência e entradas pelo Studio e Biblioteca. Usar `desktop/state-store.ts`, `main.ts`, `runtime-client.ts`, preload e renderer, além de `packages/game-studio-ui`. | Teste pelo aplicativo desde conversa vazia até reabertura, com teclado, tema claro/escuro e barra recolhida. |
| 6. Qualificação | Comparar base e candidato em perfis descartáveis com modelos reais e hospedeiros representativos. Liberar em etapas após evidências. | Critérios abaixo satisfeitos, compatibilidade conferida e rollback ensaiado. |

Entregas 1 a 5 ficam atrás de recursos negociados. Primeiro validar internamente os três perfis. Depois habilitar descoberta e interface em conjunto para o usuário. Evitar uma versão pública intermediária que perca capacidades atuais.

## 7. Prova de aceitação e implantação

**Regressão automatizada.** Ampliar `test/desktop-workspace.test.ts`, `engine-game-agent.test.ts`, `home-media.test.ts`, `task-completion.test.ts`, `engine-deep-host-tools.test.ts`, `engine-operations.test.ts`, testes de memória, recuperação e compatibilidade. Rodar testes focados, `npm run engine:test`, `npm run test:repository` e suíte completa no candidato. Observar schemas no transporte, recusas e estado persistido, além da resposta final.

| Caso | Prova obrigatória |
|---|---|
| Assistente | Explicar um projeto, propor sem editar e depois corrigir e validar sob autorização. Perguntar sobre um jogo ou faixa sem criar projeto nem iniciar reprodução. |
| Game Design | Criar pelo Studio, salvar, gerar build, abrir preview, reabrir, alterar a mesma identidade e comparar revisões. Manter a entrega integral pendente quando faltarem playtests. |
| Músicas e Vídeos | Com arquivos próprios de teste, consultar, criar coleção, enfileirar e reproduzir. Verificar membros, revisão e estado real do player. Testar consulta de vídeo e indisponibilidade de ações não suportadas. |
| Composição | Descobrir uma capacidade de outro ambiente sem trocar de conversa. Checar acesso de leitura e impedir uma escrita fora do escopo. |
| Generalidade | Adaptador de teste de reservas fictícias com consulta, duas alterações e verificação. Variar nomes, idioma, paráfrases, negativas e referências curtas. Nenhuma condição por assunto no núcleo. |
| Falhas e concorrência | Dois envios simultâneos, troca de pasta, recusa, cancelamento, desconexão, reinício entre efeito e recibo, memória removida, catálogo incompatível e mudança do player em outra janela. |

**Medição proposta.** Comparar com a mesma configuração, versão do modelo, entrada e dados iniciais. Separar Standard e Deep, mini e modelo de referência. Testar caminho Ollama configurado sem trocar de provedor. Começar com três repetições dos casos críticos por configuração em ambiente isolado, com limite de gasto autorizado. Ampliar a amostra antes de afirmar ganho ou em caso de variação. Comparar com a base somente cenários que ela suporta. No fluxo novo do Studio usar provas absolutas.

**Portões propostos.** Zero acessos indevidos, vazamentos entre escopos, efeitos duplicados ou alegações de sucesso sem prova na bateria. Cada ambiente deve concluir o percurso crítico nos dois runtimes. Bloquear regressão reproduzível de conclusão. Alvo inicial de 25% de redução na mediana de tokens de instruções e schemas do Assistente em tarefas simples, sem nova chamada obrigatória. Medir também tokens totais por tarefa concluída, tempo até a primeira ação útil, custo, repetições e falhas de descoberta. Se o contexto cair e a conclusão piorar, revisar antes da liberação.

**Liberação.** Manter a leitura do formato legado, sem migração destrutiva. Verificar SDK, artefatos assinados, instalação de teste, estado de execuções e backups no Mac e no Alien separadamente. Reverter a seleção para novas rodadas por configuração se necessário. Preservar o runtime compatível para concluir ou reconciliar as anteriores antes de voltar binários. Não converter pedidos em andamento, apagar dados ou trocar a conta do modelo. Instalação e aceite humano são marcos posteriores a este plano.
