# Cam S-Link

App para iOS e Android que substitui o app oficial da Samsung (Smart Camera App / Connection Manager) nas câmeras **Samsung Smart Camera** com Wi‑Fi. Com ele você vê o visor ao vivo e controla a câmera, navega pela galeria e importa fotos, e recebe as fotos que a câmera envia.

Foi desenvolvido e testado na WB30F. A NX300 e outras câmeras da mesma geração usam a mesma pilha de rede (Remote Viewfinder, MobileLink e Selective Push). O app lê o nome do modelo direto da câmera.

- **Pacote:** `com.destny.camslink`
- **Stack:** Expo SDK 58, React Native 0.88, Expo Router

## Prints

| Início | Modo detectado | Visor |
|:---:|:---:|:---:|
| <img src="docs/screenshots/home.png" width="240" alt="Início com o botão Conectar"> | <img src="docs/screenshots/detecting.png" width="240" alt="Modo Visor detectado, conectando"> | <img src="docs/screenshots/viewfinder.png" width="240" alt="Visor remoto ao vivo"> |
| **Galeria** | **Receber** | **Ajustes** |
| <img src="docs/screenshots/gallery.jpg" width="240" alt="Galeria da câmera"> | <img src="docs/screenshots/receive.png" width="240" alt="Recebendo uma foto enviada pela câmera"> | <img src="docs/screenshots/settings.png" width="240" alt="Ajustes"> |

## Como funciona

1. **Na câmera:** escolha o modo de Wi‑Fi (tabela abaixo) e conecte o celular à rede que ela cria (`AP_SSC_<modelo>_…`).
2. **Conectar:** no Início, um único botão. O app descobre sozinho em qual modo a câmera está, sem mostrar nada na tela dela, olhando as portas abertas: 7676 e 7679 (com a descrição UPnP respondendo 401) é o Remote Viewfinder; só a 7676 é o MobileLink; nenhuma das duas é o envio selecionado. A porta 8100 nunca é sondada, porque uma conexão vazia nela faz a câmera encerrar o envio. Depois conecta nesse modo e pede o aceite na câmera.
3. **Aba do modo:** quando a conexão abre, a aba do modo aparece sozinha na barra inferior e o app abre nela. Ao desconectar, a aba some e o app volta ao Início.

| Modo | Na câmera | O que faz |
|---|---|---|
| **Visor** | Remote Viewfinder | Vídeo ao vivo (H.264 640×480 na porta 7679) e controle da câmera: disparo, zoom, flash, timer, resolução e qualidade do stream. Também salva a última foto. |
| **Galeria** | MobileLink → Todos os arquivos | Grade no estilo do app Fotos. Selecione itens e importe os originais para o álbum **Smart Camera**, com progresso. |
| **Receber** | MobileLink → Arquivos selecionados | O celular recebe por Selective Push o que você mandar pela câmera e salva no álbum. |
| **Ajustes** | — | IP da câmera, MAC do User‑Agent, latência e corte do visor, salvamento automático, descoberta sem SSDP e registro do protocolo. |

## Interface nativa

- **Abas:** `NativeTabs`. No iOS 26 viram a tab bar Liquid Glass; no Android, a NavigationBar do Material 3. As abas de modo usam `hidden`, e por isso as conexões ficam em providers acima do navegador.
- **Vidro:** `expo-glass-effect` no visor, no Início e nos banners. Quando o Liquid Glass não está disponível, vira uma superfície translúcida.
- **Cabeçalhos:** `Stack.Toolbar`, com botões de vidro no iOS e Compose no Android.
- **Ajustes:** `@expo/ui` (SwiftUI `Form` no iOS e Jetpack Compose no Android), com a cor da marca (`#FF5F1F`).

## Protocolo (resumo)

A análise completa está em [`docs/ANALISE_SMART_SHARE.md`](docs/ANALISE_SMART_SHARE.md), seção 8.

- **Descoberta:** `M-SEARCH` na porta **1900** (RVF) ou **1901** (MobileLink). O caminho `/smp_N_` vem do `LOCATION`. Se o SSDP não responder, o app procura a descrição por HTTP, testando `/smp_N_` com um User‑Agent comum, que não dispara o pedido de aceite na câmera.
- **Handshake:** `GET` em HTTP/1.0 com `User-Agent: SEC_RVF_<MAC>` ou `SEC_DSC_<MAC>`. A câmera mostra o pedido de aceite.
- **Depois:** `SUBSCRIBE` (callback `:8059/evetSub`) e SOAP `ContentDirectory:1#<Ação>`. Ao desconectar, `UNSUBSCRIBE` com o `SID`, como faz o app oficial.
- **Receber:** `HEAD /sp/control` na 8100 com `NTS : alive`, e a câmera faz `POST` dos arquivos na 18100 do celular. Ao parar, `NTS : byebye`.
- **Transporte:** HTTP direto sobre TCP (`react-native-tcp-socket`), porque a câmera exige HTTP/1.0 e cabeçalhos como `Data-Server : …`. O vídeo AVI é desmultiplexado para H.264 e entregue ao VLC por um proxy local.

Código: `src/lib/camera/` (protocolo) e `src/lib/net/` (HTTP, SSDP, servidor, proxy).

## Rodar

O app usa módulos nativos (TCP/UDP, VLC e módulos locais), então **não roda no Expo Go**. É preciso um development build.

```bash
npm install
npx expo run:ios
```

```bash
npx expo run:android
```

Também dá para compilar na nuvem com `npx eas-cli@latest build --profile development`.

## Observações

- **iOS e multicast:** enviar ou receber multicast exige o entitlement `com.apple.developer.networking.multicast`, que a Apple aprova sob pedido. Sem ele, o SSDP não funciona no iPhone e o app usa a busca por HTTP. A opção "Conectar sem resposta SSDP" vem ligada.
- **Android sem internet:** o módulo `modules/wifi-bind` prende o app à rede Wi‑Fi da câmera, para que nada saia pelos dados móveis.
- **Aceite na câmera:** a câmera espera o aceite **sem timeout**. Tenha a câmera à mão ao conectar.
