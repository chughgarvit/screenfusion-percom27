import { config } from '../config.js';
import { log } from '../utils/logger.js';
import { bezelComp } from './bezelComp.js';
import { ruleLayout } from './ruleLayout.js';
import { askOrder } from './llmClient.js';

export function isValidOrder(order, devices) {
  if (!Array.isArray(order) || order.length !== devices.length) return false;
  const ids = new Set(devices.map((d) => d.id));
  return new Set(order).size === order.length && order.every((id) => ids.has(id));
}

/** Manual slots win. Otherwise ask the LLM; on any problem fall back to rules. */
export async function assignTiles(devices) {
  const allManual = devices.length > 0 && devices.every((d) => d.slot);
  if (!allManual && devices.length > 1) {
    try {
      const order = await askOrder(devices);
      if (isValidOrder(order, devices)) {
        const ordered = order.map((id) => devices.find((d) => d.id === id));
        return { ...bezelComp(ordered, config.bezelDp), source: 'llm' };
      }
    } catch (e) {
      log.warn('LLM layout failed, using rules:', e.message);
    }
  }
  return { ...ruleLayout(devices), source: 'rules' };
}
