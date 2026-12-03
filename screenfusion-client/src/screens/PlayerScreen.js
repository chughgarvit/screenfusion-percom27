import React, { useState } from 'react';
import { View, Text, Pressable, StatusBar, StyleSheet, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const buffering = useStore((s) => s.buffering);
  const playing = useStore((s) => s.playing);
  const [showControls, setShowControls] = useState(true);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const insets = useSafeAreaInsets();

  const { width, height } = Dimensions.get('window');
  const myTile = layout?.tiles.find((t) => t.deviceId === getDeviceId()) ?? { width, height, offsetX: 0, offsetY: 0 };
  const canvas = layout ?? { virtualWidth: myTile.width, virtualHeight: myTile.height };

  // Use the REAL measured size of this screen, not the window size
  const H = box.h || height;
  const btnTop = Math.max(insets.top + 80, H * 0.4);

  const onMainPress = () => {
    if (playing) {
      send('pause');
    } else {
      send('play');
      setShowControls(false);
    }
  };

  return (
    <View style={styles.box} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <StatusBar hidden />
      <TileVideo uri={source.url} layout={canvas} tile={myTile} isMuted={shouldMute(isMaster, AUDIO_MODE)} />
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowControls((v) => !v)} />

      {/* DEBUG: remove after it works */}
      <View style={styles.redBox} pointerEvents="none" />
      <Text style={styles.debug} pointerEvents="none">
        UI v4 | box {Math.round(box.w)}x{Math.round(box.h)} | window {Math.round(width)}x{Math.round(height)} | top inset {Math.round(insets.top)}
      </Text>

      {showControls && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View style={[styles.top, { top: insets.top + 8 }]} pointerEvents="none"><SyncStatusBadge /></View>

          <View style={[styles.center, { top: btnTop }]} pointerEvents="box-none">
            {buffering ? <Text style={styles.note}>Buffering...</Text> : null}
            {isMaster ? (
              <View style={styles.row}>
                <Pressable style={styles.small} onPress={() => send('seek', { position: Math.max(0, getPositionSec() - 10) })}>
                  <Text style={styles.smallText}>-10s</Text>
                </Pressable>
                <Pressable
                  style={[styles.main, !playing && !allReady && styles.mainOff]}
                  disabled={!playing && !allReady}
                  onPress={onMainPress}
                >
                  <Text style={styles.mainText}>{playing ? '❚❚' : allReady ? '▶' : '...'}</Text>
                </Pressable>
                <Pressable style={styles.small} onPress={() => send('seek', { position: getPositionSec() + 10 })}>
                  <Text style={styles.smallText}>+10s</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.note}>Master controls playback</Text>
            )}
            {isMaster && !playing && !allReady ? <Text style={styles.note}>Waiting for all phones...</Text> : null}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, backgroundColor: '#000' },
  redBox: { position: 'absolute', top: 150, left: 10, width: 40, height: 40, backgroundColor: 'red' },
  debug: { position: 'absolute', top: 100, left: 10, right: 10, color: '#0f0', fontSize: 11 },
  top: { position: 'absolute', left: 12 },
  center: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  main: { width: 76, height: 76, borderRadius: 38, backgroundColor: 'rgba(59,130,246,0.92)', alignItems: 'center', justifyContent: 'center' },
  mainOff: { backgroundColor: 'rgba(255,255,255,0.2)' },
  mainText: { color: '#fff', fontSize: 30, fontWeight: '700' },
  small: { backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 20 },
  smallText: { color: '#fff', fontWeight: '600' },
  note: { color: '#ddd', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginTop: 10 },
});   