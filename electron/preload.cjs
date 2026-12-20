const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('oledDesktop', {
  autosave: (project) => ipcRenderer.invoke('project:autosave', project),
  loadAutosave: () => ipcRenderer.invoke('project:load-autosave'),
  listProjects: () => ipcRenderer.invoke('project:list'),
  saveAs: (project) => ipcRenderer.invoke('project:save-as', project)
});
