import { ApplicationMediaHost } from "./application-media";
import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from "electron";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile, realpath, lstat, chmod } from "node:fs/promises";
import * as path from "node:path";
import { homeQuery, homeEdit, type MediaTool, type MediaReply } from "@companion/client-sdk/contracts";
import { ConsentDeclined, MissingInputError, MediaLibrary, overlaps, type Queue } from "./media-library";
import { AcquisitionError, downloadMedia, requireAudioConsent, sourceURL } from "./audio-acquisition";
import { BrowserBusyError, TransientReadError, MediaBrowser } from "./media-browser";
import { checkHomebrew, inspectAudio, releaseNumber } from "./media-diagnostics";
import { mediaButtons, RunMediaConsent } from "./media-consent";
import { playerWindow } from "./player-window";
import { AcknowledgementWindow } from "./acknowledgement-window";
import type { DesktopStateStore } from "./state-store";
import type { OllamaDesktopRuntime } from "./runtime-client";

protocol.registerSchemesAsPrivileged([
  { scheme: "companion-media", privileges: { standard: true, secure: true, stream: true } },
]);

async function privateDir(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if ((await lstat(dir)).isSymbolicLink()) throw Error("Diretório privado inválido.");
  await chmod(dir, 0o700);
  return realpath(dir);
}
export async function initHome(
  store: DesktopStateStore,
  runtime: OllamaDesktopRuntime,
  window: () => BrowserWindow | undefined,
) {
  const data = await realpath(app.getPath("userData"));
  const root = await privateDir(path.join(data, "personal"));
  const identity = path.join(root, "installation");
  try {
    await writeFile(identity, randomUUID(), { mode: 0o600, flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const secret = await readFile(identity, "utf8");
  const binding = await runtime.initializeHome(secret);
  if (!binding) return;
  const home = await privateDir(path.join(root, "work"));
  for (const folder of ["media", "staging"]) await privateDir(path.join(root, folder));
  const check = (candidate: string) => {
    if (candidate !== home && overlaps(candidate, data))
      throw Error("Escolha um projeto fora dos dados privados do Companion.");
  };
  const current = store.snapshot().workspacePath;
  if (current && overlaps(current, data) && current !== home) await store.selectWorkspace(home);
  const browser = new MediaBrowser();
  const allowed = () => {
    const { allowedDomains } = store.mediaPolicy().webResearch;
    return !allowedDomains.length || allowedDomains.includes("youtube.com") || allowedDomains.includes("www.youtube.com");
  };
  let permissions: RunMediaConsent | undefined;
  const grants = () => permissions?.active ? permissions.snapshot() : { search: 0, audio: 0, video: 0 };
  const notifyGrants = () => {
    const owner = window();
    if (owner && !owner.isDestroyed()) owner.webContents.send("home:permissions", grants());
  };
  runtime.createMediaConsent = threadId => {
    permissions?.close();
    const owner = window();
    if (!owner || store.mediaPolicy().workspacePath !== home) return;
    permissions = new RunMediaConsent(() => {
      const policy = store.mediaPolicy();
      return window() === owner && !owner.isDestroyed() && policy.workspacePath === home &&
        policy.activeThreadId === threadId && allowed();
    }, notifyGrants);
    return permissions;
  };
  let importing: AbortController | undefined;
  let downloading = false;
  const library = new MediaLibrary(root, {
    allowed,
    confirmReferences: async (title, items) => {
      const owner = window(), before = store.mediaPolicy();
      if (!owner || !allowed()) return false;
      const answer = await dialog.showMessageBox(owner, {
        type:"question", title:"Biblioteca", message:"Salvar a playlist e suas referências?",
        detail: [JSON.stringify(title), items.length + " links do YouTube. Nenhum áudio será baixado.",
          ...items.map(item => [item.title, item.artist, sourceURL(item.id)].filter(Boolean).join(" · "))].join("\n"),
        buttons:["Salvar playlist","Cancelar"], cancelId:1, defaultId:1, noLink:true,
      });
      const current = store.mediaPolicy();
      return answer.response === 0 && allowed() && owner === window() && !owner.isDestroyed() &&
        before.activeThreadId === current.activeThreadId && before.workspacePath === current.workspacePath &&
        (!before.webResearch.enabled || current.webResearch.enabled);
    },
    acquire: async (source, directory, cancel, consent, format) => {
      const label = format === "video" ? "vídeo" : "áudio";
      const owner = window();
      if (!owner || importing) throw Error("Abra a biblioteca e aguarde a importação atual.");
      const before = store.mediaPolicy();
      const permitted = () => {
        const current = store.mediaPolicy();
        return (!consent || consent.active) && !owner.isDestroyed() && owner === window() && allowed() &&
          current.activeThreadId === before.activeThreadId && current.workspacePath === before.workspacePath &&
          (!before.webResearch.enabled || current.webResearch.enabled);
      };
      const signal = AbortSignal.any([cancel, AbortSignal.timeout(300_000), ...(consent ? [consent.signal] : [])]);
      const watch = setInterval(() => { if (!permitted()) library.cancelAcquisition(); }, 250);
      const progress = (value: string) => {
        if (permitted()) {
          consent?.external?.progress(value);
          owner.webContents.send("home:progress", value);
        }
      };
      try {
        if (!permitted() || signal.aborted) throw Error("Download indisponível.");
        const ask = () => dialog.showMessageBox(owner, {
          type:"question", title:format === "video" ? "Vídeo autorizado" : "Áudio autorizado", message:"Baixar uma cópia de " + label + " para a Home?",
          detail: [consent?.external?.application, ...[source.title,source.artist].map(v=>v?.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gi," ")),sourceURL(source.id),"",
            "O yt-dlp acessará o YouTube sem login e salvará o " + label + " nesta instalação.",
            ...(consent && !consent.external ? ["O limite inclui esta cópia. O lote autoriza os próximos downloads de " + label + " do agente sem nova revisão. Revogue na Biblioteca."] : [])].join("\n"),
          checkboxLabel:consent && !consent.external ? "Tenho direito de baixar e guardar todos os " + label + "s que estou autorizando" :
            "Tenho direito de baixar e guardar este " + label, checkboxChecked:false,
          buttons:mediaButtons(format, !!consent && !consent.external), cancelId:1, defaultId:1, noLink:true, signal,
        });
        if (consent) await consent.authorize(format, ask, () => !signal.aborted && permitted());
        else requireAudioConsent(await ask(), format);
        signal.throwIfAborted();
        if (!permitted()) throw Error("O acesso mudou. Download cancelado.");
        await downloadMedia(source.id,directory,signal,progress,format);
        if (!permitted()) throw Error("O acesso mudou. Download cancelado.");
      } catch (error) {
        if (signal.aborted) throw Error(cancel.aborted || consent?.signal.aborted ? "Download cancelado." : "Tempo limite do download excedido.");
        throw error;
      } finally { clearInterval(watch); }
    },
    search: async (query, consent) => {
      const owner = window();
      if (!owner) throw Error("Abra a janela do Companion para pesquisar.");
      const before = store.mediaPolicy();
      return browser.search(owner, query, () => {
        const current = store.mediaPolicy();
        return current.activeThreadId === before.activeThreadId && current.workspacePath === before.workspacePath &&
          (!before.webResearch.enabled || current.webResearch.enabled) && allowed() && (!consent || consent.active);
      }, consent);
    },
  });
  const pending = new Map<string, AcknowledgementWindow>();
  const send = (q: Queue) =>
    new Promise<boolean>((resolve) => {
      const id = randomUUID();
      const owner = window();
      if (!owner || owner.isDestroyed()) return resolve(false);
      const target = owner.webContents;
      const request = new AcknowledgementWindow(q.playing, (ok) => {
        pending.delete(id);
        resolve(ok);
        // A start may still be buffering after the writer has given up.
        // Notify only the original recipient, before dispatching its successor.
        if (!ok && q.playing && !target.isDestroyed()) {
          try { target.send("home:control-cancelled", id); }
          catch { /* The original frame may have closed during the timeout. */ }
        }
      });
      library.identifyControl(q, id);
      pending.set(id, request);
      try { target.send("home:control", id, q); }
      catch { request.finish(false); }
    });
  function changed() {
    window()?.webContents.send("home:changed");
    deck.refresh();
  }
  const deck = playerWindow(window, library, send, changed);
  const invoke = async (
    tool: MediaTool,
    input: unknown,
    id: string,
    manual: boolean,
    consent?: RunMediaConsent,
    naturalAdvance = false,
  ): Promise<MediaReply> => {
    const track = tool === "media_acquire" && !downloading;
    if (track) {
      downloading = true;
      window()?.webContents.send("home:transfer", true);
    }
    let result: MediaReply;
    try {
      result = await library.invoke(tool, input, id, manual, send, consent, naturalAdvance);
    } finally {
      if (track) {
        downloading = false;
        window()?.webContents.send("home:transfer", false);
      }
    }
    if (
      !["media_search", "media_get"].includes(tool) &&
      !["list", "get", "state"].includes((input as { action: string }).action)
    )
      changed();
    return result;
  };
  const mediaHost: NonNullable<typeof runtime.mediaHost> = async (payload, id, consent) => {
    const p = payload as { tool: MediaTool; input: unknown };
    try {
      return await invoke(p.tool, p.input, id, false, consent);
    } catch (e) {
      return { ok: false, ...(e instanceof BrowserBusyError ? { code: "busy_before_dispatch" as const } :
          e instanceof TransientReadError ? { code: "transient_read" as const } :
          e instanceof MissingInputError ? {code:"invalid_input" as const, recovery:"refresh_inputs" as const} :
          e instanceof ConsentDeclined ? {code:"cancelled" as const} :
          e instanceof AcquisitionError ? {code:e.code,
            ...(p.tool === "media_acquire" && consent?.canSkipTarget(e.code, (p.input as {format?:"audio"|"video"}).format)
              ? {recovery:"skip_target" as const}
              : ["transport","unavailable","limit","dependency","conversion"].includes(e.code)
              ? {recovery:"inspect_only" as const} : {})} : {}),
        error: e instanceof Error ? e.message : "Falha no catálogo." };
    }
  };
  const apps=new ApplicationMediaHost({
    root, catalog:library,
    identify:(ticket,audience)=>runtime.identifyMediaApp(ticket,audience),
    invoke:(tool,input,id,consent)=>invoke(tool,input,id,false,consent),
    policy:()=>({enabled:store.mediaPolicy().webResearch.enabled,allowed:allowed(),online:!!window()&&!window()!.isDestroyed()}),
    ready:async()=>!(await inspectAudio()).videoBlocked,
    ask:async(prompt,signal)=>{
      const owner=window();
      if(!owner || owner.isDestroyed())return false;
      const result=await dialog.showMessageBox(owner,{
        type:"question",title:"Mídia · Acesso de aplicativo",message:prompt.message,detail:prompt.detail,
        buttons:[prompt.confirm,"Cancelar"],defaultId:1,cancelId:1,noLink:true,signal
      });
      return result.response===0 && owner===window()&&!owner.isDestroyed()&&!signal.aborted;
    }
  });
  protocol.handle("companion-media", async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== "local" || !/^\/[a-f0-9]{64}$/.test(url.pathname)) throw Error();
      return await library.stream(url.pathname.slice(1), request);
    } catch {
      return new Response(null, { status: 404 });
    }
  });
  ipcMain.handle("home:request", async (event, operation: string, args: Record<string, any> = {}) => {
    const win = window();
    const valid = () =>
      win &&
      !win.isDestroyed() &&
      event.sender === win.webContents &&
      event.senderFrame === event.sender.mainFrame;
    if (!valid()) throw Error("Janela não autorizada.");
    // Playback ticks have no workspace data. Avoid cloning the entire conversation
    // store on every timeupdate or while dragging the volume slider.
    if (operation === "meter") return deck.time(args);
    const ws = store.mediaPolicy().workspacePath;
    const fresh = () => {
      if (!valid() || ws !== store.mediaPolicy().workspacePath) throw Error("O workspace mudou.");
    };
    const id = String(args.id ?? "");
    switch (operation) {
      case "application-permissions": {
        const owner=window();
        if (!owner) return;
        const list=apps.permissions();
        if(!list.length) {
          await dialog.showMessageBox(owner,{message:"Nenhum aplicativo com acesso à mídia.",buttons:["Fechar"]});
          return;
        }
        const labels:Record<string,string>={
          library:"Pesquisar biblioteca",youtube:"Busca no YouTube",acquire:"Solicitar cópia",read:"Ler vídeo"
        };
        const limit=4;
        let page=0;
        while(true) {
          const subset=list.slice(page*limit,(page+1)*limit);
          const controls=["Fechar","Revogar todos",...(page>0?["Anterior"]:[]),
            ...((page+1)*limit<list.length?["Próxima"]:[])];
          const choice=await dialog.showMessageBox(owner,{
            title:"Mídia · Aplicativos",message:"Qual acesso deseja revisar?",
            detail:subset.map((grant,i)=>{
              const [scope = "", id] = grant.scope.split(":");
              const video=id?library.applicationItem(id):undefined;
              const label=video?.title.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gi," ").slice(0,60);
              return [i+1,grant.profile,grant.project,labels[scope] ?? "Acesso à mídia",label,id?.slice(0,12),grant.app.slice(0,12)].filter(Boolean).join(" · ");
            }).join("\n"),
            buttons:[...controls,...subset.map((_,i)=>"Revogar "+(i+1))],defaultId:0,cancelId:0,noLink:true
          });
          fresh();
          if(choice.response===0)return;
          if(choice.response===1){
            for(const grant of list)apps.revoke(grant.app,grant.scope);
            return;
          }
          if(controls[choice.response]==="Anterior"){page--;continue}
          if(controls[choice.response]==="Próxima"){page++;continue}
          const grant=subset[choice.response-controls.length];
          if(grant)apps.revoke(grant.app,grant.scope);
          break;
        }
        return;
      }
      case "permissions":
        return grants();
      case "revoke-permissions":
        permissions?.revoke();
        return;
      case "audio-check": {
        const local = await inspectAudio();
        fresh();
        return local;
      }
      case "audio-update-check": {
        if (process.platform !== "darwin") throw Error("Atualize o aplicativo pelo Flatpak.");
        const local = await inspectAudio();
        fresh();
        const stable = await checkHomebrew(store.mediaPolicy().webResearch.allowedDomains);
        fresh();
        return { ...local, stable, update: local.version && releaseNumber(local.version)! < releaseNumber(stable)! };
      }
      case "detach":
        return deck.open();
      case "control-progress":
        pending.get(id)?.progress(args.phase);
        return;
      case "control-status":
        return library.confirmsControl(id);
      case "control-result": {
        // Unblock the writer before waiting for its commit. The renderer may
        // have started an effect that must stop if the transaction rolls back.
        const control = pending.get(id);
        if (!control?.finish(args.ok === true)) return false;
        return library.confirmsControl(id);
      }
      case "position": {
        if (library.recordPosition(id, args.position, args.revision, args.stopped === true, args.ended === true, args.seek === true))
          changed();
        return;
      }
      case "clear-queue": {
        const q = library.queue();
        if (q.playing && !(await send({ ...q, playing: false }))) throw Error("Aguarde o player.");
        if (library.queue().revision !== q.revision) throw Error("A fila mudou.");
        library.persist({ ids: [], revision: q.revision + 1, position: 0, index: 0, playing: false });
        changed();
        return;
      }
      case "profile": {
        const page = await runtime.personalMemory(homeQuery.parse(args));
        fresh();
        return page;
      }
      case "edit": {
        const edit = homeEdit.parse(args);
        if (edit.action === "delete") {
          const answer = await dialog.showMessageBox(win!, {
            message: "Apagar esta lembrança pessoal?",
            buttons: ["Cancelar", "Apagar"],
            cancelId: 0,
          });
          if (answer.response !== 1) return;
        }
        fresh();
        return runtime.editPersonalMemory(edit);
      }
      case "cancel-import":
        if (downloading) permissions?.revoke();
        importing?.abort();
        library.cancelAcquisition();
        return;
      case "import": {
        if (importing || downloading) throw Error("Uma importação está em andamento.");
        const controller = (importing = new AbortController());
        try {
          const selected = await dialog.showOpenDialog(win!, {
            properties: args.folder ? ["openDirectory"] : id ? ["openFile"] : ["openFile", "multiSelections"],
          });
          if (selected.canceled) return;
          fresh();
          if (id)
            return await library.importLocal(
              selected.filePaths[0]!,
              "link",
              controller.signal,
              undefined,
              id,
            );
          return await library.importSelection(
            selected.filePaths,
            args.link ? "link" : "copy",
            controller.signal,
            (text) => win?.webContents.send("home:progress", text),
          );
        } finally {
          importing = undefined;
          changed();
        }
      }
      case "remove": {
        const erase = args.erase === true;
        const answer = await dialog.showMessageBox(win!, {
          message: erase ? "Apagar a cópia da Home e remover do catálogo?" : "Remover do catálogo?",
          detail: "O arquivo original será preservado.",
          buttons: ["Cancelar", "Remover"],
          cancelId: 0,
        });
        if (answer.response === 1) {
          fresh();
          await library.remove(id, erase);
          changed();
        }
        return;
      }
      case "external": {
        if (!allowed() || !/^yt-[\w-]{11}$/.test(id)) throw Error("Vídeo indisponível ou domínio não permitido.");
        if (!store.mediaPolicy().webResearch.enabled) {
          const consent = await dialog.showMessageBox(win!, {
            message: "Abrir este link no navegador externo?",
            detail: "www.youtube.com · Somente este vídeo. A pesquisa Web continuará desligada.",
            buttons: ["Abrir link", "Cancelar"], cancelId: 1, defaultId: 1,
          });
          if (consent.response !== 0) return;
          fresh();
          if (!allowed()) throw Error("Domínio não permitido.");
        }
        return shell.openExternal("https://www.youtube.com/watch?v=" + id.slice(3));
      }
      case "tool": {
        const naturalAdvance = args.naturalAdvance === true && args.tool === "media_player" &&
          args.input?.action === "next" && args.input.expectedRevision === library.queue().revision &&
          args.id === library.queue().ids[library.queue().index];
        const result = await invoke(args.tool, args.input, randomUUID(), true, undefined, naturalAdvance);
        fresh();
        return result;
      }
      default:
        throw Error("Pedido inválido.");
    }
  });
  await store.initializeHome(home, binding.pending);
  runtime.activateHome(secret, mediaHost);
  return {
    home, apps,
    async guide(itemId:string){
      const owner=window(),initial=store.mediaPolicy(),item=library.applicationItem(itemId);
      if(!owner || initial.workspacePath!==home || item?.type!=="video" || item.mode!=="copy")
        throw Error("Abra um vídeo local autorizado na Home.");
      const original=await library.applicationVideo(itemId);
      try{
        if(original.size>128*1024*1024)throw Error("Selecione um guia de até 128 MiB.");
        const ask=await dialog.showMessageBox(owner,{type:"question",message:"Levar esta referência para Artefatos?",
          detail:item.title+" · cópia local para seleção de trecho. O uso do movimento será confirmado separadamente.",
          defaultId:0,cancelId:0,buttons:["Cancelar","Copiar referência"]});
        const current=store.mediaPolicy();
        if(ask.response!==1||window()!==owner||current.workspacePath!==home||current.activeThreadId!==initial.activeThreadId)return;
        const bytes=await original.file.readFile();
        const next=await library.applicationVideo(itemId);
        try{
          if(next.version!==original.version || bytes.length!==next.size || store.mediaPolicy().workspacePath!==home)throw Error("A referência mudou.");
          return {title:item.title.slice(0,180),kind:"video" as const,bytes,origin:{id:itemId,version:next.version}};
        }finally{await next.file.close()}
      }finally{await original.file.close()}
    },
    check,
    cancelSearch() { apps.reset(); permissions?.revoke(); library.cancelAcquisition(); browser.cancel(); library.clearSearch(); },
    resetPlayer() {
      permissions?.close();
      library.cancelAcquisition();
      browser.cancel();
      library.clearSearch();
      deck.close();
      const q = library.queue();
      if (q.playing) library.persist({ ...q, playing: false, revision: q.revision + 1 });
      for (const request of pending.values()) request.finish(false);
    },
  };
}
