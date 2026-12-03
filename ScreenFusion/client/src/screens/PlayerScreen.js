import React, { useState } from 'react';
import { View, Text, Button, Pressable, StatusBar, StyleSheet, Dimensions } from 'react-native';
import { useStore } from '../state/store';
import { send, getDeviceId } from '../services/socket';
import { getPositionSec, shouldMute } from '../audio/audioSync';
import { AUDIO_MODE } from '../utils/constants';
import TileVideo from '../components/TileVideo';
import SyncStatusBadge from '../components/SyncStatusBadge';

export default function PlayerScreen() {
  const source = useStore((s) => s.source);
  const layout = useStore((s) => s.layout);
  const isMaster = useStore((s) => s.isMaster);
  const allReady = useStore((s) => s.allReady);
  const [showControls, setShowControls] = useState(true);

  const { width, height } = Dimensions.get('window');
  const myTile = layout?.tiles.find((t) => t.deviceId === getDeviceId()) ?? { width, height, offsetX: 0, offsetY: 0 };
  const canvas = layout ?? { virtualWidth: myTile.width, virtualHeight: myTile.height };

  return (
    <View style={styles.box}>
      <StatusBar hidden />
      <TileVideo uri={source.url} layout={canvas} tile={myTile} isMuted={shouldMute(isMaster, AUDIO_MODE)} />
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowControls((v) => !v)} />
      {showControls && (
        <View style={styles.overlay} pointerEvents="box-none">
          <SyncStatusBadge />
          {isMaster ? (
            <View style={styles.controls}>
              <Button title="-10s" onPress={() => send('seek', { position: Math.max(0, getPositionSec() - 10) })} />
              <Button title={allReady ? 'Play' : 'Waiting...'} disabled={!allReady} onPress={() => send('play')} />
              <Button title="Pause" onPress={() => send('pause')} />
              <Button title="+10s" onPress={() => send('seek', { position: getPositionSec() + 10 })} />
            </View>
          ) : (
            <Text style={styles.note}>Master controls playback</Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, backgroundColor: '#000' },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', alignItems: 'flex-start', padding: 12 },
  controls: { flexDirection: 'row', gap: 8, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 8, padding: 6 },
  note: { color: '#ccc', alignSelf: 'center' },
});
