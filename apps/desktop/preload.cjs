"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("scode", Object.freeze({
  state: () => ipcRenderer.invoke("scode:state"),
  pickWorkspace: () => ipcRenderer.invoke("scode:workspace"),
  pickAttachments: () => ipcRenderer.invoke("scode:attachments"),
  events: (id) => ipcRenderer.invoke("scode:events", id),
  checkpoints: (id) => ipcRenderer.invoke("scode:checkpoints", id),
  restore: (request) => ipcRenderer.invoke("scode:restore", request),
  fork: (id) => ipcRenderer.invoke("scode:fork", id),
  preview: (id) => ipcRenderer.invoke("scode:preview", id),
  submit: (request) => ipcRenderer.invoke("scode:submit", request),
  cancel: () => ipcRenderer.invoke("scode:cancel"),
  resumeBrowser: () => ipcRenderer.invoke("scode:browser-resume"),
  onEvent(callback) {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on("scode:event", handler);
    return () => ipcRenderer.removeListener("scode:event", handler);
  },
}));
