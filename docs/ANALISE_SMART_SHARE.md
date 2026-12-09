# Análise do compartilhamento Wi‑Fi ("Smart Share") — Samsung WB30F

Continuação de `../ANALISE_WB30F.md`. Data: 2026-12-07. Firmware FW 1310151.

Esta análise junta duas fontes:
- **estática:** as seções 1–5 descomprimidas com `tools/wb30f_unpack.py`, concatenadas e alinhadas em 0x200, com base em `0xA0000000` (a mesma convenção dos outros documentos), desmontadas com capstone;
- **ao vivo:** a câmera conectada por Wi‑Fi neste momento (PC em `192.168.102.11`, câmera em `192.168.102.1`), sondada **só de forma passiva ou com User‑Agent comum**.

Legenda: **Observado** = visto nos bytes ou na rede; **Inferido** = dedução; **Desconhecido** = precisa testar.

> **Atualização:** a **seção 8** traz o protocolo real, capturado no celular com o app oficial. Ela tem precedência sobre as inferências das seções anteriores, onde houver conflito. A **seção 9** compara com a série NX300 (op-co.de), o SamsungCameraDownloader e o APK.

---

## 0. O nome "Smart Share" não existe no firmware

| Busca | Resultado |
|---|---|
| `Smart Share` / `SmartShare` em ASCII, UTF‑16 BE/LE, no código e no `SF_RESOURCE` (todos os idiomas) | **nenhuma ocorrência** (Observado) |
| Recursos de compartilhamento que existem | **MobileLink**, **Remote Viewfinder**, **TV Link / AllShare (Play)**, **AutoShare**, Backup automático, E‑mail, SNS & Nuvem (Observado) |
| Nome interno do MobileLink | **SmartPhone Link (SPL)**: classes `CUiModeSmartPhoneLink` / `CGuiModeSmartPhoneLink`, flag `gSmartphoneLinkStarted`, menu `FD_MODE_NETWORK_SMARTPHONE_LINK` (Observado) |

Em pt‑BR a interface mostra "MobileLink", "Iniciar Remote Viewfinder", "AllShare", "AutoShare" e "Compartilhar".

**Confirmado pelo usuário:** o "Smart Share" é o **MobileLink** (interno: SmartPhone Link / SPL). Ele está descrito na seção 2.

As outras funções de compartilhamento (TV Link e AutoShare) ficam nas seções 3 e 4 só como contexto, porque usam o mesmo servidor.

---

## 1. Arquitetura comum: um único servidor UPnP/DLNA com "modo"

**Observado:**
- Uma pilha UPnP da Samsung ("SMP"; cabeçalho `SERVER: SHP, UPnP/1.0, Samsung UPnP SDK/1.0`) sobe um **MediaServer DMS** com `ContentDirectory:1` e `ConnectionManager:1`.
- Portas: SSDP 1900, HTTP UPnP **7676**, streaming/transferência **7679**.
- A pasta compartilhada vem da configuração: `<SHARED-MEDIA-FOLDER-PATH>I:/DCIM</…>` ou `J:/DCIM`, ou seja, o cartão ou a memória interna.
- O que o servidor faz depende de um **byte de modo global em `0xa0d38f70`**:
  - getter `0xa031c784`;
  - setter `0xa031c790`;
  - flags vizinhas em `+2` e `+6` (getters `0xa031c7a8` e `0xa031c7c0`).

| Valor | Modo | Evidência |
|---|---|---|
| 0 | parado / DMS genérico | gravado na finalização em `0xa033b958` |
| 1 | **TV Link / AllShare** (DMS para TVs, com lista de MACs) | ramo de `DescriptionRequestReceived` em `0xa034e024` que usa `Find/AdddTvLinkDeviceToList` |
| 2 | **MobileLink (SmartPhone Link)** | ramo em `0xa034dc08`; exige UA `SEC_DSC`; `DlnaSPLWaitingUserStartEvent` |
| 3 | **Selective Push** (envio de fotos escolhidas) | gravado em `DlnaSelectivePush_ServerStart` (`0xa031e5f0`) |
| 4 | **Remote Viewfinder** | gravado em `0xa033b188`; ramo em `0xa034e5fc`; exige UA `SEC_RVF` |

Outro uso do modo: a função `0xa03a222c` escolhe um parâmetro de capacidade, `0x28` no modo 4 e `0x24` nos modos 1 e 2. **Inferido:** é um timeout ou limite de conexões.

### 1.1 `UPnPControlDevice::DescriptionRequestReceived` (`0xa034dbb0`)

É a porta de entrada: todo cliente começa pedindo a descrição do device (`GET /smp_2_`). Fluxo reconstruído:

```
modo = [0xa0d38f70]
se modo == 2 (MobileLink):
    UA começa com "SEC_DSC" (strncmp 7)?  não → serve a descrição normalmente (200)
    sim → já existe telefone conectado (gSmartphoneLinkStarted)? → loga "other phone is connected…"
          senão → nome do cliente = UA depois de "SEC_DSC_" (ou "UNKNOWN")
                  pega o MAC do cliente pelo IP (falha → log e segue)
                  DmsSendEventToUI(0x701, MAC, nome)   → popup na câmera
                  DlnaSPLWaitingUserStartEvent()        → BLOQUEIA até o usuário responder
                  YES → serve a descrição; NO → encerra
se modo == 1 e flag(+2) == 0 (TV Link):
    pega o UA e o MAC do cliente
    MAC igual ao do cliente atual? → segue com a sessão atual
    senão → FindTvLinkDeviceFromList(MAC)
            não achou → AdddTvLinkDeviceToList; achou → GetTypeTvLinkDeviceFromList
            tipo 0/novo → "(Send to UI)": DmsSendEventToUI(0x408, 1, MAC, UA) → popup
                          "aceitar uma vez / sempre / não"
            tipo 1 (permitido) → serve a descrição (200)
            senão → 401 Unauthorised
se modo == 4 (RVF):
    UA começa com "SEC_RVF"?  não → URL é /smp_3_? sim → atende; não → 401 Unauthorised
    sim → controle de "Second Phone"; DlnaRVFWaitingUserStartEvent (popup + espera)
outros → serve a descrição
```

A resposta HTTP é montada pelo mesmo bloco (`0xa03a6b44` → `0xa03a46b8`), com o código em `fp = 0x191` (401) ou 200.

**Consequência prática (Inferido, com base no código):**
- Nos modos MobileLink e RVF, a autorização é **só o prefixo do User‑Agent mais um clique na tela**. Não há senha nem token.
- No TV Link, a autorização é **o MAC do cliente**, guardado numa lista "permitir sempre", e também passa por um popup.
- Nos três casos o popup **bloqueia** a thread do servidor enquanto espera a resposta. Isso explica o travamento já registrado com o RVF: se o evento de confirmação não chega, a thread fica presa.

---

## 2. MobileLink (SmartPhone Link) = "Smart Share"

**Observado (strings e eventos):**
- Interface: "Iniciar 'Samsung MobileLink' no smartphone", "Conectar ao smartphone", "Você pode copiar fotos da câmera para o seu smartphone", "Todos os arquivos" / arquivos selecionados, "O smartphone irá exibir apenas os arquivos selecionados".
- Eventos de UI: `onEventSPLStartDB` / `…DBResult` / `…DBComplete` (montagem do banco de mídia), `onEventSPLAppStarted`, `onEventSPLAppAccept`, `onEventSPLCancel`, `onEventSPLExit`.
- Sub‑modo **Selective Push**: `onEventSPL_SelectivePush_SVRStart` / `APPConnect` / `APPStart` / `SendFile` / `SendProgress` / `SendCompleted` / `SendFail` / `SendCancel` / `Exit`.
- Soft AP: `CUiModeSmartPhoneLink::softap_create_proc`; SSID no padrão `AP_SSC_<modelo>_0-…`.
- DHCP: a tabela de gateways tem `192.168.101.1` … `192.168.105.1`. A câmera atual usa `192.168.102.1`.

**Inferido: como funciona o compartilhamento.**
1. A câmera cria o AP e sobe o DMS. Com "Todos os arquivos", o banco de mídia (`StartDB`) indexa todo o DCIM; com seleção, só os arquivos marcados.
2. O app manda `GET /smp_2_` com `User-Agent: SEC_DSC_<nome>` e a câmera mostra o popup.
3. Depois do "Sim", o app usa o **ContentDirectory padrão** (`Browse`) no control URL e baixa as fotos por HTTP GET nas URLs de `<res>`, provavelmente na porta 7679.
4. **Selective Push:** a câmera faz o envio ativo dos arquivos escolhidos para o app (`SendFile` / `SendProgress`). Os detalhes estão na seção 2.2.

### 2.1 Início do modo e espera pela confirmação (Observado, desmontado)

**`DlnaSmartphoneLinkStart` (`0xa031e094`)**, com o marcador de build "last modify : 20130319":
1. grava **modo = 2** em `0xa0d38f70` (`mov r0,#2; strb r0,[r1]` em `0xa031e0c0`);
2. chama `0xa034a898` com o 3º argumento, provavelmente a configuração de pasta ou seleção (**Inferido**);
3. cria o event flag **`gDlnaSPLEventFlag`** em `0xa13c3b18`, se ainda não existir;
4. cria a task do DMS com entrada `0xa031c94c` (`DlnaDmsStartThread`) e a inicia.

O encerramento é `DlnaSmartphoneLinkTerminate`, que para o DMSApp, o SMPHTTP e o SMP.

**`DlnaSPLWaitingUserStartEvent` (`0xa0320e60`)**, chamada pelo handler da descrição:
- chama `CamEventFlagGet(gDlnaSPLEventFlag, 0xFFFF, …)` com **timeout `-1`** (`mvn r3,#0` → `[sp]`), ou seja, **espera infinita**;
- depois limpa o flag;
- o bit 0 do resultado escolhe entre `SMARTPHONELINK_USERCONFIRM_YES` e `_NO`.

**Consequência:** a thread do servidor HTTP/UPnP fica presa até o usuário apertar Sim ou Não na câmera. Não há timeout, então qualquer cliente com `SEC_DSC_` que não seja respondido trava o servidor, como acontece no RVF.

Também há trava para **um telefone por vez**: com `gSmartphoneLinkStarted ≠ 0` (em `0xa0d3a120+4`), outro UA `SEC_DSC_` diferente do atual recebe o log "other phone is connected…" e não ganha popup.

### 2.2 Selective Push: protocolo próprio sobre HTTP (Observado nas strings)

Este é o envio de fotos escolhidas na câmera para o celular. Não usa DLNA, e o sentido dos papéis se inverte:

| Etapa | Detalhe |
|---|---|
| Servidor de descoberta na câmera | task `SP_DiscoveryServer_Task`; endpoint **`/sp/control`**; responde com `Server: Selective Push` e `text/xml;charset=utf-8` |
| Pedido do celular | `User-Agent` tem que ser **`SEC_SP_…`**; cabeçalhos `HOST-PNumber` (número do telefone) e `Data-Server: alive` / `byebye`; aceita `Range` |
| Registro do cliente | a câmera loga porta, MAC, IP e número do telefone do cliente ("client packet") |
| Confirmação | popup na câmera (`CONFIRM_OK` / `CONFIRM_NO`), via `SelectivePushWaitingUserStartEvent` |
| Envio | a câmera vira **cliente HTTP** do celular (`http://%s:%d`, IP e porta informados pelo app) e faz `POST /mnt/sdcard/DCIM/Camera/SamsungSmartCamera/<arquivo> HTTP/1.1`, com `User-Agent: SEC_SP_…`, `Content-Type` `image/jpeg` ou `video/mp4`, `Content-Length` e `Expect: 100-Continue` |
| Resposta do celular | status, mais `Sub-ErrorCode`; trata `STREAM_EXCEED_STORAGE_SPACE` e `STREAM_FAIL` |
| Controle | `DlnaSelectivePush_ServerStart` / `SendFile` / `Cancel` / `Close` / `Terminate` / `SetConnectionState` |

O caminho `/mnt/sdcard/DCIM/Camera/SamsungSmartCamera/` é o destino **no Android**: a câmera diz ao app onde gravar.

**Desconhecido:** a porta TCP do `/sp/control`, que não estava aberta na varredura porque a câmera não estava em MobileLink; o corpo XML do pedido e da resposta; e se o popup do Selective Push também espera sem timeout.

### 2.3 Implicações para um cliente no PC

- **Esperando o app, não há o que navegar (testado, seção 5.4).** Com o MobileLink ativo e sem o app oficial conectado, a câmera só abre a 7676 e responde **404** a todos os caminhos; não há descrição, SCPD nem SSDP. Um cliente passivo no PC não tem por onde entrar neste estado.
- **A leitura não é livre.** O acesso só deve começar depois do handshake `SEC_DSC_` + aceite na tela — e esse aceite **não tem timeout** (seção 2.1), com o mesmo risco de travar a câmera do RVF. Por isso não se deve mandar `SEC_DSC_` de um cliente próprio.
- **Receber o Selective Push no PC:** exige implementar o servidor HTTP que recebe os POSTs e falar `/sp/control` com `SEC_SP_`. Esse caminho passa pelo popup, então só deve ser tentado depois de confirmar que a espera tem timeout ou que o popup é respondido na tela.
- **Desconhecido:** se, depois que o app parear e o DCIM for indexado, os `/smp_N` passam a responder a um UA comum. Fechar isso exige capturar o tráfego do app oficial.

## 3. TV Link / AllShare — DMS para TVs e PCs

**Observado:**
- Mensagens `NW_TVLINK_CONFIRM_Q_ACCEPT_DEVICE` com as respostas `ACCEPT_ONCE` / `ACCEPT_ALWAYS` / `ACCEPT_NO`.
- Configuração "Permitir todos / Somente dispositivos permitidos".
- `DlnaTVLinkStart` / `DlnaTVLinkTerminate`; evento `onEventTvlinkDBComplete`.
- `NW_TVLINK_PLAY_FILE`; "NW_TV_LINK_BEING_SHARED".
- A câmera também tem um User‑Agent próprio de cliente, `SEC_DSC_Samsung User-Agent DLNADOC/1.50`.

**Inferido:** é um DMS DLNA padrão. Qualquer TV ou player DLNA (LG SmartShare, VLC, Windows Media Player) navega o DCIM depois que o MAC é aceito na tela da câmera. Com "aceitar sempre", o MAC fica gravado e as próximas conexões não mostram popup.

## 4. AutoShare

**Observado:** `[WIFI HOT KEY]AUTO SHARE`, `MENU_SETTINGS_AUTOSHARE`, `FD_AUTOSHARE_ON/OFF`, "AutoShare só está disponível no modo de Fotografia", "Esse modo de fotografia não é compatível com a funcionalidade AutoShare".

**Inferido:** a cada disparo, a câmera envia a foto ao celular pareado pelo mesmo canal do SmartPhone Link (Selective Push). Os detalhes são **Desconhecidos**.

---

## 5. Observado ao vivo

### 5.1 Primeira sessão (câmera numa tela Wi‑Fi não‑MobileLink)

| Teste | Resultado |
|---|---|
| Rede | câmera é o AP; gateway/DHCP `192.168.102.1`; PC recebeu `.11` |
| `ping` | ~10 ms |
| Varredura TCP (portas comuns) | abertas só **7676** e **7679** |
| M‑SEARCH SSDP | **sem resposta** |
| Escuta passiva SSDP | `NOTIFY ssdp:alive` a cada ~1 s: `LOCATION: http://192.168.102.1:7676/smp_2_`, `uuid:875b56a0-183a-10b5-ac32-ce40fc94db84`, tipos `MediaServer:1`, `ContentDirectory:1`, `ConnectionManager:1`, `CACHE-CONTROL: max-age=1810` |
| `GET :7676/` (UA comum) | `404 Not Found` |
| `GET :7679/` (UA comum) | `400 Bad Request` (servidor de stream/arquivos vivo) |
| `GET :7676/smp_2_` (UA comum) | **`401 Unauthorised`**; a câmera continuou respondendo |

### 5.2 Segunda sessão (MobileLink ativo, confirmado pelo usuário)

| Teste (UA comum `Mozilla/5.0`) | Resultado |
|---|---|
| Rede / portas | igual: câmera `.1`, PC `.11`, só 7676 e 7679 abertas |
| `GET :7676/smp_1_` | `404` |
| `GET :7676/smp_2_` (descrição do device) | **`401 Unauthorised`** |
| `GET :7676/smp_3_` | **`200 OK`**, 9441 bytes — é o **SCPD** do ContentDirectory |
| `GET :7676/smp_4_`, `/smp_5_` | **timeout** (sem resposta); não insistir |
| `GET :7679/livestream.avi` | **`206 Partial Content`** (endpoint de stream respondeu) |
| Câmera | continuou viva o tempo todo (ping ~10 ms) |

**O SCPD de `/smp_3_`** lista as ações do serviço, que é **um só** misturando DLNA e controle de câmera:
- padrão ContentDirectory: `Browse`, `GetSystemUpdateID`, `GetSearchCapabilities`, `GetSortCapabilities`;
- controle de câmera (as mesmas do RVF): `GetInfomation`, `GetIP`, `SetResolution`, `SetStreamQuality`, `ZoomIN`/`ZoomOUT`/`SetZoom`/`GetZoom`, `AF`/`MULTIAF`/`AFRELEASE`, `Shot`/`ShotWithGPS`, `SetFlash`, `SetLED`, `ReleaseSelfTimer`.

### 5.3 Correção: as sessões 5.1 e 5.2 eram RVF, não MobileLink

O usuário confirmou depois que, nas duas primeiras sessões, a câmera estava no **Remote Viewfinder**, não no MobileLink. Então o `401` em `/smp_2_`, o `200` em `/smp_3_` (SCPD com as ações de câmera), o `206` em `livestream.avi` e o `NOTIFY` SSDP a cada ~1 s são o comportamento do **RVF**. A seção 5.4 traz o MobileLink de verdade.

### 5.4 MobileLink de verdade (confirmado pelo usuário, câmera esperando o app)

| Teste (UA comum) | Resultado |
|---|---|
| Soft AP / subnet | **muda a cada ciclo**: observado `192.168.104.x` e depois `192.168.101.x` (a tabela de gateways do firmware é `.101`–`.105`). Câmera no `.1` do subnet do momento |
| `ping` | responde (~5–20 ms) |
| Portas abertas | **só 7676**; a **7679 fica fechada** (sem servidor de stream, ao contrário do RVF) |
| SSDP `NOTIFY` / M‑SEARCH | **nenhum** anúncio em ~14 s (no RVF havia `NOTIFY` a cada ~1 s) |
| `GET :7676/smp_1_` … `/smp_3_`, `/smp_6_`, `/smp_7_`, `/`, `/description.xml`, … | **todos `404`** (nenhum travou) |

**Interpretação:**
- No MobileLink **esperando o app**, a câmera sobe o servidor HTTP em 7676, mas **não expõe descrição, SCPD nem árvore navegável**, e **não se anuncia** por SSDP. Ela fica à espera de o app oficial iniciar o handshake (`SEC_DSC_` → popup → `DlnaSmartphoneLinkStart` monta o banco de mídia).
- Portanto, um cliente passivo no PC **não tem o que navegar** neste estado: não há `/smp_N` válido, e os caminhos comuns dão 404.
- A troca de subnet a cada ciclo bate com o `softap_create_proc` recriando o AP.
- **Desconhecido:** se, depois que o app oficial parear e a câmera indexar o DCIM, os endpoints `/smp_N` passam a responder a um UA comum. Isso só dá para ver capturando o tráfego do app.

### 5.5 Tentativa de handshake `SEC_DSC_` (a pedido do usuário)

| Passo | Resultado |
|---|---|
| `GET :7676/smp_2_` com `User-Agent: SEC_DSC_MacBook` | **`404` imediato** (19 ms). Nenhum popup na câmera, nada travou |
| M‑SEARCH SSDP para a câmera | sem resposta |
| Varredura `/smp_0_` … `/smp_40_` (UA comum) | **todos `404`** |
| Monitoramento de 90 s (1×/s) | estável em `192.168.101.1`, só 7676, tudo 404; às 11:55:44 a câmera **derrubou o AP** e o Mac voltou para a rede de casa |

**Por que o handshake não pegou (Observado no firmware):**
- O handler que reconhece `SEC_DSC_` (`DescriptionRequestReceived`) só roda para a URL de descrição de um device **registrado**. No estado "esperando o app" não há nenhum `/smp_N_` registrado, então o servidor HTTP responde 404 antes de chegar ao handler.
- O registro do DMS acontece em `DlnaSmartphoneLinkStart` (`0xa031e094`), cujo **único chamador** é o handler de UI `onEventSPLStartDB` (`0xa064ba8c`, passa `/DCIM`). A associação Wi‑Fi sozinha não dispara esse evento.
- O tratamento de "estação associou" no `CUiModeSmartPhoneLink` (evento `0x12C`, em `0xa064c89c`) formata o MAC de quem conectou e o compara com um MAC guardado nas configurações (`[0xa024bb50]+0x83c`). Na primeira associação ele só liga uma flag (`+0xa34`); depois disso muda a tela (estados `0x44`, `0x46`). **Desconhecido:** qual passo seguinte o app oficial dava para levar ao `StartDB`.
- A câmera recria o soft AP periodicamente (subnet `.104` → `.101` …), o que bate com a instabilidade relatada.

### 5.5b RVF com o app oficial conectado (observado passivamente)

| Teste | Resultado |
|---|---|
| Rede | câmera `192.168.102.1`; o Mac recebeu `.12` (o `.11` ficou com o celular) |
| Portas da câmera | 7676 e 7679 abertas |
| SSDP (15 s, toda a sub‑rede) | **nenhum** `NOTIFY` — sem app a câmera anunciava a cada ~1 s; com o app conectado ela **para de anunciar** |
| `GET /smp_2_` / `/smp_3_` (UA comum, do Mac) | `401` / `200`, igual a antes |
| Celular `.11` | não responde a ping; ARP fica `incomplete` |

**Interpretação:** a câmera isola os clientes do soft AP (o Mac não fala com o celular na camada 2), então o tráfego app↔câmera **não é observável a partir do Mac**. O fim dos `NOTIFY` depois que o app conecta bate com `gRVFStarted` (sessão aberta, sem procurar novos clientes). Não foi enviado `SEC_RVF_` do Mac: com uma sessão ativa ele cairia no ramo "Second Phone Connected".

Para ver o handshake real é preciso capturar **no próprio celular**:
- **Android:** PCAPdroid (captura sem root, gera .pcap) com o app Samsung aberto;
- **iPhone:** pelo Mac, com o iPhone no cabo, `rvictl -s <UDID>` cria a interface `rvi0`; aí `sudo tcpdump -i rvi0 -w app.pcap` (precisa da senha de administrador).

### 5.6 Modo 3 = Selective Push

`DlnaSelectivePush_ServerStart` (`0xa031e5b8`) grava **modo = 3** no mesmo byte `0xa0d38f70` e inicia o servidor SP com o nome do device ("Camera"). No envio, a câmera copia o **IP e a porta do celular** (valor padrão `0x46b4` = 18100, sobrescrito pelo que o app informa) e conecta nele para o `POST` dos arquivos (`0xa033e86c` → `0xa036fd2c`). A porta em que a câmera escuta o `/sp/control` continua **Desconhecida**.

### 5.7 RVF × MobileLink (observado)

| | RVF | MobileLink (esperando o app) |
|---|---|---|
| Subnet observado | `192.168.102.1` (estável) | `.104`, depois `.101` (muda) |
| Porta 7676 (UPnP HTTP) | aberta | aberta |
| Porta 7679 (stream) | aberta (`livestream.avi` → 206) | fechada |
| SSDP `NOTIFY` | a cada ~1 s | nenhum |
| `/smp_2_` (descrição) | 401 | 404 |
| `/smp_3_` (SCPD) | 200 | 404 |

---

## 6. Riscos e regras de teste

- **Não enviar** `SEC_RVF_` nem `SEC_DSC_` de cliente próprio. Os dois caminhos entram numa espera bloqueante por evento de UI, e no RVF isso já **travou a câmera**, que só voltou desligando e ligando.
- No TV Link, o popup aparece para MAC novo. Se for aceito (de preferência "uma vez"), o caminho segue como DLNA padrão e deve ser seguro. **Desconhecido:** se recusar ou deixar o popup expirar também trava.
- Sondagem segura até agora: escuta SSDP, ping, varredura de portas e GET com UA comum em `/smp_2_` e `/smp_3_`.
- **Não sondar `/smp_4_` nem `/smp_5_`:** a requisição trava (timeout). Use só os endpoints conhecidos.

## 7. Próximos passos sugeridos

1. **Capturar o tráfego do app oficial** (Samsung MobileLink / Smart Camera) num celular, ou ler o APK. É o caminho sem risco para descobrir o sufixo real do `SEC_DSC_`, o conteúdo da descrição em `/smp_2_`, a control URL e o XML do Selective Push em `/sp/control`. Como a descrição é 401‑gated, não dá para obter isso só com o PC.
2. Estático: achar no firmware a control URL e a porta do `SP_DiscoveryServer_Task` (bind/listen), e ver se `SelectivePushWaitingUserStartEvent` tem timeout.
3. Só depois de 1/2, com o protocolo conhecido e sabendo que a espera é respondida na tela, avaliar um cliente próprio.

Já respondido: `DlnaSPLWaitingUserStartEvent` (`0xa0320e60`) **não tem timeout** (espera `-1`), então não se deve mandar `SEC_DSC_` de um cliente próprio. E, ao contrário da suposição inicial, **a leitura não é livre no modo 2**: `/smp_2_` deu 401 com o MobileLink ativo (seção 5.2).

## Endereços úteis

| Endereço | O quê |
|---|---|
| `0xa034dbb0` | `UPnPControlDevice::DescriptionRequestReceived` |
| `0xa0d38f70` | byte de modo DMS (getter `0xa031c784`, setter `0xa031c790`) |
| `0xa031c7cc` | `DmsSendEventToUI` |
| `0xa031e094` | `DlnaSmartphoneLinkStart` (grava modo=2, cria `gDlnaSPLEventFlag`, inicia o DMS) |
| `0xa031d9d8` | `DlnaTVLinkStart` (grava modo=1; o 2º argumento vai para a flag `+2`) |
| `0xa031c94c` | `DlnaDmsStartThread` |
| `0xa0320e60` | `DlnaSPLWaitingUserStartEvent` (espera sem timeout no flag `0xa13c3b18`) |
| `0xa0d3a120+4` | `gSmartphoneLinkStarted` |
| `0xa0321254` / `0xa032136c` / `0xa03215e8` | `Find` / `Add` / `GetType` `TvLinkDevice` na lista |
| `0xa034df18` / `0xa034df70` | strings `SEC_DSC` / `SEC_DSC_` |
| `0xa034e8c0` / `0xa034e8dc` | strings `SEC_RVF` / `SEC_RVF_` |
| `0xa034ed70` | `/smp_3_` (no RVF é o SCPD, liberado sem UA; ver seção 8) |
| `0xa033b16c` / `0xa033b8d8` | início do RVF (modo=4) / finalização (modo=0) |

---

## 8. Protocolo real, capturado com o app oficial (2026-12-07)

**Como foi capturado:** Galaxy J2 Prime (SM‑G532MT, Android 6.0.1, root via Magisk), app `com.samsungimaging.connectionmanager` 1.4.0 (2018‑07‑03). `tcpdump -i any -A` no celular, transmitido para o Mac por `adb exec-out` (o tcpdump 4.5.1 do aparelho não grava pcap com `-w`). Filtro: redes da câmera (`192.168.96.0/19`) e SSDP. Evidências sem vídeo nem fotos em [`captura_app_2026-12-07/`](captura_app_2026-12-07/): `linha_do_tempo_http.txt` e `corpos_xml.txt`.

Três sessões, uma por modo. Cada modo recria o soft AP numa sub‑rede diferente:

| Sessão | Sub‑rede | Horário |
|---|---|---|
| Remote Viewfinder | `192.168.102.x` | 13:19:45–13:20:53 |
| MobileLink, "Todos os arquivos" | `192.168.101.x` | 13:21:06–13:21:30 |
| MobileLink, envio selecionado (Selective Push) | `192.168.104.x` | 13:21:41–13:22:22 |

Em todos os casos o celular recebe `.11` por DHCP da câmera (`.1`).

### 8.1 Remote Viewfinder (Observado)

1. **Descoberta:** o app manda `M-SEARCH * HTTP/1.1`, `ST: ssdp:all`, para `239.255.255.250:1900` (3×). A câmera responde por unicast com `LOCATION: http://192.168.102.1:7676/smp_2_`.
2. **Handshake:** `GET /smp_2_ HTTP/1.0` com **`User-Agent: SEC_RVF_02:00:00:00:00:00`**, ou seja `SEC_RVF_` + MAC do celular. No Android 6 o MAC exposto às apps é o falso `02:00:00:00:00:00`. Resposta `200` com a descrição em 120 ms: `friendlyName` `[Camera]WB30F`, `modelName` `SP1`, `controlURL /smp_4_`, `eventSubURL /smp_5_`, `SCPDURL /smp_3_`.
3. `GET /smp_3_` (SCPD, sem UA especial).
4. **Eventos:** `SUBSCRIBE /smp_5_` com `CALLBACK: <http://<celular>:8059/evetSub>` (grafia do app: "evetSub") → `SID: uuid:…`. A câmera manda logo um `NOTIFY` com `SystemUpdateID` e **`RVF_FLASH_STATUS`**.
5. **Controle:** `POST /smp_4_ HTTP/1.0`, `SOAPACTION: "urn:schemas-upnp-org:service:ContentDirectory:1#<Ação>"`, envelope SOAP 1.1 comum. O primeiro é sempre `GetInfomation`.
6. **Vídeo:** `GET /livestream.avi HTTP/1.1` na porta 7679 (`User-Agent: Lavf/55.19.104`, ou seja, o ffmpeg do app; `Range: bytes=0-`). Resposta `206 Partial Content`, `video/x-avi`.
7. **Fim:** o app renova o `SUBSCRIBE` com o `SID` e recebe `404`: a sessão já foi encerrada.

**Envelope (exemplo real):**
```xml
<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
   <s:Body>
      <u:GetInfomation xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"></u:GetInfomation>
   </s:Body>
</s:Envelope>
```

**Resposta do `GetInfomation` (WB30F):**
- resoluções de foto 4608×2592 e 1920×1080;
- flash `off` / `auto` (padrão `auto`);
- zoom de 0 a 10;
- `AVAILSHOTS` 225 e `ROTATION` 0;
- qualidade do stream `high` / `low`;
- `QualityHighUrl` `http://192.168.102.1:7679/livestream.avi` e `QualityLowUrl` `…/qvga_livestream.avi`.

**Ações observadas (argumento → resposta):**

| Ação | Envio | Resposta |
|---|---|---|
| `MULTIAF` | — | `<AFSTATUS>2x2,2x1</AFSTATUS>` (zonas de AF) |
| `ReleaseSelfTimer` | `<RELEASETIMER>0</RELEASETIMER>` | vazio |
| `ZoomIN` / `ZoomOUT` | — | `<CURRENTZOOM>n</CURRENTZOOM>`; leva ~1,4–2,4 s |
| `SetFlash` | `<FLASHMODE>off</FLASHMODE>` | vazio |
| `SetLED` | `<LEDTIME>2</LEDTIME>` | vazio |
| `SetResolution` | `<RESOLUTION>1920x1080</RESOLUTION>` | `<AVAILSHOTS>2691</AVAILSHOTS>` |
| `Shot` | `<REQUESTIMAGE>0</REQUESTIMAGE>` | `<AFSHOTRESULT>http://…:7679/DCIM/100PHOTO/SAM_1082.JPG</AFSHOTRESULT>`, `AVAILSHOTS`, `CURRENTFLASHSETTING`; leva ~4,5–5,4 s |

Depois do `Shot`, o app baixa a miniatura com `GET /DCIM/100PHOTO/SAM_1082.JPG_SM` na 7679 (`image/jpeg`, ~36 KB). Na prática, o disparo remoto é `MULTIAF` seguido de `Shot`.

### 8.2 MobileLink, "Todos os arquivos" (Observado)

1. **SSDP na porta 1901, não na 1900.** O app manda `M-SEARCH`, `ST: ssdp:all`, `MX: 3`, `HOST: 239.255.255.250:1901` para `239.255.255.250:1901`, e a câmera responde e manda `NOTIFY` nessa mesma porta. É por isso que as sondagens das seções 5.4–5.5 não ouviam nada.
2. **Numeração diferente:** `LOCATION: http://192.168.101.1:7676/smp_6_`. O UUID também é outro (`0f7f4900-005c-1000-b18e-2013e0fb4010`, `modelName` `WM Media Server`). Os `/smp_N_` são atribuídos em sequência pela pilha SMP e mudam com o modo e a ordem de uso. **O cliente tem que ler o `LOCATION` do SSDP**, nunca supor `/smp_2_`.
3. **Handshake:** `GET /smp_6_ HTTP/1.0` com **`User-Agent: SEC_DSC_02:00:00:00:00:00`**. Responde `200` em 0,8 s, depois do aceite na tela da câmera.
4. `GET /smp_10_` (SCPD) e `SUBSCRIBE /smp_12_` (callback `:8059/evetSub`). O `NOTIFY` traz `TransferIDs`, `ContainerUpdateIDs` e `SystemUpdateID`.
5. **Navegação:** `POST /smp_11_` com `Browse` (`BrowseDirectChildren`, `Filter *`, `RequestedCount 100`):
   - `ObjectID 0` → contêineres `1` e `3`;
   - `ObjectID 1` → itens de foto (resposta de 57 KB);
   - `ObjectID 3` → vazio (provavelmente vídeos).
6. **Itens DIDL:** id `1$60`, com dois `<res>` na 7679:
   - original: `http://…:7679/smp000004102551.jpg`, `JPEG_LRG`, 4608×2592, com `size`;
   - miniatura: `http://…:7679/smpthumb000005102553.jpg`, `JPEG_TN`, 160×120.
7. **Download:** `GET /smp…jpg HTTP/1.1` na 7679 (`User-Agent: Dalvik/2.1.0 …`, sem UA especial) → `200`, `image/jpeg`; as originais têm ~1,8 MB.
8. Fim: renovar o `SUBSCRIBE` devolve `404`.

### 8.3 MobileLink, envio selecionado (Selective Push) (Observado)

1. Não houve SSDP capturado nesta sessão. O app vai direto à câmera em `.1`, **porta 8100**:
   ```
   HEAD /sp/control HTTP/1.1
   User-Agent: SEC_SP_02:00:00:00:00:00
   Data-Server : 192.168.104.11:18100
   Data-Port : 18100
   HOST-PNumber : none
   ```
   (os cabeçalhos levam um espaço antes dos dois‑pontos). A câmera responde `200 OK`, `Content-Type: text/xml;charset=utf-8`, `Content-Length: 0`.
2. O app abre um **servidor HTTP na porta 18100**, a mesma `0x46b4` achada no firmware.
3. A câmera vira cliente e envia cada foto em sequência:
   ```
   POST /mnt/sdcard/DCIM/Camera/SamsungSmartCamera/SAM_1050.JPG HTTP/1.1
   User-Agent: SEC_SP_WB30F
   Content-Type: image/jpeg
   Content-Length: 3911366
   Expect: 100-Continue
   ```
   O app responde `100 Continue`, recebe o corpo e responde `200 OK` com `Sub-ErrorCode: 0`.
4. Duas fotos (SAM_1050 e SAM_1051, ~3,9 MB cada) levaram ~4 s cada.

Na captura, o ponto de entrada não passou pelo `/mode/control` nem pelo `SEC_RVF_ML_`, que existem no APK. **Desconhecido** quando o app os usa (talvez em câmeras NX, ou no AutoShare).

### 8.4 Correções às seções anteriores

- `/smp_4_` e `/smp_5_` (no RVF) são o **controle** e os **eventos**. O `GET` neles ficava pendurado porque esperam `POST` e `SUBSCRIBE`; não havia nada de perigoso nisso (seção 5.2).
- O SSDP "ausente" no MobileLink (5.4–5.5) era a **porta 1901**.
- No MobileLink a descrição não é `/smp_2_`; a varredura `/smp_0_`–`/smp_40_` da seção 5.5 incluiu `/smp_6_` e deu 404. **Inferido:** naquele momento o DMS ainda não tinha sido registrado, e na sessão do app ele já existia quando o `M-SEARCH` chegou. Não deu para saber se o `M-SEARCH` na 1901 é o gatilho.
- O sufixo do User‑Agent é o **MAC do cliente** no formato `aa:bb:cc:dd:ee:ff`. A câmera também pega o MAC real pela tabela ARP (seção 1.1). **Desconhecido:** se a combinação UA sem MAC / MAC divergente explica o travamento antigo com o cliente próprio no RVF.
- O primeiro pedido de cada modo leva o UA especial. Os seguintes (SCPD, SOAP, downloads) usam UA comum ou nenhum: a autorização fica ligada ao cliente (IP/MAC), não a cada requisição.

### 8.5 Sequência mínima para um cliente no PC (Inferido da captura)

**Remote Viewfinder:**
1. Entrar no AP e mandar `M-SEARCH` na 1900.
2. Mandar `GET <LOCATION>` com `User-Agent: SEC_RVF_<MAC do PC>` e aceitar na câmera.
3. `SUBSCRIBE` no `eventSubURL` (opcional, mas o app sempre faz).
4. `POST GetInfomation` no `controlURL`.
5. `GET` na `QualityHighUrl` ou `QualityLowUrl` → AVI H.264 (o app toca com ffplay).

**MobileLink:**
1. Mandar `M-SEARCH` na **1901**.
2. Mandar `GET <LOCATION>` com `SEC_DSC_<MAC>` e aceitar na câmera.
3. `Browse` 0 → 1 e `GET` das URLs `<res>`.

**Selective Push:**
1. Abrir um servidor HTTP na 18100 que aceite `POST` com `Expect: 100-Continue`.
2. Mandar `HEAD /sp/control` na 8100 com `SEC_SP_<MAC>` e `Data-Server`/`Data-Port`.

**Risco:** a espera pelo aceite não tem timeout (seção 2.1). Esse cliente só deve ser testado com alguém na câmera para apertar "Sim".

### 8.6 Teste: cliente no PC repetindo o app no RVF (Observado, 2026-12-07)

O cliente [`rvf_app_client.py`](rvf_app_client.py) roda no Mac (`192.168.102.11`, MAC `2e:26:10:63:32:c7`) e repete a sequência da 8.1. Uso: `python3 rvf_app_client.py <ip> <mac> <saida.avi>`.

| Passo | Resultado |
|---|---|
| `M-SEARCH` na 1900 | resposta em 20 ms, `LOCATION …/smp_2_` |
| `GET /smp_2_` HTTP/1.0, `SEC_RVF_2e:26:10:63:32:c7` | **`200 OK` depois de 9 s**: o tempo do aceite na câmera |
| `GET /smp_3_` | `200`, 9 624 bytes |
| `SUBSCRIBE /smp_5_` | `200`, SID `uuid:16a65700-…`; `NOTIFY` chega na hora (`RVF_FLASH_STATUS 0`) |
| `GetInfomation` | `200`, mesma resposta que o app recebeu |
| `GET /livestream.avi` por 5 s | `206`; 612 KB; AVI com **H.264, 640×480, 14,985 fps**; 69 quadros (~1 Mbit/s) |

- **A câmera não travou:** a porta 7676 continuou respondendo depois do teste.
- **Imagem:** o quadro extraído é 16:9 dentro de 640×480, com faixas pretas em cima e embaixo; a área útil fica perto de 640×360. Ver [`captura_app_2026-12-07/rvf_frame_cliente_pc.jpg`](captura_app_2026-12-07/rvf_frame_cliente_pc.jpg).
- **Travamento antigo (Inferido):** quem trava a câmera não é o handshake em si, e sim um handshake fora da sequência do app. O `tools/rvf_client.py` não fazia o `M-SEARCH` antes, nem mandava o MAC no User‑Agent, nem usava HTTP/1.0. Não isolei qual dessas diferenças importa.

---

## 9. Comparação com fontes externas: NX300, SamsungCameraDownloader e o APK

**Fontes:**
- Georg Lukas, série sobre o NX300 em op-co.de: [hacking](https://op-co.de/blog/posts/hacking_the_nx300/), [rooting](https://op-co.de/blog/posts/rooting_the_nx300/) e [modding](https://op-co.de/blog/posts/modding_the_nx300/). Firmware 1.31 a 1.41, de 2013 a 2015. Parte das informações vem dos comentários dos leitores e não foi verificada pelo autor.
- [IstvanSafar/SamsungCameraDownloader](https://github.com/IstvanSafar/SamsungCameraDownloader): Python, licença MIT, testado só na WB350F.
- O APK `com.samsungimaging.connectionmanager_1.4.0_180703-34` anexado pelo usuário, com SHA‑256 `ee64e1a6…78aaf`. É a mesma versão 1.4.0 usada na captura da seção 8. As strings do dex foram conferidas de novo.

Para cada ponto, conferi também as strings do firmware WB30F descomprimido (`tools/wb30f_unpack.py`). Resultado: **é a mesma pilha** do NX300. O NX300 roda o protocolo como app Linux/Tizen; o WB30F roda o mesmo protocolo no RTOS do M6M2.

### 9.1 O que o NX300 confirma (Observado nas três fontes)

| Ponto | NX300 (op-co.de) | WB30F (este trabalho) |
|---|---|---|
| Descrição RVF | `GET /smp_2_` na 7676 | igual (8.1, 8.6) |
| Serviço | ContentDirectory: controle `/smp_4_`, eventos `/smp_5_`, SCPD `/smp_3_`. ConnectionManager: SCPD `/smp_6_`, controle `/smp_7_`, eventos `/smp_8_` | igual no RVF |
| Dados do dispositivo | `[Camera]NX300`, modelName `SP1`, "Samsung Camera DMS", `DMS-1.50`, `X_ProductCap smi,getMediaInfo.sec,getCaptionInfo.sec`, serial `20081113 Folderview` | as mesmas strings estão no firmware (modelo de descrição) |
| Handshake RVF | `GET /smp_2_ HTTP/1.0`, `User-Agent: SEC_RVF_<MAC>`, `Access-Method: manual`, `Connection: close` | igual, sem `Access-Method` (8.6) |
| Eventos | `SUBSCRIBE /smp_5_`, `CALLBACK: <http://<cli>:8059/evetSub>`, `TIMEOUT: infinite` | igual; o app usa `infinite`, string presente no APK |
| Vídeo | `:7679/livestream.avi` e `qvga_livestream.avi`; o AVI tem cabeçalho que o VLC rejeita; o ffplay toca com `-analyzeduration` baixo | igual; H.264 640×480 a 15 fps (8.6) |
| Resposta do `Shot` | `AFSHOTRESULT` com a URL da foto, `AVAILSHOTS`, `CURRENTFLASHSETTING` | igual; no WB30F a foto sai na 7679, no NX300 na **9001** |
| Confirmação na tela | diálogo de acesso; o autor aceita injetando `KP_Return` no X11 aberto (porta 6000) | o WB30F não tem X11; não existe um bypass equivalente |

### 9.2 Ações SOAP do RVF: lista completa do WB30F

O NX300 publica 18 ações. Encontrei no firmware WB30F a SCPD do RVF (o modelo XML) e a tabela de despacho `UPnPAppCDS::__RVF_*`, que juntas listam todas as ações da câmera:

| Ação | Argumento de entrada | Saída | Status no WB30F |
|---|---|---|---|
| `GetSystemUpdateID`, `GetSearchCapabilities`, `GetSortCapabilities`, `Browse` | padrão UPnP | padrão | na SCPD |
| `GetIP` | — | `GETIPRESULT` | na SCPD |
| `GetInfomation` | (vazio; o NX300 aceita `GPSINFO`) | `GETINFORMATIONRESULT`, `StreamUrl` | **testado** (8.6) |
| `SetResolution` | `RESOLUTION` | `AVAILSHOTS` | capturado (8.1) |
| `ZoomIN` / `ZoomOUT` | — | `CURRENTZOOM` | capturado |
| **`SetZoom`** | `ZOOMLEVEL` | `CURRENTZOOM` | **só no WB30F**: não aparece na lista do NX300 |
| **`GetZoom`** | — | `CURRENTZOOM` | **só no WB30F** |
| `MULTIAF` / `AF` | — | `AFSTATUS` | `MULTIAF` capturado; `AF` na SCPD |
| `AFRELEASE` | — | `AFRELEASERESULT` | na SCPD; evento `SYSEVT_CAMERA_AFRELEASEFINISHED` |
| `ReleaseSelfTimer` | `RELEASETIMER` | — | capturado |
| `Shot` | `REQUESTIMAGE` | `AFSHOTRESULT` | capturado |
| `ShotWithGPS` | `REQUESTIMAGE`, `GPSINFO` | `AFSHOTRESULT` | na SCPD |
| `SetLED` | `LEDTIME` | — | capturado |
| `SetFlash` | `FLASHMODE` | — | capturado |
| `SetStreamQuality` | `Quality` (`high`/`low`) | — | na SCPD |
| `setTouchAFOption`, `touchAF` | `TOUCH_AF_OPTION`, `AFPOSITION` | — | **não existe no WB30F**; o APK tem, para câmeras NX |
| `X_GetFeatureList` | — | — | Samsung DLNA, comum ao modo TV Link |

**`SetZoom` (Inferido, não testado):** é provavelmente o caminho para um zoom direto, sem os 1,4–2,4 s de cada passo do `ZoomIN`.

**Numeração no modelo:** no modelo XML do firmware, o ContentDirectory aparece como `/smp_3_`, `/smp_4_` e `/smp_5_`. Em tempo de execução a câmera publicou `/smp_4_`, `/smp_5_` e `/smp_3_`. Isso confirma a seção 8.2: os números são reatribuídos quando o dispositivo é registrado.

### 9.3 `/mode/control`, `SEC_MODE_` e o "CM server" (Observado no APK e no firmware)

Comentários no blog do NX300 e o APK descrevem uma requisição de troca de modo. No APK a string é `HEAD /mode/control HTTP/1.1`; os comentários falam em `GET`. Cabeçalhos:
```
User-Agent: SEC_MODE_<MAC>
Access-Method : manual
NTS : alive
HOST-Mac : <MAC>
HOST-Address : <ip do celular>
HOST-port : 7788
HOST-PNumber : none
Callback: <http://<ip do celular>:7792/eventCallback>   (opcional)
```
Todos esses nomes estão no APK, inclusive `/eventCallback>` e `NTS : byebye`.

**No WB30F, `/mode/control` e `SEC_MODE_` não existem.** No lugar, há um servidor TCP próprio ("CM_Server", com o log `Auto Share server eable`). Ele:
- classifica o pacote como `function S2L`, `function MobileLink` ou `function RVF`;
- valida `SAMSUNG-S2L`, `CM/1.0 Request` e `SAMSUNG-CM`, e aceita `ByeBye`;
- lê os campos `HOST-Mac`, `HOST-Address`, `HOST-port` e `HOST-PNumber` (função `S2LSetPacketInfo`);
- limita o número de clientes ("Connection limit over!").

**Inferido:** é a geração anterior do `/mode/control`. Usa os mesmos campos `HOST-*`, mas outro protocolo de linha. Pelo log `Auto Share server eable`, é o que o **AutoShare** usa; não há captura disso ainda. A porta não aparece como string; na NX300 é a 7788.

Há também um fluxo **S2L** ("Send to Link", AutoShare). Ele é parecido com o Selective Push, mas **a câmera faz `PUT`** para o celular:
- cabeçalhos `Host: SAMSUNG_DI_S2L` e `Content-type: JPEG`;
- caminho `/mnt/sdcard/DCIM/Camera/Samsung Smart Camera/<arquivo>` (com espaços, diferente dos usados no Selective Push);
- antes disso, um `GET` com `Request: AppInfo`;
- a resposta do celular traz `Transfer option`, `Resize option` e `Authorization: suspend`.

### 9.4 Selective Push: detalhes que o firmware acrescenta (Observado nas strings)

- **Encerramento:** `/sp/control` aceita `GET` e `HEAD`, e o cabeçalho `NTS` com valor `alive` ou `byebye`. Inferido: um `HEAD /sp/control` com `NTS: byebye` encerra a sessão.
- **Vídeo:** além de `image/jpeg`, a câmera envia `video/mp4`. Para vídeo existe busca por `Range` (`HT_TIME_SEEK_RANGE`).
- **`Sub-ErrorCode`:**
  - `0` = OK;
  - `2502` aparece no APK e no firmware, junto de `STREAM_EXCEED_STORAGE_SPACE`. Inferido: celular sem espaço.
- **Resposta da câmera:** usa o cabeçalho `Seerver: Selective Push`, com a grafia errada da Samsung.

### 9.5 Lições do SamsungCameraDownloader (Observado no código)

O projeto lê as fotos do modo MobileLink/AutoShare de câmeras da mesma família com **DLNA puro, sem nenhum cabeçalho Samsung**:
- descoberta com `M-SEARCH` na **1900**, com `ST: upnp:rootdevice`, por 6 s;
- `GET` no `LOCATION` com o UA padrão do urllib;
- `Browse` recursivo com `RequestedCount` 200 ou 500;
- download pela URL do maior `<res>`, descartando `_TN`/`_SM`.

No modo manual, tenta primeiro `http://<ip>:7676/smp_6_`, a mesma URL que vimos no MobileLink (8.2).

Como isso se encaixa no WB30F:
- **Porta:** no WB30F, a 1900 não respondeu no MobileLink; ele usa a **1901** (8.2). O código não tenta a 1901. Se funcionou na WB350F, ou ela anuncia na 1900, ou foi usada no modo **TV Link/AllShare** (seção 3), que é um DMS aberto por lista de MACs.
- **Confirmação na câmera:** o projeto não trata o aceite. No WB30F, o `SEC_DSC_` é **obrigatório** para o `GET /smp_6_` responder 200 (8.2). **Inferido:** a WB350F não exige o `SEC_DSC_`, ou o teste foi feito em TV Link.
- **Paginação:** o código nunca avança o `StartingIndex`, então pastas com mais de 200/500 itens ficam cortadas. Um cliente WB30F deve paginar usando `TotalMatches`. O app usa 100 por página (8.2).
- **Apagar fotos:** o README diz que a WB350F marca os contêineres com `restricted="1"` e recusa `DestroyObject` e `DELETE`. O WB30F tem `DestroyObject` na lista do ContentDirectory (9.2), mas não testei.

### 9.6 Segurança comparada

| Ponto | NX300 | WB30F |
|---|---|---|
| Sistema | Tizen/Linux, X11 sem autenticação na 6000, `telnetd` via `autoexec.sh` no cartão | RTOS no M6M2; sem shell, sem X11, sem script de boot no cartão (ver `ANALISE_WB30F.md`) |
| AP | aberto até o fw 1.41; depois "Wi‑Fi Privacy Lock" (WPA2 com PIN de 8 dígitos, quebrável em menos de 1 h) | AP aberto; há strings `Privacy` na pilha Wi‑Fi, mas não verifiquei se existe a opção |
| Autorização | `SEC_*_<MAC>` + diálogo; um comentário diz que o MAC `00:00:…` funciona | igual: o MAC é só informativo; quem autoriza é o aceite na tela |
| Isolamento | — | o soft AP isola os clientes (observado na captura) |

**Inferido:** o protocolo não tem autenticação criptográfica. Depois do aceite, qualquer cliente que fale com o IP aceito controla a câmera. Isso vale igual para a NX300 e para o WB30F.

### 9.7 O que muda nos próximos passos

- **Zoom:** testar `SetZoom` (`ZOOMLEVEL` de 0 a 10) e `GetZoom`.
- **Fim da sessão:** testar `NTS: byebye` no `/sp/control`.
- **Paginação:** implementar no cliente MobileLink (`StartingIndex` + `TotalMatches`).
- **CM server do AutoShare:** descobrir a porta, com a captura do app em modo AutoShare. É o único modo ainda sem tráfego real.
- **Estabilidade:** usar a captura do vídeo ao vivo e o modo RVF como base para o projeto da webcam (`ANALISE_WB30F.md`). O cliente da 8.6 já entrega H.264 estável.
