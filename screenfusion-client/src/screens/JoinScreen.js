import React, { useState } from 'react';
import { View, Text, TextInput, Button, StyleSheet } from 'react-native';
import { useStore, setState } from '../state/store';
import { connect } from '../services/socket';
import { DEFAULT_SERVER_URL } from '../utils/constants';

export default function JoinScreen() {
  const [url, setUrl] = useState(DEFAULT_SERVER_URL);
  const error = useStore((s) => s.error);
  const connected = useStore((s) => s.connected);

  const onConnect = () => {
    setState({ serverUrl: url, error: null });
    connect(url);
  };

  return (
    <View style={styles.box}>
      <Text style={styles.h1}>ScreenFusion</Text>
      <Text style={styles.label}>Server URL</Text>
      <TextInput style={styles.input} value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} />
      <Button title={connected ? 'Connected...' : 'Connect'} onPress={onConnect} disabled={connected} />
      {error ? <Text style={styles.err}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#12121a' },
  h1: { color: '#fff', fontSize: 28, fontWeight: '700', marginBottom: 24 },
  label: { color: '#9aa', marginBottom: 4 },
  input: { backgroundColor: '#1e1e2a', color: '#fff', padding: 10, borderRadius: 8, marginBottom: 12 },
  err: { color: '#f66', marginTop: 12 },
});
