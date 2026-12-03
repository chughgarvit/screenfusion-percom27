import React, { useState } from 'react';
import { View, Text, TextInput, Button, StyleSheet } from 'react-native';
import { useStore } from '../state/store';
import { send } from '../services/socket';

export default function VideoSourceScreen() {
  const serverUrl = useStore((s) => s.serverUrl);
  const [link, setLink] = useState('');
  const [status, setStatus] = useState('');

  const pickLocal = async () => {
    let DocumentPicker;
    try {
      DocumentPicker = await import('expo-document-picker');
    } catch (e) {
      setStatus('File picker is not available in Expo Go. Paste a video link below instead.');
      return;
    }
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: 'video/*', copyToCacheDirectory: true });
      if (res.canceled) return;
      const asset = res.assets[0];
      setStatus('Uploading and transcoding...');
      const form = new FormData();
      form.append('video', { uri: asset.uri, name: asset.name, type: asset.mimeType || 'video/mp4' });
      const r = await fetch(`${serverUrl}/upload`, { method: 'POST', body: form });
      const json = await r.json();
      if (!json.url) throw new Error(json.error || 'upload failed');
      send('load_video', { url: json.url });
    } catch (e) {
      setStatus('Error: ' + e.message);
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.h1}>Choose a video</Text>
      <Button title="Pick from this phone" onPress={pickLocal} />
      <Text style={styles.label}>Or paste a direct .mp4 / .m3u8 link</Text>
      <TextInput
        style={styles.input}
        value={link}
        onChangeText={setLink}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="https://..."
        placeholderTextColor="#666"
      />
      <Button title="Play link" onPress={() => link && send('load_video', { url: link })} />
      {status ? <Text style={styles.status}>{status}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, padding: 24, backgroundColor: '#12121a', gap: 12 },
  h1: { color: '#fff', fontSize: 22, fontWeight: '700' },
  label: { color: '#9aa', marginTop: 12 },
  input: { backgroundColor: '#1e1e2a', color: '#fff', padding: 10, borderRadius: 8 },
  status: { color: '#fc6' },
});