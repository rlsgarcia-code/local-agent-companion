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
Também é possível pedir ao agente que encontre gravações ou vídeos. A confirmação
mostra a consulta antes de sair do computador. Só vale para www.youtube.com e
não ativa a pesquisa geral nem o controle das abas. A lista de domínios segue
valendo. O navegador abre uma janela isolada e lê os títulos, canais, durações
e links públicos exibidos. Não exige chave. Guardar salva referências.
Metadados temporários expiram em 30 dias e são descartados ao iniciar ou
consultar o catálogo. Para material próprio, use arquivos locais exportados.
Não há download externo de mídia nem integração com youtube-dl nesta versão.

### Abrir links da conversa

O botão **Web** controla a pesquisa. O navegador tem permissão própria.
Ao clicar em um link HTTPS externo com a Internet desativada, o Companion
mostra o endereço no painel Web. Selecione **Ativar Internet**, confira o
endereço, clique em **＋** e decida se quer permitir o domínio. Ativar a Internet
por si só não abre a página nem concede controle ao agente. Se cancelar, o
endereço fica disponível na conversa atual e é limpo ao trocar de conversa.
A referência externa não entra na fila de reprodução local.

## Revisão e pesquisa por navegador

Base db39a2c, branch feat/home-media no checkout home-media. O objetivo do
bloco companion-macos e do engine é integrar a descoberta pública à mesma
ferramenta media_search da Biblioteca e ao fluxo de revisão dos dois agentes.
A interpretação e a revisão de evidências distinguem media_read das alterações
media_effect e dos testes independentes. Critérios extras de uma resposta
escrita não autorizam comandos. A ponte da Home mantém seus recibos e escopo.
A pesquisa não usa abas com login, perfil pessoal, reprodução ou downloads.
O desktop pede consentimento para cada consulta e respeita os domínios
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
  media_search, media_get, media_import, media_update, media_collection e
  media_player trabalham com IDs. O agente só importa referências retornadas
  pela pesquisa. Arquivos locais dependem do seletor nativo. Alterações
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
