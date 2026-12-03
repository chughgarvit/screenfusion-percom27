import { config } from '../config.js';
import { send, MSG } from './messages.js';

class Hub {
  constructor() {
    this.devices = new Map(); // id -> device (insertion order = master priority)
    this.reset();
  }

  reset() {
    this.state = { source: null, layout: null, playing: false, startAt: 0, startPos: 0, waiting: false, latencyComp: {} };
    this.mode = { ...config.mode };
  }

  /** Returns the device, or null when the room is full. Re-joining with the same id keeps the slot. */
  add(ws, { deviceId, name, screen }) {
    const existing = this.devices.get(deviceId);
    if (!existing && this.devices.size >= config.maxDevices) return null;
    if (existing) {
      this.devices.delete(deviceId);
      existing.ws.close();
    }
    const device = {
      id: deviceId,
      name: name || `Phone ${this.devices.size + 1}`,
      ws,
      slot: existing?.slot ?? null,
      screen: screen || { width: 360, height: 640 },
      sensors: {},
      buffer: { ready: false, low: false },
    };
    this.devices.set(deviceId, device);
    return device;
  }

  remove(id) {
    this.devices.delete(id);
    if (this.devices.size === 0) this.reset();
    this.broadcastDevices();
  }

  master() {
    return this.devices.values().next().value ?? null;
  }

  isMaster(id) {
    return this.master()?.id === id;
  }

  list() {
    const m = this.master();
    return [...this.devices.values()].map((d) => ({
      id: d.id, name: d.name, slot: d.slot, screen: d.screen,
      sensors: d.sensors, buffer: d.buffer, isMaster: d.id === m?.id,
    }));
  }

  broadcast(type, payload = {}) {
    for (const d of this.devices.values()) send(d.ws, type, payload);
  }

  broadcastDevices() {
    this.broadcast(MSG.DEVICES, { devices: this.list() });
  }

  allReady() {
    return this.devices.size > 0 && [...this.devices.values()].every((d) => d.buffer.ready && !d.buffer.low);
  }

  anyLow() {
    return [...this.devices.values()].some((d) => d.buffer.low);
  }
}

export const hub = new Hub();
