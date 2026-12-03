import React from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { useStore, setState } from '../state/store';
import { send, getDeviceId } from '../services/socket';
import { SLOTS } from '../utils/constants';

function acousticText(a) {
  if (!a) return null;
  switch (a.stage) {
    case 'recording': return 'Listening... keep the room quiet for a few seconds.';
    case 'uploaded': return `Received ${a.got}/${a.n} recordings...`;
    case 'uploading': return 'Uploading recording...';
    case 'done': return `Arranged by sound. Start-up latencies: ${a.latencyMs?.map((x) => Math.round(x)).join(' / ')} ms`;
    case 'failed': return `Sound calibration failed: ${a.error}`;
    default: return null;
  }
}

export default function LayoutScreen() {
  const devices = useStore((s) => s.devices);
  const layout = useStore((s) => s.layout);
  const isMaster = useStore((s) => s.isMaster);
  const acoustic = useStore((s) => s.acoustic);
  const me = devices.find((d) => d.id === getDeviceId());
  const aText = acousticText(acoustic);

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
          <Text style={styles.hint}>Put this (master) phone at the LEFT end, then let the phones find each other by sound. Or tap the slots yourself.</Text>
          <Button title="Arrange by sound" onPress={() => send('acoustic_request')} />
          {acoustic?.stage === 'done' ? <Button title="Flip left/right" onPress={() => send('acoustic_flip')} /> : null}
          <Button title="Build layout from slots" onPress={() => send('layout_request')} />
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
      {aText ? <Text style={styles.status}>{aText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, padding: 24, backgroundColor: '#12121a', gap: 12 },
  h1: { color: '#fff', fontSize: 22, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-around' },
  hint: { color: '#9aa' },
  info: { color: '#6f6' },
  status: { color: '#fc6' },
});
