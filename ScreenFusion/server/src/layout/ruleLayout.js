import { config } from '../config.js';
import { bezelComp } from './bezelComp.js';

export const SLOT_ORDER = ['1','2','3','4'];  // left to right, top to bottom

/** Devices with a slot go by slot; the rest keep join order after them. */
export function orderBySlot(devices) {
  const rank = (d) => (SLOT_ORDER.indexOf(d.slot) === -1 ? 99 : SLOT_ORDER.indexOf(d.slot));
  return devices.map((d, i) => ({ d, i })).sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i).map((x) => x.d);
}

export function ruleLayout(devices) {
  return bezelComp(orderBySlot(devices), config.bezelDp);
}
