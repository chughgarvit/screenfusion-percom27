import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { useStore } from '../state/store';

export default function SyncStatusBadge() {
  const clock = useStore((s) => s.clock);
  const buffering = useStore((s) => s.buffering);
  const text = buffering
    ? 'Buffering...'
    : clock.rtt == null ? 'Syncing clock...' : `RTT ${Math.round(clock.rtt)} ms ${clock.good ? '(good)' : '(weak)'}`;
  return <Text style={[styles.badge, { color: clock.good && !buffering ? '#6f6' : '#fc6' }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  badge: { fontSize: 12, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
});
