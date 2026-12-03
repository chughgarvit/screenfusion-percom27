import { useSyncExternalStore } from 'react';

let state = {
  screen: 'join',        // join | lobby | layout | source | player
  serverUrl: '',
  connected: false,
  error: null,
  deviceId: null,
  maxDevices: 3,
  isMaster: false,
  devices: [],
  layout: null,
  source: null,
  allReady: false,
  buffering: false,
  playing: false,
  clock: { offset: 0, rtt: null, good: false },
  mode: { drift: 'proportional', schedule: true, latencyComp: true }, // set by the server
  latency: { acoustic: null, self: null },
  acoustic: null,        // last acoustic calibration status / result
};
const listeners = new Set();

export const getState = () => state;

export function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useStore(selector = (s) => s) {
  return selector(useSyncExternalStore(subscribe, getState));
}