import { DeviceMotion } from 'expo-sensors';
import * as Battery from 'expo-battery';
import { send } from './socket';

/** Streams orientation/tilt and battery to the server. Returns a stop function. */
export function startSensors(intervalMs = 2000) {
  let rotation = null;
  DeviceMotion.setUpdateInterval(500);
  const sub = DeviceMotion.addListener((d) => { rotation = d.rotation; });

  const tick = async () => {
    const battery = await Battery.getBatteryLevelAsync().catch(() => null);
    send('sensors', {
      data: {
        orientation: rotation,
        tiltDeg: rotation ? (rotation.beta * 180) / Math.PI : null,
        battery,
        rssi: null, // needs a native module; add react-native-wifi-reborn in a dev build later
      },
    });
  };
  const id = setInterval(tick, intervalMs);
  tick();
  return () => { clearInterval(id); sub.remove(); };
}
