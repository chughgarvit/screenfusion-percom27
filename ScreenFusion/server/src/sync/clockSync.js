/** The server is the reference clock. Clients compute offset/RTT from this reply. */
export function handlePing(msg, now = Date.now()) {
  return { id: msg.id, tc: msg.tc, ts: now };
}
