import { Stack } from 'expo-router';
import { FlatList, Platform, Share, StyleSheet, Text } from 'react-native';

import { useColors } from '@/components/theme';
import { toolbarButton, useMdIcons } from '@/components/toolbar-button';
import { useApp } from '@/lib/store';

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

export default function LogScreen() {
  const md = useMdIcons(['share', 'delete']);
  const c = useColors();
  const { logs, clearLogs } = useApp();
  const text = () =>
    logs.map((l) => `${new Date(l.t).toLocaleTimeString()}  ${l.msg}`).join('\n');

  return (
    <>
      <Stack.Toolbar placement="right">
        {toolbarButton({ sf: 'square.and.arrow.up', md: 'share', label: 'Compartilhar', onPress: () => Share.share({ message: text() }) }, md)}
        {toolbarButton({ sf: 'trash', md: 'delete', label: 'Limpar', onPress: clearLogs }, md)}
      </Stack.Toolbar>
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 12, paddingBottom: 120 }}
        data={[...logs].reverse()}
        keyExtractor={(l, i) => `${l.t}-${i}`}
        ListEmptyComponent={<Text style={{ color: c.secondary, textAlign: 'center', marginTop: 40 }}>Sem registros ainda.</Text>}
        renderItem={({ item }) => (
          <Text style={[styles.line, { color: c.text }]} selectable>
            <Text style={{ color: c.secondary }}>{new Date(item.t).toLocaleTimeString()} </Text>
            {item.msg}
          </Text>
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  line: { fontFamily: mono, fontSize: 12, lineHeight: 17, paddingVertical: 2 },
});
