# Editar no artefato e conversar com o agente

Editor no Mac e inventário da base 0.13.25. [Perfis e testes](LTX_DIRECAO_E_POS.md) · [leituras](LTX_LEITURAS.md). Abrir uma versão continua sendo uma operação de leitura. As ações de geração e edição usam a autorização do projeto. Referências liberadas apenas para movimento ou câmera não ficam disponíveis para retoque integral.

## Usar o editor integrado ao chat

Em **Artefatos**, abra **Editar** na imagem ou no vídeo do projeto. O editor fica ao lado da conversa. Em uma imagem, marque a área com caixa, pincel ou laço, pinte o que deve ser protegido e confira o contorno. Em vídeo, delimite o trecho com os quadros inicial e final inclusivos. Ajuste os desenhos por quadro. A segmentação e o acompanhamento locais trabalham em blocos de até 24 quadros. Revise as falhas sinalizadas antes do envio.

**Anexar ao chat** fixa a versão, a área e o tempo para um envio. Se mudar o desenho, anexe de novo. Experimente “refaça o movimento dentro da marca, mantendo o fundo e o som”. O agente recebe o resumo da seleção. O serviço vincula a geometria local à execução e confere novamente o acesso. Use a comparação com a origem para decidir se aceita a versão. [Passos de revisão e teste](MEDIA_CREATION_WORK.md#conferir-o-contorno-pelo-chat).

O Retake do LTX local regenera o intervalo inteiro. O Companion compõe a região marcada com o original, confere o exterior decodificado em YUV e conserva a trilha de áudio da fonte, quando presente. O trecho usa 8 a 96 quadros em tomada de projeto SDR a 24 fps. A máscara restringe a composição final. A coerência visual do conteúdo gerado precisa de revisão. A luz local ajusta ganho, a remoção usa OpenCV e a sobreposição usa um segundo insumo. O controle de movimento por guia permanece distinto da máscara de edição.

A tabela a seguir registra também os objetivos futuros. Continuam pendentes a geração de máscara alfa com Alpha Gen, iluminação generativa, inpainting espacial nativo do LTX, HDR/EXR e a integração do Shot Edit hospedado. Consulte a [pós-produção do LTX](https://docs.ltx.io/open-source-model/vfx-post-production/overview/).

## Ponto de partida em 0.13.25, antes do editor

O [visor](../desktop/renderer/artifacts.js) abre sob demanda. O comando de chat fecha o visor e coloca o ID e os parâmetros no texto editável. O vínculo do artefato vale para o pedido seguinte. A área e o intervalo enviados como texto não acompanham as mudanças do visor. A marca não é autorização de processamento externo.

- Imagem tem até 64 retângulos normalizados, renderizados numa máscara única. O [worker](../packages/agent-service/creation/worker.py) recompõe o exterior com a fonte local. Não há seleção do contorno nem máscara de vídeo propagada. A edição usa a máscara apenas quando o perfil aceita essa entrada.
- Vídeo tem início e fim em segundos, arredondados a 24 fps. A região no vídeo criado é um retângulo. A área indica onde intervir e só limita os operadores que a implementam. Ao marcar uma área, o cursor pode estar fora do intervalo. O vídeo importado tem autorização específica para guias. Abrir uma mídia protegida para visão não amplia seu uso pela ferramenta de edição. Há comparação de duas tomadas no mesmo relógio, repetição de intervalo e navegação das emendas. Falta manter A/B e chat abertos durante a edição.
- As opções do [catálogo](../packages/contracts/src/creation.ts) são filtradas pelos perfis e insumos. Compare o [adaptador de edição](../packages/agent-service/creation/video_edit.py), o [acabamento local](../packages/agent-service/creation/video_finish.py) e os [limites do render](../packages/agent-service/src/creation-executor.ts).

## Operações de pós por intenção

| Pedido do autor | Controle no visor | Alcance atual no Companion e próximo adaptador |
| --- | --- | --- |
| Refazer a ação entre duas marcas | Entrada inclusiva, saída exclusiva, contexto antes e depois, travas de som e duração | LTX retake via MLX. 8–96 quadros, intervalo inteiro. Provar a invariância do exterior e do áudio. Repetir o intervalo com alças de revisão nas duas emendas. |
| Continuar depois da saída | Último quadro, referência e tempo extra | LTX extend com contexto dos últimos 25 quadros, extensão de 8–96 em múltiplos de 8, silenciosa. Prolongar para trás é outra capacidade. |
| Trocar o trecho por uma tomada pronta | Marcar entrada e escolher a substituta | compose por tempo com geometria igual. Substituir pixels por máscara e propagar um retoque são outros contratos. |
| Seguir só uma parte da referência | Conferir trecho, recorte, movimento, câmera ou ambos, separar o que preservar | Controle estrutural LTX Union, guia relativo, bordas ou luminância, câmera 2D. Mostrar sinal e resultado ao lado da fonte, sem ampliar a permissão. Uma trajetória desenhada descreve o percurso, sem reconhecer o objeto. |
| Apagar ou trocar um objeto | Pincel positivo e negativo, suavizar borda, preservar oclusores, revisar máscara no tempo | Hoje erase faz preenchimento local OpenCV e overlay compõe no retângulo com deslocamento linear opcional. Integrar segmentação assistida e recuperação de fundo por [Inpainting e Outpainting](https://docs.ltx.io/open-source-model/feature-guides/editing-effects/in-outpainting). Mostrar a diferença e recompor o exterior a partir do original. |
| Isolar o elemento | Ver o alfa em cinza e sobre fundos claro, escuro e quadriculado | [Alpha Gen](https://docs.ltx.io/open-source-model/vfx-post-production/alpha-gen/) escolhe o assunto principal automaticamente. Usar seleção e rastreador explícitos para outro objeto. Não inverter uma máscara de edição ao exportar um matte. |
| Retocar um quadro e aplicar ao plano | Congelar, editar como imagem, escolher os quadros de referência, conferir o retorno após oclusão | Retoque de imagem e pose-guia não propagam edição. [Shot Edit](https://docs.ltx.io/api-documentation/api-reference/async-video-generation/submit-video-shot-edit) é uma rota de API separada, sem ativação automática. |
| Trocar luz, cenário ou proporção | Gizmo de direção, elevação, intensidade e referência. Nova janela com áreas a gerar e a preservar | Ganho de luma, ajuste global de crominância, redimensionamento e barras SDR locais. [Relight](https://docs.ltx.io/open-source-model/feature-guides/editing-effects/relight), expansão generativa, modelagem de sombras, contato e oclusão dependem de operadores próprios. |
| Restaurar e entregar | Amostra 1:1, versão de revisão e master com especificação explícita | Entrega SDR YUV420p 8 bits. [Pós oficial](https://docs.ltx.io/open-source-model/vfx-post-production/overview/) requer avaliar separadamente restauração, Layout to Render, resolução nativa, HDR e EXR. Não transportar disponibilidade entre MLX, ComfyUI, Python e API. |

## O que seria preciso em cada seleção

**Antes da inferência.** Vincular uma foto ao começo, meio, final, resultado desejado de uma correção ou referência de materiais. Papéis distintos podem vir do mesmo arquivo. Para o mesmo instante, distinguir um ponto a acompanhar, uma pose a sugerir e uma máscara que de fato limita a edição. Uma mudança de layout de tela recalcula apenas a sobreposição: os dados pertencem à mídia original já orientada. Seleção pelo lado B da comparação deve identificar B, mesmo se A tiver a mesma resolução. Fora da imagem, nas barras do visor, não há coordenada gravável.

**Durante a revisão.** Uma seleção ativa aparece no cursor da linha do tempo e no vínculo do compositor. Se a conversa disser “aqui também”, usar a nova marca. Se disser “igual à edição anterior”, recuperar a receita daquela versão. Se o escopo mudou (por exemplo, uma versão foi cortada), reprojetar só quando houver uma transformação e uma relação de tempo comprovadas. Guardar a seleção em separado permite ajustar a máscara sem executar geração nem pedir ao modelo de linguagem para redesenhar pixels.

**Depois da edição.** Para comparar correções com alfa, luz e sombras, adicionar pelo menos três vistas à comparação atual: separação móvel, diferença com o fundo protegido e sobreposição da máscara. Mostrar a falha de uma trava como erro de validação, e um detalhe estético como ponto de revisão. Uma troca automática de motor com capacidade inferior não satisfaz o pedido. Na mesma tela o autor escolhe entre pagar a geração completa, corrigir apenas um intervalo ou voltar à origem.

## Referências de interface lidas no Mac

- Prisma, ferramentas/prisma/web/editor.js e PRODUTO.md. Há pincel, borracha, tamanho real da tela, prévia e conferência da revisão de partida. Associar a máscara ao conteúdo e permitir retirar a marca antes da inferência. Esta comparação não exige carregar a pasta de outro projeto no motor.
- Órbita, ferramentas/orbita/LTX.md, LEITURAS-LTX.md e PRODUTO.md. O estudo de pós compara a fonte com a variação, marca intervalos e revisa as emendas. A linha do tempo de produção é uma meta. Começar pela tomada selecionada e um relógio comum entre fonte, guia e resultado.
- Companion, foto e vídeo na entrada. Dar a cada seleção a versão e o papel exatos. Uma referência selecionada para guiar a câmera não permite editar todo o vídeo de origem.

## Fluxo proposto

1. Em Criação de Mídia, abrir automaticamente no visor lateral a nova saída principal do pedido em foco. Exibir miniaturas das demais opções e intermediários. Manter o foco do teclado, a seleção e o rascunho durante o streaming. Uma chegada em segundo plano oferece uma miniatura sem interromper uma edição. O visor mantém o estado de entrada até a decisão do usuário.
2. Do Prisma, adotar navegação em escala de pixel, pintura, borracha, histórico e revisão de máscara sobre a versão exata. Permitir regiões nomeadas para alterar e proteger, contorno livre, seleção assistida por pontos positivos e negativos, inversão, expansão, contração, desfoque de borda e sobreposição com opacidade ajustável. A mesma semântica vale para objetos, paisagem, texto e efeitos.
3. Do Órbita, adotar uma régua de uma tomada com cursor, entrada, saída, zoom, avanço unitário, repetição e marcadores de defeito. Mostrar faixas para fonte, som, guia, seleção e versões. Alternar original, guia processado, resultado, A/B, divisão, diferença e máscara pelo mesmo índice de quadro. Indicar os quadros de guarda sem contá-los no resultado. Mapear tempo da fonte pelo PTS e tempo do motor em quadro inteiro. Não reaplicar fps do motor ao original de taxa variável.
4. Permitir travar a seleção na tela, animar por quadros-chave ou seguir um objeto. Um segmentador local recebe cliques e região de interesse no quadro escolhido. Propagar para frente e para trás só no intervalo autorizado. Mostrar falhas de confiança, respeitar cortes e permitir corrigir uma máscara e recalcular até a próxima âncora. Guardar máscaras e receitas como artefatos derivados, sem embutir mapas de pixels no chat.
5. O editor publica ao chat um vínculo tipado (projeto, conversa, id, versão e hash da fonte, revisão da seleção, geometria e transformação, quadro, intervalo, referências com função, máscaras, som e áreas protegidas). O agente recebe somente o resumo com identificadores válidos. A ferramenta lê a revisão no serviço local, mediante escopo e autorização. O usuário pode inspecionar, fixar ou remover a seleção. A mensagem congela sua revisão. Uma marca nova não altera uma geração em curso. Expiração de permissão, troca de projeto, espera ou divergência de versão pedem nova seleção.
6. O agente descreve a operação, a concessão, a área que poderá mudar, o modelo instalado e a necessidade de envio. Se a ferramenta só puder refazer o quadro todo e a intenção exigir proteger o exterior, recusar a receita incompatível e sugerir outra prévia. Nenhum envio externo sem a confirmação existente. Comparar e aprovar uma nova versão na entrada, preservando o original.

## Aceite no Mac

- Primeira entrega: ver uma saída nova sem sair do chat, selecionar os quadros 48–71, pedir uma nova ação, repetir os limites, ouvir o áudio e confirmar os hashes externos. Reabrir, mudar a seleção e provar que o pedido anterior aponta para a versão e intervalo antigos.
- Segunda: clicar no elemento de trás, excluir o da frente e raspar a borda da máscara. Conferir antes, durante e depois do cruzamento. Se a seleção se perder, marcar a falha sem aplicar uma troca de alvo. Provar que o exterior protegido e o áudio ficaram intactos. Repetir com uma cena sem pessoas.
- Terceira: enviar um quadro para retoque, comparar a edição proposta no plano, voltar à versão de partida e verificar que uma guia revogada não permite nova inferência. Só anunciar uma rota LTX específica depois de provar versão, pesos, entrada, licença e resultado nesse Mac.

## Como o chat deveria receber uma marcação

Exemplo de estado visível ao autor: **V3 · 00:02–00:03 · seleção A, seguir · som travado · fundo protegido**. Colocar a seleção no painel ao focar um resultado, e um botão para retirar o vínculo sem apagar as marcações. Uma conversa com a outra versão deve destacar que a marca pertence a v3. Sugerir revalidar a seleção em v4 em vez de projetar coordenadas sem conferência. Imagem sem tempo omite o recorte e o cursor.

| Expressão | Significado para a sessão | O que conferir antes de calcular |
| --- | --- | --- |
| “Nisso aqui” | Referência explícita da versão, marca e quadro visível ao enviar | Seleção inexistente, ambígua ou de outro projeto pede esclarecimento. Diretivas de cena anteriores não alteram a escolha atual. |
| “Use esse vídeo como guia” | Papel de referência, duração, ponto inicial, transformação espacial e uso autorizado | Movimento, só câmera ou ambos. Mostrar o mapa que realmente vai para o modelo. Escolher intensidade e preservar campos que não foram alterados. |
| “Mude só isso aqui e acompanhe até sair” | Pista de máscara com quadros-chave, intervalo, parada e áreas a preservar | Se o executor só aceita caixa, pintar uma máscara irregular não pode disparar uma caixa envolvente. Se o plano exige oclusão, revisar a cobertura antes de inferir. |
| “Volte à anterior e repita” | A variante citada contém receita, guia, seleção e restrições congeladas | Conferir validade dos vínculos, informar o que foi alterado, nunca incluir automaticamente itens em espera. |

As ferramentas do agente devem consultar a seleção vinculada, propor operação e devolver uma versão verificável. A montagem de filtros, o suporte do perfil e as permissões pertencem ao serviço. O agente pode propor marcas, sujeitas à revisão visual. Ele não precisa receber o arquivo inteiro para entender onde o autor clicou.

## Mapeamento das funções do LTX e do chat

Escolher no visor uma origem e um resultado e tratar cada etapa como uma bifurcação reversível. Os exemplos abaixo são especificações para o editor.

**Pista a proteger e pista a gerar.** Se o autor disser “deixe o fundo exatamente como está”, a máscara espacial precisa ter uma zona intocável verificada pelo compositor. A dilatação usada pelo modelo para gerar contexto pode ir além da marca. Ela não é o limite autorizado de escrita. Em vez de mostrar um único contorno, sobrepor o contorno da máscara real e a faixa suave editável. O guia de [Inpainting](https://docs.ltx.io/open-source-model/feature-guides/editing-effects/in-outpainting) pede sequência de máscaras com o mesmo número de quadros e proporção. Para um objeto que se move, inspecionar toda a pista e inverter a interface de apagamento ao usá-la como alfa quando a semântica exigir.

**Correção do percurso.** Marcar a trajetória desejada como pontos com tempo, direção e papel. Dispor seta ao lado do alvo e marcador no instante, além de distinguir o vetor da câmera do vetor do elemento. Exemplo sem personagens: “traga este disco para o meio no quadro 32 e proteja o de cima”. Uma pista de controle afeta a geração de movimento. O editor que promete proteção exata precisa recompor e verificar a outra pista. Um guia de bordas ou de profundidade não prova que o motor preservou a cor e a identidade.

**Som.** Exibir a forma de onda junto das marcas, evitar desencontro por recorte e distinguir “mantenha a fala”, “use o som para dirigir a imagem”, “gere atmosfera” e “misture”. Ao regenerar uma parte muda, preservar os canais externos. Mostrar ao autor o que muda quando um executor gera uma nova pista.

**Revisão e acabamento.** Cartão no resultado com diferença antes/depois, variações, quadros não cobertos e estado de revisão. Para restaurar ou ampliar, mostrar resolução real de trabalho, grade dos blocos quando aplicável, detalhes inventados, cintilação e emendas. Para HDR identificar espaço de trabalho e entrega, transferência, precisão, trilhas auxiliares e arquivo de revisão. A conversão ordinária para SDR não atende à composição EXR. Não descartar rate, padding, timecode ou faixa silenciosamente.

## Direção além do recorte

- Propagação e composição pedem controles diferentes. Para propagar, conservar o timestamp do quadro editado e anexá-lo à tomada que lhe deu origem. Para [composição](https://docs.ltx.io/api-documentation/api-reference/async-video-generation/submit-video-compositing), preparar o posicionamento, a escala, a duração e o acompanhamento primeiro. Marcar frente, fundo, contato, sombra e reflexo para a revisão. Um recorte automático por alfa não escolhe um objeto nomeado.
- Para [Layout to Render](https://docs.ltx.io/open-source-model/vfx-post-production/layout-to-render/), manter o vídeo de blocagem e o primeiro quadro dirigido como insumos distintos. Para relight, expor o controle de direção, elevação e intensidade. Para expansão, ajustar a área de saída e pintar a área que pode ser inventada. Para retoque, distinguir a máscara de processamento, a borda de composição e a seleção projetada na prévia do chat.
- Para cada resultado, mostrar se a operação é do MLX instalado, uma transformação determinística, um perfil adicional a instalar ou um serviço externo. Em particular, a receita oficial de relight tem restrições de versão próprias. [Retake de API](https://docs.ltx.io/api-documentation/api-reference/async-video-generation/submit-retake) e [Extend de API](https://docs.ltx.io/api-documentation/api-reference/async-video-generation/submit-extend) têm limites e custos próprios. O roteiro de implementação prioriza o trecho autorizado local, edição guiada e revisão antes de ativar uma nova integração.

## O que observar na emenda e no minuto

No caso de duas etapas, marcar o último quadro sob controle estrutural, a imagem de passagem, a primeira imagem nova e a chegada real solicitada. Mostrar a referência do guia em cinza no tempo em que o algoritmo deixou de usá-lo. Conferir o percurso que saiu, não só o quadro final. Se o autor pedir continuidade simultânea e o perfil oferecer apenas uma troca, solicitar revisão.

No caso de sequências, manter ligados o mapa de referência e a tomada em todas as passagens. Além de rever os quadros de transição, identificar perda de cor, foco, área e coerência dentro de cada trecho. Voltar à região pelo marcador. O ensaio de continuidade de forma e trajetória não prova consistência facial ou persistência sob oclusão. A decisão de aceitar continua com o autor.
