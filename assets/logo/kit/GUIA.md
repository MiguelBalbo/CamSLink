# Cam S-Link — guia de uso do logo

## A ideia

A lente se abre num **C**, de *Cam*, e transmite pela abertura. O símbolo é uma câmera, e quem vê lê "câmera" em qualquer tamanho. O C e a onda são o que torna o símbolo próprio do Cam S-Link.

O laranja vem dos apps originais da Samsung. Do desenho original, nada foi copiado.

## Peças

| Arquivo | Uso |
|---|---|
| `cam-s-link-horizontal-color.svg` | Versão principal: cabeçalhos, site, documentação |
| `cam-s-link-horizontal-color-on-dark.svg` | Sobre fundos escuros |
| `cam-s-link-stacked-color.svg` | Espaços quadrados ou estreitos: tela de boas-vindas, splash |
| `cam-s-link-symbol-color.svg` | Símbolo sozinho, quando o nome já aparece por perto |
| `cam-s-link-symbol-small*.svg` | Corte para **16–32 px**, com traços mais grossos e abertura maior |
| `cam-s-link-wordmark-ink.svg` | Letreiro sozinho, para usos raros |
| `*-black.svg`, `*-white.svg`, `web/*-mono-16181d.svg` | Versões em uma cor: gravação, fax, impressão em 1 cor |
| `app/` | Ícones do app: iOS claro e escuro, Android adaptativo (frente, fundo, monocromático) e splash |
| `web/` | `favicon.ico`, `favicon.svg`, PNGs, `apple-touch-icon`, `site.webmanifest` e `head-snippet.html` |
| `png/` | PNGs de 1200 px para apresentações |
| `presentation.html`, `slides/` | Prancha com mockups |

O letreiro "Cam S-Link" foi **desenhado com formas geométricas**, com traço 20 e pontas redondas, e não vem de uma fonte. Por isso não existe licença de fonte envolvida. O C do letreiro tem a mesma abertura de ±48° da lente do símbolo.

## Cores

| Nome | HEX | RGB | CMYK (aprox.) | Pantone (aprox.) |
|---|---|---|---|---|
| **Laranja Sinal** | `#FF5F1F` | 255 95 31 | 0 73 92 0 | 1655 C |
| **Grafite** | `#16181D` | 22 24 29 | 75 65 55 80 | Black 6 C |
| Papel (fundo) | `#F7F4F0` | 247 244 240 | 2 3 5 0 | — |

As conversões para CMYK e Pantone são aproximadas. Antes de imprimir, confira com uma prova de cor.

Acessibilidade:
- **Texto sobre o laranja** deve ser Grafite, com contraste de cerca de 5,9:1.
- **Branco sobre o laranja** dá só cerca de 3:1. Isso serve para o símbolo e para texto grande, mas não para texto corrido.

## Área de proteção e tamanho mínimo

- **Área de proteção:** **X** = ¼ da altura do corpo da câmera. Deixe pelo menos 1 X livre em volta do logo.
- **Tamanho mínimo:**

  | Peça | Tela | Impressão |
  |---|---|---|
  | Símbolo | 16 px, usando o corte `small` abaixo de 32 px | 5 mm |
  | Horizontal | 96 px de largura | 25 mm |
  | Empilhado | 64 px de largura | — |

## Fundos permitidos

- **Símbolo laranja** sobre branco, Papel ou Grafite.
- **Símbolo branco** sobre o Laranja Sinal. É o ícone do app.
- **Símbolo laranja** sobre Grafite. É o ícone escuro do iOS.
- **Sobre fotos:** use a versão branca, só em áreas escuras e calmas da imagem.

## Não faça

- Não gire, não distorça e não mude a proporção entre símbolo e letreiro.
- Não feche o C da lente. Fechado, ele vira ©.
- Não use outras cores, degradês ou sombras.
- Não troque o letreiro por uma fonte digitada.
- Não use o símbolo laranja sobre fundo laranja ou sobre fundos de contraste baixo.
- Não use "Samsung" nem elementos da marca Samsung junto do logo.

## Pendências

- **Marca registrada:** "S-Link" lembra nomes da Samsung. Antes de publicar nas lojas, faça uma busca de marca registrada no INPI, no USPTO e no EUIPO.
- **Ícone do iOS no app:** o ícone do iOS no app usa `assets/expo.icon`, um pacote do Icon Composer. Para o Liquid Glass, as camadas precisam ser montadas no Icon Composer a partir de `app/app-icon-ios.png` ou dos SVGs.
