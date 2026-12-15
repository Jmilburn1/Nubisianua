// ============================================================
// FILE: preload.js
// What this file does: bridge between the app and tab pages.
// Exposes Albert's back-door listener for the GRACE tab,
// GRACE's disk storage, and the NVIDIA tab's storage + chat.
// ============================================================
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('graceBackdoor', {
  onPost: (fn) => ipcRenderer.on('grace-backdoor-post', (event, payload) => fn(payload)),
});

// GRACE's memory: chats live in a file in userData, so they
// survive tab closes and restarts (localStorage on file://
// pages does not reliably persist).
contextBridge.exposeInMainWorld('graceStore', {
  load: () => ipcRenderer.invoke('grace-load-chats'),
  save: (chats) => ipcRenderer.invoke('grace-save-chats', chats),
  loadPersonality: () => ipcRenderer.invoke('grace-load-personality'),
  savePersonality: (text) => ipcRenderer.invoke('grace-save-personality', text),
  loadVibe: () => ipcRenderer.invoke('grace-load-vibe'),
  saveVibe: (text) => ipcRenderer.invoke('grace-save-vibe', text),
  loadMemory: () => ipcRenderer.invoke('grace-load-memory'),
  saveMemory: (text) => ipcRenderer.invoke('grace-save-memory', text),
});

// NVIDIA's storage: chats and model choice live in files in
// userData. The API key is handled only in the main process —
// this page can save it and ask if one exists, never read it.
contextBridge.exposeInMainWorld('nvidiaStore', {
  loadChats: () => ipcRenderer.invoke('nvidia-load-chats'),
  saveChats: (chats) => ipcRenderer.invoke('nvidia-save-chats', chats),
  loadSettings: () => ipcRenderer.invoke('nvidia-load-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('nvidia-save-settings', settings),
  saveKey: (key) => ipcRenderer.invoke('nvidia-save-key', key),
  hasKey: () => ipcRenderer.invoke('nvidia-has-key'),
  clearKey: () => ipcRenderer.invoke('nvidia-clear-key'),
});

// NVIDIA chat: the page asks the main process to call
// NVIDIA's API; streamed chunks come back as events.
contextBridge.exposeInMainWorld('nvidiaChat', {
  start: (payload) => ipcRenderer.send('nvidia-chat-start', payload),
  onChunk: (fn) => ipcRenderer.on('nvidia-chat-chunk', (event, payload) => fn(payload)),
  onDone: (fn) => ipcRenderer.on('nvidia-chat-done', (event, payload) => fn(payload)),
  onError: (fn) => ipcRenderer.on('nvidia-chat-error', (event, payload) => fn(payload)),
});
