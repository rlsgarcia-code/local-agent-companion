import { BrowserWindow, ipcMain, screen } from "electron";
import * as path from "node:path";
import type { MediaLibrary, Queue } from "./media-library";

const width = 416;
const height = 220;
const listHeight = 183;
const compactHeight = 44;

export function playerWindow(
  owner: () => BrowserWindow | undefined,
  library: MediaLibrary,
  send: (q: Queue) => Promise<boolean>,
  changed: () => void,
) {
  let win: BrowserWindow | undefined;
  let compact = false,
    expanded = false,
    pinned = false;
  let lastPosition: [number, number] | undefined;
  const notify = (action: string, value?: number, revision?: number) => {
    const target = owner();
    if (target && !target.isDestroyed()) target.webContents.send("home:deck", { action, value, revision });
  };
  function refresh() {
    if (!win || win.isDestroyed()) return;
    win.webContents.send("deck:state", { ...library.playerView(), pinned, compact, expanded });
    notify("observe", 1);
  }
  function resize() {
    if (!win) return;
    const size = compact ? compactHeight : height + (expanded ? listHeight : 0);
    const { x, y } = win.getBounds();
    const area = screen.getDisplayMatching(win.getBounds()).workArea;
    win.setBounds({ width, height: size, x, y: Math.max(area.y, Math.min(y, area.y + area.height - size)) });
    refresh();
  }
  ipcMain.handle("deck:command", async (event, name: string, revision: number, value?: number) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== event.sender.mainFrame)
      throw Error("Janela inválida.");
    switch (name) {
      case "close":
        win.close();
        return;
      case "compact":
        compact = !compact;
        resize();
        return;
      case "list":
        expanded = !expanded;
        compact = false;
        resize();
        return;
      case "pin":
        pinned = !pinned;
        win.setAlwaysOnTop(pinned);
        refresh();
        return;
      case "library": {
        const main = owner();
        if (main?.isMinimized()) main.restore();
        main?.show();
        notify("library");
        return;
      }
    }
    const q = library.queue();
    if (q.revision !== revision) {
      refresh();
      throw Error("A fila mudou.");
    }
    if (name === "volume" || name === "seek" || name === "loop") {
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > (name === "seek" ? Number.MAX_SAFE_INTEGER : 1)
      )
        throw Error("Valor inválido.");
      notify(name, value, q.revision);
      return;
    }
    if (name === "select" || name === "stop" || name === "play" || name === "pause") {
      await library.transport(name, q.revision, value, send);
      changed();
      return;
    }
    throw Error("Comando inválido.");
  });
  return {
    open() {
      if (win) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        return;
      }
      const rect = owner()!.getBounds();
      const area = screen.getDisplayMatching(rect).workArea;
      const [left, top] = lastPosition ?? [rect.x + rect.width - width - 30, rect.y + 80];
      const instance = (win = new BrowserWindow({
        title: "Companion Player",
        width,
        height,
        x: Math.max(area.x, Math.min(left, area.x + area.width - width)),
        y: Math.max(area.y, Math.min(top, area.y + area.height - height)),
        frame: false,
        show: false,
        resizable: false,
        maximizable: false,
        fullscreenable: false,
        alwaysOnTop: pinned,
        autoHideMenuBar: true,
        backgroundColor: "#363943",
        webPreferences: {
          preload: path.join(__dirname, "player-preload.cjs"),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      }));
      instance.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      instance.webContents.on("will-navigate", (e) => e.preventDefault());
      instance.webContents.on("did-finish-load", () => {
        if (win === instance) {
          resize();
          instance.show();
        }
      });
      instance.on("close", () => {
        const [x, y] = instance.getPosition();
        if (x !== undefined && y !== undefined) lastPosition = [x, y];
      });
      instance.on("closed", () => {
        if (win === instance) {
          win = undefined;
          notify("observe", 0);
        }
      });
      instance.webContents.on("render-process-gone", () => {
        if (!instance.isDestroyed()) instance.destroy();
      });
      return instance.loadFile(path.join(__dirname, "renderer", "player.html"));
    },
    refresh,
    time(data: Record<string, unknown>) {
      if (!win || win.isDestroyed()) return;
      const { position, duration, volume, loop, revision } = data;
      if ([position, duration, volume, revision].every(Number.isFinite))
        win.webContents.send("deck:time", { position, duration, volume, loop: loop === true, revision });
    },
    close() {
      win?.destroy();
    },
  };
}
