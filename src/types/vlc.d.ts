// Deep import of the player only: the package index also loads a demo UI that
// needs react-native-vector-icons, which this app doesn't use.
declare module 'react-native-vlc-media-player/VLCPlayer' {
  import type { Component } from 'react';
  import type { VLCPlayerProps } from 'react-native-vlc-media-player';
  export default class VLCPlayer extends Component<VLCPlayerProps> {}
}
