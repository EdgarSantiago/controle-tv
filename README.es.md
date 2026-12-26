# Controle

[English](README.md) | [Português](README.pt-BR.md) | **Español** | [简体中文](README.zh-CN.md)

Un control remoto para Smart TV Samsung, para teléfonos Android y para la Mac. Se comunica directamente con la TV por tu red local, o por infrarrojo en los teléfonos que tienen emisor. Sin cuenta y sin servidor.

<p align="center">
  <img src="docs/es/remote.jpg" width="24%" alt="El control con el tema oscuro predeterminado y el LED rojo encendido">
  <img src="docs/es/remote-light.jpg" width="24%" alt="El control con un tema celeste y el LED azul">
  <img src="docs/es/settings.jpg" width="24%" alt="Pantalla de ajustes con los temas, el color del LED y el idioma">
  <img src="docs/es/theme-editor.jpg" width="24%" alt="Editor de temas con vista previa en vivo y selector de color">
</p>

## Funciones

- **Control completo:** encendido, flechas y OK, volumen, canal, silencio, inicio, volver, reproducir/pausar, números y teclas de colores. Mantén presionadas las flechas, el volumen o el canal para repetir.
- **Modo táctil:** desliza para moverte, toca para OK.
- **Wi-Fi e infrarrojo:** en modo automático usa el Wi-Fi cuando hay conexión y el infrarrojo cuando no.
- **Escritura:** escribe en el teléfono o en la Mac y el texto aparece en el campo abierto en la TV.
- **Accesos directos a apps:** hasta 5, en el orden que elijas (YouTube, Netflix, Spotify, Stremio y otras).
- **Encuentra la TV por sí solo:** busca en la red, y vuelve a buscar si cambia la dirección de la TV.
- **Temas:** 8 listos para usar, más un editor para crear los tuyos con 7 colores. Las sombras y los textos de los menús se calculan para que sigan siendo legibles.
- **LED:** una lucecita que parpadea con cada botón, en el color que elijas.
- **Sonido y vibración** con cada toque, que puedes desactivar.
- **Cuatro idiomas:** inglés, portugués de Brasil, español y chino simplificado. La app sigue el idioma del dispositivo, o puedes elegir uno en los ajustes.

## Requisitos

| | |
|---|---|
| **TV** | Una Smart TV Samsung en la misma red. La primera vez que te conectes, acepta el aviso que aparece en la TV. |
| **Android** | 7.0 o posterior. El infrarrojo necesita un teléfono con emisor. |
| **Mac** | macOS 13 o posterior. |
| **Para compilar** | Node.js 22.13 o posterior. Android también necesita JDK 17 y el Android SDK; la app de Mac necesita las herramientas de línea de comandos de Xcode. |

iOS todavía no es compatible: la app necesita aceptar el certificado propio de la TV, y eso solo está hecho para Android y Mac.

## Primeros pasos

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

El APK queda en `android/app/build/outputs/apk/release/app-release.apk`. Para compilar y abrir la app en un teléfono conectado durante el desarrollo, usa `npx expo run:android`.

Expo Go no funciona, porque la app tiene código nativo propio.

### Mac

```bash
bash macos/build.sh
```

Esto genera `Controle.app` y la instala en `/Applications`, en lugar de cualquier versión anterior.

### Opcional: la dirección de tu TV

La app encuentra la TV por sí sola. Para que pruebe primero una dirección conocida, crea un archivo `.env.local` antes de compilar. Git ignora ese archivo.

```bash
EXPO_PUBLIC_TV_IP=192.168.0.10
```

## Atajos de teclado en la Mac

| Tecla | Acción | Tecla | Acción |
|---|---|---|---|
| Flechas | Moverse | `Espacio` | Reproducir o pausar |
| `Enter` | OK | `N` | Números (123) |
| `Esc` o `Backspace` | Volver | `K` | Escribir en la TV |
| `H` | Inicio | `T` | Alternar entre flechas y modo táctil |
| `P` | Encender o apagar | `,` | Ajustes |
| `M` | Silenciar | `1` a `5` | Accesos directos a apps |
| `+` y `-` | Volumen | `]` y `[` | Canal |

## Cómo funciona

- **Wi-Fi:** las teclas van por WebSocket en el puerto 8002, o 8001 en las TV más antiguas. Después de que aceptas el aviso, la TV le entrega a la app un token, que se queda en tu dispositivo.
- **Certificado:** las TV Samsung usan un certificado autofirmado, así que la app lo acepta sin comprobar quién lo emitió. Úsala en una red de confianza.
- **Infrarrojo:** un pequeño módulo nativo (`modules/aro-ir`) envía los códigos estándar de los controles Samsung. Abrir apps y escribir siempre necesitan Wi-Fi.
- **Mac:** una ventana nativa (`macos/main.swift`) muestra la versión web de la misma app y hace la conexión con la TV.

## Desarrollo

Hecho con Expo SDK 56, React Native 0.85 y TypeScript.

```bash
npx tsc --noEmit               # comprueba los tipos
node --test tests/*.test.mjs   # pruebas, con una TV simulada
```

| Ruta | Qué contiene |
|---|---|
| `App.tsx` | El control y el estado de la app |
| `src/samsung.ts` | Búsqueda de la TV, emparejamiento y comandos |
| `src/ir.ts` | Códigos de infrarrojo |
| `src/themes.ts`, `src/colors.ts` | Temas y cálculos de color |
| `src/i18n.ts` | Los textos de la app en cada idioma |
| `src/Settings.tsx`, `src/ThemeEditor.tsx` | Ajustes y editor de temas |
| `plugins/withTvCert.js` | Hace que Android acepte el certificado de la TV |

### Cómo agregar un idioma

Agrega sus textos en `src/i18n.ts`, en `LANGS`, `Lang` y `STRINGS`. La comprobación de tipos señala cualquier texto que falte. Para la Mac, agrega también los menús en `macos/main.swift` y una carpeta `macos/<idioma>.lproj`.

## Licencia

[MIT](LICENSE) © 2026 Edgar Santiago

Este es un proyecto independiente, sin relación con Samsung. Los nombres y logotipos de productos pertenecen a sus dueños.
