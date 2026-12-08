import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/components/theme';
import { toolbarButton, useMdIcons } from '@/components/toolbar-button';
import { SP_CONTROL_PORT, SP_DATA_PORT } from '@/lib/camera/selectivePush';
import { useReceive } from '@/lib/receive';
import { useApp } from '@/lib/store';

export default function ReceiveScreen() {
  const md = useMdIcons(['close']);
  const c = useColors();
  const rx = useReceive();
  const { settings } = useApp();
  const listening = rx.state === 'listening';

  return (
    <>
      {listening ? (
        <Stack.Toolbar placement="right">
          {toolbarButton({ sf: 'stop.circle', md: 'close', label: 'Parar', onPress: rx.stop }, md)}
        </Stack.Toolbar>
      ) : null}
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 120 }}
        data={rx.files}
        keyExtractor={(f) => f.id}
        ListHeaderComponent={
          <View style={[styles.card, { backgroundColor: c.card }]}>
            <SymbolView
              name={{ ios: listening ? 'antenna.radiowaves.left.and.right' : 'square.and.arrow.down.on.square', android: listening ? 'wifi' : 'download' }}
              size={38}
              tintColor={c.accent as string}
            />
            <Text style={[styles.title, { color: c.text }]}>{listening ? 'Câmera avisada' : 'Envio selecionado'}</Text>
            <Text style={[styles.body, { color: c.secondary }]}>
              {listening
                ? 'A câmera aceitou o celular. Agora confirme o envio na tela da câmera: ela só começa a mandar as fotos depois disso. Elas chegam aqui e vão para o álbum Smart Camera.'
                : `Na câmera: MobileLink → arquivos selecionados. O nome da rede Wi‑Fi aparece na tela da câmera (AP_SSC_<modelo>_…): conecte o celular a ela. O celular abre um servidor na porta ${SP_DATA_PORT} e avisa a câmera em :${SP_CONTROL_PORT}/sp/control.`}
            </Text>
            {rx.error ? <Text style={[styles.body, { color: c.danger }]}>{rx.error}</Text> : null}
            {rx.state === 'starting' ? (
              <>
                <ActivityIndicator />
                <Text style={[styles.body, { color: c.secondary }]}>Aguardando a câmera aceitar…</Text>
              </>
            ) : listening ? null : (
              <Pressable onPress={rx.start} style={[styles.button, { backgroundColor: c.accent }]}>
                <Text style={styles.buttonText}>Começar a receber</Text>
              </Pressable>
            )}
            {!settings.autoSaveReceived ? (
              <Text style={[styles.small, { color: c.secondary }]}>Salvamento automático desligado nos Ajustes.</Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const pct = item.total ? Math.min(1, item.received / item.total) : 0;
          return (
            <Pressable
              onPress={() =>
                item.status === 'done' &&
                rx.saveFile(item).then(
                  () => Alert.alert('Salvo', `${item.name} salvo na galeria.`),
                  (e) => Alert.alert('Erro', String(e)),
                )
              }
              style={[styles.row, { backgroundColor: c.card }]}>
              {item.file && item.mime.startsWith('image') && item.status === 'done' ? (
                <Image source={{ uri: item.file.uri }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, { alignItems: 'center', justifyContent: 'center' }]}>
                  <SymbolView name={{ ios: item.mime.startsWith('video') ? 'video' : 'photo', android: item.mime.startsWith('video') ? 'movie' : 'image' }} size={22} tintColor={c.secondary as string} />
                </View>
              )}
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: c.text, fontWeight: '600' }}>{item.name}</Text>
                <Text style={{ color: c.secondary, fontSize: 13 }}>
                  {item.status === 'receiving'
                    ? `${(item.received / 1e6).toFixed(1)} / ${(item.total / 1e6).toFixed(1)} MB`
                    : item.status === 'done'
                      ? `${(item.total / 1e6).toFixed(1)} MB · recebido`
                      : 'falhou'}
                </Text>
                {item.status === 'receiving' ? (
                  <View style={[styles.bar, { backgroundColor: c.separator }]}>
                    <View style={[styles.barFill, { width: `${Math.round(pct * 100)}%`, backgroundColor: c.accent }]} />
                  </View>
                ) : null}
              </View>
              <SymbolView
                name={
                  item.status === 'done'
                    ? { ios: 'checkmark.circle.fill', android: 'check_circle' }
                    : item.status === 'failed'
                      ? { ios: 'exclamationmark.triangle.fill', android: 'error' }
                      : { ios: 'arrow.down.circle', android: 'download' }
                }
                size={22}
                tintColor={(item.status === 'done' ? c.success : item.status === 'failed' ? c.danger : c.secondary) as string}
              />
            </Pressable>
          );
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: 22, alignItems: 'center', gap: 10, marginBottom: 6 },
  title: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  small: { fontSize: 12, textAlign: 'center' },
  button: { marginTop: 4, borderRadius: 22, paddingHorizontal: 28, paddingVertical: 12 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16 },
  thumb: { width: 52, height: 52, borderRadius: 10, overflow: 'hidden' },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: 4 },
});
