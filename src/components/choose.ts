import { ActionSheetIOS, Alert, Platform } from 'react-native';

/** Native option picker: action sheet on iOS, Material dialog on Android. */
export function choose<T extends string>(title: string, options: { label: string; value: T }[], onPick: (v: T) => void) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: [...options.map((o) => o.label), 'Cancelar'], cancelButtonIndex: options.length },
      (i) => {
        if (i < options.length) onPick(options[i].value);
      },
    );
    return;
  }
  Alert.alert(
    title,
    undefined,
    [
      ...options.slice(0, 2).map((o) => ({ text: o.label, onPress: () => onPick(o.value) })),
      { text: 'Cancelar', style: 'cancel' as const },
    ],
    { cancelable: true },
  );
}
