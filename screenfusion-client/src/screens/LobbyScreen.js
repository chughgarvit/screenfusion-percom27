import React from 'react';
import { View, Text, Button, ScrollView, StyleSheet } from 'react-native';
import { useStore, setState } from '../state/store';
import { getDeviceId } from '../services/socket';
import DeviceCard from '../components/DeviceCard';

export default function LobbyScreen() {
  const devices = useStore((s) => s.devices);
  const max = useStore((s) => s.maxDevices);
  const isMaster = useStore((s) => s.isMaster);

  return (
    <View style={styles.box}>
      <Text style={styles.h1}>Lobby ({devices.length}/{max})</Text>
      <ScrollView style={{ flex: 1 }}>
        {devices.map((d) => <DeviceCard key={d.id} device={d} isMe={d.id === getDeviceId()} />)}
      </ScrollView>
      <Text style={styles.hint}>{isMaster ? 'You are the master. Add phones, then continue.' : 'Waiting for the master...'}</Text>
      <Button title="Continue" onPress={() => setState({ screen: 'layout' })} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, padding: 24, backgroundColor: '#12121a' },
  h1: { color: '#fff', fontSize: 22, fontWeight: '700', marginBottom: 12 },
  hint: { color: '#9aa', marginVertical: 12 },
});
