import { Dimensions } from 'react-native';
import { setState } from '../state/store';

let ws = null;
let url = '';
let retry = 0;
let closedByUser = false;
const handlers = new Map();
const deviceId = 'd' + Math.random().toString(36).slice(2, 9);
const name = 'Phone ' + deviceId.slice(-3);

export const getDeviceId = () => deviceId;

export function on(type, fn) {
  const set = handlers.get(type) ?? new Set();
  set.add(fn);
  handlers.set(type, set);
  return () => set.delete(fn);
}

export function send(type, payload = {}) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type, ...payload }));
}

function open() {
  ws = new WebSocket(url);
  ws.onopen = () => {
    retry = 0;
    const { width, height } = Dimensions.get('window');
    send('join', { deviceId, name, screen: { width, height } });
    setState({ connected: true, error: null });
  };
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    handlers.get(m.type)?.forEach((fn) => fn(m));
  };
  ws.onclose = () => {
    setState({ connected: false });
    if (!closedByUser && retry < 5) setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
  };
  ws.onerror = () => setState({ error: 'Cannot reach server' });
}

export function connect(serverUrl) {
  closedByUser = false;
  url = serverUrl.replace(/^http/, 'ws');
  open();
}

export function disconnect() {
  closedByUser = true;
  ws?.close();
}
