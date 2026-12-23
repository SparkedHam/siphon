import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { EVENT_CHANNELS, type SiphonApi, type SiphonEvents } from '../shared/ipc';

const CHANNELS = new Set<string>(EVENT_CHANNELS);

const call =
  (name: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(`siphon:${name}`, ...args);

const api: SiphonApi = {
  getInitial: call('getInitial'),
  probe: call('probe'),
  cancelProbe: call('cancelProbe'),
  addJobs: call('addJobs'),
  jobAction: call('jobAction'),
  queueAction: call('queueAction'),
  getLog: call('getLog'),
  updateSettings: call('updateSettings'),
  savePreset: call('savePreset'),
  deletePreset: call('deletePreset'),
  removeHistory: call('removeHistory'),
  clearHistory: call('clearHistory'),
  chooseFolder: call('chooseFolder'),
  chooseFile: call('chooseFile'),
  openPath: call('openPath'),
  showInFolder: call('showInFolder'),
  openExternal: call('openExternal'),
  filesExist: call('filesExist'),
  readClipboard: call('readClipboard'),
  copyText: call('copyText'),
  refreshBinaries: call('refreshBinaries'),
  installTool: call('installTool'),
  updateYtDlp: call('updateYtDlp'),
  on<K extends keyof SiphonEvents>(channel: K, listener: (payload: SiphonEvents[K]) => void) {
    if (!CHANNELS.has(channel)) throw new Error(`Unknown channel: ${channel}`);
    const handler = (_event: IpcRendererEvent, payload: SiphonEvents[K]) => listener(payload);
    ipcRenderer.on(`siphon:${channel}`, handler);
    return () => {
      ipcRenderer.removeListener(`siphon:${channel}`, handler);
    };
  },
};

contextBridge.exposeInMainWorld('siphon', api);
