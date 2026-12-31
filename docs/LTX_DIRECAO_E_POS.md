# Direção, geração e pós com LTX no Companion

**Decisão prática.** Para uma transformação com gesto, nomeie as imagens de partida e chegada, reserve tempo para o gesto, use uma pose intermediária se a trajetória for importante e aprove a prévia **antes** de continuar. Para reparar dois segundos de uma cena boa, envie o intervalo a `retake`. Para criar os dois segundos seguintes, use `extend`. Para trocar um pedaço por material já pronto, use `compose`. Cada escolha tem insumos, limites de execução e critérios de revisão próprios.

Fonte Companion em desenvolvimento sobre `b477e8dd733925df2bfcd30e4bc70ebefed98a51`. Perfil do ensaio no Mac: LTX-2.5 Distilled Q8, [port MLX fixado na árvore](../packages/agent-service/creation/locks/ltx.txt), [manifesto dos pesos](../packages/agent-service/creation/models.json), 24 fps. [Índice comentado dos tutoriais e fontes técnicas F00–F29](LTX_LEITURAS.md). Referências de produto do VideoMaker lidas na árvore local: [LEITURAS-LTX.md](../../../../../VideoMaker/ferramentas/orbita/LEITURAS-LTX.md) e [LTX.md](../../../../../VideoMaker/ferramentas/orbita/LTX.md). A primeira organiza as leituras por decisão de produção. A segunda subordina a disponibilidade à prova da combinação de versão, pesos, adaptador, entrada e entrega. Esse critério orienta a matriz abaixo.

[Pós no visor · o que já funciona, a seleção vinculada ao chat e o que exige integração](POS_NO_VISOR.md)

## 1. O que a direção precisa decidir

1. **Escolher o plano.** Separar assunto, ação observável, contato, reação, câmera, composição de saída, luz e instante sonoro. Pedir ao autor a personagem quando ambígua e a finalidade da referência. Preparar recortes e mapas sem lhe pedir parâmetros de engenharia. Usar um trecho autorizado, com início, duração e finalidade. Guardar a relação entre o original e a variação.
2. **Planejar o movimento.** Descrever situação estável, trajetória e término, nessa ordem. Manter luz, espaço, aparência e direção de tela entre trechos. Para câmera que recua, dizer o que ela revela. Uma câmera fixa com uma cabeça em close e um corpo inteiro no destino cria competição entre zoom e mudança de escala. Uma pose sentada e outra de pé também exigem uma ação que explique a diferença. Perguntar pelo resultado criativo se uma transformação encoberta por luz contrariar a intenção.
3. **Ajustar à receita real.** Consultar `creation_catalog({})` e em seguida o perfil relevante. Considerar disponibilidade, pesos, custo e geometria. Usar `artifact_search` para localizar as versões pelo ID. As descrições salvas representam intenções. Para julgamento visual, examinar os quadros ou pedir revisão. O catálogo apresenta `videoDirection` e, na consulta por motor, `operations` com intenção, campos, combinações incompatíveis, resultado e verificação. O agente escolhe o perfil e monta o pedido. O contrato valida UUIDs, permissões e combinações antes de alocar a inferência. [Contrato](../packages/contracts/src/creation.ts) · [Validador](../packages/agent-service/src/creation-executor.ts) · [Autorização e recibos](../packages/agent-service/src/creation.ts)
4. **Comparar e corrigir.** Quando houver dúvida de movimento, testar primeiro 2–5 s, manter semente, fonte, pose, resolução, tempo, força, adaptador e câmera. Alterar uma variável. Assistir ao bruto e ao resultado, inspecionar a guarda, desacelerar dois lados da emenda e verificar o último gesto antes da âncora. Reparar só a região temporal ruim. Uma saída decodificável prova execução. O autor aprova ou rejeita a versão.
5. **Entregar e conservar.** Devolver o UUID do resultado completo e manter originais, condições, saídas brutas, trilhas e variações na entrada de Artefatos. Continuar respeitando a indicação explícita para itens em espera e as autorizações por trecho. Ao aprovar uma nova referência, enumerar descendentes e oferecer novas variações somente para a seleção do autor. Esse último passo ainda exige um navegador de dependências e revisão.

### Exemplo de chamada para a ferramenta existente

Depois de escolher a tomada, o agente consulta `creation_catalog({"engine":"ltx"})`. Neste exemplo deve substituir os três nomes entre sinais pelos UUIDs das imagens escolhidas. A chamada pede quatro segundos. Há um instante de pose e três ações. O peso da pose e a posição não obrigam o modelo a reproduzir um quadro exatamente.

```json
{
  "engine":"ltx", "title":"Mudança de guarda · prévia",
  "width":384, "height":512, "frames":96, "seed":314,
  "inputs":{"base":"<partida>","keyframe":"<apoio>","endFrame":"<chegada>"},
  "keyframeAt":40, "keyframeStrength":0.65,
  "prompt":"One uninterrupted medium shot. Two figures on a blue mat, white on the left and blue on the right. Side light. Locked camera.",
  "beats":[
    "White shifts weight onto the left hand. Blue bends the leading knee.",
    "White catches the forward ankle with the right hand and draws it in. Blue leans forward.",
    "Blue steadies with both hands. Both settle into the final position."
  ]
}
```

O exemplo ilustra o contrato. Esta cena de luta ainda precisa passar pela inferência e revisão. Para seguir um vídeo, substituir a pose, o fim e os beats por `inputs.base`, `inputs.guide`, `roles`, `cameraSource` e `controlStrength`. O prompt descreve aparência, espaço e câmera. O guia carrega a estrutura temporal. Usar o recorte já autorizado em vez de descrevê-lo novamente como uma segunda coreografia.

## 2. Decisões e parâmetros reais do motor

A resolução é a de trabalho. O executor centraliza e recorta as referências segundo a proporção de saída. Verificar mãos, pés e objetos antes de animar. Usar o mesmo aspecto nas variantes. O exemplo de prévia 384 × 512 reduz o custo de uma tentativa. Testar 576 × 768 quando o gesto passar. 24 fps em todas as operações LTX. O perfil Distilled é fixo em oito passos, sem controle CFG, prompt negativo ou força genérica. O caminho comum usa refinamento em duas etapas. Union executa uma etapa, adaptador 1, primeira imagem 1, sem áudio.

| Decisão | Chamada e limites desta versão | Como julgar |
| --- | --- | --- |
| Começar só com texto, animar ou unir extremos | `ltx` com prompt, opcional `inputs.base` e `endFrame` dependente da base. Para uma imagem sem destino, Wan também está disponível se instalado. | Conferir percurso, velocidade e chegada espontânea antes do último quadro. O acabamento fixa os extremos quando fornecidos em par. |
| Pose interior | `inputs.keyframe`, `keyframeAt` em quadros a partir de zero, dentro de (0, frames−1), `keyframeStrength` 0,01–1, padrão 0,8. Até 145 quadros sem guia. | Pose é condição gerativa. Comparar a entrada e saída do gesto. Força excessiva pode congelar a composição ou duplicar o sujeito. |
| Ações ordenadas | `beats` com 2–6 ações em inglês, 49–113 quadros, sem guia. Prompt comum e ações até 1.800 caracteres juntos. Divisão equilibrada nos instantes latentes, com sobra nos primeiros. | Os tempos exatos de cada ação são aproximados. Contar as ações realmente visíveis. |
| Duração | `frames` de 8 a 2160. Até 145 quadros usar 8n ou 8n+1, depois 8n. Dimensões múltiplas de 64. Uma guarda para 8n. | Medir quadros, FPS, duração, proporção e possíveis congelamentos. O limite de 90 s inclui várias inferências. |
| Encadear | `segmentPrompts` contém ceil(frames/120) instruções autossuficientes. A cada passagem descrever gesto, mudança e pose de saída. Semente incrementa. | Conferir a guarda oculta, primeiro quadro seguinte e ritmo. Uma imagem herdada não transporta velocidade nem memória de identidade. |
| Escolher movimento | `slice` em 24 fps, `start` zero, `frames` úteis. Depois `depth` com `inputs.clip` e `motion` explícito. `relative` estima profundidade, `canny` detecta contornos e `luminance` mede brilho. | Conferir recorte mudo, partida, guia e número de quadros. Para trechos com guarda, repetir o último autorizado. Não usar o quadro seguinte da fonte. |
| Aplicar controle | `ltx` com `inputs.base` e `inputs.guide` na mesma resolução e duração. `roles` informa sujeitos e objetos. `cameraSource` aceita fixed, guide e directed. `controlStrength` de 0,01 a 1, padrão 1. | Força do sinal é distinta do peso do adaptador. Câmera combina intenção textual com o escopo permitido. Sem pose interior, âncora final, beats ou som nativo neste caminho. |
| Usar som | `nativeAudio:true` até 113 quadros sem guia. `a2v` usa `inputs.audio` autorizado, imagem inicial opcional, `start` e 25–97 quadros em 8n ou 8n+1. | Conferir `scene.mp4`, vídeo mudo e WAV. Entrada cortada por amostras a 48 kHz, 2.000 por quadro. O trecho original é usado na montagem. A trilha sintetizada curta recebe silêncio no final do MP4 conforme necessário. |
| Refazer ação | `retake` recebe `inputs.clip`, descrição, `start` inclusivo e `frames` de 8 a 96. O fim é exclusivo. Janela com até 25 quadros de cada lado e ajuste à grade latente. | Recombinar somente o intervalo solicitado. Comparar hashes dos pixels decodificados e conferir as duas junções. Fora do trecho o vídeo fica protegido. O áudio é copiado. |
| Acrescentar ação | `extend` lê 25 quadros finais do clipe, adiciona 8–96 em blocos de oito. Omitir `start`. | Preservar prefixo, direção e velocidade. A extensão não cria trilha extra. Planejar som à parte. |
| Substituir material pronto | `compose` com `inputs.clip`, `inputs.replacement`, mesmo tamanho, 24 fps, início e duração. Saída edit.mp4. | Comparar o que está fora do recorte e garantir ausência de salto nas pontas. |

Edição generativa exige fonte com 25–2160 quadros, 24 fps, YUV420p, pixels quadrados, sem rotação, dimensões múltiplas de 64 entre 128 e 1920, área até 901.120 pixels. Omitir dimensões. Total com extensão até 2160 quadros. A retomada conserva trilha, contexto, janela regenerada, trecho regenerado e nova montagem como objetos distintos. Ao receber referência restrita, a autoridade exige recorte com permissão específica. A referência de gesto não libera a cópia integral, a voz ou o uso como material de edição.

[Implementação de geração](../packages/agent-service/creation/video_local.py) · [Montagem de sequências](../packages/agent-service/creation/video_sequence.py) · [Pós temporal](../packages/agent-service/creation/video_edit.py) · [Entrada, som e entregáveis](../packages/agent-service/creation/worker.py)

## 3. Prova de controle segundo o Órbita

Compare o [fluxo de controle estrutural](https://docs.ltx.io/open-source-model/feature-guides/structural-control/union-control) com a [compatibilidade de pesos e operadores](https://docs.ltx.io/open-source-model/reference/workflow-asset-compatibility). Na receita local, o guia é preparado antes da chamada Union. A função que o entrega registra qual arquivo foi efetivamente lido.

O caso Ronin expõe dois erros diferentes. A partida ilustrada colocava o lutador superior de joelhos. Na referência ele pressionava em pé. O assistente de direção do Órbita também permitia que a escolha implícita do sinal virasse luminância. O primeiro ensaio de um minuto chegou a 1.440 quadros em 12 janelas, com 11 transições, 384 × 256 e 24 fps. A mudança de guarda falhou e a entrada do árbitro introduziu outro participante. No controle de cinco segundos com profundidade, o apoio de cima melhorou, mas as pernas continuaram comprimidas. São resultados descritos pelo Órbita no M3 Max de 64 GB. [União estrutural e compatibilidade](LTX_LEITURAS.md#manual-técnico-de-geração-edição-e-pós)

**O que medir antes de repetir um minuto.** Colocar no mesmo relógio fonte, quadro inicial, guia entregue, bruto e versão montada. Marcar contato de mão, pé apoiado, troca de lado, quem passa à frente e se o terceiro participante pertence à tomada. Verificar a diferença entre a localização de cada corpo no primeiro instante e sua posição no mapa. Um mapa mais limpo pode eliminar um punho inteiro. A referência Union admite redução espacial. A prova de 384 × 256 do Órbita usou controle codificado em 192 × 128. Uma revisão no tamanho da prévia precisa ser repetida no tamanho efetivo do guia. [F02](LTX_LEITURAS.md) · [Union no manual](LTX_LEITURAS.md#manual-técnico-de-geração-edição-e-pós)

**Rastrear o que entrou.** A preparação salva um guia mudo. O controle Canny faz conversão para cinza, suavização gaussiana 5 × 5 e limiares 80/160. O de profundidade calcula estimativas por quadro com Depth Anything V2 Small e escala pelos percentis 1 e 99 do trecho. Rejeitar a referência com duração ou geometria divergente. O caminho de geração lê efetivamente o vídeo de controle, registra o hash do guia, a primeira imagem ajustada, o adaptador, as forças, papéis, direção de câmera, prompt, seed, FPS, quadros internos, tempo, pico MLX e o hash do bruto em `control.json`. Conferir o hash do bruto em `model.mp4`. O recorte de entrega `take.mp4` possui outro hash no recibo do executor. O valor `revision` identifica a receita instalada. Cada cópia produzida pelo executor recebe seu digest. O pico do MLX representa alocações do framework.

**Longas e retomada.** Cada passagem registra [start,stop) útil e [controlStart,controlStop) com guarda. O corte é recodificado sem perdas para evitar deterioração adicional. A sequência calcula o resumo do guia original, mede o corte, passa o hash à inferência, exige concordância com o recibo da leitura e volta a conferir após a execução. A assinatura inclui opções e entradas. A retomada verifica o prefixo íntegro, imagens de transição e controle antes de reaproveitar. O arquivo `sequence.json` conserva as condições por passagem e a lista de hashes das referências. A aprovação visual de cada guia por janela e a exportação de todos os recortes efetivos para revisão sincronizada ainda precisam de integração com o visor. A recuperação cobre o trabalho interrompido no diretório privado. Mudar a receita em um novo pedido cria outra operação.

| Rodada do Órbita | Critério para o Companion | Situação local |
| --- | --- | --- |
| A · controle simples | Autorizar, recortar, guardar escala de cinza e comparar início, meio, contato e fim. | Luminância disponível como linha de base explícita. A prova de 60 s do Ronin pertence ao Órbita. |
| B · trocar o estimador | Manter aparência, instrução, força, câmera e semente. Medir deriva na profundidade. | Ensaio de profundidade com fonte sintética de movimento. |
| C · corrigir o quadro inicial | Refazer primeiro as posições, silhuetas e apoios incompatíveis. Repetir a mesma receita. | Imagem inicial selecionável. Falta repetir com personagens sobrepostos e aprovação humana. |
| D · mudar representação | Isolar borda, pose ou máscara revisada e acompanhar as duas pessoas. | Canny executado. Pose de esqueleto temporizada e máscara por participante pendentes. |
| E · transferir atuação | Usar imagem de aparência, clipe condutor, legenda temporal e adaptador próprio. | Union condiciona a estrutura. Motion Transfer, identidade Ingredients e controle de trajetória esparsa exigem operadores diferentes. |
| F · continuidade | Em cinco segundos, comparar guarda única e contexto temporal. Repetir nas emendas e com outra produção. | Sequência por guarda e extensão a partir de 25 quadros operam separadamente. Falta comparação cega e prova real de um minuto guiado. |

A inferência tem de sobreviver a um teste de integridade e a uma decisão artística independente. Se o gesto falhar em cinco segundos, revisar partida e sinal primeiro. Após escolher a receita, testar duas janelas com gesto atravessando a emenda. Se a pose estiver certa mas a velocidade reiniciar, comparar extensão com histórico, mudar a divisão ou reparar a emenda. Para o ensaio de 60 s, exigir 11 junções revistas, 1.440 quadros inteiros, uma interrupção e retomada, uma segunda produção e registro do aceite. Guardar semente e SHA-256 permite recuperar uma receita. Diferenças entre backends, versão e precisão podem variar pixels.

## 4. Studio, Desktop, modelo aberto e serviço hospedado

O [Studio](https://ltx.io/studio) organiza autoria, colaboração e modelos de diversos fornecedores. O [Desktop](https://docs.ltx.io/open-source-model/reference/workflow-asset-compatibility) fornece uma aplicação própria. A [tabela de compatibilidade](https://docs.ltx.io/open-source-model/reference/workflow-asset-compatibility) vincula cada operação à família, estágio, pesos e adaptadores. As [operações de pós](https://docs.ltx.io/open-source-model/vfx-post-production/overview/) têm receitas individuais. O port MLX local passa por uma verificação própria. Uma chamada remota exigiria configuração, informação de custo e autorização de envio. A implementação desta revisão usa somente o caminho local.

### Como aproveitar a linguagem do Studio

| Produto e decisão de autoria | Recurso do Companion ou próximo incremento | Evidência de aceite |
| --- | --- | --- |
| Roteiro, breakdown e storyboard | Agente pode criar ficha de cena, converter intenção em lista de planos, imagens e prompts com referências. Falta uma prancha navegável com duração por cena e estado das variações. | Alterar uma indicação num plano, preservar cenas vizinhas e reabrir a versão anterior. |
| Elements, personagens, estilo e cenário | Artefatos aceitos, imagens de partida, poses e variações dão referências. Para continuidade persistente, guardar ficha de rosto, roupa, luz, vistas e objetos com versão e papel por plano. | Conferir o rosto em perfil e de frente, em outra iluminação e após oclusão. [F04 e Elements](LTX_LEITURAS.md) |
| Canvas, exploração e Gen Space | Galeria guarda tentativas. Para aproximar a experiência, oferecer comparação A/B no mesmo instante, pilhas por plano e congelamento das variáveis que o autor quer conservar. | Uma única troca de guia deve aparecer como diferença, com acesso ao bruto e aos dados da tentativa. |
| Geração dirigida | Escolher primeiro o que conduz a cena, por exemplo voz, pose, tempo ou estrutura. Mostrar só os controles compatíveis com o perfil local. Um tutorial que usa Kling ou outro fornecedor precisa de integração e autorização próprias. | O pedido mantém as restrições de câmera, identidade e duração ou informa a combinação indisponível antes de gerar. |
| Editor e revisão | A ferramenta já trata intervalos, versões de saída, extensão e composição. Faltam pistas editáveis em conjunto, loop de seleção, atalhos de corte, comparador e notas com códigos de tempo. | Uma correção a partir da seleção do autor deve desenhar o intervalo protegido, reproduzir as duas bordas e permitir voltar. [Editor Desktop](LTX_LEITURAS.md) |
| Entrega, campanhas e variantes | Derivar cada formato do plano aprovado e conferir safe area, duração, trilha e cor. Associar material aprovado a origem e versão. | Validar ida e volta com o aplicativo de montagem. Exportar uma cópia leve para conferência. EDL, OTIO e XML exigem ensaio de reimportação. |

### Matriz ampliada de geração e pós

As fontes F correspondem às entradas do [manual técnico indexado](LTX_LEITURAS.md#manual-técnico-de-geração-edição-e-pós). “Executado” identifica saída local. “Proposto” indica que o recurso exige uma receita adicional. “Parcial” identifica o subconjunto exercitado ou a composição feita com outra operação.

| Recurso | Entradas e parâmetros que precisam existir | O que o Companion consegue oferecer aqui e prova necessária |
| --- | --- | --- |
| Texto, imagem, primeiro/último, quadro interior, ações | Imagens com papéis distintos, tempo no quadro, peso, descrição fixa e sequência de ações. | Executado. Conferir gesto e aproximação ao destino. F00, F21. |
| Identidade, adereços e cenário | Referências por papel, peso e intervalo; modelo principal, adaptador e encoder compatíveis. | Parcial com imagens. Ingredients usa adaptador e receita específicos. Evitar atribuir controle persistente de identidade a uma âncora. F03–04. |
| Profundidade, contorno, pose e movimento | Vídeo mudo, anotador e revisão do mapa realmente lido, escopo da câmera e força de condicionamento. | Executado com Union sobre contornos e profundidade. Poses articuladas, mãos, rostos e edição dos mapas são próximos controles. F02. |
| Trajetória pontual e câmera 3D | Caminhos esparsos (x,y,t), pontos da imagem, intervalo e força. Presets de lente e movimento dependem dos pesos. | Proposto. O texto de câmera e a transformação 2D atual não bloqueiam a perspectiva. Motion Control esparso e transferência densa de atuação precisam de adaptadores próprios. F05. |
| Som nativo, A2V e vídeo para som | Duração comum, transiente, ambiente, ação, faixa isolada, trecho sonoro licenciado. | Nativo e A2V executados com som de teste. Há foley separado por perfil. Revisar ruídos incidentais e alinhamento, conservar originais. F06–07. |
| Fala, dublagem e sincronismo | Vídeo-alvo, fala autorizada, idioma, região facial, tempo de pausa, política de voz. | Fala e mixagem são caminhos distintos. Dub-It beta precisa de modelo compatível e prova de boca, dentes, timbre e identidade em close. F08. |
| Retake, extensão e edição por intervalo | Vídeo, FPS, contexto, intervalo, trilhas a proteger e direção. | Retake e Extend executados. Regeneração de áudio do intervalo, extensão para trás e controle de sobreposição por segundos passam por novos ensaios. F09–11. |
| Edição propagada | Um ou mais quadros editados com posição, força, regiões que mudam e áreas a preservar. | Proposto. Aplicar a correção ao intervalo com contexto e inspecionar os momentos de oclusão, o retorno do objeto e o fundo. Uma condição de pose na geração não propaga o retoque de uma fonte existente. F12. |
| Pintura, remoção e reenquadramento | Matte temporal, dilatação, feather, recorte, aspecto de entrega e borda a sintetizar. | Parcial. A máscara de imagem e a recomposição temporal permitem preparar o material. In/outpaint temporal e reframe generativo exigem nova prova, incluindo estabilidade das bordas e sombras. F13–14. |
| Alpha e composição | RGB, matte de cobertura, premultiplicação, objeto de frente, fundo, pontos de contato, sombra e grão. | Proposto. Conferir fio de cabelo, transparência, borda cinza e desoclusões sobre fundo claro e escuro. Um recorte de personagens no Studio não entrega automaticamente alpha linear no port. F15–16. |
| Relight e dia/noite | Plano, direção e temperatura da luz, referências, máscaras, realces e reflexos. | Proposto. Comparar contorno do rosto, direção da sombra e chão. Para noite preservar fontes práticas e motivação de cada luz. F17–18. |
| Layout to Render | Previs com geometria, passe inicial estilizado, movimento de câmera e adaptador correspondente. | Proposto. Manter bloqueio e distância de câmera, medir desvios de silhueta e apoio. F19. |
| Refine, Restore e ampliação | Material degradado, campo de visão, dimensão alvo, força, tiles e comparação temporal. | Proposto para restauração dedicada. Separar recuperação de defeitos, refinamento de detalhe e aumento de tamanho; verificar textura, halos, tremor e detalhes inventados. A etapa interna de aumento não oferece por si só restauração de arquivo. F20–23. |
| Resolução nativa e previsão de duração | Proporção, taxa, orçamento de memória, janelas e margem do enquadramento. | Parcial. Geometria de trabalho e duração explícitas. Testar previsão quando a duração for livre. Respeitar marcas de diálogo, recorte e saída pedida. Medir tempo, memória e fidelidade em resolução de entrega. F00, F22–23. |
| EXR, ACES e HDR | Decodificação de cor, primárias, faixa, exposição, curva, profundidade, metadados e arquivo mestre. | Proposto. Distinguir buffer linear de visualização SDR, transformação SDR→HDR e HDR nativo. Validar rampa de cinza, altas luzes, ida e volta em EXR e inspeção no monitor apropriado. O MP4 de prévia atesta apenas SDR. F24–25. |
| Especialização | Adaptador por família e tarefa, origem, versão, pesos, intensidade, licença e casos cegos. | Union fixado no manifesto. Treinar, fundir ou carregar livremente outros LoRAs exige validação de compatibilidade e memória. F01–05, F27–29. |

### O que extrair dos tutoriais ao orientar o agente

- **Preparação.** Antes da imagem inicial, decidir escala, lente, luz e clima. Guardar uma referência neutra de personagem e outra com roupa e acessórios da cena. Inserir na imagem de partida apenas os sujeitos e objetos que devem estar visíveis no quadro.
- **Texto de direção.** Colocar no prompt comum composição, textura, câmera e ambiente. Nos beats, descrever o deslocamento local, a causa e a consequência. Para gesto físico, explicitar qual mão sai de onde, por qual caminho e em que ponto para. Separar uma tomada contínua de uma montagem com cortes.
- **Tempo, câmera e extensão.** Separar deslocamento do sujeito, pan, dolly e zoom. Comparar velocidade e sentido em três pontos de cada lado da emenda. Para seguir o vetor de uma ação já filmada, testar a extensão com contexto. Para uma nova intenção com duração longa, programar uma passagem por mudança de situação.
- **Pós.** Primeiro localizar o defeito. Se o vídeo original já contém a tomada desejada com outra luz, testar relight quando houver receita disponível. Se só um gesto errou, retomar a atuação no tempo. Se a imagem correta existe, compor. Se a entrega exige transparência ou HDR, conferir formato e espaço de cor antes de prometer o arquivo.
- **Adaptadores.** Definir o que varia e o que permanece. Uma transformação recorrente com material alinhado justifica um ensaio de treino. Antes, testar referência, roteiro temporal, recorte e guia. Reservar amostras de validação com câmera e luz novas, escolher o checkpoint pela tarefa e registrar licença e revisão.
- **Produção.** Desdobrar roteiro em planos curtos, guardar alternativas e aprovar um mestre. Adequar cada entrega a seu formato. Uma mesma semente ajuda a comparar mudanças dentro de uma receita. Para comparar receitas diferentes, guardar também modelo, versão e parâmetros. [Tutoriais, guia por guia](LTX_LEITURAS.md)

### Instalação, limites e escolha de ferramentas no Mac

O perfil local consulta o manifesto para encontrar arquivos e o marcador do ambiente. Antes de uma prova, registrar a revisão da trava e o SHA do modelo e do adaptador. A revisão representa a receita prevista. O tamanho de um arquivo no catálogo não comprova integridade do conteúdo. Em uma entrega de distribuição, auditar os arquivos com os digests do manifesto. Verificar uma saída de cada operação separadamente. Esta revisão reutiliza os pesos instalados, incluindo Union. Nenhum treinamento é acionado pelo pedido.

- **Mac.** O tutorial do Desktop cobre a aplicação da LTX, verificação da máquina e alternativas de execução. Neste Companion o caminho de geração é o port MLX; profundidade usa Torch MPS quando disponível. A memória unificada é dividida entre texto, denoiser, VAE, imagens e aplicações abertas. Medir prévia e resolução de entrega em separado, serializar a renderização e conservar a opção de interromper. Antes de ampliar, repetir o enquadramento e comparar velocidade, custo, memória e detalhes em vez de extrapolar a partir de 256 × 320. [F26](LTX_LEITURAS.md)
- **ComfyUI e Python.** Reconstruir a ordem dos nós e conferir checkpoint, encoder, adaptador, escala de referência, FPS, amostragem, estágio e saída. Só traduzir para campos do Companion o que a versão instalada recebe. A presença de uma classe no ambiente pode anteceder os pesos e a prova. O ComfyUI é útil como bancada de comparação para receitas sem operador MLX. [F27–F28](LTX_LEITURAS.md)
- **Studio e API.** Quando a única opção compatível for remota, explicar ao autor quais arquivos e campos sairiam da máquina, duração, preço e formato. Definir o plano local alternativo, se existir. Uma autorização de pesquisa ou de referência não autoriza envio ao serviço nem uso para treinamento. [F29](LTX_LEITURAS.md)

### Como reduzir o acúmulo de erro nas sequências

A guarda é o primeiro quadro da próxima janela. É eficiente para alinhar duas imagens vizinhas, mas levar em frente apenas a saída da VAE repete erros de textura e forma. A partir de 0.13.25, uma tomada LTX com câmera fixa e guia estrutural ativo compara os controles nas fronteiras. Em um retorno com estrutura e contraste compatíveis e mesma instrução de entrada do trecho de destino, o modelo pode rever uma imagem anterior. Planeje cada passagem como um plano. Repita a mesma indicação nas voltas do mesmo gesto e mude o texto onde a aparência deve evoluir. Um guia uniforme não confirma retorno. A instrução de uma nova ação, uma referência final explícita e uma mudança de câmera não devem ser anuladas.

A partida de cada trecho continua ligada à saída imediatamente anterior. A referência é um condicionamento adicional de fim, sem substituição do quadro gerado, nem repetição automática do trecho. O vídeo de controle é recortado na faixa autorizada. O recibo registra a origem da referência, o resumo SHA-256 usado pelo modelo e o índice local a que a condição foi aplicada, incluindo o quadro de guarda. Na retomada, um recibo divergente obriga a refazer o trecho e os seguintes. A aprovação visual do movimento é separada do resultado da validação técnica. O mecanismo não promete reidentificar um assunto oculto, prender conteúdo numa câmera livre, ou preservar toda cena sem guia.

Para um ensaio comparável, repetir com a mesma fonte, estrutura, imagem inicial, sementes, adaptadores, resolução, passos e revisão dos pesos. Verificar a geometria da tomada, presença e trajetória dos elementos em todos os quadros, perda de nitidez em cada janela e energia nas emendas. Comparar no mesmo tempo com o guia e a versão anterior. Não tomar a detecção de cor de uma prova sintética como método geral de aceite.

## 5. Critérios do Órbita para evolução

| Aceite | O que passou nesta árvore | Prova que falta para o editor |
| --- | --- | --- |
| ORB-LTX-01 · Controle | Recorte, guia relativo e Canny, papéis, fonte da câmera e recibo Union. | Partida recomposta, aprovação de contato em luta com oclusão e segunda produção. Visualização sincronizada, marcação e comparação de variantes no editor. |
| ORB-LTX-02 · Continuidade | Filme real em duas passagens. Testes com FFmpeg real, inferência simulada, interrupção, corrupção e 90 s. | Um minuto real guiado com 11 emendas aprovadas e comparação com contexto sobreposto. |
| ORB-LTX-03 · Edição | Refazer um intervalo e prolongar com contexto. Comparação de pixels fora do intervalo. | Escolha direta na linha do tempo, repetição em velocidade reduzida e emenda aprovada pelo autor. |
| ORB-LTX-04 · Composição | Recorte, máscara de imagem e troca temporal no contrato. | Máscara temporal, propagação, reiluminação, oclusão, alpha e retorno da edição externa. |
| ORB-LTX-05 · Som | Ensaio de ambiente e condicionamento com trilha sintética. | Fala autorizada, sincronismo labial, audição das junções e retorno das pistas separadas. |
| ORB-LTX-06 · Finalização | Geometria, duração e entregáveis de prévia. | Reconformação, controle de cor, máster, round-trip, alpha e HDR quando pedidos. |
| ORB-LTX-07 · Especialização | Revisão do ambiente e hash do adaptador. | Comparação com transferência dedicada e adaptadores por identidade. Orçamento por operação e bloqueio quando faltarem os pesos específicos. |

**Ordem de implementação proposta para o editor.** Começar pelo visor com bruto, guia e variação sincronizados, tecla de troca A/B, [entrada, saída), marcadores e reprodução lenta. Em seguida, usar a seleção para `retake`, `compose` ou `extend`, com número de quadros protegido e restauração da versão anterior. Em terceiro, testar continuidade com mais contexto e uma referência de atuação dedicada. Avançar para composição quando o matte, a câmera, a cor, a versão e os meios de entregar a máscara forem auditáveis. Guardar de forma local a associação de plano, pai, autorizações, decisão e emenda. O gerador deve retomar uma receita íntegra e interromper o reaproveitamento na primeira alteração.

## 6. Ensaios de geração e revisão no Mac

**Validação do código.** Tipos e build passaram. Na execução de 1.244 testes, 1.241 passaram de primeira, um ficou marcado como ignorado e dois testes do navegador de jogos excederam 40 segundos. O arquivo completo desses testes passou em seguida com 6 de 6. Os 42 testes de repositório e a prova local de roteamento LiteLLM passaram. Os testes específicos de FFmpeg conferiram intervalo protegido, áudio, retomada, guia divergente e 90 segundos com modelo simulado. A simulação da sequência de 90 segundos verifica a montagem, a duração e a recuperação. A evidência artística vem dos vídeos abaixo.

O plano de sete segundos e o plano proposto por Qwen usam as mesmas duas referências fornecidas pelo autor. O ensaio de pose acrescenta um intermediário da primeira variação. Todos os testes de imagem foram locais e generativos. FFmpeg fez recorte, proteção das margens, montagem e verificação. A chamada do agente local foi capturada no runtime com referências descritas, antes de gravar na galeria, e entregue ao executor isolado. Essa fronteira evita misturar ensaios com o projeto do autor. A matriz abaixo documenta uma execução por receita.

| Prova | Medidas técnicas | Parecer de direção |
| --- | --- | --- |
| Dois extremos, descrição por passagem | 576 × 768, 168 quadros úteis (88 + 80), 7 s. Seeds 42 e 43. | Arco da varinha visível perto de 1,5 s. A luz cobre a mudança entre 3,7 e 4,4 s. O final quase congela. A melhor das três para uma passagem mágica. Repetir com uma pose final já alcançada antes do fim para testar a desaceleração. |
| Direção Qwen3-Coder 30B, quatro ações e duas imagens | 384 × 512, 96 quadros, 4 s, seed 12345. Mesmo gerador LTX. | O agente descreveu a varinha acesa, mas a trajetória ficou pouco determinada. Predomina a fusão entre retratos. A resolução, duração, direção e semente também mudaram. Comparação de propostas, sem ranking de modelos. |
| Pose no quadro 36 | 256 × 320, 72 quadros, força 0,5 e quatro ações. | A varinha descreve um arco maior. O elfo e o fundo aparecem sobrepostos ao menino no fim. O apoio intermediário melhorou a leitura do gesto sem resolver a metamorfose. |
| Refazer [8, 40) | 49 quadros a 256 × 320 antes e depois. 32 quadros regenerados, 17 de fora idênticos após decodificação. | A variação duplica o rosto. Rejeitar. Manter o original e testar contexto mais estável ou intervalo menor. |
| Prolongar com movimento | 49 → 81 quadros. Identidade de todos os 49 quadros de entrada. 32 novos, duração final 3,375 s. | Há continuação de expressão e do tecido. Rever o salto de exposição após 2,04 s. |
| Som de cena nativo | Porta com ambiente. 25 quadros, 256 × 320. WAV nativo 1,024 s, estéreo 48 kHz. | Na cópia de exibição, a cauda é completada até a duração do vídeo. Só há prova de trilha decodificável. |
| Vídeo conduzido por áudio | Ruído sintético de teste, início no quadro 2, 25 quadros. Corte de 50.000 amostras por canal. | O MP4 contém as duas pistas. Prova de recorte e entrega. Ainda falta a verificação perceptual de fonema e articulação. |

### Comparação controlada · 2 s de transformação

A comparação usa os primeiros 48 quadros de uma variação anterior, sem trilha. O vídeo parte de um menino e acaba em outra personagem. O teste pede **um único menino** e orienta o movimento com o guia. Assim é possível separar o que o controle traz da fonte e o que a referência de aparência e o texto tentam conservar. É um teste de conflito entre condições. Pedir a transformação explicitamente seria uma experiência diferente.

| Mantido em A/B | Resultado aferido |
| --- | --- |
| Recorte, primeira imagem, instrução, papéis, câmera fixa, semente 314, 256 × 320, 48 quadros úteis + 1 guarda, 24 fps, Union 1, controle 0,85 | Mesmos hashes do recorte, primeira imagem e adaptador. O hash do guia muda. Os MP4 brutos e os entregues foram medidos separadamente. |
| A · bordas | 326,2 s de inferência. A silhueta encolhe. O menino conserva os óculos e o rosto. As orelhas e a identidade de chegada do clipe se perdem. |
| B · profundidade relativa | 353,0 s de inferência. O mapa separa a cabeça e a varinha do fundo e revela a mudança de escala. Surgem orelhas e corpo de elfo, o personagem fica muito escuro e o cenário se transforma. |
| Orçamento | Pico MLX aproximado de 8,35 GB nas duas inferências Union. A estimativa não inclui todo o processo nem as demais aplicações. Rodar uma prévia por vez. |

**Leitura.** Escolher A quando a permanência do menino for o mais importante e B quando a mudança de volume precisar acompanhar a fonte. Neste exemplo, a perda de cenário e a sobreposição ainda pedem revisão. Para animar uma transformação usando as duas imagens aprovadas, o melhor ensaio desta sessão foi o plano em dois trechos. Para validar uma transferência de atuação, repetir com indivíduos diferentes, referência de início compatível e apoios visíveis. Um corpo que muda de forma por magia dá pouca informação sobre contato físico entre duas pessoas.

**Registro.** Os arquivos de prova locais ficam na pasta de filmes do autor, fora do Git. A galeria HTML reproduz os brutos de referência e as versões. O comparativo de cinco faixas reúne, da esquerda para a direita, recorte, contornos, saída por contornos, profundidade e saída por profundidade. O manifesto privado contém os hashes dos arquivos e contagens, sem identificadores das conversas. A revisão do catálogo foi acrescentada ao recibo de execução após as provas Union. Nos recibos originais, o campo está vazio. O manifesto de conferência registra à parte a revisão identificada no ambiente instalado. Os exemplos não comprovam a publicação nem a apresentação de cada cartão na versão instalada.

### Como repetir e aceitar

1. No ambiente de criação desta árvore, usar o catálogo para identificar o perfil, escolher referências no mesmo escopo e conferir a resolução do arquivo depois do ajuste. Para um vídeo externo confirmar também o uso e o intervalo. Para o modelo local preparar os perfis LTX e depth. Cada receita deve passar por confirmação ou política da sessão.
2. Gerar o recorte, os dois controles e as versões como pedidos distintos. Inspecionar o arquivo do controle antes de animar. Se as referências estiverem em espera ou o pedido mudar de origem, reindicar os itens e renovar a autorização. Para um pedido com guia, revisar os papéis, origem da câmera, semente e intensidade.
3. Comprovar tempo útil em quadros, integridade por arquivo e igualdade de quadros protegidos. Para uma tomada guiada longa, exigir o registro do recorte consumido em cada passagem. Testar remontagem e interrupção. As provas do repositório combinam FFmpeg real, simuladores para os modelos e arquivos sintéticos. Os vídeos da galeria foram gerados separadamente com MLX real.
4. Avaliar silhueta, apoio, contato, expressão e direção. Pedir aprovação do autor para a junção. Verificar acesso às versões em outro pedido e revogação no acervo. Conferir saída do editor e reabertura antes de declarar uma entrega de produção.

```sh
npm run check
npm run build
npm test
npm run smoke:litellm
python3 -IB test/video_sequence_test.py
python3 -IB test/video_edit_test.py
git diff --check
```

**Compatibilidade.** Os campos são opcionais para os clientes anteriores. Os perfis adicionais e a validação estrita requerem o motor correspondente. Quem enviava parâmetros ignorados no perfil Distilled receberá erro explícito. Em cliente com catálogo anterior omitir as operações novas. O perfil geral do agente e o contrato de Mídia de outros aplicativos ficam independentes desta avaliação. Uma reversão preserva os arquivos aceitos e exige terminar os trabalhos com o executor compatível.
