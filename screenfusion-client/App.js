import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore, setState } from './src/state/store';
import { on, disconnect, getDeviceId } from './src/services/socket';
import { startClockSync } from './src/services/clockSync';
import { registerPlaybackHandlers } from './src/services/playScheduler';
import { startSensors } from './src/services/sensors';
import AcousticCalibrator from './src/acoustic/AcousticCalibrator';
import JoinScreen from './src/screens/JoinScreen';
import LobbyScreen from './src/screens/LobbyScreen';
import LayoutScreen from './src/screens/LayoutScreen';
import VideoSourceScreen from './src/screens/VideoSourceScreen';
import PlayerScreen from './src/screens/PlayerScreen';

const SCREENS = { join: JoinScreen, lobby: LobbyScreen, layout: LayoutScreen, source: VideoSourceScreen, player: PlayerScreen };
let stopSensors = null;

function Root() {
  const screen = useStore((s) => s.screen);
  const insets = useSafeAreaInsets();
  const Current = SCREENS[screen] ?? JoinScreen;
  // The player is full-screen (it handles insets itself); other screens stay clear of the system bars
  const pad = screen === 'player' ? null : { paddingTop: insets.top, paddingBottom: insets.bottom };
  return (
    <View style={[styles.root, pad]}>
      <Current />
      <AcousticCalibrator />
    </View>
  );
}

export default function App() {
  useEffect(() => {
    const offs = [
      on('welcome', (m) => {
        setState({ deviceId: m.deviceId, maxDevices: m.maxDevices, screen: 'lobby', ...(m.mode ? { mode: m.mode } : {}) });
        startClockSync();
        stopSensors?.();
        stopSensors = startSensors();
      }),
      on('rejected', (m) => {
        disconnect();
        setState({ error: `Room is full (max ${m.maxDevices} phones)` });
      }),
      on('devices', (m) => {
        const me = m.devices.find((d) => d.id === getDeviceId());
        setState({ devices: m.devices, isMaster: !!me?.isMaster });
      }),
      on('layout', (m) => setState({ layout: m.layout })),
      on('load', (m) => setState({ source: m.source, screen: 'player', allReady: false, buffering: false, playing: false })),
      on('all_ready', () => setState({ allReady: true, buffering: false })),
      on('buffering', () => setState({ buffering: true })),
      on('play', () => setState({ buffering: false, playing: true })),
      on('pause', () => setState({ playing: false })),
      on('mode', (m) => setState({ mode: m.mode })),
      on('acoustic_status', (m) => setState({ acoustic: m })),
      registerPlaybackHandlers(),
    ];
    return () => offs.forEach((f) => f());
  }, []);

  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#12121a' } });