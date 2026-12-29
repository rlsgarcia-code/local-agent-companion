# Integração de novas aplicações

Este é o contrato canônico para conectar uma aplicação ao Local Agent Companion. O Companion permanece em seu próprio repositório e artefato; a aplicação consumidora mantém apenas um adaptador fino em seu repositório. Não copie o runtime, o grafo LangChain, o planner, os checkpoints, a memória, o cliente de modelo ou o loop de ferramentas.

O arquivo legível por máquina [`application-adapter-contract.json`](application-adapter-contract.json) fixa a versão mínima, a identidade de produto, as capacidades obrigatórias e a superfície mínima dos SDKs. O CI compara esse arquivo ao código. Uma mudança pública que não atualizar este documento e o contrato falha no gate de repositório.

## Aplicações especializadas

O [mapa de suporte e aceite](APPLICATION_PROFILES.md) detalha versões, isolamento do catálogo, decisões por objeto, acompanhamento de objetivos, reconciliação e delegação. O [editor e o gestor de tarefas](../examples/application-adapter/README.md) usam a mesma inicialização e o mesmo SDK. Consulte as extensões por perfil com `engineInfo()`. Com o candidato 1.1.22 o perfil genérico usa `standard`, catálogo explícito e aprovação de toda escrita.

## O que significa integração completa

Uma aplicação está completamente integrada quando:

1. instala um engine e um SDK assinados da mesma release;
2. registra-se como `companion-app`, com `profile` estável e exclusivo para a aplicação;
3. negocia protocolo, versão e capacidades por `engineInfo()` antes de habilitar ações;
4. usa sessões, runs, eventos, approvals, goals, memória e modelos do engine em vez de recriá-los;
5. fornece um catálogo exato das ferramentas do domínio e executa apenas pedidos devolvidos pelo callback oficial;
6. mantém credenciais no host original e concede ao engine somente leases efêmeros;
7. projeta eventos e estados no design system da aplicação, sem incorporar a UI do Companion;
8. degrada por capacidade: uma função ausente fica indisponível e explicada, nunca recebe um fallback paralelo.

“Completa” refere-se às capacidades genéricas declaradas pelo engine. Recursos exclusivos de um host — contexto do editor no VS Code, controles nativos do Mac ou um MCP específico da aplicação — exigem o adaptador correspondente e não são magicamente transportados para outra interface.

## Artefatos e isolamento

Baixe na mesma release:

- `companion-engine-<versão>-<plataforma>.tar.gz` e seu SHA-256;
- `companion-sdks-<versão>.tar.gz` e seu SHA-256;
- a chave pública Ed25519 de release já fixada pela aplicação instaladora.

O SDK verifica assinatura, manifesto, versão, protocolo, plataforma, Node empacotado e todos os hashes antes da ativação. O adaptador não importa o repositório Companion por caminho, submódulo, workspace npm ou dependência `file:`. Atualizações trocam somente artefatos imutáveis e preservam o estado privado do engine.

Para aplicações Node, use o SDK TypeScript e `ensureEngine()`. Para aplicações Python, Swift, Kotlin ou outras, prefira um sidecar Node mínimo para bootstrap e use o cliente Python ou o protocolo local somente atrás desse adaptador. Não reimplemente verificação de release em cada linguagem.

## Registro da aplicação

O bootstrap precisa declarar autoridade antes de abrir qualquer sessão:

```ts
const client = await ensureEngine({
  bundleDirectory: verifiedEngineBundle,
  publicKey: companionReleasePublicKey,
  product: "companion-app",
  profile: "com.example.clinical-workspace",
  workspace: "",
  providers: ["ollama", "openai"],
  hostTools: toolCatalog.map((tool) => tool.name),
  toolCatalog,
  activation: "idle",
});
```

Use um `profile` estável por aplicação. `workspace` vazio cria uma experiência global daquele produto; um caminho real cria isolamento por workspace. A identidade é imutável: mudar providers, profile, workspace ou catálogo gera outra identidade registrada.

`toolCatalog` é autoridade instalada, não uma sugestão de prompt. Cada ferramenta declara `name`, `description`, JSON Schema estrito, `effect` (`read`, `write` ou `external`), `host` e tipo de evidência. O `RunSpec.tools` pode selecionar um subconjunto do catálogo instalado. Cada definição enviada deve coincidir integralmente com a definição instalada. O engine rejeita ferramentas acrescentadas ou alteradas pelo modelo ou pelo cliente.

## Handshake obrigatório

Imediatamente após `ensureEngine()`:

```ts
const info = await client.engineInfo();
if (info.protocol !== "1.0") throw new Error("Protocolo incompatível");
const required = new Set(adapterContract.requiredEngineCapabilities);
const missing = [...required].filter((name) => !info.capabilities.includes(name));
if (missing.length) throw new Error(`Atualize o Companion: ${missing.join(", ")}`);
```

O baseline 1.0.9, incorporado no candidato 1.1.0, inclui:

- `sessions`: conversas duráveis por namespace;
- `runs`: execução idempotente e estados terminais explícitos;
- `events`: streaming público reproduzível por cursor;
- `approvals`: decisões humanas antes de efeitos;
- `goals`: objetivos persistentes e progresso;
- `sqlite-checkpoints`: checkpoints oficiais LangGraph;
- `chunked-transfers`: anexos grandes com hash;
- `durable-approvals`: aprovação recuperável após reinício;
- `bound-tool-receipts`: identidade e recibo de efeitos;
- `ollama-model-jobs`: operações locais de modelos;
- `model-assistance`: tarefas pontuais e somente leitura;
- `public-session-snapshots`: snapshot público sem estado privado do grafo;
- `human-input-v1`: interrupções estruturadas, duráveis e retomáveis para decisões do usuário, separadas de aprovação de ferramentas.

Não presuma que uma versão futura manterá toda capacidade opcional. Faça feature gating pela lista retornada, registre diagnóstico sem conteúdo e mostre ao usuário como atualizar.

## Fluxo mínimo de execução

1. `sessions.list` ou `sessions.create` define a conversa.
2. O adaptador monta `RunSpec` com contexto mínimo, provider autorizado e catálogo exato.
3. `startRun()` usa chave de idempotência exclusiva para aquela intenção.
4. `waitForRun()` entrega eventos progressivos e pedidos ao host.
5. Pedidos `approval` são apresentados ao usuário; pedidos `tool` são validados e executados pelo adaptador do domínio; `awaiting_input` usa `runs.inputs.list/respond` para uma decisão estruturada solicitada pelo próprio grafo.
6. `host.respond`, `host.failed`, `approvals.respond` e `runs.inputs.respond` retornam somente o resultado necessário.
7. Estados `awaiting_host`, `awaiting_approval`, `awaiting_input`, `awaiting_credentials` e `awaiting_reconciliation` aparecem como estados recuperáveis, não como nova execução.
8. `sessions.snapshot` reidrata a interface após reconexão sem duplicar mensagens ou efeitos.

Nunca reinicie automaticamente um run porque o polling expirou. Consulte `runs.get`, eventos e recibos; efeitos desconhecidos exigem reconciliação explícita.
`runs.cancelUnknown` é uma decisão humana terminal para clientes Companion: não
repete nem inventa resultado, mantém o recibo original como `cancelled_unknown`
e libera o workspace atomicamente. A interface deve avisar que isso não desfaz
um efeito possível. O método não substitui a inspeção protegida do KidOS.

## Modelos e credenciais

Use `modelConfiguration()`, `configureModels()`, `modelCatalog()` e `assistModel()`. O adaptador não cria um cliente Ollama/OpenAI/LiteLLM paralelo.

Quando o aplicativo Mac for o host de configuração e credencial, use `CompanionInterfaceBroker` do SDK. Não copie a leitura do descriptor nem crie outra rota HTTP:

```ts
const broker = await CompanionInterfaceBroker.connect();
const shared = await broker.modelConfiguration();
const current = await client.modelConfiguration();
await client.configureModels({
  revision: current?.revision ?? 0,
  provider: shared.provider,
  endpoint: shared.provider === "openai"
    ? "https://api.openai.com/v1"
    : "http://127.0.0.1:11434/v1",
  ...(shared.provider === "openai" ? { credentialRef: "openai-platform" } : {}),
  selectionMode: shared.selectionMode,
  optimizationProfile: shared.optimizationProfile,
  webResearch: shared.webResearch,
  roles: shared.assignments,
});
if (shared.provider === "openai")
  await broker.leaseOpenAiCredential(client.options.credential.registration.id);
```

O broker também oferece `configureModels()` para alterar a configuração compartilhada e `openSettings()` para levar o usuário à interface nativa. A aplicação nunca recebe a chave.

`webResearch` pertence à mesma configuração canônica. O adaptador deve repassá-lo tanto em `configureModels()` quanto no `RunSpec`, sem criar cliente de busca paralelo: com Ollama, o motor expõe a ferramenta SearXNG limitada ao endpoint loopback gerenciado; com OpenAI, usa a ferramenta hospedada `web_search` somente quando o usuário ativou a opção. Desativado significa ausência da ferramenta no run. Resultados da web são evidência externa não confiável e nunca memória clínica validada automaticamente.

- Ollama é loopback e não usa chave.
- OpenAI direta usa somente o endpoint fixo autorizado pela instalação.
- LiteLLM usa o endpoint corporativo configurado pelo usuário.
- KidOS gateway nunca está disponível para `companion-app`.

Chaves permanecem no Keychain, Secret Storage ou gateway protegido. O Mac pode delegar um lease OpenAI efêmero à identidade exata de um `companion-app` registrado; o valor nunca é retornado ao adaptador nem persistido pelo engine. Se o host de credencial estiver bloqueado ou ausente, o run entra em estado explícito e a interface orienta a reconexão.

## Dados, memória e design

O namespace é derivado de usuário, produto, profile e workspace. Sessões, goals, memória, checkpoints, transferências e recibos não atravessam namespaces. Dados de domínio permanecem na aplicação de origem e entram no modelo somente como contexto transitório ou resultado de ferramenta autorizado.

O Companion fornece conteúdo e estados, não a aparência da aplicação. O adaptador deve renderizar composer, streaming, atividade, aprovação, cancelamento e recuperação no design system do produto consumidor. Esse limite permite que o Med-Graph preserve o Scribe e que outras aplicações tenham experiências próprias sem bifurcar o engine.

### Aplicativo Mac como cliente de referência

O aplicativo Mac do próprio Companion consome os mesmos imports públicos documentados para aplicações externas: `@companion/client-sdk`, `@companion/client-sdk/bootstrap`, `@companion/client-sdk/contracts` e `@companion/client-sdk/desktop`. Ele negocia todas as capacidades declaradas pelo engine antes de habilitar a interface. Um gate de repositório rejeita imports diretos do app para `client-ts/src`, `contracts/src` ou o runtime agêntico; por isso, a interface Mac funciona como prova contínua de que o SDK publicado é suficiente para um cliente completo.

O Mac continua tendo uma responsabilidade adicional de host: guardar a chave OpenAI no Keychain e operar o broker local autenticado. Essa responsabilidade não lhe concede um runtime alternativo nem uma API privada de execução.

## Checklist de conformidade

- [ ] Artefatos assinados, da mesma versão e sem dependência por caminho.
- [ ] `product: "companion-app"` e profile estável.
- [ ] `engineInfo()` validado antes de habilitar a UI.
- [ ] Catálogo de ferramentas exato e efeitos declarados.
- [ ] Sessões e runs idempotentes; reconexão por snapshot/cursor.
- [ ] Aprovação, cancelamento, erro, credencial ausente e reconciliação representados.
- [ ] Nenhum segredo em descriptor, logs, eventos, prompts ou persistência.
- [ ] Nenhum runtime, planner, memória, checkpoint ou cliente de modelo duplicado.
- [ ] Testes de negação para ferramenta não instalada, provider não autorizado e namespace incorreto.
- [ ] Smoke test instalado com prompt somente leitura.
- [ ] Matriz de capacidades registrada na documentação da aplicação.

Comece pelo exemplo em [`examples/application-adapter`](../examples/application-adapter/README.md). A sonda verifica o artefato e o registro. Os dois programas de terminal demonstram o ciclo de trabalho com dados sintéticos.

## Referências de vídeo no macOS

A extensão opcional TypeScript `app-media-v1` exige SDK e motor 1.1.22 e o Companion Mac compatível aberto. Na 1.1.21, o broker de configuração ainda não oferece esta extensão. Use `CompanionInterfaceBroker.media(client)` com o cliente autenticado da aplicação e cheque `capabilities()`. A autorização nativa e a biblioteca da instalação pertencem ao Mac. O motor autentica cada requisição com uma prova descartável vinculada à conexão e à instância do broker. O adaptador não precisa de Home ou de projeto. O escopo de autorização corresponde ao registro do aplicativo, incluindo workspace e catálogo. O mesmo perfil com registro diferente pede novo acesso.

Consulte o [cliente TypeScript de dois editores](../examples/application-media/README.md) para pesquisa, confirmação de cópia, recibos e leitura por intervalo. O aplicativo hospeda as ferramentas no próprio adaptador. Exponha ao modelo apenas as operações e metadados necessários para a tarefa. O clique de seleção, a autorização e os bytes ficam no editor. A integração não habilita ferramentas globais do motor ou ligação à Home.
