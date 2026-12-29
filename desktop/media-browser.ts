import { mediaButtons, type RunMediaConsent } from "./media-consent";
import { BrowserWindow, dialog, session } from "electron";
import { transientNavigationFailure, navigationFailure, readResults, references, resultsURL, searchResource, type VideoReference } from "./youtube-results";

export class TransientReadError extends Error {}
export class BrowserBusyError extends Error {}

// Separate from tabs with a login or form control. Only the host can grant additional searches in the same run.
export class MediaBrowser {
  private pending?: AbortController;
  cancel() { this.pending?.abort(); }

  async search(owner: BrowserWindow, query: string, permitted: () => boolean, consent?: RunMediaConsent): Promise<VideoReference[]> {
    if (this.pending) throw new BrowserBusyError("Já há uma pesquisa do YouTube em andamento.");
    const target = resultsURL(query);
    const controller = new AbortController();
    this.pending = controller;
    const signal = consent ? AbortSignal.any([controller.signal, consent.signal]) : controller.signal;
    let view: BrowserWindow | undefined;
    let timer: NodeJS.Timeout | undefined;
    const active = () => {
      if (signal.aborted || owner.isDestroyed() || !permitted())
        throw Error("Pesquisa do YouTube interrompida.");
    };
    try {
      active();
      const ask = () => dialog.showMessageBox(owner, {
        type: "question", title: "Biblioteca de mídia",
        message: "Pesquisar no YouTube pelo navegador?",
        detail: "Enviar para www.youtube.com a consulta abaixo?\n\n" + query +
          "\n\nO Companion lerá títulos, canais e links públicos em uma janela isolada." +
          (consent ? " O limite inclui esta busca. As próximas consultas do agente irão ao YouTube sem nova confirmação. Downloads exigem autorização separada." : ""),
        buttons: mediaButtons("search", !!consent), cancelId: 1, defaultId: 1, noLink: true, signal,
      });
      if (consent?.external) {
        // Only the Mac broker creates an external session, after the native
        // per-application grant. A disabled policy aborts this session.
        active();
      } else if (consent) await consent.authorize("search", ask, () => !signal.aborted && !owner.isDestroyed() && permitted());
      else if ((await ask()).response !== 0) throw Error("Pesquisa no YouTube cancelada.");
      active();
      const isolated = session.fromPartition("companion-public-video-search", {cache:false});
      await isolated.clearStorageData();
      active();
      isolated.setPermissionRequestHandler((_web, _name, reply) => reply(false));
      isolated.setPermissionCheckHandler(() => false);
      isolated.webRequest.onBeforeRequest((request, reply) => {
        reply({ cancel: signal.aborted || !permitted() ||
          !searchResource(request.url, request.resourceType, target) });
      });
      const prevent = (event: Electron.Event) => event.preventDefault();
      isolated.on("will-download", prevent);
      try {
        view = new BrowserWindow({
          parent: owner, title: "Pesquisa no YouTube", width: 920, height: 660,
          autoHideMenuBar: true, show: true,
          webPreferences: { session: isolated, sandbox: true, contextIsolation: true,
            nodeIntegration: false, webSecurity: true, autoplayPolicy: "user-gesture-required" },
        });
        const contents = view.webContents;
        contents.setAudioMuted(true);
        contents.setWindowOpenHandler(() => ({action: "deny"}));
        contents.on("will-navigate", prevent);
        contents.on("will-redirect", prevent);
        contents.on("page-title-updated", prevent);
        view.on("closed", () => controller.abort());
        const stopped = new Promise<never>((_, reject) => {
          signal.addEventListener("abort", () => reject(Error("Pesquisa do YouTube interrompida.")), {once:true});
          timer = setTimeout(() => reject(new TransientReadError("O YouTube não mostrou resultados a tempo. Confira a conexão ou restrições de acesso.")), 20000);
        });
        const collect = async () => {
          try {
            await contents.loadURL(target);
          } catch (error) {
            active();
            const detail = "Não foi possível abrir a busca do YouTube. " + navigationFailure(error);
            if (transientNavigationFailure(error)) throw new TransientReadError(detail);
            throw Error(detail);
          }
          for (let i = 0; ; i++) {
            active();
            if (contents.isDestroyed() || contents.getURL() !== target)
              throw Error("A página da pesquisa mudou. Nenhum resultado foi coletado.");
            const page = await contents.executeJavaScriptInIsolatedWorld(999, [{code: readResults}]);
            active();
            if (contents.getURL() !== target || page.blocked)
              throw Error("O YouTube solicitou uma confirmação. Nenhum resultado foi coletado.");
            const found = references(page.rows);
            if (found.length >= 10 || (i >= 4 && found.length) || page.empty) return found;
            await new Promise(resolve => setTimeout(resolve, 350));
          }
        };
        return await Promise.race([stopped, collect()]);
      } finally {
        controller.abort();
        if (view && !view.isDestroyed()) view.destroy();
        isolated.removeListener("will-download", prevent);
        // Keep the partition closed to late requests until the next explicit grant.
        isolated.webRequest.onBeforeRequest((_request, reply) => reply({cancel:true}));
        await isolated.clearStorageData();
      }
    } finally {
      clearTimeout(timer);
      this.pending = undefined;
    }
  }
}
