// "Arrange by sound": invisible component that runs this device's part of an acoustic
// calibration when the server sends `acoustic_start`.
//  - records the microphone from `recordAt` for `recordMs` (server time)
//  - plays the calibration clip at each server time in `plays` through an expo-video
//    player, i.e. the SAME pipeline as the video (no latency compensation here: the run
//    measures the raw start-up latency)
//  - uploads the recording to the server, which computes order, distances and latencies.
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAudioRecorder, AudioModule, setAudioModeAsync, AudioQuality, IOSOutputFormat } from 'expo-audio';
import { on, getDeviceId } from '../services/socket';
import { toLocalTime } from '../services/clockSync';
import { getState, setState } from '../state/store';
import { runAt } from '../sync/preciseTimer';

const RECORDING = {
  extension: '.m4a',
  sampleRate: 48000,
  numberOfChannels: 1,
  bitRate: 128000,
  // 'unprocessed' = raw microphone (no automatic gain control / noise suppression) when available
  android: { outputFormat: 'mpeg4', audioEncoder: 'aac', audioSource: 'unprocessed' },
  ios: { extension: '.wav', outputFormat: IOSOutputFormat.LINEARPCM, audioQuality: AudioQuality.MAX, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  web: {},
};

const sleepUntilLocal = (tLocal) => new Promise((r) => runAt(tLocal, r));

export default function AcousticCalibrator() {
  const recorder = useAudioRecorder(RECORDING);
  const clipUrl = useRef(null);
  const player = useVideoPlayer(null, (p) => { p.loop = false; p.muted = false; });
  const busy = useRef(false);

  useEffect(() => on('acoustic_start', async (m) => {
    if (busy.current) return;
    busy.current = true;
    const status = (stage, extra = {}) => setState({ acoustic: { ...(getState().acoustic || {}), stage, ...extra } });
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) throw new Error('microphone permission denied');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldRouteThroughEarpiece: false });
      if (clipUrl.current !== m.clipUrl) {
        clipUrl.current = m.clipUrl;
        if (player.replaceAsync) await player.replaceAsync({ uri: m.clipUrl }); else player.replace({ uri: m.clipUrl });
      }
      for (let i = 0; i < 100 && player.status !== 'readyToPlay'; i++) await new Promise((r) => setTimeout(r, 20));
      player.currentTime = 0;
      await recorder.prepareToRecordAsync();
      status('recording');

      await sleepUntilLocal(toLocalTime(m.recordAt));
      recorder.record();
      for (const tServer of m.plays) {
        await sleepUntilLocal(toLocalTime(tServer));
        player.play();
        await new Promise((r) => setTimeout(r, 450));
        player.pause();
        player.currentTime = 0;
      }
      await sleepUntilLocal(toLocalTime(m.recordAt + m.recordMs));
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });

      status('uploading');
      const form = new FormData();
      const uri = recorder.uri;
      const ext = uri?.split('.').pop() || 'm4a';
      form.append('audio', { uri, name: `rec.${ext}`, type: ext === 'wav' ? 'audio/wav' : 'audio/mp4' });
      const r = await fetch(`${getState().serverUrl}/acoustic/${m.runId}/${getDeviceId()}`, { method: 'POST', body: form });
      if (!r.ok) throw new Error('upload rejected (' + r.status + ')');
    } catch (e) {
      status('failed', { error: e.message });
    } finally {
      busy.current = false;
    }
  }), [player, recorder]);

  // A 1x1 view keeps the player attached to a surface on every platform.
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, opacity: 0.01 }}>
      <VideoView player={player} nativeControls={false} style={{ width: 1, height: 1 }} />
    </View>
  );
}
