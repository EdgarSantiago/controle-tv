# Controle

**English** | [Português](README.pt-BR.md) | [Español](README.es.md) | [简体中文](README.zh-CN.md)

A remote control for Samsung Smart TVs, for Android phones and the Mac. It talks to the TV directly over your local network, or by infrared on phones that have an IR emitter. No account and no server.

<p align="center">
  <img src="docs/en/remote.jpg" width="24%" alt="The remote in the default dark theme, with the red LED lit">
  <img src="docs/en/remote-light.jpg" width="24%" alt="The remote in a light blue theme, with a blue LED">
  <img src="docs/en/settings.jpg" width="24%" alt="Settings screen with the themes, the LED color and the language">
  <img src="docs/en/theme-editor.jpg" width="24%" alt="Theme editor with a live preview and a color picker">
</p>

## Features

- **Full remote:** power, arrows and OK, volume, channel, mute, home, back, play/pause, numbers and color keys. Hold the arrows, volume or channel to repeat.
- **Touch mode:** swipe to move, tap for OK.
- **Wi-Fi and infrared:** in automatic mode it uses Wi-Fi when connected and infrared when not.
- **Typing:** write on the phone or Mac and the text shows up in the field open on the TV.
- **App shortcuts:** up to 5, in the order you choose (YouTube, Netflix, Spotify, Stremio and others).
- **Finds the TV by itself:** scans the network, and looks again if the TV's address changes.
- **Themes:** 8 ready-made, plus an editor to create your own from 7 colors. Shadows and menu text are worked out for you so they stay readable.
- **LED:** a small light that blinks on every key press, in the color you pick.
- **Sound and vibration** on each press, which you can turn off.
- **Four languages:** English, Brazilian Portuguese, Spanish and Simplified Chinese. The app follows the device's language, or you can choose one in the settings.

## Requirements

| | |
|---|---|
| **TV** | A Samsung Smart TV on the same network. The first time you connect, accept the request shown on the TV. |
| **Android** | 7.0 or later. Infrared needs a phone with an IR emitter. |
| **Mac** | macOS 13 or later. |
| **To build** | Node.js 22.13 or later. Android also needs JDK 17 and the Android SDK; the Mac app needs the Xcode command line tools. |

iOS is not supported yet: the app needs to accept the TV's own certificate, and that is only implemented for Android and the Mac.

## Getting started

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

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`. To build and run on a connected phone during development, use `npx expo run:android`.

Expo Go won't work, because the app has native code of its own.

### Mac

```bash
bash macos/build.sh
```

This builds `Controle.app` and installs it in `/Applications`, replacing any earlier version.

### Optional: your TV's address

The app finds the TV on its own. To make it try a known address first, create a `.env.local` file before building. Git ignores this file.

```bash
EXPO_PUBLIC_TV_IP=192.168.0.10
```

## Keyboard shortcuts on the Mac

| Key | Action | Key | Action |
|---|---|---|---|
| Arrows | Move | `Space` | Play or pause |
| `Enter` | OK | `N` | Numbers (123) |
| `Esc` or `Backspace` | Back | `K` | Type on the TV |
| `H` | Home | `T` | Switch between arrows and touch mode |
| `P` | Power | `,` | Settings |
| `M` | Mute | `1` to `5` | App shortcuts |
| `+` and `-` | Volume | `]` and `[` | Channel |

## How it works

- **Wi-Fi:** keys go over a WebSocket on port 8002, or 8001 on older TVs. After you accept the request, the TV gives the app a token, which stays on your device.
- **Certificate:** Samsung TVs use a self-signed certificate, so the app accepts it without checking who issued it. Use it on a network you trust.
- **Infrared:** a small native module (`modules/aro-ir`) sends standard Samsung remote codes. Opening apps and typing always need Wi-Fi.
- **Mac:** a native window (`macos/main.swift`) shows the web version of the same app and makes the connection to the TV.

## Development

Built with Expo SDK 56, React Native 0.85 and TypeScript.

```bash
npx tsc --noEmit               # type check
node --test tests/*.test.mjs   # tests, with a simulated TV
```

| Path | What it holds |
|---|---|
| `App.tsx` | The remote and the app's state |
| `src/samsung.ts` | TV discovery, pairing and commands |
| `src/ir.ts` | Infrared codes |
| `src/themes.ts`, `src/colors.ts` | Themes and color math |
| `src/i18n.ts` | The app's texts in every language |
| `src/Settings.tsx`, `src/ThemeEditor.tsx` | Settings and the theme editor |
| `plugins/withTvCert.js` | Makes Android accept the TV's certificate |

### Adding a language

Add its texts to `src/i18n.ts`, in `LANGS`, `Lang` and `STRINGS`. The type check points out any text that is missing. For the Mac, also add the menus in `macos/main.swift` and a `macos/<language>.lproj` folder.

## License

[MIT](LICENSE) © 2026 Edgar Santiago

This is an independent project, not affiliated with Samsung. Product names and logos belong to their owners.
