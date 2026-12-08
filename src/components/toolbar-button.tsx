import { Stack } from 'expo-router';
import { unstable_getMaterialSymbolSourceAsync, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Platform, type ImageSourcePropType } from 'react-native';

/*
 * Stack.Toolbar only keeps children that ARE Stack.Toolbar.Button / .Menu
 * elements (it checks the element type and silently drops anything else).
 * So these helpers are plain functions returning those elements, called as
 * {toolbarButton({...})} — never wrapped in a component of our own.
 */

/** Material Symbols → image sources for Android header items. */
export function useMdIcons(names: AndroidSymbol[]) {
  const key = names.join(',');
  const [map, setMap] = useState<Record<string, ImageSourcePropType>>({});
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let alive = true;
    Promise.all(
      key.split(',').map(async (n) => [n, await unstable_getMaterialSymbolSourceAsync(n as AndroidSymbol, 24, '#000000')] as const),
    )
      .then((pairs) => alive && setMap(Object.fromEntries(pairs.filter(([, s]) => s)) as Record<string, ImageSourcePropType>))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  return (name?: AndroidSymbol) => (name ? map[name] : undefined);
}

type MdLookup = ReturnType<typeof useMdIcons>;

/**
 * Native header toolbar button: a Liquid Glass bar button on iOS 26 and a
 * Compose icon button on Android. Without `sf`/`md` it is a text button
 * (like "Selecionar" in Photos). `separate` gives it its own glass capsule.
 */
export function toolbarButton(
  {
    sf,
    md,
    label,
    onPress,
    disabled,
    prominent,
    separate,
  }: {
    sf?: SFSymbol;
    md?: AndroidSymbol;
    label: string;
    onPress: () => void;
    disabled?: boolean;
    prominent?: boolean;
    separate?: boolean;
  },
  mdIcon?: MdLookup,
) {
  const icon = Platform.OS === 'ios' ? sf : mdIcon?.(md);
  return (
    <Stack.Toolbar.Button
      key={label}
      icon={icon}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      separateBackground={separate}
      variant={prominent ? 'prominent' : undefined}>
      {icon ? undefined : label}
    </Stack.Toolbar.Button>
  );
}

export type ToolbarMenuAction = { label: string; sf?: SFSymbol; onPress: () => void; destructive?: boolean };

/** Native pull-down menu in the header (the "…" button in Photos). */
export function toolbarMenu(
  {
    sf,
    md,
    label,
    actions,
    separate,
  }: {
    sf: SFSymbol;
    md: AndroidSymbol;
    label: string;
    actions: ToolbarMenuAction[];
    separate?: boolean;
  },
  mdIcon?: MdLookup,
) {
  const icon = Platform.OS === 'ios' ? sf : mdIcon?.(md);
  return (
    <Stack.Toolbar.Menu key={label} icon={icon} accessibilityLabel={label} separateBackground={separate}>
      {actions.map((a) => (
        <Stack.Toolbar.MenuAction
          key={a.label}
          icon={Platform.OS === 'ios' ? a.sf : undefined}
          destructive={a.destructive}
          onPress={a.onPress}>
          {a.label}
        </Stack.Toolbar.MenuAction>
      ))}
    </Stack.Toolbar.Menu>
  );
}
