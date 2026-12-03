import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { send } from '../services/socket';
import { createBufferTracker } from '../services/bufferManager';
import { attachPlayer } from '../audio/audioSync';

/** Renders the full virtual canvas but shows only this phone's tile of it. */
export default function TileVideo({ uri, layout, tile, isMuted }) {
  const tracker = useMemo(() => createBufferTracker(), [uri]);
  const source = useMemo(() => (
    uri.includes('.m3u8') ? { uri, contentType: 'hls' } : { uri }
  ), [uri]);
  const [dbg, setDbg] = useState('loading...');
  const readyTicks = useRef(0);
  const sentReady = useRef(false);

  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
    p.muted = isMuted;
  });

  useEffect(() => {
    attachPlayer(player);
    return () => attachPlayer(null);
  }, [player]);

  useEffect(() => {
    try { player.muted = isMuted; } catch {}
  }, [player, isMuted]);

  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status, error }) => {
      setDbg(status + (error ? ' | error: ' + (error.message || String(error)) : ''));
    });
    return () => sub.remove();
  }, [player]);

  useEffect(() => {
    readyTicks.current = 0;
    sentReady.current = false;
    const id = setInterval(() => {
      try {
        const loaded = player.status === 'readyToPlay';
        const r = tracker.update({
          loaded,
          position: player.currentTime,
          buffered: player.bufferedPosition,
          duration: player.duration,
          playing: player.playing,
        });
        readyTicks.current = loaded && !r.ready ? readyTicks.current + 1 : 0;
        if (readyTicks.current >= 8 && !sentReady.current) {
          sentReady.current = true;
          send('buffer', { ready: true, low: false });
        } else if (r.changed) {
          send('buffer', { ready: r.ready, low: r.low });
        }
      } catch {}
    }, 250);
    return () => clearInterval(id);
  }, [player, tracker]);

  return (
    <View style={{ width: tile.width, height: tile.height, overflow: 'hidden', backgroundColor: '#000' }}>
      <VideoView
        player={player}
        nativeControls={false}
        contentFit="contain"
        allowsPictureInPicture={false}
        surfaceType="textureView"
        style={{
          position: 'absolute',
          left: -tile.offsetX,
          top: -tile.offsetY,
          width: layout.virtualWidth,
          height: layout.virtualHeight,
        }}
      />
      {dbg.includes('error') ? (
        <Text style={{ position: 'absolute', top: 40, left: 8, right: 8, color: '#ff0', fontSize: 11 }}>{dbg}</Text>
      ) : null}
    </View>
  );
}