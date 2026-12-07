import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Button, StyleSheet, Text, TextInput, View } from 'react-native';

import { tokens } from '@area/shared';

type PingState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; status: string }
  | { kind: 'error'; message: string };

export default function App() {
  const [serverUrl, setServerUrl] = useState('http://10.0.2.2:8080');
  const [ping, setPing] = useState<PingState>({ kind: 'idle' });

  async function callPing() {
    setPing({ kind: 'loading' });
    try {
      const base = serverUrl.trim().replace(/\/+$/, '');
      const res = await fetch(`${base}/ping`);
      if (!res.ok) {
        setPing({ kind: 'error', message: `HTTP ${res.status}` });
        return;
      }
      const body: { status?: unknown } = await res.json();
      setPing({ kind: 'ok', status: String(body.status) });
    } catch (e) {
      setPing({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label} nativeID="serverUrlLabel">
        Server address
      </Text>
      <TextInput
        style={styles.input}
        value={serverUrl}
        onChangeText={setServerUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabelledBy="serverUrlLabel"
      />
      <Button
        title="Ping server"
        color={tokens.color.primary}
        onPress={callPing}
        disabled={ping.kind === 'loading'}
      />
      <Text style={styles.result} accessibilityLiveRegion="polite">
        {ping.kind === 'loading' && 'Pinging…'}
        {ping.kind === 'ok' && `status: ${ping.status}`}
        {ping.kind === 'error' && `error: ${ping.message}`}
      </Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: '#767676',
    borderRadius: 6,
    paddingHorizontal: 12,
    minHeight: 48,
    fontSize: 16,
  },
  result: {
    fontSize: 18,
    minHeight: 28,
  },
});
