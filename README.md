# Cam S-Link

App React Native (Expo SDK 58) para iOS e Android que substitui o app oficial da Samsung (Smart Camera App / Connection Manager) para as câmeras **Samsung Smart Camera** com Wi‑Fi. Foi desenvolvido e testado na WB30F; a seção 9 da análise mostra que a NX300 e outras da mesma geração usam a mesma pilha (RVF, MobileLink, Selective Push). O app lê o modelo da própria câmera (`friendlyName`). Ele repete as requisições capturadas do app oficial, descritas na seção 8 de `../analise_smart_share/ANALISE_SMART_SHARE.md`.

| Aba | Modo na câmera | O que faz |
|---|---|---|
| **Visor** | Remote Viewfinder | Mostra o vídeo ao vivo (AVI H.264 640×480 na 7679) e controla a câmera: disparo (MULTIAF + Shot), zoom, flash, timer (SetLED) e resolução. Também salva a última foto. |
| **Galeria** | MobileLink | Navega pelo ContentDirectory e baixa os originais na 7679 para o álbum **Smart Camera**. |
| **Receber** | MobileLink → envio selecionado | Recebe por Selective Push: o celular abre um servidor na 18100 e avisa a câmera em `:8100/sp/control`. |
| **Ajustes** | — | IP da câmera, MAC do User‑Agent, qualidade do stream, corte das faixas pretas e registro do protocolo. |

## Interface nativa

- **Abas:** `NativeTabs` (`expo-router/native-tabs`). No iOS 26 viram a tab bar Liquid Glass, que encolhe ao rolar; no Android, a NavigationBar do Material 3.
- **Botões de cabeçalho:** `Stack.Toolbar`, que gera bar buttons de vidro no iOS e botões Compose no Android.
- **Controles do visor:** `GlassView` / `GlassContainer` (`expo-glass-effect`). Quando o Liquid Glass não está disponível, usam uma superfície translúcida.
- **Ajustes:** componentes universais do `@expo/ui` (`Form` em SwiftUI no iOS, Jetpack Compose no Android).
- **Seletores e cores:** action sheet nativa e cores semânticas (`PlatformColor`): cores do sistema no iOS e Material You no Android.

## Protocolo (resumo)

- Cada modo começa com um `M-SEARCH`: na porta **1900** para o RVF e na **1901** para o MobileLink. O caminho `/smp_N_` vem do `LOCATION` da resposta.
- O primeiro `GET` vai em **HTTP/1.0** com `User-Agent: SEC_RVF_<MAC>` ou `SEC_DSC_<MAC>`, e a câmera mostra um pedido de aceite na tela. O padrão de MAC é `02:00:00:00:00:00`, o mesmo valor que a câmera aceitou na captura.
- Depois vêm o `SUBSCRIBE` (callback `:8059/evetSub`) e o SOAP `ContentDirectory:1#<Ação>` no `controlURL`.
- O app fala HTTP direto sobre TCP (`react-native-tcp-socket`), porque precisa de HTTP/1.0 e dos cabeçalhos `Data-Server : …`, com espaço antes dos dois‑pontos, e o `fetch` não reproduz isso.

Código: `src/lib/camera/` (protocolo) e `src/lib/net/` (HTTP, SSDP e servidor).

## Rodar

O app usa módulos nativos (TCP/UDP e VLC), então **não roda no Expo Go**: é preciso um development build.

```bash
npm install
npx expo run:ios       # requer Xcode
npx expo run:android   # requer Android SDK
```

Também dá para compilar na nuvem com `npx eas-cli@latest build --profile development`.

## Observações

- **iOS e multicast:** enviar para `239.255.255.250` exige o entitlement `com.apple.developer.networking.multicast`, que precisa de aprovação da Apple. Sem ele, o app manda o `M-SEARCH` também em unicast para a câmera (`x.x.x.1`). Se a câmera não responder ao unicast, há a opção "Conectar sem resposta SSDP" nos Ajustes. Ela é arriscada, porque fora da sequência do app oficial a câmera já travou.
- **Android sem internet:** o módulo local `modules/wifi-bind` chama `bindProcessToNetwork(Wi‑Fi)` para que vídeo e imagens não saiam pelos dados móveis. Os sockets TCP usam `interface: 'wifi'`.
- **Aceite na câmera:** a câmera espera o aceite **sem timeout**. Tenha alguém na câmera para apertar "Sim".
- **Dependências:** `react-native-vlc-media-player` (vídeo AVI) e `react-native-tcp-socket` não são marcados como testados na New Architecture. Funcionam pela camada de interoperabilidade, mas valide no aparelho.
