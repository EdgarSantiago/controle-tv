# Controle

[English](README.md) | **Português** | [Español](README.es.md) | [简体中文](README.zh-CN.md)

Um controle remoto para Smart TVs Samsung, para celulares Android e para o Mac. Ele fala direto com a TV pela rede da sua casa, ou por infravermelho nos celulares que têm o emissor. Sem conta e sem servidor.

<p align="center">
  <img src="docs/pt/remote.jpg" width="24%" alt="O controle no tema escuro padrão, com o LED vermelho aceso">
  <img src="docs/pt/remote-light.jpg" width="24%" alt="O controle em um tema azul-claro, com LED azul">
  <img src="docs/pt/settings.jpg" width="24%" alt="Tela de configurações, com os temas, a cor do LED e o idioma">
  <img src="docs/pt/theme-editor.jpg" width="24%" alt="Editor de temas, com prévia ao vivo e seletor de cores">
</p>

## O que ele faz

- **Controle completo:** ligar, setas e OK, volume, canal, mudo, início, voltar, reproduzir/pausar, números e teclas coloridas. Segure as setas, o volume ou o canal para repetir.
- **Modo toque:** deslize para mover, toque para OK.
- **Wi-Fi e infravermelho:** no modo automático, usa o Wi-Fi quando está conectado e o infravermelho quando não está.
- **Digitação:** escreva no celular ou no Mac, e o texto aparece no campo aberto na TV.
- **Atalhos de apps:** até 5, na ordem que você escolher (YouTube, Netflix, Spotify, Stremio e outros).
- **Acha a TV sozinho:** procura na rede, e procura de novo se o endereço da TV mudar.
- **Temas:** 8 prontos, mais um editor para criar os seus com 7 cores. As sombras e os textos dos menus são calculados para continuarem legíveis.
- **LED:** uma luzinha que pisca a cada botão apertado, na cor que você escolher.
- **Som e vibração** a cada toque, que podem ser desligados.
- **Quatro idiomas:** inglês, português do Brasil, espanhol e chinês simplificado. O app segue o idioma do aparelho, ou você escolhe um nas configurações.

## Requisitos

| | |
|---|---|
| **TV** | Uma Smart TV Samsung na mesma rede. Na primeira conexão, aceite o aviso que aparece na TV. |
| **Android** | 7.0 ou mais novo. O infravermelho precisa de um celular com emissor. |
| **Mac** | macOS 13 ou mais novo. |
| **Para compilar** | Node.js 22.13 ou mais novo. O Android também precisa do JDK 17 e do Android SDK; o app do Mac precisa das ferramentas de linha de comando do Xcode. |

O iOS ainda não é suportado: o app precisa aceitar o certificado próprio da TV, e isso só foi feito para o Android e o Mac.

## Como começar

```bash
git clone https://github.com/EdgarSantiago/controle-tv.git
cd controle-tv
npm install
```

### Android

```bash
npx expo prebuild --platform android
cd android
./gradlew :app:assembleRelease
```

O APK fica em `android/app/build/outputs/apk/release/app-release.apk`. Para compilar e abrir em um celular conectado durante o desenvolvimento, use `npx expo run:android`.

O Expo Go não funciona, porque o app tem código nativo próprio.

### Mac

```bash
bash macos/build.sh
```

Isso gera o `Controle.app` e instala em `/Applications`, no lugar de qualquer versão anterior.

### Opcional: o endereço da sua TV

O app acha a TV sozinho. Para ele tentar primeiro um endereço conhecido, crie um arquivo `.env.local` antes de compilar. O Git ignora esse arquivo.

```bash
EXPO_PUBLIC_TV_IP=192.168.0.10
```

## Atalhos de teclado no Mac

| Tecla | Ação | Tecla | Ação |
|---|---|---|---|
| Setas | Mover | `Espaço` | Reproduzir ou pausar |
| `Enter` | OK | `N` | Números (123) |
| `Esc` ou `Backspace` | Voltar | `K` | Digitar na TV |
| `H` | Início | `T` | Alternar entre setas e modo toque |
| `P` | Ligar ou desligar | `,` | Configurações |
| `M` | Mudo | `1` a `5` | Atalhos de apps |
| `+` e `-` | Volume | `]` e `[` | Canal |

## Como funciona

- **Wi-Fi:** as teclas vão por WebSocket na porta 8002, ou 8001 nas TVs mais antigas. Depois que você aceita o aviso, a TV entrega ao app um token, que fica só no seu aparelho.
- **Certificado:** as TVs Samsung usam um certificado próprio, então o app o aceita sem conferir quem o emitiu. Use em uma rede de confiança.
- **Infravermelho:** um pequeno módulo nativo (`modules/aro-ir`) envia os códigos padrão dos controles Samsung. Abrir apps e digitar sempre precisam do Wi-Fi.
- **Mac:** uma janela nativa (`macos/main.swift`) mostra a versão web do mesmo app e faz a conexão com a TV.

## Desenvolvimento

Feito com Expo SDK 56, React Native 0.85 e TypeScript.

```bash
npx tsc --noEmit               # confere os tipos
node --test tests/*.test.mjs   # testes, com uma TV simulada
```

| Caminho | O que tem |
|---|---|
| `App.tsx` | O controle e o estado do app |
| `src/samsung.ts` | Busca da TV, pareamento e comandos |
| `src/ir.ts` | Códigos de infravermelho |
| `src/themes.ts`, `src/colors.ts` | Temas e contas de cor |
| `src/i18n.ts` | Os textos do app em cada idioma |
| `src/Settings.tsx`, `src/ThemeEditor.tsx` | Configurações e editor de temas |
| `plugins/withTvCert.js` | Faz o Android aceitar o certificado da TV |

### Como adicionar um idioma

Coloque os textos dele em `src/i18n.ts`, em `LANGS`, `Lang` e `STRINGS`. A conferência de tipos aponta qualquer texto que faltar. Para o Mac, adicione também os menus em `macos/main.swift` e uma pasta `macos/<idioma>.lproj`.

## Licença

[MIT](LICENSE) © 2026 Edgar Santiago

Este é um projeto independente, sem ligação com a Samsung. Nomes e logos de produtos pertencem aos seus donos.
