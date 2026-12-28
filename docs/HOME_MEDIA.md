# Home e biblioteca pessoal

Ficha de trabalho dos blocos companion-macos (desktop Mac e Linux), engine e contracts-sdk.
Base 4b14cf4 em worktrees/companion/home-media, branch feat/home-media.
Objetivo aprovado em 24/12. Separar histórico e trabalho por pasta, preservar um
perfil pessoal e catálogo locais por instalação. O serviço é responsável por
autoridade, memória e coordenação. O desktop é o adaptador de concessões de
arquivos, credenciais, mídia local e reprodução. Clientes antigos não negociam a capacidade.

Aceite com perfis descartáveis. Verificar migração, escopo, idempotência, consultas
e efeitos do agente padrão e Deep, recuperação, indisponibilidade e uso offline.
Assinatura, publicação, instalação e aprovação humana são etapas distintas.
Uma reversão não restaura conversas sem pasta já removidas.

## Como usar

O desktop abre a Home quando não há pasta selecionada. O seletor de pasta
continua disponível e o botão Home retorna da pasta ao espaço pessoal. Cada
pasta conserva as próprias conversas, leituras e memória de trabalho.

Abaixo de **Nova conversa**, escolha o ambiente pelo ícone de balão
(Assistente), controle (Game Design) ou tela com ▶ (Músicas e Vídeos).
O destaque azul identifica o ambiente da conversa. A opção de mídia também
abre a biblioteca. Use o cubo no rodapé para abrir o Game Studio.

Abra **Memória → Pessoal** para navegar por Preferências, Interesses e
Conhecimentos adquiridos. Cada tema abre registros que podem ser fixados,
corrigidos ou excluídos. A busca e as sínteses dos pais consultam os registros
atuais. Antes de interpretar e após identificar o objetivo, o agente recupera
dados locais com limite de 1.500 caracteres por seleção. O modelo configurado
pode receber essas lembranças. O uso da biblioteca também pode fornecer ao
modelo os metadados que a ferramenta consultou.

Em **Biblioteca de mídia → Importação e fontes**, escolha cópia ou vínculo e
arquivo ou pasta. A pasta é percorrida no momento da importação. Se mover um
arquivo vinculado, escolha Localizar. Para criar uma playlist, marque os itens
na ordem desejada e clique em Nova coleção. Uma coleção dinâmica usa um filtro
sobre o acervo. A fila é independente das coleções e volta pausada ao reabrir.
Para excluir um arquivo gerenciado, retire-o da fila e selecione Apagar cópia.
Remover apenas desfaz o cadastro e pode deixar a cópia em disco.

Em Biblioteca → YouTube, digite a consulta e escolha **Pesquisar uma vez**.
Também é possível pedir ao agente que encontre gravações ou vídeos. A primeira confirmação
mostra a consulta antes de sair do computador. Só vale para www.youtube.com e
não ativa a pesquisa geral nem o controle das abas. A lista de domínios segue
valendo. O navegador abre uma janela isolada e lê os títulos, canais, durações
e links públicos exibidos. Não exige chave. Guardar salva referências.
Metadados temporários expiram em 30 dias e são descartados ao iniciar ou
consultar o catálogo. A cópia local é independente da referência.

### Permissões do agente nesta execução

Cada pesquisa pública e cada download autorizado têm escopos independentes.
Na primeira janela de cada tipo, mantenha a opção de uma vez ou escolha
**Até 5 nesta execução** ou **Todas nesta execução**. O limite de cinco
inclui a ação atual. A sexta volta a pedir confirmação. A escolha cobre
apenas o tipo selecionado nessa execução. Pesquisa, áudio e vídeo têm saldos
separados. Uma autorização para áudio não permite baixar um vídeo.
Ações manuais da Biblioteca continuam individuais.

O painel **Biblioteca** mostra as permissões e o saldo do lote. **Revogar**
volta a pedir autorização para as próximas ações dos três tipos. Para
interromper uma transferência já iniciada, use **Cancelar download**.
A autorização só existe na memória da janela, vinculada à execução e conversa
na Home. Terminar, interromper, fechar a janela ou iniciar a recuperação após
reiniciar descarta as permissões. A reconexão à mesma execução observada pela
janela mantém o saldo. Reentregar um recibo ou reutilizar uma cópia local
não consome o limite. Uma tentativa de transferência pode consumi-lo mesmo
se a fonte recusar a operação.

Quando o agente já selecionou itens independentes numa mesma resposta, o
serviço processa as transferências uma a uma. Se um estiver indisponível,
exceder os limites de tamanho ou duração, ou falhar na conversão antes de ser
salvo, um lote autorizado com saldo permite seguir para o próximo item
selecionado. A resposta parcial lista as cópias confirmadas (até doze títulos)
e sinaliza a pendência. Restrições de acesso, recusa, cancelamento e falhas
de causa incerta interrompem as alterações. Não há troca automática da fonte.

### Baixar e reproduzir mídia autorizada

Na **Home**, peça ao agente padrão ou Deep que pesquise uma gravação sua,
baixe o áudio autorizado e toque a cópia. Também é possível escolher **Baixar
áudio**, **Baixar e ouvir** ou **Baixar vídeo** em um resultado do YouTube ou em uma referência
guardada. Confira o título, o canal e o endereço na janela nativa. Marque a
confirmação dos direitos sobre as cópias do formato selecionado. Para uma única
cópia clique em **Baixar áudio** ou **Baixar vídeo**. Em **Revisar**, a primeira ação passa
também pela revisão. Um lote confirmado cobre as próximas revisões de
aquisição daquele formato e preserva as de reprodução, playlists e demais operações.
O campo opcional `ApprovalRequest.mediaOperation` identifica a aquisição no
motor. Sem esse campo o desktop mantém a revisão individual. Só a caixa
nativa marcada pelo usuário permite um lote de downloads. Pesquisar ou
ativar **Approve for me** não concede esse direito.

Cada transferência aceita um vídeo público por vez, sem login, cookies, listas,
transmissões ao vivo ou componentes remotos de execução. O limite é de uma
hora, 128 MiB e cinco minutos de espera. A Biblioteca mostra o progresso e
permite cancelar. A cópia MP3 a 192 kb/s fica no acervo local desta instalação.
Para vídeo, o desktop aceita uma única versão HTTPS de até 720p, em MP4 com
H.264 e AAC juntos. O FFmpeg reempacota as duas trilhas sem recodificar.
Se a fonte só oferecer faixas separadas, a operação pode ficar indisponível.
Não há substituição automática por áudio. O catálogo distingue a duração
anunciada pela fonte da duração que o player mede ao abrir a cópia.

Se já existe uma cópia para a mesma referência e formato, a Biblioteca a
reutiliza mesmo se a pesquisa expirou. A política de domínio permanece ativa.
Áudio e vídeo da mesma fonte podem coexistir com IDs locais distintos.
O player também pode tocar a cópia sem rede.

No macOS, o adaptador procura yt-dlp, FFmpeg com libmp3lame e Deno em
/opt/homebrew/bin no Apple Silicon ou /usr/local/bin em Intel. O Flatpak do
Alien usa /app/bin/yt-dlp, o Node do motor e o FFmpeg do runtime. O adaptador
não instala ferramentas nem executa um comando sugerido pelo agente.

### Diagnóstico de mídia

Em **Biblioteca → Diagnóstico de mídia**, confira a versão instalada do yt-dlp,
o runtime reconhecido, EJS, o codificador MP3 do FFmpeg e o FFprobe. A checagem também
ocorre após o consentimento de aquisição, antes da transferência. Ela é local,
sem URLs de mídia, e não armazena saídas brutas. A referência de teste do Mac
é 2026.12.12. Uma versão anterior ou metadados não reconhecidos geram aviso.
A ausência do executável ou do runtime impede a transferência. Apenas a
conversão de áudio exige o codificador MP3. O download de vídeo exige
FFprobe ao lado do FFmpeg. A falta do FFprobe bloqueia apenas a nova
aquisição de vídeo. Instalações anteriores podem ter outro comportamento.
Uma recusa HTTP 403 pode ocorrer mesmo com as ferramentas em dia.

No Mac, **Consultar Homebrew** solicita uma vez a versão estável em
`https://formulae.brew.sh/api/formula/yt-dlp.json`, respeitando a lista de
domínios. Não envia consultas, arquivos, versões instaladas ou credenciais.
A interface guarda apenas a versão pública e a data da última consulta para
referência offline. Para aplicar uma atualização execute `brew upgrade --formula yt-dlp` no
Terminal e clique em **Verificar de novo**. O Homebrew pode atualizar outras
dependências da máquina. No Flatpak, use o canal de atualização do aplicativo.
Nenhum desses controles fica disponível como ferramenta do agente.

### Abrir links da conversa

O botão **Web** controla a pesquisa. O navegador tem permissão própria.
Clique em um link da conversa ou digite um endereço e pressione Enter ou **＋**.
Se a navegação estiver desligada, o diálogo **Ativar e abrir** pede permissão
para a sessão e para o domínio indicado. Cancelar preserva o endereço sem abrir
uma aba. Trocar de conversa descarta o endereço e as aprovações de domínio.
Ativar a navegação pelo botão não abre a página nem concede controle ao agente.
A referência externa não entra na fila de reprodução local.

## Revisão e pesquisa por navegador

Base db39a2c, branch feat/home-media no checkout home-media. O objetivo do
bloco companion-macos e do engine é integrar a descoberta pública à mesma
ferramenta media_search da Biblioteca e ao fluxo de revisão dos dois agentes.
A interpretação e a revisão de evidências distinguem media_read das alterações
media_effect e dos testes independentes. Critérios extras de uma resposta
escrita não autorizam comandos. A ponte da Home mantém seus recibos e escopo.
A pesquisa não usa abas com login, perfil pessoal, reprodução ou downloads.
O desktop pede consentimento para consultas sem permissão vigente e respeita os domínios
permitidos. Cancelamento, desafio ou indisponibilidade não contam como leitura.
Não há migração de credenciais. Chaves antigas permanecem inativas no disco.

## Contratos e recuperação

- O SDK negocia desktop-home-v1 e vincula a conexão por desktop.home.bind.
  O serviço deriva o escopo de usuário, produto, perfil e segredo de instalação.
  O desktop guarda a identidade, work, media, staging e catalog.sqlite sob
  personal nos dados privados do app. O agente só recebe work como pasta da Home.
- O serviço armazena a árvore no SQLite do engine. A síntese de trabalho
  existente também propõe fatos pessoais com evidência textual conferida
  contra a pergunta ou a resposta. O trecho de suporte é descartado na
  projeção. A pertinência semântica depende do modelo. Uma correção manual
  tem precedência e o mesmo evento consumido não recria um registro excluído.
- A ferramenta recall_home_context navega por overview, children, search e get.
  media_search, media_get, media_import, media_acquire, media_update,
  media_collection e media_player trabalham com IDs. media_import guarda
  referências. media_acquire pede autorização ao desktop, obtém um MP3 ou MP4 e
  devolve o itemId local. Aceita apenas um sourceId do catálogo ou da busca. Arquivos locais dependem do seletor nativo. Alterações
  exigem contrato media_effect. O modo Plano bloqueia efeitos e Revisar usa
  o fluxo de aprovação. O player confirma a ação pelo renderer.
- A busca usa SQLite FTS5. As cópias são lidas em blocos e deduplicadas por
  SHA-256. O catálogo registra a operação junto da alteração na transação.
  Na reconexão ao serviço vivo, a instalação recebe o mesmo ID pendente.
  Um crash do serviço com resultado incerto continua sujeito à reconciliação
  do engine. Não há garantia de que o player tocou se o processo morreu antes
  da confirmação.
- Na primeira ativação compatível, o desktop grava os IDs candidatos antes da
  remoção das conversas locais sem pasta. Vínculos ambíguos ou de projetos
  movidos ficam preservados. Pendências são reavaliadas na inicialização.
  A migração não limpa backups preexistentes nem o histórico interno do engine.

## Verificação

Use npm run check, npm run build, npm test, npm run engine:build e npm run
desktop:build. O teste test/home-media.test.ts cobre migração, escopos,
edição, aprendizado, pesquisa simulada, arquivo de 257 MiB, cancelamento,
índice, expiração, recibos, reconexão, aprovação e recusa nos dois agentes.
Com o desktop compilado e ffmpeg no PATH, node scripts/qualify-home.mjs usa
um perfil descartável e vídeo sintético sem áudio. A captura fica em
.cache/home.png. No Alien os testes do serviço e catálogo usam o Node e o
SQLite distribuídos com o Flatpak, fora da interface gráfica.

Ainda precisam de qualificação a interface dentro do Flatpak, concessões
persistentes do portal, provedores reais, disco cheio e a comparação de
latência, tokens e memória com a versão instalada. Não publicar, assinar nem
substituir a instalação como parte dos testes sintéticos.

## Player destacável

Bloco companion-macos, branch feat/home-media, base 168eb9c. A mudança é
local ao desktop. Os arquivos home.ts, media-library.ts, preload.ts, renderer,
player-window.ts e player-preload.ts implementam a janela e a ponte privada.
O empacotamento e o teste ficam em scripts/build-desktop.mjs e qualify-home.mjs.
A apresentação combina metal escovado e visor verde com tempo, faixa,
transporte, volume e fila. O movimento dos carretéis acompanha a reprodução.
O aceite exige uma única sessão ao destacar, minimizar, trocar de projeto e
reencaixar, com proteção contra comandos enviados para uma fila antiga.

Com uma faixa na fila, clique em **↗ Destacar** na Biblioteca ou na seta
do miniplayer lateral. Arraste pela barra de título. O alfinete fixa a janela,
o traço alterna o modo compacto e **Fila** abre a lista. Clique em uma faixa
para saltar diretamente até ela. O botão Biblioteca traz a janela principal
de volta. Use **Esc** ou **×** para fechar apenas os controles destacados.

A janela destacada só recebe metadados da fila, posição e controles. Não
carrega o arquivo nem recebe o caminho. O elemento de reprodução e a imagem
de vídeo ficam no Companion. Mantenha a janela principal aberta ou minimizada.
Fechar a janela principal encerra o player. Fila e posição ficam na Home.
Posição da janela, modo compacto e fixação duram até o fim da sessão do app.

## Verificação de entregas escritas

Base 7022b7a da branch feat/home-media. Os blocos engine e desktop usam o mesmo
fluxo para ReAct e Deep. O middleware reavalia uma classificação de verificação
inconsistente uma única vez, sem executar comandos. Persistindo o conflito,
a execução para. Na revisão escrita, o pedido original define o escopo. O modelo
seleciona a versão mais bem sustentada entre a resposta atual e a anterior
(até 12 mil caracteres). A seleção continua sujeita às provas obrigatórias.
O contexto inclui até oito resultados recentes bem-sucedidos, com até 3.500
caracteres por resultado e indicação de cortes. Listas longas usam projeção
por item. A seleção e as provas são independentes de palavras do pedido.

Falha explícita do adaptador é uma ToolMessage de erro. O recibo da operação
continua fechado para evitar repetição. O serviço marca a rodada bloqueada
como failed e preserva a mensagem com outcome blocked para diagnóstico e
continuação. O protocolo e as permissões permanecem os mesmos. O navegador
exibe apenas o código de rede disponível, sem incluir a URL de erro.

Aceite com perfis descartáveis, busca simulada e local, falha de navegação,
reparo regressivo, recusa, reconexão e reprodução de um arquivo local sintético.
O par Mac e Linux usa o engine assinado 1.1.12 e o cliente 0.13.12.

## Integração de aquisição de mídia

Base 42504bb na branch feat/home-media, blocos engine, contracts-sdk e desktop.
O serviço anuncia desktop-authorized-audio-v1. O cliente indica authorizedAudio
ao iniciar uma rodada com a ponte da Home conectada. Sem negociação, o agente
não recebe a ferramenta. Para vídeo também são necessários o anúncio
`desktop-authorized-video-v1` e o campo `authorizedVideo`. O esquema de
`media_acquire` então aceita `format` com `audio` ou `video`. Omitir o campo
mantém o comportamento de áudio. Clientes sem negociação de vídeo recebem o
esquema original. A revisão inclui `mediaFormat`. O recibo de vídeo precisa
confirmar o formato, o ID de origem exato e o ID local. Uma operação iniciada
em um formato não pode ser reenviada em outro com o mesmo ID.

O modelo define os efeitos necessários na interpretação
do pedido. Para baixar e ouvir, a revisão exige o recibo de aquisição e a
confirmação do player para o mesmo ID. O agente lê a revisão atual da fila
antes de enviar media_player.play. Uma busca ou referência não satisfaz o par.

O adaptador desktop/audio-acquisition.ts executa os programas com argumentos
fixos e arquivos temporários privados. desktop/home.ts controla a confirmação
e o cancelamento. desktop/media-library.ts verifica o arquivo e registra a
cópia e o recibo na mesma transação do catálogo. A ponte preload e a interface
renderer/media.js usam o mesmo catálogo e player. O engine não recebe caminhos
privados nem URLs de transferência.

Para restrições da fonte, o adaptador mantém o código `restricted` e informa
o motivo reconhecido em uma mensagem predefinida. Os diagnósticos brutos do
yt-dlp permanecem fora do histórico. Não há nova tentativa automática nessas
condições, inclusive para HTTP 429. Registros anteriores com mensagem genérica
não permitem identificar a causa específica retroativamente.

Aceite automatizado em test/home-media.test.ts e test/task-completion.test.ts
com modelo e mídia simulados. Inclui os dois agentes, recusas, cancelamento,
reconexão, concorrência, IDs, fila e correspondência de recibos.
O teste externo requer permissão de download para a gravação escolhida.
Verifique em perfil isolado que o tempo do player avança, que a repetição
reutiliza a cópia e que negar a autorização não grava conteúdo.

## Revisão da entrega no desktop

Base 01dff87 em feat/home-media. O middleware comum a ReAct e Deep recebe a
instrução atual separada dos anexos e as operações com recibos registradas pelo
adaptador. Para revisar a fronteira entre texto e execução, uma segunda leitura
recebe o pedido, histórico limitado para resolver referências e capacidades,
sem a hipótese inicial. O modo Plano mantém seu bloqueio de alterações.
O inventário restringe nomes de operações e nunca concede autorização.
A verificação compara o pedido com evidências da execução atual. Um resultado
de busca não comprova uma alteração. Uma negativa em resposta a um pedido de
ação deve ser reportada como impedimento.

O aceite abrange descoberta sem alteração, continuação com dependência entre
ferramentas, conferência do resultado no destino e um pedido de edição de
arquivo após conversa explicativa. As descrições de parâmetros no SDK são
aditivas. Os clientes sem contexto de entrega mantêm a interface anterior.

Para continuações, outputs.report.references guarda até 12 pares de operação
e identificador devolvidos por ferramentas da Home. O executor recebe até 12
referências das últimas oito mensagens da conversa atual, somente de respostas
verificadas e da família de operações pertinente. São pistas para consultar o
estado atual. Não substituem aprovação, revisão de concorrência ou recibos
desta rodada. O campo é opcional para históricos e clientes anteriores.

## Continuidade e concorrência por recurso

Base 884e543 em feat/home-media. O serviço admite operações por instalação e
recurso antes de abrir o recibo durável. O registro de capacidades fica em
desktop-resources.ts. O escalonador FIFO e o limite de concorrência independem
do texto do pedido. Leituras locais, outras instalações e recursos independentes
não esperam pelo navegador público. O cancelamento remove os itens em espera.

O adaptador pode retornar o código opcional busy_before_dispatch somente quando
nenhum trabalho começou. Apenas leituras admitem até três novas tentativas de
transporte nesse caso. As etapas de reparo do agente têm orçamento separado e
recebem as leituras pendentes. Recusas, erros sem confirmação e mutações ficam
fora da repetição automática. O catálogo mantém até 30 cursores independentes,
vinculados à consulta, descartados no uso ou na limpeza.

A revisão de continuidade usa o histórico da conversa mesmo antes de existir
uma referência salva. O modelo identifica o destino entre operações declaradas.
A revisão da entrega recebe até oito respostas a pedidos de esclarecimento,
até 40 operações recentes com indicação de omissões e as falhas recentes.
A conferência determinística usa todas as evidências desta execução.
O aceite inclui dez consultas concorrentes nos dois agentes, recuperação de
ocupação temporária, interrupção da fila, autorização, continuação curta,
paginação intercalada e confirmação de estado no destino.

Ao retomar ask_user, o grafo reavalia o destino com a escolha do usuário se
o escopo anterior era escrito ou incerto. A operação é selecionada entre as
capacidades declaradas e continua sujeita às políticas e aprovações do host.
Uma pausa para escolha reserva a credencial em memória para o mesmo cliente,
escopo e execução por até cinco minutos. A reserva é descartada em cancelamento,
rotação, expiração ou encerramento do serviço. Após expiração ou reinício o
cliente precisa conceder a credencial novamente.

A revisão independente de destino também examina a primeira solicitação de
alteração de um serviço registrado. A decisão inclui os tipos de leitura
declarados pelo cliente. Quando o resultado solicitado é uma consulta, o
contrato de leitura substitui a hipótese de gravação antes de expor ferramentas.
O teste lookup-only cobre essa divergência em ReAct e Deep.

A decisão descreve separadamente o objetivo, a natureza da entrega, as
operações finais obrigatórias e a leitura de apoio. Uma busca pode ser
pré-requisito de uma alteração. Nesse caso, o recibo da busca não comprova a
alteração. Para uma consulta isolada, a avaliação exige evidência da leitura
mesmo se o identificador original permitir deduzir o resultado.

Antes de abrir um recibo, o middleware valida os argumentos com o esquema
Zod do objeto registrado. Uma rejeição nessa etapa retorna ao agente com os
campos que precisam de correção. Exceções depois do despacho continuam
sujeitas à reconciliação. O revisor separa resultados pedidos, recursos
preexistentes e pré-requisitos. Apenas mudanças pedidas precisam de recibo
como resultado final. Usar um objeto salvo não exige substituí-lo.

## Continuidade de ações registradas em 1.1.17

Objetivo do bloco engine em `feat/home-media`, base `fb0a1fa` — preservar a
entrega entre etapas em ReAct e Deep no desktop. A revisão de destino volta
a selecionar a operação principal diretamente no catálogo. Insumos, demais
resultados e pesquisas são campos separados. A troca de uma ação coerente
por outra incompatível pede esclarecimento. As mudanças de escopo aparecem
na execução. A decisão do modelo nunca substitui a autorização do host.

O estado interno do grafo leva objetivo, critérios compatíveis e etapas ao
executor. O verificador exige resultados distintos para entregas repetidas e
mantém falhas parciais do lote até a confirmação dos itens. A identidade e a
ordem semântica continuam sob revisão do modelo. Um erro de esquema antes
do despacho informa campos para correção dentro do orçamento de tentativas.
Recusas, efeitos incertos e reconciliação mantêm as regras anteriores.
A projeção para memória pessoal exige escopo duradouro e evidência textual.
Não há migração dos registros antigos nem mudança no protocolo 1.0.

Aceite em perfis isolados de Mac e Linux com os testes de serviço e evidência
de múltiplos resultados, continuidade e recusa. Validar também com os modelos
reais antes de ativar. Reversão pelo pacote anterior com o estado preservado.

Uma consulta com filtro só sustenta afirmações sobre aquele recorte. Para
inventariar uma fonte o executor precisa observar a abrangência e a paginação.
O adaptador descreve a busca literal e como listar o catálogo local sem filtro.

Para fontes que declaram a abrangência das leituras, uma solicitação
classificada como inventário exige evidência de listagem sem filtro. O modelo
seleciona o escopo. A conferência usa as tentativas de reparo já existentes e
não inicia operações. Uma consulta específica pode retornar zero resultados.

Em continuações, o revisor diferencia usar uma entrada existente de alterá-la.
Se a revisão divergir da ação registrada, o grafo mantém a restrição durante
a resposta à pergunta. No desktop OpenAI, o primeiro passo de esclarecimento
desse conflito exige a ferramenta de pergunta quando disponível. O usuário
pode interromper. Persistindo a divergência, a execução termina sem despachar
a operação. Uma nova intenção pode ser enviada em outra rodada.

Se o classificador propõe operações distintas no mesmo pedido, a revisão
existente confere cada posição contra o pedido e verifica se a sequência
está completa. Qualquer etapa contestada ou incerta impede o despacho.
Uma sequência de entradas para a mesma operação mantém a revisão por alvo.
A execução deve resolver os identificadores por leitura antes da alteração.
Quando a revisão requer uma leitura prévia, o engine devolve ao agente
uma tentativa prematura antes de solicitar aprovação ou despachar a ação.
A evidência de leitura vale para a fonte declarada. A validação dos IDs e
das permissões continua a cargo do serviço responsável pela operação.

## Escopo e reprodução na versão 0.13.19

Base da alteração da suíte em da7cd1d, branch fix/verified-effects-player.
O motor 1.1.19 mantém o protocolo 1.0. O catálogo descreve o efeito de cada
operação. Uma cópia adquirida já está na biblioteca. Guardar um link cria
um registro distinto e só deve ocorrer se o usuário pedir esse resultado.

O motor compara as operações propostas, inclusive as quantidades, e pede
uma avaliação por etapa quando há várias mudanças. Uma sequência aceita
precisa estar completa e corresponder a uma hipótese existente. Substituições
conflitantes continuam exigindo esclarecimento. Operações registradas fora do
escopo são barradas antes da autorização. Uma recusa preserva os recibos
obtidos e impede nova tentativa da operação recusada na rodada. As permissões
do host continuam obrigatórias.

No Mac e no Linux, o player lê o arquivo validado em blocos com tamanho e
intervalos explícitos. A barra usa o tempo do decodificador. Os metadados
de busca continuam informativos. O aceite inclui medir duração, avanço,
posição, reprodução local e persistência após reabrir um perfil descartável.
Não há migração de catálogo. Reversão com o aplicativo e motor anteriores,
preservando as pastas de dados. Outros clientes mantêm seus contratos.

## Pré-requisitos e falhas de aquisição · 27/12/2026

Blocos engine, contracts-sdk e companion-macos, base f67387d em
`test/environment-product-quality`. A meta é entregar o objeto solicitado
com o escopo concedido e comprovar o resultado pelo recibo do host.
A interpretação e a revisão são comuns a ReAct e Deep. A leitura pode
sustentar uma resposta ou um plano. Nenhum desses resultados autoriza escrita.
A seleção de entradas e da operação cabe ao modelo a partir do catálogo.

A biblioteca aceita IDs de itens locais e resultados públicos recentes em
`media_collection.create` do tipo `playlist`. Para novos links, o desktop
apresenta os títulos, canais e URLs para confirmação. Revalida a seleção e o
escopo e grava referências, ordem e recibo em uma transação. Recusar ou perder o
escopo interrompe a operação. A reprodução continua exigindo um arquivo local.
A criação manual de uma lista vazia segue disponível. Adições a coleções já
existentes exigem referências salvas e a revisão atual do destino.

O contrato de retorno admite orientação opcional do host. `skip_target`
exige uma autorização do formato em lote ainda válida no desktop. O engine
confere o código de falha, a mensagem de origem, os identificadores de chamada
e os alvos distintos previamente observados (2 a 50 na mesma proposta de
aquisições). Somente chamadas posteriores ainda não disparadas dessa proposta
podem prosseguir, cada uma sujeita aos controles normais. Uma operação
dependente ou proposta em outra mensagem não pode aproveitar essa exceção.
Clientes antigos não emitem o sinal e motores antigos mantêm o bloqueio.

Se o pedido inclui tanto adquirir como tocar, o agente pode propor a
reprodução parcial depois que cada alvo do lote tiver uma cópia confirmada
ou falha individual conhecida. A permissão para baixar não cobre o player.
O desktop pede uma decisão separada para substituir a fila pelos itens
disponíveis, inclusive no modo de edição automática. A lista usa os IDs
locais dos recibos da proposta, na ordem original. A leitura da revisão do
player deve ocorrer após o lote. Uma resposta prematura pode receber uma
única orientação de continuidade, dentro do limite de reparo. A recusa,
troca de alvo, estado desconhecido ou confirmação divergente não permitem
repetir a ação. Para confirmar o início, o recibo precisa corresponder à
fila inteira na primeira posição, em reprodução e com a revisão incrementada.
O resultado permanece incompleto e identifica as fontes ausentes.

`refresh_inputs`
permite corrigir argumentos e exige uma nova leitura bem-sucedida para repetir
os mesmos argumentos. `inspect_only` permite continuar a consultar fontes,
mantendo alterações bloqueadas até terminar a rodada. O host só envia essas
orientações quando sabe que a operação falhou antes de gravar. Uma recusa
ou um resultado incerto não aciona repetição ou troca de destino. Uma leitura
com falha temporária identificada pelo host pode ter uma nova tentativa,
sujeita a nova permissão. Nenhuma dessas decisões usa palavras do pedido.

O adaptador de áudio classifica diagnósticos em memória e descarta o texto
bruto. Uma falha temporária de conexão permite uma única nova tentativa
da transferência no diretório privado, após descartar o arquivo parcial e
mantendo a mesma origem e o prazo original. O host mantém a autorização
explícita e a restrição a fontes públicas. Falhas de acesso, conversão,
limite, dependência, cancelamento e causa desconhecida não são repetidas.
O teste de falha no recibo cobre o rollback também no índice de busca.
Não há migração de dados. Clientes anteriores preservam o protocolo e não
ganham novas permissões. É preciso o desktop novo para salvar links na criação.

## Lote com uma gravação fora dos limites

As concessões de pesquisa, áudio e vídeo são independentes. Na primeira solicitação
de cada tipo, escolha uma vez, **Até 5 nesta execução** ou **Todas nesta execução**.
O limite de cinco inclui a primeira operação. A revisão inicial da ação e a
decisão de substituir a fila após uma entrega parcial são separadas.
Uma concessão de lote vale somente durante a execução observada. É revogável
e não cobre a próxima rodada, o player ou operações manuais.

O download individual usa o filtro de duração e transmissão ao vivo em modo
de interrupção. Na invocação controlada de B26 com yt-dlp 2026.12.12, a
rejeição saiu com código 101, corpo vazio e sem diagnóstico. O código sozinho
é ambíguo. O adaptador exige as três condições, com processo encerrado e
sem cancelamento pelo usuário. Se mudar a forma de invocar yt-dlp, confira
se há outra causa de interrupção com a mesma assinatura. O teste com o filtro
anterior mostrou saída zero sem arquivo. Essa condição continua desconhecida.

O serviço considera apenas os alvos independentes solicitados juntos e
identificados antes da falha. O revisor pode exigir uma leitura prévia mesmo
quando todas as operações do lote são iguais. Para continuar após um limite,
a concessão precisa estar ativa com saldo. Erros de acesso e falhas ambíguas
continuam bloqueantes. A reprodução do subconjunto depende de nova decisão
sobre a fila exata, da revisão do player e de sua confirmação.

O campo opcional `desktopReport.partialBatch` traz quantidades disponíveis e
omitidas e a confirmação de início da fila. A indicação **Entrega parcial**
exige os recibos dos alvos, um lote encerrado e, quando solicitada, a
reprodução confirmada. Recusa, troca de alvo ou fila divergente impedem
esse destaque. O resultado continua bloqueado para consumidores automáticos.
O histórico antigo permanece legível sem inferir resultados pelo texto.

## Integridade da aquisição de vídeo · B35

Na versão em teste o desktop confere o MP4 recebido antes de cadastrá-lo.
O seletor do yt-dlp continua restringindo o formato da fonte. FFprobe lê
somente arquivos locais no diretório temporário da operação, com limite de
30 s e 64 KiB de saída por inspeção. O adaptador confere H.264 e AAC,
dimensões positivas, altura até 720 px, durações positivas e a duração
máxima de uma hora na entrada. FFmpeg preserva as trilhas selecionadas e
remove metadados globais e capítulos. O cabeçalho aguarda o início dos
fluxos e os fragmentos são divididos também por tempo, a cada dois segundos,
mesmo em vídeos com poucos quadros-chave. A saída precisa conter as duas
trilhas e conservar o número de pacotes legíveis de cada uma. O catálogo
só recebe a cópia depois dessas verificações. Diagnósticos brutos não
entram no histórico.

Uma falha de formato ou conversão anterior à gravação obedece às mesmas
regras de lote e aprovação. Uma dependência ausente exige correção local.
Os arquivos antigos, importações manuais e cópias reutilizadas permanecem
como estavam. A inspeção de pacotes não decodifica cada quadro nem confirma
a qualidade do conteúdo ou a sincronização percebida.

Para reproduzir no Mac, compile os testes e o desktop. Use
`node scripts/qualify-media-recovery.mjs CAMINHO_DO_DESKTOP` com o engine de
desenvolvimento ao lado do diretório do desktop. Requer o ambiente local de
diagnóstico e FFmpeg com libx264, libmp3lame e AAC. O teste cria um perfil
privado vazio, referências sintéticas, arquivos de teste e report.json no
diretório indicado por QUALIFICATION_ROOT. A transferência é local e
simulada. O catálogo, a preparação de vídeo, o IPC e o player são reais.
O teste compara os dados de áudio e todos os quadros decodificados com a
fonte e uma cópia independente, testa cancelamento, repetição após queda,
fila, persistência, reuso e avanço para o fim de um vídeo de dez minutos.

## Conferência independente de uma fila parcial

Os tempos mostrados nas confirmações e na lista de cópias da resposta são
**durações anunciadas**. O player mede a duração da cópia durante a reprodução.
Na B36, 0:11 e 0:31 na busca corresponderam a 9,68 e 30,12 segundos no player.

Para verificar os sinais sintéticos da B26 (áudio) ou B36 (vídeo), use o
diretório descartável original com `report.json` e `profile/personal`. Os
identificadores dependem da localização da cópia. O verificador usa FFmpeg,
FFprobe para vídeo, Playwright e Chrome offline com áudio silenciado.

```sh
node scripts/qualify-media-batch.mjs DIRETORIO_B26
node scripts/qualify-media-batch.mjs DIRETORIO_B36 --video
```

O resultado compara os recibos, a ordem, os eventos finais e o estado após
reabertura. Para vídeo, compara também a reutilização, as trilhas, o número de
quadros e a resolução. O campo `accuracyPassed` registra separadamente a
tolerância de frequência. O relatório público não contém os arquivos para
essa reprodução e o script não faz buscas nem downloads.

## O que um recibo de operação demonstra

O executor confere as propriedades declaradas na proposta autorizada com a
resposta do dispositivo antes de registrar o efeito. Para aquisição, compara a
origem, o formato e a identidade local. A omissão histórica do formato corresponde
ao padrão de áudio. Para iniciar uma seleção explícita, compara todos os IDs na
ordem recebida, inclusive repetições, a posição inicial, o estado ativo e o avanço
unitário da revisão. A retomada de uma fila existente permite começar na posição
ativa. A aplicação continua responsável pela autoridade sobre a fila, a revisão,
as decisões locais e a execução. Uma divergência mantém o que já foi comprovado
e pede inspeção do estado. Nunca justifica uma segunda alteração automática.

O início confirmado cobre somente o início. Para comprovar execução até o fim,
verificar eventos de término por posição, a ordem final e os itens pendentes.
Reproduzir o ensaio de interrupção local com um desktop descartável, build
de testes e engine adjacente, sem rede e com os sinais sintéticos da B35.

```sh
node scripts/qualify-media-recovery.mjs DESKTOP --queue-probe
node scripts/qualify-media-gap-control.mjs A.mp4 B.mp4 CONTROLE.json
```

O segundo comando aceita apenas as duas cópias sintéticas restauradas, cada
uma com 24 quadros e menos de 1 MiB. Usa Chrome offline com áudio silenciado
e compara uma pausa explícita, continuidade autorizada e a fila completa.
O campo complete no ensaio indica que o roteiro terminou. O resultado de produto
depende da comparação dos eventos, do aviso e do estado com o pedido.

## Recibos de operações relativas

O executor confere o recibo com a versão lida no mesmo turno. Ao retomar ou
pausar, a fila conserva a sequência e o índice. Avançar exige a ocorrência
seguinte. Enfileirar conserva o prefixo e acrescenta a seleção completa na
ordem proposta. Uma nova seleção explícita inicia na posição zero. Preservar
ordem e multiplicidade, inclusive se duas posições apontam para a mesma cópia.
Uma leitura ausente ou incompatível requer conferir o estado antes do controle.
A evidência de início não prova conclusão. Um recibo contraditório deixa a
operação pendente de inspeção e bloqueia novas mudanças na rodada. Autorização,
tratamento de falhas do cliente e política de continuação continuam distintos.

## B57 · Leitura por identificador após uma interrupção

No cliente macOS, media_get e media_search na biblioteca usam a mesma
conferência de disponibilidade das cópias e dos vínculos. Cada consulta
confere uma vez por ID distinto, preserva ordem e repetições em media_get e
omite registros ausentes. O campo opcional available reflete a resolução
local naquele instante. Uma referência externa, um registro ausente ou um
cliente que omite o campo deixam a condição desconhecida. A consulta não
transmite caminhos, testa a decodificação nem concede permissão para alterar
a fila. A operação seguinte conserva as validações de identidade e revisão.

Na mesma rodada, após uma alteração confirmada e uma consulta da sequência
inativa na mesma ordem, o adaptador pode vincular uma leitura existente por
ID às posições observadas. O resumo separado indica indisponibilidades por
ocorrência e lacunas de cobertura. Consultas concorrentes superadas por outro
estado ficam fora da associação. A revisão da fila pode permanecer igual
enquanto um arquivo sai e volta. Consulte novamente quando necessário.
Um arquivo inacessível pode impedir o próximo passo. A observação não identifica
a causa da pausa nem autoriza avançar, repetir, substituir ou restaurar.
Ver o ensaio B57 em docs/quality/PROGRESS.md.
