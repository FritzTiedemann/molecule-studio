'use strict';
// The only bridge between the page and the main process. Every name here maps to a handler in main.cjs.
const { contextBridge, ipcRenderer } = require('electron');

const commands = [
  'setLanguage',
  'uninstallInfo',
  'uninstallStart',
  'packAnalysis',
  'unpackAnalysis',
  'storageStatus',
  'storageClean',
  'aiStatus',
  'aiGlossary',
  'aiConfigure',
  'aiInstall',
  'aiCancelInstall',
  'aiRemove',
  'aiForgetKey',
  'aiTestConnection',
  'aiRun',
  'mlModels',
  'chem',
  'cancelJob',
  'open',
  'openPath',
  'takePendingOpen',
  'recentFiles',
  'save',
  'session',
  'setSession',
  'export',
  'print',
  'readChemical',
  'readSpectrum',
  'writeChemical',
  'octetService',
  'clipboardRead',
  'clipboardWrite',
  'history',
  'restoreHistory',
  'runtimeInfo',
  'reveal',
  'confirmClose',
  'closeDecision',
  'unsavedDecision',
  'updateStatus',
  'updateCheck',
  'updateSettings',
  'updateStart',
  'updateCancel',
  'updateInstall',
  'updateReveal',
  'updateApply',
  'updateDiscard',
  'updateLastResult',
  'mlStatus',
  'mlRemove',
  'helpOpen',
  'recentClear',
  'logError',
  'selfTest',
  'readMacromolecule',
  'onlineData',
  'proteinModel',
];

// The local worker and the optional assistant receive chemical data only: drawings' graphics and spectra stay here.
function chemistryData(value) {
  if (Array.isArray(value)) return value.map(chemistryData);
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value;
  const graph = Array.isArray(value.atoms) && Array.isArray(value.bonds);
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !graph || !['graphics', 'spectra'].includes(key))
      .map(([key, item]) => [key, chemistryData(item)]),
  );
}

contextBridge.exposeInMainWorld(
  'studio',
  Object.fromEntries(
    commands.map(name => [
      name,
      (...args) =>
        ipcRenderer.invoke('studio:' + name, ...(['chem', 'aiRun'].includes(name) ? args.map(chemistryData) : args)),
    ]),
  ),
);

/** Subscribes to a main-process event; returns a function that unsubscribes. */
const listen = (channel, callback) => {
  const listener = (_event, ...args) => callback(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('studioEvents', {
  onAiStatus: callback => listen('studio:aiStatus', callback),
  onClose: callback => listen('studio:closing', callback),
  onMenu: callback => listen('studio:menu', callback),
  onOpenRecent: callback => listen('studio:openRecent', callback),
  onUpdateProgress: callback => listen('studio:updateProgress', callback),
  onProteinModel: callback => listen('studio:proteinModel', callback),
});
