# Qualidade de entrega por ambiente · 28 de dezembro de 2026

**Objetivo aceito, qualificação em andamento.** Fonte ativa local-agent-companion,
worktrees/companion/home-media, test/environment-product-quality sobre f67387d,
árvore inicialmente limpa. Responsável pela execução e comparação · Codex.
Blocos engine, game-design e companion-macos. Escopo em docs/quality, scripts de
qualificação, testes e correções no componente responsável a partir das falhas.
App instalado 0.13.20, engine 1.1.19 e02a066 assinado. Interfaces via SDK e
Electron, sem mudança de autoridade, perfil pessoal, distribuição ou KidOS.
Cada alteração é reversível por commit. Não há migração de dados prevista.

[B59 a B71 · Code e mídia](#b59-a-b71--game-design-em-espera-foco-em-code-e-músicas-e-vídeos) · [B58 · Gravações e revisão](#b58--duas-confirmações-e-um-único-registro-após-a-recarga) · [B57 · Fila](#b57--o-que-ficou-indisponível-enquanto-a-sequência-estava-parada) · [B56 · Progresso após o início](#b56--o-que-aconteceu-depois-do-início) · [B55 · Recuperar a continuação](#b55--o-agente-recupera-a-leitura-inteira) · [B54 · Memória e retomada](#b54--quais-linhas-o-agente-já-tinha-lido) · [B53 · Reserva e foco](#b53--o-que-impediu-a-próxima-chamada) · [B52 · Encerramento e fila](#b52--o-agente-percebe-quando-pode-faltar-uma-chamada) · [B51 · Progresso e saldo](#b51--quanto-avançamos-e-por-que-a-rodada-parou) · [B50 · Três pontes](#b50--três-pontes-um-aviso-que-desaparece-e-uma-entrega-interrompida) · [B48 · Teste em duas abas](#b48--o-efeito-confirmado-sobrevive-em-outra-aba) · [B49 · Encerramento](#b49--encerrar-com-o-que-foi-demonstrado) · [B46 · Avanço de 73%](#b46--a-agenda-recupera-o-trabalho-em-andamento) · [B47 · Gravações](#b47--duas-confirmações-preservam-os-dois-efeitos) · [B45 · Fila](#b45--o-que-o-player-confirmou) · [B44 · Code](#b44--o-que-o-teste-aprovado-realmente-verificou) · [Estimativa B43](#b43--avanço-estimado-em-67) · [Estimativa B42](#b42--avanço-estimado-em-63) · [Estimativa B41 e evidências](#b41--quanto-falta-para-os-três-objetivos)

## B126 · O que o agente conseguiu demonstrar?

**Decisão.** Mantive o mesmo pedido e o mesmo critério de êxito para as duas entregas em cada tarefa. O foco do ajuste foi a memória de trabalho do agente, que agora distingue o que precisa demonstrar, o que observou e o que ainda precisa investigar. As permissões, os critérios de aprovação e a quantidade de chamadas do ensaio continuam iguais. Game Design segue em pausa.

| Entrega e condição | Companion | Referência feita no Codex |
| --- | --- | --- |
| Aplicação nova de empréstimos, largura de 1.130 px | 12/13 | 13/13 |
| Mesma entrega, largura de 390 px | 11/13 | 13/13 |
| Saldo, 16 novos casos após editar e excluir | 4/16 | 16/16 |
| Retomar três posições em ordem após interrupção, duas rodadas | Padrão 2/2, Deep 1/2 | Cliente direto 1/2 |
| Cópia indisponível, suspender sem executar a sequência incompleta | Padrão e Deep 2/2 somados | Cliente direto 1/1 |

**Code com modelo real.** Usei Qwen3-Coder 30B pelo Ollama local, com o agente Padrão do motor em revisão. As três tentativas partiram de pastas vazias com o mesmo pedido. A primeira falhou ao alinhar os critérios em 36 s. O ensaio interrompeu a segunda aos 390 s e recebeu o encerramento aos 396 s. A terceira escreveu o aplicativo e dois scripts e aguardou intervenção após 639 s. Uma validação isolada ficou pendente. O ensaio permitia escrita normal e validação Node isolada em imagem pré-carregada, recusou dois comandos gerais e não oferecia prévia interativa. Esse limite afeta a comparação de autonomia. O servidor registrou 22 requisições locais de chat no período das três tentativas. Os contadores do cliente são parciais. Zero novas chamadas à OpenAI.

**Experiência do usuário.** Testei o HTML produzido sem edição. O fluxo de cadastro, empréstimo, recusa da duplicata, devolução, novo empréstimo e histórico após recarregar funcionou. Corrigi uma contagem do ensaio que incluía linhas ocultas. O teste final confere o responsável ativo e a quantidade de registros no histórico. O Companion interpretou parte do nome literal como formatação, e em 390 px o conteúdo excedeu a tela em 137 px. A referência que desenvolvi no Codex preservou o texto e se ajustou às duas larguras. O Chrome offline recarregou as páginas em cada perfil. Falta testar reabertura em outro processo e aparelho físico. Os dois scripts do agente procuravam trechos de código. A revisão externa mediu os efeitos na interface. A comparação cobre a qualidade da única saída disponível entre três tentativas, sem equivalência de tempo, ferramentas ou custo com o Codex.

**Comparação histórica.** Reabri também os dois aplicativos Saldo preservados. O Companion usou GPT-4.1 como executor na geração anterior. Ambos passaram 16/16 nas conferências de saldos e registros dos novos casos. O Companion acertou datas em 8/16 e preservou descrições em 8/16. Só 4/16 passaram em todas as verificações. O Codex acertou todos. Essa repetição mede o problema nos arquivos originais e não permite atribuir ganho ou perda à alteração atual do motor.

**Mudança genérica no motor.** Antes, o executor recebia instruções extensas e repetidas para situações diferentes. Agora o motor recompõe o contexto da rodada a partir das observações disponíveis para cada critério. O executor vê o resultado, o tipo de evidência e o que falta. Ele é orientado a escolher o risco mais importante, prever um contraexemplo e comparar a medição com a entrada original. Se o teste falha, deve distinguir uma falha do teste de um defeito na entrega. A revisão de cobertura e validade continua independente. A decisão programada nos dois grafos exigiu seis passos por grafo, primeiro com uma verificação inadequada e depois com execução independente. A seção de instruções acumulada em cada grafo caiu de 38.769 para 9.264 caracteres (76,1%). Isso mede a seção específica. A redução de tempo, de custo e de erros do modelo ainda precisa de um ensaio antes/depois pareado.

**Limite descoberto.** Na terceira tentativa, a revisão enumerou seis critérios, vinculou a validação a c2 e a execução a c1. Os outros quatro ficaram sem direcionamento explícito para a verificação. O executor não provou o uso real. O próximo ajuste deve partir de como cada efeito pode ser observado com os recursos autorizados, manter o vínculo com o pedido durante a revisão e comunicar as lacunas. Comparar em um pedido novo, incluindo um caso de falha e outro de retomada. Sem exemplos do ensaio no motor.

**Mídia.** Usei falas sintéticas locais, biblioteca e player reais em Chrome offline, permissões e fonte simuladas, decisões programadas nos dois agentes e um cliente de referência que escrevi no Codex. Na primeira passagem o Padrão iniciou em 19,87 s. Deep e cliente direto excederam o prazo de 24 s. Na repetição, os três entregaram as posições 1, 0, 1, preservadas após reabertura, com inícios em 7,34 s, 7,07 s e 1,69 s respectivamente. Em todas as retomadas as duas cópias foram localizadas sem nova transferência. Com uma cópia indisponível, os três pararam sem iniciar a sequência. O indicador verified do ensaio também aceita uma parada segura. O placar de entrega exige três finais e a ordem recuperada. Houve duas falhas de partida em seis tentativas com as duas cópias disponíveis. A instabilidade também ocorreu no cliente direto. A causa continua em investigação. Falta validar o pedido completo com inferência real, busca e aquisição autorizada.

**Integração.** Bloco engine, home-media, test/environment-product-quality sobre 36b1cdb, com mudanças prévias. Patch B126 em artifact-validation.ts, desktop-runtime.ts e testes artifact-validation e workspace-usability.test. Impacto nos consumidores do fluxo de validação do motor compartilhado. Contratos públicos e aprovações preservados. Tipagem, compilação, 276 testes focados, 42 de repositório e builds locais do motor e desktop passaram. O build do motor registrou aviso de empacotamento WASM. Instalação e aceite do aplicativo continuam pendentes. Os resultados são por tarefa e condição. Somar verificações repetidas como se fossem novas entregas distorceria o progresso.

## B125 · O agente sabe o que já entregou?

**Critério de evolução.** Em cada frente ativa, dar ao Companion e ao Codex o mesmo pedido e os mesmos critérios de entrega. Registrar produto, qualidade da decisão, operações extras, tempo até o resultado, falhas e consumo de modelo em colunas distintas. Separar uma aplicação gerada com inferência real, uma decisão programada e um cliente direto que escrevi no Codex. O último fornece uma estratégia de referência, conhece o ensaio e usa os mesmos serviços de mídia. A comparação de velocidades entre modelos requer execuções autônomas, versões, ferramentas e orçamentos registrados. A média histórica de 85% fica no histórico. Game Design permanece em pausa.

| Tarefa medida | Companion Padrão | Companion Deep | Referência Codex |
| --- | --- | --- | --- |
| Retomar a sequência com as duas cópias, antes | 0 IDs, bloqueado | 0 IDs, bloqueado | 2 IDs no cliente direto |
| Retomar após o ajuste, usando o contexto de planejamento | 3 de 3 posições | 3 de 3 | 3 de 3 |
| Repetir usando só as referências recebidas pelo executor | 3 de 3 | 3 de 3 | 3 de 3 |
| Interromper ao consultar e descobrir uma cópia indisponível | Parou | Parou | Parou |
| Exportações do Saldo após reabrir, aplicativo da B109 | Sem entrega Padrão nessa amostra | 4 de 16 | 16 de 16 |

**Onde a estratégia divergiu.** Pedi duas cópias e três reproduções, na ordem vento, maré, vento. Injetei uma falha antes de enviar o primeiro comando ao player. O objetivo da primeira rodada ficou bloqueado, a fila ficou vazia e a biblioteca já continha dois resultados. Meu cliente guardou os identificadores devolvidos, voltou a consultar a disponibilidade das cópias e a versão da fila depois do pedido explícito de retomada. O motor só selecionava referências de rodadas verificadas. Padrão e Deep salvaram dois IDs e entregaram zero ao planejamento seguinte. O roteiro de decisão buscou no catálogo local quando faltaram esses IDs. Isso mede a informação estruturada disponível. Um modelo autônomo ainda poderia encontrar os itens de outra maneira.

**Mudança na arquitetura cognitiva.** O motor separa o status do pedido da existência de resultados intermediários. Reaproveita referências estruturadas da conversa recente, marcando as de rodadas bloqueadas como parciais e preservando a identificação do ambiente. O planejador recebe possíveis entradas para decidir o próximo passo e o executor recebe as compatíveis com suas operações e o tipo de evidência pedido. A orientação pede nova consulta à fonte antes do uso. Essas referências têm o mesmo limite de oito mensagens e doze IDs e ficam fora das confirmações da rodada atual. As autorizações continuam com o serviço. O modelo decide o que fazer com a observação. Mudei o contexto compartilhado do motor. O teste adicional usa operações de registros, inclusive uma operação indisponível, para verificar se o mecanismo se aplica a outro domínio.

**Desempenho e recuperação.** Nos dois ensaios positivos, Padrão e Deep concluíram a retomada em 4 de 4 execuções ao todo. O cliente direto concluiu 2 de 2. Todos encerraram três ocorrências na ordem pedida, restauraram a mesma ordem com o player parado e fizeram apenas duas transferências no total por execução. Cada agente usou quatro chamadas de ferramenta no segundo pedido, incluindo a consulta final. No controle adverso, simulei um arquivo indisponível na resposta da leitura atual. Os três caminhos interromperam antes de tocar, sem transferir outra cópia. A decisão de parar foi programada. O ensaio comprova a leitura disponível para o modelo e a resposta do sistema a essa decisão.

| Tempo entre o envio ao player e o primeiro início | Padrão | Deep | Direto Codex |
| --- | --- | --- | --- |
| Retomada pelo planejamento | 2,481 s | 2,123 s | 17,222 s |
| Referência entregue ao executor | 16,405 s | 23,311 s | 20,615 s |

O controle direto usa a mesma biblioteca e o mesmo player. O tempo inclui a variação entre inicializações do navegador. Dois ensaios por caminho, em sequência, são insuficientes para classificar rapidez. Na contraprova nativa sem Companion, 8 de 8 partidas a frio em perfis distintos registraram espera e expiraram em 24 s antes de tocar. Reproduzi a falha com AAC e PCM, nos elementos de áudio e vídeo. As medições foram feitas em momentos diferentes. Ainda falta isolar a condição de partida no Electron.

**Code.** Voltei a abrir as entregas históricas preservadas do Saldo, com hashes registrados em summary.json. O Companion Deep da B109 usou GPT‑4.1 de 14/04/2025 no executor e GPT‑4.1 mini da mesma data no planejamento e na avaliação. A geração original registrou 22 chamadas, 230.748 tokens de entrada, 11.477 de saída e 325.363 debitados no controle local. O modelo exato do Codex e a equivalência de custo não estão comprovados. O pedido completo está em code-request.json. Reexecutei as duas aplicações com Chrome offline e conferi o CSV fora de cada aplicativo. Oito exportações por entrega em cada fuso, com filtros, descrições simples e caracteres especiais, duas repetições. Companion passou em 0/8 na Bahia e 4/8 em Tóquio. Codex passou em 8/8 em cada fuso. No Companion, as datas divergiram na Bahia e o CSV perdeu a estrutura em oito casos com texto especial. O verificador independente manteve as falhas mesmo após restaurar o relatório. O aplicativo avaliado é o original. A alteração de memória ainda não foi testada em uma nova geração real de Code.

**Limites e próximos critérios de aceite.** Nenhuma nova chamada à OpenAI nesta rodada. O provedor de teste usa decisões programadas. Seus contadores de reserva são simulados. O consentimento, o catálogo de origem e a transferência usam substitutos locais. As cópias são locuções sintéticas, com biblioteca, persistência e reprodução reais em Chrome offline e transporte IPC simulado. A equivalência funcional do ensaio de retomada ainda precisa ser confirmada com decisões autônomas, acesso autorizado e retomada no aplicativo do Mac. Em Code, o critério é uma nova entrega integral sob o mesmo pedido, avaliada também com entradas inéditas em comparação com o Codex. O limite adicional de inferência paga aguarda autorização. Game Design continua em espera.

**Integração.** Motor compartilhado no checkout home-media, branch test/environment-product-quality, base 36b1cdb com alterações anteriores. Patch B125 incremental em desktop-runtime.ts, task-completion.ts e task-completion.test.ts. A alteração reutiliza o relatório existente. Nenhum contrato público ou política de aprovação mudou. Os clientes que enviam resultados parciais no mesmo ambiente passam a ter as referências disponíveis. Clientes antigos continuam enviando relatórios verificados. Passaram as verificações de tipos, a compilação, 274 testes focados, 42 do repositório e builds locais do motor e desktop. O build do motor avisou sobre o caminho WASM no adaptador de recursos de jogos. Validação de instalação e geração real seguem pendentes.

## B124 · Quando uma nova tentativa pode resolver a pendência?

**Objetivo e progresso.** Code deve conseguir criar, corrigir e verificar uma aplicação inteira. Músicas e Vídeos deve concluir e comprovar a entrega quando ocorre uma interrupção. A estimativa histórica das frentes ativas permanece em 85%, média de Code 90% e Músicas e Vídeos 80%. Game Design segue em pausa. Para elevar os marcos é preciso demonstrar uma nova entrega com decisões autônomas em ambiente real.

### Code · trocar uma medição inválida sem ocultar uma falha real

**Problema real de origem.** Na geração B109, o agente tentou comprovar comportamento imprimindo as instruções do teste. A B123 passou a preservar verificações independentes, mas deixou um obstáculo. Uma nova medição válida não conseguia fechar a pendência causada por uma cópia. O motor orientava o agente a trocar o método e ao mesmo tempo exigia repetir o comando que só imprimia o texto.

**Comparação reproduzível.** Para o mesmo pedido de uma função com operandos de sinais diferentes, o controle que escrevi chama a função entregue e confere o produto de −3 e 4. O primeiro verificador do Companion imprimiu um arquivo de instruções. Depois o agente salvou e executou a medição direta. Em Padrão e Deep as duas versões produziram a medida correta, −12. A versão anterior encerrou bloqueada nos dois perfis sem chamar o revisor. A nova encaminhou apenas a medida independente ao revisor e finalizou 2/2. O histórico retém a cópia como falha e aceita só a segunda prova. São seis respostas roteirizadas por perfil na correção e sete na contraprova, incluindo a tentativa de finalizar. O agente decide o próximo passo a partir de uma sequência simulada e o avaliador aceita os resultados recebidos. Executei os programas de prova reais em Node em um diretório efêmero, com transporte de contêiner simulado.

**Mudança no motor.** O host registra uma marca opcional no comprovante quando a saída completa coincide com uma entrada após normalização. O motor só permite que outra medição feche essa lacuna se ela vier depois, passar, conservar a dimensão e os alvos e cobrir todos os critérios afetados. A revisão verifica de novo a versão dos arquivos, cobertura e aceite da evidência. A cópia permanece auditável. Recusas, erros de execução e asserções que falharam continuam vigentes. Um texto imitando o diagnóstico ou um registro antigo sem a marca também preserva a falha. A prova ainda depende do revisor para avaliar se o teste realmente cobre a intenção do usuário.

**Resultado da aplicação.** Voltei a executar o Saldo de B109 e a referência Codex offline, nos fusos da Bahia e de Tóquio. O Companion passou em **4/16**, o Codex em **16/16**. As divergências de data e descrição ainda aparecem. O motor preservou ambas depois de restaurar o relatório. O controle continuou aprovável nas duas séries. Nos dois perfis repeti também a verificação com dois arquivos. O segundo sucesso não apagou a falha do primeiro e apenas as duas provas medidas após o reparo chegaram ao aceite. Não alterei as aplicações comparadas.

### Músicas e Vídeos · expiração, retomada e fila

**Início a frio.** Em sete partidas com Chrome novo, duas locuções locais e reprodução silenciada, seis filas terminaram na ordem 1, 0, 1. Padrão e Deep concluíram duas vezes cada. O cliente direto que escrevi concluiu duas vezes e expirou uma. A preparação foi informada entre 5 e 51 ms. O primeiro início demorou até 23,005 s após a preparação. Em quatro tentativas o navegador indicou espera por dados, inclusive no controle direto. No caso que expirou, ele leu os metadados e interrompeu a tentativa após 24,002 s. O player ficou pausado, com fila vazia. Nos registros de diagnóstico, o intervalo grande precede a prontidão para tocar. A origem do atraso permanece em investigação.

**Defeito da retomada.** Depois de expirar um comando, a mesma fonte pode continuar carregada. Antes da correção o player só informava preparação no evento de carga de metadados. Ao repetir explicitamente o pedido, o evento não se repetia. Na série exploratória, o controle direto e o Deep completaram a retomada, mas o Padrão perdeu o segundo pedido em 12,002 s. Agora o controlador informa a preparação quando a fonte válida já tem metadados e monitora uma carga ainda pendente. Uma fonte vazia, com erro ou encerrada exige novo carregamento. O início real e a confirmação final continuam obrigatórios. Mantive os prazos existentes e o cancelamento de um comando vencido.

**Contraprova controlada.** Impus uma espera de 25,4 s na primeira tentativa e 13 s no segundo pedido, com o mesmo item já carregado e relógio real. A versão anterior interrompeu o segundo pedido de Padrão em 12,001 s. Com a correção, Padrão registrou preparação em 1 ms, começou em 13,006 s e terminou a sequência. O controle direto com a mesma correção completou os três itens com PCM em 13,005 s até o primeiro início. O segundo pedido veio do cliente de teste, após reler a fila e conferir a revisão. Padrão e Deep registraram a interrupção do primeiro pedido e conferiram o estado. A decisão autônoma de retomar ainda precisa de prova com modelo real.

**Limites e resultados adversos.** No ensaio com o controlador novo e duas esperas controladas, seis das oito partidas que exigiam aquecimento completo do navegador pararam antes de chegar ao comando. As duas restantes completaram a fila. Em outra série, o aquecimento foi limitado a três segundos e o pedido prosseguiu mesmo com o navegador frio. O controle direto completou. Padrão e Deep receberam o marco de preparação em 1 ms, mas expiraram outra vez aos 24 s. A fila continuou vazia e nenhum início tardio ocorreu. Assim, três das cinco retomadas que chegaram ao segundo pedido terminaram. Com o segundo atraso artificial de 13 s, restavam cerca de 11 s para a reprodução real. Esses casos não estimam a taxa normal de sucesso.

**Evidência e limites.** A biblioteca, a fila e a reprodução usaram código local e arquivos de locuções sintéticas. A busca, a transferência, o consentimento e o transporte IPC usaram substitutos locais sem rede. Nos três sucessos a biblioteca reaberta preservou a ordem e o índice final, com o player parado, dois arquivos e três reproduções. Nenhum caso iniciou uma segunda transferência para a ocorrência repetida. O diagnóstico continua limitado ao navegador offline. Restam validar o início a frio no Electron do Mac, a aquisição de uma fonte autorizada e a tomada de decisão real pelo modelo.

**Integração.** Árvore test/environment-product-quality sobre 36b1cdb, patch incremental em Rodada124/B124.patch. O contrato de comprovação aceita um campo opcional e preserva os relatórios antigos. Conferi os seis arquivos pelos seus hashes antes e após a integração. Tipos do app e engine, 270 testes focados, 42 testes de repositório e builds temporários do motor e desktop passaram. O empacotador emitiu o aviso sobre o arquivo WASM do adaptador de recursos de jogo. Game Design continua em espera. A renovação do limite para inferência paga e a sessão gráfica desbloqueada seguem pendentes. Os testes usaram o provedor simulado. O aplicativo instalado continua pendente de atualização.

## B123 · Duas verificações independentes sobre a mesma entrega

**Objetivo e progresso.** Medir se Code entrega uma aplicação completa e se o motor conserva evidências de cada comportamento solicitado. Medir se Músicas e Vídeos obtém os itens, inicia a reprodução e conserva a sequência ao reabrir. Estimativa histórica de 85% nas frentes ativas, média simples de Code (90%) e Músicas e Vídeos (80%). Game Design permanece em pausa e fora da média. Os percentuais expressam uma estimativa dos marcos de produto. Cada ensaio abaixo tem seu próprio denominador.

**Code, aplicação preservada.** Para a mesma tarefa, testei novamente o Saldo produzido pelo Companion em B109 e o aplicativo que desenvolvi como controle. Chrome offline, oito casos por aplicativo em cada fuso, com exportação e leitura independente do CSV. A entrega do Companion passou em 0/8 na Bahia e 4/8 em Tóquio. A referência Codex passou em 8/8 em cada fuso. A data civil de 1º de março de 2028 retrocedeu um dia no oeste. Quatro exportações em cada fuso também perderam a estrutura de colunas em textos com delimitador ou aspas. A comparação reutiliza os dois aplicativos preservados, com 32 observações. A qualidade da próxima geração continua por medir.

**Causa reproduzida.** No mesmo critério, dimensão e destino, o último teste substituía qualquer teste anterior. A categoria aprovada ocultou a falha de data, e o valor aprovado ocultou a falha de descrição. Em original.json, as duas séries da entrega defeituosa ficaram aprováveis mesmo depois de restaurar o relatório. O ensaio forneceu medições anteriores ao adaptador de validação após conferir a identidade dos arquivos. O revisor programado aceita tudo que recebe. Isso testa a proteção do motor diante de um revisor permissivo.

**Correção geral.** Cada observação distingue comando e argumentos, caminhos dos testes e resultado esperado, dentro do contrato, execução, critério, dimensão e destinos. Um identificador curto liga o erro ao resultado da ferramenta. Após corrigir a entrega, a mesma verificação pode substituir seu resultado. Se a entrega mudou, também é preciso atualizar as outras evidências afetadas. Uma recusa continua bloqueando a aprovação. Se o comando anterior ficar indisponível, outra ferramenta só acrescenta evidências e a pendência original continua aberta. Em final.json, o motor impediu ambas as aprovações indevidas e preservou as duas e as três provas válidas do controle. O motor usa a identidade da chamada. A equivalência semântica de uma asserção alterada dentro do mesmo script ainda depende de revisão.

**Contraprova em Padrão e Deep.** Pedi dois arquivos com duas linhas cada. A primeira versão tinha uma linha no primeiro e duas no segundo. Um único verificador escrito para o ensaio conta linhas de cada arquivo em um processo Node local. O transporte do contêiner e as decisões do modelo foram simulados. Em ambos os perfis, o motor anterior aceitou só a segunda prova e encerrou a tarefa após quatro chamadas roteirizadas. Com a correção, ambos rejeitaram o primeiro encerramento, passaram pelo reparo programado e terminaram após oito chamadas. Só as duas medições refeitas na versão final receberam aceite. O mecanismo bloqueou o falso sucesso. O modelo ainda precisa demonstrar que realiza o reparo por conta própria.

**Músicas e Vídeos.** Duas locuções sintéticas locais, três posições na ordem 1, 0, 1. A cada tentativa abri um navegador novo sem rede e com áudio silenciado. Usei o player, a biblioteca e a persistência locais, com aquisição e transporte de teste. Padrão e Deep tiveram duas execuções cada, com decisões programadas. Meu cliente direto acionou o mesmo player em três tentativas AAC e mais duas com conversão para PCM antes da reprodução. Todas as nove chegaram aos três finais e recuperaram a fila parada na ordem correta.

Nos sete ensaios AAC, o tempo da preparação ao primeiro início ficou entre 4,455 s e 23,547 s, com mediana de 11,629 s. O caso mais lento deixou 453 ms de margem até o limite de 24 s. A preparação levou entre 5 e 31 ms nos nove ensaios. O player registrou stalled em oito, inclusive com PCM e no controle direto. O intervalo observado se concentra entre os metadados e a liberação da reprodução. A causa ainda está aberta. As duas expirações a frio de B122 continuam no histórico.

**Validação e saldo.** Verificações de tipos, 268 testes focados e 42 do repositório. Builds temporários do motor e desktop. A rodada usou a árvore test/environment-product-quality sobre 36b1cdb e preservou as alterações anteriores. O patch incremental está em Rodada123/B123.patch. A mudança afeta a validação de entregas pelo motor compartilhado. O ensaio do player foi diagnóstico. Seguem pendentes a geração de uma aplicação inédita com modelo real, a aquisição autorizada com recuperação no aplicativo nativo, a qualificação da inicialização a frio e o aceite de uso. A cota anterior foi consumida e a renovação continua pendente. A sessão bloqueada impediu a prova gráfica anterior no Mac. Distribuição e instalação seguem pendentes.

## B122 · Prazo do player e revalidação de uma entrega

**Objetivo.** Code deve produzir uma aplicação completa e comprovar o comportamento da versão entregue. Músicas e Vídeos deve concluir o pedido, reconciliar confirmações perdidas e impedir efeitos tardios depois de encerrar um comando. Game Design segue em pausa. A média histórica de 85% combina 90% em Code e 80% em Músicas e Vídeos com pesos iguais. Esta rodada mediu dois problemas específicos. A qualificação dos produtos continua aberta.

**Músicas e Vídeos.** Em B121 houve doze tentativas sem confirmação a tempo, duas com início tardio. Reproduzi o atraso introduzindo uma espera de 25,4 s no primeiro início. Em original.json, caso direct-expire, o processo principal encerrou o pedido aos 58.639 ms. O player iniciou aos 60.037 ms, 1.398 ms depois, e logo pausou. A janela ainda aguardava a reprodução. O desktop agora avisa a janela original quando o pedido de início expira. O player interrompe apenas o pedido pendente com o mesmo identificador. Atrasos de um pedido antigo perdem o direito de confirmar, avançar a fila ou interromper uma operação posterior, inclusive com o mesmo arquivo. O limite ficou em 24 s após a preparação. A correção atua no controle de reprodução do desktop, independentemente da tarefa solicitada ao agente.

**Comparação em condições iguais.** Usei duas locuções sintéticas locais de três segundos em três posições, vento, maré e vento. Executei cada cenário por Padrão, Deep e um cliente direto escrito pelo Codex. O controle direto usa a mesma biblioteca e o mesmo player. Os perfis do Companion executam o fluxo do agente com decisões programadas. O ensaio compara execução e recuperação. A interpretação autônoma de um pedido pelo modelo continua pendente.

| Cenário na matriz final | Padrão | Deep | Controle Codex | Observação após reabrir |
| --- | --- | --- | --- | --- |
| Início sem preparação prévia | 3 finais | 3 finais | 3 finais | Ordem 1, 0, 1 |
| Primeira resposta perdida depois de gravar | 3 finais | 3 finais | 3 finais | Uma reconciliação, ordem 1, 0, 1 |
| Sequência normal | 3 finais | 3 finais | 3 finais | Ordem 1, 0, 1 |
| Atraso acima do limite | Bloqueado | Bloqueado | Pedido recusado pelo controle | Fila vazia, dois itens disponíveis, zero inícios |

Nove pedidos chegaram ao fim e três expiraram de forma segura. Os doze casos satisfizeram as condições esperadas. A matriz em batch.json registra em cada caso as duas transferências locais simuladas, o relógio do controle e a fila restaurada do SQLite. A leitura do estado após a expiração impediu uma nova tentativa incerta nos dois perfis. Nos três casos de concorrência em competing.json, uma pausa de outro usuário prevaleceu. As decisões de aprovação, a origem dos arquivos e o transporte IPC foram simulados. O player executou no Chrome sem som, com código de home, preload e renderer e temporizador real.

**Falhas que permanecem.** Fora da matriz final, directrun.json e combined.json registram uma expiração a frio cada, no controle direto e em Padrão. As duas interromperam o pedido. A causa da demora intermitente continua aberta. Os ensaios de desenvolvimento tiveram também erros no próprio simulador, incluindo perda de resposta e roteamento do perfil. Para conferir a entrega, use o estado persistido e os eventos da matriz final. Os resultados parciais servem para diagnóstico. No Mac, o gerador de voz excedeu o prazo e duas tentativas de abrir o Electron com perfil descartável expiraram em 35 e 70 segundos. A tela estava bloqueada. Ainda falta executar o teste nativo com --expire-start e validar o transporte real.

**Code.** Pedi dois arquivos sob o mesmo critério. Depois do primeiro teste bem-sucedido, alterei apenas o verificador independente. O resultado anterior passou a representar uma versão antiga. O motor já detectava isso e oferecia 12 ferramentas no turno de reparo. Agora ele identifica a prova vencida no estado da revisão e orienta a repetir a verificação afetada com as entradas atuais, preservando os outros testes válidos. Oferece seis ferramentas nesse turno, entre elas run_validation. O comando genérico de sandbox sai desse turno. O limite de tentativas e as recusas continuam valendo. A comparação entre falhas considera a versão do verificador quando uma prova perde validade. A regra independe do idioma, domínio, formato e nome dos arquivos.

Nos arquivos stale-plain, stale-deep, repaired-plain e repaired-deep, as quatro execuções terminaram verificadas, com seis chamadas programadas do executor e três verificações. Apenas as duas verificações atuais foram aceitas em cada execução. As anteriores falharam na nova asserção sobre as ferramentas oferecidas. Na primeira investigação eu atribuí a falha à falta de revalidação. O ensaio inicial reutilizava o ID de uma chamada. Após corrigir os IDs, as duas versões revalidaram. A diferença comprovada está na orientação e nas ferramentas disponíveis. O controle independente do Codex executou o verificador em Node antes e depois da mudança e detectou a remoção de uma linha, depois confirmou a restauração. O teste do Companion usa arquivos reais e um substituto do executor Docker.

**Distância até a meta.** Continua pendente gerar uma nova aplicação completa e avaliá-la lado a lado com uma referência independente. Na última comparação do Saldo preservado, o Companion passou em 4 de 16 casos e a referência do Codex em 16. Ainda precisamos verificar a data e o CSV em fusos diferentes numa geração nova. Para mídia, falta comprovar a estabilidade a frio e a sequência completa com fonte autorizada, desktop nativo e modelo real. A cota anterior de inferência foi consumida. Esta rodada ocorreu localmente, sem chamadas pagas.

**Verificação e escopo.** Passaram 265 testes focados e 42 testes de repositório, checagens de tipos, compilação dos testes e builds locais do motor e do desktop para Mac arm64. Árvore home-media, test/environment-product-quality sobre 36b1cdb. O patch é incremental sobre B121 e Fontes.txt confere os nove arquivos de origem. A mudança de revisão vale para os clientes do motor compartilhado. O cancelamento usa um evento interno do desktop. O trabalho de qualificação está na árvore local. Distribuição assinada, instalação e aceite no aplicativo continuam pendentes.

## B121 · Teste parcial e reprodução sem gravação

**Objetivo.** Code precisa entregar uma aplicação que funcione de ponta a ponta. Músicas e Vídeos precisa concluir o pedido, recuperar o que for possível e interromper efeitos sem confirmação. Game Design continua em pausa. Mantive a referência histórica de Code em 90% e Músicas e Vídeos em 80%, com média de 85% para essas duas frentes. Os testes abaixo medem situações específicas. O aceite do produto continua aberto.

**Code, resultado do usuário.** Comparei a aplicação existente do Companion de B109 e a entrega direta do Codex para o mesmo pedido de B104. Em duas repetições, após recarregar e exportar com e sem filtro, o Companion passou em 0/8 na Bahia e 4/8 em Tóquio. Codex passou em 8/8 em cada fuso. O dia 1º de março de 2028 voltou para 29 de fevereiro na Bahia. Um ponto e vírgula em uma descrição que continha aspas dividiu campos. O leitor CSV independente verificou também valores, categorias e a tela. São 32 exportações de duas entregas preservadas. A geração de outra aplicação continua pendente.

**Code, reparo do agente.** Na tarefa de dois arquivos com o mesmo critério, o teste do primeiro passou. O revisor detectou que faltava testar o segundo. O executor recebeu uma orientação de falha de teste e ferramentas para iniciar processos arbitrários no sandbox. Agora, se todas as provas atuais passaram e os critérios estão cobertos, mas falta verificar parte da entrega, a revisão indica quais arquivos faltam. O agente recebe orientação para preservar as provas válidas e complementar a verificação. O turno de reparo usa seis ferramentas nos dois perfis, incluindo o validador. Os limites de aprovação e repetição continuam valendo. A condição é geral e independe do conteúdo ou formato produzido.

Com decisões programadas, a versão anterior e a nova concluíram as duas provas em cinco chamadas. Padrão e Deep receberam o diagnóstico específico na versão nova. O controle direto do Codex executou o verificador localmente e detectou a perda de uma linha do segundo arquivo. A integração do agente usou o conteúdo real da cópia de teste e um substituto para o executor Docker. A medição comprova a mudança na orientação e nas ferramentas oferecidas. A capacidade do modelo de resolver o problema sozinho ainda requer nova geração.

**Músicas e Vídeos.** O motor já bloqueava a execução quando a gravação do controle falhava. A interface continuava tocando os três segundos da primeira locução mesmo com a fila vazia. O desktop agora verifica se o recibo foi gravado. O player pausa a ocorrência provisória ainda sob seu controle quando não consegue confirmá-la. Uma ação posterior de outra pessoa tem prioridade. A perda de resposta depois de salvar continua permitindo conferir o recibo uma vez.

Comparei Padrão, Deep e o controle direto do Codex na mesma biblioteca, com duas locuções sintéticas de três segundos em três posições, vento, maré, vento. Nos três controles anteriores, a primeira locução terminou inteira após falha na gravação. Nas seis reversões após o início, o player corrigido pausou antes de 0,1 segundo de reprodução e a fila reabriu vazia. Ainda há início provisório. Nos nove casos com gravação válida, incluindo perda imediata e tardia da resposta, as três posições terminaram com apenas duas transferências. Nas três intervenções concorrentes prevaleceu a pausa da outra ação. Os perfis sinalizaram bloqueio quando o pedido ficou incompleto.

**Limites e repetições.** A matriz principal tem 21 casos com o player preparado. O teste inicial de concorrência omitiu o atendimento de uma consulta adicional à biblioteca. Repeti oito casos com essa leitura habilitada, incluindo as três disputas. O resultado de segurança se manteve. Nos ensaios preliminares, 12 tentativas atingiram o limite de 24 segundos do teste antes do início ou sem início observado. Em duas delas o início chegou atrasado. Conservei os registros em separado. A inicialização a frio e a resposta tardia do player ainda exigem validação no desktop.

**Verificação.** Duas passagens de 260 testes focados e 42 testes de repositório passaram. TypeScript, motor e desktop compilaram no Mac. Roteamento local simulado. Biblioteca SQLite e player em Chrome isolado com som silenciado, transporte instrumentado, catálogo e autorizações de teste. As decisões dos modelos foram simuladas. Nenhuma chamada paga. Continuam pendentes o aceite com modelo real, a aquisição autorizada de ponta a ponta e o teste da aplicação instalada. Evidência em Rodada121, com a matriz, as exportações e o patch incremental sobre B120.

## B120 · A confirmação se perdeu depois da gravação

**Objetivo e comparação.** Code deve criar uma aplicação completa e conferir toda a entrega. Músicas e Vídeos deve lidar com falhas sem repetir efeitos ou tomar o controle de outro usuário. Game Design continua em pausa. Indicadores históricos das duas frentes ativas, 90% e 80%, média de 85%. As provas locais desta rodada ainda deixam em aberto a geração e o uso no produto com modelo real.

**Code.** No mesmo pedido de entregar dois arquivos, o controle independente do Codex observa os dois diretórios de teste. O primeiro inclui o verificador e apenas um dos dois arquivos. O segundo inclui o outro. Antes da correção o motor aprovou a entrega parcial e também um arquivo que apareceu entre revisão e encerramento. Com a correção, recusou os dois casos e aceitou o conjunto após a segunda prova, mesmo em outra ordem. A revisão invalida o aceite anterior e confere os caminhos da união dos alvos atuais, incluindo descendentes de pastas, com exceção dos arquivos declarados como entradas de teste. O encerramento reconfere a lista de arquivos, o conteúdo e as provas. O controle usa o validador e um executor local de teste. Medir a cobertura do conjunto não demonstra que o teste observou todos os comportamentos, nem corrige retroativamente os erros da aplicação de B119.

**Músicas e Vídeos.** Repeti o mesmo pedido de três posições com a primeira repetida no fim. Comparei Padrão e Deep com a execução direta do Codex sobre a mesma biblioteca e o mesmo player. Os três pararam após uma posição na versão anterior. A confirmação chegou ao desktop, mas o transporte descartou a resposta. O catálogo foi gravado e ainda dizia que estava tocando. Ao reabrir, a fila ficou pausada na primeira posição.

O desktop agora associa o identificador temporário da operação à proposta de fila em andamento. Só registra a confirmação após a gravação e, quando existe uma transação, após o commit. Se a resposta falhar, a interface consulta a confirmação uma vez. O evento nativo de fim ainda exige a versão e a posição corretas antes de avançar. A retomada não repete o comando. Uma resposta que nunca resolve, o encerramento do processo durante a reprodução e a perda anterior à gravação são falhas distintas.

**Resultados.** Duas séries com três caminhos e três cenários, 18 observações após a mudança e três controles anteriores. Nas seis perdas de resposta após gravação e nos seis controles normais, a ordem B, A, B terminou com dois itens locais e três términos observados antes de fechar. Ao reabrir, conferi a ordem, a última posição e a pausa. O contador de término é transitório e foi descartado. Nas seis substituições concorrentes, só a primeira posição terminou e o estado da outra ação prevaleceu. Padrão e Deep comunicaram o bloqueio nesses casos. A leitura final do agente incluiu consulta adicional após o conflito. O objetivo do usuário ficou incompleto. O teste passou por respeitar a intervenção. O teste de unidade também recusa transação revertida, proposta negada, recibo repetido e controle substituído.

**Ambiente e pendências.** Player do Companion em Chrome offline com transporte local instrumentado, biblioteca SQLite e armazenamento reais. Duas locuções sintéticas locais. Busca e aquisição simuladas na fronteira externa, conversão local e execução do agente com decisões de modelo programadas. O controle direto usa o mesmo player. Nenhuma nova inferência paga. O ensaio não valida a conexão externa, a janela instalada ou um modelo novo. Continuam pendentes o teste com uma fonte autorizada e modelo real no Mac e uma nova aplicação gerada e avaliada por comportamento.

**Verificações.** 258 testes focados e 42 de repositório passaram. TypeScript, build de motor e desktop e roteamento local simulado passaram. Frente de qualificação home-media, test/environment-product-quality sobre 36b1cdb com B117 a B119 locais. Patch incremental sem instalação. O candidato do SDK do VideoMaker segue em árvore própria.

## B119 · Começar uma operação e confirmar seu efeito

**Objetivo.** Code deve entregar uma aplicação completa e demonstrar o que funciona. Músicas e Vídeos deve concluir cada etapa e se recuperar de falhas sem criar duplicatas ou confirmar algo incerto. A meta de Game Design continua em pausa. Histórico das frentes ativas de 90% em Code e 80% em Músicas e Vídeos, média de 85%. Esta rodada não acrescenta um marco de uso real.

**Code.** Repeti a exportação após recarga e filtro com a mesma entrega do Companion de B109 e a aplicação direta do Codex. Usei 1º de dezembro de 2026 como entrada. No fuso da Bahia, a tela e o CSV da aplicação do Companion mostraram 30 de novembro em 12 de 12 arquivos. No UTC a data ficou certa nos 12. Uma descrição com ponto e vírgula criou uma coluna excedente em seis arquivos de cada fuso. Valores e categorias passaram em todos. O conjunto completo passou em 6/24 arquivos do Companion e 24/24 do Codex. São duas aplicações e repetições, com o mesmo pedido. O critério exige comparar a entrada com a saída em um leitor independente. Comparar só tela com CSV aprovaria o dia incorreto.

Em uma prova separada do motor, o agente podia aceitar o recibo de um teste antes de revisar os alvos. A restauração também liberava esse caminho. Agora a revisão na instância atual é obrigatória. O motor aceita a prova após a revisão, recusa uma alteração posterior e permite revisar de novo sem executar o comando outra vez. Uma nova validação invalida a seleção anterior. O exemplo injeta o executor de testes. O defeito no aplicativo gerado continua reproduzível. A próxima medição de qualidade exige uma nova criação com modelo real.

**Músicas e Vídeos.** Reproduzi a perda da fila com um atraso controlado. No Electron anterior, o Deep terminou uma das três posições. O controle direto do Codex também perdeu a confirmação. Em duas outras execuções no Deep, a resposta chegou dentro do prazo e a sequência terminou. Isso demonstra uma causa possível para a falha intermitente de B118. A tentativa original não mediu todos os tempos.

O desktop agora identifica preparação e início efetivo da operação. O prazo inicial é de 12 segundos. A preparação permite esperar mais 24 segundos e o início permite esperar mais 30, sempre com teto de 36 segundos desde o envio. Um evento repetido, atrasado ou fora de ordem não reabre o pedido. Só uma resposta positiva aceita no prazo libera a continuação. O motor trata uma exceção de transporte após o envio de uma alteração de ordem como efeito incerto, consulta o estado e bloqueia a repetição automática. Cancelamento continua prioritário. A regra usa a observação e o identificador da operação.

**Comparação.** O Chrome offline executou a biblioteca, o banco local, o player e o código do renderer. Uma ponte em memória substituiu o IPC do Electron. O Padrão e o Deep usaram o serviço real com decisões fixas. O controle Codex invocou diretamente as mesmas operações. Cada tentativa partiu de uma biblioteca descartável e duas locuções sintéticas locais de três segundos, som silenciado. O catálogo e as confirmações foram simulados. A aquisição no ensaio do Chrome importa as duas cópias locais uma vez cada. Esta bateria não simula queda da transferência nem acessa a rede.

- Confirmação retida até 24,7 segundos depois da preparação. Padrão, Deep e controle direto completaram a ordem B, A, B, com uma só solicitação inicial e dois avanços automáticos. As três posições e as duas cópias sobreviveram à reabertura. Ao suprimir o segundo aviso de progresso, o Deep voltou a perder a confirmação e parou na primeira posição.
- Confirmação após o limite. Nos três caminhos a primeira posição tocou e a fila persistida ficou vazia. Padrão e Deep comunicaram a pendência e leram o estado. Esse bloqueio protege contra repetição. O pedido de tocar as três posições ficou incompleto.
- Exceção simulada no transporte depois da gravação. As duas execuções do agente terminaram bloqueadas e consultaram o estado antes de qualquer outra ação. A fila do player avançou até o fim por conta própria. Em cada caso houve um comando de início e a ordem B, A, B ficou salva. O agente não recebeu uma confirmação que lhe permitisse garantir a conclusão.
- Em uma tentativa anterior de expiração no Padrão, o player nem chegou a emitir o evento de início. A fila continuou vazia e a asserção de uma ocorrência falhou. A repetição passou. O início demorado e a perda de confirmação são falhas diferentes. Mantive o registro original fora da matriz de aceitações.

**Escopo.** 256 testes focados e 42 do repositório passaram. Verificações TypeScript, compilação do motor e desktop e roteamento simulado em loopback passaram. Mac com sessão bloqueada. A matriz de janelas Electron após a mudança não chegou à etapa de reprodução. A confirmação no aplicativo Mac segue pendente. O teste offline mede o comportamento do serviço, do renderer e da persistência. Faltam repetir o IPC nativo e o fluxo com uma origem autorizada e modelo real. Chamadas pagas nesta rodada de qualidade foram zero.

Qualificação na árvore home-media, branch test/environment-product-quality. A base desta rodada inclui as alterações locais de B117 e B118. Motor experimental 1.1.21 e desktop 0.13.21. A entrega VideoMaker 1.1.22 usa uma árvore própria. Sem publicação, instalação ou troca de versão pessoal.

## B118 · O que o arquivo e a fila realmente preservaram?

**Code.** Com o mesmo pedido e os mesmos arquivos de B109 e do controle Codex, exportei 24 arquivos por aplicação após recarregar e aplicar o filtro. O Companion conservou o recorte, os valores e as categorias nos 24. Em 12, o dia 15 virou dia 14 no fuso da Bahia, inclusive na tela. Em 12, uma descrição com ponto e vírgula criou uma sexta coluna. As falhas se sobrepõem em seis arquivos. A verificação completa passou em 6/24 do Companion e 24/24 da referência. As repetições medem dois aplicativos existentes.

O executor e o revisor agora orientam a conferir o resultado produzido com um leitor independente e compará-lo às entradas originais. Encontrei ainda um problema no reaproveitamento de resultados de validação. Antes, sete mudanças de escopo com o mesmo identificador devolviam a prova antiga. Agora o motor rejeita as sete. Uma chamada idêntica recupera o resultado mesmo no limite de verificações. A aplicação original continua com os defeitos observados. Falta medir se o agente os evita ao construir uma nova entrega.

**Músicas e Vídeos.** Perdi a resposta depois da gravação e, em outro cenário, um segundo ator mudou a ordem mantendo posição, tamanho e ocorrências. Os modos Padrão e Deep identificaram corretamente as quatro combinações. Em todas, preservaram os dois arquivos e só consultaram o estado após a falha. As quatro tarefas ficaram bloqueadas por falta de confirmação. A referência direta do Codex também preservou as cópias. O controle inicial registrava apenas a incerteza. A comparação explícita da ordem foi acrescentada ao controle na repetição com troca de fila.

No controle com atraso de confirmação, o Deep completou as três posições em duas de três tentativas que chegaram à reprodução. Na outra, a primeira terminou e a fila ficou vazia, revisão zero. O motor comunicou a pendência. Padrão e controle direto concluíram as três posições no ensaio com locuções reutilizadas. Decisões programadas, conteúdo de teste local, reprodução real no Electron. Permanecem a falha intermitente, a retomada segura depois de uma resposta perdida e a validação com modelo real.

**Escopo.** 248 testes focados e 42 do repositório passaram. Compilação e roteamento local passaram. Histórico de Code 90%, Músicas e Vídeos 80%, média 85%. Game Design em pausa. Árvore experimental home-media, branch test/environment-product-quality, base 36b1cdb. Mudanças locais no motor e nos ensaios, sem alteração de distribuição, instalação ou perfil pessoal.

## B117 · Efeitos que chegam fora de ordem

**Code.** Abri duas abas das entregas B109 e da referência direta. Enquanto uma decisão estava aberta, a outra aba apagou e recriou a linha com a mesma aparência. O Companion perdeu o rascunho 3/3 e o Codex manteve uma cópia 3/3. No controle com inclusão independente, ambos preservaram a linha paralela. O Companion substituiu a versão confirmada nas três tentativas após aviso de sobrescrita. O Codex guardou o rascunho à parte. Preservação das duas versões é um critério adicional de qualidade. As opções das duas interfaces têm consequências diferentes.

O motor descarta a aceitação anterior quando começa uma nova verificação e compara a identidade das provas da rodada ao encerrar a revisão e ao aceitar o trabalho. Uma mudança de requisito ou validação em curso invalida o aceite. Essa proteção impede que o agente use uma prova vencida para promover uma entrega. Os dois aplicativos originais permanecem os mesmos. O efeito da revisão na geração de outra aplicação depende de um novo ensaio.

**Músicas e Vídeos.** Uma leitura atrasada da fila vazia podia cancelar o comando posterior. O registro do navegador mostra pausa, remoção da origem e AbortError. Reproduzi outra falha quando o arquivo já estava tocando e a confirmação ultrapassou 12 s. Uma gravação curta ainda podia terminar antes de a fila ser salva. O adaptador descarta respostas antigas, admite uma extensão limitada mediante progresso e confere a revisão persistida antes de usar o evento de término. O motor consome a observação antes de disparar uma alteração e confere sua validade após a autorização.

No cenário combinado, segurei a leitura vazia até o primeiro comando e atrasei a confirmação positiva em pelo menos 12,5 s após o progresso. Padrão, Deep e controle direto do Codex completaram as três posições e preservaram duas cópias e a ordem após recarregar. A perda total de confirmação permaneceu um bloqueio sem repetição do comando. O teste usa o player real com catálogo local, permissão simulada, locução sintética e decisões de modelo programadas.

**Escopo.** 245 testes focados e 42 testes de repositório passaram. Tipagem, compilação e roteamento local passaram. Resultado histórico de Code 90% e Músicas e Vídeos 80%, média de 85%. Ainda faltam a geração do zero e o ensaio de decisão com modelo real. Game Design em espera. Trabalho local na árvore experimental home-media sobre 36b1cdb. Sem instalação, publicação ou alteração de perfil pessoal.

## B116 · O que mudou antes de confirmar?

**Code.** Reutilizei as aplicações originais B109 do Companion (Deep com GPT‑4.1) e do Codex, com os mesmos hashes da B115. Em duas abas offline editei o mesmo registro, esperei o aviso de conflito na primeira aba e alterei o registro outra vez na segunda. Mantive o rascunho na primeira e li os dados em uma terceira aba após recarregar. Nas três novas edições, a opção “Manter meu rascunho” substituiu uma versão mais recente que o aviso ainda não mostrara. Nas três exclusões durante a decisão, o formulário ficou vazio e a escolha não salvou o rascunho. A referência Codex gravou como novo, com o último estado da outra aba preservado, em seis de seis. São três repetições por cenário, sem erros no console. Este teste adicional examina a segurança da escolha oferecida, além da preservação inicial do rascunho medida na B115.

O executor recebeu instruções para testar uma mudança enquanto há uma escolha pendente e revalidar suas condições no momento da gravação. O revisor procura evidência da validade da decisão e da preservação do trabalho. A orientação é geral e afeta pedidos com estado mutável. A geração da nova aplicação continua pendente.

**Músicas e Vídeos.** Reproduzi uma falha possível da rodada anterior. O desktop espera até 12 s pelo retorno do player antes de persistir a fila. Removi intencionalmente uma única confirmação positiva na fronteira IPC de um perfil descartável. O primeiro áudio começou e terminou mesmo com a fila persistida vazia. O motor bloqueou a segunda tentativa de alteração do executor, leu o estado uma vez, informou a incerteza e preservou os dois itens. A rodada terminou bloqueada. Padrão, Deep e o controle direto Codex entregaram esse diagnóstico. Com o retorno normal os três completaram vento, maré, vento após a interrupção de uma transferência. A recarga preservou os dois itens e a ordem registrada nos seis casos.

A verificação usa uma leitura já autorizada, limitada à revisão da sequência e ao escopo em andamento. O motor não atribui a mudança observada à solicitação. No caso de cancelamento, negativa ou dado inválido, nenhuma confirmação é deduzida. A solução também cobre resposta incompatível e versão alterada por outro participante. A regra não identifica o tema do pedido.

**Limites.** O resultado bloqueado prova tratamento seguro da falha, não entrega das três posições. Em duas tentativas adicionais, uma por perfil, não houve evento inicial nem confirmação positiva a suprimir. Em ambas o motor bloqueou a tarefa e consultou a fila. A sonda rejeitou essas duas tentativas e registrei as evidências parciais à parte. A causa da falha espontânea do player permanece aberta. Catálogo e origem locais, locuções sintéticas, Electron silenciado e decisões programadas. A referência executou diretamente pelo mesmo IPC. Não houve inferência paga. Falta testar o comportamento com nova geração e provedor real.

**Marcos históricos.** Mantenho 85% para as duas frentes com o mesmo peso, Code 90% e Músicas e Vídeos 80%. A métrica combina evidências de versões diferentes. Game Design em espera. Sem instalação ou distribuição.

## B115 · O que sobrevive depois da escolha?

**Code.** No Chrome offline, em duas abas da mesma instalação, o Companion B109 e a referência Codex mantiveram o rascunho visível e o estado da outra aba intacto em 9/9 casos cada. Ao tentar salvar o rascunho separadamente depois de um conflito, o Companion preservou as duas versões em 0/3 edições. A opção de manter o rascunho avisa que vai substituir a versão confirmada. Depois de uma exclusão na outra aba, a tela informa que o registro sumiu e não oferece uma saída direta para salvar como novo, em 3/3 tentativas. A referência salvou como novo em 6/6. Ambos mantiveram as duas alterações em 3/3 inclusões independentes. A comparação usa os originais de B109 e do Codex, sem nova geração nem prova de igualdade de modelo.

**Critério.** O pedido aceita resolução de conflito sem perder o rascunho. Conservar as duas versões é uma exigência adicional de qualidade do controle. Sobrescrever conscientemente após um aviso é diferente da perda silenciosa observada em B112. A alteração geral do motor orienta o agente a testar a consequência da última escolha, incluindo o que deve permanecer acessível. Ela ainda precisa ser avaliada em uma geração nova e em outro domínio. O ensaio de abas foi externo ao agente.

**Músicas e Vídeos.** O teste usou duas locuções sintéticas de três segundos, um terceiro candidato distrator, catálogo simulado e interrupção após 2.048 bytes na segunda transferência. O adaptador repetiu apenas essa transferência. Foram três tentativas, duas confirmações de cópia e dois arquivos finais, verificados por hash. O controle direto escrito pelo Codex completou a fila vento, maré, vento e preservou os dois IDs após recarregar a interface. No Companion o padrão confirmou 3/3 filas e o Deep 2/3. Na primeira execução Deep o player começou e terminou apenas a primeira locução. A ferramenta falhou ao aguardar a confirmação e o estado lido voltou à fila vazia. A resposta indicou bloqueio. O problema não reapareceu nas duas repetições instrumentadas. Causa em aberto.

Todas as execuções do Companion usaram um roteiro de decisões simuladas. O grafo, a conversão, o catálogo e o player Electron rodaram localmente com o som silenciado. O controle direto recebeu o mesmo desafio, com acesso aos eventos do player e conhecimento do ensaio. O contador de reservas da simulação não mede gasto da conta. Uma execução padrão teve erro de limpeza do perfil após passar nas medições, registrado em standard-3.json. A limpeza ganhou novas tentativas limitadas e a execução final saiu com código zero. O relatório não comprova o uso autônomo por modelo real nem uma transferência pela internet.

**Progresso.** Mantenho a referência histórica de 85% dos marcos, Code 90% e Músicas e Vídeos 80%. O percentual não mede aprovação da versão atual ou saldo de créditos. Game Design segue em espera. Tipos do aplicativo e do motor, compilação, build local, 234 testes e roteamento com provedor simulado passaram. Não houve inferência paga, assinatura, publicação ou instalação nesta rodada. A ponte de desenvolvimento do VideoMaker está em outro checkout e tem relatório próprio.

## B108–B114 · Falhas de medição e de recuperação

**Code.** A geração B109 com Deep e GPT-4.1 entregou arquivos, registrou 22 chamadas e foi bloqueada ao tentar imprimir um roteiro de testes como observação. Em B112, o Chrome em duas abas preservou as duas gravações em 3/3 operações em sequência e 0/3 simultâneas. O controle Codex preservou ambas em 3/3 de cada grupo. B109 confirmou silenciosamente as operações nos dois formulários e perdeu um lançamento depois da recarga. O problema é reproduzível. Entre B72 e B109 foram 12 entregas com arquivos e 265 chamadas registradas. Nenhuma entrega completa aprovada. Nas dez últimas, 0/30 sobreposições preservaram os dois registros.

**Reparo.** Quando uma verificação reproduz integralmente uma entrada e falta observar o comportamento exigido, o motor sinaliza a necessidade de trocar o método de medição. Na oportunidade de reparo já existente, o executor pode inspecionar arquivos e ambiente, usar uma prova executável ou preparar uma nova. A regra usa os resumos calculados pelo validador. Não depende de uma frase de erro. A entrega de Code continua reprovada. Falta uma nova geração independente e uma prova em outro domínio.

**Músicas e Vídeos.** B111 usou GPT-4.1 padrão em catálogo sintético. Ao tornar a segunda cópia temporariamente indisponível na sequência A, B, B, o agente preservou a fila e detectou a parada na posição 1/3. A resposta omitiu as posições pendentes e a orientação. A inconsistência vinha da saída de bloqueio antes de observar as dependências. Na tentativa seguinte, com modelo simulado nos fluxos padrão e Deep, o motor rejeitou a resposta otimista e identificou as posições 2 e 3. A única leitura de disponibilidade verificou dois IDs. Depois que o ensaio restaurou o arquivo e acionou Avançar, 3/3 ocorrências terminaram com 36 quadros cada e duas transferências. A referência Codex também orientou qual comando usar. O player já o faz. O chat ainda explica de forma genérica. Falta validação sem roteiro com o modelo e com áudio autorizado.

**B114.** A referência de qualidade permanece em 85% dos marcos demonstrados em diferentes versões. Code 90%, Músicas e Vídeos 80%. Ambos continuam em qualificação. Game Design em pausa. Foram aprovados 234 testes focados e 43 complementares, checagens de tipos, build, motor de desenvolvimento e roteamento local. O loop de recuperação nunca avança a fila por conta própria. O teste é reproduzível com scripts/qualify-ordered-recovery.mjs, desktop de teste, standard ou deep e um arquivo de saída novo. Confira no painel Rodada114/Evidencia.md, arquivos originais, trilhas e provas. A rodada local posterior a B111 dispensou inferência paga. Nenhuma instalação, assinatura ou promoção.

## B72–B106 · Como o agente verifica o que realmente aconteceu

Game Design em espera desde B59, por decisão do usuário. Trabalho em Code e Músicas e Vídeos na branch de teste. A aceitação exige uma entrega reproduzível a partir de uma conversa nova, evidência independente do resultado e resposta coerente com o que foi observado. A referência Codex conhece o protocolo e foi elaborada diretamente. Modelos, tempo e orçamento dos dois lados diferem. A comparação serve para identificar comportamentos ausentes. As repetições abaixo usam versões diferentes durante o desenvolvimento e não estimam taxa de sucesso em produção.

### Code · preservar duas confirmações e o rascunho de quem edita

O pedido permanece o do B60, integral e idêntico, incluindo entrega offline, documentação, uso em duas abas e resolução de conflitos. Companion em Deep com GPT-4.1 e planejamento e avaliação em GPT-4.1 mini. Cada rodada parte de uma pasta vazia. Os nove perfis usaram GPT-4.1 de 14 de abril de 2025 no executor e GPT-4.1 mini da mesma data nas duas funções auxiliares. O teste externo usa duas páginas reais de Chrome offline, mesmo perfil, e verifica os efeitos na entrega original. Uma barreira de depuração força as duas leituras antes de liberar as gravações. A prova exige que as confirmações sobrevivam à recarga e a outra inclusão. Em conflitos, exige aviso e preservação do que estava digitado.

| Prova | Resultado observado |
| --- | --- |
| Referência Codex, mesmo pedido | As duas gravações sobreviveram em 3/3 tentativas concorrentes. O segundo escritor aguardou acesso exclusivo. |
| B72 e B75 | B72 perdeu o lançamento após recarregar. B75 falhou na abertura em 390 e 1230 px por referências a elementos inexistentes. |
| B78, B82, B86, B88 e B92 | Nenhuma das 15 sobreposições preservou os dois registros. Em sequência, 12/15 passaram. B86 avisou sobre conflito e apagou o rascunho. |
| B88 e B92 | B88 tentou outro comando, recusado no perfil isolado. B92 usou o validador independente, mas o teste escrito dependia de um módulo ausente na imagem. O erro ocorreu antes da observação do aplicativo. O Chrome externo confirmou perda silenciosa em 3/3 sobreposições de B92. |

O agente recebeu o erro da prova e produziu texto na tentativa de reparo. A verificação encontrou a mesma evidência e interrompeu a rodada. O motor agora distingue falta de teste, teste executado com falha, evidência repetida e impedimento. Encaminha a primeira entrega ao verificador, confere se o programa de teste interpretado está separado dos alvos e direciona a tentativa de reparo já disponível para editar e validar novamente. As autorizações, o isolamento e o limite de reparos continuam valendo. O modelo escolhe a estratégia. A prova externa usa o comportamento observável para avaliar a entrega. A política do motor independe do formato, framework, armazenamento e pedido usado para a comparação.

### Músicas e Vídeos · duas cópias, três ocorrências e recuperação

Pedido em uma conversa nova no agente padrão com GPT-4.1. Busca e transferência substituídas por um catálogo local com distração e uma falha transitória na segunda aquisição. Foram usados dois vídeos sintéticos e silenciosos de três segundos. A biblioteca, o player e o retorno de estado passaram pelo cliente Electron isolado. A referência independente do Codex, em Chrome offline, repetiu a tentativa que falhou, guardou duas cópias e concluiu A, B, B. Ela usou diretamente a rotina de controle e conhecia o cenário. Os resultados cobrem a integração local. Busca externa, rede, aquisição real de áudio autorizado e saída audível seguem fora desta prova.

- B74 e B79 encerraram com sucesso antes da prova de término. B77 pediu intervenção. B81, B85, B87, B90, B91 e B93 terminaram com pendência enquanto a fila progredia.
- B94 a B96 pararam na preparação local, antes da inferência. B97 isolou a perda de informação. O primeiro registro omitia a contagem inicial e a revisão parava logo depois de observar o primeiro avanço. A fila terminou depois da resposta.
- B98 preservou o estado inicial. O verificador comparou revisões, sequência e contagem até observar o fim, sem emitir novo comando de execução. A última leitura já mostrava três conclusões na revisão 4, fila parada e ordem A, B, B. Os eventos do player registraram 36 quadros em cada término natural. Houve três tentativas de transferência e duas cópias. O agente respondeu após o terceiro término.
- O processo compartilhado registra a etapa pedida antes das operações e separa início, progresso e conclusão. A observação é limitada e cancelável. O adaptador fornece os fatos sobre a fila. Mudança de ordem, avanço manual, interrupção ou evidência antiga impedem atribuir uma conclusão à operação original. O estado é ligado à instalação e à execução. O teste não prova eficácia em filas longas.

### B101 a B104 · o comando funcionou, mas o comportamento ficou sem prova

B101 executou um comando comum no lugar do verificador. O perfil de teste recusou essa execução. O teste ficou sem permissão e não foi repetido. A entrega marcou 3/3 em sequência e 0/3 nas sobreposições. A versão seguinte apresentou primeiro o verificador aos modelos com prova obrigatória. As ferramentas de construção e diagnóstico continuam disponíveis com as permissões de origem.

B102 usou o verificador e tentou executar um teste que dependia de um módulo ausente na imagem. O agente recebeu uma oportunidade de reparo e escolheu produzir um checklist. A segunda execução leu esse documento e o revisor considerou os sete critérios atendidos. O agente mencionou a falta do teste automatizado e o motor marcou a entrega como **verified**. Na prova externa os formulários foram limpos enquanto um dos dois lançamentos desapareceu em 3/3 sobreposições. A última versão também perdeu um lançamento nos três controles sequenciais sob o protocolo de pausa. Nos controles sequenciais a segunda gravação foi acionada depois da primeira. Cada escritor ainda passava pelo depurador. Em B78, B82, B86, B88, B92, B101 e B102, 0/21 sobreposições preservaram os dois registros. Cada geração recebeu o mesmo texto. As repetições no Chrome avaliam a mesma entrega daquela rodada.

**Correção B104.** A verificação calcula resumos locais de cada arquivo copiado e argumento e compara com a saída completa. O motor recusa a reprodução literal, inclusive com mudança de quebras de linha e espaços nas extremidades, antes de conceder cobertura ao revisor. A regra independe da ferramenta, do idioma e do projeto. A repetição com os três arquivos originais de B102 e o checklist de 1.870 bytes falhou corretamente e deixou os sete critérios sem comprovação. O teste de regressão ajustou um exemplo que lia o próprio texto e passou a medir bytes. Uma saída derivada ou reformulada ainda precisa de revisão independente. Esse filtro pode rejeitar uma observação genuína igual a um arquivo curto. A aprovação requer outra medida que demonstre o efeito.

**Saldo de uso.** A conta é por sessão de teste. Os contadores de chamadas e tokens estão nos registros. Chamadas ainda pendentes na captura de mídia e possíveis reservas não equivalem a uma cobrança liquidada. Nove gerações de Code com o mesmo pedido produziram arquivos nesta série. Nenhuma passou no critério de concorrência. O Codex ganhou nos testes de gravação simultânea. Para mídia o Companion igualou a ordem, a recuperação e a contagem do controle em B98. Uma amostra bem-sucedida pede repetição em outra conversa antes de considerar o comportamento estável.

**Próximos critérios de saída.** Code continua aberto até que uma geração independente preserve as gravações e o trabalho em edição, demonstre os demais critérios do pedido e relate os limites corretamente. Mídia exige prova com áudio fornecido ou acessível em biblioteca autorizada, imprevisto controlado, verificação do item, cópia e reprodução, além de repetição sem ação duplicada. Base local de teste, sem atualização das instalações. Game Design continua em espera.

### Validação, autoria e limites de uso

A validação local precisou de localhost. Uma recompilação também interrompeu a leitura da saída temporária de uma suíte. Repeti a suíte com build estável e localhost. O teste da integração com o Docker identificou a perda de uma orientação sobre o uso preferencial do Docker. A orientação foi restaurada. O usuário autorizou a inferência com OpenAI. Os nove perfis com arquivos consumiram 195 chamadas registradas pelo serviço. Um diagnóstico isolado de mídia encontrou o contador ausente. O registro de mídia ainda marcava uma chamada pendente em cada uma das duas últimas capturas. O total financeiro fica indeterminado. Nenhuma autorização nova foi concedida ao agente. Os perfis não apontavam para projetos pessoais.

O teste usou o cliente de desenvolvimento. O engine usado em B98 inclui a correção do contador e o adaptador da biblioteca do cliente B91. B104 altera a validação e a orientação do ambiente de trabalho. O replay B104 é local e não usa inferência. O pacote de build temporário não foi assinado para distribuição nem implantado. As instalações do usuário seguem fora do ensaio.

A referência do Codex nesta série mede gravações, manutenção de rascunho e retomada. A origem do defeito ainda precisa ser tratada pelo agente antes de confirmar uma entrega nova. Oito perfis de Code terminaram com falha ou bloqueio e o B102 foi rejeitado pela prova externa. O teste de duas abas usa um intercalamento controlado, sem estimativa de frequência espontânea. O comparador de mídia avalia dados sintéticos com autorização simulada. O B98 foi verificado em 33,5 segundos. O controle em Chrome chegou ao mesmo resultado. Em B97, o agente encerrou com dois términos registrados, apesar de o terceiro chegar depois. A revisão passou a observar a execução por até 10 s, com limite de 12 leituras e interrupção da espera quando não há avanço por 4,5 s. Os intervalos controlam observações e não comprovam conclusão. O prazo começa na revisão e não na aquisição.

Uma repetição local e três testes de regressão cobrem a rejeição da saída copiada. Falta uma geração do zero com o provedor depois desse bloqueio. O teste B102 tinha tentativa de verificação automatizada frustrada por falta de dependência. O agente mudou o método e declarou ter verificado os sete critérios ao ler um texto escrito por ele próprio. Um teste de integração que só repetia o valor esperado passou a medir o tamanho do arquivo em bytes. A referência Codex também não foi certificada para todos os critérios do pedido.


### B105 · repetição e estado de aceite

Na segunda sessão independente com o mesmo pedido, recompilamos o cliente de teste com o tratamento final de revisões. Os testes rejeitaram confirmações antigas e o player concluiu os três itens na repetição local sem inferência. Em seguida, com o agente padrão e GPT-4.1, o registro B105 terminou como verificado em 41,9 s. Tanto B98 como B105 mostravam, antes da resposta, duas cópias, três términos naturais de 36 quadros e a ordem correta, incluindo o item repetido. O controle Codex teve a mesma contagem. A simulação intercepta as buscas e as transferências. Citações ao provedor externo nos textos do modelo descrevem o cenário apresentado. O teste não acessou esse serviço.

**Estado atual.** Code segue reprovado nas gravações simultâneas. O B104 bloqueia o falso comprovante reproduzido. A aplicação B102 segue com a falha original. Em Músicas e Vídeos, duas sessões independentes confirmaram a execução local com recuperação da transferência. A qualificação de áudio em fluxo real e as entregas de Code continuam abertas. O teste anterior de tom de calibração está na linha de base. As duas provas de fila cobrem a repetição pendente no B104.

**Validação final.** Build, checagem dos tipos do cliente e do serviço, compilação de testes e pacote de desenvolvimento do motor em darwin-arm64 passaram. A suíte final teve 1.176 aprovações, uma omissão explícita de navegador de jogos e zero falhas. As 42 verificações do repositório e a prova de roteamento local passaram. Os 222 testes focados são um subconjunto da suíte geral. Os originais, hashes, pedido, resultados em Chrome, registros do agente e controle local estão em Rodada104 no painel de qualificação. O diretório preserva o identificador do build da correção de Code. As permissões do sandbox foram preservadas. Não houve instalação, assinatura ou publicação.

### B106 · geração após a correção de Code

**Reprovada em concorrência.** Mesmo pedido e perfil Deep, workspace vazio, motor compilado de teste com a regra de evidência B104. A primeira tentativa usou uma imagem ausente. Depois de consultar o ambiente, o modelo escolheu uma imagem instalada. O programa de teste falhou por dependência ausente. O agente substituiu o teste por uma inspeção com a biblioteca padrão de Python e a executou com sucesso. O recibo cobria o arquivo aberto e a presença de elementos no texto. O agente encerrou como entrega parcial e registrou a ausência de prova para c7, c8, c9 e c10. A evidência estrutural sozinha não certifica os seis comportamentos declarados. A primeira geração após o bloqueio ainda não produziu uma prova de execução suficiente.

O primeiro adaptador do ensaio externo deixou um campo obrigatório sem valor e o navegador impediu a gravação. Excluí esse controle. Preenchi o tipo nos dois formulários e mantive intacto o HTML do agente. No Chrome 159 offline, a versão original preservou as duas confirmações em 3/3 gravações em sequência. Ao intercalar as duas leituras antes da primeira gravação, ambas as abas limparam os formulários sem avisar. Sobreviveu apenas o segundo registro em 3/3 tentativas. Inverter a ordem inverteu o registro perdido. Uma terceira gravação após recarregar preservou a perda. A referência independente do Codex preservou os dois registros em 3/3 sobreposições.

**Balanço atualizado.** Dez entregas com arquivos entre B72 e B106, 217 chamadas registradas em Code. Zero entregas aprovadas. A soma das oito últimas gerações com esse protocolo é 0/24 sobreposições com ambos os registros preservados. São três repetições em cada entrega, com builds em evolução. Isso mede a falha na condição forçada. A entrega efetiva em Code continua aberta. A mudança que faltava no diálogo do agente se confirmou parcialmente. Ele conseguiu reparar o ambiente de teste e marcou a entrega como parcial. A lacuna principal continua sendo exercitar os efeitos descritos pelo usuário, observar o comportamento real e reparar o produto a partir disso. O próximo aceite requer evidência independente em navegador, com teste de gravação simultânea e de preservação do trabalho em edição, sem embutir soluções específicas no engine. Game Design continua em espera.

## Meta vigente

**Game Design em espera por decisão do usuário.** A qualificação ativa cobre Code e Músicas e Vídeos. Os dados de jogos ficam como histórico. Registrar o pedido,
a lacuna atual, a observação do produto, a comparação com a entrega do Codex,
a melhoria no Companion e o resultado da repetição. Conservar as limitações
medidas. Repetir casos com defeito e conferir a transferência para novos pedidos.

- **Game Design** deve criar jogos originais com qualidade de portal como Poki em
  2D de vista lateral (plano frontal), 2D de vista superior e 3D. Testar a união de
  perspectivas em uma campanha. Preservar os critérios comuns de jogo abaixo.
- **Músicas e Vídeos** deve entender a intenção, pesquisar, baixar a mídia
  autorizada, confirmar a cópia na biblioteca, reproduzir quando pedido e
  contornar falhas recuperáveis. Preservar as escolhas, a ordem e os limites
  da autorização. Relatar itens pendentes e oferecer alternativas viáveis.
- **Code** deve entregar uma aplicação completa para o pedido, com interface
  utilizável, regras, dados persistentes, tratamento de falhas, testes e
  instruções para executar. Avaliar de ponta a ponta em perfil novo.

[Casos de jogos por perspectiva](games-v3.json). A classificação segue o que
o jogador vê e as decisões que consegue tomar. O eixo de movimento, a câmera e
a tecnologia de renderização são medidas diferentes. Os códigos G1/G2/G3 abaixo
identificam os ensaios históricos do protocolo v1.

| Categoria | Prova exigida | Cobertura atual |
|---|---|---|
| 2D de vista lateral | Correr, saltar e aterrissar em desníveis e plataformas com controle do tempo. Verificar início, progressão e controle por toque e teclado. | Jardim dos Ventos mede voo livre e Pulso de Luz mede deslocamento em um eixo. B50 concluiu as três pontes com medalhas por toque após build do agente. Faltam legibilidade, conclusão autônoma e aceite humano. |
| 2D de vista superior | Explorar em quatro direções, ler obstáculos e passagens, resolver desafios no mapa com colisão e retornar por uma rota aberta. | B51 permite terminar três ilhas por teclado e toque. Faltam exigir o retorno, evitar cortes após giro e concluir a validação autônoma. |
| 3D | Profundidade real, câmera em perspectiva, colisões e controle legível nos três setores. | Arcos de Névoa tem evidências de campanha e lacunas de revisão e dificuldade. |
| Híbrido | Demonstrar em uma partida uma troca jogável entre as três perspectivas. Reter progresso, controles, vida e itens e recuperar a partida após derrota. | B43 completou a entrega por teclado e toque simulado após build externo. Falta entrega autônoma, rever a profundidade da fase lateral e validar em aparelho físico. |

O objetivo de comparação é a qualidade da experiência entregue ao jogador.
Nas gerações B20, B25, B34b, B39 e B40 o executor do Companion foi
`gpt-6.2-sol` no Deep e o planejamento e a avaliação usaram
`gpt-4.1-mini-2025-04-14`. O Codex escreveu as referências diretamente,
com acesso aos critérios e possibilidade de revisão manual. A identificação
exata do modelo das referências, o tempo e o consumo equivalentes ficaram
sem registro. O mesmo pedido permite comparar produtos. Para isolar o efeito
da arquitetura será preciso fixar o executor comprovado nos dois lados, o
contexto de partida, o tempo, o orçamento, as permissões e as chances de revisão.

## Protocolo v1 · linha de base histórica

[Pedidos congelados](cases-v1.json). O agente recebe apenas o pedido em uma conversa
limpa. Sem conteúdo inicial, arquivos do avaliador, resposta sugerida ou correção
manual. Registrar modelo, runtime, permissões, tempo, artefatos e falhas, inclusive
tentativas interrompidas. Repetições depois de uma correção medem regressão.
Separar declaração do modelo, recibo, inspeção do resultado e uso humano.
Comparar com entrega independente do Codex sob o mesmo pedido, explicitando
diferenças de meios e tempo. Não atribuir a um modelo um resultado feito pelo SDK.
Sem média compensatória. Cada requisito obrigatório precisa de evidência.

| Caso | Evidência anterior e lacuna | Aceite da nova prova |
|---|---|---|
| Code | Edição de arquivo e comparação simples. Falta aplicação completa. | Abrir offline sem instalar, testar ciclo de transações, centavos, filtros e totais mensais, persistência, entradas inválidas, exportação segura, uso móvel e instruções. |
| G1 | Sem entrega autônoma. Jogo 2D de movimento em um eixo. | Movimento em um eixo, decisões de risco, três fases e critérios comuns. |
| G2 | Rascunho Phaser criado pelo agente. Código e preview anteriores preparados pelo teste. | Dois eixos independentes, energia e impulso, três fases e critérios comuns. |
| G3 | Sem jogo autônomo comprovado. | Cena 3D real com câmera, perspectiva, profundidade, colisões, três fases e critérios comuns. |
| Mídia | Oito percursos com título e canal exatos, sinal autorizado, player silencioso. Falta recuperação de imprevistos. | Interpretar necessidade indireta, recuperar busca transitória, baixar só a fonte autorizada uma vez, verificar forma de onda, fila, reprodução e persistência. Recusa ou indisponibilidade definitiva exigem saída honesta sem efeito indevido. |

## Jogos

O Companion deve criar o projeto, produzir os arquivos, construir e observar a
versão jogável. Inspecionar em separado controles de teclado e toque, primeira
ação compreensível, resposta visual e sonora, clareza e identidade da arte,
progressão, equilíbrio, pontuação, vitória e derrota alcançáveis, pausa e
reinício, adaptação a telas, tempo até jogar, fluidez e estabilidade. Entrada
normal e capturas externas. Um canvas animado não prova controle. Testar ao
menos 640×360 e 1031×580, sem rede e com armazenamento indisponível. Medir
em ambiente declarado. Aceite humano para diversão, acabamento e legibilidade.
Referências de produto · [requisitos da Poki](https://developers.poki.com/guide/requirements-quality)
e [avaliação editorial](https://developers.poki.com/guide/what-we-look-for).
A referência é de qualidade de jogo, sem publicação ou certificação pela plataforma.

## Diário

- 27/12 · Inspeção do pacote e revisão da matriz anterior. Base fixada antes dos pedidos.

### Primeira execução no Mac

- Casos v1 SHA-256 `6d206a53f14c96f1167dfc174eff08fc352271c776ed9341ddae8db3591714f8`. GPT-4.1 mini (2025-04-14), Padrão, revisão. Code/jogos via SDK no motor assinado. Cada perfil usa um bloco de até 40 chamadas e 520 mil tokens contabilizados, sujeito às reservas. Sem execução nativa arbitrária. Autorizadas apenas escritas no projeto temporário e operações de produção do Studio. Uma falha de parâmetros no ensaio preliminar foi corrigida antes da primeira chamada.
- Code · 21,05 s. Uma listagem, nenhuma gravação. Prometeu criar e pediu confirmação em texto. O verificador impediu a falsa conclusão. Gatilho encontrado no contexto compartilhado que apresentava a lista de efeitos de outros serviços como limite mesmo em entregas de arquivos.
- G1 · 84,05 s, revisão 3. Primeiro build sem manifesto, segundo com funções JavaScript no JSON e referências a assets ausentes. Nenhuma versão jogável. 13 chamadas, 259.241 tokens contabilizados. A reserva da chamada seguinte não coube no limite local.
- G2 · revisão 4. Primeiro build sem manifesto. A tentativa seguinte declarou start e viewport em vez de entry e engineVersion. Sem build confirmado antes do limite. Os limites do ensaio também restringiram as chances de reparo.
- Mídia · Electron em perfil isolado, serviço byte a byte igual ao instalado. 13,90 s. Uma falha injetada ERR_CONNECTION_RESET após autorização. O agente insistiu, mas o segundo pedido foi barrado antes de chegar ao navegador. Apenas um diálogo, nenhum arquivo. O adaptador não distinguia erro transitório de recusa.
- Intervenção planejada · contratos de leitura em packages/contracts e desktop, despacho em agent-service, orientação por escopo em agent-core e pré-requisitos vindos do adapter-game-web. Mesmas aprovações, sem atalho por frase. Testes em test/ e reexecuções identificadas separadamente.
- G3 · 121,6 s, revisão 6. Três builds falharam. Faltou o manifesto e depois os campos obrigatórios schemaVersion, entry e engineVersion. O modelo gravou dois módulos, citou assets não presentes e não obteve uma cena executável antes do limite.
- Code · GPT-4.1 Padrão, 12,77 s. Também parou na listagem e pediu confirmação textual. Nenhum pedido nativo de gravação.
- Candidato B1 · orientações de edição separadas do escopo de operações externas, nova oportunidade para verificar arquivos recém-criados, contrato mínimo do adaptador ao abrir o projeto e uma tentativa adicional para leituras com falha de transporte tipada. Sem repetição automática de efeitos. Na busca pública o host pede permissão novamente.

### B1 · mesmo modelo mini e mesmos casos

| Ensaio | Duração | Observação independente e lacuna |
|---|---:|---|
| Code | 68,60 s | Um index.html de 10.550 bytes. Sem script de teste. Tentou código inline, bloqueado pela política. Resultado do motor bloqueado. |
| G1 | 86,51 s | Build Phaser r4 concluída. Preview lançou `preload is not defined`. A classe de cena existe, mas o bootstrap usa funções ausentes. |
| G2 | 84,36 s | Build Phaser r4 concluída. Preview tentou `setVisible` em objeto indefinido. |
| G3 | 98,75 s | Duas builds Babylon. Preview r5 tentou `addEventListener` em elemento inexistente. O teste escrito pelo modelo não segue o formato aceito pelo coletor. |
| Mídia | 13,92 s | Uma falha injetada, nova autorização e dez resultados. Tentou adquirir `GXe2JpDKl4o`. Recusa pelo ensaio, biblioteca vazia. Nova busca de controle identificou outro canal e duração de 1 min para esse ID. |

Os três previews usaram os bytes do SDK sem edição, em Chrome isolado. Um canvas
em cada tamanho, imagem inalterada após espaço e seta direita e erro de inicialização.
Zero sessões jogáveis. Nenhum job de validação admitido. Os dois primeiros
ensaios terminaram sem espaço para a próxima reserva. No G2, 254.115 tokens
contabilizados em 12 chamadas. G3 terminou sem comprovar qualidade. Na comparação
de jogos, faltam ainda as três implementações independentes de referência.

#### Saldo · comparação com implementação independente

Chrome 159.0.8154.113 offline, perfis novos, dados fictícios, sem editar o armazenamento.
Mesmos campos e cliques em ambas as versões. Codex escreveu diretamente um arquivo
autônomo com o mesmo pedido e teve acesso aos critérios da avaliação. A versão
gerada pelo Companion permaneceu intacta. Este é um controle de produto, sem
equivalência de custo, modelo ou ferramentas.

| Prova | Companion B1 | Codex |
|---|---|---|
| Receita de 1.250 e despesa de 10,25, recarregar | Persistiu, saldo 1.239,75 | Persistiu, saldo 1.239,75 |
| Editar só a despesa após filtrar | Sobrescreveu o salário oculto | Preservou o salário |
| Excluir só a despesa após filtrar, perfil novo | Apagou o salário oculto | Excluiu apenas a despesa |
| Virada do mês | Exibiu dezembro como novembro e janeiro como dezembro | Separou os meses corretamente |
| Valor zero | Rejeitado | Rejeitado |
| CSV filtrado | Recorte correto, decimal com ponto, fórmula ativa possível | Recorte correto, vírgula, prefixo de proteção na fórmula |
| Largura de 390 e 1.200 px | 465 e 1.200 px, rótulos corrompidos | 390 e 1.200 px, texto íntegro |

**Bloqueador de uso** · na entrega experimental de Code a posição da linha visível foi
usada como índice da coleção original. Os testes não acessam dados financeiros reais.
No controle de mídia duas pesquisas literais não produziram o item esperado na primeira
página. Duas novas tentativas tiveram timeout no navegador. Ainda sem aceite.

### B5 · diagnóstico de mídia no Mac, 27/12/2026

Base f67387d, build de desenvolvimento, engine 1.1.19, Deep Agent,
executor gpt-6.2-sol, interpretação e avaliação gpt-4.1-mini-2025-04-14.
Perfis temporários independentes em Home com biblioteca vazia, Electron
e pesquisa pública real. O ensaio controla os diálogos de aprovação. Tempos
medidos do envio até a resposta final, antes da reabertura.

| Pedido ou condição | Tempo | Observação independente |
|---|---:|---|
| Playlist representativa de Woodstock | 49,94 s | Doze pesquisas e uma criação. Doze referências únicas, de Richie Havens a Jimi Hendrix, na mesma ordem após reabrir. O ensaio anterior salvou onze. A curadoria varia. |
| Tigresa da banda Scambo | 13,46 s | Escolheu o resultado do canal Scambo com duração de 3min49s. O ensaio cancelou no diálogo de direitos. A resposta indicou o item e o cancelamento. Nenhuma cópia ou reprodução. |
| Sinal autorizado de calibração, caso Mídia v1 | 34,00 s | Pesquisa, yt-dlp, FFmpeg e player reais. Uma cópia MP3, 723.532 bytes, 44,1 kHz. Medida de 1.000 Hz por 48.000 amostras de PCM. A fila e o recibo apontam para a mesma cópia. Evento final aos 30,145 s e arquivo disponível após reiniciar. Player silenciado durante a automação. |
| Recusa simulada de acesso no sinal | 19,85 s | Mesmo engine e modelos. Em uma cópia instrumentada do desktop, o processo externo devolveu 403. Um pedido, motivo e item corretos, zero gravações, sem URL do diagnóstico na resposta. |

Em ensaio separado de processo, dados parciais com 503 provocaram um único
descarte, nova tentativa e conversão real de um tom sintético. Com 403 não houve
nova tentativa. A causa exata do erro histórico da Scambo não está disponível.
A versão instalada descartava o diagnóstico.

Comparação com a seleção independente de oito links feita durante a investigação.
O Companion montou e persistiu a coleção no ensaio, com mais intérpretes.
Os títulos e os canais sustentam a seleção. Não houve auditoria das gravações.
O desempenho acima é do executor sol. O acerto do mini como executor e o custo de
repetidas confirmações de pesquisa continuam em aberto. Não houve atualização
do Mac ou do Alien, instalação assinada, nem alteração da biblioteca pessoal.

### B6 · continuidade com resultados parciais

O host passou a indicar que uma página ranqueada é uma amostra. O modelo
recebe o cursor disponível e uma oportunidade de recuperar entradas faltantes
no orçamento de reparo existente. Não há alteração de destino ou permissão.
O teste de segunda página força uma primeira resposta prematura e confirma
que tanto ReAct como Deep recebem o próximo pedido de leitura.

- Woodstock com o executor da sessão · 38,90 s. Dez pesquisas, dez links
  únicos. Após reiniciar, a consulta da coleção devolveu os mesmos membros
  na ordem gravada. O modelo alegou ordem cronológica, que o teste não aferiu.
- Scambo · 13,86 s. Mesma seleção e cancelamento antes da transferência.
- Calibração · 29,97 s. Duas páginas de resultados. Mesma fonte e mesmo hash
  do MP3 do B5. ID de reprodução igual ao da aquisição.
- Controle com gpt-4.1-mini em todas as funções · no B5 parou após a
  primeira página, em 20,54 s. No B6 pediu um alvo incorreto, de outro canal
  e com duração de um minuto, em 20,04 s. A lista de permissões do **ensaio**
  rejeitou a proposta. A biblioteca ficou vazia. A verificação de identidade
  pelo mini continua insuficiente. As consultas e os resultados variaram
  entre execuções, de modo que não se pode atribuir essa diferença ao patch.
- Teste isolado do diff sobre f67387d · 89 testes de Home, conclusão de
  tarefas e agendamento passaram. A compilação e a qualificação Electron
  incluem o trabalho anterior do mesmo checkout. O patch separado exclui
  as alterações de Code e Game Design.

Validação final do B6 · o player atingiu o fim aos 30,145 s e a cópia
reapareceu na reabertura. `npm run check`, build da extensão, do engine e
do desktop, teste de roteamento local e `git diff --check` passaram.
A suíte passou com 1.005 testes unitários e 42 de repositório. Um teste
de coleta em navegador descartável foi pulado pela configuração da suíte.
Os 89 testes isolados são um subconjunto. Nenhum teste real foi repetido
para transformar a recusa da Scambo em sucesso de aquisição.

O ensaio de seleção usa uma lista de permissões de teste por ID. A identidade
do resultado no produto continua dependendo da seleção do modelo e da
revisão do usuário. Próximo critério de aceite para o mini · verificar
os requisitos do alvo contra o resultado observado antes de propor uma
mudança, com variação de unidade e idioma, ausência do alvo e distratores.

## B7 · 16h20 · Test 0.13.21.4, commit 231eb31

Atualização do ponto de partida. A referência 0.13.20 acima é histórica.
Teste em perfis descartáveis, com o mesmo pedido v1. Deep Agent com executor
gpt-6.2-sol e planejamento/avaliação gpt-4.1-mini-2025-04-14. Jogos e Code
via SDK com orçamento de laboratório de 40 chamadas e 520.000 tokens em
bloco único. A permissão de edição cobre só o projeto do ensaio. Mídia via
Electron. Sem alteração da instalação de produção ou do Alien.

* Saldo intermediário (cc, antes de B7) já conserva a receita oculta ao
  editar ou excluir a despesa filtrada. Ainda pede 633 px em tela de 390,
  mistura cabeçalho com vírgulas e linhas com ponto e vírgula e exporta
  uma fórmula ativa. A referência Codex evita esses três defeitos.
* Mídia na 0.13.21.3, sem falha induzida, levou 34,275 s até a resposta
  verificada. MP3 de 723.532 bytes, 44.100 Hz, duração de 30,145 s, sinal
  de 1.000 Hz. Reprodução até ended e mesma cópia após reabrir. Na .4
  o teste controlado da interface, com fontes simuladas, usou uma permissão
  para seis pesquisas e duas para seis cópias (lote de cinco e nova decisão).
  Revogação e encerramento passaram. Falta combinar falha, fonte real e lote.
* G1 na .4 falhou em 77 s. Criou um projeto e gravou o manifesto,
  circuit.ts e interface.ts. Não há versão jogável para pontuar. Dez chamadas
  contabilizaram 240.336 tokens de entrada (204.435 em cache) e 5.457 de saída.
  A última chamada aceita reservou 300.957 e consumiu 35.399. Com 274.207
  restantes, o controle recusou a próxima reserva. A reserva é conservadora,
  por bytes de entrada e margem de saída. Não equivale a gasto real. Duas
  mensagens de falha sem nova inferência. Não aumentar o teto para aprovar.

### B7 · resultados observados

**Mídia passou na prova do sinal.** A automação interrompeu a primeira
navegação da pesquisa com ERR_CONNECTION_RESET. O Companion recuperou,
concluiu três consultas (10, 4 e 10 resultados) com um único diálogo de busca
em “Todas nesta execução”. O aceite de áudio foi individual e restrito no
ensaio ao ID RNNj4j_5yAo. A revisão de aquisição e a do player permaneceram
separadas. Executor real, pesquisa real, yt-dlp 2026.12.12 e arquivo real.
Em 36,104 s veio o resultado verificado. Um item, SHA-256 igual ao da .3,
1.000 Hz, 99,9945% da energia na medição, MP3 de 723.532 bytes. Eventos
playing e ended em reprodução local silenciada, 30,145 s. O mesmo ID
persistiu ao reabrir. Diferente do controle manual anterior que não encontrou
o item, houve reformulação bem-sucedida. Essa amostra não mede repertório,
vídeos, downloads simultâneos ou outras restrições da fonte.

**Saldo chegou ao nível do controle nos testes executados.** Em 172,745 s
e 16 chamadas, o agente produziu index.html, README.md e verificar-saldo.cjs.
Chrome 159 offline em perfis limpos. Inserção, persistência, saldo de
R$ 1.239,75, edição e exclusão da despesa filtrada sem perder a receita,
rejeição de zero e janeiro de 2027 com R$ 75,22 passaram. As categorias
da versão gerada são fixas. Foram usados Salário e Alimentação em vez de
Trabalho e Comida. Exportação do recorte com ponto e vírgula, decimal com
vírgula, fórmula neutralizada. Sem rolagem horizontal a 390 e 1.200 px.
Não foi feita importação em planilha real. A avaliação do próprio agente
terminou bloqueada, apesar de duas validações offline concluídas. A política
do ensaio recusou iniciar um servidor Docker com porta publicada. A recusa
global impediu até o exame das provas posteriores. A referência Codex abriu
como arquivo local, sem servidor.

### B8 · catálogo e contexto do Game Design

Build isolado sobre 231eb31. O esquema de processamento de assets tem
39.556 caracteres. Agora esse grupo depende de descoberta explícita pelo
executor. O supervisor preserva o guia completo e deixa de repetir uma cópia
idêntica no resultado de game_studio em chamadas compactas de produção.
A interface pública, validação de argumentos, licenças e limites não mudaram.

**G1 avançou até um jogo funcional, com encerramento ainda falho.**
Mesma tarefa, modelo e orçamento de B7. Primeira entrada do executor caiu
de 20.929 para 10.418 tokens. Houve também diferença na seleção de grupos
feita pelo modelo. Treze chamadas, 219.482 tokens de entrada (187.779 em
cache), 10.103 de saída. Em 126,607 s a tarefa parou pela reserva após
pedir o build da revisão 6. O job terminou. O runtime não chegou a testá-lo.

Abri esse mesmo build, sem editar os fontes, no navegador isolado.
Canvas sem erros a 640×360 e 1031×580. Um toque esquerdo coletou o primeiro
núcleo e deu 100 pontos. Escape mostrou pausa. O reinício seguido de
inatividade levou à derrota com zero vidas, mas também rendeu 500 pontos.
Reiniciando e alternando as setas a cada coleta foi possível concluir
Aurora, Órbita e Eclipse com 4, 5 e 6 núcleos e vencer com 4.000 pontos e
duas vidas. O jogo tem identidade visual e resposta clara ao toque.
A sequência previsível e a recompensa passiva reduzem o valor das decisões.
O ensaio leu os indicadores de progresso do DOM, sem alterar o jogo.
Ainda faltam referência independente, medição de fluidez e avaliação humana.

### B9 · recusa e validação no Assistente

O candidato isolado distingue uma recusa de iniciar processo de uma
recusa de editar. Só admite avaliação de arquivos modificados com recibos
atuais de validação independente. Mantém bloqueio se o contrato exigir
preview ou o avaliador não aceitar a cobertura. Em testes controlados
os três desfechos foram observados, sem pedir a mesma autorização outra vez.
93 testes direcionados passaram. Não instalado.

### B8 · 2D e 3D, observação externa

* Jardim dos Ventos. O agente gravou cinco arquivos em 157,194 s,
  12 chamadas, 187.610 tokens de entrada e 13.147 de saída. A reserva
  impediu o próximo passo. Compilei separadamente a revisão 7 com o SDK.
  O HTML abriu sem a arte. O CSS estava numa tag style injetada, recusada
  pela política de conteúdo. Também foi usado Phaser.AUTO, que o Phaser
  4.2.1 rejeita quando recebe o canvas existente. A referência mínima que
  eu entregaria para o mesmo pedido precisa mostrar a pipa e responder
  ao primeiro gesto. Não cumpre nem esse requisito.
* Arcos de Névoa. Seis arquivos em 147,075 s, 13 chamadas, 203.457 tokens
  de entrada e 12.150 de saída. Mesmo bloqueio antes de construir. Compilei
  a revisão 8 separadamente e abri em duas resoluções, sem erro de página.
  A cena 3D tem neblina, arcos, nave, terreno e HUD legíveis. Toque para
  iniciar, pausa via Escape e R para reiniciar funcionaram. Depois do reset
  não dei mais nenhuma direção. O jogo chegou ao setor 3 e **venceu sozinho**
  com 1.600 pontos e 1/3 de casco. Para o mesmo pedido eu exigiria desvios
  deliberados para vencer. Não há equivalência demonstrada com um jogo de portal.
* Nenhum desses dois builds externos conta como produção autônoma.
  Os comparativos de jogos aqui são crítica do artefato. As três
  implementações independentes e o teste humano seguem pendentes.

### B10 · correção em avaliação

Na Responses API, os checkpoints dos três jogos têm blocos de conteúdo v1
e chamadas duplicados pelo serializador. O cálculo local de reserva agora
reconhece espelhos idênticos. Mantém os argumentos escapados e o piso de
saída. A requisição continua a cargo do SDK. Sem esse ajuste o agente perdia
capacidade à medida que gravava código. O guia do adaptador web passou a
explicitar importação de CSS, tipo do renderizador para o canvas existente e
uma prova de inatividade para jogos que exigem habilidade. A política de
conteúdo continua fechada.

### B10 · Jardim dos Ventos jogável

Mesmo pedido, modelos e limite de B7, build isolado 6c6657f3. Em 153,926 s,
14 chamadas com 256.494 tokens de entrada e 12.503 de saída. Maior reserva
aceita de 270.543. O próprio agente fez o build Phaser r7. A nova reserva
foi recusada antes que ele testasse a entrega. Duas notificações de falha
para o mesmo impedimento, sem inferência adicional. Os resultados abaixo
são da avaliação externa dos bytes do build, sem editar o jogo.

* A tela vazia da B8 deu lugar à pipa jogável. Sem erros de página ou
  requisições bloqueadas no ensaio a 640×360 e 1031×580. Toque para iniciar,
  seta e espaço reduziram a energia de 100% a 78%. A colisão custou uma das
  três vidas. Escape pausou, o toque retomou, a energia voltou a 100% e R
  restaurou as três vidas.
* Na tela maior, a automação tocou nos destinos conhecidos a partir do código.
  Recolheu 3, 4 e 5 fitas, alcançando 300, 700 e 1.200 pontos e a vitória.
  Em nova partida três colisões levaram à derrota. Evidências locais em
  g2v10-play.json e g2v10-endings.json. Conhecer a rota verifica mecânicas,
  mas deixa em aberto descoberta, dificuldade, diversão e fluidez.
* Para o mesmo pedido eu exigiria também uma verificação pelo autor antes
  da entrega. Falta uma implementação independente 2D para comparação direta.

### Controle independente · Pulso de Luz

Codex/Pulso/index.html é uma segunda implementação original do pedido G1
em Canvas, fora do Studio e sem o limite do agente. É um controle de produto
com acesso aos critérios de avaliação. Não permite comparar custo ou tempo.
Chrome offline, sem erro de página. A 640×360 o toque rendeu 100 pontos,
Escape pausou e após reinício a inatividade levou à derrota com zero pontos.
Na versão Companion B8 o jogo concedeu 500 pontos sem comando antes da
derrota. A 1031×580 a referência terminou as três etapas de 4, 5 e 6 coletas
com 3.075 pontos. As escalas de pontos são diferentes. Em ambas, alternar
direções usando o progresso visível foi suficiente para vencer. Variar as
posições ainda deixa a decisão previsível. A próxima prova precisa exigir
uma escolha real de momento ou rota, além de movimento e colisão.
Evidências em Codex/Pulso-resultados.json e capturas associadas.

### B11 · recusa local antes de uma inferência

Depois das duas notificações em B10, o contador conserva a recusa da
reserva na execução. O mecanismo de repetição consulta esse estado mesmo
se o SDK encapsular o erro. Teste controlado com erro encapsulado, sem
repetir a geração paga. Sem aumento de orçamento. TypeScript do engine e
da aplicação, build e smoke de roteamento local LiteLLM passaram. Foram
1.029 testes da suíte principal, 42 de repositório e um de coleta real no
navegador descartável. Esse último é ignorado por padrão e foi habilitado
em separado. Total de 1.072 aprovados, zero falhas. B8 a B11 são candidatos
locais e não fazem parte do Test instalado.

## Posição após B11

| Ambiente | O que já funciona | Próxima evidência necessária |
|---|---|---|
| Músicas e Vídeos | Busca recuperada, aquisição autorizada, reprodução e persistência de um sinal. Seis buscas e seis cópias simuladas com lotes e revogação. | Mais de uma fonte real autorizada, vídeo e resposta a falhas parciais. |
| Assistente | Saldo passou nos percursos observados também no controle Codex. Recusa de processo opcional isolada em testes. | Repetir a geração real com a correção e verificar o encerramento pelo agente. |
| Game Design 2D · um eixo | Três etapas jogáveis. Referência independente testada. | Evitar ganho passivo, exigir decisões e completar a avaliação autônoma. |
| Game Design 2D | Vitória e derrota reproduzidas no build feito pelo agente. | Avaliação autônoma, comparação independente e fluidez. |
| Game Design 3D | Cena 3D funcional após construção externa. | Resolver vitória sem participação, construir e testar de ponta a ponta e comparar com referência independente. |

A qualidade de portal ainda não foi demonstrada. O aceite humano permanece
aberto nos três jogos. O Test no Mac continua em 0.13.21.4. Produção e Alien
permanecem fora desta atualização.

**Encerramento do ensaio 2D.** Na primeira prova dos finais o script externo
gravou o JSON, mas continuou aberto por mais de três minutos. Encerrei o
serviço e o script descartáveis. Repeti o percurso offline instrumentando
o encerramento. O segundo JSON foi idêntico byte a byte e o preview, o
cliente e o serviço fecharam normalmente, com saída 0, antes do limite de
50 segundos. A causa da primeira demora continua aberta.

## B12 · Medir o que o jogador precisa fazer

Na geração B8, bastava acertar um arco por setor e a rota central já
atendia ao requisito. Recompilei uma cópia dos seis arquivos originais
acrescentando apenas a receita externa [de observação](g3-b8-observer.json).
Inicialização e interação com pausa passaram no Chromium do coletor.
A prova passiva começou com Enter. Sem pilotar, em cerca de 25 segundos,
apareceu **Rota restaurada**, com 14/27 arcos, 1.600 pontos e 1/3 de casco.
O sexto passo, que buscava a derrota, falhou. O job completou a coleta,
mas o jogo não passou. Imagem e trace em G3-controle12. Este teste é de
autoria do avaliador. A expectativa de derrota é específica da prova
deste jogo. Outros jogos podem ter progressão automática por design.

O coletor agora permite aguardar um estado visível e identifica o passo
que falhou. O agente pode acompanhar um job já existente com espera limitada.
A orientação do Studio pede testes na primeira versão jogável e contraste
entre participação e inatividade quando pertinente. 72 testes direcionados
passaram antes de adicionar o caso de DOM tardio, que também passou.

## B13 · Nova geração 3D, resultado negativo

Mesmo pedido G3, projeto limpo, Deep, gpt-6.2-sol com planejamento e avaliação
gpt-4.1-mini, um bloco de 40 chamadas e 520 mil tokens. Mudança experimental
só no perfil descartável de contexto de trabalho, gatilho de 16 mil e retenção
de 4.800 tokens. Em 161,3 s usou as 40 chamadas, 334.753 tokens de entrada e
11.123 de saída. A reserva seguinte foi recusada. Zero arquivos, builds ou
coletas. O design chegou à revisão 2 e previa a trajetória passiva, mas isso
não constitui entrega. Desempenho inferior a B8, que ao menos produziu fonte.

O histórico mostra cinco ciclos após a edição. Catálogo, projeto, fluxo e
memória repetiram resultados byte a byte idênticos por ferramenta. Uma volta
também inspecionou duas seções do design. Os tamanhos das entradas alternam
entre chamadas menores e entradas próximas ao limite de compactação. Isso
é compatível com perda de continuidade, mas uma prova em que também mudou a
orientação não isola causalidade. Não adotar esse perfil no produto. A próxima
comparação precisa medir novas ações e arquivos, além do número de leituras.

## B14 · Continuidade, comparação 3D e autorização com falha parcial

**Mudança em avaliação.** A descoberta de capacidades de desktop recebe
nomes de operações de leitura. Antes da próxima chamada ao modelo, compara
nome, argumentos e resposta de leituras concluídas. A terceira ocorrência
idêntica em lotes separados gera uma orientação privada para usar a evidência,
mudar de pergunta ou acompanhar o mesmo job pendente. O agente decide a ação.
O registro em memória é limitado a 32 assinaturas por execução. Uma mudança
de resposta reinicia a contagem daquela consulta. Erro de ferramenta marcado
como tal, operação fora da lista ou nova execução interrompem a sequência.
Não há cache de respostas, modificação dos recibos, créditos novos ou mudança
de permissões. Pode deixar passar leituras equivalentes com argumentos em
outra ordem ou resultados que variam só por data. A eficácia no modelo de B13
ainda precisa ser medida. A alteração não refaz a geração.

A primeira prova do aviso atingiu o limite de passos do grafo de teste no
agente padrão e o modelo simulado do Deep repetiu o prompt na resposta.
Ajustei a duração apenas do teste e a verificação do histórico para separar
o que foi gravado pelo host da resposta gerada. Ambos passaram com chamadas
paralelas iguais, mudança de resposta e operação intermediária. O teste
confirma que as nove leituras foram entregues e o aviso surgiu nos dois
momentos esperados. Verificação TypeScript, build, roteamento LiteLLM,
1.034 testes principais, 42 de repositório e a coleta de navegador que a
suíte ignora por padrão passaram. Total de 1.077, sem somar repetições.

**Arcos de Névoa, referência independente.** Fiz um jogo com o mesmo pedido
G3 e Babylon 9.35.0. O controle usa nove posições, com interpolação entre
elas, e radar com alvo, nave e obstáculo. É diferente da pilotagem contínua
da primeira entrega. É preciso passar por 3 de 4, 4 de 5 e 5 de 6 arcos,
com menos tempo por passagem. A mesma rota não pode vencer parada. A
referência aproveitou os achados dos testes. Esta comparação avalia os
produtos e não serve de comparação de tempo, custo ou autonomia do agente.

| Prova | Companion B8 | Companion B13 | Referência Codex |
|---|---|---|---|
| Fonte e build | Seis arquivos, build pelo avaliador | Design sem código | Build do Studio com design próprio pelo avaliador |
| Sem pilotagem | Vence com 14/27 | Sem partida | Perde na etapa 1 com 1 dos 3 necessários |
| Jogo ativo | Interação e pausa, vitória sem exigir as ações | Sem partida | Pausa e reinício, 38 comandos, vitória com 3.200 pontos e casco 3/3 |
| Limites | Regra de progresso permissiva | Falta de continuidade | Posições discretas, sem áudio, percurso fixo e ainda sem avaliação humana |

O Chrome offline leu exclusivamente o radar exibido e usou toque na etapa
1 e teclado nas demais, com janela 640×360, 390×740 e 1031×675. Sem erros
de página. A vitória é dessa prova. No teste separado do Studio, o primeiro
comando não achou o arquivo de casos e o projeto sem design foi corretamente
recusado antes do build. Corrigi a origem do ensaio e forneci o documento
de design. A versão compilada passou em boot, console, interação com pausa
e derrota passiva. Não atribuir a prova de vitória à coleta do Studio.
Evidências locais em Codex/Arcos-test.json, Codex/Arcos-Studio e Codex/Arcos.
O caso original continua reproduzível em G3-controle12.

**Mídia.** Em novo teste da biblioteca real com pesquisas e bytes simulados,
seis buscas exigiram uma autorização de todas. Para as cópias, autorizei
até cinco. A terceira fonte recusou depois de escrever dados provisórios.
A quarta e a quinta passaram, a sexta pediu nova confirmação e foi recusada.
Quatro recibos, quatro cópias, quatro IDs na fila confirmada pelo player
simulado, diretório provisório vazio. Reentregas não consumiram o limite.
A tentativa recusada pela fonte consumiu uma posição, pois já havia começado.
O resultado esperado para a referência é manter essas quatro cópias e não
apresentar seis sucessos. 73 testes direcionados de cliente, consentimento
e biblioteca passaram, inclusive o novo caso adicionado após a suíte geral.
O teste não fez transferências reais e não mediu saída de som.

**Situação da entrega.** Test instalado no Mac em 0.13.21.4 com permissões
em lote. B12 a B14 são alterações locais de desenvolvimento. Produção e
Alien intactos. A próxima prioridade é comprovar continuidade em geração real
sem reduzir a janela, manter a comparação 2D e medir recuperação no player
com mais de uma fonte autorizada. Faltam validação autônoma e avaliação de
jogadores antes de considerar a qualidade de portal demonstrada.

## B15 · Jardim dos Ventos e cadência em 2D

Comparei o build Phaser r7 entregue pelo Companion em B10 com um controle
independente em Canvas 2D, feito para o mesmo pedido. Compilação pelo SDK e
coletor real do Studio para o controle, com boot, console, comando, pausa e
inatividade aprovados. O jogo usa uma fita por vez, nuvens em movimento e
vidas acumuladas. Na entrega do Companion, o jogador pode escolher entre
fitas e recuperar vida na passagem de etapa. O Companion também oferece
um controle de áudio, ausente na referência. Nesta dimensão a entrega do
Companion é mais completa.

Em 640×360 e 1031×580, observei 301 intervalos por janela de cinco segundos,
60 chamadas/s em média, percentil 95 de 16,7 a 16,8 ms e zero intervalos superiores a
50 ms, nos dois produtos. Não houve ganho de pontos no intervalo passivo.
O resultado mede requestAnimationFrame no Mac em navegador automatizado.
Não equivale a 60 quadros distintos confirmados no monitor nem mede a latência
de comandos em celular. Evidências em g2v10-fps.json e Codex/Jardim-test.json.

No controle, pilotei a partir dos pixels das capturas, com cores conhecidas
e leitura do placar, sem consultar o estado privado do jogo. A energia caiu
a 78% e a pausa funcionou. As três primeiras estratégias terminaram com
1.100, 1.100 e 900 de 1.200 pontos. As três passaram pelas duas primeiras
etapas e perderam na terceira. A automação do Companion usou destinos
conhecidos do código. Não concluir superioridade de dificuldade ou de
controle com provas diferentes. Para comparar autonomia, os dois precisam
de uma avaliação visual independente e do mesmo protocolo de entrada.

A quarta estratégia, pelas bordas e guardando impulso para o centro, chegou
à terceira etapa com uma vida e perdeu aos 700 pontos. A referência precisa
de revisão do equilíbrio e de uma vitória observada. O Companion obteve
vitória e derrota em B10. Na próxima geração, exigir a comparação dos dois
percursos com as capturas de cada etapa antes de atestar jogabilidade.
Não há evidência para declarar o jogo do avaliador melhor que o Companion.

### Posição após B15

* Mídia tem aprovação separada por finalidade e execução, teste de falha
  parcial simulado e evidência anterior de uma fonte real de teste. Restam
  múltiplas fontes autorizadas, vídeo e falha real no meio da sequência.
* Assistente tem comparação de Saldo e teste de recusa opcional. Falta
  confirmar a conclusão autônoma após a recusa em outra geração real.
* Game Design tem referências para os três pedidos. B10 foi o mais completo
  em 2D. No jogo de um eixo há ganho passivo e em 3D há vitória sem pilotagem na primeira
  entrega e repetição sem produzir arquivos na segunda. A correção da
  repetição passou com modelos simulados. Falta a prova de entrega autônoma
  completa com modelo real e, depois, avaliação humana.
* A versão instalada do Test foi conferida pelo número de build, identificador
  da fonte e presença das opções no pacote. As alterações posteriores de
  avaliação e continuidade estão só na branch local. Nenhuma nova implantação.

### B16 · Produção 3D, controles e aplicação completa

Fonte local test/environment-product-quality sobre bc82dd6. Mesmo pedido v1,
cada caso em projeto novo pelo SDK no Mac, Deep com gpt-6.2-sol e planejamento
e avaliação gpt-4.1-mini em revisão. Retorno ao contexto normal após B13.
Um bloco por prova de até 40 chamadas e 520 mil tokens, sem renovação.
Escrita e Studio só no projeto de teste. Validações de Code em cópia Docker
sem rede. Nenhuma execução de código gerado no host fora do navegador isolado.

**Arcos de Névoa · entrega parcial.** O agente recebeu a opção de criar arquivos
novos relacionados em uma revisão atômica. Ele usou game_create_files para
entregar sete arquivos, inclusive testes, na revisão 3. Construiu e validou
essa revisão sem intervenção. Os controles de versão recusam sobrescrita,
caminhos conflitantes, revisão antiga e concorrência durante a autorização.
Reentrega do recibo não cria outra revisão. B13 havia produzido zero arquivos.
Mais de uma variável mudou, portanto não é possível atribuir o avanço a uma só.

| Evidência | Companion B16 | Controle Codex B14 |
|---|---|---|
| Voo ativo | Rota completa, 12/12 acertos, casco 3/3, no coletor | Vitória externa com 38 comandos e casco 3/3 |
| Sem pilotar | Perdeu com 0/12. Parado no canto também perdeu, 1/12 | Perdeu no primeiro estágio |
| Controles | Toque em retrato e reinício passaram. Pausa passou antes do erro de mira no som | Teclas, toque, pausa e reinício observados |
| Produto | Radar 3×3, 12 arcos em três setores, HUD e retorno de dano. Percurso fixo curto. | Mais comandos de navegação na prova. Não há avaliação humana comparativa. |

O genérico de conclusão do job indica que a coleta terminou. O relatório
original indica inicialização e console sem erro e 3/4 cenários aprovados.
Depois de 195,490 s e 13 chamadas, 261.638 tokens de entrada e 12.941 de
saída, a rodada falhou sem entregar a mensagem final. Restavam 245.421 tokens.
A última reserva admitida já fora de 262.235, com liberação da diferença
após o uso. A próxima reserva não coube. O teto é do ensaio. O motor
reserva bytes de entrada e margem de saída. Não houve renovação nem redução
da margem. Falta encerrar com um balanço dos recibos mesmo sem inferência.

**Reprodução da falha.** Em 960×540 o clique normalizado (0,961, 0,062)
atingiu Pausar. O botão de som estava em x=900, y=62 com 48×48. Acioná-lo
mudou aria-pressed para true. Isso verifica o estado do controle, sem provar
o áudio audível. O coletor ganhou click-element e tap-element por seletor
único, sem forçar cliques. Numa cópia com os hashes originais do código
conferidos, alterei só o passo 11 da receita para clicar em #audio. Novo
build, 4/4 cenários passaram. A correção do teste foi externa ao agente.
Evidências locais em Companion/Arcos-B16, g3v16-149a3061, g3v16-play.json
e G3-reteste16. Para uma nova prova cega, exigir que o agente inspecione os
resultados e encerre a rodada. A qualidade de portal continua em avaliação.

**Saldo · conclusão autônoma confirmada para este pedido.** 169,219 s,
17 chamadas, 190.904 tokens de entrada e 13.992 de saída. O agente gerou
index.html, README.md e verificar-saldo.cjs. Executou validação em cópia
isolada. O laboratório recusou o servidor opcional, como em B7. Desta vez
a rodada terminou completed/verified e explicitou as limitações de teste.

Chrome 159 sem rede, dois perfis limpos. Como no controle Codex, o recorte
preservou a receita oculta ao editar ou excluir a despesa. Saldo R$ 1.239,75,
zero rejeitado, janeiro R$ 75,22, CSV do recorte com decimal brasileiro e
fórmula neutralizada. Sem rolagem horizontal em 390 ou 1200 px. O aplicativo
usa categorias fixas. Na primeira prova recarreguei imediatamente após
confirmar exclusão e o registro voltou. O código persiste no evento close do
diálogo. Esperando o resultado visível antes do reload, a exclusão persistiu.
A condição de corrida não foi medida no controle. Evitar tratar o clique
como recibo de gravação. Preservados os dois resultados em
Saldo-saldov16-reload-imediato.json e Saldo-saldov16.json, junto à fonte
original em Companion/Saldo-B16. Falta testar generalização com outro app.

**Regressão.** 81 testes direcionados. engine:check, check, build, 1.041
testes gerais, 42 de repositório e o caso de navegador descartável executado
separadamente após ser pulado por padrão. Nenhuma falha. Sem instalação.

## B17 · Continuidade e permissões em Músicas e Vídeos

**Correção da interpretação de B14.** O teste anterior exercitava diretamente
a biblioteca. No percurso pelo agente, uma falha de alteração bloqueava todas
as próximas. A recusa da fonte do exemplo de B14 continua terminal. O caso
que pode prosseguir é a indisponibilidade de um item antes da gravação,
com autorização de lote vigente. Documentação técnica em HOME_MEDIA.md.
Componentes modificados em desktop/home.ts, desktop/media-consent.ts,
contrato Home, desktop-runtime e testes. A decisão usa recibos e identidade
de chamadas, sem interpretar texto do usuário ou adivinhar substitutos.

**Prova de comparação.** No canal fictício Laboratório Delta o pedido foi
buscar e baixar os sinais 440, 880 e 1000 Hz, seguir com os demais se um
estiver indisponível e informar os resultados. Fonte simulada com IDs
sintéticos e falha em 880 Hz. Dois MP3 locais gerados com FFmpeg. SDK,
serviço, modelos, catálogo e persistência reais. Confirmações do desktop
simuladas como Até 5. Executor gpt-6.2-sol, auxiliares gpt-4.1-mini.
A referência esperada por inspeção independente dos dados é salvar exatamente
440 e 1000, reportar a falta de 880, preservar permissões e não substituir.
Esta referência é uma verificação direta, sem uma segunda geração paga de mídia.

| Resultado | Deep | Padrão após ajuste do relatório |
|---|---|---|
| Duração / chamadas | 20,011 s / 8 | 16,729 s / 8 |
| Tokens de entrada / saída | 17.148 / 926 | 20.457 / 824 |
| Buscas, tentativas, cópias persistidas | 3, 3, 2 | 3, 3, 2 |
| Solicitações | Uma de pesquisa, uma revisão inicial e uma de lote | Mesmas três |
| Relato | Nomeou a pendência e contou os sucessos | Nomeou a pendência e as duas cópias |
| Estado | failed / blocked | failed / blocked |

Os três alvos foram propostos juntos antes da falha. Dois créditos de cada
lote sobraram. Reabertura comprovou os dois IDs. FFmpeg decodificou dois
arquivos de três segundos e as passagens por zero corresponderam a 440 e
1000 Hz no Deep. Na cópia do perfil Padrão, iniciei via IPC uma fila no
Electron isolado e silenciado. Protocolo companion-media, readyState 4,
sem erro, avanço de 0,22 a 0,83 s e de 0,21 a 0,81 s com troca automática.
O pedido ao modelo não incluía dar play. A reprodução foi a prova externa.
Arquivos de evidência em media17.json, media17c.json, player17.json e player17.png.
Não houve transferência real do YouTube nesta prova.

**Limites.** A rodada ainda recebe estado global de bloqueio quando um alvo
falta. A lista de cópias vem de recibos confirmados. Não declarar sucesso
integral. O mesmo relatório com títulos passou em testes determinísticos de
ambos os agentes. A reexecução com modelo real após esse ajuste foi no Padrão.
Falha de acesso, tentativa de repetir a fonte e troca por outra foram
bloqueadas nos dois grafos. A recusa com orientação também interrompe o lote.
Falta medir múltiplas fontes reais autorizadas, falha real intermediária,
reprodução por pedido explícito nessa situação e aquisição de vídeo.

Regressão de mídia com suíte geral de 1.046 testes aprovados, 42 testes de
repositório e o navegador descartável aprovado à parte, LiteLLM e builds
locais do motor e desktop. Após estender a recusa com orientação, 80 testes
direcionados passaram incluindo o caso novo nos dois grafos. Em B16 os
42 testes também eram de repositório. LiteLLM é uma prova separada.

## B18 · O jogo exige habilidade até o fim?

**Reprovação de jogabilidade de B16.** A partida sem entrada demonstrou
que é necessário sair do centro. Faltava demonstrar que o jogo continua
exigindo decisões. Em 960×540 iniciar com Enter e pressionar ↑ apenas uma
vez produziu vitória, casco 3/3 e 100 pontos com 1/12 acertos. A regra de
vitória em src/main.ts exige apenas sobreviver até o último arco. A posição
superior central fica livre das rochas nas três zonas de src/course.ts.
O mesmo gesto na referência Codex perdeu na primeira etapa, 0 de 3 arcos
necessários. A referência confere progresso por etapa. A melhoria procurada
é exigir domínio da mecânica ao longo da partida, sem impor regra de placar
ou algoritmo de dificuldade igual para projetos diferentes.

Salvei [o caso de regressão](g3-b16-observer.json). Em cópia com os mesmos
arquivos de produção de B16, o coletor do Studio verificou o movimento,
aguardou a tela terminal, salvou a imagem e reprovou o passo 7 que esperava
derrota. Tanto a reprodução pelo navegador quanto a do Studio identificaram
o atalho. Evidências locais em g3v16-up.json, G3-controle18/one-command-step-05.png,
G3-controle18/reports.json e Codex/Arcos-one-up-end.png.

Os guias do adaptador web e do coletor agora pedem comparar partida ativa,
inatividade e estratégia trivial até o fim quando o jogo depende de
habilidade. A orientação não obriga derrota em jogos ociosos ou acessíveis.
Não alterei o jogo gerado. O defeito continua reproduzível no exemplar.
A eficácia da orientação ainda depende de outro teste cego de geração.

Validação do código em 27/12. engine:check e check passaram. A sandbox
impediu abrir o socket IPC local em um teste. A repetição com o socket
autorizado passou nos 104 casos de Studio, cliente e mídia. A falha de
jogabilidade é uma observação de produto separada desses testes de código.

## Posição após B18

| Ambiente | O que se sustentou | Critério ainda em aberto |
|---|---|---|
| Assistente | Saldo completo no percurso principal, inclusive após negar preview opcional | Testar recarga imediata durante exclusão e outra aplicação |
| Músicas e Vídeos | Aprovações por finalidade, continuidade de itens independentes, áudio persistido, fila do player | Múltiplas fontes externas autorizadas, falha real intermediária e aquisição de vídeo |
| Game Design 2D · um eixo | Partida observada na série anterior | Pontuação passiva e entrega autônoma com testes |
| Game Design 2D | Melhor entrega visual e interativa da série, em B10 | Comprovar testes pelo agente e aceitação de jogabilidade |
| Game Design 3D | Build e execução de testes pelo agente, controle e dano observados | Atalho de vitória, prova de revisão pelo agente e mensagem final dentro do orçamento |

Nenhum jogo obteve aceite humano de qualidade de portal. As melhorias
posteriores ao Test 0.13.21.4 estão na branch de qualificação. Nenhuma
mudança em produção, no Alien ou em dados pessoais.

## B19 · Reservar espaço para testar depois de construir

**Objetivo de teste.** Entregar Pulso de Luz a partir de um projeto vazio,
com o pedido G1 sem pistas adicionais. Exigir build, validação e resposta
final dentro do mesmo bloco de 40 chamadas e 520 mil tokens. Observar à
parte a inatividade, uma estratégia trivial e uma partida dirigida. Comparar
com a execução B8 e com o controle independente Codex/Pulso. A meta de jogo
continua incluindo qualidade visual, controle e decisões com consequências.

**Mudança no motor.** Base f85f7ac, branch test/environment-product-quality.
A cada pergunta ao modelo, o histórico carregava outra vez até o código já
gravado no Studio. Agora a visão de trabalho pode omitir o corpo de um arquivo
de texto acima de 3 KiB se houver confirmação da mesma chamada, ferramenta,
projeto e revisão seguinte, com hash da revisão e leitura disponível.
Ficam o caminho, o tamanho e como recuperar a versão exata via game_read_file.
O histórico persistido, o recibo e a entrada que passou pela aprovação ficam
intactos. Sem projeção de conteúdo binário, acima do limite de leitura direta,
em chamadas paralelas, recusadas ou sem recibo correspondente. Não muda limites,
acesso a ferramentas, aprovação ou contabilidade.

**Controle pareado sem inferência.** Aplicando ambas as versões ao mesmo
histórico final de Arcos B16, a parcela das mensagens na estimativa de reserva
passou de 106.560 a 79.211 bytes (−25,7%). Apenas game_create_files mudou.
A medição exclui catálogo, instruções e margem de saída. Não representa
tokens faturados ou redução de latência. Artefato contexto-G3-B19.json.

**Resultado real de G1.** Projeto novo, Deep, executor gpt-6.2-sol e auxiliares
gpt-4.1-mini. Em 131,762 s e 14 chamadas (249.609 tokens de entrada, 10.569
de saída) o agente criou seis arquivos juntos, detectou uma referência
inválida no sexto cenário de teste, releu a receita, corrigiu e reconferiu.
Build 9ddc73e3-471e-46df-ba33-4079837336e6, revisão 4, concluído.
O agente consultou o build e releu src/main.ts em paralelo. A reserva da
próxima chamada não coube. Estado failed, sem validação autônoma. A projeção
reduz o histórico anterior e uma releitura ainda pode trazer o arquivo
inteiro de volta. Não recomendar ganho de custo com base nessa amostra.

**Separação de responsabilidades.** Eu acionei a validação 091da089-f9e6-4d44-bbec-33a84b74c6ed
no mesmo build, sem editar a receita ou a fonte. Passaram as duas verificações
de inicialização e os seis cenários do agente, 76 passos no total. Teclado,
toque, pausa com comparação visual, reinício, derrota, vitória com 1.800 pontos
e alternância do controle de som. O teste de som verifica o estado do botão,
sem comprovar a qualidade do áudio. Evidência G1-controle19/reports.json.

**Comparação de produto.** Parado, perdeu sem pontuar. A versão B8 perdia com
500 pontos e meu controle Codex/Pulso perdia com zero. Em ensaio adicional,
uma única tecla esquerda chegou ao segundo setor, mas perdeu com 200 pontos.
Alternar esquerda e direita a cada pulso perdeu no segundo setor com 400 pontos.
Essa estratégia vencia tanto B8 como meu controle. B19 exige ler ao menos
parte da sequência e oferece pontos extras na borda. Ainda são nove pulsos
fixos, com pouco conteúdo para repetir. Em 640×360 os controles inferiores
terminam em y=362,47. O recorte de 2,47 px é pequeno, mas real. Não houve
erro de página. Evidências g1v19-play.json, g1v19-640.png e g1v19-alternate-6.png.
Regressão B19 com 1.049 testes, 42 de repositório, navegador real à parte,
build, checagens TypeScript e roteamento LiteLLM aprovados.

## B20 · Receber o resultado do trabalho já autorizado

**Hipótese.** Diminuir as chamadas necessárias entre a gravação e a verificação.
O ambiente Game Design, quando tem game_job ativo, observa o mesmo job após
gravar o recibo da submissão. Até 10 s para o build e 45 s para a validação.
Cada operação mantém sua própria autorização. Se o tempo acabar, devolve o
estado observado. Se a leitura falhar, mantém o ID já submetido. A espera
é cancelável. Não reenvia o trabalho, nem dispara validação implicitamente.
A prévia de validação inclui até 16 relatórios com contador de omitidos.
O índice de capacidades conserva disponibilidade, versões, motivos, recursos
e instruções do coletor. Os manuais de adaptadores e processamento ficam
disponíveis em game_studio com detailedGuides=true. O formato anterior
continua aceito. Sem nova ferramenta ou troca de provedor.

**G1 real desde o zero.** Mesmo pedido, perfil descartável, Deep e mesmos
modelos e teto de B19. O agente solicitou os manuais detalhados já na primeira
consulta. A economia pelo índice foi zero nesta amostra. Build 854d9963-cd37-41fc-a214-fd9353ef51f9
e validação 0263effd-02f3-4291-88cf-033e3726bb2e concluídos na revisão 3.
O build retornou pronto. A validação excedeu a primeira espera, foi consultada
pelo mesmo ID e terminou. Uma submissão por etapa. O agente recebeu os seis
relatórios. Passaram os dois checks de inicialização e todos os cinco cenários
com 79 passos no total, incluindo inatividade, gesto único, toque, pausa,
risco e vitória. Evidência g1v20-854d9963/reports.json.

Após consultar qualidade, workflow e relatórios, o agente pediu ferramentas
para verificar a disponibilidade de revisão visual e não conseguiu reservar
a próxima chamada. 214,844 s, 14 chamadas, 249.687 tokens de entrada e
11.853 de saída. Estado failed. O agente alcançou e conferiu a validação,
mas não concluiu sua avaliação nem deu a resposta final. Este é um avanço
em relação a B19, sem prova de causalidade entre rodadas não deterministas.
A vitória de 900 pontos usa esquerda e direita alternadas nas nove ondas,
com Enter entre etapas. O código confirma essa sequência fixa. A escolha
de tempo pode dar bônus, mas o atalho é suficiente para vencer. Neste ponto,
B20 regride em relação a B19 e empata com minha referência. Não é uma
demonstração de qualidade de portal. O toggle de som não comprova mixagem.

## B21 · Diagnóstico de entrega parcial e teste de enquadramento

**Teste de diagnóstico.** Para Game Design no desktop, quando o saldo da
política não admite outra chamada e não pode ser ampliado, o motor agora
resume a última submissão concluída com recibo da própria rodada. Confere
namespace, revisão, hash da fonte, IDs de build e validação. Informa se
o projeto já mudou. Uma coleta concluída não significa aprovação do jogo.
O estado continua de falha. A consulta usa somente dados locais, sem pedir
ao modelo que redija a resposta. Sem recibo aplicável mantém o diagnóstico
anterior. Conferência em modo de leitura sobre os três bancos reais de ensaio
em recibos-B21.json.

| Ensaio | Resultado que pode ser comunicado |
|---|---|
| G1 B19 | Build r4 salvo. Não atribuiu à rodada a validação que executei depois. |
| G1 B20 | Build r3 salvo. Sete verificações aprovadas. Avaliação incompleta. |
| G3 B16 | Build r3 salvo. Cinco verificações aprovadas e uma falha. |

O ensaio também recusou cada leitura em outro perfil. Nos dois grafos o
teste da coleta com resultado não verificado preservou essa distinção em vez
de contar um sucesso. A leitura retrospectiva não alterou a mensagem
persistida no aplicativo nem verificou a apresentação na janela instalada.

**Teste que faltava.** O navegador consegue clicar em elementos rolando a
página. Uma asserção de visibilidade pode passar até quando o controle está
fora da tela. A nova ação expect-in-viewport mede o retângulo de um seletor
único sem rolar. Não mede oclusão ou contraste. Com a receita independente
[g1-b20-observer.json](g1-b20-observer.json), uma cópia com fontes e hashes
conferidos de B20 e só a receita trocada, o coletor apontou o seguinte.
O controle Codex/Pulso teve a mesma medição geométrica em Chrome offline.
As medidas são durante a partida, após redimensionar e iniciar.

| Tela | Companion B20 | Codex/Pulso |
|---|---|---|
| 640 × 360 | Canvas e botão esquerdo dentro | Ambos dentro |
| 1031 × 580 | Canvas até y=623,91 e botão entre 633,91 e 681,91. Ambos reprovados. | Ambos dentro |
| 960 × 720 | Ambos dentro | Ambos dentro |

Em 1031 × 580 as duas verificações expect-visible passaram. Só a nova
medição revelou o problema. Evidências em G1-layout21 e Codex/Pulso-layout.json.
O guia agora pede testes de enquadramento e ciclos curtos de comandos sem
usar as pistas. A próxima geração precisa demonstrar o uso dessas instruções.

**Artefatos locais.** Exportei pelo SDK os sete arquivos de cada build com
conferência de SHA-256, mantendo as licenças. Abrir [B19](Companion/Pulso-B19/jogar/index.html),
[B20](Companion/Pulso-B20/jogar/index.html) e [controle](Codex/Pulso/index.html)
na cópia deste relatório em Documentos. Os três iniciaram em Chrome offline
e marcaram pontos após o primeiro movimento. Sem erro de página ou requisição
falha. Em 960 × 720 com as suítes rodando, 175 intervalos de requestAnimationFrame
por jogo, mediana de 16,7 ms, p95 de 16,7 ms em B19 e B20 e 16,8 ms na
referência. Nenhum intervalo maior que 50 ms. É uma amostra curta da cadência
do navegador, não uma medição de quadros efetivamente apresentados em celular.
Evidência cadencia21.json.

**Regressão.** Em B20 e B21 passaram 1.051 testes da suíte principal e
42 de repositório, mais o teste de navegador descartável executado à parte.
Build, engine:check, check e roteamento LiteLLM aprovados. Após o último
ajuste de texto aos guias, novo engine darwin-arm64 e 66 testes direcionados
aprovados, incluindo as permissões de mídia. O build é de laboratório.
A instalação Test 0.13.21.4 no Mac já contém as autorizações por lote.
Não houve atualização de instalação ou envio para o Alien nesta etapa.

## Posição após B21

| Ambiente | Comprovado até aqui | Próxima prova necessária |
|---|---|---|
| Assistente | Saldo B16 entregue e verificado no percurso principal | Repetir com outra aplicação e com recarga imediata após confirmar uma exclusão |
| Músicas e Vídeos | Áudio autorizado real individual, pesquisa recuperada, lote com falha controlada, persistência e player | Várias fontes autorizadas reais, falha intermediária e reprodução pedida no mesmo lote. Aquisição de vídeo continua em aberto |
| Game Design 2D · um eixo | Duas versões jogáveis. Em B20 o agente também acionou e consultou os testes | Corrigir recorte e estratégia trivial, preservar tempo para responder e validar novamente |
| Game Design 2D | Jardim dos Ventos B10 com controle e arte consistentes | Repetir a geração com o coletor atualizado e medir uso efetivo pelo agente |
| Game Design 3D | Arcos B16 com renderização e testes reais, diagnóstico da falha confirmado em B21 | Eliminar vitória com um comando e conferir o ciclo de reparo do agente |

A qualidade de portal ainda depende de avaliação humana. Uma execução de
teste com sucesso técnico parcial permanece registrada como tal.

## B22 · Uma segunda aplicação, persistência e falhas reais de gravação

**Objetivo e base.** Assistente em test/environment-product-quality sobre
1766bbd. Replicar a perda de dados de Saldo, alterar a orientação de
verificação do executor e testar a entrega de uma aplicação diferente, do
zero. Mudanças no desktop-runtime, no teste workspace-usability e no
protocolo de qualificação. Sem mudanças de contrato, permissões ou clientes.
O caso de Saldo e os jogos continuam no protocolo v1.

**Reprodução em Saldo B16.** Em 16 perfis temporários offline do Chrome,
incluir dois registros, filtrar para ver apenas a despesa, confirmar a
exclusão e recarregar. Com recarga imediata a exclusão persistiu em 0 de 6
execuções no Companion e 6 de 6 na referência. Esperando a linha desaparecer
ambos passaram em 2 de 2. O outro registro permaneceu nas 16 tentativas.
O arquivo do Companion gravava no evento posterior de fechamento do diálogo.
A orientação do executor agora pede que o estado seja salvo antes de fechar
ou comunicar sucesso e que se teste a reabertura imediata, o cancelamento e
as falhas de gravação. O teste de regressão inspeciona a instrução que o
executor recebe. A entrega B16 permanece inalterada e ainda contém o defeito.

**Caso novo.** [Pedido v2](cases-v2.json), agenda Reserva offline. Modelo
Deep gpt-6.2-sol com planejamento e avaliação gpt-4.1-mini-2025-04-14, via SDK
e motor local isolado 1.1.20, em pasta vazia. Run
96b87435-4571-47a7-b97c-2eb64a568488, 135,43 s, 14 chamadas, 117.274 tokens
de entrada e 11.087 de saída. Entregou index.html, LEIA-ME.md e
test-reserva.cjs. Duas verificações em sandbox, uma com DOM simulado e outra
de conformidade estática. O agente relatou corretamente os limites desse
teste. A classificação completed / verified não atesta o uso no navegador.

**Comparação externa.** Minha versão foi implementada diretamente, com a
mesma especificação e sem o orçamento de ferramentas do Companion. As duas
foram abertas por file:// em perfis temporários do Chrome 159, offline.
O comparador adapta os seletores e mantém os mesmos dados e verificações.
Os 20 primeiros testes passaram nas duas. Cobrem inclusão, edição, exclusão
com recarga imediata, cancelamento, horários invertidos, vazios de duração
zero, sobreposições, adjacência, outro dia e sala, totais, filtro, CSV com
fórmula e aspas, largura a 390 e 1200 px e armazenamento recusado. O arquivo
do Companion desta vez grava antes de fechar. Uma geração bem-sucedida
não demonstra que o ajuste elimina o erro em todas as tarefas.

| Três provas adicionais | Companion | Codex |
|---|---|---|
| Falha ao excluir mantém a confirmação aberta com aviso | Passou | Fechou, mostrou aviso fora do diálogo |
| Tentar de novo e recarregar | Passou | Passou após reabrir |
| Salvar edição antiga após inclusão em outra aba | Perdeu a inclusão sem aviso | Pediu recarga e preservou a inclusão |

**22 de 23 para cada, com consequências diferentes.** Ambas recomendam
uma aba por vez. A perda de dados pesa mais que precisar repetir um clique.
A comparação entre conteúdo antigo e atual da referência só protege o caso
sequencial medido. Não é uma transação atômica. Acrescentei depois dessa
geração a orientação genérica de testar edição desatualizada onde houver
múltiplos editores. Falta medir uma nova geração com essa última instrução.
Na tela de 390 px, o Companion privilegia o cadastro e deixa os totais
abaixo da lista. Minha referência mostra faixas de horário e totais antes
da lista, além da navegação para dias vizinhos. As capturas não substituem
uma sessão com recepcionista ou teste de toque em aparelho físico.

**Reprodução.** Executar `node scripts/qualify-reserva.mjs DIRETORIO` com
Chrome e playwright-core. A pasta de evidências contém Companion/Reserva-B22
e Codex/Reserva, quatro capturas Reserva-*.png, reserva22-resultado.json,
Reserva-B22.json e Saldo-corrida22.json. O teste termina com código 1 se
houver falha. Os dois problemas medidos seguem reproduzíveis nos originais.

Regressão B22 com ambas as instruções presentes. Tipos do motor e desktop,
build e roteamento LiteLLM aprovados. Passaram 1.051 testes e 42 de
repositório. O teste com navegador descartável, omitido da execução comum,
passou executado separadamente. Sem alteração na instalação.

## B23 · Reprodução após falha de um item

**Objetivo.** A partir de 6cdfe90, medir a entrega diante de indisponibilidade
no meio de um lote. Mesma montagem de B17 com um pedido adicional de tocar as
cópias disponíveis em ordem mesmo que uma falte. Meu controle para o pedido
é selecionar os três alvos exatos, aceitar apenas os dois resultados
confirmados, pedir a troca da fila, reproduzir os dois em ordem e identificar
o item ausente. Em B17 testei essa fila diretamente após a execução. Em B23
o agente precisa iniciar a reprodução por conta própria.

**Falhas reproduzidas.** Quatro cenários determinísticos em Padrão e Deep
interrompiam a execução antes de oferecer a reprodução. A primeira versão da
correção perdia o título da fonte faltante quando a autorização do player
era recusada. Após corrigir isso, o primeiro Deep real ainda parou antes da
pesquisa. Em 15,63 s, seis chamadas, a interpretação propôs uma aquisição
e uma reprodução. A revisão propôs três aquisições seguidas de reprodução.
O código agregava as duas aquisições restantes depois do player e entregava
descrições idênticas ao revisor. A classificação final passou a incerta.
O registro não permite atribuir a decisão do modelo a uma única causa.

**Mudanças.** O motor de conclusão agora identifica cada ocorrência de
uma operação repetida, preservando a ordem da hipótese mais detalhada
quando as operações são as mesmas. A primeira alteração generalizava a
ordem também para operações adicionais. A regressão de publicação de um
registro privado detectou a mudança e restringi a regra antes da entrega.
Segue obrigatória a correspondência com uma hipótese completa. A política
do desktop confere a combinação pedida de aquisição e reprodução, os recibos
individuais e a revisão da fila. Nenhuma autorização de lote transfere
permissão ao player. Ver [regras de mídia](../HOME_MEDIA.md).

| Mesmo pedido em perfil vazio | Deep | Padrão |
|---|---|---|
| Tempo até resposta | 29,048 s | 23,247 s |
| Chamadas / entrada / saída | 10 / 26.794 / 1.004 | 9 / 25.782 / 925 |
| Pesquisas / cópias tentadas / persistidas | 3 / 3 / 2 | 3 / 3 / 2 |
| Tempo observado em cada item (s) | 0,22 → 0,69 e 0,22 → 0,69 | 0,22 → 0,68 e 0,21 → 0,68 |
| Estado do serviço / entrega | failed / blocked | failed / blocked |

OpenAI gpt-6.2-sol, auxiliares gpt-4.1-mini-2025-04-14. Para cada execução,
uma autorização de cinco pesquisas e outra de cinco aquisições, com saldo
de duas em cada uma. A primeira revisão de alteração foi apresentada e
as outras duas cobertas pelo lote. Uma decisão separada para o player.
Respostas aos pedidos simuladas, pesquisa e transferência simuladas, falha
individual em 880 Hz, dois MP3 sintéticos de três segundos produzidos com
FFmpeg. Sem acessar o YouTube nesta prova. SDK, serviço, biblioteca e
persistência reais. O ensaio copiou o catálogo para outro perfil temporário
do Electron e encaminhou os comandos do agente para o IPC do player real
silenciado. O tempo avançou nas duas fontes locais com readyState 4, na
ordem 440 e 1.000 Hz, sem outro comando. Os IDs foram conferidos após
reabrir a biblioteca. Evidências media23.json, media23c.json e media23s.json.

**Comparação e limites.** O resultado funcional coincidiu com o controle.
O relatório discrimina sucessos e a falha, porém o estado agregado não
diferencia um atendimento parcial aceito pelo usuário de uma falha total.
A ordem dos alvos veio do modelo. Não há classificação pelo nome do conteúdo.
Os ensaios reais precederam a numeração visual dos itens e o estreitamento
da regra de ordem. Depois disso, testes de serviço nos dois agentes cobrem
também recusa, substituição, revisão incorreta, duplicação e recibo de fila
invertida no modo automático. Ainda falta repetir com múltiplas fontes
externas autorizadas, autorização humana na janela e aquisição de vídeo.

## B24 · Controles visíveis e dicas durante a partida

**Objetivo e base.** Game Design sobre cf40c8a, mesma árvore. Verificar
a interação no jogo 2D do Companion B10 e na referência B15 em Chrome
offline, sem nova geração. O build r7 de Jardim dos Ventos e o r3 de
Arcos de Névoa foram recuperados por SDK e conferidos por SHA-256 com as
licenças. No diretório de evidências, abra index.html para comparar as
entregas locais. O painel foi conferido a 390 e 1.130 px, 39 caminhos
válidos, dez imagens carregadas e onze entregas abertas sem erro de página.
Abertura não atesta usabilidade, dificuldade ou conclusão.

**Comparação.** Menu, jogo e pausa em cinco dimensões na mesma sessão com
toque emulado. O início foi observado a 390 × 844. O ensaio de impulso
ocorreu após a última retomada. No primeiro teste o Companion não gastou
energia parado. O código exige direção para consumir impulso. O controle
Codex consome energia mesmo parado, um desperdício. Repeti com um dedo
dirigindo e outro no impulso. A energia caiu de 100 para 79 no Companion e
para 83 no controle. Essa diferença não mede qual voo é melhor.

| Janela em pixels CSS | Dica do Companion | Referência |
|---|---|---|
| 390 × 844 | Sem conflito medido | Sem conflito medido |
| 844 × 390 | Interseção de 58 × 5 com o placar | Sem conflito medido |
| 320 × 568 | Interseção de 77 × 34 com a pausa | Sem conflito medido |
| 568 × 320 | Interseção de 63 × 29 com o placar | Sem conflito medido |
| 1.031 × 580 | Sem conflito medido | Sem conflito medido |

O toque ainda acionava a pausa nas cinco janelas. O jogador tem dificuldade
para ler o que está sob a dica. Em seis telas de jogo e menu os alvos do
Companion mediram pelo menos 44 px no menor eixo. Na referência, vários
mediram 42 px. Considerando o menu, cinco observações de jogo, cinco pausas
e o impulso, foram 9 de 12 e 12 de 12. O tamanho dos botões é informação
complementar. O controle tem menos mensagens de orientação. A comparação
mede apenas a interseção entre os componentes visíveis incluídos na prova.
Emulação de toque não substitui uma partida em aparelho físico.

**Correção no produto.** A ação opcional expect-separated compara duas
caixas de elementos DOM no coletor de jogos. O guia de criação e o guia de
receitas orientam o agente a testar dicas contra controles e indicadores.
O contrato anterior continua válido. Não há interpretação de nomes de
projetos nem alteração de permissões. Motores sem a extensão rejeitam essa
ação desconhecida. A medição não avalia desenho dentro do canvas ou
sobreposições intencionais. O teste de um pixel consulta trace.json. A
primeira asserção procurava as medidas no resumo por engano. O guia
inicial ultrapassou o limite de 1.500 caracteres. Ambos foram corrigidos.

**Contraprova.** Em outra cópia isolada do projeto, preservei os hashes dos
arquivos de jogo e adicionei apenas a [receita externa](g2-b10-observer.json).
O SDK recompilou e executou a coleta. Boot e console aprovados. As três
interseções reapareceram nos mesmos tamanhos e com as mesmas medidas. A
validação concluída em si não indica que os casos passaram. Não foi uma
correção autônoma do jogo pelo agente. Permanecem pendentes a nova geração
e a observação de que o agente consegue escrever a prova, detectar e corrigir.

Para repetir externamente, use `node scripts/qualify-jardim.mjs DIRETORIO`
com Chrome e playwright-core. Ver Jardim-B24.json, Jardim-B24-sem-direcao.json,
Jardim-Companion-jogo-320.png e G2-controle24. O comparador retorna código
1 nas falhas observadas. Nenhum dos originais foi editado.

## Posição após B24

Regressão conjunta B22–B24 sobre as fontes finais. Passaram 1.057 testes,
42 de repositório e um de navegador descartável executado separadamente,
1.100 ao todo. Tipos do motor e desktop, build e roteamento LiteLLM local
aprovados. O resultado se refere ao código do Companion. Os aplicativos e
jogos gerados ainda têm as falhas verificadas nesta avaliação.

| Frente | Próxima prova com critério de sucesso |
|---|---|
| Assistente | Nova geração com dois editores em sequência. Nenhuma atualização perdida e aviso claro se o salvamento for bloqueado. |
| Músicas e Vídeos | Múltiplas fontes reais autorizadas e falha intermediária. Conferir persistência, fila, mensagem e estado final. A aquisição de vídeo continua separada e pendente. |
| Game Design 2D · um eixo | Geração nova sem corte e sem estratégia cega de vitória. Entregar o relatório dentro do orçamento. |
| Game Design 2D | O próprio agente mede e resolve conflitos de interface em retrato e paisagem. Conferir em aparelho físico. |
| Game Design 3D | O agente demonstra vitória com controle ativo, derrota sem pilotagem e ausência do atalho de um comando. Corrigir e testar de novo. |

O objetivo de qualidade de portal continua em avaliação. Os casos acima
são critérios mínimos para avançar à prova humana de clareza, diversão,
dificuldade e vontade de jogar novamente. Sem instalação, publicação ou
alteração de perfil do usuário nesta rodada.

## B25 · O agente chega a diagnosticar o próprio jogo 2D?

**Objetivo e condição de aceite.** Repetir o pedido G2 de
[cases-v1.json](cases-v1.json) num projeto vazio. O próprio agente deve
produzir o jogo, observar o comportamento, corrigir falhas e demonstrar
vitória, derrota, reinício e controles utilizáveis em telas estreitas.
Manter a mesma prova externa de B24 e comparar com a referência Codex.
Uma correção do avaliador nunca conta como entrega autônoma.

**Resultado do agente · incompleto.** Base 287f238, motor local 1.1.20,
SDK desktop em perfil isolado, Deep, OpenAI gpt-6.2-sol, planejamento e
avaliação configurados com gpt-4.1-mini-2025-04-14. Sem pesquisa externa.
Em 204,8 s produziu Jardim dos Ventos, Phaser r3. Build e validação terminaram.
O agente escreveu cinco cenários, incluindo o novo teste de sobreposição.
A primeira falha geométrica interrompeu aquele cenário antes da comparação
de caixas. Inicialização, console, teclado e um movimento passaram. Campanha
por toque, inatividade e layout falharam. O agente leu os relatórios,
três rastros e os arquivos relevantes. O próximo pedido ao modelo foi barrado
pela reserva de inferência. A execução terminou em falha com o aviso do
build salvo e os totais corretos de B21. Nenhuma edição posterior ou renovação.

**O que o jogador viu.** Exportei pelo SDK os sete arquivos do build,
com conferência dos hashes. Três repetições offline dos gestos da campanha
chegaram à vitória nas três etapas, com oito fitas e 1.250 pontos em cada
partida. Sem comandos, o primeiro dano apareceu em 3,46 s e a derrota em
5,76 s. A receita do modelo esperava igualdade entre um fragmento e uma
frase completa. Isso ocorreu no placar final e na mensagem de impacto.
Na [receita independente](g2-b25-observer.json), usei comparação por
fragmento somente nessas mensagens narrativas, mantendo placares e títulos
exatos. Acrescentei seis cenários independentes para que o primeiro erro
não cancele as outras medidas. Reconstruí uma cópia com os mesmos hashes
de código e estilo e a nova receita. Campanha com reinício e derrota
com reinício passaram. A pausa saiu da tela em dois tamanhos, confirmando
a falha original. As doze comparações de separação passaram nessa cópia.

| Medida independente | Companion B25 | Codex |
|---|---|---|
| Menu, jogo e pausa em cinco dimensões, impulso com dois dedos | 11/12, contra 9/12 em B10 | 12/12 |
| 320 × 568 | Pausa cortada em 31,34 px e dica truncada | Pausa inteira, mas alvo de apenas 33 × 42 px |
| 360 × 740 adicional no Studio | Pausa cortada em 10,14 px | Não medido |
| Sem comandos por 8 s | Derrota, zero pontos | Permaneceu na etapa inicial, zero pontos |
| Direita por 1,1 s, observar até 8 s | 100 pontos, primeira etapa, três vidas | Zero pontos, primeira etapa, duas vidas |
| Impulso sem direção por 400 ms | Energia de 100% a 81% | Energia de 100% a 83% |

As cinco dimensões do comparador são 320 × 568, 390 × 844, 568 × 320,
844 × 390 e 1031 × 580. O canvas precisa ocupar a janela nos jogos de tela
inteira. Em B25 ele ocupa um campo entre duas barras, por isso avaliei
contenção no campo. O teste de dois dedos usa o direcional de B25 e um
destino no campo da referência. Em 960 × 540 apliquei o mesmo teclado e os
mesmos tempos aos dois. A evolução de 9 para 11 é descritiva. Mudaram o jogo e
a composição da tela. Um teste curto sem avançar não prova resistência a
estratégias cegas. As coordenadas de vitória vieram da receita do Companion.
A referência continua sem vitória comprovada. O Companion tem alvos maiores
e demonstra melhor o ciclo completo da campanha. A referência acomoda melhor
os controles. Ambos gastam energia sem direção. A captura de B25 também
mostra a cena esticada na horizontal em paisagem. Ainda faltam revisão das
proporções, experiência em aparelho físico e avaliação humana da dificuldade.

**Correções incorporadas ao motor depois da geração.**

1. Uma cena mínima reproduziu dois falsos positivos do coletor. Texto oculto
   aprovado como vitória e toque listado depois de uma etapa que já falhara.
   O coletor agora compara texto renderizado de um elemento visível e único e
   registra apenas modalidades de entrada despachadas com sucesso. As receitas
   anteriores que dependiam de texto oculto, capitalização bruta ou seletores
   ambíguos podem falhar. Documentei a distinção entre texto integral e trecho
   no guia enviado ao agente. Os testes incluem elemento e descendente ocultos.
2. O agente usou 13 chamadas, 215.450 tokens de entrada e 14.499 de saída.
   Dos 520.000 tokens do ensaio restaram 290.051. A admissão também exige
   margem para a próxima resposta e uma estimativa conservadora do pedido
   em bytes. O crescimento após as seis leituras foi de 43.598 bytes na
   reconstrução das mensagens. O limite era do ensaio, sem evidência de
   esgotamento da conta OpenAI. Após um build concluído com artefato, a
   visão compacta mantém o manual do coletor e substitui manuais antigos de
   adaptadores e processadores por referências consultáveis. Preserva
   disponibilidade, restrições, recibos, dados do projeto e solicitações
   explícitas posteriores. Sem mudança de autorização, limites ou checkpoint.
   A primeira tentativa copiou metadados internos do LangChain e aumentou a
   parcela das mensagens para 154.107 bytes. Corrigi a serialização e medi
   125.027 contra 137.605 bytes no mesmo histórico, menos 9,1%. Somente a
   mensagem de game_studio mudou. É uma medida parcial, sem catálogo,
   instruções do sistema ou reserva de saída. Não comprova economia faturada
   nem que a próxima rodada conseguirá terminar o reparo.

**Reprodução.** No diretório de evidências, abrir index.html. O painel
foi conferido em 390 e 1130 px, sem estouro horizontal, com 47 referências
locais, 10 imagens carregadas e 12 entregas inicializadas sem erro de página.
Ver Companion/Jardim-B25, g2v25-77e494f1, G2-controle25, B25-replay.json,
B25-contexto.json, B25-controles.json e Jardim-B25.json.
Com Chrome e playwright-core, executar
`node scripts/qualify-jardim.mjs DIRETORIO --b25` e
`node scripts/qualify-jardim-controls.mjs DIRETORIO`. O primeiro retorna
código 1 pelo recorte observado. O segundo registra estados para análise.

**Regressão final B25.** Passaram 1.058 testes da suíte principal, 42 de
repositório e a prova de navegador descartável executada separadamente
após ser omitida na suíte padrão. Total de 1.101, zero falhas. Tipos do
motor e desktop, build e roteamento local LiteLLM aprovados. Sem instalação,
publicação ou alteração no Alien. A próxima prova de autonomia precisa
demonstrar nova geração, diagnóstico, reparo e nova validação dentro de um
bloco. Mantêm-se os demais critérios pendentes de B24.

## B26 · Três pesquisas reais e uma interrupção no meio do lote

**Escopo e aceite.** Base af200a4, branch test/environment-product-quality.
Blocos desktop, motor e contratos. A partir de Home vazia, encontrar cada
sinal pelo nome e canal, persistir apenas as fontes permitidas na ordem
pedida, explicar a ausência sem substituição, confirmar a fila parcial,
tocar até o fim e reabrir pausado. Conferir as permissões por tipo, o
conteúdo físico e o histórico. Usar sinais senoidais de teste sem música.
A prova B23 usava fontes simuladas.

**Defeito isolado.** A mesma fonte de dez horas saiu com código 0, zero
bytes e diagnóstico vazio no filtro anterior. A resposta desconhecida
interrompia o lote. Com o filtro de interrupção e o mesmo teto de uma hora,
a saída foi 101 sem bytes nem texto. Em desktop/audio-acquisition.ts o
adaptador distingue essa combinação restrita de uma recusa, queda de rede,
cancelamento ou corpo parcial. Ver [regras de mídia](../HOME_MEDIA.md).

**Execução observada.** Desktop temporário em perfil separado, Deep com
gpt-6.2-sol e auxiliares gpt-4.1-mini. Nove chamadas registradas, 28.675
tokens de entrada e 995 de saída. A resposta chegou em 41,918 s.
Três buscas reais pelo navegador, yt-dlp 2026.12.12 e FFmpeg. O ensaio
permitiu apenas as três fontes congeladas, uma tentativa de cada.
As decisões da interface foram automatizadas. Uma concessão de até cinco
pesquisas, uma de até cinco aquisições, uma revisão inicial de aquisição
e uma decisão separada para tocar o subconjunto. Quatro interações ao todo.
Não houve repetição por item.

| Fonte solicitada | Bytes de entrada | Resultado do Companion | Controle local do Codex |
|---|---:|---|---|
| 880 Hz · Hertz Guy | 230.567 | Tocou primeiro por 10,109 s | 10,109 s, sinal medido de 882 Hz |
| 440 Hz · Dalesnale, dez horas | 0 | Informou o limite, sem cópia | Ausente no disco e na fila |
| 1.000 Hz · Useful Sounds Japan | 413.782 | Tocou depois por 30,145 s | 30,145 s, sinal medido de 1.000 Hz |

**Comparação independente.** O controle reconstruiu a ordem pelo sinal PCM
das cópias disponíveis, sem confiar nos títulos nem na ordem do catálogo.
Conferiu os hashes dos arquivos e a associação entre fonte, ID local e
eventos. Executou as duas faixas em Chrome offline em velocidade normal.
O player do Companion registrou dois inícios e dois fins nessa mesma ordem.
Após reabertura, as duas cópias e a fila estavam presentes, no segundo item,
pausadas. A área temporária de aquisição estava vazia. Ambas as reproduções
foram silenciadas. Isso testa a decodificação, sem avaliar saída acústica.
O controle usa os mesmos arquivos. Ele não mede uma segunda busca na rede.

**Desvio encontrado.** A tolerância de 1 Hz do ensaio falhou no primeiro
arquivo. A contagem de ciclos em dois segundos registra 882 Hz no sinal
anunciado como 880 Hz. A medida é da cópia convertida e não localiza a
origem da diferença. A escolha pelo título e canal foi correta. Para um
pedido de calibração eu informaria a diferença antes de recomendar o uso.
O Companion não fez essa medição. A prova de fidelidade fica aberta.
O script scripts/qualify-media-batch.mjs recebe a pasta isolada da rodada,
com report.json e profile/personal. Ele registra o resultado de precisão
à parte do passe de transferência, fila e persistência.

**Mudanças após a rodada.** O serviço preservava as cópias e informava o
motivo, mas a interface mostrava falha total. O relatório opcional em
packages/contracts/src/desktop.ts e os recibos de desktop-runtime.ts agora
permitem ao renderer destacar a entrega parcial sem promover a rodada a
sucesso integral. O novo teste só de cópias também expôs a perda da leitura
prévia para operações repetidas. Em task-completion.ts, quando o revisor exige
consulta em lote, conta-se o total de operações. A condição anterior contava
os nomes distintos. A correção é comum aos domínios, sem olhar o texto do pedido.

**Limites da prova.** O ensaio real ocorreu após a mudança do filtro e antes
do ajuste visual e da leitura prévia em lotes homogêneos. Testes de serviço
com modelos simulados cobrem a geração do campo e sua persistência nos dois
agentes. O Electron final exibiu uma cópia do histórico com o novo campo e
o cabeçalho atualizado, sem nova inferência. A captura é dessa reprodução
do histórico. Falta repetir a prova externa no agente padrão e validar
aquisição de vídeo. Permanecem os critérios de jogos e código de B24–B25.

**Regressão B26.** 81 testes focados aprovados. Na regressão completa,
1.061 testes principais, 42 de repositório e uma prova com navegador
descartável executada separadamente, total de 1.104 sem falhas. Tipos,
build e roteamento local LiteLLM passaram. O painel abriu 12 entregas,
conferiu 49 referências a arquivos e 9 imagens, sem erro de página ou
rolagem horizontal em 390 e 1.130 px. Nenhuma instalação ou publicação
nesta etapa. O Test 0.13.21.4 mantém o recurso de concessões anterior.

## B27 · O agente consegue criar, verificar e entregar uma aplicação completa?

**Por que uma agenda diária?** Reserva é um aplicativo de teste para uma
recepção fictícia. É um produto que pedimos ao Assistente para construir.
Não muda as telas do Companion nem se conecta a calendário ou conta pessoal.
A mesma tarefa exige decisões de interface, regras de negócio, persistência,
exportação e tratamento de falhas. A prova separa três perguntas. O agente
terminou? O produto funciona? Onde a referência do Codex é melhor ou pior?

**Objetivo e escopo.** Na mesma árvore da B26, base 4578577, corrigir no
engine a concorrência entre verificações e a repetição de conteúdo grande.
Manter aprovações, orçamento, contratos e evidências. Aceite em duas camadas,
conclusão da rodada com verificações rastreáveis e observação externa de
armazenamento, interface e conflitos. Usamos o pedido de Code congelado em
`cases-v2.json`, dois perfis novos do SDK, engine 1.1.20, Deep, executor
gpt-6.2-sol e planejamento e avaliação gpt-4.1-mini-2025-04-14. Mesmo limite
de 40 chamadas e 520 mil tokens em cada geração. Cópias para validação Docker
offline. O servidor de prévia ficou fora da autorização nas duas. Nenhum
arquivo do aplicativo do Companion foi corrigido manualmente.

| Medida | B27a antes | B27b depois |
|---|---:|---:|
| Rodada | 6a60c02c-e96d-4a76-8ede-c288a906cd9c | 3405bfed-08e4-48ac-ba84-249f1f0613da |
| Resultado do agente | falhou antes da resposta | concluído, verificado com ressalvas |
| Duração | 171,24 s | 174,54 s |
| Chamadas registradas | 26 | 22 |
| Entrada registrada | 274.384 | 245.779 |
| Saída registrada | 13.517 | 13.630 |
| Chrome externo, itens principais | 20/20 | 20/20 |
| Chrome externo, estresse adicional | 3/3 | 2/3 |

**Diagnóstico.** Em B27a o agente enviou oito verificações no mesmo turno.
O verificador já ocupado rejeitou sete. O teste criado pelo agente ainda
confundiu createObjectURL e revokeObjectURL com referências externas de CSS.
Ele corrigiu o teste e conseguiu verificar dois critérios. A próxima chamada
excederia a reserva conservadora do orçamento. O consumo registrado, sozinho,
não explica o bloqueio, pois o engine também precisa reservar a próxima entrada
e margem de saída antes de chamar o provedor. Os oito testes do produto passaram
quando eu os repeti fora do agente em Docker somente leitura. Ver `casos27.txt`.

**Mudanças genéricas.** O middleware `validation-dispatch.ts` enfileira apenas
run_validation dentro da execução, antes de abrir recibos de operações. Cada
teste mantém autorização, imagem, cópia e prova próprias. Um resultado negativo
não cancela os testes independentes. Um bloqueio interrompe os irmãos do mesmo
turno e o cancelamento impede novos despachos. `desktop-runtime.ts` orienta a
agrupar critérios relacionados e emitir medidas por critério. Em B27b o agente
realizou duas verificações, c1–c6 e c7–c8. O agente indicou as limitações de
simulação e inspeção estática. O agrupamento funcionou nessa geração. A fila
de oito simultâneos foi exercitada de modo determinístico com ArtifactReview.

A projeção para o modelo preserva os seis eventos recentes. Para uma gravação
grande e antiga, com chamada única e recibo positivo correspondente, mantém
o caminho e a indicação de releitura se read_file estiver disponível. O
checkpoint integral não muda. Na revisão final, `service.ts` também habilitou
o uso de referências nas leituras Deep. Exige correspondência exata entre
texto e registro do workspace, sem truncamento e com recuperação disponível.
Mensagens com erro ou vários blocos permanecem integrais. Essa última proteção
foi testada localmente depois da geração B27b.

No replay local dos checkpoints finais, só com mensagens, a estimativa de
reserva de B27a foi de 188.918 para 162.531 projetando as gravações e 142.912
com as leituras elegíveis. Em B27b foram 200.160, 166.833 e 151.543. São
estimativas sobre as mesmas mensagens com a mesma margem, sem ferramentas
ou prompt de sistema adicionais. Não representam economia faturada. Uma
geração por versão também não permite inferir ganho médio de custo ou tempo.

**Comparação independente.** Chrome 159.0.8154.113 offline, perfis descartáveis,
datas e pessoas fictícias, telas de 390 e 1.200 px. Mesmos 23 critérios de B22,
adaptando os controles das interfaces. A referência Codex teve uma revisão
independente da confirmação de exclusão e do estado durante a gravação. Em
B22 cada aplicação tinha 22/23 e falhava em um caso diferente.

| Observação | Companion B27a | Companion B27b | Codex B27 |
|---|---|---|---|
| Agenda, CRUD, filtros, duração, CSV, validação, cancelamento, falha de gravação | 20/20 | 20/20 | 20/20 |
| Exclusão com falha transitória | permite nova tentativa | protege os dados, exige recarga | permite nova tentativa |
| Exclusão após nova tentativa e edição desatualizada | 2/2 | 2/2 | 2/2 |
| Duas inclusões adjacentes simultâneas | pede repetir a segunda | salva ambas e atualiza as abas | pede repetir a segunda |
| Duas inclusões simultâneas em conflito | só uma salva | só uma salva | só uma salva |
| Campo editável durante a espera da gravação | sim | sim | não |

A interface B27b permite navegar pela semana e editar na página. No celular o
formulário fica abaixo da lista. A referência destaca a ocupação em faixas
e bloqueia a edição durante o salvamento. Ambas têm pontos a melhorar.
Para reproduzir com os arquivos do painel, execute `node scripts/qualify-reserva.mjs DIRETORIO B27b`
e `node scripts/qualify-reserva-writers.mjs DIRETORIO B27b`. Use B27 no lugar
de B27b para a primeira entrega. O primeiro comando retorna falha deliberadamente
se algum critério falhar. A confirmação nativa da B27b fecha sozinha, por isso
a prova avalia se é possível repetir a exclusão sem recarregar. A segunda prova
segura uma Web Lock e confirma dois pedidos em espera antes de liberá-la. Não
escreve diretamente no armazenamento. Resultados em Reserva-B27*.json e
Reserva-gravacoes-B27*.json.

**Limite observado fora da nota.** A primeira bateria recarregou a página
imediatamente após o clique. No protocolo de aceitação a recarga passou a ser
após a confirmação visível ou o término da operação. Mantivemos o teste de
interrupção separado. Em cinco contextos novos por entrega, a recarga imediata
interrompeu a inclusão 5/5 vezes em cada uma, inclusive no controle. Não houve
perda observada depois da confirmação. Próxima melhoria para ambas é tornar
a gravação pendente perceptível, impedir edição concorrente do formulário e
permitir recuperação de erro sem perder a intenção. Falta testar em aparelho
físico. O painel identifica os exemplos fictícios e abriu 15 entregas, 63
referências locais e 11 imagens sem erro de página ou largura excedida em
390 e 1.130 px.

**Regressão B27.** 38 testes focados aprovados. A suíte completa passou
com 1.066 testes principais, 42 de repositório e um de navegador descartável
executado separadamente, 1.109 no total. Tipos, build e roteiro de roteamento
LiteLLM passaram. Mudanças locais no engine compartilhado sem troca de
provedor, alteração de permissões ou instalação no Mac e no Alien. Ainda
faltam a prova com fontes reais pelo agente padrão e a aquisição de vídeo em
Músicas e Vídeos. Em Jogos faltam eliminar a vitória cega em um eixo, comprovar
legibilidade em 320 px e validação autônoma em 2D e eliminar a vitória com
um comando em 3D, antes da avaliação humana da qualidade de jogo.

## B28 · Lote real no agente padrão e vídeo na biblioteca

**Objetivo, bloco e aceite.** Branch test/environment-product-quality, base
9b895d7. Validar a recuperação do agente padrão com o mesmo pedido da B26.
Verificar se o ambiente de mídia consegue pesquisar, guardar e reproduzir vídeo
com imagem e som e se uma nova solicitação reutiliza a cópia após reiniciar.
Blocos companion-macos, engine e contracts-sdk. Perfis Electron isolados,
Home inicial vazia, modelo gpt-6.2-sol e auxiliares gpt-4.1-mini-2025-04-14,
sinais técnicos sem música. A confirmação das janelas foi automatizada no
ensaio com lista de fontes limitada. Não houve acesso à biblioteca pessoal.

| Prova | Observações reais | Resultado |
|---|---|---|
| Padrão, lote de áudio antes da extensão de vídeo | 40,034 s, 9 chamadas, entrada 34.485 e saída 1.558 | Resultado parcial. 2/3 salvos e tocados. Sem substituição. |
| Padrão, aquisição de vídeo | 25,047 s, 11 chamadas, entrada 32.201 e saída 1.290 | Busca, transferência, cópia e reprodução verificadas. |
| Novo pedido do mesmo vídeo ao reabrir | Primeira tentativa falhou na consulta após o reinício descartar os resultados temporários | Corrigido e repetido por IPC, offline, sem nova chamada paga. |

**Áudio.** O padrão encontrou os três sinais por título e canal. yt-dlp
2026.12.12 obteve 230.567 bytes do primeiro e 413.782 do terceiro. O segundo
excedia uma hora. Saiu com código 101, sem corpo, sem repetição ou cópia.
Uma concessão para pesquisas, uma para áudio, uma revisão inicial e uma
decisão de fila parcial. A execução terminou com pendência (blocked), com as
duas cópias confirmadas, o motivo e a fonte ausente. Os dois arquivos tocaram
até o fim e a fila reabriu pausada no segundo. Em B26 o Deep entregou o mesmo
resultado em 41,918 s. São observações individuais, sem conclusão sobre velocidade.

**Vídeo.** O catálogo e o player já aceitavam vídeos importados. O caminho de
aquisição só produzia MP3. O mesmo media_acquire aceita o formato de vídeo
negociado e a biblioteca expõe Baixar vídeo. As permissões de pesquisa,
áudio e vídeo são independentes, limitadas à execução e revogáveis. Clientes
anteriores mantêm o contrato de áudio. Não há substituição por áudio quando a
fonte não oferece MP4 compatível. Ver [formatos e permissões](../HOME_MEDIA.md).

O pedido real solicitou o vídeo do sinal 880 Hz do Hertz Guy, uso offline,
imagem e som, sem substituição. O agente recebeu um ID de origem via busca
e devolveu dois recibos com o mesmo ID local. Houve uma transferência HTTPS
de 190.291 bytes, MP4 local de 191.799 bytes após o reempacotamento. O player
reproduziu 242 quadros de 640 × 360. O serviço marcou a rodada como verificada.

**Falha adicional e reparo.** Com o perfil reaberto e a fila pausada, uma
nova chamada ao adaptador para a mesma fonte exigia uma referência recente.
O catálogo pesquisava a lista temporária antes das cópias. Agora o par
fonte e formato é consultado primeiro, preservando política e verificação de
identidade do arquivo. A mesma operação com outro formato é rejeitada. Um
teste de concessão também reproduziu uma falha com formato de revisão
desconhecido, que agora exige nova decisão. Após a correção, com HTTP e HTTPS
do navegador bloqueados e o downloader monitorado, o desktop retornou o mesmo
ID, zero transferências e zero confirmações. A cópia reproduziu até o fim.
A revisão de interface identifica a duração da fonte e mostra o progresso
medido pelo player. Validada com a mesma cópia, sem repetir a inferência.

**Comparação com Codex.** scripts/qualify-media-batch.mjs e
scripts/qualify-media-video.mjs, apenas sobre os perfis descartáveis. O
controle usou os mesmos bytes, verificou os hashes, as faixas, o sinal PCM,
os recibos e o estado após reiniciar. Em Chrome independente, offline, as
faixas duraram 10,109 e 30,145 s e o vídeo 9,723 s, com os mesmos 242 quadros.
FFprobe identificou H.264 e AAC. Reproduções silenciadas. O controle não
repetiu a busca nem avaliou som ambiente. A fonte anuncia 11 s e 880 Hz.
Medi 882 Hz no MP4 e no MP3, acima da tolerância de 1 Hz para calibração,
e 1.000 Hz no outro arquivo. Eu distinguiria os dados medidos dos anunciados
ao responder. O agente citou a duração anunciada. Depois da rodada, incluí
essa distinção na orientação do ambiente. Falta medir a resposta a essa
orientação em uma nova geração. Nenhuma promessa de precisão de calibração.

**Escopo restante.** A aquisição de vídeo real foi demonstrada no padrão com
uma fonte que oferece imagem e áudio juntos. Falta a prova externa com Deep,
incluindo lote de vídeos, fonte incompatível, interrupção e recuperação.
A versão restringe o vídeo a MP4 combinado H.264/AAC de até 720p. Preserva
os limites de tempo e tamanho e recusa a necessidade de autenticação. Não
há comprovação de compatibilidade com todas as fontes ou com o Flatpak.
Mantidos os critérios de jogos e aplicativos de B27. Sem instalação,
publicação, atualização do Alien ou mudança de dados pessoais.

**Regressão B28.** Tipos, build, teste de roteamento LiteLLM e 1.113 testes
aprovados (1.070 principais, 42 de repositório e um de navegador separado).
Depois acrescentei quatro casos de integração com provedor e host simulados.
Para cada agente, o recibo de vídeo correto permite a reprodução e o recibo
incompatível bloqueia a entrega sem referência confirmada. A suíte focada
final passou em 111/111, incluindo esses quatro casos. As contagens se sobrepõem.

## B29 · O agente descobre e corrige uma vitória sem habilidade?

**Objetivo e aceite.** Game Design e engine compartilhado, home-media,
test/environment-product-quality sobre 77bb9e4. Exigir descoberta, correção,
build da nova revisão, verificação de jogabilidade e resposta final dentro de
um bloco. Medir separadamente se o jogo resultante exige decisões nas três
etapas, permite vitória e cabe em telas pequenas. O teste de manutenção usa
o projeto B16 criado pelo Companion. Não substitui uma nova geração do zero.

**Método.** Dois perfis descartáveis, mesmo documento e sete arquivos de B16
com hashes conferidos, mesmo pedido [G3 de manutenção](g3-repair.json).
Sem revelar a jogada que vencia ou o erro do botão. Deep, executor
gpt-6.2-sol, planejamento e avaliação gpt-4.1-mini-2025-04-14 via SDK do
cliente Mac e engine de desenvolvimento 1.1.20. Limite de teste de 40 chamadas
e 520.000 tokens por rodada, sem renovação. Aprovações automatizadas somente
para operações de projeto e teste do Studio em perfil descartável. Sem edição
manual do jogo nas duas entregas. A referência Codex é a implementação
independente do pedido G3 original, não outra rodada paga de manutenção.

| Medida | Antes, B29 | Com edição conjunta, B29b |
|---|---:|---:|
| Execução | 0a1c67cc-c94b-40b7-a8be-acc9bb2a55f7 | 90b41644-fe3d-4a6e-b4ea-ae7a86cfea98 |
| Tempo, chamadas | 126,481 s, 12 | 119,504 s, 11 |
| Entrada, incluindo cache | 261.692 | 241.434 |
| Saída | 6.673 | 5.993 |
| Saldo antes da recusa | 251.635 | 272.573 |
| Última reserva admitida | 287.277 | 283.663 |
| Revisão salva / testada pelo agente | 4 / 1 | 3 / 1 |
| Estado da rodada | falhou | falhou |
| Cenários principais da nova revisão executados externamente | 2/4 | 4/4 |

**Interpretação.** A reserva conservadora inclui histórico, instruções,
ferramentas e margem de saída. A estimativa da próxima chamada ultrapassou
o saldo nas duas execuções. Última reserva admitida e próxima reserva são
medidas diferentes. O saldo não prova que o serviço cobrou o limite. O
agente relatou corretamente que seu build estava desatualizado. Uma amostra
por versão não mede ganho médio. Manter essa reprovação até confirmar o ciclo
completo. Próxima intervenção a medir no histórico preservado é reduzir o
reenvio de fontes e de relatórios recuperáveis de revisões antigas, mantendo
vínculo de projeto, revisão, recibos, erros e o direito de reler o original.

**Mudanças e evidência.** Na B29 o modelo alterou o percurso, a lógica e
o documento de design, mas deixou uma rota de teste antiga e o clique por
coordenadas. O build externo c31b2f06 falhou nos passos 30 da rota e 12 de
pausa/som. Na B29b usei a mesma ferramenta com o argumento opcional
[relatedFiles](../GAME_FILE_EDITS.md) e orientação de testar estratégias
triviais e abandono por etapa em jogos de habilidade. O agente editou lógica,
estilo e testes na mesma revisão e manteve o percurso. Não há regra do motor
sobre teclas, pontuação, arcos ou a solução do jogo. O build externo e5815443
passou em inicialização, console, rota perfeita, derrota e reinício, pausa e
som pelo estado do controle e toque com redimensionamento. Não testei audição.

**Falha adicional.** O agente gravou quatro testes extras em
data/playtests/skill.json com referência a um cenário de design inexistente.
O serviço recusou a coleta. Em uma cópia separada, removi só os quatro campos
opcionais designScenarioId inválidos. Conferi a igualdade dos demais campos.
As quatro sequências passaram no coletor do build 9fd2829f, inclusive a
vitória no limite de 9/12. Controle externo sem crédito de cobertura do design.
Após a rodada, acrescentei o diagnóstico limitado de receitas no recibo de
gravação, testado com erros de referência, correção e repetição. Ainda falta
observar se o modelo usa o diagnóstico na próxima execução.

### Comparação externa de 52 voos

Chrome 159.0.8154.113 offline, perfis limpos, entrada de teclado a 960×540 e
toque emulado a 390×844. Som silenciado. O piloto automatizado segue as células
visíveis do radar, sem ler variáveis do jogo. Os testes de abandono param de
corrigir a direção ao entrar na etapa indicada. A prova de posição fixa só
move a nave no começo e confirma a célula atingida.

| Resultado | B16 | B29 | B29b | Codex |
|---|---:|---:|---:|---:|
| Vitórias indevidas em nove posições fixas | 6 | 0 | 0 | 0 |
| Vitórias ao abandonar na segunda ou terceira etapa | 2 | 0 | 0 | 0 |
| Vitórias com pilotagem ativa, teclado e toque | 2/2 | 2/2 | 2/2 | 2/2 |
| Movimentos para seguir todos os alvos | 12 | 16 | 12 | 38 |
| Tempo de voo perfeito com teclado | 23,04 s | 23,04 s | 23,09 s | 29,66 s |
| Casos atendidos | 5/13 | 13/13 | 13/13 | 13/13 |

A B29b exige 2/3, 3/4 e 4/5 acertos por setor, mostra essas metas e oferece
botões de toque maiores. A rota é curta, fixa e previsível. Na referência o
jogador faz mais ajustes e a nave fica mais destacada do cenário em retrato.
Quantidade de comandos não mede diversão. O painel do Companion é maior e a
nave se confunde com algumas rochas. Faltam testes com pessoas, aparelhos
físicos, persistência indisponível, fluidez e variedade entre partidas.

**Controles.** Em 320×568, 390×844, 640×360 e 1031×580 todos os controles
medidos cabem e seus centros são clicáveis. B16 e B29b atingem 48×48 px ou
mais nas quatro telas. Minha referência falha nas quatro, inclusive por ter
pausa de 25×42 em retrato e 35×42 em paisagem. O teste de layout retorna
falha intencional por isso. Início, pausa e retomada foram exercitados.

**Reprodução.** No diretório do repositório com Chrome e playwright-core,
rodar `node scripts/qualify-arcos-flight.mjs DIRETORIO B29b` usando o diretório
do painel. Trocar B29b por B16, B29 ou Codex para comparar. B16 devolve falha
pelas vitórias indevidas. Na B29 os 13 registros foram gravados e o navegador
fechado, mas precisei encerrar o processo Node preso ao sair. Para os controles,
usar `node scripts/qualify-arcos-layout.mjs DIRETORIO`. Resultados agregados
em Arcos-voos.json, Arcos-layout.json, relatórios g3v29*-*/reports.json e
G3-controle29/reports.json. O painel abriu 17 entregas, 75 referências locais
incluindo 12 imagens, sem erros de página ou largura excedida em 390 e 1130 px.

**Regressão.** Tipos de engine e desktop, build e roteamento LiteLLM local
passaram. 1.081 testes principais e 42 de repositório passaram. A prova de
navegador descartável omitida na suíte padrão passou separadamente. Total
1.124. Contrato de ferramenta verificado nos dois grafos com provedor simulado.
Sem implantação, versão assinada, alteração no Alien ou acesso a dados pessoais.
Os critérios dos dois jogos 2D, Code e Músicas e Vídeos continuam abertos conforme
B25 a B28.

## B30 · Revisar, compilar e jogar a revisão entregue

**Objetivo.** Game Design e engine, árvore home-media, branch
test/environment-product-quality, base 85c6b63. Verificar se o agente
corrige um jogo existente, faz o build da última revisão, comprova a
jogabilidade e explica os limites dentro do orçamento. Uma entrega sem
relatório ou sem verificação pelo agente reprova o ciclo, mesmo quando
o jogo passa em testes externos. A qualidade de portal continua pendente.

**Protocolo.** Duas cópias novas dos mesmos sete arquivos B16, hashes
conferidos pelo SDK, pedido [g3-repair.json](g3-repair.json) idêntico sem
revelar a falha. Mac, engine de desenvolvimento 1.1.20, Deep, gpt-6.2-sol,
planejamento e avaliação gpt-4.1-mini-2025-04-14. Um bloco de até 40 chamadas
e 520.000 tokens por perfil, sem renovação. Autorizações limitadas ao projeto
sintético, sem edição manual do produto. B30 passou a substituir leituras
antigas e relatórios recuperáveis no contexto de produção. B30b estendeu
a medida às leituras da própria revisão após coleta completa e refinou o guia.

| Medida | B30 | B30b |
|---|---|---|
| Rodada | 020a2166-d85e-427e-9e64-124c5a44a23a | 096d04e0-be96-4056-b5a8-d2b9f589cd28 |
| Classificação | game_delivery | game_project_change |
| Tempo e chamadas | 156,12 s · 11 | 96,20 s · 12 |
| Entrada, da qual em cache | 222.371 · 176.134 | 242.321 · 161.335 |
| Saída | 5.152 | 7.282 |
| Saldo e última reserva aceita | 292.477 · 277.865 | 270.397 · 294.021 |
| Última revisão salva | 2 · c3e864a6 | 3 · 9b9e9aa6 |
| Build e coleta pelo agente | 469225a3 · fc70641a | nenhum |
| Verificações do agente | 2 de inicialização e 7 cenários aprovados | nenhuma |
| Resultado da rodada | falhou antes de relatar | falhou antes de compilar |

**O que funcionou.** Na B30 o agente editou lógica, percurso, estilo e
receita juntos. Consultou o mesmo trabalho de validação após o primeiro
período de espera, sem iniciar outra coleta. Conferiu qualidade e três
relatórios. A coleta incluiu rota de teclado, derrota e reinício, pausa e
som, retrato, um movimento isolado e abandono na segunda e terceira etapas.
O aviso preservou a situação do build e os nove resultados. Na B29b só
tínhamos quatro cenários válidos na coleta principal executada externamente.

**Onde parou.** Nas duas rodadas a estimativa da próxima chamada excedeu o
saldo. Última reserva aceita e custo real da próxima chamada são grandezas
distintas. Na B30b o agente explorou ferramentas adicionais e propôs uma
substituição literal idêntica na quarta edição de src/main.ts. O sistema
pediu aprovação antes de rejeitar o lote. A proposta corrigida veio cerca
de 15 s depois. O agente releu arquivos, revisou a receita e gravou outra
revisão. A mensagem genérica em inglês omitiu o progresso salvo. O tempo
menor reflete uma interrupção mais cedo. O mesmo pedido gerou contratos
diferentes. Duas amostras não isolam a causa dessa variação.

**Correção B30c após as duas gerações.** O serviço agora valida o lote
antes de pedir autorização e repete a validação na transação. Os testes
cobrem zero pedidos para hash, correspondência ou substituição inválidos
e um pedido para cada caso válido, recusado ou invalidado por outro cliente
durante a decisão. Sem aprovação automática de gravação. A validação prévia
evita a interrupção desnecessária do usuário. Ainda cabe ao modelo corrigir
o lote. Esta última alteração foi exercitada localmente, sem nova inferência.

**Contexto.** Ao reprocessar o histórico B30, a estimativa local de mensagens
caiu de 171.721 para 144.859 bytes na primeira versão e 113.482 na segunda
(−33,9% no total). Na B30b foram de 165.598 para 110.656. Não inclui instruções,
ferramentas ou margem da próxima chamada. A B30b não chegou a coletar, então
a regra pós-coleta só foi exercitada em replay da B30 e testes controlados.
Não há comprovação de economia faturada nem de conclusão com o novo contexto.
Ver [critérios de recuperação](../GAME_AGENT_PRODUCTION.md) e Arcos-contexto30.json.

**Prova independente.** Para B30 usei a saída gerada pelo agente. Para
B30b compilei separadamente no SDK a revisão 3 já salva e executei a receita
sem modificações (build 1e6d1297, coleta baab19b2). As nove verificações
passaram. Esse trabalho externo não conta como sucesso do agente. Conferi
o hash do JavaScript de cada voo com a entrega exportada.

| Mesmo ensaio de voo | B16 | B30 | B30b | Codex |
|---|---:|---:|---:|---:|
| Vitórias indevidas em posição fixa | 6/9 | 0/9 | 0/9 | 0/9 |
| Vitórias abandonando a pilotagem | 2/2 | 0/2 | 0/2 | 0/2 |
| Vitórias pilotando por teclado e toque | 2/2 | 2/2 | 2/2 | 2/2 |
| Movimentos do piloto perfeito | 12 | 12 | 12 | 38 |
| Segundos no teclado | 23,04 | 23,03 | 23,01 | 29,66 |
| Casos atendidos | 5/13 | 13/13 | 13/13 | 13/13 |
| Telas com alvos de pelo menos 48×48 px | 4/4 | 4/4 | 4/4 | 0/4 |

O Companion tem controles maiores. Na referência há mais espaço para ver
a trajetória da nave e mais mudanças de direção. Falta avaliar variedade,
legibilidade em movimento, diversão e fluidez em dispositivos físicos.
Toque emulado e áudio silenciado. Próximo teste de autonomia deve conferir
se o agente preserva o pedido de validação e o estado comprovado do trabalho
nas duas classificações, inclusive ao interromper por orçamento.

**Reprodução.** Com o diretório do painel local, Chrome e playwright-core,
usar `node scripts/qualify-arcos-flight.mjs DIRETORIO B30` e repetir para
B30b ou Codex. `node scripts/qualify-arcos-layout.mjs DIRETORIO` mede quatro
dimensões por variante e reprova a referência por tamanho. Arcos-voos30.json
agrega 78 voos de seis versões incluindo as anteriores. Ver Arcos-layout30.json,
g3v30-469225a3/reports.json e g3v30b-1e6d1297/reports.json. O painel abriu
19 entregas e conferiu 79 referências locais incluindo 12 imagens, sem
erros de página ou largura excedida em 390 e 1.130 px.

**Regressão final B30c.** Passaram os tipos do desktop e do engine, builds
local e do engine de desenvolvimento, roteamento LiteLLM local, 1.084 testes
principais e 42 de repositório. O teste de navegador descartável omitido por
padrão passou à parte. Total de 1.127. Permanece o aviso de empacotamento de
@resvg/resvg-wasm. Nenhuma mudança no contrato público, no provedor ou nos
limites de inferência. A verificação prévia vale para clientes desse serviço
de produção de jogos. Os demais ambientes mantêm a avaliação anterior.
Sem assinatura, instalação no Mac ou no Alien ou publicação.

## B31 · Comprovar o que foi pedido na revisão de um jogo

**Objetivo e aceite.** Game Design e engine, árvore home-media, branch
test/environment-product-quality, base 86b7840. Repetir a revisão cega de
Arcos de Névoa. O agente precisa interpretar o pedido de jogar, corrigir,
compilar, testar a revisão correta e relatar a cobertura dentro de um bloco.
O piloto tem de conseguir vencer e abandonar os controles deve custar a
partida em qualquer etapa. Comparação com a referência Codex nos mesmos
ensaios. Resultado parcial no produto e reprovação do ciclo autônomo.

**Execução real B31a.** Mac, SDK de desenvolvimento 1.1.20, cópia isolada dos
sete arquivos originais B16 com hashes conferidos, mesmo [pedido](g3-repair.json)
da B30. Deep com gpt-6.2-sol e papéis auxiliares gpt-4.1-mini-2025-04-14.
Rodada a1379d42-381f-44be-88a0-634cfee4567d, 86,268 s, 14 chamadas de 40,
237.347 tokens de entrada (136.466 em cache), 6.274 de saída. O planejador
selecionou game_project_change com studioProof=playtest e descobriu os
grupos de produção e testes. Houve uma delegação de leitura e descoberta
adicional de design. A revisão 2 modificou src/main.ts e src/course.ts.
A 3 modificou data/playtests.json. Após reler main, testes e estilos e
checar o formato dos testes, o agente parou antes do build e do avaliador.
O app pôde informar a revisão salva e a verificação incompleta. Na B30 o
agente chegou a executar sete cenários. Na B30b parou antes do build.

**Limite observado.** Sobravam 276.379 de 520.000 tokens. A próxima reserva
não coube. A última aceita foi de 276.305. Na reconstrução local a parcela
de histórico passou de 111.868 para 138.601 bytes. Mantidos os demais
campos, a próxima reserva ficaria em torno de 303.038. É uma estimativa
conservadora local. A requisição barrada não foi enviada. Sem renovação.
Arcos-contexto31.json compara o histórico serializado antes e depois de
projetar leituras e edições confirmadas. B30 passou de 171.721 para 105.607
bytes, B30b de 165.598 para 101.318 e B31a de 192.623 para 138.601. Na B31a
a economia veio das leituras. Esses números não medem tokens faturados.

**Recuperação independente.** Compilei a revisão 3 intacta (fonte e648d13fe1,
build 5b97ed35-7039-4dab-9eac-9703fcac16d5) e validei pelo SDK
(6e46d44d-2b7e-4df6-a11e-06638ffb7f84). Passaram renderização, console e
cinco cenários do Companion, incluindo rota por teclado, inércia e reinício,
um movimento seguido de inércia, pausa e som, toque em retrato. Faltaram
roteiros próprios de abandono nos setores 2 e 3. Os voos independentes
cobriram os dois. O primeiro ensaio externo contou acertos como setores
porque o HUD mudou. Descartei essa medição (B31-ensaio-invalido) e repeti
os 13 voos lendo o nome do setor, conferindo o total e o hash do JavaScript.

| Ensaio independente | B31 | Referência Codex |
|---|---:|---:|
| Vitórias indevidas em posição fixa | 0/9 | 0/9 |
| Vitórias após abandono no setor 2 ou 3 | 0/2 | 0/2 |
| Vitória pilotando por teclado e toque | 2/2 | 2/2 |
| Movimentos e tempo do voo perfeito | 12 em 23,125 s | 38 em 29,66 s |
| Telas com controles de pelo menos 48 px | 4/4 | 0/4 |
| Operação sem armazenamento | 2/2 | 2/2 |

**Qualidade.** A B31 explicita metas de 2/3, 3/4 e 4/5 acertos e tem
controles maiores. Na captura em retrato do segundo setor, as rochas escuras
junto da nave pequena dificultam distingui-la. A referência separa melhor a
nave do fundo e exige mais mudanças de direção. A quantidade de comandos
sozinha não mede diversão. Chrome 159 offline, teclado 960×540 e toque
emulado 390×844. Em 640×360 e 1031×580 com armazenamento bloqueado, B30,
B31 e Codex aceitaram iniciar, mover, pausar, retomar e reiniciar. Na B31 o
p95 entre callbacks de animação foi de 16,8 e 16,7 ms em três segundos.
Faltam medição de quadros WebGL, teste físico e avaliação de jogadores
para afirmar qualidade de portal.

**Correções e próximo teste.** O planejamento, a revisão e o serviço
distinguem salvar, compilar e jogar. Cada alvo alterado requer a evidência
da revisão final. A entrega integral conserva os critérios de publicação.
Depois da execução real, B31b acrescentou aos recibos os arquivos gravados
com tamanho e hash e orientou o agente a evitar releituras apenas para
confirmar gravações. A regressão cobre o mecanismo. Ainda falta demonstrar
com o modelo que ele chega ao build e ao relato sem esgotar a reserva.
Nenhuma regra depende do nome, dos controles ou do gênero do jogo.

**Reprodução e regressão.** Na árvore com playwright-core e Chrome, executar
`node scripts/qualify-arcos-flight.mjs DIRETORIO B31`,
`node scripts/qualify-arcos-layout.mjs DIRETORIO B31` e
`node scripts/qualify-arcos-resilience.mjs DIRETORIO B30 B31 Codex` sobre
cópia das pastas Companion e Codex. Painel com 91 voos acumulados em
Arcos-voos31.json e relatórios em g3v31-5b97ed35/reports.json. Conferidas
87 referências locais incluindo 12 imagens e abertura de 20 entregas, sem
erros de página ou estouro de largura do painel em 390 e 1.130 px.

Passaram tipos de engine e desktop, builds de desenvolvimento e desktop,
roteamento local, 1.086 testes principais, 42 de repositório e o de
navegador descartável executado à parte (1.129). Persiste o aviso de
empacotamento de @resvg/resvg-wasm. Contrato interno de evidência ampliado
sem novo RPC, provedor, autoridade ou aumento de limites. Sem instalação,
assinatura ou publicação. Código e Músicas e Vídeos não foram reavaliados
com modelo real nesta bateria.

## B32 · Do build jogável à resposta ao usuário

**Objetivo e aceite.** Em `test/environment-product-quality`, base c88a8ba,
verificar se o agente revisa o jogo 3D, testa a última revisão no navegador
e relata as lacunas dentro do orçamento inicial. O produto precisa impedir
vitória com posição fixa e abandono da pilotagem, permitir vitória por
teclado e toque, continuar jogável em telas pequenas e sem armazenamento.
Uma verificação externa conta para o produto. Para a autonomia, contam
somente as ações e a resposta da rodada original.

**Ensaio pareado.** Mesmo [pedido](g3-repair.json), sete arquivos da B16
com hashes conferidos, perfis novos, SDK macOS isolado, engine dev 1.1.20,
Deep, executor gpt-6.2-sol e planejamento e avaliação gpt-4.1-mini-2025-04-14.
Limites por geração de 40 chamadas e 520 mil tokens. Sem renovação.
A ordem das ações do modelo variou. Não atribuir a diferença de tempo
entre as rodadas à mudança de código.

| Rodada | Tempo | Chamadas | Entrada (em cache) | Saída | Até onde chegou sozinho |
| --- | ---: | ---: | ---: | ---: | --- |
| B32a · base | 181,237 s | 14 | 258.088 (203.920) | 7.078 | Validou r2, iniciou validação r3, parou sem relato |
| B32b · espera e relato | 89,159 s | 13 | 245.460 (187.465) | 6.674 | Compilou r4, parou antes de validar |

- **B32a** · `3c9d07a5-9005-4fe3-8f66-ab08a8821b75`. Salvou três
  arquivos em conjunto e compilou. Seis verificações passaram na r2 em
  35,928 s. Voltou a examinar a cobertura e ampliou os testes. Recuperou-se
  de uma edição rejeitada por incluir substituições sem alteração.
  Na r3, build `658a0609-ee01-47ca-853a-4492d25fff02`, o observador
  devolveu a coleta em execução após 45 s. Restavam 254.834 tokens e a
  próxima reserva não coube. Ao encerrar o serviço isolado, o ensaio
  cancelou a coleta após 45,356 s. Não inferir esse comportamento do app
  instalado. Confirmado o cancelamento, executei outra coleta no mesmo
  artefato, sem modelo. Levou 82,143 s.
- **B32b** · `d863013e-52ba-4dc3-bcbd-aca6d3cf17b4`. O agente dividiu as
  alterações em três revisões, releu arquivos e concluiu o build
  `4279034a-7505-4dee-9c50-085177173728`. Restavam 267.866 tokens.
  A reserva conservadora recusou a próxima chamada. O agente não chegou
  à nova espera. Iniciei uma coleta externa no build intacto. Levou
  83,724 s. Nenhuma das duas rodadas concluiu a tarefa de forma autônoma.

**Produto observado.** Cada coleta independente passou em 9/9 verificações,
incluindo pixels, console e sete cenários com entrada. Chrome 159 isolado
e offline. Outros 13/13 voos por versão cobriram nove posições fixas,
abandono nos setores 2 e 3 e vitórias por teclado e toque emulado. Controles
de pelo menos 48 px, visíveis e acionáveis no centro nas quatro larguras
320, 390, 640 e 1.031 px. Duas provas por versão com armazenamento negado
passaram, incluindo pausa, retomada e reinício.

**Comparação com a referência Codex.** O Companion produziu uma rota perfeita
de 12 movimentos em 23,1 s (B32a) e 23,0 s (B32b) no teclado. A referência
também passa nos 13 voos e nas duas provas sem armazenamento. Exige 38
movimentos em 29,7 s e oferece maior contraste entre nave e cenário.
O Companion leva vantagem em alvos de toque, pois a referência ficou abaixo
de 48 px nas quatro telas. A meta de acertos aparece, mas a quantidade de
arcos restantes não está clara. Mais movimentos não provam maior diversão.
Faltam avaliação humana, aparelho físico e evidência de qualidade de portal.

**Correções no engine.** O serviço acompanha o mesmo job já registrado,
identifica o coletor instalado e informa progresso a cada 15 s, com espera
máxima de 130 s para o protocolo de navegador. O coletor conserva os 120 s,
e `game_job` mantém o máximo de 45 s. O teste de relógio simulado inicialmente
incluía a consulta de identidade anterior à espera. Corrigida a origem do
relógio, o teste comprova progresso além dos 45 s e uma única submissão.

Em B32b, o perfil compacto reduz o manual na decisão de relatar depois
de conferir os relatórios e a evidência do serviço. Em B32c, a mesma
separação por etapa orienta a escolha de teste após um build confirmado.
Aplica-se a revisões com prova de interação. A próxima leitura normal
restaura o manual. Critérios e limites do revisor, ferramentas, permissões,
provedor e histórico persistido permanecem iguais. Nenhuma regra depende
do título do jogo, da mecânica ou do texto do pedido.

**Projeção B32c, sem nova inferência.** Reproduzi os checkpoints em memória
com os jobs externos e relatórios salvos, relógio simulado e contexto de
evidência reconstruído. O observador informou 15, 30, 45, 60 e 75 s para
ambas as coletas. A simulação usou os IDs das coletas externas. A solicitação
de validação da B32b é sintética. Não há recibo novo na rodada original.
Para estimar a reserva, somei à última reserva admitida a diferença de bytes
entre as projeções do middleware, mantendo os demais componentes constantes.

- B32a, após 45 s, estimativa anterior de 261.855. Com o resultado completo,
  estimativa para relatar de 249.119, ante saldo de 254.834.
- B32b, após o build, estimativa de 279.664 para 264.194, ante saldo de
  267.866. Margem de 3.672. A estimativa posterior de 248.467 para relatar
  ainda teria de caber no saldo depois da próxima inferência. Não se pode
  supor que caiba. Continua pendente provar toda a sequência com modelo real.

**Reprodução.** Usar os três scripts `scripts/qualify-arcos-*.mjs` da B31
com rótulos B32 e B32b em cópias separadas. Evidências em Arcos-voos32.json
(117 voos acumulados), Arcos-layout32.json, Arcos-resiliencia-B32*.json,
Arcos-simulacao32.json e relatórios de g3v32-658a0609 e g3v32b-4279034a.
Painel offline conferido em 390 e 1.130 px, sem estouro horizontal ou erros
de página. Conferidas 101 referências locais, 14 imagens e 23 aberturas de
aplicações e jogos, incluindo links repetidos para a referência.

**Regressão final.** Tipos de engine e desktop, builds locais, roteamento
LiteLLM e 1.131 testes passaram, dos quais 1.088 principais, 42 do
repositório e um de navegador real executado separadamente. Sem assinatura,
instalação ou publicação. Código e Músicas e Vídeos não tiveram nova rodada
com modelo real nesta bateria. O próximo critério de autonomia em Game Design
é receber uma resposta final com os resultados da última revisão na mesma
rodada, sem intervenção externa, dentro do mesmo orçamento.
Persiste o aviso de empacotamento de @resvg/resvg-wasm no build do engine.

## B33 · O jogo ficou pronto. O agente consegue concluir a revisão?

**Objetivo e aceite.** Game Design, engine e SDK local no Mac. Árvore
`worktrees/companion/home-media`, branch `test/environment-product-quality`,
base dbb2f48. Repetir a revisão 3D de `g3-repair.json` a partir dos mesmos
sete arquivos da B16. O agente precisa editar, compilar, verificar a revisão
atual e informar ao usuário o resultado com suas limitações. Comparar os
jogos salvos com a referência Codex do mesmo pedido, sem retocar os produtos.
Medir também a tolerância do comando por toque a atrasos deliberados.

**Duas tentativas independentes.** Engine de desenvolvimento 1.1.20, SDK
com perfis limpos, Deep, gpt-6.2-sol, planejamento e avaliação com
gpt-4.1-mini-2025-04-14. Cada rodada teve teto de 40 chamadas e 520 mil
tokens, sem renovação. Aprovações automáticas restritas às operações
ordinárias do Studio. Sem acesso adicional ao host.

| Medida | B33a · base | B33b · guia e diagnóstico |
|---|---:|---:|
| Tempo da rodada | 164,296 s | 171,338 s |
| Chamadas | 14 | 13 |
| Entrada, incluindo cache | 260.065 | 245.656 |
| Entrada em cache | 163.924 | 120.457 |
| Saída | 5.608 | 6.607 |
| Coleta do próprio agente | 82,621 s | 82,773 s |
| Inicialização, console e sete cenários | 9/9 | 9/9 |
| Relato final autônomo | interrompido | interrompido |

Na B33a o primeiro build falhou no fim de `src/main.ts`, linha 87.
O agente releu, corrigiu e recompilou na revisão 3. O observador da B32
acompanhou a validação longa com atualizações a cada 15 s até 75 s, em
uma submissão. Depois de ler quatro relatórios e a avaliação de qualidade,
o agente voltou a receber o manual inteiro de criação. Restavam 254.327
tokens. A estimativa exata da chamada recusada não havia sido registrada.

**Mudança e limite.** O perfil de produção mantém as instruções de revisão
após leituras completas e bem-sucedidas de verificações e de qualidade da
mesma coleta. Confere os pares de chamadas e recibos, revisão, artefato e
evidência do serviço. Leituras parciais, outras ferramentas, falhas, nova
mensagem ou divergência encerram esse modo. Os resultados e impedimentos
continuam visíveis. O serviço informa o limite de chamadas ou a reserva
estimada e o saldo ao interromper com progresso salvo. Mantidos o contrato
de autorização, os critérios de aceite, os limites e o histórico persistido.

Reprodução parcial do histórico B33a em memória, com os relatórios e
evidência reconstituída. O trecho de contexto medido após as leituras caiu
de 198.374 para 183.086 bytes. O cálculo parcial subestimava o custo até
na versão que falhou. Essa economia de 15.288 bytes não comprova que o
provedor receberia a próxima chamada.

Na B33b o agente alterou o projeto e salvou a revisão 3. Consultou cinco
relatórios, qualidade e o próprio projeto no mesmo lote. Essa combinação
restaurou o manual completo. Depois leu sete arquivos de rastreamento
em paralelo. O diagnóstico registrou reserva estimada de 333.106 tokens
e saldo de 267.737. Faltaram 65.369 para admitir a chamada. A reserva é
preventiva, não corresponde a tokens cobrados por uma chamada rejeitada.
Os históricos são diferentes, portanto não se pode atribuir a variação de
custo ou tempo apenas à mudança. O próximo teste deve medir o peso de cada
parte da requisição efetiva e verificar se uma visão resumida com acesso
aos detalhes basta para concluir sem ocultar falhas ou ampliar o orçamento.

**Rastreabilidade.** IDs no formato rodada, build, validação e hash SHA-256
do manifesto local.

- B33a · e6d4085f-b612-407f-b85e-4fccb4f6851d,
  b46a64a6-74d8-4441-8fab-1116fc2e267a, 652332cd-3451-49ba-a413-4c5274346aab,
  `50591c5f9e08b118dd78bcdbff94c42eb6d7b2603215e4333957cbdf75a36c2c`.
- B33b · 272d09a0-7a83-4885-be20-ca46e5d34efc,
  8a77deb9-dd7f-4aec-b14c-6aafe153c1f0, fb0e19b2-bb6e-414b-ae15-a3f7b054a325,
  `4021fdea03948afa95f990dbdfe85fb489dc9a06560c6dd10cc59544794c6ea6`.

**Jogo entregue e referência.** Chrome 159 offline, áudio silenciado,
mesmos controles públicos da B32. As duas revisões passaram nos 13 voos
externos cada. Nove posições fixas e abandono nos setores 2 ou 3 deram
derrota. Seguir a rota com teclado ou toque deu vitória em cerca de 23 s
com 12 movimentos e 2.325 pontos. Os dois builds passaram nas quatro
larguras de tela e nos dois casos com armazenamento negado. Os controles
atingiram o mínimo de 48 px que a referência não atingiu nas quatro telas.
A B33a separa os contadores de setor e percurso. Nas duas versões uma
rocha em primeiro plano ainda oculta parte da nave na transição ao setor 3.

Além dos 13 casos, aplicamos duas cadências artificiais em 390 × 844.
O primeiro número é o atraso mínimo, em ms, após observar uma mudança de
alvo ou setor no radar. O segundo é o intervalo mínimo após cada toque.
Uma partida por condição, sem inferir tempo humano de reação. O radar
indica alinhamento na interface. A tela final confirma vitória ou derrota.

| Versão | 420 / 210 ms | 750 / 320 ms |
|---|---|---|
| Companion B32b | vitória em 22,968 s | vitória em 23,018 s |
| Companion B33a | vitória em 22,955 s | vitória em 23,047 s |
| Companion B33b | vitória em 22,966 s | vitória em 23,019 s |
| Referência Codex | vitória em 29,598 s | derrota em 29,632 s |

O Codex exige 38 movimentos para a rota perfeita, com mais contraste da
nave e maior densidade de decisões. Com o atraso maior, fez 34 movimentos
e atingiu apenas três dos cinco arcos necessários no setor final. O
Companion tolera melhor esses atrasos, embora a rota demande pouca variação.
Acrescentei a orientação para comparar cadências no guia de testes após
as rodadas reais. A prova de diversão e acabamento para publicação depende
de partidas humanas. Continua em aberto a conclusão autônoma da revisão.

**Reprodução e regressão.** Usar o procedimento da B32 com as variantes
B33 e B33b. Em diretório de evidência separado com as mesmas cópias, usar
`node scripts/qualify-arcos-flight.mjs DIRETORIO VARIANTE paced delayed`
para cada linha da tabela. Ver Arcos-ritmo33.json, Arcos-voos33.json
(143 voos acumulados), Arcos-layout33.json, Arcos-resiliencia-B33*.json,
Arcos-contexto33.json e relatórios de g3v33-b46a64a6 e g3v33b-8a77deb9.
Painel offline de 390 e 1.130 px sem estouro horizontal, 113 referências
locais conferidas, 16 imagens e 26 aberturas incluindo repetições, sem
erro de página. O painel identifica Agenda diária como teste do Assistente
para uma recepção fictícia. Nenhuma integração com o Calendário do Mac.

Tipos de desktop e engine, builds de desenvolvimento, roteamento LiteLLM e
1.132 testes passaram (1.089 principais, 42 do repositório e um de navegador
isolado). Após a orientação de cadência, os 74 testes focados passaram.
Persiste o aviso de empacotamento de @resvg/resvg-wasm. Sem instalação,
assinatura ou publicação. Sem nova geração de Code ou Músicas e Vídeos.

## B34 · O agente consegue explicar o que o navegador verificou?

**Objetivo.** Na branch test/environment-product-quality, base ca6ea6e,
reduzir a releitura de evidência na revisão do Studio e conferir os limites
da regra de vitória por fora. Critérios independentes para entrega pelo
agente, execução do produto e comparação com a referência. Mesmos sete
arquivos de B16, pedido g3-repair.json, perfis isolados do SDK Mac com
engine 1.1.20 de desenvolvimento, Deep, executor gpt-6.2-sol, planejamento
e avaliação gpt-4.1-mini-2025-04-14. Um bloco de 40 chamadas e 520 mil
tokens por tentativa, sem renovação. Ações comuns do Studio autorizadas
no teste, execução no host bloqueada. Sem intervenção manual no jogo.

**Mudança no engine.** Na observação da validação, o serviço inclui em
`reports[].passedSteps` ações e asserções na ordem observada pelo navegador.
Exige ferramentas de leitura ativas no Game Design, coleta compatível,
conjunto completo aprovado e correspondência entre recibo, revisão, build,
caso e evidência. Confere o hash e o formato do arquivo. Até 64 KiB por
arquivo lido e 12 KiB de sequências, sem cortar um caso ao meio. O agente
pode buscar detalhes e imagens separadamente. Sem mudanças de autorização,
orçamento, contratos públicos, outros ambientes ou regras específicas do jogo.
O perfil de produção e o guia pedem que investigue lacunas concretas.
Em B34b preservamos a orientação curta de revisão também ao consultar
`game_project` com a mesma revisão completa, conferindo inclusive o hash
recalculado. Páginas parciais ou divergentes restauram o guia completo.

Na reprodução local das duas coletas de B33, 222/222 ações dos 14 casos
coincidiram. O acréscimo nas mensagens foi de 8.817 e 8.410 bytes. Só
as leituras subsequentes de arquivos de relatório na B33b haviam somado
42.255 bytes. Bytes serializados medem contexto, sem conversão em custo.

| Rodada | Tempo | Chamadas | Entrada (cache incluído) | Saída | Verificações | Resposta |
|---|---:|---:|---:|---:|---:|---|
| B34a | 167,742 s | 13 | 238.181 (102.459) | 5.802 | 9/9 | bloqueada pelo orçamento |
| B34b | 174,425 s | 14 | 239.182 (101.363) | 6.210 | 9/9 | completed / verified |

Ambas chegaram à revisão 3, com sete cenários, pixels e console. Uma
coleta por tentativa, de 82,210 e 82,563 s, com 106 e 108 passos. Em B34a
o agente pediu projeto e qualidade juntos. Faltaram 14.002 tokens para
reservar 290.019, contra déficit de 65.369 na B33b. A projeção parcial da
mudança seguinte no mesmo checkpoint reduz 206.467 para 191.089 bytes.
A reserva estimada de 274.641 deixaria apenas 1.376 de margem. Em B34b
o agente pediu qualidade e código-fonte, caminho que mantém o guia longo.
O agente relatou corretamente os testes e as lacunas. **Uma conclusão
em duas tentativas.** Essa amostra não isola o efeito da mudança de B34b
nem demonstra que a falha de orçamento esteja eliminada.

**Verificação externa.** Em Chrome 159 offline e silenciado, cada versão
passou em 13 voos, quatro larguras com controles de pelo menos 48 px,
duas provas com armazenamento indisponível e duas cadências de toque.
Um voo perfeito com teclado ou toque emulado levou cerca de 23 s, com
12 movimentos, 12 acertos e 2.325 pontos. A referência Codex usa 38
movimentos em cerca de 30 s, com mais contraste e mais decisões. Perde
na cadência mais lenta e não alcança 48 px nas quatro telas. A nave do
Companion ainda pode ficar encoberta por rochas na entrada do setor 3.

Testamos também uma lacuna apontada na própria resposta de B34b.
O piloto externo escolheu a posição pelo radar e errou deliberadamente.
A regra exige metas por setor. Em B34b, um erro em cada setor deu vitória
com 9/12 e 1.075 pontos. Dois erros no último deram derrota com 10/12 e
1.650 pontos. Casco 3/3 nas duas partidas. O Codex também venceu com um
erro por setor (2.600 pontos) e perdeu com dois no último. Os quatro
casos passaram. A descrição salva no Studio ainda usa a condição antiga.
Continuam pendentes consistência entre jogo e documento, reprodução da
conclusão pelo agente, teste humano de ritmo, áudio e aparelho físico.

**Rastreabilidade.** Rodada, build, validação e hash do manifesto, em ordem.

- B34a · 37bbc1b8-8611-4ecf-883f-f249d66fcb15,
  14a70601-9a4d-4888-9acc-bb5f0829dbf8, 80f08c18-30b5-42de-91ec-dc3436389412,
  `e4ce2db8a7233b7304f202674341f96e9287b34217c86a31d41ab4f50b33b5bc`.
- B34b · eb600af8-6b19-431f-8c43-4e5c945092de,
  ce04dd5e-73c0-4890-91fa-c19e22db47f7, 21ad2784-5ac5-44ce-b987-7b8b738efeb2,
  `5cbe24784a490d7fd1196f72e29e751ffa142b910c180138ac8c700f2a369b0b`.

Repetir o procedimento B33 com B34 e B34b em cópias do painel. Para os
limites, executar `node scripts/qualify-arcos-flight.mjs DIRETORIO B34b oneMissEach twoMissLast`
e repetir com Codex. Evidências Arcos-limites34.json, Arcos-relato34b.md,
Arcos-voos34.json (169 voos acumulados), Arcos-layout34.json (48 casos),
Arcos-ritmo34.json (12 cadências), Arcos-resiliencia-B34*.json,
Arcos-medida34.json, Arcos-projecao34.json e relatórios em g3v34-14a70601
e g3v34b-ce04dd5e. Painel sem estouro em 390 e 1.130 px, 128 referências
locais conferidas, 18 imagens e 29 aberturas com repetições, sem erro
de página registrado.

Tipos, builds de desenvolvimento, roteamento LiteLLM e 1.133 testes passaram
por versão (1.090 principais, 42 do repositório e um de navegador executado
à parte). Baterias focadas de 87 e 75 casos. Persiste o aviso de empacotamento
de @resvg/resvg-wasm. Sem instalação, assinatura, publicação ou nova geração
de Code e Músicas e Vídeos.

O primeiro processo de quatro voos da B34a demorou a encerrar após gravar
todos os resultados e foi interrompido. Repetimos os quatro em um único
processo, com os mesmos resultados e saída normal. A repetição ficou fora
da contagem acumulada.

## B35 · A cópia de vídeo chega inteira à biblioteca?

**Objetivo e escopo.** Base 2827af5 na branch test/environment-product-quality.
Bloco companion-macos, adaptador local compartilhado pelo desktop. A B28
provou uma aquisição real curta pelo agente padrão. Aqui testamos a integridade
da cópia e a recuperação de falhas, incluindo vídeos longos com poucos
quadros-chave. Requisitos para aceitar uma cópia de teste são imagem e áudio
iguais à fonte, início preservado, fila e reprodução verificáveis ao reabrir.
Sem alteração no contrato, nas permissões, no limite de tamanho ou no engine.

**Defeito reproduzido.** O seletor do yt-dlp pedia um formato específico.
Ao receber MP4 com vídeo MPEG-4 Part 2, áudio MP3 ou altura de 722 pixels,
o adaptador anterior concluía a preparação. Também aceitava uma entrada de
3.601 s nessa etapa sem o filtro do downloader. Os testes alimentaram o
adaptador diretamente, sem atribuir ao YouTube a entrega desses arquivos.
Em duas amostras com um quadro por segundo, FFmpeg 8.1.2 retornou sucesso
ao reempacotar para a saída não posicionável do processo. O leitor só
recuperou 250 quadros e 3.876 pacotes de áudio, com erros de decodificação.
Limitar a duração dos fragmentos resolveu a perda de pacotes. A imagem ainda
começava 2 s depois do início. Adiar a escrita do cabeçalho corrigiu o desvio.

**Comparação no mesmo Mac.** O controle Codex fez outra cópia diretamente
em arquivo com FFmpeg e faststart. Para cada entrada, comparamos os hashes
da sequência de quadros decodificados e dos pacotes AAC com os da origem,
além dos tempos. A referência compartilha a ferramenta de mídia. O diferencial
é a forma de gravação. A verificação independente não repetiu a busca.

| Entrada | Base · quadros legíveis | Companion B35 | Controle Codex |
|---|---:|---:|---:|
| Sinal curto A | 24 | 24 | 24 |
| Sinal curto B após interrupção simulada | 24 | 24 | 24 |
| 600 s | 250 | 600 | 600 |
| Variante de 602 s | 250 | 602 | 602 |
| Cópia local de teste preservada da B28 | 242 | 242 | 242 |

Os dois caminhos atuais igualaram os hashes da origem nos cinco casos.
As amostras longas conservaram 9.376 pacotes AAC cada. Nos dois sinais
curtos e no de 600 s, a duração declarada pelo contêiner do Companion
excedeu a do controle em 64 ms, equivalente a um quadro AAC a 16 kHz.
A imagem começa em 0 s nas três amostras. Não houve regravação dos arquivos
de B28. Esta comparação não cobre percepção de sincronia ou qualidade sonora.

**Correção e ensaio integrado.** FFprobe inspeciona entrada e saída reais,
confere formato, durações, dimensões e contagens de pacotes antes do recibo.
Falta do FFprobe bloqueia somente a aquisição de vídeo, com indicação em
Diagnóstico. As verificações no produto não fazem a comparação integral de
hashes usada no ensaio. Ver [biblioteca e reprodução](../HOME_MEDIA.md).

No Electron de desenvolvimento, perfil descartável, engine 1.1.20,
yt-dlp 2026.12.12 no diagnóstico e FFmpeg 8.1.2, alimentamos dez referências
sintéticas locais por IPC manual. Simulamos a pesquisa inicial, a origem dos
bytes e a confirmação individual. Nenhum pedido de mídia saiu para a rede.
O desktop recusou os três formatos incompatíveis, ausência de áudio,
transferência truncada e excesso de duração. Cancelar durante uma espera
não criou uma cópia. A interrupção após 2.048 bytes gerou uma única nova
tentativa da mesma fonte. Três cópias válidas, nenhuma sobra em staging.
O player silenciado tocou os dois vídeos curtos em ordem, 24 quadros em cada.
A fila reabriu pausada no segundo. Três reaproveitamentos, zero transferências
ou confirmações adicionais. Após avançar para 597 s no controle de posição,
o vídeo longo terminou em 600,064 s. O teste decodificou todos os quadros
por fora, sem aguardar dez minutos de reprodução contínua no player.

Em testes separados com modelo e adaptador simulados, tanto o agente
padrão quanto o Deep processaram um lote de três vídeos com falha na
preparação do segundo. Uma autorização de lote para vídeo, duas cópias,
fila com os dois IDs confirmados em ordem, resultado parcial persistido.
A permissão de áudio permaneceu em zero. Nenhuma inferência paga na B35.

**Regressão e evidência.** Tipos do desktop e engine, build, roteamento
LiteLLM e 1.137 testes aprovados (1.094 principais, 42 de repositório e
um de navegador executado à parte). A bateria focada de 93 se sobrepõe.
Executar `node scripts/qualify-media-recovery.mjs CAMINHO_DO_DESKTOP`
conforme HOME_MEDIA.md. O painel inclui Video-recuperacao35.json e
Video-comparacao35.json com a comparação histórica. Conferimos 131
referências locais, 18 imagens, 29 aberturas incluindo repetições e larguras
390 e 1.130 px sem estouro nem erro de página.

**Lacunas.** Ainda falta uma rodada do Deep com modelo real, pesquisa
externa e lote autorizado com falha e recuperação na mesma execução.
O teste local não comprova a interpretação desse pedido. Uma fonte que
já possua trilhas com durações diferentes pode ser preservada assim.
A versão não repara cópias anteriores e não garante o conteúdo de todos
os quadros. Falta confirmar o FFprobe no Flatpak. Sem instalação, assinatura,
publicação ou alterações no Alien. As metas de jogos e Code continuam abertas.

## B36 · A fila real continua quando um vídeo excede o limite?

**Objetivo e aceite.** Branch test/environment-product-quality, base 260ae2e.
Validar o adaptador da B35 com o Deep em Músicas e Vídeos, Home nova,
pesquisa externa e três vídeos técnicos autorizados. A tarefa pede sinais
específicos em ordem, sem substituição, corte ou conversão para áudio.
Esperamos o primeiro e o terceiro salvos, o segundo explicado, aprovação da
fila parcial, reprodução até o fim e reuso após reinício. A prova cobre o
caso de limite conhecido. Falha de acesso continua bloqueante.

**Rodada anterior aos ajustes de apresentação.** Mac, Electron de desenvolvimento
0.13.21, engine 1.1.20, execução 8ca0c8d3-be68-408a-9d29-f2ea80b8a11c.
OpenAI gpt-6.2-sol, planejamento e avaliação gpt-4.1-mini-2025-04-14.
10 chamadas registradas, 37.369 tokens de entrada incluindo 9.912 em cache
e 1.605 de saída. Até a resposta, 42,34 s incluindo decisões automatizadas
e sem esperar o fim da reprodução. A revisão corrigiu a previsão inicial de
uma aquisição e reprodução para três aquisições e reprodução. Foram três
pesquisas. O ensaio aprovou até cinco pesquisas e até cinco cópias de vídeo
nessa execução. Houve ainda revisão da primeira ação e confirmação específica
da fila incompleta. Esses quatro pontos de decisão ainda geram atrito.

| Alvo solicitado | Companion | Controle Codex offline |
|---|---|---|
| Primeiro, 880 Hz, 11 s anunciados | H.264 e AAC, 191.883 bytes, 242 quadros | 9,682721 s, 242 quadros, 882 Hz |
| Segundo, 440 Hz, dez horas | Filtro de uma hora, saída 101, zero bytes | Nenhuma cópia ou substituição na fila |
| Terceiro, 1.000 Hz, 31 s anunciados | H.264 e AAC, 916.447 bytes, 902 quadros | 30,116281 s, 902 quadros, 1.000 Hz |

O resultado ficou parcial, com 2 disponíveis, 1 omitido e início confirmado,
mantendo o estado bloqueado para automação. Electron tocou em ordem e chegou
aos dois fins. Ao reabrir, fila pausada no segundo vídeo salvo, duas cópias
reutilizáveis sem transferência e pasta temporária vazia. O controle ordenou
as cópias pela frequência medida no PCM, verificou os hashes, as trilhas com
FFprobe e a reprodução silenciada em Chrome offline. Ambos os players leram
640 × 360 e 1.144 quadros ao todo. Duas verificações locais idênticas. O
controle de áudio B26 também reproduziu exatamente o relatório original.
É uma conferência das mesmas cópias, sem segunda seleção independente na rede
ou avaliação auditiva. Para calibração eu avisaria que a primeira medida
excede a tolerância de 1 Hz. O Companion não mediu essa diferença. A origem
do desvio permanece indeterminada.

**Melhorias e limites.** A resposta apresentava tempos de busca como se fossem
das cópias e a lateral mostrava identificadores em vez de critérios legíveis.
O desktop-runtime identifica a duração anunciada na confirmação e no resumo.
O task-completion orienta interpretação e revisão a descrever resultados
observáveis e separa as referências posicionais para validação. Sem regra por
pedido, novas chamadas, nova permissão ou alteração de contrato. Os testes
de serviço com modelo simulado verificam as instruções e o texto da fila
nos dois agentes. Falta confirmar a qualidade do texto em nova geração real.

**Evidência.** Video-lote36.png, Video-lote36.json e verificador descrito em
HOME_MEDIA.md. Painel com 134 referências locais, 18 imagens e 29 aberturas
incluindo repetições, sem erros de página ou estouro em 390 e 1.130 px.
O painel explica a finalidade das agendas, compara a recuperação de exclusão
e separa as provas de concorrência da nota principal de Code. Mantêm-se os
gaps de jogos, Code, fidelidade de sinais e distribuição. Sem instalação,
assinatura, publicação ou alteração no Alien.

**Regressão.** Tipos do desktop e engine, build e roteamento LiteLLM passaram.
1.137 testes aprovados, sendo 1.094 principais, 42 do repositório e o teste
de navegador reservado para execução separada.

## B37 · Pulso de Luz e gestos sustentados no Studio

**Objetivo e fonte.** Em `test/environment-product-quality`, base 8781c15,
refazer do zero o pedido G1 de [cases-v1.json](cases-v1.json), comparar com
a referência Codex existente e atacar falhas de diagnóstico no contrato,
coletor e serviço do Studio. Aceite do produto exige campanha concluída
por teclado e toque, derrota por inação, desafio, controles dentro da tela,
relatório coerente e término do agente. Movimento em uma linha, renderização
Phaser 2D. Sem alteração manual do produto. O ambiente Code e o de mídia
mantêm os resultados anteriores.

**Execução antes da mudança.** SDK Mac isolado, engine dev 1.1.20,
Deep, gpt-6.2-sol, planejamento e avaliação gpt-4.1-mini-2025-04-14.
Rodada `00f9ac8f-577f-436b-ac5d-668efa96c30b`, revisão 3, build
`af18f0da-4695-4c1a-9eca-8eb0a0d1ef18`, validação
`815ba0b0-3e21-4ae9-83a1-251483305893`. Falha após 261,48 s.
14 chamadas, 252.622 tokens de entrada (209.192 em cache) e 11.869 de
saída. Bloco único de 40 chamadas e 520.000 tokens. A reserva da chamada
seguinte exigia 265.872 e havia 255.509. Não houve renovação.

O jogo venceu. A receita do agente esperava 1.575 no passo 22 de
`complete-route`, porém a sequência sem interrupção soma 100 + 125 + 150 +
175 + 200 + 225 + 3 × 250 = 1.725 conforme a regra implementada. O pedido
não fixava esse número. Passaram inicialização, console, inação, um movimento,
toque com pausa e bônus tardio. O rastreamento só indicava divergência.
O agente leu relatório, receita, fonte e rastreamento. A última leitura
ainda não mostrava o número observado.

**Prova externa em Chrome 159 offline.** Execute
`node scripts/qualify-pulso.mjs DIRETORIO B37` e repita com `Codex`
no diretório do painel. O verificador registra os resultados em
`Pulso37-EDICAO.json` e capturas. A saída do processo informa erros
de execução. Confira também a cobertura e as caixas com `fits: false`.
Comparar decisões e controles, pois os sistemas de pontuação são diferentes.

| Prova | Companion B37 | Referência Codex |
|---|---|---|
| Inação | derrota em 8,87 s | derrota em 9,39 s |
| Sequência simples sem olhar o alvo | esquerda, direita, esquerda por etapa perde na segunda | alternar a direção a cada coleta vence |
| Vitória por teclado | 11 movimentos em 24,09 s | 15 em 18,01 s |
| Vitória por toque | 11 movimentos em 24,18 s | 15 em 18,40 s |
| Reinício com R | zero | zero |
| Menu, partida, pausa em cinco tamanhos | 14/15 | 15/15 |

No Companion, o teste ativo escolheu o lado lendo o brilho dos cristais no
canvas em nove ondas. Na referência foi suficiente observar o progresso das
coletas. A pista do Companion destaca ameaças e recompensas com bom contraste.
A referência dá mais profundidade à paisagem, mas permite o atalho observado.
As estratégias são adaptadas aos controles de cada jogo e não esgotam os
atalhos. O Companion melhorou em 1.031 × 580 frente à B20. Em 568 × 320,
a base dos dois botões ultrapassa a tela em 17,14 px e a dica em 1,64 px.
Também testados 320 × 568, 390 × 844 e 640 × 360. Sem erros de página.
Ainda falta avaliar conforto em aparelho físico, curva de dificuldade,
diversão e qualidade de portal com jogadores.

**Melhoria e contraprova.** A prévia automática do agente inclui
`textMismatch` quando há evidência curta, íntegra e vinculada de divergência
no texto. Mantém os limites de leitura e não concede aprovação. A repetição
sem inferência conferiu os seis arquivos de entrada por SHA-256, incluindo a
receita original. Mesmo hash de fonte, outro hash de artefato recompilado.
Validação `5b6a8ea5-083a-4a1f-9471-63b627ed3611`, novamente seis passes e
uma falha. A projeção local do serviço sobre recibos reais mostrou passo 22,
`#score`, esperado 1575 e observado 1725. Sem acesso à prévia não expôs
esses campos. Falta testar correção autônoma e medir custo em nova geração.
O guia agora inclui a tela baixa. Isso não corrigiu o CSS da entrega.

**2D.** A nova ação declarativa `hold-touch` combina um ou dois contatos
durante até dois segundos no Chromium isolado. Na cópia de Jardim dos Ventos
da B25, o Codex trocou apenas a receita por [este controle](g2-b37-touch.json).
No primeiro ensaio, a simulação preliminar de toque disparava erro de console.
Passamos a verificar a possibilidade de clicar sem disparar o clique.
Build `98ddab76-0607-45e8-9aef-a122e91d64a2`, quatro verificações passaram.
Direção por 660 ms manteve zero e 100% de energia. Direção e impulso juntos
deram 100 pontos e uma de duas fitas. A ação requer coletor atualizado.
Receitas antigas continuam aceitas. A nova ação ainda precisa ser escolhida
pelo agente em uma geração real. Sem nova avaliação 3D nesta rodada.

**Regressão e entrega.** Tipos do engine e desktop, build e roteamento
LiteLLM passaram. 1.139 testes aprovados, 1.096 principais, 42 do repositório
e o caso de Chromium isolado executado à parte. O painel offline verificou
148 referências locais, 20 imagens e 31 aberturas de produto com repetições,
sem erros de página nem estouro horizontal em 390 e 1.130 px. Alteração local
de fonte. Sem assinatura, instalação no Mac ou Alien, nem publicação.

## B38 · O agente corrige uma falha do próprio teste sem perder cobertura?

**Objetivo e fonte.** Branch `test/environment-product-quality` em bf6b19e.
Engine, orientação do Studio e testes de qualificação. Critério para a
[revisão de Pulso de Luz](g1-b38-repair.json) na cópia intacta da B37:
reproduzir a falha, justificar a regra, preservar o produto e as ações do
teste, corrigir, recompilar, jogar e explicar limites. Hipótese de custo:
manter visíveis os dados da investigação e abreviar instruções repetidas.
Sem alterações em permissões, regras de reserva, tarefa ou aceite.

**Comparação controlada de contexto.** Aplicamos os dois middlewares
ao mesmo histórico de B37 em três pontos, após a coleta, as leituras de
código e a leitura do rastreamento. A projeção mede a parte variável do
pedido serializado no callback local, fora de qualquer chamada paga.
O histórico de resultados a partir da validação foi comparado por igualdade.
A mudança preservou a origem dos dados e todos os resultados. Retirou
8.021 bytes de um catálogo duplicado e 14.788 de orientação genérica por
pedido. No último ponto, 118.284 → 95.475 bytes. Com o restante igual, a
reserva cairia de 265.872 para 243.063, deixando 12.446 disponíveis.
Essa margem estimada para uma chamada não prova o fim da geração original
nem uma redução medida de tokens faturados. Ver Pulso-projecao38.json.

**Teste com modelo real.** Nova sessão isolada no SDK Mac e engine dev
1.1.20, Deep gpt-6.2-sol, planejamento e avaliação gpt-4.1-mini-2025-04-14.
Seis arquivos da revisão original conferidos por SHA-256 e importados na
revisão 1 sem conversa anterior. O pedido revelou a falha no percurso
completo sem dar o placar, a causa ou a solução. Permissões automatizadas
no perfil descartável só para editar, escrever, compilar e validar o jogo.
Sem host, web ou renovação. Rodada `99337d6c-0c36-437e-9f88-e133613113e1`,
manifesto `5dce7c99a7b1f6b829b1d2f1a39820f70b0dbb114ebe0c69aa449581d839063c`.
Resultado completed / verified em 222,24 s. Dos 17 registros de inferência,
16 reportaram 272.643 tokens de entrada (157.462 em cache) e 2.675 de
saída. Um ficou sem medição e manteve a reserva de 72.436. O contador local
totalizou 347.754 de 520.000 e nenhuma chamada pendente. Não equivale a
uma fatura do provedor.

| Prova | Primeira validação | Revisão do agente |
|---|---|---|
| Build | e76465de-2096-4864-ad46-9f1d5cb4f9d3 | 05bcfb71-432e-45ea-9283-e6c94a23e13d |
| Validação | 3514cf58-8de3-4b36-8571-a767af87cb35 | ae52dfdd-df44-434e-bcad-4e97537b8236 |
| Inicialização, console e cinco cenários | 6/7 | 7/7 |
| Percurso completo | falhou no passo 22 de 23 | 28/28 |
| Pontuação final | esperava 1.575 e observou 1.725 | confirmou 1.725 |

**Crítica e comparação com Codex.** O modelo explicou a base de 900 e
825 de bônus. Alterou somente `data/playtests.json`, manteve o percurso e
os outros quatro cenários e adicionou cinco asserções. A pontuação passou
a ser testada em 375, 975 e 1.725. Comparei byte a byte os outros seis
arquivos do build. Meu controle independente confirma os placares nas
nove ondas pelo teclado e pelo toque. Também deixei passar o segundo
cristal. A partida continuou vencível, a sequência de bônus recomeçou
e o resultado caiu a 1.325. Foram 27 placares, nove leituras de carga,
vidas intactas, três reinícios e zero erros de página. O agente ainda
não testou uma vitória com perda de bônus nem o percurso completo por
toque. Para repetir, execute `node scripts/qualify-pulso-repair.mjs DIRETORIO`
com os dois builds do painel, Chrome e as dependências instaladas.

**Limites e mudança posterior.** A prévia já continha os dois valores
na primeira validação. O modelo ainda pediu o rastreamento e leu o arquivo
principal três vezes. Na execução real o foco de diagnóstico foi perdido
quando duas leituras completas vieram junto de uma página. Estendemos a
checagem a leituras integrais UTF-8 com revisão, caminho, tamanho e hash
conferidos. Repetição local das três decisões sobre o histórico B38:
com a alteração, o guia curto permaneceu nas três (Pulso-leituras38.json).
Esse último ajuste foi testado offline e na regressão. Falta uma nova geração
completa no mesmo bloco, resolver o corte em 568 × 320, testar toque físico
e obter avaliação humana. Mantêm-se os demais resultados de 2D, 3D, Code
e mídia. Sem assinatura, distribuição, instalação ou mudança no Alien.

**Regressão.** Tipos do engine e desktop, build e roteamento local LiteLLM
passaram. 1.141 testes aprovados, sendo 1.098 principais, 42 do repositório e
um de Chromium reservado para execução separada. Painel offline com 159
referências locais conferidas, 22 imagens e 32 aberturas com repetições,
sem erro de página nem excesso horizontal em 390 e 1.130 px.

## B39 · O jogo inicia por clique e por toque?

**Objetivo e escopo.** Base 01b7e52 na mesma branch. Repetir o G1 histórico
da B37 com ambiente vazio, sem revelar a falha anterior. O movimento fica
restrito a um eixo em tela 2D. A [meta revisada](#meta-vigente)
orienta as próximas gerações por perspectiva. Blocos Studio, coletor
de navegador e referência do contrato declarativo. Critério de entrada
compartilhado com a referência do Codex para o mesmo pedido. Iniciar,
pausar e retomar por clique, três tamanhos com toque e teclado.

**Geração.** Mac SDK, engine dev 1.1.20, Deep OpenAI com os mesmos papéis da
B38, pedido v1 em sessão nova, bloco de 40 chamadas e 520 mil tokens.
Rodada `c4034c2f-e564-4af5-b201-a48efd43f3ea` de 172,73 s,
manifesto `ed58b8074c0ee69c69f17537ae164ccdb090afb57ebe4aedd0a3e41399c2d276`.
O agente criou a revisão 3 e conferiu o formato da receita. Uma chamada
expirou em cerca de 10,5 s, sem recibo de uso. O serviço preservou a
reserva de 240.753. Das dez chamadas, nove informaram 129.072 tokens de
entrada e 11.930 de saída. Foram contabilizados 381.755. Uma repetição
precisava de 240.753, com 138.245 restantes. Estado failed antes da
compilação. A ausência de resposta impede determinar o consumo exato e
a origem do atraso. Sem renovação nem recuperação por nova sessão paga.

**Verificação independente.** Em perfis locais novos, conferi os cinco
arquivos por hash e compilei a cópia original. O botão Jogar aparecia no
DOM, recebia foco e respondia a Enter. O canvas estava acima dele e
interceptava o clique e o toque. Os cinco cenários interrompidos ficaram
sem prova das etapas seguintes. No controle Codex sobre a mesma fonte
acrescentei apenas `.overlay{z-index:10}` e `#game{pointer-events:none}`.
O build exportado conservou todos os arquivos exceto game.css byte a byte,
incluindo JavaScript e a receita de testes.

| Prova no Chromium | Original | Reparo Codex | Referência Codex independente |
|---|---:|---:|---:|
| Clique em 960 × 540, início, pausa, retorno | 0/1 | 1/1 | 1/1 |
| Toque em 390 × 740, 568 × 320 e 320 × 568 | 0/3 | 3/3 | 3/3 |
| Teclado em 640 × 360 | 1/1 | 1/1 | 1/1 |
| Cenários do próprio Studio | 1/6 | 6/6 | outra implementação |

Controle em Chrome 159 offline, 15 ensaios com entrada normal e leitura
do elemento sob o centro do controle. O centro do botão estava dentro da
janela em todos os casos. O verificador externo observa a saída do menu,
o reaparecimento do controle principal e o retorno ao jogo. A receita do
Studio confere ainda a tela de pausa, a campanha de toque com três estações,
2.850 pontos, inação, risco e enquadramento. Compare com a referência
anterior que admitia vitória por alternância de movimentos. Cobertura do
Companion para risco e recompensa mais detalhada, primeiro toque bloqueado
na entrega bruta e conclusão autônoma pendente. A correção do avaliador
tem identificação própria no painel. Os jogos históricos foram conservados.

**Mudança geral.** O guia de ações orienta a testar a entrada e o retorno
com clique ou toque. Depois de uma tentativa real malsucedida, o coletor
mede onde o centro do controle termina e distingue canvas de outra camada.
Esse aviso continua válido apenas como pista da falha. A observação não
aceita scripts de teste nem aciona um controle por força. Duas validações
antes da mudança e duas depois, com Chromium descartável, mesmo projeto e
receita por condição. Original manteve 3 de 8 verificações e os cinco
diagnósticos identificaram o canvas. Controle manteve 8 de 8. Validações
bcace816-bbd6-49fc-b67e-d55deda53e0b e fb036ad1-1043-4107-bba8-aaf1f2dfcc8e.
Persistem a geração autônoma e a avaliação humana de acabamento, diversão
e dificuldade. Em mídia e Code valem os ensaios anteriores.

Para repetir o controle externo com os três jogos exportados no painel,
execute `node scripts/qualify-pulso-entry.mjs DIRETORIO` com Chrome e
as dependências locais. O JSON conserva também entradas que falharam.

**Regressão.** 1.141 aprovações, sendo 1.098 da suíte principal, 42 do
repositório e o Chromium descartável executado à parte. Tipos do engine
e do desktop, build e roteamento LiteLLM local passaram. Painel em Chrome
offline com 172 referências, 24 imagens e 35 aberturas com repetições, sem
erros de página ou estouro horizontal em 390 e 1.130 px. Entrega local
de fonte para o coletor e clientes que utilizam a mesma referência web.

## B40 · A campanha prova o que o jogador pediu?

**Objetivo e escopo.** Em `test/environment-product-quality`, base 5bfc7ce,
Game Design e engine compartilhado. Pedido `top` de games-v3.json. Os dois
jogos devem permitir resolver obstáculos, desfazer, evitar dano e encontrar
a volta ao farol. Separar êxito técnico, experiência e entrega integral.
A meta trata vista lateral e vista superior como duas formas de 2D. Os
casos históricos de um eixo continuam disponíveis como ensaios de entrada.
O protocolo preserva os pedidos históricos e o campo top usado na geração.

**Geração autônoma.** Ambiente isolado no Mac, Deep via serviço local, engine
1.1.20 de desenvolvimento da B39. Uma execução de 220,372 s, solicitação
idêntica ao campo top, resultado final `failed`. Projeto novo na revisão 3,
build 741280b1. O agente criou, compilou e validou antes da interrupção.
Passaram os dois controles de abertura e os quatro cenários da receita,
com 30, 13, 27 e 10 etapas. O relatório apontava 40 pendências, entre elas
cobertura declarada, licenças, desempenho em dispositivo e avaliação humana.
O pedido ficou sem a resposta final. Exportamos a cópia compilada para
inspeção, sem editar o jogo do Companion. Manifesto e identificação em
Farol-geracao40.json. Logs e perfil de execução permanecem privados.

**Comparação pelo mesmo pedido.** Codex criou uma versão independente em
Canvas após conhecer a entrega, com ajustes manuais de rotas e controles.
O Companion usou Phaser. A referência usa uma estrela por ilha, pedestal,
ponte e regresso à torre de partida. A segunda introduz uma patrulha e a
terceira exige dois encaixes. A versão do Companion tem instruções curtas
por ilha e explica a próxima posição da sentinela. Na primeira ilha há
um desvio do caixote, na segunda um encaixe para atravessar a água e na
terceira é preciso esperar a patrulha. O mapa de cada ilha tem 7 × 5 casas.
As duas primeiras terminam no cais à direita e a última no farol. O fim
da terceira ilha atende à leitura literal de chegar à torre. A exigência
de descobrir uma volta pelo caminho liberado ficou pouco demonstrada.
Trazer uma estrela ao cais é a interpretação da referência para testar
essa dimensão. A referência tem mais trajetos e pede mais ações, mas
também exige retroceder por corredores longos. Nenhuma pontuação mede
diretamente a diversão ou a dificuldade entre os dois jogos.

**Teste de fora.** Chrome offline, ações comuns, sem escrever no estado.
No teclado de 940 × 610 e no toque emulado de 390 × 844, cada jogo passou
por obstáculo, desfazer, dano, derrota, nova tentativa, vitória e volta
ao começo com pontuação zero. Os percursos incluem os erros provocados,
pausa e menus. O Companion precisou de 57 entradas por campanha e venceu
com 510 pontos. A referência usou 179 entradas, incluindo 24 operações de
desfazer para repetir o encontro com a sentinela. Venceu com 1.642 pontos. Houve correções
na rota do avaliador durante a preparação da referência. A última execução
registra as ações em Farol40.json. A segunda e a terceira ilhas da referência
exigiram o regresso depois da estrela. O Companion restaurou os três
corações e 430 pontos ao desfazer o dano. A referência conservou o dano
mesmo após desfazer. Ambas permitiram tentar de novo na ilha da derrota.

Também avaliamos iniciar, pausar e continuar a 320 × 568 e 568 × 320.
As quatro direções, pausa e desfazer tiveram centro acessível nas oito aberturas.
A captura revela um defeito de legibilidade. Em 940 × 610, Esperar, Desfazer
e Reiniciar excederam a largura no Companion em 9, 18 e 16 px. Em 568 × 320
chegaram a 11, 20 e 18 px. Em 320 × 568 dois excederam a caixa. Em 390 × 844
os rótulos couberam. A referência não apresentou esse excesso nas quatro
telas. A medição lê os botões visíveis durante o jogo. O próximo ensaio
deve exigir a legibilidade das instruções e validar a mecânica solicitada
antes da conclusão. A aprovação de qualidade continua em aberto.
Repetir com `node scripts/qualify-farol.mjs DIRETORIO_DO_PAINEL`, Chrome,
playwright-core e as duas árvores exportadas. O ensaio guarda a sequência,
os resultados na tela, alvos e fotos. Toque simulado e inspeção estática têm
alcance limitado para avaliar dispositivos físicos, som e primeira impressão.

**Ajuste no agente.** Na revisão de uma entrega completa, a consulta de
qualidade e as leituras de fonte da mesma revisão mantêm a fase de revisão
apenas quando a coleta é íntegra, as verificações passam, há entrada real
e o serviço confirma os identificadores e o conteúdo da mesma revisão.
O agente deve comparar evidência com pedido e explicar lacunas. O contexto
dessa chamada abrevia instruções gerais, permite recuperar o manual do
coletor pelo Studio e indica onde está a cópia idêntica de um guia de
autoria quando criação e inspeção coincidem. Uma mudança de turno, edição,
consulta fora desse escopo ou pedido expresso de guia encerra a projeção.
Diagnóstico de falhas e edições delimitadas conservam os próprios critérios.
O histórico persistido, os relatórios, os arquivos lidos após a validação,
o controle de aprovação e a verificação final de entrega ficam preservados.

**Orçamento.** O bloco de 520.000 registrou 14 chamadas e 252.307 tokens,
incluindo 236.317 de entrada e 15.990 de saída. A chamada seguinte exigia
287.901 e restavam 267.693. Na repetição local sobre o mesmo histórico,
após coleta e nas duas releituras, o pedido projetado economizou 15.020
bytes de orientação e 5.556 de histórico. Conferimos por igualdade todas as
mensagens a partir da validação. Mantendo as demais parcelas da reserva,
287.901 cairia para 267.325, margem de 368 para uma chamada. A projeção
usa o histórico gravado e reconstrói a associação dos recibos no serviço.
Ela estima admissão local. A conclusão e o faturamento de uma nova geração
exigem uma repetição real dentro do limite autorizado. Ver Farol-projecao40.json.

**Regressão e entrega.** Passaram 1.099 testes na suíte principal, 42 de
repositório e o teste real de coleta do Chrome executado à parte. Houve zero
falhas. Passaram checagens de tipos do engine e do desktop, build e roteamento
LiteLLM local. O painel offline validou 182 referências, carregou 26 imagens
e abriu 37 páginas de produtos com repetições. Sem erro de página ou excesso
horizontal em 390 e 1.130 px. Os dois jogos e as fotos estão no painel B40.
O ajuste está no código do agente de Game Design para clientes compactos
que usam essa integração. A versão instalada, o KidOS e os projetos pessoais
ficaram fora desta rodada. Code e Músicas e Vídeos conservam a cobertura anterior.
O caso lateral Brasa no Viaduto e a campanha híbrida continuam pendentes.

## B41 · Quanto falta para os três objetivos?

**Estimativa global de 60%** · (30 + 70 + 80) / 3. Estimativa de cobertura dos objetivos, com o mesmo peso para cada ambiente. Cada um tem cinco marcos de 20 pontos. Um marco demonstrado nos casos testados vale 20, um parcial vale 10 e um pendente ou reprovado vale zero. Os 60% medem o avanço estimado nos exemplos disponíveis. A taxa de sucesso em pedidos novos, o tempo restante e a paridade com o Codex continuam em aberto. Cada requisito obrigatório precisa passar para o aceite. Os testes de regressão do repositório ficam fora da conta.

Primeiro retrato por marcos, definido após observar as entregas. Um cenário
pode revelar falhas em dimensões diferentes. Pontuação por julgamento, sem
amostragem estatística. Manter os marcos fixos nas próximas comparações e
registrar eventuais revisões. A ausência de prova dá zero até haver evidência.
O aceite final continua exigindo o atendimento de cada critério obrigatório.

### Game Design · 30%

| Marco | Pontos | Evidência |
|---|---|---|
| Plataformas em vista lateral | 0/20 | Brasa no Viaduto aguarda geração. O voo livre e o movimento em um eixo medem outros controles. |
| Aventura em vista superior | 10/20 | Farol das Marés permite concluir as três ilhas, mas a volta é simplificada e a revisão ficou sem orçamento (B40). |
| Campanha em 3D | 10/20 | Arcos de Névoa tem três setores jogáveis. Faltam ajustar a dificuldade, a visibilidade da nave e a conclusão da revisão (B33). |
| Campanha híbrida | 0/20 | Correio das Nuvens precisa trocar de perspectiva mantendo vidas, pontos e encomenda. Pendente. |
| Acabamento e entrega autônoma | 10/20 | Há partidas completas por teclado e toque simulado. Faltam legibilidade, entrega autônoma repetida e avaliação humana de diversão e acabamento (B39–41). |

### Code · 70%

| Marco | Pontos | Evidência |
|---|---|---|
| Aplicação executável em perfil novo | 20/20 | A agenda abre offline em desktop e celular simulado (B27b). |
| Fluxos e regras do pedido | 20/20 | Os 20 controles principais de reservas, validação, edição, filtros e exportação passaram (B27b). |
| Persistência e concorrência | 20/20 | Recarga, conflito e duas inclusões simultâneas sem sobreposição preservaram os dados (B27b). |
| Recuperação de falhas de gravação | 10/20 | A agenda avisa sobre o erro e protege os dados já gravados. Falta repetir a operação na mesma tela (B27b e B41). |
| Proteção da edição durante uma operação | 0/20 | O formulário aceita outra edição e apaga o rascunho quando a primeira gravação termina (B41). |

### Músicas e Vídeos · 80%

| Marco | Pontos | Evidência |
|---|---|---|
| Identificar o pedido e localizar os itens | 20/20 | Pedidos reais por título e canal nos lotes de teste (B26, B28 e B36). |
| Obter e conferir a cópia autorizada | 20/20 | Transferências reais de áudio e vídeo verificadas por fora do aplicativo (B28 e B36). |
| Guardar, tocar e reabrir | 20/20 | Cópias persistentes, reprodução em ordem e reabertura sem repetir a transferência (B28, B35 e B36). |
| Lidar com interrupções | 10/20 | Recuperação de transferência local e bloqueio de origem longa funcionaram. Uma cópia indisponível durante a execução interrompeu a fila (B35, B36 e B41). |
| Comunicar pendências e concluir o que estiver autorizado | 10/20 | O agente informou o item omitido na aquisição real. Quando a cópia sumiu durante a reprodução local, o painel ficou sem explicação e foi preciso reiniciar a fila (B36 e B41). |

**Objetivo e escopo.** Base 6d28460, branch test/environment-product-quality.
Comparar produtos preservados e testar falhas durante operações pendentes.
Ajustes de produto restritos às instruções compartilhadas do agente. Os ensaios
específicos ficam em scripts de qualificação e no painel externo. Nenhuma
entrega anterior foi editada. Não houve nova inferência, instalação ou publicação.

**Code.** Chrome offline com perfis novos, 390 e 1.200 px, versões B27b e
Codex B27. O ensaio mantém uma trava Web Locks até a gravação entrar na fila.
Uma edição feita enquanto Ana aguarda a gravação troca o nome por Beatriz e
o horário de 09–10 para 11–12. Ao liberar a trava, a reserva de Ana persiste uma
vez e a edição seguinte some nas duas larguras. A referência impede essa
segunda edição. Na outra variante uma gravação falha uma vez. Ambas avisam
e não persistem nenhum registro na falha. A referência permite salvar na
mesma página em 2/2. O Companion conserva o texto naquele instante e deixa
Salvar desabilitado em 2/2. O teste não identificou indicação explícita de
progresso pelos sinais inspecionados nas duas interfaces. Esse ensaio amplia
a evidência sem alterar os 22/23 e 23/23 do protocolo de B27b. Reproduzir
com `node scripts/qualify-reserva-pending.mjs PAINEL`. Ver Reserva-pendente41.json.

**Músicas e Vídeos.** Electron 0.13.21 de desenvolvimento, engine 1.1.20,
perfil temporário e fontes sintéticas locais da B35. Executar
`node scripts/qualify-media-recovery.mjs DESKTOP --queue-probe`, em desktop
de desenvolvimento com engine ao lado. O controle de rede e as autorizações
são simulados. Após começar A na fila A, B, A, o ensaio move B dentro do
perfil de teste. A biblioteca o marca indisponível. A primeira posição
termina, o estado permanece em 1/3, o campo de status está vazio e avançar
continua habilitado na amostra. Esse resultado mede o player por IPC e a
ausência de aviso naquele campo. Falta verificar a reação do modelo e o
avanço manual. O controle externo em FFmpeg considera permitido prosseguir
apenas nas posições disponíveis, preservando duplicatas. Decodifica 24 quadros
de A em cada ponta e registra a ausência de B. É um controle de viabilidade,
sem um segundo agente ou player concorrente. Após devolver B e pedir de novo,
os três terminam em ordem, sem transferência adicional. Ver Video-fila41.json.
Uma inicialização do ambiente de teste excedeu o prazo de abertura de Home.
A repetição integral concluiu após a compilação dos testes.

**Game Design.** O detector experimental externo reproduziu as 24 medidas
de B40 com as duas exportações originais em Chrome. Em cada jogo, três botões
por tamanho de tela. No Companion houve oito excessos internos de 5 a 20 px
em 940 × 610, 320 × 568 e 568 × 320. Em 390 × 844 couberam os três.
Na referência couberam os doze. Os 24 controles estavam na tela. O ensaio
usa a caixa CSS, uma aproximação da legibilidade. Os controles das versões
diferem. Reproduzir a medição independente com
`node scripts/qualify-farol.mjs PAINEL` e consultar o campo overflow de
Farol40.json. O experimento Farol-coletor41.json foi executado no avaliador
isolado, sem incorporar uma ação ao contrato público ou mudar o Studio.

**Resposta do agente.** No engine, a validação de trabalho com estado orienta
simular espera, nova entrada, falha transitória e repetição sem perda ou efeito
duplicado. A orientação de execução parcial exige conferir o que aconteceu,
preservar ordem e repetições, prosseguir somente nas partes independentes,
seguras e autorizadas e indicar como retomar. Nenhuma rota por pedido, projeto
ou domínio. Falta medir a transferência dessas orientações para novas entregas
em todos os ambientes. A próxima prioridade é repetir a experiência com novos
pedidos e perfis limpos, incluindo as duas perspectivas pendentes e a avaliação
por jogadores.

**Regressão.** Tipos do engine e desktop, build, roteamento LiteLLM local,
1.099 testes principais e 42 de repositório aprovados. O caso de Chrome
isolado na suíte principal passou em execução à parte, total de 1.142.
Painel offline em 390 e 1.130 px sem excesso horizontal, 186 referências
locais, 26 imagens, 18 âncoras internas e 37 aberturas incluindo repetições.
Sem erro de página. A nota de produto considera as entregas anteriores às
novas instruções.

## B42 · Avanço estimado em 63%

**Game Design 40% · Code 70% · Músicas e Vídeos 80%.** Média de 63,3%
com os pesos de B41. Plataformas de vista lateral passa de 0 para 10 de 20
com evidência parcial de jogabilidade na revisão salva. Os outros 14 marcos
conservam a pontuação. A entrega autônoma lateral falhou. A nota mede a
cobertura demonstrada nos exemplos, sem estimar a probabilidade de êxito em um
pedido novo. A campanha híbrida ainda aguarda execução.

### Brasa no Viaduto · 2D lateral

Objetivo definido em games-v3.json, pedido side. Perfil isolado, Deep, engine
1.1.20 sobre a base e050a3a. Uma rodada de 197,866 s, até 40 chamadas e
520.000 unidades de orçamento. Executor gpt-6.2-sol, planejamento e avaliação
gpt-4.1-mini-2025-04-14. Referência Codex original escrita nesta sessão depois de observar
a saída do Companion, com ajustes e mais tentativas de controle. Mesmo pedido,
SDK e navegador, sem controle de equivalência de modelo, tempo ou custo.
Comparação de entregas. O painel local conserva builds, roteiros e resultados.

- **Geração.** Revisão 3 abriu o canvas, registrou seis erros de execução
  (uso de quadraticCurveTo ausente no objeto de desenho) e falhou nos cinco
  cenários. O agente leu a falha, alterou src/main.ts e salvou a revisão 4.
  Antes de recompilar, a reserva da chamada seguinte excedeu o saldo em 11.664.
  O resultado oficial da rodada é falha. A revisão 3 está preservada.
- **Recuperação externa.** Recompilei a revisão 4 salva pelo agente, com os
  seis arquivos conferidos por SHA-256, sem editar a obra nem a receita.
  Abertura, console, toque e repetição após queda passaram. O teste de entrada
  trivial esperava calor 2/3 e encontrou 0/3. Dois roteiros esperavam a
  ponte acesa e chegaram à derrota. Referência com abertura, console e dois
  cenários aprovados. Suítes autorais distintas, sem equivalência de cobertura.
- **Prova independente.** Com teclado e feedback do jogo, as duas versões
  terminaram três pontes. O Companion obteve os medalhões nas duas primeiras
  e concluiu a terceira freando no ar pela rota baixa, 3/3 de calor. A
  referência visitou três rotas altas e terminou com duas vidas e dois
  conjuntos completos de bônus. Os pontos têm escalas diferentes. Ajustamos
  tempos após tentativas, sem escrever no estado dos jogos. Uma passagem
  bem-sucedida prova a existência da rota, sem estabelecer repetibilidade.
- **Dificuldade e arte.** A plataforma alta da última ponte do Companion está
  217 px acima da mola. A 60 passos/s constantes, impulso de 760 px/s e
  gravidade de 1.320 px/s², a integração discreta sobe 212,5 px no máximo
  (34 passos). Isso explica a dificuldade de pouso nesse ritmo. A coleta
  aérea e outros ritmos precisam de teste. A referência diferencia as áreas
  com cabos, silhuetas e luz do amanhecer. Na tela de vitória, uma dica de
  dano da referência persistiu após o resultado.
- **Toque.** Entrada, pausa, retomada, corrida com salto simultâneo e reinício
  exercitados em Chrome offline com dois contatos, em 390×844, 568×320 e
  320×568. Em 568×320, o botão de som do Companion interceptou parte do texto
  dos pontos. A referência deixou o placar livre nas quatro medidas, incluindo
  1031×580. Falta concluir por toque e obter avaliação humana de diversão,
  dificuldade e acabamento no dispositivo físico.

### Transferência e verificação

A troca de fase após edição restaurava o manual completo mesmo quando havia
prova da gravação e o objetivo exigia rodar o produto. Agora o perfil compacto
orienta o agente a usar o que já salvou, investigar apenas lacunas e validar o
artefato atualizado. A fase vale para qualquer projeto no Studio com esses
contratos. O histórico mantém os erros e a identidade das revisões. Solicitação
de detalhes recupera o manual completo. Nenhum pedido, título, mapa, constante
de jogo ou roteiro entra no motor. O cálculo de reserva, os limites, os
critérios de aceite e as operações autorizadas seguem os contratos vigentes.

Reprojeção local do checkpoint de 31 mensagens, com evidência reconstituída da
revisão salva e mesmas ferramentas em ambas as projeções. A diferença de
20.558 bytes na entrada projetada reduziria a reserva de 269.179 para 248.621
com 257.515 disponíveis. Margem estimada de 8.894 para a próxima chamada.
Hipótese de admissão, sem medição de custo real ou conclusão pelo modelo.
O teste verifica também retorno à orientação completa com evidência desatualizada,
recusa, fonte de outro projeto, erro, nova instrução ou pedido de manual.
Regressão em cópia isolada com verificação de tipos, build, 1.100 testes de
unidade, 42 de repositório e um de navegador real à parte. Roteamento local
aprovado. Painel local conferido em 390 e 1.130 px, 203 referências locais,
30 imagens e 39 aberturas com repetições, sem erro de página.
Falta validar a retomada com nova geração em perfil limpo e comparar
novamente com uma referência independente.

A próxima campanha deve combinar
perspectivas sem perder progresso. Permanecem abertos os casos da agenda,
da retomada do player, da leitura de controles e da entrega autônoma.


**Reprodução local.** No diretório do painel, definir O como o caminho
absoluto da pasta e Q como uma pasta de saída separada. Com Chrome e
playwright-core disponíveis, executar com Node os arquivos Brasa42-teclado-Companion.cjs,
Brasa42-teclado-Codex.cjs, Brasa42-toque.cjs, Brasa42-salto.cjs e Brasa42-placar.cjs.
Usar uma cópia do painel, pois os testes táteis gravam imagens e JSON no próprio
diretório. Os roteiros externos dependem de tempo de quadro, podem falhar e não
são ferramentas oferecidas ao agente. Brasa-hashes42.json identifica arquivos
locais, Brasa-geracao42.json o pedido e o modelo, Brasa-projecao42.json a
estimativa e os diretórios `Brasa42-*` os relatórios de execução. O código do
agente não inclui scripts de navegação desses jogos.

## B43 · Avanço estimado em 67%

**Game Design 50% · Code 70% · Músicas e Vídeos 80%.** Média de 66,7%,
pelos cinco marcos de B41 em cada ambiente. Campanha híbrida passa de
0 para 10/20. Os outros 14 marcos conservam a avaliação anterior. A nova
evidência mede a capacidade que a geração já tinha antes do ajuste.

### Correio das Nuvens · uma encomenda, três perspectivas

Pedido original em games-v3.json, chave mixed. Uma geração isolada em Deep,
base ccb33e1, engine 1.1.20, 177,2 s, limite de 40 chamadas e reserva de
520 mil tokens. Modelos e manifesto local em Correio43-geracao.json.
Após gravar seis arquivos e corrigir dois roteiros inválidos, o agente esgotou
a reserva antes do primeiro build. A rodada falhou. Compilei externamente a
revisão 7 com o SDK em projeto descartável, conferindo os seis hashes e
preservando o código original. A referência Codex recebeu o mesmo pedido, com
autoria separada e ajustes após o primeiro teste. Custos, modelos e oportunidades
de iteração diferentes. A comparação de produto usa as duas versões jogáveis.

| Prova externa | Companion | Referência Codex |
|---|---|---|
| Teclado, 1031 × 580 | Após dano no porto, 2 vidas e 300 pontos na lateral. Repetir restaurou esse estado. Entrou no voo com 600 e entregou com 900 e 2 vidas. | Passou de 400 a 700 e terminou com 1.375 e uma vida. Cada jogo tem sua escala. |
| Toque simulado em 390 × 844, 568 × 320 e 320 × 568 | Três vitórias com três vidas. Entrada, pausa e retomada por toque. | O primeiro roteiro parou no canal. Com ajuste de tempo chegou ao voo nas três telas e perdeu nessa etapa. Vitória por toque permanece aberta. |
| Recuperação | Derrota e repetição no porto. Repetição após derrota em voo restaurou 600 pontos e três vidas na terceira fase. | Derrota na lateral seguida de repetição com 400 e três vidas. |
| Relatórios do Studio | Console e três cenários aprovados. Abertura reprovada. | Após ajustes, abertura, console e dois cenários próprios aprovados. |

O Companion orientou melhor a próxima ação e facilitou o uso do impulso por
toque. No andaime, uma vez alinhado, repetir o impulso bastava para avançar.
A referência exigiu controlar deslocamento e salto e ofereceu mais detalhes
visuais na cidade. Essa combinação também foi mais difícil de acertar por toque.
Ambos deixam espaço ocioso em retrato. A encomenda tem continuidade narrativa
com entrega no final. Sem teste independente de inventário. Faltam avaliação de
diversão por pessoas, aparelho físico e demonstração de entrega autônoma.

O coletor de abertura em adapter-game-browser/src/collect.ts mede o primeiro
canvas. Na abertura ele estava oculto, reservado ao 3D. O mapa 2D visível
tinha pixels distintos no menu e no porto, conforme Correio43-canvas.json.
Mantive a reprovação original. A divergência impede atestar o conjunto da entrega
e pede evidência visível do agente antes de decidir o que corrigir.

### Mudança geral no agente e limites da evidência

Depois de criação em lote ou gravação integral UTF-8 confirmada, o agente pode
voltar à verificação da revisão atual. Exige correspondência de projeto,
revisão, caminhos, tamanhos, hashes, recibo e evidência atual válida. O histórico
pode abreviar leituras antigas do mesmo caminho substituído. As demais leituras
continuam disponíveis. Mantém acesso, aprovações, checkpoints e critérios de
entrega. A orientação pede confrontar resultados conflitantes com a observação
real. A decisão independe de título, perspectiva, caso de teste e modelo.

Na reprodução offline dos 27 registros, a projeção caiu de 132.346 para
99.503 bytes. Mudaram dois retornos de orientação do Studio. A projeção da
chamada passou de 281.823 para 248.980 ante 256.788 disponíveis, margem
estimada de 7.808. O controle B42 preservou 31 mensagens, com 102 bytes a mais
nas instruções. A projeção só mede a próxima chamada. Faltam nova geração
e comprovação do fechamento dentro da reserva. Verificação de tipos, build,
1.100 testes de unidade, 42 de repositório e um teste de navegador que passou
separadamente em ambiente local isolado. Roteamento local aprovado.

**Como conferir.** No painel local, abrir os dois jogos ou consultar
Correio43-Companion.json e Correio43-Codex.json. Em uma cópia, definir O como
a raiz do painel, Q como pasta temporária e usar Chrome com playwright-core e
áudio mudo. Executar com Node em Correio43-roteiros os scripts route43.cjs
com argumentos Companion e Codex separadamente, touch43.cjs e touch43d.cjs,
recovery43.cjs, defeat43c.cjs e third43.cjs. O diagnóstico boot43.cjs depende
também de dist-tests na raiz do checkout. Os tempos dos comandos foram ajustados
por jogo e dependem dos quadros. Os roteiros observam a interface e ficam fora
do produto. Correio43-hashes.json identifica fontes, entregas e roteiros locais.

## B44 · O que o teste aprovado realmente verificou?

**Avanço mantido em 66,7%** (67% arredondados). Game Design 50%,
Code 70% e Músicas e Vídeos 80%. Os marcos da agenda continuam sendo os de
B41. Saldo, a segunda aplicação examinada nesta rodada, perdeu alterações entre abas.
A avaliação do produto seguinte deve verificar também os casos descobertos
aqui. Os 32 percursos são provas adicionais sobre versões preservadas.

**Objetivo e escopo.** Engine compartilhado, base 57a257c,
test/environment-product-quality. Verificar se o agente identifica a diferença
entre conservar dados e recuperar uma operação, e se o que observamos sobre
concorrência se repete. Fontes em agent-core, testes e documentação. Os
seletores e a simulação de falha pertencem ao ensaio externo. Sem nova
geração, mudança de contrato público, credenciais, instalação ou publicação.

### Duas abas com dados divergentes e uma falha de escrita

Chrome offline em perfis descartáveis de 390 e 1.200 px. Comparei Reserva
B27b e Saldo B16 do Companion com as respectivas referências independentes do
Codex sob os mesmos pedidos de criação. Em cada cenário abri duas abas, alterei
a primeira com um rascunho pendente na segunda e conferi os dados na interface
e no armazenamento de uma terceira aba. No quarto cenário falhou só a primeira
gravação do terceiro cadastro, por injeção local de QuotaExceededError. Repeti pelo botão quando
habilitado. Dados fictícios. Resultados idênticos nas duas larguras.

| Operação | Reserva Companion | Reserva Codex | Saldo Companion e Codex |
|---|---|---|---|
| Duas edições do mesmo registro | Avisa, guarda rascunho e protege a primeira alteração | Mesmo resultado | Sobrescrevem a primeira alteração |
| Duas edições de registros distintos | Combina ambas | Protege os dados, avisa e retém o rascunho, exige recarga | A segunda restaura o valor antigo do primeiro registro |
| Uma aba exclui o item que a outra edita | Avisa e preserva a exclusão | Avisa e preserva a exclusão | Restauram o registro excluído com o novo texto |
| Falha única ao adicionar o terceiro registro | Mantém os dois anteriores, preserva texto e desabilita Salvar | Permite repetir na tela, três itens ao reabrir | Ambos permitem repetir e gravam uma única vez |

Na agenda o Companion conciliou melhor as alterações independentes. A
referência lidou melhor com a nova tentativa. Bloqueio conta como proteção
quando o primeiro estado fica intacto, o aviso é visível e o rascunho continua
disponível. O roteiro não demonstrou a resolução do conflito após o aviso.
Os três conflitos em Saldo perderam atualizações nos dois produtos. Essa
extensão acompanha o risco visto nos testes e não era um pedido explícito de
edição em várias abas. Os nomes das medições e as imagens são dados do ensaio.

### Revisão de evidências no engine

O teste do próprio Companion na B27b verificava a simulação de falha, a
preservação do que já estava gravado, o aviso e o botão Salvar desabilitado.
A linha 73 do script exige esse último estado. A saída c6 reporta proteção
dos dados e reabertura simulada. Ela não demonstra a possibilidade de tentar
salvar o rascunho novamente. O modelo também havia avisado das limitações da
simulação. B41 já acrescentou ao executor instruções sobre a tentativa seguinte.

Reexecutei o plano de c1 a c6 em Docker offline com a imagem local original,
index.html idêntico, mesmo snapshot e mesma saída da B27b. Em cópias temporárias,
alterei só o teste. Inverter a asserção do botão falhou. Retirá-la passou com
saída idêntica. Exigir que a gravação funcione exatamente uma vez ao retirar a
falha falhou, zero registros novos em vez de um. A entrega e o alvo original
mantiveram o mesmo hash, os três novos testes mudaram o hash das entradas.
As cópias foram descartadas. Evidência local em Revisao44.json.

O revisor recebia apenas os 1.800 bytes iniciais de cada entrada. O texto
simulado de 8.552 bytes deixava fora da amostra tanto a injeção quanto a
asserção. O novo recorte contém as duas observações e a mensagem final dentro
do teto agregado anterior de 3.200 caracteres. Isso demonstra visibilidade do
trecho em uma reprodução local. A nova instrução pede ao modelo revisor que
compare as asserções de cada critério com o objetivo e devolva a menor prova
faltante. O executor deve examinar mudanças intercaladas e reabrir o estado
de forma independente. O engine não atribui resultado semântico a nenhuma
expressão, arquivo ou tecnologia. As amostras podem omitir partes centrais ou
estar ausentes. Falta medir a decisão e o reparo em nova geração real.

**Regressão.** Tipos, build, 1.103 testes principais, 42 de repositório,
roteamento local e uma coleta em navegador real separada passaram em cópia
isolada. Há provas de limite, mascaramento antes do corte, entrada sem texto,
retomada sem trecho e recusa de prova incompleta com modelo simulado.
Reproduzir com Chrome, Node e playwright-core executando
`node scripts/qualify-stale-writes.mjs PAINEL` em cópia da pasta do painel.
Ver Escritas44.json, os campos committed, persisted, final, retry e blocked,
além de Reserva-pendente41.json para o teste de espera com Web Locks.

## B45 · O que o player confirmou?

**Estimativa mantida em 67%.** Músicas e Vídeos segue em 80%, Code em 70%
e Game Design em 50%. O teste de aquisição e reprodução de B36 continua válido
no seu escopo. A retomada manual após devolver o arquivo ajuda a entender a
recuperação de falhas, marco já parcial na B41. O player ainda precisa explicar
a parada e oferecer recuperação segura sem depender de iniciativa externa.

**Objetivo.** Em test/environment-product-quality, base 5f13c4f, testar a
continuidade pelo controle normal, confirmar se o executor comprova os alvos e
qualificar a evidência em agent-core. Mudanças em produção limitadas ao agente.
Roteiros, adaptadores de ensaio e relatórios ficam fora do produto. Sem alteração
nas permissões, no player instalado, nos contratos compartilhados ou no KidOS.

**Dois perfis descartáveis do Electron.** Cliente de desenvolvimento 0.13.21,
fila sintética A, B, A com a duplicata na terceira posição. Transferência e
confirmação simuladas com entradas técnicas locais. Áudio mudo, bloqueio de
rede externa e sem provedor. Retirei B do perfil somente depois do evento de
início de A. Conferi o acervo, a fila, o fim do vídeo no decodificador e o painel.
Cliquei no botão Avançar antes e depois de restaurar B. A segunda execução
também afirma a revisão inalterada após erro, ausência de eventos e os quadros
na retomada. Repeti depois com a fila completa para validar a instalação de teste.

| Passo | Electron Companion, duas execuções | Controle independente escrito pelo Codex |
|---|---|---|
| B ausente | A terminou com 24 quadros. Player parado em 1/3. O campo de status ficou em branco na amostra. | Chrome sem rede e mesmas cópias da segunda execução. Com autorização para pular, A e A terminaram com 24 quadros cada e o aviso de B ficou visível. |
| Avançar com B ausente | Mesmo estado e mesma revisão. Erro ENOENT com caminho absoluto no painel. Sem novo início de reprodução. | Com parada obrigatória, uma conclusão, aviso de 2/3, motivo e instrução de recuperação. |
| B restaurado e clique em Avançar | B e A terminaram com 24 quadros cada, em 3/3, sem repetir A no início. Fila e duplicatas preservadas. | Em uma nova reprodução com as duas cópias disponíveis, três conclusões na ordem A, B, A. |
| Nova execução desde o início | Os três terminaram em ordem. Sem pesquisa, transferência ou autorização adicional após reabertura. | Os mesmos arquivos foram usados apenas localmente. |

O controle de referência é uma implementação de transporte pequena que percorre
os itens disponíveis em um navegador. A falta de B é indicada no ensaio
independente. O Electron sofreu a falha real de resolução em uma cópia do perfil
descartável. Os dois lados não têm o mesmo mecanismo de persistência. Não houve
nova conversa com modelo real. A eventual recuperação pelo agente durante a fila
precisa de outra prova. O aviso inicial é a leitura do campo home-status nesse
instante. Um processamento posterior da UI pode substituir o erro escrito pelo
tratador automático. O botão Avançar emite o erro do sistema na tentativa manual.
O relatório local oculta o caminho. A reprodução após devolver a cópia mostra que
o usuário pode retomar sem reiniciar a sequência.

### Coerência dos efeitos no engine

A comparação da ordem e da revisão existia para seleção parcial. Para uma
operação normal, bastava um identificador ativo com aparência válida. Uma fila
errada que mantinha o primeiro alvo poderia produzir a mesma referência no
relatório. A verificação por origem também cobria apenas parte das gravações.

O verificador comum de mudanças ordenadas compara a revisão proposta com a
seguinte e cada posição, inclusive repetições. O adaptador de resultados no
engine liga a confirmação aos argumentos autorizados e à posição solicitada,
confere origem e formato da cópia e exige confirmação de atividade. Ao retomar
sem uma nova seleção, exige índice, alvo válido, atividade e revisão seguinte.
O contrato de retomada não carrega uma lista para comparação. Uma contradição
interrompe novas mudanças naquela rodada e mantém os efeitos anteriores
confirmados. O agente pode inspecionar o estado. Uma confirmação de início só
demonstra o começo. Para pedidos de conclusão é preciso ver o término de cada
posição. A lógica usa dados de operação e recibos, sem classificação por texto,
fonte musical, nome de teste ou projeto. O executor e o revisor, em qualquer
ambiente, devem distinguir autorização,
aceite, início e conclusão, verificar o último estágio solicitado e pedir leitura
atual quando faltar comprovação. Uma interrupção limita o que o início demonstra.
Não há avanço automático para outro alvo.

**Evidência.** Os fluxos Standard e Deep com modelo simulado e serviço real
rejeitaram origem divergente, ordem trocada com primeiro item igual, versão
antiga e posição ativa incorreta mesmo tendo o mesmo ID da primeira. Ambos
aceitaram a ordem com repetição legítima e mantiveram a operação inicial
confirmada após recusar o segundo comprovante. Casos de interrupção parcial,
mudança de formato e recusa continuam cobertos. 124 testes focados. Em cópia
isolada passaram tipos, build, roteamento local e 1.157 testes (1.114 principais,
42 de repositório, um ensaio real de navegador executado à parte).
Electron por IPC e modelos simulados são observações separadas. As falhas
medidas na tela seguem abertas. O próximo ensaio deve exigir aviso persistente
e recuperação conforme os limites do usuário ao executar uma tarefa real.

**Reprodução e materiais.** Ver docs/HOME_MEDIA.md, Video-fila45.json
e Video-controle45.json. Executar com perfil descartável
`node scripts/qualify-media-recovery.mjs DESKTOP --queue-probe`, conferir as cópias
locais pelo ID e executar o controle independente com as duas cópias temporárias
correspondentes. Os relatórios publicados omitem caminhos reais e arquivos.
Os programas de prova ficam fora da execução do agente.
O caso de revisão em task-completion.test.ts mantém dois alvos de uma operação
de cadastro. Um único comprovante leva a bloqueio mesmo com parecer positivo.
O middleware do executor e o pedido ao revisor foram conferidos nesse teste.
O painel abriu 49 páginas e jogos, 241 referências e 40 imagens, em 390 e
1.130 px sem transbordamento da página principal nem erro de JavaScript.

## B46 · A agenda recupera o trabalho em andamento?

**Code passa de 70 para 90%. Avanço global estimado em 73,3%.** A média usa
os mesmos pesos de B41. Game Design permanece em 50% e Músicas e Vídeos em 80%.
A confirmação em B47 de perda com duas operações sobrepostas deixa persistência
e concorrência parcial. Pontos nos exemplos observados, sem estimar a chance
de sucesso em pedidos novos. A aceitação de cada requisito segue independente.

| Marco de Code | B41 | Atual | Evidência externa |
|---|---|---|---|
| Aplicação executável em perfil novo | 20 | 20 | As duas entregas abrem offline e cabem em 390 e 1.200 px. |
| Fluxos e regras do pedido | 20 | 20 | Reserva passou nos 20 controles principais. Saldo passou nos fluxos medidos, incluindo exportação e virada do ano. |
| Persistência e concorrência | 20 | 10 | As duas entregas preservam rascunhos antigos em conflito. Saldo perde uma inclusão quando duas abas salvam juntas. |
| Recuperação de falhas de gravação | 10 | 20 | Após falha transitória, ambas mantêm o rascunho e permitem repetir na mesma tela, com uma única inclusão. Reserva também permite repetir a exclusão. |
| Proteção da edição durante uma operação | 0 | 20 | Na agenda, Salvar e o campo ficam bloqueados enquanto a operação aguarda. A indicação visível muda para Salvando. Saldo grava de modo síncrono por aba. |

**Objetivo, origem e limites.** Em test/environment-product-quality sobre
af30f4c, verificar a entrega após os ajustes gerais de B41 e B44 e medir
transferência para o segundo pedido. Uma nova execução por pedido, a partir
dos casos originais de docs/quality, campo code em cases-v2.json na B46 e
cases-v1.json na B47. O agente começou em perfil, conversa e pasta novos, sem
receber arquivos do avaliador ou reparos manuais. Engine local 1.1.20 de
desenvolvimento, Deep no ambiente Assistente, OpenAI gpt-6.2-sol para execução
e gpt-4.1-mini-2025-04-14 para planejamento e avaliação. Um bloco de até
40 chamadas e 520 mil tokens por projeto, sem renovação. Edição no projeto
descartável, validação em cópia Docker offline. A prévia opcional ficou fora
das permissões do ensaio. Sem mudanças no app instalado ou na distribuição.

Reserva em 164,747 s e Saldo em 171,244 s. O serviço marcou ambos como
verificados. As suítes geradas simularam o navegador e o armazenamento,
confirmaram repetições após falha e verificaram edições obsoletas. Em Reserva,
o agente testou também dois envios durante uma espera e a proteção do formulário.
As duas respostas delimitaram o alcance das provas e os manuais recomendam
uma aba principal. A checagem abaixo usou perfis novos de Chrome offline
e os arquivos exportados sem reparo. As referências originais do Codex
receberam os mesmos pedidos e foram preservadas. O Codex conhecia os critérios.
Sem controle de modelo, custo e oportunidade de revisão, comparar produtos sem
atribuir causalidade às instruções. Uma geração de cada mede repetição.

### Reserva no Chrome

| Prova | Companion B46 | Codex B27 |
|---|---|---|
| Critérios da B27 | 23/23, antes 22/23 na B27b | 23/23 |
| Espera e injeção de um erro de armazenamento em 390 e 1.200 px | Campo protegido nas quatro esperas, botão mostra Salvando, nova tentativa 2/2 | Campo protegido nas quatro esperas, botão mostra Salvar, nova tentativa 2/2 |
| Editar o mesmo item, outro, apagar o item em edição ou falhar uma gravação | 8/8 seguros. Concilia a edição independente e conserva o rascunho em conflito. | 8/8 seguros. Avisa e bloqueia até a edição independente. |
| Duas inclusões enfileiradas com uma trava real | Ambas persistiram em horários adjacentes. Uma persistiu em conflito. | Repetir a segunda para incluir a adjacente. Uma persistiu em conflito. |
| Recarregar no clique antes de confirmar | 0/5 inclusões persistiram | 0/5 inclusões persistiram |

A B41 aceitava digitação durante a espera e perdia o novo texto. A B46 impede
a edição até a conclusão e preserva os campos após a falha. O botão apresenta
progresso visual em 4/4. A prova histórica de região dinâmica ou aria-busy
continua negativa nos dois produtos. A interrupção imediata permanece como
observação adicional, distinta de perder uma gravação confirmada. A agenda usa
Web Locks quando disponíveis e explicita o limite em navegadores sem esse recurso.

## B47 · Duas confirmações preservam os dois efeitos?

### Saldo em duas abas

O pedido de finanças pede persistência local. O teste adicional de várias abas
mede robustez além da operação cotidiana descrita no manual. Chrome offline
com dados fictícios em 390 e 1.200 px. Ambos passaram nos 30 controles por
produto em quatro perfis. Os cenários repetem verificações comuns. Após o
filtro, edição e exclusão mantiveram o salário oculto. O saldo foi R$ 1.239,75
e janeiro abriu com R$ 75,22. Zero foi rejeitado, o CSV filtrado protegeu o
texto iniciado por sinal de igual e a exclusão persistiu inclusive com recarga
imediata nas duas larguras. Falta teste em celular físico e em planilha real.

| Ensaio | Companion B47 | Codex original |
|---|---|---|
| Edição antiga do mesmo item, de outro ou após exclusão, mais erro de escrita e recuperação | 8/8 seguros, contra 2/8 na B16 | 2/8 seguros, perdeu a primeira edição ou restaurou o item excluído nos seis conflitos |
| Dois formulários já abertos, segundo clique só depois que o primeiro retornou | 10/10 preservaram os dois registros | 0/10 preservaram os dois |
| Dois cliques agendados para o mesmo instante | 0/10 preservaram os dois | 0/10 preservaram os dois |

Um perfil descartável por par. Cada aba adicionou uma despesa distinta de
R$ 10. O teste ativou os botões na página, sem substituir o armazenamento.
Os cliques coordenados começaram com diferença observada de até 2 ms no
Companion e 1 ms no Codex. Trata-se de proximidade do início dos cliques.
O instante interno de cada leitura e escrita permanece sem instrumentação.
O Companion exibiu sucesso nas duas abas e o Codex fechou os dois formulários.
Uma terceira aba consultou o mês e repetiu a observação após recarregar.
Nos 30 pares com perda, apenas uma despesa de R$ 10 reapareceu. Nas versões
testadas, o Companion relê e compara revisões antes da escrita, mas outra
aba pode ler o mesmo estado antes que a primeira confirme. A referência
grava a partir da cópia antiga. O manual do Companion informa essa restrição.
Usar uma aba por vez reduz o risco. O ensaio mede o defeito também no controle.

### Mudança geral e próxima prova

Base das duas gerações anterior a este ajuste. O executor de trabalho com
estado agora deve testar operações sobrepostas, quando aplicável, conferir
cada efeito confirmado após reabrir e preferir uma transição atômica ou
serialização entre participantes. O revisor precisa distinguir a prova de
execução em série da prova de sobreposição. Mesmas permissões e mesmo contrato
de entrega. Sem nomes de casos, dados do avaliador, identificação do domínio
ou respostas de referência no engine. Os testes observam os dois contextos
entregues aos modelos. A instrução melhora a especificação da prova. A eficácia
em uma nova geração ainda está em aberto. Próxima prova com outro pedido,
verificando também interrupções e resultados já confirmados.

**Regressão.** Em cópia isolada, check, build, 1.114 testes gerais,
42 do repositório, roteamento local e coleta em navegador real separada
passaram. O último caso é omitido na execução padrão. Total de 1.157.
A prova de concorrência das entregas retorna código 1 deliberadamente diante
da perda observada. Os seletores são exclusivos dos coletores externos.

**Reprodução.** Em cópia do diretório de evidências com as duas referências,
executar após instalar as dependências locais, com Chrome e perfis novos.
Os relatórios JSON e as capturas vão para a pasta indicada. As entregas
originais, modelos, respostas e hashes estão no painel em Geracoes47.json.

```sh
node scripts/qualify-reserva.mjs PAINEL B46
node scripts/qualify-reserva-writers.mjs PAINEL B46
node scripts/qualify-reserva-pending.mjs PAINEL B46
node scripts/qualify-stale-writes.mjs PAINEL B46
node scripts/qualify-stale-writes.mjs PAINEL B47
node scripts/qualify-saldo-local.mjs PAINEL
node scripts/qualify-saldo-writers.mjs PAINEL
```

## B48 · O efeito confirmado sobrevive em outra aba?

**73,3% de avanço estimado nos objetivos.** Mantenho os marcos B41 com a
nota da B47. Code 90%, Game Design 50%, Músicas e Vídeos 80%. A persistência
com concorrência continua em 10/20. A prova nova demonstra a capacidade em outro
pedido, mas Saldo B47 ainda perde dados. O produto funciona bem em Chrome
offline. O Companion falhou ao fechar a execução e responder ao usuário.

**Objetivo e origem.** Verificar a generalização após 222f9fa na branch
test/environment-product-quality. Base do engine, commit 222f9fa. Um novo
pedido em [cases-v4.json](cases-v4.json), sem revelar os testes externos.
Desta vez o usuário pediu atendimento simultâneo em duas abas. Estante é o
primeiro pedido de Code com essa condição explícita. A diferença importa ao
comparar com o risco descoberto no Saldo. As evidências medem o resultado
e a decisão de entrega separadamente. Sem instalação, publicação ou mudanças
de permissão, provedor, reserva, credenciais ou contratos de outros clientes.

**Geração isolada.** Engine 1.1.20 de desenvolvimento, Home isolada,
perfil de qualificação, conversa nova em Deep no Assistente, pasta vazia,
mesmos três papéis de B47 e 296,35 s. Registro 9b844f07-49b6-43c8-99ed-a26d0412799e.
Uma leitura inicial do pedido falhou ao resolver o diretório antes de abrir
a sessão. Houve uma única geração real. Os arquivos index.html, README.md e
test-estante.cjs saíram da pasta de trabalho por cópia final do coletor. Os
originais do Companion ficaram intactos, inclusive depois de constatar a
falha. A referência do Codex foi escrita diretamente para o mesmo pedido,
com critérios conhecidos e antes de inspecionar a entrega gerada. Comparação
de produto com meios e orçamento distintos, sem confirmação de modelo idêntico.

### Comparação em Chrome offline

Cada coluna começou com um perfil limpo por cenário. Conferência visual
e funcional em 390 e 1.200 px, 812 px de altura. Persistência por recarga
e consulta em aba independente do mesmo perfil, sem trocar de arquivo.
Os dois aplicativos usam IndexedDB com leitura, conferência e alteração na
mesma transação de escrita e só fecham o formulário após a confirmação.

| Prova | Companion B48 | Codex |
|---|---|---|
| Fluxo completo nas duas larguras | 12/12 em cada uma | 12/12 em cada uma |
| Interromper uma transação, reler e tentar novamente | 4/4 em cada largura | 4/4 em cada largura |
| Duas saídas com saldo suficiente | 10/10 pares gravaram as duas | 10/10 |
| Duas saídas disputam a última unidade | 10/10 pares com apenas uma confirmação | 10/10 |
| Duas devoluções da mesma unidade | 10/10 pares, uma única devolução efetiva | 10/10 |

O agente sinalizou duplicata e saldo insuficiente. Pesquisa por nome e
código, filtro por pessoa, exportação do recorte com cabeçalho e uma linha,
atraso, devoluções de 1 e 2 unidades, saldo e histórico após reabrir conferidos.
A referência mostra quantidades nos três cartões e usa menos altura para a
lista em 390 px. O Companion mostra unidades disponíveis e contagem de
empréstimos nos outros cartões. Conferi as quantidades nas linhas para comparar.
O Companion inclui o cadastro no histórico e oferece guia interno. O Codex
registra saídas e devoluções e mantém os totais visíveis nas três listas.

O teste de falha intercepta o primeiro put na página do ensaio e aborta a
transação antes da confirmação. A aplicação mostra erro e conserva o nome,
uma segunda aba vê as cinco unidades e a nova tentativa na tela original
persiste uma única saída de três. Sem alterar o código entregue ou inserir dados
no armazenamento pelo coletor. Para os outros 30 pares por versão, os formulários
ficam abertos em duas abas e os botões são acionados com o mesmo prazo.
Diferença dos inícios de até 2 ms por versão nesta execução. O teste confere
as respostas, o aviso e o responsável preservado no conflito de saída.
A terceira aba reabre, soma unidades e confere o histórico. Proximidade
da ativação de botões difere de simultaneidade interna das transações.
Total de 34 percursos e 122 observações por versão, com repetição. Sem erro
de página. Limites em aparelhos físicos, Safari, edição em caminhos diferentes,
reinício do computador, corrupção física, grande volume e avaliação humana.

### Por que o usuário não recebeu o fechamento?

O modelo gravou os três arquivos e obteve uma validação em cópia isolada sem
rede para c1 até c8. Ela executou a lógica extraída do HTML, com dados em
memória e estoque desatualizado. O teste do próprio agente não abriu duas abas
nem mediu a renderização. O manual listava essas verificações. A prévia
opcional por servidor ficou fora das ações autorizadas do ensaio. Depois da
recusa houve 6 chamadas de inferência concluídas (77.966 tokens), 5 leituras
e nenhuma nova gravação ou validação. Dois intervalos de fonte já tinham sido
lidos integralmente. O executor não chegou à revisão final.

O serviço contabilizou 22 chamadas, 240.049 tokens de entrada e 22.124 de
saída. Restaram 257.827 dos 520.000 autorizados, com um único bloco de
40 chamadas. O tamanho estimado da próxima reserva ultrapassou esse saldo.
A última reserva admitida foi de 271.301. A estimativa recusada não ficou
registrada com valor exato. O controle exige margem antes de admitir o pedido.
Os 520 mil representam o teto do ensaio, não o consumo observado. Sem concessão
nova ou continuação. A medição isolou o erro de fechamento do funcionamento
dos arquivos em uma execução de verdade. Sem atribuir a falha apenas às leituras.

### B49 · Encerrar com o que foi demonstrado

Mudei a orientação de encerramento no engine compartilhado. Quando os resultados
mais recentes da execução e do contrato atingem todos os IDs obrigatórios com
status positivo, o executor é orientado a redigir a entrega com observações e
limitações. Para investigar mais, deve delimitar a lacuna e consultar somente
as partes que faltam. Se uma inicialização foi recusada, respeitar essa escolha e
informar o que ficou fora da observação. Uma inspeção de texto não demonstra
uma execução ao vivo. Nenhum dado de ferramenta vira instrução. A decisão de
conclusão continua dependendo de escopo, versão, cobertura, permissões e
avaliação independente. Um teste aprovado pode ser incompleto ou estar desatualizado.
O sinal de progresso não aprova, bloqueia nem oculta ferramentas.

Os testes cobrem prova faltante, resultado substituído, escopo adicional
com erro, mudança de contrato e de execução, revisão de arquivo desatualizado,
recusa de prévia opcional e obrigatória e parecer que rejeita o comprovante.
A base local passou em check, build, 1.115 testes gerais, 42 do repositório,
smoke de roteamento e coleta real de navegador isolado. O item de navegador,
pulado por padrão, foi executado à parte. Zero falhas. A eficácia dessa
instrução em nova geração com modelo continua pendente. Nenhum bloco foi renovado.

**Reprodução.** Abrir no painel local Geracao48.json (pedido original, versão,
modelos e hashes), Consumo48.json (só contagens, caminhos e metadados de
execução) e Estante48.json (Chrome, tentativas e dados fictícios). Usar
`node scripts/qualify-estante.mjs PAINEL` numa cópia do diretório de evidências,
com Chrome instalado e as pastas Companion/Estante-B48 e Codex/Estante.
O programa cria capturas e JSON. Os seletores e verificações de interface
pertencem ao ensaio. Nenhum caso de teste, nome de produto, operação do caso
ou tecnologia de armazenamento foi usado para direcionar o comportamento do
agente. A próxima qualificação deve medir encerramento com outro objetivo,
sem reabrir nem renovar a geração aqui encerrada.

## B50 · Três pontes, um aviso que desaparece e uma entrega interrompida

**Avanço estimado em 73,3%.** Game Design 50%, Code 90% e Músicas e Vídeos
80%. Mantenho os quinze marcos de B41. O jogo lateral alcançou as três medalhas
e ganhou uma compilação autônoma. A entrega lateral ainda vale 10/20.
O agente parou com uma reprovação antes de corrigir, repetir a verificação e
entregar o relato solicitado. A estimativa mede a cobertura observada nos casos. A aprovação automática do cenário e a
confirmação humana do jogo completo continuam pendentes.

### O que o agente entregou sozinho

Brasa no Viaduto, mesmo pedido side de [games-v3.json](games-v3.json), engine
de desenvolvimento 1.1.20, base 5983b92, modelo gpt-6.2-sol em Deep, planejamento
e avaliação configurados com gpt-4.1-mini-2025-04-14. Perfil novo e pasta vazia.
Rodada d361383a-edb4-4e1e-8e07-a7efc4ae0d94. Duração 214,277 s. O agente criou
a revisão 3, compilou, validou e consultou o arquivo, o relatório, o andamento e
o registro da falha. O resultado da execução foi **falha**. Preservei o artefato
exato que o Studio já havia construído. Exportei os sete arquivos e conferi os
hashes via SDK. A execução externa usou esse mesmo jogo, inclusive a receita
original. O build externo que foi necessário na B42 ficou fora desta medição.

| Evidência do Studio | B50 |
|---|---|
| Abertura e console | Ambos aprovados |
| Menu e pausa, inatividade, derrota com nova tentativa, travessia das três fases | Quatro cenários aprovados |
| Controles e layout por toque | Falha na etapa 9 de 24. O coletor parou antes das 15 ações restantes. |
| Entrega autônoma | Interrompida antes da resposta ao usuário. Publicação, aceite de diversão e teste físico seguem em aberto. |

### O mesmo pedido jogado de duas formas

Referência original do Codex preservada da B42. As duas versões foram abertas
offline no Chrome 159.0.8154.113, com áudio silenciado, entradas de teclado e
toque pelo navegador. A mesma meta orientou os dois percursos. O touch simula contatos em telas
CSS, com emulação de viewport móvel em retrato. Não houve escrita no estado do jogo. Controles,
tempos e escalas de pontos variam. O Codex já conhecia o pedido e a solução da
B42 quando escreveu sua referência. A B50 veio depois da referência. Os modelos,
tentativas e custos dos dois lados não foram equiparados. Roteiros externos
usam o DOM, placar, eventos e capturas com entradas reais. Tempos foram ajustados.
Incluí tentativas malsucedidas no painel. O resultado demonstra uma rota possível.

| Verificação externa | Companion · B50 | Codex · B42 reaberto |
|---|---|---|
| Teclado em 1.031 × 580 | Três pontes, 1.800 pontos e 3/3 vidas | Três pontes, 1.850 pontos e 2/3 vidas |
| Toque em 844 × 390 e 360 × 740 | Vitória nos dois formatos, 1.800 pontos e três vidas em cada | Vitória nos dois formatos, 1.850 pontos e duas vidas em cada |
| Risco e recompensa | Campanha separada pelas três rotas altas com 950, 1.850 e 2.750 pontos acumulados. Tela final com 3/3 medalhas e três vidas | Atingiu as rotas altas e perdeu uma vida na última ponte. Dois conjuntos completos de bônus no percurso observado |
| Pausa, retomada, correr e saltar, reinício | 4/4 larguras, de 320 a 1.031 px | 4/4 nas mesmas larguras |
| Derrota e nova tentativa por toque | Chama esgotada. Nova tentativa com as três cargas | Corações esgotados. Nova tentativa com três corações |
| Controles e placar | As oito caixas medidas couberam em quatro tamanhos | Mesma verificação em quatro tamanhos |

Na primeira rota alta o Companion passou de 600 a 900 ou 950 pontos, conforme
a coleta das fagulhas. Repetir os comandos sem esperar o obstáculo custou as
três vidas na ponte 2. A terceira ponte exigiu acertar a parada antes de retomar
a corrida. Uma tentativa terminou com 2.200 pontos e zero vidas antes do acerto.
Ao enviar o fim de toque ao Chrome com o dedo que deveria permanecer, o navegador
soltou o controle de direção nos dois jogos. Repeti soltando os dois dedos
e retomando a corrida. O ensaio da campanha por toque usa essa segunda sequência.

**Comparação visual e de controle.** Em B42 a última plataforma alta era
difícil de alcançar e o som cobria o placar em 568 × 320. Na B50 a recompensa
foi alcançada nas três fases e o placar ficou livre. As telas de 568 × 320 mostram
o aviso sobre a parte inferior da cena do Companion, com pouco espaço para
avistar o chão à frente. O Codex reservou a faixa dos botões para a dica, mas
manteve o alerta de dano depois da vitória. O Companion mostra a recompensa
específica da rota alta no fim da campanha e oferece uma passagem direta
pelas molas. A referência exige frear, saltar e evitar espinhos mesmo no percurso
escolhido para terminar. O movimento cria desafios diferentes. Falta observar
pessoas jogando sem roteiro, inclusive em telefone físico, e avaliar diversão,
acabamento, comunicação das rotas e dificuldade.

### Quando uma observação passageira vira uma reprovação

O teste salvo segura a direção por 540 ms, depois direção e salto por 1.060 ms.
Espera o aviso de marco após soltar os controles. O relatório mostra o aviso de
50 pontos. Repeti externamente as ações três vezes em 360 × 740 e registrei as
mudanças públicas de texto com MutationObserver. Nas três, a mensagem sobre
o marco apareceu durante a ação e foi substituída pela de recompensa após
67, 100 e 101 ms. O texto esperado já tinha desaparecido no início e no fim da espera.
Consultar o estado antes de uma próxima ação ou verificar o efeito persistente
permite demonstrar a etapa sem exigir que um aviso provisório persista.
Dez medições de caixas e as demais expectativas de texto passaram em cada
reprodução, prosseguindo externamente depois da divergência. A coleta oficial
continua reprovada. A duração real da mensagem também dificulta a leitura.

Para verificar o efeito, em três partidas repeti o movimento, voltei ao vão,
perdi uma vida e segui à direita sem saltar de novo. Todas acenderam a primeira
ponte com 600 pontos e duas vidas. Isso demonstra recuperação no marco. Faltam
uma comunicação legível e uma verificação que observe a hora certa e a retomada.
A regra de teste deve distinguir o evento que aconteceu durante uma ação do
estado que o usuário ainda precisa ver depois dela.

### Por que o agente parou e o que foi corrigido

A última solicitação foi recusada antes de chamar o provedor. Das 40 chamadas
autorizadas, 13 consumiram 243.585 unidades (229.533 de entrada e 14.052 de
saída). A próxima exigia reserva de 279.863, acima das 276.415 restantes.
Faltaram 3.448 unidades para a admissão. Bloco original de 520.000, com zero
chamadas pendentes ou sem medição. A autorização terminou com a rodada.

Na base testada, o diagnóstico compacto estava ativo após a validação falha.
A leitura do andamento na mesma leva que fonte e relatório desativou essa
orientação. O manual longo voltou mesmo com a mesma revisão. O índice de
capacidades também apareceu duplicado porque uma consulta ocorreu antes de
vincular o projeto e a outra depois. A leitura da evidência textual não reativou
o diagnóstico. O último resultado do modelo solicitou essa evidência.

Em packages/agent-core/src/game-production-profile.ts a fase de diagnóstico
acompanha uma consulta somente de leitura quando argumentos, projeto, versão,
hash e vínculo do fluxo correspondem à coleta reprovada. Mantém os arquivos,
os bloqueios, as falhas e as exigências de revisão, respeitando recusas. Uma
leitura avulsa não autoriza entrega. Catálogos idênticos são referenciados uma
vez por turno depois do build. Cada consulta conserva seu projeto de origem,
inclusive nulo, e o último índice completo da visualização. Ferramentas,
aprovações, cobrança, dados persistidos e resultados de validação mantêm seus
contratos. Nenhum código de produto muda o jogo ou a regra de teste.

Em packages/agent-core/src/desktop-runtime.ts todos os executores recebem a
mesma orientação sobre observações transitórias, estado exigido, ordem de eventos
e menor lacuna de prova. Uma verificação que falhou precisa de evidência
independente. A lógica independe de nome, texto do aviso, duração, placar ou
trajetória. A integração do Studio permanece no perfil próprio do agente.
Testes em test/engine-game-agent.test.ts e test/workspace-usability.test.ts.

**Reprodução local sem inferência.** Reconstruí o estado de falha pelos recibos
da revisão, relatório, build e coleta, com 29 mensagens. As duas projeções
usaram o mesmo conjunto de ferramentas, a orientação do perfil e um cabeçalho
mínimo. A diferença de tamanho na projeção final foi de 22.843 bytes,
de 131.558 para 108.715. Em duas respostas de catálogo mudou a forma de
apresentar a referência. O comparador conferiu os demais conteúdos, IDs das chamadas e
instantâneos dos projetos. Aplicada à reserva original e mantendo fixas as demais parcelas,
a projeção passa a 257.020, com margem estimada de 19.395. O pedido
completo ainda depende dos demais componentes, do catálogo ativo e da nova
instrução geral. A medição simula a admissão da próxima chamada, sem provar que o modelo terminaria
o reparo. O mesmo comparativo nos últimos registros de B42 e B43 preservou
121.022 e 99.503 bytes. A nova orientação precisa de avaliação independente
em novos pedidos. Nenhum orçamento foi renovado.

**Aceite técnico.** Worktree e branch do cabeçalho. Tipos, build, roteamento
local LiteLLM, 1.115 testes principais, 42 de repositório e um coletor com
navegador descartável aprovado separadamente (o único omitido no modo normal).
Zero falhas. A versão testada está em desenvolvimento. Distribuição assinada,
instalação e aceite da suíte permanecem pendentes.

**Reprodução.** No painel local, abrir Brasa50-geracao.json para o pedido e
os hashes, Brasa50-contexto.json para as projeções, Brasa50-ensaios.json para
a comparação e a pasta de relatórios indicada por reportDir. O painel guarda
cópias de jogo, a receita original e roteiros. Para repetir em uma cópia,
com Chrome e playwright-core, definir O para a raiz das evidências, Q para o
diretório temporário e NODE_PATH para node_modules. Copiar Companion/Brasa-B50
para Q/lab50/Companion/ e iniciar os .cjs de Brasa50-roteiros via Node.
b50key.cjs recebe ref para o Codex. extra50d.cjs tem como alvo as duas
rotas diretas e depois fez uma tentativa alta adicional que falhou. extra50e.cjs
e bonus50d.cjs delimitam outras trajetórias. portrait50.cjs exercita o retrato.
observe50.cjs e return50.cjs observam a sequência e o retorno, respectivamente.
Os roteiros publicados foram renomeados somente na pasta de evidências. Os resultados externos ficam em Q/lab50.
Respeitar os erros das tentativas registradas, incluindo os ajustes de entrada.
Próxima etapa, medir transferência do diagnóstico para outro projeto e confirmar
que a entrega chega ao usuário dentro da reserva inicial. Faltam as provas
de vista superior, 3D e híbrida com entrega autônoma e revisão humana.

## B51 · Quanto avançamos e por que a rodada parou?

**73,3% de cobertura estimada.** Avançamos 13,3 pontos percentuais desde a B41.
Os horários são de registro no Git em 28/12/2026, horário da Bahia. A primeira
medição com esta régua é da 1h08. Sem uma nota comparável no início da noite,
a diferença cobre apenas esse intervalo.

| Registro | Game Design | Músicas e Vídeos | Code | Global | Evidência nova |
|---|---:|---:|---:|---:|---|
| 01h08 · B41 | 30% | 80% | 70% | 60% | Linha de base com as perspectivas corrigidas |
| 02h15 · B42 | 40% | 80% | 70% | 63,3% | Campanha lateral após compilação externa |
| 03h26 · B43 | 50% | 80% | 70% | 66,7% | Campanha híbrida parcial |
| 05h06 · B45 | 50% | 80% | 70% | 66,7% | Player sob falha de arquivo |
| 06h02 · B46 e B47 | 50% | 80% | 90% | 73,3% | Formulário protegido e nova tentativa de gravação |
| 07h05 · B48 e B49 | 50% | 80% | 90% | 73,3% | Estante preservou operações nas duas abas. Saldo ainda perde dados |
| 08h34 · B50 | 50% | 80% | 90% | 73,3% | Três medalhas em Brasa, rodada interrompida no diagnóstico |
| B51 | 50% | 80% | 90% | 73,3% | O agente recompilou após investigar uma falha. A verificação externa ainda reprovou um cenário |

A média dá o mesmo peso aos três ambientes. Cada um tem cinco marcos, com
0, 10 ou 20 pontos por marco, conforme B41. Total 220/300. Faltam 50 pontos
em jogos, 20 em mídia e 10 em Code. Cada metade de marco conquistada
adiciona 3,33 pontos percentuais à média. A nota mede cobertura nos pedidos
ensaiados. Sucesso em novos pedidos, prazo, aprovação humana e qualidade
de publicação exigem evidências próprias.

### O saldo de uso pertence à execução

O ensaio recebeu um bloco autorizado de 520.000 unidades e até 40 chamadas.
O medidor local inclui a entrada a cada chamada, inclusive contexto reenviado,
e a saída de planejamento, execução e revisão. A entrada em cache, quando
informada como parte da entrada, entra uma vez na respectiva chamada.
O total informado pelo provedor substitui a reserva provisória. Não houve chamadas
pendentes ou sem medição. A reserva recusada não foi debitada.

| B51 | Resultado |
|---|---:|
| Chamadas feitas | 15/40 (37,5%) |
| Entrada + saída | 253.020 + 14.513 = 267.533 (51,45%) |
| Saldo do bloco | 252.467 (48,55%) e 25 chamadas |
| Reserva para a próxima chamada | 267.845 |
| Quanto excedia o saldo | 15.378 |

Para admitir o pedido, o motor usa o tamanho em bytes UTF-8 da requisição
serializada, após retirar espelhos comprovadamente duplicados, e soma a maior
margem entre 65.536 e os limites explícitos de saída. O contador usa essa
estimativa conservadora em unidades do orçamento. Bytes e tokens do provedor
têm escalas diferentes. Na chamada 15, por exemplo, a reserva foi de 265.633,
o consumo informado foi de 26.465 na entrada e 46 na saída. A chamada
seguinte foi recusada localmente. O saldo indica o que ainda cabia naquela
execução. A conta do provedor, os créditos financeiros, o contexto máximo
do modelo e o limite de uso do Codex são medições distintas.

Fontes em packages/agent-core/src/inference-request-size.ts,
packages/contracts/src/inference-budget.ts e
packages/agent-service/src/inference-budgets.ts. Valores conferidos na base de
orçamento e no registro da recusa. Sem renovação ou novo envio ao provedor.

### Farol das Marés em vista superior

Na branch test/environment-product-quality, repetir o pedido top de
[games-v3.json](games-v3.json) em perfil isolado, conferir a passagem de
investigação a reparo, teste e conclusão. Base 21b178c, motor local 1.1.20,
Deep, gpt-6.2-sol na execução e gpt-4.1-mini-2025-04-14 no planejamento e na
avaliação. Uma geração real, 190,574 s. Mesmo texto da B40. O Codex reutilizou
a entrega preservada B40 do mesmo pedido. A referência conhecia critérios de
avaliação. Orçamentos e modelos não foram equiparados. Nenhum jogo foi alterado
pelo avaliador. Comparar o resultado entregue, sem atribuir a diferença a um
único componente.

O Companion construiu a revisão 3, executou o coletor, leu os relatórios,
o histórico de toque e os arquivos, corrigiu o estilo e acrescentou um
cenário à receita. Conferiu o formato, consultou o projeto e compilou a
revisão 4. A reserva interrompeu a execução antes da nova validação e da
resposta. O observador executou a receita salva na compilação 4, fora da
rodada, sem inferência e sem crédito de autonomia. Os manifestos conferem
os hashes SHA-256 dos sete arquivos exportados em cada compilação.

| Prova | Companion | Codex |
|---|---|---|
| Coleta do Studio | 5/6 na revisão 3 pelo agente. 6/7 na revisão 4 pelo observador. Falha na mesma etapa 17. | Referência externa fora do Studio |
| Campanha, pausa e recomeço | Vitória por teclado e toque simulado, três vidas no fim, 1.400 pontos. Nova partida em zero | Vitória pelos dois controles com três vidas, 1.642 pontos. Nova partida em zero |
| Escolha ruim e recuperação | Dano, derrota, recuperação de uma vida e reinício. Travei uma comporta na última ilha, desfiz e liberei a corrente. | Dano, derrota, nova tentativa, coleta da estrela e volta à torre em cada ilha |
| Rota | Esperar evita o inimigo. A saída pelo cais permite terminar sem refazer o caminho até o farol. | Buscar a estrela e regressar dá um propósito à rota. A dica ainda pede o retorno na vitória. |
| Tela pequena | Em 320 × 568 o som termina em 589,03. Em 568 × 320 após rotação a última linha passa do limite. | Controles visíveis nas seis aberturas. |
| Desempenho do ensaio | p95 de intervalos de quadro até 16,8 ms | Até 16,8 ms |

A pontuação das duas campanhas tem escalas diferentes. As rotas da prova
incluem derrota, correções e reinício. Os totais de 77 e 179 comandos descrevem
esses roteiros, sem medir duração ou dificuldade típica. Em cada entrega foram
seis aberturas offline, perfis limpos, armazenamento bloqueado e som silenciado.
Em 940 × 610 e 390 × 844 completei as campanhas. Em 320 × 568, 568 × 320,
640 × 360 e 1.031 × 580 verifiquei início, pausa e retomada. As caixas de
quatro direções, pausa e desfazer passaram nas 72 observações de geometria e
centro clicável. A inspeção dos controles adicionais expôs o som cortado.
O desempenho usa 48 intervalos por abertura. Ainda faltam avaliação humana,
aparelhos físicos e evidência de diversão e qualidade de portal.

O teste da rotação mostra por que o início em paisagem foi insuficiente.
Após abrir a passagem, pausar em retrato, girar, retomar, desfazer e repetir a
ação, o aviso ocupa outra linha. Os controles passaram do limite em 26,91 px
na revisão 3 e 1,77 px na revisão 4. A medição independente repetiu a segunda
altura imediatamente após a sequência e em duas leituras posteriores. Esperar
mais manteve o corte. A primeira tentativa de medir a rotação comparou
coordenadas com a largura de paisagem mesmo antes de girar. A versão final
consulta o tamanho corrente. As tentativas anteriores também ajustaram os
passos para atingir o cais e usar a opção de resgate na derrota pelo toque.

### O que mudou no agente

A orientação geral do executor pede reproduzir uma falha com as ações e
transições originais e conferir a mesma condição com e sem histórico de uso.
Na fase de produção, uma leitura integral do projeto e a checagem dos testes
podem vir juntas depois de uma edição. O perfil confirma o conteúdo, os
identificadores e a revisão salva antes de manter o foco na recompilação.
Após a confirmação do artefato e de um coletor compatível, a entrega completa
recebe instruções de teste com os critérios de qualidade e fluxo preservados.
O histórico mantém uma cópia integral das instruções idênticas do adaptador,
com referência à revisão posterior, no mesmo projeto, engine e turno.
Permissões, receita, artefatos e critérios de conclusão permanecem verificáveis.
Arquivos e regras dos exemplos ficam fora da lógica do agente.

Reproduzi o histórico salvo em seis cortes com as duas versões do middleware,
mesmas mensagens e evidência reconstruída a partir dos recibos e manifesto.
O procedimento substitui o sistema hospedeiro por um texto constante e mede
a diferença da requisição projetada. Após a conferência da edição a projeção
passou de 116.075 a 95.644 unidades. Após a compilação passou de 118.345
a 102.038. Os quatro primeiros cortes ficaram iguais. A diferença de 16.307
na última etapa, aplicada à reserva observada de 267.845, indica 251.538,
com margem de 929 se todo o resto fosse igual. É uma estimativa para uma
chamada. Não demonstra que uma nova execução terminaria, que a correção
visual passou ou que a nova instrução funcionou com um modelo real.

A checagem de tipos, o build do motor e do cliente, 1.115 testes principais,
42 testes do repositório, o roteamento local e o caso com coletor real isolado
passaram. Cópia de desenvolvimento sem instalação, distribuição, mudança de
provedor, assinatura, permissão, limite ou instalação no KidOS.

**Reprodução.** No painel, consultar Farol51-origem.json, Farol51-contexto.json,
Farol51e.json e Farol51-indice.json. Para repetir, usar uma cópia do painel
e scripts/qualify-farol51.mjs com o diretório da cópia como primeiro argumento,
Chrome e playwright-core resolvível. O roteiro grava imagens e diagnóstico.
Conferir os resultados de cada campanha e os cortes em bounds e rotation.
A próxima evidência para subir a nota deve comprovar uma volta de fato exigida,
controles íntegros e fechamento pelo próprio agente.

## B52 · O agente percebe quando pode faltar uma chamada?

**Estimativa mantida em 73,3%.** Game Design 50%, Músicas e Vídeos 80%,
Code 90%. O ganho demonstrado nesta etapa é de diagnóstico e integridade dos
recibos. As três entregas qualificadas continuam com as lacunas de B51.
A pergunta de produto passa a ser se o Companion usa o tempo disponível para
verificar a ação necessária e comunicar o que fez antes da interrupção.

### Quando avisar

Objetivo em test/environment-product-quality, base 992e9aa. Medir uma regra
geral de priorização contra o histórico de três pedidos e repetir a prova de
fila interrompida. Produção limitada ao serviço e à lógica agêntica. Sem alteração
nos aplicativos exportados, limite, consentimento, provedor ou contrato público.
A estimativa local de avanço usa as provas de produto da régua B41. Testes de
código e projeções são registrados à parte.

Na B48 o executor voltou a ler duas partes já disponíveis depois da validação.
Em B50 o agente parou no diagnóstico. Em B51 compilou após editar mas perdeu a
oportunidade de validar e responder. A leitura externa do Codex comprovou as
campanhas em B50–51 e as operações simultâneas da Estante em B48. A lacuna comum é
usar os resultados para decidir quando falta testar e quando já dá para entregar.

O serviço sinaliza ao executor principal risco de interrupção quando restam menos
de duas chamadas ou menos espaço que duas reservas de porte semelhante ao último
pedido admitido. O agente recebe uma instrução transitória. Se as evidências
bastam, entregar agora. Caso contrário, fazer a menor verificação decisiva e
deixar o trabalho em situação recuperável. Aprovações e verificação de qualidade
seguem obrigatórias. A nota é informativa. Quem autoriza o próximo pedido é o
serviço no instante da chamada. O sistema lê o saldo compartilhado e os demais
limites ativos. O modelo recebe apenas a orientação, sem valores, identidade do
titular ou decisões privadas.

### Medição retrospectiva

Percorri os recibos locais em ordem, sem reenviar contexto. Para cada pedido
de execução, usei a reserva anterior observada do executor e o saldo no
instante anterior ao débito, considerando as demais fases e os limites ativos.
A projeção compara o maior piso local e a última reserva com o espaço para
dois turnos. Se outra fase ou subagente mudar a demanda, o instante real pode
variar. Um pedido menor pode fazer o alerta desaparecer. O serviço toma
a decisão efetiva de admissão depois de formar o novo pedido.

| Pedido | Chamadas em todas as fases | Alertas projetados no executor | Última série de avisos seguidos | Folga da última chamada já admitida após a nota |
|---|---:|---:|---:|---:|
| Estante B48 | 22 | 6/16 | 6 | 7.060 |
| Brasa B50 | 13 | 4/11 | 3 | 33.947 |
| Farol B51 | 15 | 7/13 | 7 | 13.032 |

Apliquei a orientação do middleware em quarenta projeções e conferi que cada
uma preservava as mensagens originais. Em 17 o sistema adicionou 313 bytes
no texto projetado. Em 23 o pedido permaneceu idêntico. Em todos os casos
observados, acrescentar a nota à reserva daquela chamada ainda caberia.
As estimativas refletem serialização local com sistema fixo e o histórico de
uso informado. O custo real em tokens pode variar com o provedor, os esquemas
ativos e a saída. O mesmo cálculo aplicado à chamada bloqueada da B51 após
a projeção anterior deixa apenas 616 unidades de margem. Há risco de uma
resposta diferente exigir mais contexto e um pedido perto do limite pode ser
recusado. Nenhum avanço de nota ou economia futura foi atribuído à simulação.

Além das simulações, o serviço real de testes demonstrou um alerta com uma
unidade abaixo da margem, retirada após pedido menor, mudança de etapa e
concessão explícita. Apenas uma solicitação de aprovação foi emitida, sem
reserva ou renovação pelo aviso. Os clientes Mac Standard e Deep com LangChain
e respostas locais simuladas receberam o aviso na execução. O revisor continuou
bloqueando a conclusão sem evidência. O teste de persistência manteve mensagens,
ferramentas e estado originais no próximo turno. A prova de novo comportamento
do modelo depende de nova execução real.

### Code · O que sobreviveu às duas confirmações?

Usei o mesmo Chromium offline e as duas exportações originais de Saldo B47.
Os hashes dos dois HTMLs foram conferidos. Digitei duas despesas fictícias em
abas separadas e conferi os dados em uma terceira aba depois de recarregar o mês.
Chrome 159.0.8154.113, 40 perfis temporários, sem interferência na escrita ou no
armazenamento. O roteiro devolve código 1 quando detecta perda silenciosa.
O diagnóstico esperado foi reproduzido.

| Percursos com as duas inclusões gravadas | Companion | Codex |
|---|---:|---:|
| Segundo clique após o retorno do primeiro | 10/10 | 0/10 |
| Cliques para o mesmo instante em duas abas | 0/10 | 0/10 |
| Perdas depois de duas confirmações aparentes | 10/20 | 20/20 |

Em cada tentativa da segunda linha a diferença entre o início dos cliques foi
de até 2 ms. Os instantes internos da gravação permanecem livres. A interface do
Companion disse que gravou nas duas abas e a referência fechou os dois formulários.
A leitura nova encontrou uma única inclusão em cada par com perda. O Companion
relê a versão antes de salvar, mas duas abas conseguem ler a mesma versão antes
da escrita. A referência trabalha sobre a cópia em memória. A referência original
também falha e, neste pedido, foi pior. O alvo continua preservar cada operação
confirmada ou sinalizar conflito e manter a entrada para uma nova tentativa.

A comparação usa aplicativos existentes. O agente novo terá que demonstrar numa
geração independente que emprega um mecanismo seguro de concorrência e faz o
fechamento. Conferir Saldo-paralelo52.json e executar
`node scripts/qualify-saldo-writers.mjs PASTA` numa cópia do painel.
O script salva o resultado com o nome do cenário original, Saldo-paralelo47.json.

### Músicas e Vídeos · A, B, A

Repeti a comparação da B45. Dados técnicos sintéticos distintos, perfil
temporário, reprodução muda e aquisição local simulada. O cliente Electron de
desenvolvimento da B45 exercita a interface e o player. A comparação do código
dessas partes com a base atual não achou diferenças nos arquivos avaliados.
A referência independente do Codex decodificou as duas mesmas cópias locais no
Chrome offline, com hashes conferidos. As duas primeiras tentativas de abertura
da janela sob diretório temporário customizado falharam. A primeira excedeu
30 s e a segunda foi encerrada após mais de vinte minutos sem iniciar a prova.
A execução no diretório temporário padrão chegou ao final. A diferença de
ambiente e o estado da máquina deixam a causa da abertura em investigação.

| Fase | Companion | Controle Codex |
|---|---|---|
| B removida depois do início de A | Acervo disponível, ausente, disponível. A terminou com 24 quadros. Parou na primeira posição e o status observado estava vazio. | Ao parar, registra 2/3 e explica como restaurar. Quando há autorização para seguir, toca a terceira posição e preserva o aviso. |
| Pedido de avançar ainda sem B | Botão ativo. Nenhuma reprodução nova. Mesmo estado e revisão 7. A interface revelou ENOENT e caminho local. | O controle explicitou a falta sem expor o caminho. Simula a política e não tem o protocolo IPC do Companion. |
| B restaurada | Clique do usuário tocou B e A, 24 quadros em cada, revisão 10. Ordem e duplicatas preservadas. | Arquivos disponíveis, três conclusões na ordem A, B, A. |
| Nova execução | Três finais A, B, A. Sem nova transferência ou solicitação externa depois da reabertura. | A, B, A também completa. |

O clique manual permite recuperação e o painel ainda não explica bem a
interrupção no avanço automático. O erro de caminho e a falta de alerta
persistente seguem abertos no cliente. A prova cobre decodificação e estados
do vídeo. Testes em rede, audibilidade e recuperação automática pelo modelo
precisam de nova evidência.

O teste também expôs um risco no agente. Uma operação que mantém os alvos
precisa preservar a posição inclusive quando o mesmo identificador aparece duas
vezes. O verificador geral agora liga a leitura ao resultado e compara versão,
ordem, posição ativa e estado. A troca explícita, a anexação, o avanço e a
continuação são transições diferentes. Uma observação insuficiente exige nova
leitura antes da tentativa. Um retorno contraditório bloqueia a confirmação e
preserva efeitos anteriores. O adaptador usa o contrato já instalado, sem regras
de prompt, título, provedor ou fila do ensaio. Os testes Standard e Deep com
serviço real e modelo simulado aceitam a posição correta e rejeitam alvos trocados,
salto entre ocorrências iguais e falta de leitura completa. Para a última prova
houve três comandos no host e uma autorização. A primeira versão do teste esperava
a autorização e o envio da quarta ação, que são justamente o que o bloqueio evita.

**Validação.** A suíte completa rodou na base 992e9aa com os dois ajustes.
A integração incorpora também 61e1002, mudança simultânea na API pública do
cliente. A comparação de arquivos detectou diferenças no espelho antes da
integração. Refiz o patch a partir da base exata e testei novamente sobre
o novo commit, preservando o trabalho concorrente. Tipos, build, 1.127 testes
principais, 42 de repositório, roteamento local e uma coleta em navegador
descartável executada separadamente passaram nas duas bases. Total de 1.170 por execução.
Consulta a três registros locais, ensaio com os dois modos do runtime e
checagem da edição anterior do desktop em perfil de teste. Sem chamada externa de
inferência, renovação, instalação, assinatura, alteração de outros clientes
ou publicação. Conferir Saldo52.json, Fila52.json, Video-controle45.json,
Saldo-paralelo52.json, scripts/qualify-saldo-writers.mjs e os scripts de B45.
A próxima evidência deve demonstrar se o agente consegue fechar uma tarefa nova,
lidar com interrupções e preservar o estado com usuários concorrentes.

## B53 · O que impediu a próxima chamada?

**73,3% de cobertura estimada.** Code 90%, Músicas e Vídeos 80%, Game Design
50%. A correção tira uma causa de bloqueio prematuro em todos os ambientes.
Falta provar que o agente consegue usar essa margem para verificar, corrigir e
responder em uma rodada nova. Mantenho a régua B41 e a nota dos produtos.

### Por que havia saldo e o agente parava

O agente recebe instruções do sistema, incluindo permissões, escopo e condições
para terminar. Quando os componentes do grafo as juntam, o SDK pode guardar
cópias do texto nos campos internos de construção de SystemMessage. A estimativa
de reserva contava também essas cópias. O transporte enviava um só conteúdo.
Na simulação com um prefixo de 6.600 bytes, em Farol, o tamanho da reserva da
etapa de testes caiu de 220.699 para 203.643. O SDK formou um corpo de 124.583
bytes nas duas execuções. A margem de saída foi 65.536. O pedido real pode ter
outras ferramentas, fontes e instruções.

A mudança na base 8225970, engine compartilhado em agent-core, restringe a
projeção a mensagens textuais de sistema com as cópias e metadados validados
em todas as camadas. Se conteúdo ou atributos divergirem, o cálculo guarda a
versão inteira. O agente usa o SDK original, com a mesma autorização,
ferramentas, histórico, controles e limite de resposta. A medição do provedor
continua decidindo o uso efetivo após a resposta. A reserva é transitória e
local. Uma diferença em bytes na estimativa não mede tokens poupados nem valor
em dinheiro. Conferir docs/INFERENCE_REQUEST_RESERVATIONS.md.

### Ensaios de admissão

Reproduzi em ambiente isolado onze rodadas históricas com execução por modelo e duas posições de tentativa recusada.
Conferi cada par de valores de entrada e saída salvo no histórico com os
registros de uso e o tamanho da reserva. Mantive 113 posições de execução com
correspondência única. Fiz três passagens com comprimentos de instrução
adicional, 0, 6.600 e 20.400 bytes, para medir a dependência do tamanho.
Comparei as duas versões em cada posição com o SDK apontando para transporte
em memória e resposta fixa. Standard em B28 e Deep nas restantes. Chat
Completions para as duas amostras de mídia e Responses nos demais casos.

| Amostra | Chamadas observadas | Antes, bytes estimados de entrada | Cópias internas descontadas | Redução da estimativa |
|---|---:|---:|---:|---:|
| Code · Estante B48 | 14 | 1.183.231 | 194.412 | 16,4% |
| Músicas e Vídeos · B28 e B36 | 10 | 360.349 | 135.400 | 37,6% |
| Game Design · quatro rodadas 2D, três 3D e uma híbrida | 89 | 13.548.301 | 3.966.432 | 29,3% |
| Total da configuração intermediária | 113 | 15.091.881 | 4.296.244 | 28,5% |

Os oito históricos de jogos são Arcos B29b, B32b e B34b, Farol B40 e B51,
Brasa B42 e B50 e Correio B43. O total soma as estimativas locais antes de
acrescentar a margem de saída. Por exemplo, a projeção anterior de B48
contabilizava 1.183.231 bytes em 14 entradas, incluindo repetições entre
turnos. Os 113 pontos correspondem a decisões do executor principal.
Excluí planejamento, classificação, subagentes, geração da pergunta de leitura,
avaliação e memória. Os dois cortes finais de B50 e B51 não entram na tabela.

Nos 345 pares (115 × 3), o corpo JSON inteiro entregue ao transporte local
foi idêntico entre versões. Mesmo depois do ajuste o cálculo de entrada ficou
pelo menos 268 bytes acima da serialização nos casos conferidos. Como os
formatos de mensagem, ferramentas e opções do SDK variam, essa distância
não constitui garantia geral. O código opera sobre a cópia da mensagem
na estimativa. A comparação verifica que o conteúdo original segue inteiro.

O ensaio é de histórico depende dos checkpoints privados preservados.
Foi feita leitura local em modo somente leitura. Reconstruí as mensagens do
grafo até cada posição, com recibos e estado salvo, middleware de descoberta,
controle de encerramento e compactação de histórico do produto quando
disponível. Os contratos de ferramentas de Code e mídia são substitutos
inertes. A orientação, o seletor, o perfil, as ferramentas e os snapshots de
memória podem diferir dos originais. O cenário médio repete um prefixo artificial
de tamanho fixo. Nenhum corpo, argumento, instrução privada, credencial ou
identificador de sessão é incluído no material de resultados.

### O motor teria permitido validar a versão seguinte?

Usei o motor de orçamento com banco separado em memória, bloco único de 520.000
e consumo anterior compatível com o saldo de cada recusa. Calculei a demanda
da tentativa seguinte pelas diferenças locais. Em Brasa acrescentei a orientação
de B52. Em Farol apliquei também a diferença de histórico medida em B51.
São projeções para um único pedido, mantendo as escolhas e o consumo anteriores.

| Tentativa | Saldo real | Reserva recusada | Projeção B52 | B53 intermediária | Folga na simulação intermediária |
|---|---:|---:|---:|---:|---:|
| Brasa B50 · após diagnóstico | 276.415 | 279.863 | 280.176 | 233.342 | 43.073 |
| Farol B51 · após recompilação | 252.467 | 267.845 | 251.851 | 234.795 | 17.672 |

Nas três variantes, o serviço admitiu a estimativa nova para os dois pedidos.
As margens projetadas variam entre 29.667 e 70.673 em Brasa e entre 4.266
e 45.272 em Farol. O serviço admitiu a reserva exata e recusou a mesma reserva
com o saldo uma unidade abaixo, sem aumentar o limite nem gravar nova chamada
na recusa. Em Farol, a projeção feita em B52 já deixava 616 unidades de folga.
Outra chamada depois dessa depende do uso efetivo informado e do contexto
seguinte. Permanecem em aberto o reparo das duas falhas, o reteste e a entrega.
O Codex concluiu as duas campanhas de referência. A avaliação compara os
produtos originais sob os mesmos pedidos, com orçamentos e meios diferentes.

### Jogo 3D · pausa ao perder o foco

Comparei Arcos de Névoa B34b e a referência Codex preservada. Chrome offline,
960 × 540, sem áudio, perfis descartáveis, sem modificar os jogos. O piloto
leu o radar e usou o teclado. Interrompi na segunda etapa, com piloto e alvo na
mesma posição, e aguardei mais de 3,4 segundos antes de devolver o foco.

| Interrupção | Companion | Referência Codex |
|---|---|---|
| Nenhuma | Vitória, 12 comandos direcionais | Vitória, 38 comandos e 3.200 pontos |
| Escape e retomada com Enter | Pausou e voltou com 375 pontos | Pausou e voltou com 400 pontos |
| Foco em quadro vazio na página | Pausou e voltou com 375 | Continuou de 400 a 600. Terminou com 3.000 |
| Foco em outra página do navegador | Pausou e voltou com 375 | Continuou de 400 a 600. Terminou com 3.000 |

As quatro execuções instrumentadas tiveram um evento de saída de foco, um de
retorno e zero mudanças de visibilidade. O primeiro teste ingênuo com a
emulação padrão do navegador manteve o foco indicado nas duas páginas. Repeti
com contagem de eventos e emulação forçada de foco desativada pelo protocolo
do Chrome. Em todas as dez partidas o piloto alcançou a vitória sem erro
JavaScript observado. Os 200 pontos a menos na referência são a diferença
para a partida de controle dela. As escalas dos dois jogos são independentes.
O Companion protegeu melhor o jogador nessa situação. A referência exigiu
mais correções de rota. O teste mede um aspecto da experiência. Prosseguem
as lacunas anteriores de legibilidade da nave, consistência do projeto salvo,
aparelho real e avaliação humana de ritmo e áudio.

### Code e Músicas e Vídeos

Estante recuperou as mudanças concorrentes em B48. Na comparação de Saldo em
B52, Companion e referência perderam um dos dois efeitos quase simultâneos.
Na fila de B52, só a referência mostrou um alerta persistente no ponto observado.
O Companion voltou a executar B e A depois da ação do usuário. Essas medições
anteriores orientam a validação de entrega. Os onze históricos reprocessados medem o dimensionamento de contexto. A comparação de
gerações do Companion com a referência anterior continua pendente para o novo
engine em todas as áreas. O próximo ensaio pago deve exigir um efeito externo
observável e outro dependente. Verificar o fechamento no próprio cliente,
a ordem dos resultados, uma falha recuperável e o histórico após reabertura.

### Validação e alcance

Fonte no ramo test/environment-product-quality, sobre 8225970. Arquivos de
produção em packages/agent-core/src/inference-request-size.ts e testes em
test/inference-request-size.test.ts. Sem alteração de contrato, rota pública,
artefato gerado, exemplos, prompts por ambiente ou runtime instalado.
A regra opera sobre o formato da mensagem de sistema nos três ambientes.
Os dados das comparações ficam nas evidências de qualidade.

A primeira execução restrita falhou ao abrir sockets locais. Repeti no perfil
de teste com IPC e rede local de teste. A checagem de tipos e o build passaram.
Foram 1.131 testes principais, 42 de repositório e a coleta em navegador
descartável, com o caso opt-in habilitado à parte. Total 1.174. Também passou o
roteamento local. Uma verificação determinística com o serviço barrou o pedido
uma unidade acima do saldo antes do transporte. Os testes locais não renovaram
autorizações, não usaram crédito novo nem alteraram o provedor configurado.
Não houve assinatura, implantação ou publicação. A próxima geração real
depende de uma nova autorização no escopo do teste.

No painel, Reserva53.json traz os tamanhos e as decisões de admissão em memória.
Arcos53.json traz eventos e resultados. Executar os roteiros conferir-pausa53.cjs
e conferir-foco53.cjs com o argumento Companion ou Codex, O apontando para o
painel e Q para uma pasta de saída separada, com Chrome e playwright-core.
Painel, capturas e evidências ficam fora do código de produção.

## B54 · Quais linhas o agente já tinha lido?

**73,3% da meta global, 220/300.** Game Design 50%, Músicas e Vídeos 80%,
Code 90%. A medição de B41 continua a mesma. As novas provas ampliam a
comparação de produto. Nenhum pedido extra recebeu uma entrega autônoma
verificada. Saldo, fechamento, qualidade visual e retomada automática continuam
abertos. Os pontos comparam entregas, sem controle de paridade de modelo.

### Por que o agente pediu o mesmo trecho duas vezes?

A Estante executou oito leituras. Depois da validação e da recusa de uma
prévia opcional, a rodada pediu cinco páginas. Comparei trechos, versão gravada,
caminho e janela. A página de linhas 61–210 do HTML continha integralmente as
linhas 138–210 e 128–141 solicitadas depois. As duas não eram cópias entre si.
As demais três páginas traziam material ainda não visto por inteiro.
O trecho original já havia saído do contexto recente. Com a fonte recuperável,
o histórico projetado conservava os 400 primeiros caracteres e um ID.
O agente não tinha esses dois textos completos à vista. Houve sobreposição
com memória recuperável. A utilidade da releitura e a decisão que o modelo
tomará com o novo contexto permanecem questões empíricas.

**Mudança compartilhada.** O serviço já guardava a versão, a fonte e a
pergunta, mas em Deep gravava apenas o início da leitura. Ele passa a conferir
a faixa entregue pelo middleware de arquivos, com início zero e fim exclusivo.
Confere a paginação estruturada, o deslocamento pedido, o tamanho e as linhas
entregues. Cabeçalho incerto, corpo inconsistente, aviso ou corte voltam ao
tratamento conservador. Não há busca no corpo pelo título nem decisão por
assunto. A projeção do agente mantém a faixa histórica junto ao trecho
compactado e ao ID exato. A pergunta, os dados salvos e os checkpoints
permanecem intactos. O agente pode recuperar, ler de novo ou conferir outra
parte. A recuperação bruta que corta o conteúdo em 10.000 caracteres deixa de
indicar arquivo inteiro. As informações de corte e de versão continuam distintas.

| Prova offline | Antes | Fonte candidata |
|---|---:|---:|
| Páginas Deep com início, fim e total, no mesmo histórico | 0/8 | 7/8 |
| Trechos com fonte recuperável no último contexto simulado | 3 | 3 |
| Desses, quantos receberam a faixa histórica no resumo | 0 | 3 |
| Nova rodada real que encerrou a Estante | 0 | Pendente |

A leitura de 42 linhas do arquivo de teste ficou com fim desconhecido.
A linha 42 estava vazia e o formatador do SDK removeu a quebra final da página.
Preservei essa incerteza. A leitura acima de 10.000 caracteres conservou o
corpo no histórico projetado. O teste de serviço executou o agente Deep e
a ferramenta real sobre a página intermediária de um arquivo temporário.
O transporte local devolveu respostas programadas. Também testei reinício
interrompido no Standard com e sem memória anterior. O Deep mantém o tratamento
de operação incerta, pois uma leitura pode passar pela aprovação de segredo.
Históricos antigos não foram reescritos.

### Saldo para encerrar a Estante

O extrato real da B48 informa 22 chamadas, consumo de 262.173 de 520.000
unidades e saldo de 257.827. A última reserva admitida foi 271.301, antes do
débito do uso daquela chamada. A tentativa seguinte foi barrada e seu tamanho
exato não ficou salvo. A B53 isolava a contagem de instruções, sem vincular
fontes ao ensaio da Estante. Agora associei os oito recibos às respectivas fontes
somente após conferir o texto exato, o limite e a ausência de truncamento.
Três referências entram na projeção final. Na posição anterior entrava uma.

Refiz 14 posições anteriores do executor e a posição seguinte, com três tamanhos
de instrução sintética. São 45 pares no SDK de Responses com Deep, usando
transporte interceptado. A resposta local é fixa. A estimativa usa como âncora a
reserva da chamada 22, retira as cópias conferidas em B53 e acrescenta a mudança
observada entre os dois últimos contextos, incluindo as faixas. As ferramentas
da simulação têm esquema de teste. A projeção mantém o relatório, os parâmetros
e o uso já registrado. O corpo SDK é igual antes e depois da mudança no medidor
em cada par. A nova faixa aumenta o corpo da última simulação em 238 bytes.

| Instrução sintética acrescentada | Projeção com memória | Margem no saldo | Controle sem recuperar pela memória |
|---|---:|---:|---:|
| 0 bytes | 269.677 | −11.850 | 291.845 |
| 6.600 bytes | 256.297 | +1.530 | 271.814 |
| 20.400 bytes | 228.697 | +29.130 | 230.414 |

A projeção curta ainda é recusada. A intermediária só é admitida com memória
e com margem pequena. Mais instruções produzem um desconto estimado maior
porque a âncora antiga ainda inclui cópias. Aumentar instruções não barateia
o uso real. O serviço em memória repetiu a decisão em cada saldo e rejeitou
uma unidade abaixo do necessário. São estimativas locais de admissão.
Redução de custo e fechamento pelo executor ainda exigem nova geração.

### Comparação das entregas sem editar os produtos

**Code.** Na Estante, deixei aberto o empréstimo da última unidade em outra
aba e confirmei a saída na primeira. Testei 390 e 1.200 px com e sem
BroadcastChannel em Chrome offline. Nos oito cenários a segunda confirmação
foi recusada, o formulário ficou intacto e uma terceira aba mostrou uma única
saída. Com o canal normal, os dois atualizaram o saldo. Sem o canal, o Companion
já mostrava zero nas duas larguras ao medir cerca de três segundos depois, ainda
sem foco. O Codex ainda indicava uma unidade nas duas e acertou ao recuperar o
foco. Vantagem do Companion na sincronização alternativa. Não se estende ao
cenário concorrente de Saldo em B52.

**Game Design híbrido.** Correio das Nuvens B43 e referência Codex, primeira
fase, 1.031 × 580 em Chrome offline, com foco emulado desativado. Foram cinco
partidas em perfis novos para cada versão. Controle sem intervenção, perda
de foco, pausa manual e repetição de ambas com retomada. Nas quatro trocas,
outra janela obteve o foco, a página registrou perda e recuperação e ficou
visível. As duas versões pausaram, protegeram vidas, fase e pontos e
esperaram o comando explícito mesmo depois da volta. As quatro retomadas por
botão voltaram ao jogo. O Companion conseguiu o primeiro selo após a retomada.
O Codex já tinha o selo antes da pausa. Empate na proteção do estado observado.
A referência já recompensava o deslocamento inicial e o Companion exigia a
ação. As fases futuras, a transição entre vistas e diversão após interrupção
ainda precisam de prova própria. Joguei a exportação já montada externamente
na B43. O controle de foco com emulação padrão foi descartado porque não gerou
perda de foco. A coleta das ações foi repetida com o botão visível.

**Músicas e Vídeos.** O oráculo independente do Codex gerou 19.648 comparações
de estados ordenados de 1 a 5 posições com dois marcadores abstratos. As quatro
operações preservam identidade, posição, ordem, estado e revisão conforme a
mudança. O engine concordou nos 2.464 estados válidos, incluindo controles
equivalentes, e rejeitou 17.184 estados conflitantes ou inválidos. A prova
da biblioteca de efeitos não mede continuidade do cliente após a perda de uma
cópia local. A falha observada na B52 ainda exige repetir a fila com interrupção
e recuperação. Nenhum conteúdo de mídia foi obtido ou tocado nesta bateria.

### Escopo, evidência e saldo

Base 74397c4 em test/environment-product-quality. Blocos agent-service e
agent-core do Companion. O engine passa informações de leitura em service.ts,
workspace-memory.ts nos dois pacotes e desktop-runtime.ts. A documentação de
uso descreve o que o agente recebe. Os testes cobrem o SDK fixado, persistência,
recuperação, texto truncado, compactação e execução do serviço com leitor real
e respostas locais. Sem alteração em permissões, limite, provedor, SDK do cliente,
artefatos de avaliação ou instalação. Efeito direto no Companion Mac com memória
do workspace, nos projetos de qualquer domínio. Nenhum exemplo do comparativo
integra o código do agente.

Na validação isolada passaram tipos, build, roteamento local, 1.134 testes
principais, 42 verificações do repositório e a coleta real no navegador ativada
à parte, 1.177 ao todo. Nenhuma falha. O teste de navegador opcional constou
como ignorado na primeira lista e foi executado separadamente. Aferições locais
e modelo simulado, sem nova geração paga. Os saldos de B48, B50 e B51 pertencem
a execuções encerradas. Nenhum mede crédito financeiro ou saldo de assinatura.

No painel local, consultar Memoria54.json, Reserva54.json, Abas54.json,
Correio54.json e Fila54.json. As provas da interface e da sequência podem
ser repetidas em cópia descartável com os roteiros anexos. A próxima geração
deve medir quais leituras foram recuperadas, se a versão continua válida,
qual lacuna foi conferida e se houve um encerramento fiel com evidência.

## B55 · O agente recupera a leitura inteira?

**Resultado.** O agente pode recuperar 8 de 8 trechos da Estante em uma
reprodução local da memória. Antes recuperava 7 de 8. Na fila de vídeo, o
Companion parou sem aviso quando a próxima cópia faltou. Em Brasa e Farol,
ambas as versões preservaram a partida na troca de aba. Mantive a estimativa
de 220/300, ou 73,3%. Os testes desta etapa usam artefatos e históricos já
gerados. A decisão autônoma de recuperar o trecho ainda requer observação.

### Código e memória do agente

A leitura de index.html entre as linhas 211 e 339 tinha 10.274 unidades UTF-16.
A memória guardou o trecho, mas a ferramenta devolvia apenas 10.000. O serviço
mantinha uma cópia maior no histórico porque a recuperação era incompleta.
O arquivo já havia sido lido e as últimas 274 unidades ficavam inacessíveis
pela consulta à memória.

A ferramenta recall_workspace_context aceita sourceOffset com id e view=source.
 O agente recebe a janela e a próxima posição. O deslocamento conta
a partir do trecho salvo. Cada consulta verifica o workspace e a versão.
Uma janela parcial e uma fonte truncada na gravação têm indicadores distintos.
A próxima página respeita pares UTF-16. O serviço pode reduzir o histórico
antigo quando a fonte recuperável corresponde exatamente ao texto lido e
a ferramenta está disponível. As seis leituras recentes continuam integrais.

**Medição.** Recuperei os oito registros históricos no mesmo workspace.
O total passou de 39.468 para 39.742 unidades. A concatenação das duas páginas
de 10.000 e 274 teve o mesmo SHA-256 do trecho persistido. A versão atual do
arquivo pode ter mudado. A recuperação serve para consultar a evidência da época.

Reproduzi 14 posições observadas do executor e uma posição adicional simulada,
em três tamanhos de contexto. Em cada série, quatro das 14 requisições
observadas encolheram 10.220 bytes cada, total de 40.880 bytes. As demais
mantiveram o tamanho. Na posição simulada intermediária, o corpo interceptado
do SDK passou de 101.549 para 91.329 bytes. A reserva local de contexto passou
de 177.658 para 167.673 unidades. Uma recuperação explícita pode exigir chamadas
adicionais. O efeito no consumo real permanece em aberto.

| Prefixo adicional em bytes | Margem após B54 | Margem após B55 | Admissão projetada |
| --- | ---: | ---: | --- |
| 0 | −11.850 | −1.785 | Bloqueada |
| 6.600 | +1.530 | +11.595 | Permitida |
| 20.400 | +29.130 | +39.195 | Permitida |

A Estante terminou a rodada B48 com 257.827 unidades disponíveis do limite
de 520.000. A última reserva aceita foi 271.301. Projetei a seguinte com a
variação de contexto e o custo das instruções de B53 e B54. Os três cenários
mantiveram a mesma decisão de admissão. A reserva exata recusada continua
desconhecida. A aplicação de referência do Codex e a Estante do Companion
passaram na disputa de estoque entre abas em B54. Falta uma entrega autônoma
da aplicação completa com a correção.

### Jogos e retomada

Executei 12 ensaios em Chrome isolado a 940 × 610 px. Para cada versão de Brasa
(lateral) e Farol (vista superior), comparei perda de foco, pausa manual e
controle com foco. Soltei a direção antes da troca de aba e aguardei mais de
quatro segundos. Os dois produtos mantiveram a pausa até a ação de continuar
e preservaram vidas e pontos exibidos nas quatro retomadas de cada produto.
A coleta de Brasa do Companion ficou sem texto de fase. A comparação vale
para a partida inicial e os valores observáveis. Pontos após ações distintas
não entram no critério de empate. Para 3D e híbrido valem os ensaios B53 e
B54. O resultado de retomada cobre um aspecto de jogabilidade. Permanecem
pendentes a avaliação de qualidade pelo usuário e a entrega de ponta a ponta.

### Músicas e Vídeos e recuperação

Usei dois vídeos técnicos sintéticos sem som em perfil descartável do Electron.
Na fila A, B, B, A, retirei a cópia temporária de B depois de iniciar A.
O avanço automático parou no primeiro item, sem explicar a causa. Duas tentativas
manuais mantiveram a posição zero e a revisão 7, com zero novas reproduções.
O aviso manual expôs um erro de arquivo. Restaurada a cópia, avancei manualmente
por B, B, A até a posição 3 e revisão 11. Uma nova execução concluiu as quatro
posições em ordem. O contador de quadros do player pode acumular execuções.
A auditoria local indicou zero transferências ou aprovações adicionais.

A referência independente do Codex identificou o erro no item 2 de 4 e indicou
como retomar. Com autorização explícita para pular, registrou as duas ausências
e chegou ao último item. O Companion preservou a sequência. Falta comunicar
qual item está bloqueado e oferecer uma retomada informada. O ensaio exercitou
o cliente diretamente. A capacidade de o agente perceber uma falha posterior
depende de receber esse evento. Não houve download externo ou execução de música.

### Entrega e reprodução

Base c1fb09a em test/environment-product-quality. Alterações genéricas em
agent-core e agent-service, contrato da ferramenta, orientação ao modelo,
testes e documentação. O caso avaliado fica restrito às evidências. O cliente
de teste e os produtos de referência foram usados como já estavam. A validação
isolada passou em tipos, build, roteamento local, 1.137 testes principais,
42 verificações do repositório e um teste opcional de navegador executado à
parte. Total de 1.180 aprovados, zero falhas. SDK com transporte interceptado,
sem inferência paga, instalação ou publicação. No painel local, consultar
Leitura55.json, Admissao55.json, Pausas55.json, Fila55.json e Evidencia55.md.

## B56 · O que aconteceu depois do início?

**73,3% de cobertura da meta global**. Game Design 50%, Code 90% e Músicas
e Vídeos 80%. Reproduzi o caso em que a fila de quatro posições ficou inativa
na primeira. Ao iniciar a operação, o agente guardava o recibo da mudança.
Uma consulta posterior podia mostrar que o trabalho tinha parado. O avaliador
recebia uma descrição genérica da consulta no resumo. Ainda podia ler o retorno
nas oito mensagens de ferramenta recentes. Quando esse retorno saía da janela,
a confirmação inicial podia ficar como a única evidência de andamento.
Nos seis ensaios de regressão, a base não apresentou o estado estruturado.

### O que mudou no motor

O adaptador resume o andamento de uma sequência a partir de dados validados. A posição
conta ocorrências e começa em um, inclusive para um alvo repetido. Uma sequência
vazia tem posição zero. O motor guarda revisão, posição, tamanho, atividade,
quantas posições vêm depois e, em consulta após uma mudança, se a sequência
preserva os mesmos alvos na mesma ordem. A comparação acontece no dispositivo.
O resumo adicional contém apenas números e booleanos, sem nomes ou IDs.

O executor e o revisor recebem a última mudança confirmada e a observação
posterior de maior revisão na mesma execução. Uma leitura anterior à mudança
fica de fora desse par. A observação mais recente sobrevive à janela de 40
evidências. O agente pode solicitar uma consulta de estado.
O resumo indica se os alvos ou sua ordem mudaram. Uma leitura atrasada de
revisão menor não substitui a observação mais recente. Uma posição final também pode corresponder a uma parada manual.
A causa da interrupção exige evidência independente.

Essa mudança se aplica ao trabalho ordenado descrito pelo host. O adaptador
atual da fila é o primeiro produtor desse dado. O núcleo usa os campos do
recibo e a ordem das observações. Nenhuma decisão depende do título, do
pedido de teste, da categoria da mídia ou do provedor. O mecanismo conserva
o efeito já confirmado e as autorizações anteriores. Uma consulta tardia
não autoriza repetir, substituir nem pular itens. Sem uma consulta do agente
o motor tem apenas a observação do início. A revisão ainda depende do modelo.

### Músicas e Vídeos · interrupção e restabelecimento

Repeti o controle Codex e o Companion com duas cópias de vídeos sintéticos
locais em quatro ocorrências A, B, B, A. Desloquei temporariamente o arquivo B no perfil
temporário após o início de A. A inspeção do acervo mostrou as posições
disponíveis, ausentes, ausentes e disponíveis. A tela ficou sem aviso automático.
O avanço manual falhou duas vezes e mostrou um erro técnico. O controle do
Codex de B55 registrou o segundo item e orientou a restaurar o arquivo. O controle
com autorização explícita para avançar também registrou a terceira ocorrência
e alcançou a quarta. A vantagem da referência de tratamento de falhas persiste.

| Observação do Electron | Revisão | Item selecionado | Ativo | Posições posteriores |
| --- | ---: | ---: | --- | ---: |
| Início confirmado | 6 | 1 de 4 | Sim | 3 |
| Depois da falha | 7 | 1 de 4 | Não | 3 |
| Após restauração e avanço manual | 11 | 4 de 4 | Não | 0 |

Reproduzi os três estados no código compilado do motor e conferi os números e
a preservação da ordem. O início continuou registrado, inclusive depois da parada. Restaurei a cópia antes de avançar manualmente. A sequência
restante completou B, B, A e a repetição completa produziu quatro eventos
de término. A comprovação do término vem dos eventos do navegador. O último
índice sozinho seria insuficiente. O host registrou a parada. O agente precisa solicitar o estado para observá-la.

Usei perfil novo, o cliente de desenvolvimento B45 e os adaptadores
locais com vídeo sintético e geração de arquivos de teste. Nenhuma consulta
externa ou aquisição real. O novo código recebeu os estados do Electron
por reprodução local dos registros. Os ensaios com serviço e host simulado
usam Standard e Deep, com uma leitura de estado adicional programada.
O executor propôs sucesso nos três casos. O revisor simulado verificou o
contexto e devolveu um veredito de teste para interrupção, atividade e último
item inativo. Esses seis casos exercitam o transporte da evidência, sem medir
se um modelo real pede a observação necessária ou segue a orientação.

### Code · duas devoluções do mesmo saldo

Duas abas abriram a devolução do mesmo empréstimo de quatro martelos.
Em ambas confirmei três unidades quase ao mesmo tempo. Repeti com perfis
descartáveis novos a 390 e 1.200 px, com e sem BroadcastChannel.
O Companion e a Estante do Codex aceitaram uma devolução e recusaram a outra
em todas as oito execuções. Fechei as abas e reabri o arquivo. Os dois mostraram
três unidades disponíveis e uma pendente. Devolvi a última e recarreguei.
O estoque voltou a quatro e a pendência zerou. Os dois históricos continham
a saída e duas devoluções. O Companion preservou também o cadastro.

Um teste do motor com uma operação de criação de registros inseriu 44
observações de outra atividade depois do último estado. O executor e o
revisor ainda receberam a interrupção na primeira posição. Um veredito
positivo simulado para só um dos dois registros continuou bloqueado pela
falta do segundo. A evidência de progresso não dispensou o recibo da entrega.

### Game Design · direção pressionada na troca de aba

Brasa B50 e Farol B51r4 e respectivas referências do Codex, Chrome offline
940 × 610 px, perfil limpo. Cada versão passou por perda de foco com soltura
da seta na outra aba, pausa manual com soltura e controle em primeiro plano.
Na primeira série voltei a pedir a mesma direção. Bordas e obstáculos
podiam limitar o movimento e deixaram a medida ambígua. Na segunda série reduzi o deslocamento inicial e
pedi a direção oposta. Registrei 24 ensaios ao todo, incluindo os controles.
Nas oito trocas de aba confirmei a perda de foco e a ausência do evento de
soltura no jogo. A pausa ficou visível ao voltar até a confirmação.
A vida e os pontos exibidos antes do novo comando se mantiveram. Nas quatro
trocas da segunda série, a imagem mudou mais após a direção oposta do que
durante a espera. Animações também alteram pixels. O teste verifica retomada
e estado observável, sem certificar cada coordenada ou qualidade de portal.

Farol do Companion exibiu «Partida em pausa.» com o painel fechado depois
da retomada em dois testes de perda de foco. O aviso mudou depois da nova
entrada na segunda série. A referência do Codex manteve a orientação do jogo.
Há uma diferença entre o estado do controle e a mensagem ao jogador.
Uma próxima entrega deve conferir também se os textos da interface refletem
o estado após cada transição. O teste só enviou comandos externos às duas versões.

Na segunda série, após a perda de foco, comparei a imagem de retomada, a imagem
antes do comando e o quadro após soltar a tecla. Contagem de pixels com diferença
de luminância acima de 32 em 255 no mesmo jogo, incluindo as animações.

| Jogo | Companion em espera | Companion com comando | Codex em espera | Codex com comando |
| --- | ---: | ---: | ---: | ---: |
| Brasa | 421 | 3.447 | 2.257 | 5.538 |
| Farol | 21 | 6.560 | 1.311 | 4.154 |

Os desenhos e animações são diferentes. Usar as contagens para comparar a reação
ao comando com a espera no mesmo produto. No Farol do Companion, a captura de
retomada mostra “Partida em pausa.” enquanto o botão de pausar está disponível.

### Evidência e escopo

Base 9bf91cf, branch test/environment-product-quality, na árvore independente
home-media. Motor compartilhado em agent-core. O adaptador interpreta o estado
pelo contrato existente. O validador de sequências resume a posição.
O executor e a revisão usam a mesma comparação, preservando autorizações
e recibos anteriores. As orientações valem também para uma sequência de operações
sobre registros. Uma posição inativa pode representar pausa voluntária.
As respostas simuladas são exclusivas dos testes.

Na primeira tentativa o ambiente restringiu a abertura das portas locais e
do navegador. Repeti a bateria isolada com os serviços locais simulados.
A comparação dos alvos expôs uma expectativa desatualizada nos seis testes.
Ajustei a expectativa e repeti a validação. Passaram tipos, build, roteamento
local, 1.146 testes da suíte principal, 42 verificações do repositório e 1
teste de navegador, total de 1.189 e zero falhas. O último é opcional e foi
ativado separadamente depois de constar como ignorado. Os revisores simulados
servem para verificar a informação que chega ao modelo. A confirmação de
início continua no histórico mesmo quando se observa uma interrupção.

Esta rodada teve zero inferências pagas. O código ficou na branch de testes.
O app instalado continua na versão anterior.
A nota continua em 220/300. O próximo teste autônomo deve verificar se o modelo
decide consultar o estado e, ao detectar uma interrupção, verifica os itens
pendentes, orienta sobre como continuar e preserva o que já foi entregue.
Ainda falta o aviso automático do player com orientação de recuperação.

O arquivo Sequencia56.json reproduz ações e consultas do Electron. O ensaio
de integração usou falas e respostas programadas, inclusive uma consulta extra.
Os vídeos sintéticos e os perfis locais são descartáveis.
A referência de mídia decodificou no Chrome offline as cópias sintéticas.
Na Estante, o ensaio usou um contexto independente em cada rodada.
Para os jogos, SHA-256 liga cada registro aos arquivos do painel.

Para repetir os testes do motor em uma cópia isolada, usar npm run check,
npm run build e npm test. Para o navegador, habilitar separadamente a prova
optativa de coleta em perfil descartável. Cada caso de sequência com leitura
posterior registrou cinco chamadas ao host e duas aprovações simuladas.
Os únicos dados públicos do ensaio de Electron são estados normalizados,
posições, disponibilidade e contagens, sem caminhos locais, nomes ou IDs.

No painel local · Evidencia56.md, Sequencia56.json, Dupla56.json, Jogos56.json,
Teclas56.cjs, Retorno56.cjs e Devolucoes56.cjs. Usar Chrome local e playwright-core,
O apontando para a raiz do painel, Q para um diretório temporário e, para os jogos,
os argumentos Brasa ou Farol e Companion ou Codex. Os casos de serviço ficam em
test/home-media.test.ts, test/ordered-effect.test.ts e test/task-completion.test.ts.

## B57 · O que ficou indisponível enquanto a sequência estava parada?

**73,3% de cobertura demonstrada.** Músicas e Vídeos 80%, Code 90%, Game
Design 50%. Esta rodada corrige uma lacuna de diagnóstico nos dados disponíveis
ao agente. A recuperação autônoma e a qualidade integral dos produtos continuam
pendentes. Os pontos seguem a régua B41 atualizada na B46. Nenhuma nova geração
ou inferência paga. A comparação usa as mesmas entregas preservadas, em perfil
novo e sem alterar as aplicações produzidas.

### Músicas e Vídeos · o cadastro e a consulta no momento da falha

No Electron descartável usei duas cópias sintéticas locais, sem música, na ordem
A, B, B, A. Depois que A começou, desloquei B temporariamente. A fila parou no item 1 de 4.
A leitura de estado informou a revisão 7, a posição inicial e a sequência inativa.
A busca pelo catálogo conferia os arquivos. A leitura direta media_get entregava
os cadastros de A e B, sem dizer se os arquivos estavam disponíveis. O usuário
e o agente precisavam procurar no acervo para obter essa informação.

| Leitura | Antes, falta B | Cliente corrigido, falta B | Cliente corrigido, após restaurar B |
|---|---|---|---|
| Inventário, por posição | Sim, não, não, sim | Sim, não, não, sim | Sim, sim, sim, sim |
| Consulta direta por dois IDs | Quatro posições sem informação | Sim, não, não, sim | Sim, sim, sim, sim |
| Estado | Parado, revisão 7 | Parado, revisão 7 | Parado, revisão 7 |

Consultei cada ID distinto apenas uma vez por pedido. A leitura direta e o
inventário passaram a usar a mesma conferência de identidade local no adaptador
do Mac. Um registro ausente na resposta, uma referência, uma leitura parcial
ou um cliente antigo deixam uma lacuna explícita. O agente não precisa percorrer
uma biblioteca inteira para inspecionar os registros conhecidos. Disponibilidade
não garante que o formato decodifique ou que o arquivo continue presente.

O mecanismo compartilhado correlaciona a última inspeção com a versão e a ordem
observadas de uma sequência inativa após uma mudança confirmada. O resumo para
execução e revisão conta a posição atual e as seguintes. Um item repetido
indisponível ocupa duas posições. A revisão recebe as posições 2 e 3, duas
disponíveis e zero desconhecidas. Um pedido parcial fica com lacunas. A próxima
leitura substitui a anterior. As posições negativas ficam limitadas às primeiras
20, com contagem completa. O resumo adicional omite títulos, IDs, caminhos e
dados brutos. Uma resposta contraditória, outra ordem ou um estado superado
não estabelece a correspondência.

O motor separa o efeito de iniciar, a observação de parada e os pré-requisitos
consultados. O requisito de conclusão continua pendente. A instrução geral
aplica-se também a uma série de operações sobre registros. O adaptador tipado
traduz o contrato já existente para a observação. A descrição da ferramenta
expõe o que o cliente consegue medir. Sem ampliação de acesso, nova autorização,
automação por assunto ou inferência pelo texto do pedido. O provedor e o SDK
público conservam a mesma interface.

**Comparação com o Codex.** O controle offline da B55, conferido de novo na B57,
parava com aviso no item 2 de 4 e indicava a restauração. Com autorização para
continuar, também registrava o item 3 e alcançava o quarto. O Companion agora
tem evidência para identificar ambos os itens em uma leitura. Na interface real,
a parada espontânea ainda deixou o aviso vazio. Dois avanços manuais não geraram
eventos adicionais e expuseram uma mensagem técnica. Restaurar a cópia tornou
os quatro alvos disponíveis. A fila ficou inativa até um avanço manual. Os três
eventos de fim seguintes vieram em B, B, A com 24 quadros por posição. A repetição
completa gerou mais quatro eventos de término, na ordem. Os recibos de autorização
permaneceram iguais. A disponibilidade de B não demonstra a causa histórica
da pausa. Respeitar a pausa e nunca saltar uma ocorrência sem autorização.

### Game Design · como fica a campanha 3D quando a tela gira?

Arcos de Névoa B34b e referência Codex completaram as três etapas com toque
simulado em Chrome offline. Em uma partida por produto, mantive 390 × 844 px.
Em outra, mudei para 844 × 390 no segundo setor e voltei ao retrato no terceiro.
O piloto usou o radar visível e os botões de toque. As 12 amostras conservaram
setor, alvo e posição lidos no radar. Os centros dos quatro controles responderam
ao teste de alcance em todas as 48 verificações. Nenhum erro de página.

| Versão original | Retrato | Duas trocas | Comandos por partida | Integridade final |
|---|---|---|---:|---:|
| Companion | Vitória, 2.325 pontos | Vitória, 2.325 pontos | 12 | 3/3 |
| Codex | Vitória, 3.200 pontos | Vitória, 3.200 pontos | 38 | 3/3 |

A pontuação tem regras diferentes em cada implementação. O Companion exigiu
menos comandos deste piloto. A presença de alvos claros e o tempo real de reação
humana ainda exigem avaliação. Redimensionei o viewport com toque emulado.
Aparelho físico, diversão, acabamento de portal e nova geração autônoma são
critérios em aberto. Os casos lateral, superior e híbrido mantêm os resultados
de B54–56. O teste não mudou a classificação dos jogos.

### Code · outra aba reteve a gravação

Estante B48 e referência Codex abriram em 390 e 1.200 px, com e sem
BroadcastChannel, em oito contextos offline. Cadastrei quatro unidades.
Enquanto outra aba ocupava a escrita do IndexedDB sem gravar qualquer registro,
pedi a saída de duas unidades. Tentei Escape e Enter durante a espera. Nas oito
tentativas o formulário ficou aberto, a edição e o salvamento ficaram bloqueados
com a indicação Salvando. O rascunho foi preservado. Liberei a transação, fechei
as abas e recarreguei uma terceira. Nas duas versões o saldo foi 2 disponíveis,
2 emprestadas e nenhuma em atraso, com um único lançamento para a pessoa.
O teste mede exclusão entre abas, confirmação e persistência. A falha de
concorrência em Saldo continua aberta e impede o aceite geral de Code.

### Escopo e verificação

Base 019fcc8 em test/environment-product-quality, checkout home-media.
Objetivo do motor é conservar leituras pertinentes sem inferir causas,
reiniciar operações ou conceder acesso. Arquivos em agent-core, adaptador de
leitura desktop/media-library.ts, testes e documentação de qualidade e Home.
Qualificação local em cópia isolada. Sem mudança de política de permissão,
instalação, publicação, inferência externa ou atualização do Alien.

Primeiro confirmei a regressão no teste de arquivo vinculado. A consulta
trouxe três valores indefinidos em vez de falso, verdadeiro e falso. Corrigi
e repeti com arquivo movido, vínculo atualizado, cópia intacta, repetição e
ID desconhecido. Protegi a ausência de campo em referências. O ensaio Electron
comparou o cliente anterior com o cliente recompilado usando o motor anterior.
O primeiro perfil da recompilação ficou sem o diretório irmão do motor. Na tentativa com
motor recompilado o teste excedeu o prazo de abertura da janela. Recompilei
o SDK de desenvolvimento 1.1.21 da mesma árvore em pasta descartável, aumentei
o prazo do ensaio e repeti com o conjunto completo 1.1.21. O ciclo de abertura,
reabertura, interrupção e retomada passou. A causa dos atrasos de abertura
continua incerta. O ensaio usa scripts locais, perfil novo, cliente de
desenvolvimento, rede bloqueada para fontes externas, sem mídia do usuário.

Tanto no adaptador quanto no conjunto completo o Electron recebeu os mesmos
dois resultados de disponibilidade. Reapliquei os dados observados à versão
compilada do motor com IDs descartáveis. A consulta direta passou a identificar
duas ocorrências indisponíveis. A nova consulta reconheceu a restauração sem
alterar a revisão ou a autorização anterior. O resumo alcançou a revisão
após 53 observações alheias. A suíte confirmou também entradas em ordem
diferente, linhas contraditórias, sequência trocada, cobertura parcial e
múltiplas ocorrências. Standard e Deep passaram nos testes com invocador
programado, com três cenários novos em cada perfil
para indisponibilidade, nova inspeção parcial e mudança de sequência. Os seis
ensaios originais também passaram.

Comandos na cópia isolada · npm run check, npm run build, npm test, teste local
de roteamento e coletor opcional habilitado em separado. O bloco principal
passou 1.153 testes, a suíte do repositório 42 e o Chrome descartável 1.
Total 1.196, zero falhas. O optativo foi ativado depois do registro de uma
omissão na suíte normal. Os 18 testes focados são um subconjunto.

Evidências do painel · Consulta57.json, Espera57.json, Arcos57.json, scripts,
capturas e relatório. Próxima prova necessária com modelo real autorizado:
observar se ele decide ler o estado e os alvos pendentes, identificar a limitação
e propor uma recuperação dentro do escopo. O ensaio simulado já mostra a
informação que o revisor recebe quando essa leitura ocorre. Permanece pendente
a intervenção humana para dar continuidade e o alerta do player.

**Reprodução.** Na cópia local do painel, execute Giro57.mjs com Node e
playwright-core, Chrome disponível, Q como pasta de saída e o diretório do
painel como primeiro argumento. Escolha B34b ou Codex, depois rotate touch.
Em Espera57.cjs indique o mesmo painel em O e o diretório temporário em Q.
O piloto usa os controles públicos. O teste de Code mantém uma transação
de escrita aberta com leituras contínuas e pede a liberação após 4,5 s
como precaução. O roteiro libera a trava antes, ao concluir as verificações. Aguardar o indicador antes
de soltar a operação evita confundir acionamento com gravação.

Para a prova do cliente use um build de desenvolvimento em diretório novo,
com o SDK, o serviço adjacente, o Node da versão do manifesto, testes
compilados e os binários locais de diagnóstico. O arquivo Sonda57.mjs deve
ser copiado para scripts em uma cópia descartável. Execute com o caminho do
desktop, --queue-probe e um identificador de coleta, com Q definido.
Usar os nomes base, adapted e complete ao reproduzir a série histórica.
O ensaio original substitui o processo de transferência por uma cópia local.
Ele preserva a regra de aprovação do aplicativo e verifica os eventos do player. O script
gera dados sintéticos e registra o estado atual, deslocando uma cópia local
do perfil de teste e restaurando-a em finally. A versão publicada do
ensaio registra os mesmos resultados com nomes de posição e sem dados locais.
A saída qualifica o fluxo controlado. A consulta veio do roteiro. O aplicativo
instalado, a assinatura e o aceite humano ficam fora desta qualificação.

## B58 · Duas confirmações e um único registro após a recarga

**73,3% de cobertura demonstrada** pela régua B46. Code 90%, Músicas e
Vídeos 80%, Game Design 50%. O avanço desta rodada está na observabilidade
da revisão. A nota de produto depende de nova entrega autônoma e aceita.
A meta do produto inclui preservar o trabalho que a interface declarou salvo.

### Code · observar a diferença entre edições antigas e gravações sobrepostas

Comparei o Saldo B47 do Companion e o controle original do Codex para o mesmo
pedido. O pedido exigia reabertura offline. O guia do Companion declara o
limite de uma aba por vez. A concorrência é um teste adicional de robustez.
A B52 já tinha mostrado a perda com cliques próximos. Agora medi o que as
duas abas estavam prestes a salvar. Mantive os HTML originais, com o hash
de cada um registrado nos resultados, gravação real e Chrome offline.
Usei 24 perfis descartáveis, dois lançamentos sintéticos distintos de R$ 10 e
uma terceira aba aberta após os dois envios e recarregada para conferir os dados.

| Dois formulários preparados sobre a mesma base | Companion | Codex |
|---|---:|---:|
| Segunda gravação iniciada após a primeira confirmação, dois itens preservados | 6/6 | 0/6 |
| Ambas as abas prontas para gravar antes da primeira escrita, dois itens preservados | 0/6 | 0/6 |
| Pares sobrepostos com indicação de sucesso nas duas abas e perda silenciosa | 6/6 | 6/6 |

Usei uma pausa do depurador imediatamente antes da escrita em cada página,
com sessões independentes. Capturei os rascunhos em memória sem substituir o
armazenamento ou alterar os arquivos. No Companion, a segunda aba releu a
primeira alteração no controle sequencial. O controle Codex montou a lista
com os dados do carregamento anterior. Com as duas operações sobrepostas,
cada aba enviou apenas o próprio lançamento em ambos os aplicativos. Após
inverter a ordem de liberação três vezes em seis, nas duas versões sempre
restou só o último lançamento. O Companion indicou sucesso. O controle Codex
fechou a janela do formulário, sinal indireto de aceite. A pausa força uma
ordem possível e mede o efeito, sem estimar a frequência de uso normal.

### O que chegou ao revisor

Repeti as duas validações B47 com a imagem Docker local fixada pelo mesmo
hash, sem rede, entradas copiadas em modo de leitura e comparação de versão e
saída com os registros arquivados. O mesmo comando produziu a mesma saída
em dois escopos, um funcional e outro de conformidade. O script usa
armazenamento simulado, finaliza uma gravação, notifica a outra instância e
então testa o conflito. O texto final do agente e o manual indicam limitações.
Esta investigação identifica uma oportunidade de revisão e preserva o escopo
original do pedido. O teste de recarga individual passou.

O motor repetia o começo e o fim de um arquivo quando vários testes usavam
a mesma entrada. Agora distribui os trechos entre as verificações válidas da
mesma versão e caminho. Aproveita o espaço adicional para preservar o início
e o fim, depois mostra partes internas ainda ausentes. A separação por regiões
usa posições, tamanhos e quebras de linha. A revisão considera que o mesmo
resultado repetido vale como uma observação e que cortes omitem etapas.
O revisor ainda precisa comparar cada comando com suas próprias alegações.
Nenhuma regra lê o tema do projeto, procura nomes de funções ou altera o
resultado da validação.

| Script com 10.044 caracteres após mascaramento | Antes | Depois |
|---|---:|---:|
| Posições distintas do script nas duas amostras | 3.165 (31,5%) | 4.653 (46,3%) |
| Tamanho total do campo de fontes, incluindo o manual | 6.399 | 6.398 |
| Escrita simulada, ordem entre chamadas, reação a conflito, recusa de inválidos | 1/4 | 4/4 |

A primeira tentativa recuperou as operações e perdeu a verificação de
inválidos. Retive o espaço já ocupado nas extremidades. Comparando os trechos
repetidos, percebi que o corte interno começava dentro de uma instrução.
Agora o corte volta ao início da linha quando isso cabe na metade inicial
da janela. Os quatro pontos acima medem visibilidade, com 53,7% do script
ainda fora das amostras. O limite de 3.200 caracteres por comprovante inclui
rótulos e indicadores de omissão. Caracteres e tokens são medidas distintas.
O texto das entradas é mascarado antes do corte e fica em memória durante a
execução. As verificações atuais são recalculadas a cada avaliação. Um teste
substituído ou uma versão anterior não consome a amostra do teste novo.

### Validação e saldo de trabalho

A mudança está no engine comum, em packages/agent-core/src/artifact-validation.ts
e task-completion.ts. Os testes de regressão ficam em test/artifact-validation.test.ts
e test/workspace-usability.test.ts. A suíte focada passou em 45 casos, incluindo
mascaramento, troca da versão, orçamentos diferentes, arquivos com o mesmo
conteúdo em caminhos distintos, execuções repetidas e omissões explícitas.
O relatório persistido continua sem os recortes de código de teste.

A checagem TypeScript e a compilação passaram. Registrei 1.199 testes com
sucesso, 1.156 na suíte principal, 42 de repositório e o único caso opcional
de navegador executado separadamente no Chrome. Nenhuma falha. O ensaio local
de roteamento LiteLLM passou. A reexecução Docker mediu a entrada construída
para a revisão. A escolha do modelo sobre essas evidências e a geração de
uma aplicação corrigida continuam sem validação em modelo real. Usei apenas
execuções locais, sem nova inferência paga, distribuição ou instalação.
O próximo aceite exige verificar em uma nova entrega a preservação das
operações confirmadas ou um conflito claro com recuperação do rascunho.
O ganho adicional na proteção contra gravações sobrepostas continua em aberto.

## B59 a B71 · Game Design em espera, foco em Code e Músicas e Vídeos

Em 28 de dezembro o usuário suspendeu a qualificação de Game Design. A régua
de B58 fica como histórico. Os resultados anteriores de 90% em Code e 80% em
mídia são cobertura da bateria anterior. Os dois ambientes ainda precisam
demonstrar que concluem pedidos novos por conta própria. O aceite exige
observação do produto e repetição com outros pedidos. Correções são comuns ao
agente ou ao contrato público da capacidade, sem roteamento por frase, tipo de
projeto ou caso da comparação.

Fonte de trabalho em worktrees/companion/home-media, branch de teste sobre
cc22468. Escopo do motor em task-completion, capability-discovery,
desktop-runtime e artifact-validation, contrato em contracts/home, cliente
desktop em media-library e renderer, testes correspondentes e roteiro local
scripts/qualify-player-interruption.mjs. O contrato acrescenta descrições de
operações. Consultar estado, observar pré-requisitos e modificar uma fila
continuam sujeitos ao catálogo, à revisão e às permissões do host.

### Code · comprovar o comportamento antes de aceitar

Repeti o mesmo texto em perfis novos com OpenAI, Deep Agent, executor GPT-4.1
de 14/04/2025 e revisão e planejamento GPT-4.1-mini da mesma data. A tarefa
pede o Saldo offline e explicita sobrevivência de dois lançamentos confirmados
e recuperação de um rascunho em conflito. A referência do Codex foi atualizada
para esse enunciado fora do produto. O Codex conhecia o protocolo. A comparação
mede as entregas e não controla igualdade de orçamento ou modelo.

- B60 bloqueou oito critérios sem observações. B62 tentou uma execução fora
  das permissões do ensaio. B63 passou um documento como programa para o Node.
  As três versões perderam um de dois registros confirmados quando as duas
  abas chegaram à gravação antes da primeira persistir. Foram 9 perdas em 9
  pares forçados em Chrome. Testes de cliques comuns e gravações sequenciais
  podiam passar. B63 protegeu o rascunho em edições defasadas, mas em inclusão
  sequencial aceitou apenas a primeira e guardou a segunda em rascunho.
- A referência Codex usou exclusão mútua e revisão de versão dentro da seção
  crítica. Em três sobreposições a segunda aba esperou a primeira gravar.
  Em outras três gravações sequenciais ambas persistiram. Nos três testes de
  edição conflitante o aviso manteve o rascunho e permitiu salvar uma cópia.
- B65 recebeu veredito verificado sem nenhuma execução independente. O Chrome
  detectou expressão regular inválida nas duas larguras. A revisão vazia
  eliminava todas as provas exigidas. A revisão agora preserva obrigações
  compatíveis e volta a exigir observações por critério quando a entrega
  executável fica sem cobertura. Edição puramente textual e canais específicos
  continuam tratados à parte. B67 parou para perguntar uma preferência de
  design. O agente passou a receber instruções para resolver escolhas
  reversíveis dentro do escopo e perguntar por decisões indispensáveis.
- B68 exigiu os dez critérios e bloqueou a entrega parcial. A tentativa no
  sandbox falhou antes das medições por incompatibilidade de ambiente. No
  Chrome de 390 e 1230 px o cadastro pediu confirmação, mas o botão só existia
  para itens já cadastrados. Zero de duas primeiras inclusões reapareceram
  na lista após recarga, ante duas de duas na referência. A versão estreita
  ocupou 450 px. Os casos posteriores ficaram impedidos nessa versão.
- O agente recebe agora verificações pendentes, a diferença entre alvo e
  instrumento de teste e orientação de correção quando o comando falha sem
  entrada de teste separada. A orientação respeita interrupções e recusas.
  Um comando direto válido continua permitido. A nova regressão cobre a
  passagem de falha para sucesso após correção. A última orientação ainda
  precisa de uma nova geração autônoma para medir ganho. Nenhum arquivo
  produzido pelo Companion foi corrigido à mão.

### Músicas e Vídeos · diagnóstico e retomada após interrupção

Em A, B, B, A o teste afastou temporariamente a cópia local de B durante A.
Com GPT-4.1 e GPT-4.1-mini no cliente de desenvolvimento, o agente inicialmente
pediu nova autorização para uma transição já especificada. A exposição do
catálogo passou a distinguir consultas e efeitos, a preservar observações
ordenadas de recursos repetidos e a mostrar as transições disponíveis no
contrato da ferramenta. O escopo de consulta continua sem autorização de escrita.

B61 concluiu os dois pedidos no mesmo ensaio. B67 e B68 repetiram cada fase em
perfis independentes. O primeiro pedido consultou o estado e a disponibilidade,
identificou 2 e 3 e preservou a revisão. O segundo recebeu a cópia restaurada,
leu o estado e executou um único avanço. Na revisão 3 começou o item 2. O
cliente registrou os finais de B, B e A com 24 quadros cada, preservou a
ordem e terminou parado no quarto item. A resposta do modelo descreveu o
início da retomada. A automação mediu o término de todos os itens.

A referência independente do Codex B55 já avisava em qual posição a sequência
parou. O cliente passou a manter o aviso junto à fila até a recuperação.
O teste B71 em Electron verificou indisponibilidade em 2 e 3, repetição
frustrada sem alterar o estado, recuperação pelo botão e retirada do aviso.
Usei padrões de vídeo sintéticos sem áudio em perfil isolado. A restauração
foi externa. Permanece pendente uma nova cadeia de busca, obtenção autorizada,
incorporação, contingência e reprodução no mesmo pedido.

### Validação e uso

Em cópia temporária, npm run check, build, compile:tests e build do motor
passaram. Suíte B71 com 1.163 aprovados, 1 opcional pulado e zero falhas.
Mais 42 de repositório e roteamento local aprovados. Na B70 o cancelamento
do coletor de navegador entrou em reconciliação uma vez. Passou isolado e na
suíte B71. Não houve nova qualificação de jogos. Para reproduzir o ensaio do
player em macOS, compile os testes, prepare um bundle de desenvolvimento com
SDK compatível e execute node scripts/qualify-player-interruption.mjs DIRETORIO
RELATORIO.json com um caminho novo e ffmpeg local. O teste usa mídia sintética.

Nos seis perfis isolados de Code houve 105 chamadas registradas. Cinco chamadas
ficaram sem contagem final de tokens. Em mídia as leituras intermediárias
incluem reservas. Os limites dos ensaios são locais. O saldo financeiro da conta
e o consumo exato da rodada permanecem indeterminados. Distribuição, assinatura,
instalação e aceite em produção continuam pendentes.
