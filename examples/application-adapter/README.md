# Editor e gestor de tarefas com o SDK público

O mesmo programa de terminal carrega dois perfis independentes. O editor prepara rascunhos do manual e conserva os originais. O gestor consulta tarefas, propõe prazos e registra pendências. Cada processo abre o seu cliente com `ensureEngine` e mostra a identidade que o serviço autenticou. A interface de terminal pertence ao aplicativo.

## Escolha como reproduzir

**Sem modelo e sem instalação.** No checkout, com as dependências do lock e o Node do contrato, execute `npm run test:applications`. O ensaio compila o serviço em uma pasta de testes e empacota os clientes. Os adaptadores importam o SDK de `release/sdk`. O ensaio cria um projeto temporário, dois perfis, certificados locais descartáveis e um modelo roteirizado no grafo oficial. Ele exercita planejamento, escrita, falhas, reinício e delegação. A rodada opcional de inferência é separada.

**Com um modelo Ollama já instalado.** Na raiz do checkout, depois do teste anterior, substitua o alias pelo que o operador autorizou. O filtro seleciona só o ensaio de planejamento em dados sintéticos.

```bash
LAC_SAMPLE_LOCAL_MODEL='granite4.2:8b' node --test --test-name-pattern="real local model" test/application-sdk.test.mjs --local-model
```

**Em um consumidor independente.** Use Node 22.23.4 ou compatível com `node:sqlite`. Use SDK e motor assinados da mesma versão, a partir da 1.1.21, com a chave pública de distribuição fixada pelo instalador. O programa requer um diretório de projeto já autorizado. Use uma pasta descartável privada para o ensaio. Ela recebe os bancos sintéticos `editor.sqlite` e `tasks.sqlite`. Abra o diretório `integration/example` do SDK.

```bash
export COMPANION_SDK_DIR=/caminho/sdk
export COMPANION_ENGINE_BUNDLE=/caminho/companion-engine
export COMPANION_RELEASE_PUBLIC_KEY=/caminho/companion-release.pub
export COMPANION_APP_WORKSPACE="$(mktemp -d)"
export COMPANION_OLLAMA_MODEL='granite4.2:8b'
cd "$COMPANION_SDK_DIR/integration/example"
node cli.mjs editor info
node cli.mjs tasks info
```

A versão do contrato é conferida em `engineInfo()`. O exemplo de desenvolvimento usa o motor descartável do teste. A CLI para consumidores verifica a distribuição com a chave pública já vinculada pelo instalador.

O programa usa o Ollama local previamente selecionado em `127.0.0.1:11434`. Não baixa modelos. Guarde o diretório de projeto ao fechar o terminal. O exemplo de prontidão continua disponível em `COMPANION_APP_PROFILE=org.example.probe node adapter.mjs`. O bootstrap verifica a assinatura e pode preparar uma atualização. Uma versão incompatível ativa exige atualização coordenada pelo instalador. Nunca remova a verificação de assinatura para usar um candidato de desenvolvimento.

## Conferir o domínio e a conversa

```bash
node cli.mjs editor empty "Quais operações você tem para a revisão?"
node cli.mjs editor read "Consulte as seções e proponha uma revisão."
node cli.mjs tasks read "Consulte os itens atuais e informe os prazos."
node cli.mjs editor plan "Proponha a revisão. Pergunte se deve traduzir a seção 2."
node cli.mjs editor chat "Prepare duas seções para minha revisão. Salve dois rascunhos e releia."
node cli.mjs editor show
node cli.mjs editor status
node cli.mjs editor sessions
node cli.mjs editor open ID_DA_SESSAO
node cli.mjs editor next ID_DA_SESSAO "Releia a correção do autor e mostre as diferenças."
node cli.mjs editor resume
# Se você guardou o ID, também pode usar editor resume ID_DO_RUN.
```

`empty` e `read` registram catálogos de zero e uma operação. Na lista completa, o editor tem `read_sections` e `save_drafts`. O gestor tem `list_tasks` e `create_tasks`. Os dois habilitam explicitamente a pergunta `ask_user` implementada pelo motor. `plan` admite somente as leituras. `chat` usa o modo com revisão. Confira a revisão, os argumentos e o estado atual antes de digitar **SIM**. A permissão cobre aquela operação. A aceitação editorial fica com o autor.

`resume` retoma a última intenção pelo ID salvo. Para continuar conversando em qualquer outra sessão use `next`. Confira em `status` o run, o critério, as evidências e o próximo passo. Uma nova pergunta abre novo objetivo na mesma sessão. O projeto possui uma trava de execução compartilhada. Um perfil pode consultar seu estado enquanto um efeito do outro aguarda decisão.

## Registrar e corrigir a orientação do autor

A interface solicita confirmação antes de registrar uma decisão. Os argumentos são caminho, tópico, revisão esperada e texto. O símbolo `-` invalida a regra local. O foco padrão do editor é a seção 2. A variável de foco substitui o caminho para uma chamada.

```bash
node cli.mjs editor decide manual idioma 0 "Usar português"
node cli.mjs editor decide manual/s2 idioma 0 "Manter o original em inglês"
node cli.mjs editor context manual/s1
node cli.mjs editor context manual/s2
COMPANION_SAMPLE_FOCUS=manual/s1 node cli.mjs editor plan "Que idioma se aplica? Cite fonte e revisão."
node cli.mjs editor decide manual/s2 idioma 1 "Usar espanhol"
node cli.mjs editor history manual/s2 idioma
node cli.mjs editor decide manual/s2 idioma 2 -
node cli.mjs tasks context manual/s2
```

A regra da seção 1 vem do manual. A exceção da seção 2 ganha revisão 2 e a invalidação na revisão 3 restaura a herança. O gestor recebe uma lista vazia. Repita com outra pasta para conferir a fronteira de projeto.

## Editar e encaminhar

`edit` recebe ID local, revisão esperada do item, campo e valor. `undo` usa a revisão do documento. Compare o identificador de cada cliente retornado por `info` em um canal de confiança. O ID de registro é público e não substitui a credencial. Use o catálogo completo dos dois lados durante a operação.

```bash
node cli.mjs editor edit draft-1 1 text "Conferir a abertura"
node cli.mjs editor offer ID_DO_GESTOR pedido-42
node cli.mjs tasks receive pedido-42 ID_DO_EDITOR
node cli.mjs tasks show
node cli.mjs tasks edit pedido-42-1 1 owner "Ana"
node cli.mjs tasks edit pedido-42-1 2 due "2027-01-10"
node cli.mjs tasks receive pedido-42 ID_DO_EDITOR
node cli.mjs editor receipt pedido-42
node cli.mjs editor revoke pedido-42
```

Para repetir com outro documento use um ID aleatório por intenção. A referência curta acima serve para um projeto novo. Se o gestor estiver fechado, abra-o depois com o mesmo pedido. O gestor confere a origem indicada, pede aceite, abre a própria conversa e pede prazos se necessário. A aprovação de envio e a autorização da escrita no destino são distintas. A lista de responsáveis permanece com quem a administra. Uma repetição recupera o recibo original. Se o editor mudou, repetir `offer` com o mesmo ID mostra a diferença. Um novo pedido exige revisão e novo consentimento.

O retorno `items` contém IDs e revisões, e `pending` informa o trabalho humano. O gestor abre o registro pelo ID em sua própria interface. Se faltar a confirmação de envio do recibo após gravar, use `tasks sync` ou repita `receive`. Revogar impede leitura e entrega futura pelo canal. O usuário mantém os itens locais já criados. Para desfazer os rascunhos após comparar o estado atual, use `editor undo REVISAO_DO_DOCUMENTO`.

## Contrato e dados

- `adapter.mjs` carrega o bootstrap e conserva a sonda original.
- `application.mjs` usa sessões, objetivos, eventos, memória, aprovação, retomada e delegação pelo cliente público.
- `domain.mjs` declara perfis, instruções e esquemas e executa as operações nativas. O SQLite local registra dados de domínio, a intenção em trânsito e recibos na mesma transação da escrita. As conversas e os checkpoints continuam no serviço.
- `cli.mjs` apresenta comandos, perguntas e diferenças. O exemplo pressupõe um host de confiança, usuários e dados sintéticos e um diretório local privado. A pasta de trabalho pode ser a mesma nos dois perfis. As ACLs dos arquivos nativos pertencem ao aplicativo.

Consulte o guia e o contrato JSON em `integration/` para as capacidades e o procedimento de recuperação.
