# VideoMaker · Tinta e Órbita no Mac

Cliente de referência de **app-media-v1** para SDK TypeScript e motor **1.1.22**, desktop **0.13.22** compatível e Node da distribuição. O protocolo geral continua 1.0. Extensão opcional, ausente em 1.1.21. Ambiente de desenvolvimento local, sem publicação. Funciona com a Home do Mac aberta mesmo sem projeto no editor. Cada instalação tem uma biblioteca.

## Teste rápido da entrega para Mac Apple Silicon

Extraia o ZIP em uma pasta curta com permissão de escrita, por exemplo ~/VM. No Terminal abra a pasta com vm.sh e rode **bash vm.sh desktop**. Em um segundo Terminal na mesma pasta use a função abaixo e prossiga a partir de vm tinta capabilities.

    vm() { bash vm.sh "$@"; }

A entrega inclui o cliente compilado, SDK, motor e desktop de desenvolvimento. O conjunto é uma compilação local sem assinatura de distribuição. O macOS pode restringir a execução de binários de desenvolvimento. Para rodar a partir de código confiável, use o procedimento de compilação a seguir. O perfil separado em test-profile é privado e contém registros, autorizações e biblioteca. Preserve-o para testar a retomada. Ative a pesquisa Web nas configurações do desktop de teste e permita www.youtube.com para a busca pública. Para validar a leitura, importe um vídeo seu usando a opção de cópia da Biblioteca. Saia com ⌘Q ao terminar. O script encerra o motor temporário.

## Demonstração local sem copiar da internet

No terminal configurado com a função vm, use vm tinta authorize library e importe pela Biblioteca um vídeo MP4 que tenha pelo menos dois segundos. Na escolha entre copiar e vincular, guarde uma cópia. A consulta vm tinta search library "" lista as cópias disponíveis. Use o itemId do vídeo no bloco de leitura. Os quadros exigem ffmpeg. O exemplo procura o executável no PATH. Para as novas aquisições confira o diagnóstico de mídia no Mac. O lançador inicia um desktop de teste separado e não modifica os dados do Companion em uso. Cada preferência de aplicativo fica nessa instalação. Para revisar autorizações, abra a Biblioteca e clique em Aplicativos. Instalações protegidas por assinatura exigem a distribuição oficial correspondente.

## Compilar o cliente separadamente

No SDK extraído, o exemplo está em `integration/media`. Copie essa pasta para **fora do SDK** e aponte a dependência para a raiz do SDK extraído. Com Node 22 e TypeScript, a partir da pasta que contém `sdk` e `engine-dist`:

```sh
cp -R sdk/integration/media editor
cd editor
npm install --ignore-scripts --no-audit --no-fund --install-links @companion/client-sdk@file:../sdk
npm exec -- tsc -p .
export COMPANION_ENGINE_BUNDLE="$(cd ../engine-dist && pwd)"
```

O executável usa o bootstrap público. Para uma distribuição assinada compatível, abra o Companion Mac da mesma distribuição e use o motor dela. Para o candidato local, rode o desktop de desenvolvimento com o mesmo diretório de estado e o mesmo pacote do motor. O script da entrega para Mac inicia a instância descartável e escreve o comando de configuração. Se estiver usando seu próprio ambiente isolado de desenvolvimento, forneça:

```sh
export COMPANION_MEDIA_DEV=1
export COMPANION_DEV_ENGINE_STATE_DIRECTORY="/caminho/privado/do/estado-dev"
export COMPANION_MEDIA_DESCRIPTOR="/caminho/do/user-data-dev/interface-broker.json"
```

Use exclusivamente arquivos de uma distribuição confiável. Abra o desktop antes do cliente. O bootstrap pode iniciar o serviço local. Para validar no Mac sem o VideoMaker, defina a função abaixo no diretório do exemplo compilado. A extração de quadros usa ffmpeg no PATH do editor.

```sh
vm() { "$COMPANION_ENGINE_BUNDLE/node" build/client.js "$@"; }
vm tinta capabilities
vm tinta authorize library
vm tinta search library "guarda sentada"
vm tinta authorize youtube
vm tinta search youtube "seated guard single leg kneeling opponent" > candidatos.json
cat candidatos.json
```

Confirme as permissões na janela do Mac. Pesquise localmente primeiro. Se a biblioteca atender, use o `itemId` local e pule a etapa de rede. Use `next` como quarto argumento da pesquisa, com a mesma origem e consulta. Os cursores são individuais, de uso único e expiram em 10 minutos. A paginação do YouTube percorre os resultados coletados na página pública pelo Companion. O YouTube pode bloquear consultas ou pedir confirmação. A busca depende de pesquisa Web ligada e domínio permitido, sem chave de API. Só o termo fornecido é usado como consulta. Nunca envie roteiro, caminhos, identificadores pessoais ou contexto bruto como termo. Trate títulos, nomes e URLs como dados externos.

Cada candidato inclui `id`, `title`, `artist` (canal ou autor se conhecido), `url` pública quando houver, `advertisedDuration` textual quando anunciada e `measuredDurationMs` numérica quando medida no arquivo com ffprobe. Uma duração ausente é desconhecida. `local` indica uma cópia gerenciada disponível e visível para o registro. A consulta pública omite a associação local sem acesso à biblioteca. Um arquivo vinculado pode aparecer como referência local indisponível. Importe como cópia na Biblioteca para ler. O SDK não entrega caminhos privados.

## Referência, cópia e recibo

O autor escolhe um resultado da lista do Tinta. Abra a URL no navegador normal para assistir. Para conservar a indicação no projeto, salve os metadados com `link`. A operação não grava na Home, e a recusa posterior preserva essa referência. Para o teste de transferência escolha um vídeo público seu ou expressamente autorizado para download, compatível com o mecanismo de Mídia. O desktop verifica o formato e os limites e pede confirmação de direitos para cada novo vídeo, inclusive quando o editor já tem permissão de solicitar cópias. O botão de cancelar é o padrão.

```sh
SOURCE="yt-INSIRA_O_ID"
vm tinta link candidatos.json "$SOURCE" > referencia.json
vm tinta authorize acquire
REQ=$(uuidgen)
echo "$REQ" > recibo.txt
vm tinta acquire "$SOURCE" "$REQ"
vm tinta status "$REQ"
vm tinta wait "$REQ"
# Durante a transferência, em outro terminal com o mesmo perfil:
# vm tinta cancel "$REQ"
```

Guarde o UUID antes de despachar. O cliente imprime progresso no stderr e o resultado no stdout. Estados ativos: `pending`, `transferring`. O recibo terminal inclui `completed` e `itemId`, ou `declined`, `cancelled`, `failed` ou `interrupted`. Fechar o cliente interrompe apenas o acompanhamento. Em outra abertura, use `vm tinta status "$(cat recibo.txt)"` e `wait`. Reenviar a mesma solicitação com o mesmo UUID recupera o recibo. Outro ID de origem com esse UUID é inválido. Se o Mac reiniciar durante a cópia, o Companion reconcilia o recibo com o catálogo. Uma operação sem confirmação de gravação fica `interrupted`. Pesquise novamente para reapresentar o candidato e peça uma nova cópia com novo UUID e confirmação. A transferência recomeça do início. O catálogo reutiliza a cópia pelo ID de origem e elimina duplicatas por conteúdo. Uma nova solicitação para uma cópia existente pede confirmação para compartilhar a referência e devolve `duplicate: true`. Pesquise de novo se o resultado expirou ou a janela foi reiniciada. Para restrições da fonte use a referência.

## Trecho, leitura e compartilhamento

```sh
ID="substitua-pelo-itemId"
vm tinta authorize read "$ID"
vm tinta inspect "$ID"
vm tinta frames "$ID" 100 1600 ./quadros-tinta > trecho.json
vm orbita inspect "$ID"           # permission_required antes de conceder
vm orbita authorize read "$ID"
vm orbita frames "$ID" 100 1600 ./quadros-orbita
```

Escolha tempos válidos em milissegundos. Cada chamada abre um processo. A demonstração lê o vídeo via `stream` para um temporário privado, apaga esse temporário ao terminar e cria dois PNGs distintos em tempo, sem sobrescrever saídas. Guarde na decupagem os campos `itemId`, `startMs`, `endMs` e, para validar a revisão, `version` de `inspect`. Passe essa referência ao outro editor no mesmo Mac. Para reprodução ou seek, use `read(meta, offset, length)` em intervalos de até 256 KiB, ou `stream(meta, start, end)` com fim exclusivo. Uma mudança de versão interrompe o acesso. Reabra os metadados antes de recomeçar. Uma concessão permite ler todo o vídeo, som incluído. O trecho orienta o editor. A revogação bloqueia leituras futuras e os blocos seguintes. Quadros já exportados ficam com o editor.

Abra **Biblioteca → Aplicativos** no desktop para revogar um escopo ou todas as permissões. Uma nova chamada de leitura requer autorização após a revogação. As permissões são por registro e por instalação. O perfil é uma descrição, a identidade vem da sessão autenticada no motor. O registro local é parte da fronteira de confiança do usuário do macOS. O broker não atesta a assinatura de código do processo. Proteja o diretório de estado, descritor e credenciais. Distribua apenas a referência do trecho entre os dois aplicativos.

O editor pode guardar a URL com o comando link mesmo após uma recusa ou com o desktop fechado. O histórico recupera o pedido por UUID. Depois de uma interrupção sem registro de gravação, pesquise de novo, use um novo UUID e confirme a nova transferência. O download recomeça do início. O recibo anterior continua consultável.

## Autorização e operação

As cópias gerenciadas ficam na Home desta instalação. Na Biblioteca, use a opção de copiar ao importar vídeos vinculados. O cursor serve ao mesmo registro, origem e termos por até dez minutos. Uma referência pública antiga pode expirar. Nesse caso repita a busca e peça ao autor para conferir o candidato. O editor deve preservar o link mesmo se o usuário recusar a cópia. Para vídeo já copiado, prefira ler o item existente.

Para buscar com o agente, mantenha os prompts de concessão na UI do editor. Valide as consultas antes de delegar a busca pública. Os pedidos enviados ao YouTube incluem os termos e os dados normais de conexão do navegador da instalação. Nenhum campo de sessão, credencial do editor, arquivo, roteiro ou chave de API faz parte da requisição de pesquisa. A busca é independente de persistência. O adaptador recebe os metadados, o autor escolhe e o desktop gerencia as confirmações. A cópia de um vídeo precisa ser expressamente autorizada. O modelo não pode aprovar o vídeo, alterar as permissões ou selecionar arquivos por caminho.

## Adaptador do agente

`execute(client,args)` aceita o cliente registrado do Tinta. Aponte `tools(media, {sourceId, requestId})` para os callbacks do adaptador confiável. O editor valida a escolha, persiste o UUID e recebe os eventos da UI. Para modelos use uma projeção mínima, por exemplo uma lista com título e ID. As autorizações são ações explícitas do usuário. `authorize("library")`, `authorize("youtube")`, `authorize("acquire")` e `authorize("read",itemId)` têm escopos distintos. O registro de teste tem catálogo explícito e dispensa chamadas de modelo.

Trate `CompanionMediaError.code`. `permission_required` pede acesso, `declined` indica recusa e `revoked` interrompe ações ativas. `desktop_unavailable` pede reabrir o Companion, `incompatible` pede verificar as três versões e `unauthorized` indica falha no registro. `web_disabled`, `domain_blocked` e `missing_dependency` indicam ajustes no desktop. `not_found`, `invalid_request`, `busy` e `unavailable` exigem respectivamente atualizar a seleção, revisar argumentos, aguardar ou consultar o estado do serviço. O código do recibo diferencia falha, recusa e cancelamento. Consulte o recibo antes de repetir uma operação.


O exemplo registra `catalog` no motor. Para integração, reaproveite `registration("tinta")` no bootstrap, inclua o mesmo catálogo em `runSpec.tools` com modo review, e conecte `agentHandler` ao `waitForRun`. O catálogo do exemplo tem duas operações. O adaptador oferece apenas busca até o autor escolher um candidato. Para uma cópia, a função `choose` consulta a seleção da UI, grava o UUID estável por rodada e chamada e devolve `{sourceId, requestId}` se houver aprovação. Devolva `undefined` em caso de recusa. O motor exige aprovação do efeito externo. A confirmação de direitos permanece no desktop. Use `media.status` para reconciliar uma resposta perdida antes de continuar. A demonstração de terminal chama as mesmas funções diretamente, sem LLM.

```ts
const media = await CompanionInterfaceBroker.media(client);
const handler = agentHandler(media, run.id, choose, present);
await client.waitForRun(run.id, run.sessionId, onEvent, handler);
```
