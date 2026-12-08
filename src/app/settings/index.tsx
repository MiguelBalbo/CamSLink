import { FieldGroup, Host, ListItem, Picker, Switch, Text, TextInput } from '@expo/ui';
import { router } from 'expo-router';
import { useColorScheme } from 'react-native';

import { ACCENT } from '@/components/theme';
import { useApp } from '@/lib/store';

/**
 * Settings built from @expo/ui universal components: a SwiftUI Form on iOS and
 * Jetpack Compose (Material 3) on Android — fully native controls.
 */
export default function SettingsScreen() {
  const { settings, update, ready, logs } = useApp();
  const scheme = useColorScheme();
  if (!ready) return null;

  return (
    <Host style={{ flex: 1 }} colorScheme={scheme ?? undefined} seedColor={ACCENT}>
      <FieldGroup>
        <FieldGroup.Section title="Câmera">
          <TextInput
            placeholder="IP da câmera (automático: x.x.x.1)"
            defaultValue={settings.cameraIp}
            onChangeText={(v) => update({ cameraIp: v.trim() })}
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TextInput
            placeholder="MAC no User-Agent"
            defaultValue={settings.mac}
            onChangeText={(v) => update({ mac: v.trim() || '02:00:00:00:00:00' })}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <FieldGroup.SectionFooter>
            <Text>
              O app oficial se identifica como SEC_RVF_/SEC_DSC_/SEC_SP_ + MAC. iOS e Android escondem o MAC real, então o padrão é 02:00:00:00:00:00, o mesmo que a câmera aceitou na captura.
            </Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>

        <FieldGroup.Section title="Visor">
          <Picker
            appearance="menu"
            selectedValue={settings.streamQuality}
            onValueChange={(v) => update({ streamQuality: v as 'high' | 'low' })}>
            <Picker.Item label="Alta (640×480)" value="high" />
            <Picker.Item label="Baixa (QVGA)" value="low" />
          </Picker>
          <Picker
            appearance="menu"
            selectedValue={settings.liveLatency}
            onValueChange={(v) => update({ liveLatency: v as 'low' | 'balanced' | 'smooth' })}>
            <Picker.Item label="Atraso mínimo (pode travar)" value="low" />
            <Picker.Item label="Equilibrado" value="balanced" />
            <Picker.Item label="Mais fluido (mais atraso)" value="smooth" />
          </Picker>
          <Switch
            label="Cortar faixas pretas (16:9)"
            value={settings.cropLetterbox}
            onValueChange={(v) => update({ cropLetterbox: v })}
          />
        </FieldGroup.Section>

        <FieldGroup.Section title="Receber">
          <Switch
            label="Salvar automaticamente na galeria"
            value={settings.autoSaveReceived}
            onValueChange={(v) => update({ autoSaveReceived: v })}
          />
        </FieldGroup.Section>

        <FieldGroup.Section title="Avançado">
          <Switch
            label="Conectar sem resposta SSDP"
            value={settings.allowFallback}
            onValueChange={(v) => update({ allowFallback: v })}
          />
          <FieldGroup.SectionFooter>
            <Text>
              Sem resposta ao M-SEARCH, o app já procura a câmera por HTTP sozinho. Isto vai além: se nem assim achar, tenta /smp_2_ (visor) ou /smp_6_ (MobileLink) às cegas. Fora da sequência do app oficial a câmera já travou antes; deixe desligado salvo se a conexão falhar.
            </Text>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>

        <FieldGroup.Section title="Diagnóstico">
          <ListItem onPress={() => router.push('/settings/log')} supportingText={`${logs.length} linhas`}>
            Registro do protocolo
          </ListItem>
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}
