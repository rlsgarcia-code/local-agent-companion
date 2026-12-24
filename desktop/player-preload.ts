import { contextBridge, ipcRenderer } from "electron";

// This window cannot request a file, inspect a workspace or call a tool.
contextBridge.exposeInMainWorld("deck", {
  command: (name: string, revision: number, value?: number) =>
    ipcRenderer.invoke("deck:command", name, revision, value),
  onState: (fn: (state: unknown) => void) => {
    ipcRenderer.on("deck:state", (_, state) => fn(state));
  },
  onTime: (fn: (state: unknown) => void) => {
    ipcRenderer.on("deck:time", (_, state) => fn(state));
  },
});
