import React from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { useStore, setState } from '../state/store';
import { send, getDeviceId } from '../services/socket';
import { SLOTS } from '../utils/constants';

export default function LayoutScreen() {
  const devices = useStore((s) => s.devices);
  const layout = useStore((s) => s.layout);
  const isMaster = useStore((s) => s.isMaster);
  const me = devices.find((d) => d.id === getDeviceId());

  return (
    <View style={styles.box}>
      <Text style={styles.h1}>Where is this phone?</Text>
      <View style={styles.row}>
        {SLOTS.map((slot) => (
          <Button key={slot} title={(me?.slot === slot ? '> ' : '') + slot} onPress={() => send('set_slot', { slot })} />
        ))}
      </View>

      {isMaster ? (
        <>
          <Text style={styles.hint}>If every phone has a slot, that order is used. Otherwise the AI suggests one.</Text>
          <Button title="Build layout" onPress={() => send('layout_request')} />
          {layout ? (
            <Text style={styles.info}>
              Layout by {layout.source}: {layout.tiles.length} tiles, {Math.round(layout.virtualWidth)}x{Math.round(layout.virtualHeight)} dp
            </Text>
          ) : null}
          <Button title="Next: choose video" onPress={() => setState({ screen: 'source' })} disabled={!layout} />
        </>
      ) : (
        <Text style={styles.hint}>Waiting for the master to pick a video...</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, padding: 24, backgroundColor: '#12121a', gap: 12 },
  h1: { color: '#fff', fontSize: 22, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-around' },
  hint: { color: '#9aa' },
  info: { color: '#6f6' },
});
