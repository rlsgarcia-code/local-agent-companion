# Ontologia de direção e edição de vídeo no Companion

O autor pede um resultado, com ou sem referências. O agente entende o que o autor quer controlar, recomenda um caminho e explica o que ganharia com outras referências, sem exigir que o autor conheça as ferramentas do LTX.

**Como usar este plano.** Começar pelas [sete entregas testáveis no Mac](#entregas-propostas-e-provas-no-mac), consultar as [decisões da conversa](#direção-da-conversa) e conferir os [critérios de aceite](#critérios-de-aceite-comuns). As decisões do autor orientam a proposta. Os testes a seguir descrevem o trabalho futuro.

## Escopo

- **Raciocinar sobre qualquer conteúdo audiovisual.** Um pedido pode tratar de uma paisagem, uma ação, uma forma abstrata, uma gravação sonora, uma correção ou um filme. A ontologia permite pedidos sem personagem, objeto identificável, narrativa, cena predefinida ou material de referência. O agente só introduz conceitos pertinentes.
- **Interpretar o material pelo uso pretendido.** Separar o que o autor oferece do que deseja obter, preservar, alterar ou deixar livre. O mesmo material pode orientar aspectos diferentes em momentos distintos.
- **Recomendar em linguagem de direção e edição.** Usar os [tutoriais da LTX](https://ltx.io/blog-category/tutorials) para explicar o efeito de cada escolha. O autor pode fornecer referências, pedir que o agente as prepare ou seguir diretamente com o material disponível.
- **Planejar a cobertura completa.** Incluir as expansões necessárias para geração, direção e pós-produção, inclusive as capacidades ausentes no Mac. Distinguir execução disponível, preparação, autorização e integração futura.
- **Respeitar o controle do autor.** Usar o Mac por padrão e seguir a preferência explícita de modelo para cada tarefa. Respeitar permissões sobre material e intervalos também nos intermediários. Se a produção envolver escolha de personagem, o autor a faz antes da animação. Um envio externo ou uma nova permissão exige confirmação.

## Direção da conversa

**Preparar opções visuais de imediato.** Para um pedido aberto, o agente recomenda um caminho e prepara prévias com o perfil definido para essa tarefa, dentro das autorizações. Explica que efeito uma referência adicional permitiria controlar. As decisões técnicas e a preparação de intermediários cabem ao agente.

**Mostrar uma prévia por interpretação plausível.** Quando houver leituras que mudam o resultado de forma relevante, mostrar uma prévia de cada uma e destacar a recomendação com o motivo. Respeitar papéis e ordem já indicados.

**Preparar uma prévia em etapas quando houver conflito técnico.** Quando a intenção estiver clara, buscar uma forma de manter todas as exigências. Marcar na prévia onde houve concessão, o que mudou e o que ainda exige revisão. Preservar a versão anterior. Se a combinação depender de uma expansão, explicar o bloqueio e identificar qualquer ilustração como proposta.

**Manter as escolhas na cena atual, salvo indicação diferente.** Explicitar o que continua, o que muda e o que fica livre. O autor pode limitar uma escolha a uma tomada ou estendê-la ao projeto. A preferência da cena tem validade independente da permissão sobre o arquivo.

### Resumo no chat com controles que o autor pode abrir

**Mostrar o entendimento junto à prévia.** O autor corrige pela conversa ou abre uma escolha no resumo para inspecionar a fonte, trocar a função da referência, mudar o trecho ou ajustar a influência quando disponível. A mesma decisão vale pelas duas formas de interação. Deixar a prévia em destaque quando os controles estiverem fechados.

> Vou usar **as cores da foto**, **o percurso da câmera do vídeo** e **os três estalos do áudio** para marcar as mudanças de forma. O fundo fica imóvel.

**Como avaliar.** “Só no último estalo” deve ter o mesmo efeito que abrir a referência de tempo e selecionar o último evento. A alteração preserva a paleta, a câmera e o fundo. O agente exibe o novo resumo e identifica quais variações dependem da mudança.

**Proposta de interação.** Abrir o controle no item escolhido, com a referência na versão usada, o intervalo pertinente e uma descrição do efeito. Distinguir indicação criativa aproximada de proteção exata. Se o motor não conseguir isolar um aspecto, explicar a limitação e oferecer uma prévia em etapas antes de aplicar a alteração. A alteração do resumo cria uma revisão da direção e conserva a prévia anterior.

## Exemplos de comportamento

Os exemplos ilustram decisões gerais. O agente interpreta cada pedido no contexto, sem regras por assunto.

| Pedido | Decisão esperada |
| --- | --- |
| “Faça um vídeo com dois lutadores.” | Preparar opções visuais, sugerir um trecho autorizado para orientar a ação e oferecer imagens de partida e chegada. O autor escolhe os personagens. |
| “Anime estas duas fotos da cidade.” Há duas leituras plausíveis. | Mostrar uma transição entre vistas e uma montagem com dois planos. Recomendar a que melhor atende à intenção. |
| “Comece na primeira imagem e termine na segunda.” | Fixar os papéis declarados. As opções podem variar o percurso entre os dois extremos. |
| “Mantenha o movimento do vídeo e termine exatamente nesta foto.” | Se os controles forem incompatíveis, preparar a passagem em etapas. Indicar a emenda e conferir o movimento nos instantes anteriores à chegada. |
| “Mantenha a luz do amanhecer. Só neste detalhe, use câmera fixa.” | Preservar a luz nos planos da cena. Aplicar a exceção de câmera apenas ao detalhe. |
| “A cada estalo, o fundo muda de cor.” | Usar o som como referência de tempo e verificar os instantes de mudança. O pedido está completo sem elenco ou roteiro. |
| “Tire a mancha no canto deste vídeo.” | Identificar a área a corrigir e o que deve permanecer intacto. Conferir a região ao longo do tempo e informar se faltar edição por máscara temporal. |

## Proposta de representação

A pergunta comum a todos os domínios é **que resultado o autor quer, o que ele oferece e como saberemos se funcionou?** O agente deve poder expressar o pedido mesmo quando faltar uma operação capaz de executá-lo.

| Conceito | O que representa | Exemplo |
| --- | --- | --- |
| Intenção | Resultado ou mudança desejada | Transformar a luz gradualmente ao longo do plano. |
| Material e papel | Qual parte de um material orienta qual aspecto | Usar só as cores de uma foto e só o ritmo de uma gravação. |
| Restrições e liberdade | O que preservar, o que seguir aproximadamente, o que pode variar e o que evitar | Conservar o horizonte e deixar as nuvens livres. |
| Alcance | Onde, quando e por quanto tempo uma decisão vale | O quadro inteiro, uma região, um trecho, a cena ou o projeto. |
| Capacidade | O efeito possível, as entradas que requer, controles compatíveis, pré-requisitos e limites | Gerar entre dois extremos ou transferir a estrutura de uma referência autorizada. |
| Evidência | O que comparar para conferir o resultado | Posição do horizonte e evolução da luz nos mesmos instantes. |

O agente interpreta a intenção e decide que possibilidades apresentar. O motor informa quais operações consegue executar no ambiente atual e verifica combinações e autorizações. A linguagem criativa deve continuar válida quando mudarem os modelos, parâmetros e provedores. Nenhuma regra de roteamento depende de palavras como “luta”, “cidade” ou “mancha”.

A [matriz oficial da LTX](https://docs.ltx.io/open-source-model/reference/workflow-asset-compatibility) distingue guiar uma geração por vídeo e ligar dois extremos. O [contrato em desenvolvimento](../packages/contracts/src/creation.ts) exclui combinar guia estrutural e imagem final na mesma geração. Essa restrição pertence a esse perfil. O pedido do autor continua representável por inteiro.

## Configurações de geração no Mac

**OpenAI desligada por padrão, com controle explícito por modelo.** Em Configurações → Criação de Mídia, o autor vê quais modelos generativos locais e da OpenAI atendem a cada finalidade. Ao ligar um modelo da OpenAI, ele se torna a primeira opção para aquela tarefa. Ao desligá-lo, a tarefa volta à preferência local. Aplicar a preferência dentro das capacidades compatíveis, sem transferir a escolha para outras tarefas. Novos modelos externos começam desligados, inclusive após atualizações. Uma chave salva, a escolha do modelo de conversa ou a aprovação de um artefato não ativa modelos de mídia.

**O agente respeita a configuração desde o planejamento.** Enquanto um modelo estiver desligado, o agente não o sugere, não o seleciona e não o aciona em prévias, intermediários, correções, tentativas ou falhas locais. O motor confere a configuração também na execução, inclusive na retomada de uma tarefa pendente. Se nenhuma opção permitida atender ao pedido, explicar a limitação e oferecer caminhos locais viáveis.

**Separar habilitação, disponibilidade e envio.** O controle define a preferência. A execução externa continua condicionada à disponibilidade da operação e à permissão de envio. Cada envio externo continua sujeito a confirmação individual com finalidade, material mínimo a transmitir e custo estimado quando disponível. Usar a mesma verificação para análise visual externa de material, evitando que uma aprovação de geração libere revisão remota. Uma recusa preserva as alternativas locais.

**Exemplo.** O autor liga um modelo da OpenAI somente para criar imagens. Para “prepare duas propostas de enquadramento e anime a escolhida”, o agente propõe o modelo indicado para os quadros, pede a autorização de envio e usa o gerador local para a animação. Uma revisão visual posterior continua local por padrão.

### Proposta de apresentação

Agrupar por tarefa, mostrar nome e versão de cada modelo, operações suportadas e estado de disponibilidade. Um mesmo modelo pode atender a duas tarefas. Propor uma única preferência ativa por tarefa. Ao ligar outro modelo nessa tarefa, mostrar a substituição e desligar a opção anterior. As demais tarefas mantêm suas escolhas. O motor valida o suporte do adaptador e o acesso da conta, sem enviar material criativo para descobrir recursos. A interface mostra os dados informados pelo motor.

| Finalidade | Apresentação proposta em Configurações | Efeito |
| --- | --- | --- |
| Criar imagens e editar imagens, em linhas distintas, inclusive quadros de referência | Modelos locais instalados e um interruptor desligado por modelo OpenAI compatível. | A tarefa selecionada passa a preferir esse modelo. As demais conservam suas configurações. |
| Gerar ou sintetizar voz | Modelos locais e, após integração e validação, interruptores dos modelos de voz compatíveis. | A ativação de imagem não libera voz. |
| Gerar e editar vídeo | Modelos locais com as operações que de fato executam. | Exibir a ausência de opção externa de vídeo quando o catálogo não contiver nenhuma. |
| Inspecionar imagens e quadros | Identificar a opção local e qualquer análise externa separadamente da geração. | A autorização para criar uma imagem não libera o envio de uma sequência para avaliação. |

**Como avaliar.** Começar em uma instalação limpa com credencial de conversa já cadastrada. Confirmar que o catálogo de criação oferecido ao agente só lista opções locais e que nenhuma solicitação de mídia sai do Mac. Habilitar um modelo para criação de imagem e verificar que ele vira a primeira opção para essa tarefa. Edição de imagem, vídeo, áudio e análise mantêm suas preferências. Desligá-lo antes de confirmar um envio e conferir o bloqueio e o retorno à preferência local. Repetir com pedido retomado, perfil em falta e modelo recém-adicionado.

**Base consultada.** O [contrato do Companion](../packages/contracts/src/creation.ts) enumera variantes de OpenAI Images e o [serviço](../packages/agent-service/src/creation.ts) exige confirmação individual. Verificar no momento da integração os modelos aceitos para [geração e edição de imagens](https://developers.openai.com/api/docs/guides/image-generation) e [análise visual](https://developers.openai.com/api/docs/guides/images-vision). A [documentação de vídeo](https://developers.openai.com/api/docs/guides/video-generation) registra o encerramento da API de vídeos Sora em 24/09/2026, sem substituto direto. Preparar uma imagem de referência e gerar um vídeo são capacidades distintas.

### Proposta de descoberta de capacidades

Consultar primeiro o [catálogo local](../packages/agent-service/src/creation-executor.ts). Para cada caminho, separar disponibilidade técnica, evidência de qualidade e autorização do pedido. Uma receita instalada pode carecer de prova para aquela combinação. Uma operação comprovada pode exigir nova permissão de uso sobre a fonte.

| Situação | Como orientar o autor |
| --- | --- |
| Recurso preferido compatível e validado | Recomendar a opção pelo efeito que controla e oferecer a prévia apropriada. |
| Material opcional ausente | Explicar o ganho e oferecer preparação automática ou uso de referência do autor. |
| Combinação viável por etapas | Preparar a prévia composta e assinalar eventuais concessões. |
| Operação documentada sem execução compatível | Explicar a lacuna e registrar a expansão. Uma descrição no tutorial ou um pacote instalado, isoladamente, não prova disponibilidade. |

## Proposta de linguagem para dirigir o resultado

Organizar as possibilidades por decisões que o autor consegue avaliar. O agente descobre os controles pelo efeito desejado e relaciona o que já existe com as referências que seriam úteis. Os exemplos abaixo representam intenções, inclusive as que exigem expansão.

| Pergunta criativa | O que pode controlar | Material opcional e seu papel |
| --- | --- | --- |
| Como deve aparecer? | Composição, aparência, proporção, luz, contraste, textura, transparência | Uma região de imagem como referência de paleta ou superfície. |
| O que deve mudar ao longo do tempo? | Partida, chegada, estados intermediários, velocidade, ordem e duração | Duas imagens como extremos, um movimento como trajetória ou um som como marca temporal. |
| De onde se observa? | Enquadramento, perspectiva, câmera e suas mudanças | Um caminho desenhado ou a câmera de um vídeo, independentemente da aparência do conteúdo. |
| O que permanece igual? | Regiões, propriedades, intervalos, identidade quando pertinente, trilhas e ritmo | O original como material a proteger ou uma versão escolhida anteriormente. |
| O que se ouve? | Ambiente, efeito, voz, relação entre som e imagem e duração | Um trecho sonoro como guia de tempo ou como trilha a conservar. |
| O que corrigir e entregar? | Refazer um trecho, ampliar, compor, restaurar, finalizar e exportar | Um intervalo, uma máscara, uma versão alternativa ou uma especificação de entrega. |

Na conversa, o agente pode resumir somente as escolhas relevantes. Exemplo: “Vou usar as cores da foto e seguir os três pulsos da gravação. A forma pode mudar, mas o fundo fica imóvel.” O agente deve reconhecer uma correção como “só o último pulso, mais suave” sem exigir que o autor repita os controles anteriores.

### Descoberta de possibilidades pelo autor

**Uma recomendação e até duas alternativas relevantes junto à prévia.** Explicar o ganho de cada opção pelo efeito que se vê ou ouve, o material que o agente pode preparar ou receber e a consequência para as decisões já tomadas. Se houver um único caminho útil, apresentá-lo diretamente. O autor pode abrir “O que mais posso dirigir?” para explorar outros controles aplicáveis. Apresentar o que está disponível dentro das permissões atuais e distinguir o que ainda exige preparação.

**Exemplo ilustrativo.** O autor pede “uma cidade passando do amanhecer para a noite”. A prévia e o resumo saem juntos.

> **Recomendo câmera fixa** para destacar a passagem da luz sem mover o horizonte. Já preparei uma proposta de início e outra de fim.
>
> - **Escolher a chegada.** Posso preparar duas versões da cidade à noite para você decidir quais luzes ficam acesas.
> - **Dirigir o ritmo.** Se trouxer uma gravação, posso fazer o acender das luzes acompanhar os instantes que você indicar.
>
> **O que mais posso dirigir?** Abrir escolhas de luz, tempo, enquadramento, movimento e som aplicáveis a este pedido.

Limitar a quantidade de sugestões espontâneas preserva a atenção do autor. A obrigação de mostrar prévias para leituras criativas distintas continua valendo. Diferenciar essas leituras de uma lista de possibilidades adicionais para o pedido.

## Revisão da prévia

**Esperar o autor quando houver uma escolha criativa importante, uma concessão ou uma dúvida relevante sobre o resultado.** Com direção clara e resultado verificável, o agente pode seguir para a versão completa dentro das permissões válidas. Se a verificação depender de um recurso indisponível, indicar o que ficou sem conferir e apresentar o trecho para julgamento do autor. A preparação de prévias alternativas ou por etapas continua automática.

### Proposta de evidências por intenção

Conferir o que o pedido torna importante. Se o objetivo for movimento, inspecionar a trajetória e as emendas. Se for uma correção, comparar a área protegida e o intervalo alterado. Para sincronismo, comparar eventos visuais e sonoros. Uma imagem pode aprovar uma composição, mas comprovar o ritmo exige observar o tempo. Indicar o que foi verificado, o que divergiu e o que precisa de avaliação humana.

**Exemplo.** Em “a cada estalo, o fundo muda de cor”, conferir os tempos e a direção aprovada. Se coincidirem e a paleta estiver livre, seguir. Se a mudança precisar começar antes do estalo, mostrar o trecho com o desvio e aguardar. Gravar uma versão no acervo continua sendo uma decisão separada.

## Proposta de desenho técnico

**Uma linguagem comum de efeitos.** O agente usa um vocabulário de direção para entender pedidos de geração e de edição. O motor oferece descrições de operações que declaram o efeito que realizam, o que recebem e produzem, as condições de uso, as combinações permitidas, as limitações e as verificações possíveis. O significado de uma escolha existe independentemente do nome de um gerador. Os adaptadores traduzem a escolha para a versão instalada de cada ferramenta.

**Como as partes cooperam.** O agente recebe o pedido, a direção que ainda vale e as referências permitidas. Decide os papéis dos materiais e consulta o catálogo por efeito. O motor informa as alternativas disponíveis e verifica limites técnicos e permissões. O agente recomenda um caminho ou combina operações. A conversa e os controles atualizam a mesma versão da direção. O serviço registra os resultados, suas origens e as provas. A interface apresenta as escolhas e recolhe a decisão do autor.

| Passagem | O que precisa acompanhar o pedido | Como perceber uma falha |
| --- | --- | --- |
| Pedido → direção | Resultado, referências com papel, alvo, alcance, exigências, preferências, liberdade e dúvidas. | Duas fotos viram automaticamente início e fim apesar de uma delas servir apenas como paleta. |
| Direção → escolha de operações | Controles pedidos, combinações, permissão, ambiente, custo e efeito previsto em cada etapa. | O agente promete uma combinação indisponível ou sugere um modelo desligado. |
| Operações → prévia | Versões, intervalos, resultado, desvios e vínculo com o material efetivamente usado. | A prévia omite uma emenda ou só mostra o quadro final de uma ação. |
| Prévia → correção e entrega | Evidência, escolha do autor, alteração e escopo. | “Só mais lento no fim” altera o restante ou perde uma referência já aprovada. |

### Cobertura proposta para as expansões

Mapear cada família dos tutoriais e do [manual de pós](./LTX_LEITURAS.md) para um efeito, controles, caminho executável, lacunas e prova de aceite. Dar precedência às expansões que permitem combinar mais intenções e reparar falhas sem perder escolhas já aceitas. Cada família entra no vocabulário mesmo antes de passar no Mac.

| Família de efeitos | Expansão a investigar e comprovar | Evidência esperada |
| --- | --- | --- |
| Aparência e composição | Referências com papéis simultâneos, continuidade de materiais, estilo, identidade quando relevante e versões de referência. | Variar só a propriedade escolhida e rever a continuidade em outro plano. |
| Movimento, câmera e tempo | Pose, trajetórias, transferência de atuação, controle de câmera, âncoras múltiplas, extensão, sobreposição e junções. | Prévia sincronizada com a fonte, guia e resultado. Comparar antes, durante e depois da mudança. |
| Correção e composição de vídeo | Seleção por região e intervalo, retoque propagado, pintura, expansão de quadro, transparência, composição, luz e transformação de prévia 3D. | Conferir bordas, oclusões e regiões protegidas ao longo do tempo. |
| Som, voz e sincronismo | Som nativo, áudio como guia, efeitos de cena, reparo de trilha, fala autorizada, dublagem e mistura. | Sincronismo nos eventos indicados e trilhas separadas recuperáveis. |
| Finalização e entrega | Restauração, ampliação, cor, finas variações de duração, HDR, EXR e troca com editores. | Reabrir uma entrega e verificar geometria, cor, transparência, duração e áudio conforme o pedido. |
| Especialização | Adaptadores compatíveis com a tarefa, versões e receitas locais reproduzíveis. | Comparação controlada com e sem adaptador em materiais distintos, com licenças e perfis identificados. |

**Como verificar a generalidade.** Trocar o tema do pedido mantendo as relações entre as referências e conferir se as mesmas possibilidades continuam disponíveis. Depois manter os arquivos e trocar o papel de uma referência. O agente deve mudar a recomendação pelos papéis e limites reais. Comparar com o catálogo atual e com o Codex em pedidos equivalentes, usando o mesmo modelo de conversa quando possível. Medir escolhas coerentes, perguntas desnecessárias, chamadas inválidas, verificações corretas e julgamento visual do autor. Registrar as diferenças de contexto e ferramentas entre as provas.

## Entregas propostas e provas no Mac

A primeira entrega fecha um percurso inteiro, do pedido ao resultado revisável. As seguintes ampliam os recursos com que o agente pode realizar e conferir as intenções do autor. As etapas descrevem efeitos a alcançar. Oportunidades documentadas ainda sem suporte no Apple Silicon terão um trabalho de compatibilidade explícito.

| Etapa | O que testar no Companion | Como saber se passou |
| --- | --- | --- |
| 1. Direção pelo resultado | Dar duas fotos ao agente e descobrir como usá-las. Ver a recomendação, as prévias, o resumo ajustável e as configurações. | Trocar o papel dos mesmos materiais por conversa e pelos controles. Ao reabrir, conferir o efeito da troca na prévia. |
| 2. Referências e revisão | Combinar aspectos de fontes distintas e comparar original, guia e resultado no mesmo instante. | Usar movimento de vídeo e destino de foto. Ver a emenda e o que mudou para chegar ao destino. |
| 3. Movimento e continuidade | Dirigir trajetórias, câmera, elementos reutilizáveis e planos encadeados. | Aprovar uma prova curta, repetir em outro assunto e conferir junções e retomada em um minuto real guiado. |
| 4. Correção e composição | Selecionar região ou trecho e pedir uma alteração localizada. | Rever o intervalo no contexto, conferir áreas protegidas e recuperar a versão anterior. |
| 5. Som e sincronismo | Usar áudio como guia, como trilha a preservar ou como resultado desejado. | Conferir eventos sonoros, instante da mudança visual, faixas separadas, mistura e emendas. |
| 6. Montagem e finalização | Reunir versões aprovadas, corrigir acabamento e devolver material próprio para a finalidade pedida. | Reabrir em outro editor e conferir tempo, imagem, cor, transparência e som conforme a entrega. |
| 7. Especialização e reuso | Comparar receitas e adaptar o gerador a uma necessidade recorrente do autor. | Medir o benefício sobre o perfil original em material novo. Trocar de perfil e recuperar a receita anterior. |

### Premissas de validação

**Fonte e ambientes.** O Mac principal com aplicativo 0.13.24 e motor 1.1.24 serve de referência anterior. A revisão local de desenvolvimento inclui recursos testados pelo executor isolado. Conferir as versões efetivas ao iniciar cada entrega e manter separados código, ensaio isolado, prova no aplicativo, aceite do autor e distribuição. Usar uma compilação de teste local com perfil de dados isolado e projeto descartável. Instalação no LAC principal e publicação exigem decisão própria.

**Casos independentes do assunto.** Usar arquivos de prova autorizados e identificados por versão. Incluir formas abstratas, luz, arquitetura, material já filmado, câmera, sobreposição, ritmo e pedidos só em texto. Repetir o mesmo objetivo com conteúdos diferentes e usar os mesmos arquivos com papéis diferentes. Em cada entrega comparar uma produção inédita com os casos conhecidos.

**Orçamento do Mac.** Registrar chip, memória, espaço, revisão do motor, pesos, resolução, FPS, tempo de preparação, tempo de geração e pico de memória. Começar com uma prova curta representativa. Instalar um novo perfil apenas mediante autorização, usar uma tarefa pesada por vez e respeitar cancelamento e limites de memória. Preparar automaticamente as referências no escopo permitido.

### 1. Direção pelo resultado

**Prova.** No chat de Criação de Mídia, anexar duas fotos abstratas e pedir “mostre uma mudança entre estas duas”. Comparar uma transformação contínua e uma montagem quando ambas forem plausíveis. Escolher o percurso e pedir “agora a segunda serve apenas para as cores”. O agente precisa mudar o papel e preservar as demais decisões. Repetir com dois materiais de outra natureza e com uma ordem já definida.

**Trabalho previsto.** Descrever as capacidades conhecidas e as ausentes, ligar a intenção ao catálogo, integrar o resumo interativo e a preferência por tarefa. Começar pelas receitas de texto, imagem, extremos, pose intermediária, ações ordenadas e descrição por passagem. Criar imagens de partida e chegada opcionais, oferecer uma recomendação e até duas alternativas. Registrar como o agente reutiliza uma decisão local à cena, à tomada e ao projeto.

**Aceite.** Realizar uma tomada curta com modelo de conversa e gerador reais no aplicativo de teste. Verificar que editar pelo chat ou pelo controle leva à mesma direção. Reabrir a conversa e confirmar que a direção vale na cena selecionada. Testar ambiguidade, ordem explícita, troca de projeto, item em espera e modo de planejamento sem efeitos. Testar com cliente antigo e novo. Repetir o teste de preferências por modelo, inclusive com falha de rede e permissão revogada. Usar envio simulado para provar a política e exigir autorização específica para uma prova externa real.

### 2. Referências por papel, combinações e revisão

**Prova.** “Use só o movimento deste trecho e termine nesta imagem.” Exibir um recorte autorizado e o sinal que chegará ao gerador. Para uma combinação de guia e destino incompatível no mesmo perfil, montar uma prévia em etapas, marcar a emenda e conferir o percurso de chegada. Deixar visível qualquer diferença em relação ao original.

**Trabalho previsto.** Representar papéis simultâneos de aparência, estrutura, movimento, câmera, tempo, estado e som. Preparar recorte, profundidade, bordas e imagens intermediárias quando adequados. Integrar à comparação sincronizada a fonte permitida, o guia real e o resultado, com troca A/B, repetição, avanço quadro a quadro e marcadores. Guardar as variações por pedido, os brutos, os guias, os recibos e os relatórios em Artefatos.

**Aceite.** Alterar um único controle com a mesma fonte, semente e resolução. Conferir a diferença do guia recebido em cada passagem e sua ligação à saída. Comparar se o efeito pedido teve melhora. Interromper, revogar o acesso ao recorte e tentar retomar. Um intervalo liberado só para movimento não libera a voz ou o vídeo inteiro. Se faltar um mecanismo dedicado de transferência, demonstrar o limite do caminho por etapas, sem dar o recurso ausente como validado.

### 3. Geração dirigida, movimento e continuidade

**Prova.** “Percorra esta curva mantendo o horizonte.” Comparar o movimento por descrição com o controle por referência, preservando a imagem de partida. Repetir em uma sequência abstrata guiada por pontos sem noção de câmera. Verificar orientação, velocidade e instantes de chegada.

**Expansões.** Investigar e integrar referências por propriedade e elementos reutilizáveis, adaptadores de continuidade, transferência dedicada de movimento e atuação, contornos e poses articuladas quando aplicáveis, trajetórias desenhadas, movimentos de câmera independentes, múltiplos quadros de controle, extensão para trás e sobreposição de contexto nas emendas. Para narrativas, ampliar planejamento de roteiro, storyboard, duração, variantes e continuidade entre planos. Permitir um plano contínuo sem exigir roteiro prévio.

**Aceite.** Quando houver incerteza sobre o movimento, revisar uma prova curta, de até cinco segundos se bastar para conter a ação. Comparar fonte, guia e resultado antes, durante e depois dos eventos, inclusive nas oclusões. Com a receita escolhida, gerar um minuto real a 24 fps. Verificar 1.440 quadros úteis e, no perfil de doze janelas de 120, todas as onze emendas. Testar retomada, alteração de receita e continuidade em outra produção. O teste simulado de 90 s cobre a montagem e a recuperação, deixando a prova artística do minuto a cargo da geração real.

### 4. Correção localizada e composição

**Prova.** “Retire a marca do canto só entre 2 e 3 s, sem mexer no restante e no som.” Selecionar a área e o intervalo no comparador. Apresentar a emenda em câmera lenta e a diferença para o original. O gerador que só regenera um intervalo inteiro deve declarar essa limitação.

**Expansões.** Começar com seleção na linha do tempo para refazer, substituir ou estender. Adicionar retoque propagado a partir de quadro editado, máscaras temporais, preenchimento e expansão, reenquadramento generativo, transparência, composição, reiluminação, dia para noite e transformação de prévia 3D em plano final. Vincular cada efeito ao operador compatível e à região temporal em que vale.

**Aceite.** Comparar os pixels protegidos no intermediário de trabalho, trilhas, bordas em movimento e junções. Testar oclusão, sombra e reflexo. Conferir transparência sobre fundo claro e escuro. Rever o trecho no contexto e restaurar o original. Incluir uma variação com arquivo válido e defeito artístico evidente para testar a capacidade de rejeitar ou solicitar avaliação.

### 5. Som, voz e sincronismo

**Prova.** Usar três estalos sintéticos para mudar uma cor. Depois pedir “só no último”. Conferir o instante da mudança e se o agente preservou toda a direção não relacionada.

**Expansões.** Distinguir áudio que condiciona a imagem, som criado junto da imagem, efeito de cena por vídeo, ambiente, voz autorizada, dublagem, sincronismo labial e trilha original. Incluir correção de áudio por intervalo, extensão sonora, separação, limpeza, montagem e mixagem. Oferecer versões com som e pistas separadas. Aplicar preferências por tarefa e confirmar individualmente cada envio à OpenAI se houver adaptador compatível ligado.

**Aceite.** Definir a tolerância conforme o pedido antes da geração. Para sincronismo exato, conferir o quadro do evento. Medir duração e deriva, ouvir as junções e verificar arquivos isolados e mixados. Conferir uma gravação autorizada com fala real, articulação, timbre e sincronismo em detalhe. Os testes com sinais sintéticos cobrem tempo e preservação de amostras.

### 6. Montagem, restauração, finalização e entrega

**Prova.** “Prepare uma versão vertical para revisão e mantenha a original para montagem.” Reabrir ambas, conferir conteúdo preservado e identificar a origem de cada corte.

**Expansões.** Cobrir versões por plano, trilhas, notas temporais, alternativas, seleção e montagem, reconformação, refino, restauração, ampliação por blocos, resolução nativa, geração em duas etapas, duração automática quando livre e versões por formato. Incluir cor, SDR para HDR, EXR, ACES, transparência e intercâmbio com editor por formatos testados. Validar separadamente as variantes que exigem operadores especializados.

**Aceite.** Reimportar a saída em outro editor no Mac. Conferir geometria, duração, ordem, áudio, campo de visão, mídias vinculadas e especificações de cor. Conferir uma rampa de luminância conhecida e o canal alfa quando aplicável. Uma prévia SDR isolada deixa HDR e entrega profissional sem comprovação.

### 7. Especialização, avaliação e reuso

**Prova.** Retomar uma direção aprovada em material novo e comparar versões com e sem adaptador. Mudar de perfil mantendo o pedido e indicar se algum controle precisa ser expresso de outra maneira.

**Expansões.** Seleção, combinação, comparação, uso e avaliação de treinamento de adaptadores locais, com dados autorizados, licença e controle de revisão. Conferir compatibilidade de pesos, codificador, adaptador e tarefa desde a primeira integração que deles precisar, mesmo nas entregas anteriores. Se um fluxo especializado exigir outra família de pesos, isolar o perfil antes da primeira inferência.

**Aceite.** Registrar ganho verificado, perda de diversidade, tempo e memória em materiais fora do conjunto de ajuste. Rejeitar combinações incompatíveis antes de gerar. Recuperar a versão anterior, mantendo os registros e saídas do projeto.

## Critérios de aceite comuns

**Quando anunciar uma operação como disponível.** Registrar três estados independentes. O catálogo conhece o efeito, o perfil consegue executá-lo e o ensaio verificou o efeito naquela combinação. Acrescentar ao pedido a autorização de uso das fontes. O agente deve distinguir conclusão técnica, revisão artística e decisão de guardar ou compartilhar. A instalação de um pacote não comprova o resultado.

**Prova de combinação.** Cada sequência de operações exige prova do caminho completo. Um plano precisa consumir exatamente os intermediários, versões e intervalos permitidos, medir o que foi protegido e mostrar no recibo o destino final. Classificar as exigências como verificadas, divergentes, inconclusivas ou dispensadas expressamente pelo autor. Marcar o desvio e a necessidade de revisão sem inventar uma análise visual do material.

**Rastreabilidade e isolamento.** Relacionar cada efeito aos [tutoriais](./LTX_LEITURAS.md), à [avaliação do Órbita](./LTX_DIRECAO_E_POS.md) e aos perfis validados. Registrar versão, hash, semente quando aplicável, intervalo, parâmetros efetivos, origem, sinais, concessões de direção e prova apropriada. Manter prévias e intermediários na Entrada de Artefatos do projeto e respeitar as decisões de aceitar, descartar ou deixar em espera. O uso de um item em espera exige indicação do autor. Compartilhamento continua explícito.

**Integração proposta.** O [contrato de criação](../packages/contracts/src/creation.ts) e o SDK negociam a extensão opcional com versões compatíveis. O [agente](../packages/agent-core/src/creation-tools.ts) descobre operações pelo efeito e conduz as escolhas. O [catálogo e executor](../packages/agent-service/src/creation-executor.ts) e o [serviço de criação](../packages/agent-service/src/creation.ts) validam o trabalho e os direitos. O [visor de Artefatos](../desktop/renderer/artifacts.js) e o chat do Mac mostram o mesmo estado. Preservar as chamadas de catálogo, busca e geração existentes. Manter isolamento entre projetos e Home. Uma reversão de versão deve permitir reabrir artefatos já aceitos, sem repetir operações externas ou invalidar a revisão anterior.

**Teste em cada entrega.** Provar conversa nova, correção, retomada, falha de permissão, combinação incompatível, perfil ausente e mudança de provedor. Comparar agente padrão e Deep, mantendo o modo Plano sem efeitos. Repetir pedidos equivalentes no Codex quando possível e documentar diferenças de contexto, ferramentas e modelo. Comparar direção interpretada, chamadas inválidas, perguntas evitáveis, tempo, uso de memória, entregas úteis e julgamento do autor. Registrar desvios em relação à revisão anterior e incluir contraexemplos na suíte.

**Validação de engenharia prevista.** Conferir contratos, tipagem, compilação, suíte e roteamento local de leitura conforme [instruções de verificação](../AGENTS.md#verification). Exercitar [sequências](../test/video_sequence_test.py) e [reparo](../test/video_edit_test.py) com FFmpeg, além de modelos e ativos reais no aplicativo do Mac. Provas com modelos simulados ficam identificadas como provas de infraestrutura. Cada mudança de adaptador ou de modelo exige repetir as provas das operações afetadas.

**Se faltar compatibilidade.** Manter a intenção na ontologia e a operação com estado de expansão. Documentar a entrada ou componente ausente, verificar uma alternativa em etapas e apresentar a diferença ao autor. A ausência de um operador não impede validar as outras entregas. Acompanhar separadamente o que ficou sem execução comprovada e o que o autor já consegue usar.

## Fora do escopo

Executar trabalhos no Alien ou integrar outros provedores externos nesta entrega. Studio, Desktop e ComfyUI continuam como fontes de comparação e de requisitos.

## Referências de partida

Motor compartilhado do Companion, ambiente Criação de Mídia no Mac. A revisão local `51019f0` amplia o [catálogo de operações](./LTX_DIRECAO_E_POS.md). Os [tutoriais comentados](./LTX_LEITURAS.md) e os critérios do Órbita orientam a cobertura. Aplicação principal desta proposta: Companion macOS. A referência do Órbita é consultada sem importar código ou alterar aquele produto.
