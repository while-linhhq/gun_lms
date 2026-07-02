import { contextBridge, ipcRenderer } from 'electron';

// Generic invoke bridge: renderer calls window.api.invoke('channel', ...args)
const api = {
  invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
};

contextBridge.exposeInMainWorld('api', api);

export type Api = typeof api;
