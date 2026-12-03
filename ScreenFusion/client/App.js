import React, { useEffect } from 'react';
import { SafeAreaView, StyleSheet } from 'react-native';
import { useStore, setState } from './src/state/store';
import { on, disconnect, getDeviceId } from './src/services/socket';
import { startClockSync } from './src/services/clockSync';
import { registerPlaybackHandlers } from './src/services/playScheduler';
import { startSensors } from './src/services/sensors';
import JoinScreen from './src/screens/JoinScreen';
import LobbyScreen from './src/screens/LobbyScreen';
import LayoutScreen from './src/screens/LayoutScreen';
import VideoSourceScreen from './src/screens/VideoSourceScreen';
import PlayerScreen from './src/screens/PlayerScreen';

const SCREENS = { join: JoinScreen, lobby: LobbyScreen, layout: LayoutScreen, source: VideoSourceScreen, player: PlayerScreen };
let stopSensors = null;

export default function App() {
  const screen = useStore((s) => s.screen);

  useEffect(() => {
    const offs = [
      on('welcome', (m) => {
        setState({ deviceId: m.deviceId, maxDevices: m.maxDevices, screen: 'lobby' });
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
      on('load', (m) => setState({ source: m.source, screen: 'player', allReady: false, buffering: false })),
      on('all_ready', () => setState({ allReady: true, buffering: false })),
      on('buffering', () => setState({ buffering: true })),
      on('play', () => setState({ buffering: false })),
      registerPlaybackHandlers(),
    ];
    return () => offs.forEach((f) => f());
  }, []);

  const Current = SCREENS[screen] ?? JoinScreen;
  return (
    <SafeAreaView style={styles.root}>
      <Current />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#12121a' } });
