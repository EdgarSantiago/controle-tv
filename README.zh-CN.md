# Controle

[English](README.md) | [Português](README.pt-BR.md) | [Español](README.es.md) | **简体中文**

三星智能电视遥控器，支持 Android 手机和 Mac。它通过本地网络直接与电视通信；如果手机带有红外发射器，也可以使用红外线。无需账号，也不经过任何服务器。

<p align="center">
  <img src="docs/zh/remote.jpg" width="24%" alt="默认深色主题的遥控器，红色指示灯亮起">
  <img src="docs/zh/remote-light.jpg" width="24%" alt="浅蓝色主题的遥控器，指示灯为蓝色">
  <img src="docs/zh/settings.jpg" width="24%" alt="设置界面，包含主题、指示灯颜色和语言">
  <img src="docs/zh/theme-editor.jpg" width="24%" alt="主题编辑器，带实时预览和取色器">
</p>

## 功能

- **完整的遥控器：** 电源、方向键和确定键、音量、频道、静音、主页、返回、播放/暂停、数字键和彩色键。按住方向键、音量键或频道键可连续发送。
- **触控模式：** 滑动可移动，轻点为确定。
- **Wi-Fi 和红外线：** 在自动模式下，已连接时使用 Wi-Fi，未连接时使用红外线。
- **文字输入：** 在手机或 Mac 上输入，文字会显示在电视上已打开的输入框中。
- **应用快捷方式：** 最多 5 个，顺序可自行调整（YouTube、Netflix、Spotify、Stremio 等）。
- **自动查找电视：** 扫描网络查找电视，电视地址变化后会重新查找。
- **主题：** 内置 8 款主题，还可以用编辑器以 7 种颜色创建自己的主题。阴影和菜单文字的颜色会自动计算，保证清晰可读。
- **指示灯：** 每次按键时闪烁的小灯，颜色可自选。
- **按键音和振动：** 每次按键时触发，可以关闭。
- **四种语言：** 英语、巴西葡萄牙语、西班牙语和简体中文。应用默认跟随设备语言，也可以在设置中选择。

## 系统要求

| | |
|---|---|
| **电视** | 同一网络中的三星智能电视。首次连接时，请在电视上允许连接请求。 |
| **Android** | 7.0 或更高版本。红外功能需要手机带有红外发射器。 |
| **Mac** | macOS 13 或更高版本。 |
| **编译环境** | Node.js 22.13 或更高版本。编译 Android 版还需要 JDK 17 和 Android SDK；编译 Mac 版需要 Xcode 命令行工具。 |

暂不支持 iOS：应用需要接受电视自带的证书，目前只在 Android 和 Mac 上实现了这一点。

## 快速开始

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

生成的 APK 位于 `android/app/build/outputs/apk/release/app-release.apk`。开发时如需编译并在已连接的手机上运行，请使用 `npx expo run:android`。

由于应用包含自己的原生代码，无法在 Expo Go 中运行。

### Mac

```bash
bash macos/build.sh
```

该命令会生成 `Controle.app` 并安装到 `/Applications`，替换已有的旧版本。

### 可选：指定电视地址

应用会自动查找电视。如果想让它优先尝试某个已知地址，请在编译前创建 `.env.local` 文件。Git 会忽略该文件。

```bash
EXPO_PUBLIC_TV_IP=192.168.0.10
```

## Mac 键盘快捷键

| 按键 | 操作 | 按键 | 操作 |
|---|---|---|---|
| 方向键 | 移动 | `空格` | 播放或暂停 |
| `Enter` | 确定 | `N` | 数字键（123） |
| `Esc` 或 `Backspace` | 返回 | `K` | 在电视上输入 |
| `H` | 主页 | `T` | 切换方向键和触控模式 |
| `P` | 开机或关机 | `,` | 设置 |
| `M` | 静音 | `1` 至 `5` | 应用快捷方式 |
| `+` 和 `-` | 音量 | `]` 和 `[` | 频道 |

## 工作原理

- **Wi-Fi：** 按键通过 WebSocket 发送，使用 8002 端口，较旧的电视使用 8001 端口。在电视上允许连接后，电视会向应用提供一个令牌，该令牌只保存在你的设备上。
- **证书：** 三星电视使用自签名证书，因此应用会直接接受证书，而不验证签发者。请在可信的网络中使用。
- **红外线：** 一个小型原生模块（`modules/aro-ir`）负责发送三星遥控器的标准代码。打开应用和输入文字始终需要 Wi-Fi。
- **Mac：** 原生窗口（`macos/main.swift`）显示同一应用的网页版，并负责与电视建立连接。

## 开发

使用 Expo SDK 56、React Native 0.85 和 TypeScript 构建。

```bash
npx tsc --noEmit               # 类型检查
node --test tests/*.test.mjs   # 测试（使用模拟电视）
```

| 路径 | 内容 |
|---|---|
| `App.tsx` | 遥控器界面和应用状态 |
| `src/samsung.ts` | 查找电视、配对和指令 |
| `src/ir.ts` | 红外代码 |
| `src/themes.ts`, `src/colors.ts` | 主题和颜色计算 |
| `src/i18n.ts` | 各语言的应用文本 |
| `src/Settings.tsx`, `src/ThemeEditor.tsx` | 设置和主题编辑器 |
| `plugins/withTvCert.js` | 让 Android 接受电视的证书 |

### 添加语言

在 `src/i18n.ts` 的 `LANGS`、`Lang` 和 `STRINGS` 中添加该语言的文本。类型检查会指出缺少的内容。对于 Mac 版，还需在 `macos/main.swift` 中添加菜单文本，并新建 `macos/<语言>.lproj` 文件夹。

## 许可证

[MIT](LICENSE) © 2026 Edgar Santiago

本项目为独立项目，与三星无关。产品名称和标志归其各自所有者所有。
