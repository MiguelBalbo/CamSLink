import { Platform } from 'react-native';

/**
 * Native header look per platform: large collapsing title over content on iOS
 * (Liquid Glass bar items, scroll-edge effect), Material top app bar on Android.
 */
export const largeTitleOptions = {
  headerLargeTitle: true,
  headerTransparent: Platform.OS === 'ios',
  headerShadowVisible: false,
  headerLargeTitleShadowVisible: false,
} as const;
