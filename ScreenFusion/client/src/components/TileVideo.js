import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { send } from '../services/socket';
import { createBufferTracker } from '../services/bufferManager';
import { attachPlayer } from '../audio/audioSync';

/** Renders the full virtual canvas but shows only this phone's tile of it. */
export default function TileVideo({ uri, layout, tile, isMuted }) {
  const tracker = useMemo(() => createBufferTracker(), [uri]);
  const source = useMemo(() => ({ uri, contentType: uri.includes('.m3u8') ? 'hls' : 'auto' }), [uri]);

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

  // Report buffer state (ready / low) to the server whenever it changes
  useEffect(() => {
    const id = setInterval(() => {
      try {
        const r = tracker.update({
          loaded: player.status === 'readyToPlay',
          position: player.currentTime,
          buffered: player.bufferedPosition,
          duration: player.duration,
          playing: player.playing,
        });
        if (r.changed) send('buffer', { ready: r.ready, low: r.low });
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
    </View>
  );
}
