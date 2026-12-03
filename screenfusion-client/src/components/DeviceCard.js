import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function DeviceCard({ device, isMe }) {
  const s = device.sensors || {};
  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {device.name}{isMe ? ' (you)' : ''}{device.isMaster ? '  MASTER' : ''}
      </Text>
      <Text style={styles.sub}>
        slot: {device.slot ?? '-'} | battery: {s.battery != null ? Math.round(s.battery * 100) + '%' : '-'} | rssi: {s.rssi ?? '-'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#1e1e2a', padding: 12, borderRadius: 10, marginVertical: 4 },
  title: { color: '#fff', fontWeight: '600' },
  sub: { color: '#9aa', marginTop: 2, fontSize: 12 },
});
