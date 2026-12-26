import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { useLocales } from 'expo-localization';
import {
  APPS,
  APP_ORDER,
  AppKeyName,
  MAX_SHELF,
  SamsungRemote,
  Status,
  type TvInfo,
  adoptTv,
  discoverTvs,
  loadIp,
  loadShelf,
  nativeBridge,
  probeTv,
  rememberTv,
  saveIp,
  saveShelf,
} from './src/samsung';
import { hasIr, irSupports, sendIr } from './src/ir';
import { type LangChoice, T, loadLang, pickLang, saveLang, setLang } from './src/i18n';
import { DEFAULT_LED, Led, blink } from './src/led';
import { Settings, type Signal } from './src/Settings';
import { parseHex } from './src/colors';
import { C, DEFAULT_THEME, type SavedTheme, type Theme, loadThemes, saveMine, saveThemeChoice, setCurrent, themeOf } from './src/themes';

// No Mac (versão web) o teclado físico comanda tudo, e cada botão mostra a tecla dele.
const IS_MAC = Platform.OS === 'web';

const IR_AVAILABLE = hasIr();

// Os componentes leem "C" e "styles" a cada desenho, então trocar o tema é trocar estes dois
// e redesenhar a tela.
function applyTheme(theme: Theme) {
  setCurrent(theme);
  styles = makeStyles();
}

// "Free My TV" e os outros são marcas; só o navegador tem nome em cada idioma.
const appName = (app: AppKeyName) => (app === 'browser' ? T.browser : APPS[app].name);

// Retorno ao toque: vibração curta, um clique sonoro e o LED, cada um com sua chave nas configurações.
const feedback = { sound: true, vibrate: true };
let clickPlayers: AudioPlayer[] | null = null;
let clickTurn = 0;

function playClick() {
  try {
    if (!clickPlayers) {
      // Não interrompe música ou podcast que esteja tocando no celular.
      setAudioModeAsync({ interruptionMode: 'mixWithOthers', playsInSilentMode: false }).catch(() => {});
      // Três tocadores em rodízio, para cliques rápidos não cortarem um ao outro.
      clickPlayers = [0, 1, 2].map(() => createAudioPlayer(require('./assets/click.wav')));
    }
    const player = clickPlayers[clickTurn++ % clickPlayers.length];
    player.seekTo(0).catch(() => {});
    player.play();
  } catch {}
}

function tap() {
  if (feedback.vibrate) {
    const style = Platform.OS === 'android' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light;
    Haptics.impactAsync(style).catch(() => {});
  }
  if (feedback.sound) playClick();
  blink();
}

// Dispara no toque e, se pedido, repete enquanto o dedo fica no botão.
function usePress(onPress: () => void, repeat?: boolean) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  return {
    onPressIn: () => {
      tap();
      onPress();
    },
    onLongPress: repeat
      ? () => {
          stop();
          // Com o dedo parado no botão, o LED pisca a cada comando enviado.
          timer.current = setInterval(() => {
            blink();
            onPress();
          }, 150);
        }
      : undefined,
    delayLongPress: 320,
    onPressOut: stop,
  };
}

type KeyProps = {
  width: number;
  height?: number;
  radius?: number;
  label: string;
  onPress: () => void;
  repeat?: boolean;
  onHold?: () => void;
  hint?: string;
  glow?: string;
  children: React.ReactNode;
};

// Tecla com relevo: gradiente de cima para baixo, brilho na borda de cima e sombra embaixo.
function Key({ width, height, radius, label, onPress, repeat, onHold, hint, glow, children }: KeyProps) {
  const h = height ?? width;
  const r = radius ?? h / 2;
  const press = usePress(onPress, repeat);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      tabIndex={IS_MAC ? -1 : undefined}
      {...(onHold
        ? { onPress: () => { tap(); onPress(); }, onLongPress: () => { tap(); onHold(); }, delayLongPress: 380 }
        : press)}
      style={({ pressed }) => ({
        width,
        height: h,
        borderRadius: r,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: pressed ? C.keyShadowDown : glow ? `${C.keyShadow}, 0 0 16 ${glow}` : C.keyShadow,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      {({ pressed }) => (
        <>
          <LinearGradient
            colors={pressed ? [C.keyDownTop, C.keyDownBottom] : [C.keyTop, C.keyBottom]}
            style={[StyleSheet.absoluteFill, { borderRadius: r }]}
          />
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { borderRadius: r, borderWidth: 1, borderColor: pressed ? 'rgba(0,0,0,0.5)' : C.hi }]}
          />
          {children}
          {IS_MAC && hint ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: h + 3, left: 0, right: 0, alignItems: 'center' }}>
              <Text style={[styles.keyHint, { position: 'relative' }]}>{hint}</Text>
            </View>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

type Dir = 'up' | 'down' | 'left' | 'right';
const DIR_KEY: Record<Dir, string> = { up: 'KEY_UP', down: 'KEY_DOWN', left: 'KEY_LEFT', right: 'KEY_RIGHT' };

function DpadArrow({ dir, size, inner, send, onActive }: {
  dir: Dir;
  size: number;
  inner: number;
  send: (key: string) => void;
  onActive: (dir: Dir | null) => void;
}) {
  const band = (size - inner) / 2;
  const press = usePress(() => send(DIR_KEY[dir]), true);
  const vertical = dir === 'up' || dir === 'down';
  const box = vertical
    ? { left: band * 0.6, right: band * 0.6, height: band * 1.15, [dir === 'up' ? 'top' : 'bottom']: 0 }
    : { top: band * 0.6, bottom: band * 0.6, width: band * 1.15, [dir]: 0 };
  const icon = ({ up: 'chevron-up', down: 'chevron-down', left: 'chevron-back', right: 'chevron-forward' } as const)[dir];
  const pad = vertical
    ? { [dir === 'up' ? 'paddingBottom' : 'paddingTop']: band * 0.18 }
    : { [dir === 'left' ? 'paddingRight' : 'paddingLeft']: band * 0.18 };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={T[dir]}
      tabIndex={IS_MAC ? -1 : undefined}
      {...press}
      onPressIn={() => {
        onActive(dir);
        press.onPressIn();
      }}
      onPressOut={() => {
        onActive(null);
        press.onPressOut();
      }}
      style={[{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }, box, pad]}
    >
      <Ionicons name={icon} size={band * 0.42} color={C.arrow} />
    </Pressable>
  );
}

function Dpad({ size, send }: { size: number; send: (key: string) => void }) {
  const [active, setActive] = useState<Dir | null>(null);
  const inner = size * 0.54;
  const band = (size - inner) / 2;
  const ok = usePress(() => send('KEY_ENTER'));
  // Mancha clara no lado apertado, para dar a sensação de o anel afundar ali.
  const spot = band * 1.5;
  const spotPos: Record<Dir, object> = {
    up: { top: -spot * 0.3, left: size / 2 - spot / 2 },
    down: { bottom: -spot * 0.3, left: size / 2 - spot / 2 },
    left: { left: -spot * 0.3, top: size / 2 - spot / 2 },
    right: { right: -spot * 0.3, top: size / 2 - spot / 2 },
  };
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: C.ringShadow,
      }}
    >
      <LinearGradient colors={[C.ringTop, C.ringBottom]} style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} />
      <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, overflow: 'hidden' }]} pointerEvents="none">
        {active && (
          <View
            style={[
              { position: 'absolute', width: spot, height: spot, borderRadius: spot / 2, backgroundColor: C.spot },
              spotPos[active],
            ]}
          />
        )}
      </View>
      {(['up', 'down', 'left', 'right'] as Dir[]).map((dir) => (
        <DpadArrow key={dir} dir={dir} size={size} inner={inner} send={send} onActive={setActive} />
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="OK"
        tabIndex={IS_MAC ? -1 : undefined}
        {...ok}
        style={({ pressed }) => ({
          width: inner,
          height: inner,
          borderRadius: inner / 2,
          boxShadow: pressed
            ? C.okShadowDown
            : C.okShadow,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        })}
      >
        {({ pressed }) => (
          <LinearGradient
            colors={pressed ? [C.okDownTop, C.okDownBottom] : [C.okTop, C.okBottom]}
            style={[StyleSheet.absoluteFill, { borderRadius: inner / 2, alignItems: 'center', justifyContent: 'center' }]}
          >
            {IS_MAC ? <Text style={[styles.keyHint, { position: 'relative', fontSize: 12, color: C.okHint }]}>enter</Text> : null}
          </LinearGradient>
        )}
      </Pressable>
    </View>
  );
}

// Modo toque: deslizar manda setas (uma a cada trecho percorrido) e um toque rápido manda OK.
const SWIPE_STEP = 36;

function Touchpad({ size, send }: { size: number; send: (key: string) => void }) {
  const [finger, setFinger] = useState<{ x: number; y: number } | null>(null);
  const g0 = useRef({ x: 0, y: 0, lastX: 0, lastY: 0, moved: false, at: 0 });
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { locationX, locationY } = e.nativeEvent;
        g0.current = { x: locationX, y: locationY, lastX: 0, lastY: 0, moved: false, at: Date.now() };
        setFinger({ x: locationX, y: locationY });
      },
      onPanResponderMove: (_e, g) => {
        const s = g0.current;
        for (let guard = 0; guard < 20; guard++) {
          const dx = g.dx - s.lastX;
          const dy = g.dy - s.lastY;
          if (Math.abs(dx) >= SWIPE_STEP && Math.abs(dx) >= Math.abs(dy)) {
            send(dx > 0 ? 'KEY_RIGHT' : 'KEY_LEFT');
            s.lastX += dx > 0 ? SWIPE_STEP : -SWIPE_STEP;
            s.lastY = g.dy;
          } else if (Math.abs(dy) >= SWIPE_STEP) {
            send(dy > 0 ? 'KEY_DOWN' : 'KEY_UP');
            s.lastY += dy > 0 ? SWIPE_STEP : -SWIPE_STEP;
            s.lastX = g.dx;
          } else {
            break;
          }
          s.moved = true;
          tap();
        }
        setFinger({ x: s.x + g.dx, y: s.y + g.dy });
      },
      onPanResponderRelease: (_e, g) => {
        const s = g0.current;
        if (!s.moved && Math.abs(g.dx) < 12 && Math.abs(g.dy) < 12 && Date.now() - s.at < 400) {
          tap();
          send('KEY_ENTER');
        }
        setFinger(null);
      },
      onPanResponderTerminate: () => setFinger(null),
    })
  ).current;
  const r = size * 0.16;
  const spot = size * 0.3;
  return (
    <View
      accessibilityLabel={T.touchArea}
      {...responder.panHandlers}
      style={{
        width: size,
        height: size,
        borderRadius: r,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: C.padShadow,
      }}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: 'hidden' }]}>
        <LinearGradient colors={[C.padTop, C.padBottom]} style={StyleSheet.absoluteFill} />
        {finger && (
          <View
            style={{
              position: 'absolute',
              left: finger.x - spot / 2,
              top: finger.y - spot / 2,
              width: spot,
              height: spot,
              borderRadius: spot / 2,
              backgroundColor: C.spot,
            }}
          />
        )}
      </View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, borderWidth: 1, borderColor: C.hi }]} />
      {!finger && (
        <View pointerEvents="none" style={{ alignItems: 'center' }}>
          <MaterialCommunityIcons name="gesture-swipe" size={size * 0.13} color={C.padInk} />
          <Text style={{ color: C.padInk, fontSize: size * 0.05, marginTop: size * 0.03, fontWeight: '500' }}>{T.swipeToMove}</Text>
          <Text style={{ color: C.padInk, fontSize: size * 0.05, marginTop: size * 0.012, fontWeight: '500' }}>{T.tapForOk}</Text>
        </View>
      )}
    </View>
  );
}

function RockerHalf({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  const press = usePress(onPress, true);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} tabIndex={IS_MAC ? -1 : undefined} {...press} style={styles.rockerHalf}>
      {({ pressed }) => (
        <>
          {pressed && <View style={[StyleSheet.absoluteFill, { backgroundColor: C.pressOverlay }]} />}
          {children}
        </>
      )}
    </Pressable>
  );
}

function Rocker({ width, height, name, hint, up, down, upLabel, downLabel, onUp, onDown }: {
  width: number;
  height: number;
  name: string;
  hint: string;
  up: React.ReactNode;
  down: React.ReactNode;
  upLabel: string;
  downLabel: string;
  onUp: () => void;
  onDown: () => void;
}) {
  const r = width / 2;
  return (
    <View style={{ width, height, borderRadius: r, boxShadow: C.keyShadow }}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: r, overflow: 'hidden' }]}>
        <LinearGradient colors={[C.keyTop, C.keyBottom]} style={StyleSheet.absoluteFill} />
        <RockerHalf label={upLabel} onPress={onUp}>{up}</RockerHalf>
        <Text style={[styles.rockerName, { fontSize: width * 0.14 }]}>{name}</Text>
        {IS_MAC ? <Text style={[styles.keyHint, { position: 'relative', marginTop: 2, color: C.keyDim }]}>{hint}</Text> : null}
        <RockerHalf label={downLabel} onPress={onDown}>{down}</RockerHalf>
      </View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: r, borderWidth: 1, borderColor: C.hi }]} />
    </View>
  );
}

// Ícone de cada app, desenhado em proporção ao tamanho "s" do botão.
function AppIcon({ app, s }: { app: AppKeyName; s: number }) {
  switch (app) {
    case 'freemytv':
      return <Image source={require('./assets/freemytv.png')} style={{ width: 0.57 * s, height: 0.57 * s, borderRadius: 0.14 * s }} />;
    case 'stremio':
      return (
        <>
          <View style={{ width: 0.43 * s, height: 0.43 * s, borderRadius: 0.1 * s, backgroundColor: '#7b5bf5', transform: [{ rotate: '45deg' }], position: 'absolute' }} />
          <Ionicons name="play" size={0.26 * s} color="#fff" style={{ marginLeft: 0.03 * s }} />
        </>
      );
    case 'youtube':
      return (
        <View style={{ width: 0.6 * s, height: 0.42 * s, borderRadius: 0.12 * s, backgroundColor: '#ff0033', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="play" size={0.23 * s} color="#fff" style={{ marginLeft: 0.02 * s }} />
        </View>
      );
    case 'netflix':
      return <MaterialCommunityIcons name="netflix" size={0.56 * s} color="#e50914" />;
    case 'tvplus':
      return <MaterialCommunityIcons name="television-play" size={0.54 * s} color="#8ab4ff" />;
    case 'browser':
      return <MaterialCommunityIcons name="web" size={0.56 * s} color="#5fb0ff" />;
    case 'spotify':
      return <MaterialCommunityIcons name="spotify" size={0.6 * s} color="#1ed760" />;
    case 'xbox':
      return <MaterialCommunityIcons name="microsoft-xbox" size={0.58 * s} color="#3fd03f" />;
  }
}

function AppKey({ size, app, index, onPress, onHold }: { size: number; app: AppKeyName; index: number; onPress: () => void; onHold: () => void }) {
  const name = appName(app);
  return (
    <View style={{ alignItems: 'center', width: size }}>
      <Key width={size} label={T.openApp(name)} onPress={onPress} onHold={onHold}>
        <AppIcon app={app} s={size} />
      </Key>
      {IS_MAC ? (
        <View pointerEvents="none" style={styles.appBadge}>
          <Text style={styles.appBadgeText}>{index + 1}</Text>
        </View>
      ) : null}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.appName, { fontSize: Math.min(size * 0.17, 14), marginTop: size * 0.14, width: size * 1.18, textAlign: 'center' }]}
      >
        {name}
      </Text>
    </View>
  );
}

// Abertura: a logo (o aro com o ponto) e o nome ficam um instante na tela e somem em fade.
function Intro({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  // Mesmo tamanho e posição da logo da tela de abertura do sistema, para uma virar a outra sem pulo.
  const d = width * 0.196;
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const anim = Animated.timing(opacity, { toValue: 0, duration: 380, delay: 950, useNativeDriver: true });
    anim.start(({ finished }) => {
      if (finished) onDone();
    });
    return () => anim.stop();
  }, [opacity, onDone]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.intro, { opacity }]}>
      <View style={[styles.introRing, { width: d, height: d, borderRadius: d / 2, borderWidth: d * 0.116 }]}>
        <View style={[styles.introDot, { width: d * 0.187, height: d * 0.187, borderRadius: d * 0.1 }]} />
      </View>
      <Text style={[styles.introName, { top: height / 2 + d / 2 + 26 }]}>controle</Text>
    </Animated.View>
  );
}

export default function App() {
  const { width, height } = useWindowDimensions();
  const [ip, setIp] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('offline');
  const [showNumbers, setShowNumbers] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<TvInfo[] | null>(null);
  const [notice, setNotice] = useState('');
  const [showText, setShowText] = useState(false);
  const [touchMode, setTouchMode] = useState(false);
  const [shelf, setShelf] = useState<AppKeyName[]>([]);
  const [showApps, setShowApps] = useState(false);
  const [intro, setIntro] = useState(true);
  const [theme, setTheme] = useState(DEFAULT_THEME);
  // Os textos ("T") são trocados aqui, antes de qualquer componente ser desenhado.
  const [language, setLanguage] = useState<LangChoice>('auto');
  const lang = pickLang(language, useLocales());
  setLang(lang);
  const [myThemes, setMyThemes] = useState<SavedTheme[]>([]);
  // Como as teclas chegam na TV: Wi-Fi (precisa conectar), infravermelho (não precisa) ou automático.
  const [signal, setSignal] = useState<Signal>('auto');
  const signalRef = useRef<Signal>('auto');
  const statusRef = useRef<Status>('offline');
  const hideIntro = useCallback(() => setIntro(false), []);
  // Na versão web (Mac) as fontes dos ícones chegam depois da tela; ao carregarem, a tela é
  // remontada para nenhum ícone ficar em branco.
  const [iconsReady] = useFonts({ ...Ionicons.font, ...MaterialCommunityIcons.font });
  const [sound, setSound] = useState(true);
  const [vibrate, setVibrate] = useState(true);
  const [led, setLed] = useState({ on: true, color: DEFAULT_LED });
  const [text, setText] = useState('');
  const remote = useRef<SamsungRemote | null>(null);
  const playing = useRef(true);
  const autoScanned = useRef(false);
  const unsentText = useRef(false);

  useEffect(() => {
    // O modo de envio vem antes do IP, porque é o IP que dispara a conexão.
    AsyncStorage.getItem('signal')
      .then((v) => {
        if (v === 'wifi' || v === 'ir' || v === 'auto') {
          signalRef.current = v;
          setSignal(v);
        }
      })
      .catch(() => {})
      .then(loadIp)
      .then(setIp);
    loadShelf().then(setShelf);
    loadThemes().then(({ id, mine }) => {
      applyTheme(themeOf(id, mine));
      setMyThemes(mine);
      setTheme(id);
    });
    AsyncStorage.multiGet(['fb-sound', 'fb-vibrate', 'fb-led', 'led-color']).then((pairs) => {
      feedback.sound = pairs[0][1] !== '0';
      feedback.vibrate = pairs[1][1] !== '0';
      setSound(feedback.sound);
      setVibrate(feedback.vibrate);
      setLed({ on: pairs[2][1] !== '0', color: parseHex(pairs[3][1] || '') || DEFAULT_LED });
    });
    AsyncStorage.getItem('touch-mode').then((v) => setTouchMode(v === '1'));
    loadLang().then(setLanguage);
  }, []);

  // No Mac, a página e os menus da janela acompanham o idioma do app.
  useEffect(() => {
    const doc = (globalThis as any).document;
    if (IS_MAC && doc) doc.documentElement.lang = lang === 'pt' ? 'pt-BR' : lang === 'zh' ? 'zh-Hans' : lang;
    nativeBridge()?.postMessage({ op: 'lang', id: 0, lang });
  }, [lang]);

  useEffect(() => {
    if (!ip) return;
    // Com infravermelho as teclas já funcionam sem parear: aí a TV só pede permissão se o
    // usuário escolher Wi-Fi ou abrir o teclado.
    const r = new SamsungRemote(ip, !IR_AVAILABLE || signal === 'wifi');
    remote.current = r;
    const off = r.onStatus((next) => {
      statusRef.current = next;
      setStatus(next);
    });
    // Quando um campo de texto abre na TV, o teclado do app abre junto.
    const offIme = r.onIme((event) => {
      if (event.type === 'start') {
        setText('');
        setShowText(true);
      } else if (event.type === 'update') {
        setText(event.text || '');
      } else {
        setShowText(false);
      }
    });
    const irOnly = IR_AVAILABLE && signal === 'ir';
    if (!irOnly) r.connect();
    let away = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') away = true;
      if (state !== 'active') return;
      // No Mac o app não é congelado em segundo plano, então a conexão em uso continua valendo.
      if (!irOnly) away && !IS_MAC ? r.resume() : r.connect();
      away = false;
    });
    return () => {
      off();
      offIme();
      sub.remove();
      r.destroy();
      remote.current = null;
    };
  }, [ip, signal]);

  const send = useCallback((k: string) => {
    const mode = signalRef.current;
    const viaIr = IR_AVAILABLE && (mode === 'ir' || (mode === 'auto' && statusRef.current !== 'connected'));
    if (viaIr) {
      // Em "só infravermelho", tecla que não existe em infravermelho é ignorada em vez de conectar.
      if (sendIr(k) || mode === 'ir') return;
    }
    remote.current?.sendKey(k);
  }, []);
  const key = useCallback((k: string) => () => send(k), [send]);

  // Digitar só funciona pelo Wi-Fi, então abrir o teclado é o pedido para conectar (e parear).
  const openText = useCallback(() => {
    if (!IR_AVAILABLE || signalRef.current !== 'ir') remote.current?.pair();
    unsentText.current = false;
    setShowText(true);
  }, []);
  // O que foi digitado enquanto a TV ainda não tinha liberado vai assim que ela liberar.
  useEffect(() => {
    if (status !== 'connected' || !showText || !unsentText.current) return;
    unsentText.current = false;
    remote.current?.sendText(text);
  }, [status]);

  const launch = useCallback(
    (app: AppKeyName) => async () => {
      const ok = await remote.current?.launchApp(APPS[app].id);
      if (!ok) {
        setNotice(T.notOpened(appName(app)));
        setTimeout(() => setNotice(''), 3500);
      }
    },
    []
  );

  const toggleTouch = useCallback(() => {
    setTouchMode((current) => {
      AsyncStorage.setItem('touch-mode', current ? '0' : '1');
      return !current;
    });
  }, []);

  const runScan = useCallback(async () => {
    setScanning(true);
    setFound(null);
    try {
      setFound(await discoverTvs(ip || undefined));
    } finally {
      setScanning(false);
    }
  }, [ip]);

  const chooseTv = useCallback(async (tv: TvInfo) => {
    await adoptTv(tv.ip, tv.id);
    setIp(tv.ip);
    setFound(null);
    setShowSettings(false);
    setNotice(T.tvIs(tv.name));
    setTimeout(() => setNotice(''), 2500);
  }, []);

  // Ao abrir: se o IP salvo não responde (a TV pode ter trocado de endereço), procura sozinho.
  // Achando uma só, troca na hora; achando várias, abre a lista para você escolher.
  useEffect(() => {
    if (!ip || autoScanned.current) return;
    autoScanned.current = true;
    (async () => {
      const current = await probeTv(ip);
      if (current) return rememberTv(current);
      const tvs = await discoverTvs(ip);
      if (tvs.length === 1) {
        await adoptTv(tvs[0].ip, tvs[0].id);
        setIp(tvs[0].ip);
        setNotice(T.tvFound(tvs[0].name));
        setTimeout(() => setNotice(''), 3000);
      } else if (tvs.length > 1) {
        setFound(tvs);
        setShowSettings(true);
      }
    })();
  }, [ip]);

  // Teclado do Mac. Fica na fase de captura e tira o foco de qualquer botão, para o Enter
  // sempre virar OK na TV em vez de "clicar" no último botão usado com o mouse.
  const kb = useRef({ run: (_e: any): boolean => false });
  kb.current.run = (e: any) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return false;
    const k: string = e.key;
    const lower = k.length === 1 ? k.toLowerCase() : k;
    if (showNumbers) {
      const colors: Record<string, string> = { r: 'KEY_RED', g: 'KEY_GREEN', y: 'KEY_YELLOW', b: 'KEY_BLUE' };
      if (/^[0-9]$/.test(k)) send('KEY_' + k);
      else if (colors[lower]) send(colors[lower]);
      else return false;
      return true;
    }
    if (showSettings || showText || showApps) return false;
    const keys: Record<string, string> = {
      ArrowUp: 'KEY_UP',
      ArrowDown: 'KEY_DOWN',
      ArrowLeft: 'KEY_LEFT',
      ArrowRight: 'KEY_RIGHT',
      Enter: 'KEY_ENTER',
      Escape: 'KEY_RETURN',
      Backspace: 'KEY_RETURN',
      '+': 'KEY_VOLUP',
      '=': 'KEY_VOLUP',
      '-': 'KEY_VOLDOWN',
      _: 'KEY_VOLDOWN',
      ']': 'KEY_CHUP',
      '[': 'KEY_CHDOWN',
      m: 'KEY_MUTE',
      h: 'KEY_HOME',
      p: 'KEY_POWER',
    };
    if (keys[lower]) send(keys[lower]);
    else if (k === ' ') playPauseRef.current();
    else if (lower === 'n') usingIr ? setShowNumbers(true) : send('KEY_MORE');
    else if (lower === 'k') openText();
    else if (lower === 't') toggleTouch();
    else if (k === ',') setShowSettings(true);
    else if (/^[1-5]$/.test(k) && shelf[Number(k) - 1]) launch(shelf[Number(k) - 1])();
    else return false;
    return true;
  };
  useEffect(() => {
    const doc = (globalThis as any).document;
    if (!IS_MAC || !doc) return;
    const onDown = (e: any) => {
      if (!kb.current.run(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.blur) doc.activeElement.blur();
      if (e.repeat) blink();
      else tap();
    };
    // O "soltar" de Enter e espaço também é engolido, senão o navegador clica no botão em foco.
    const onUp = (e: any) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    doc.addEventListener('keydown', onDown, true);
    doc.addEventListener('keyup', onUp, true);
    return () => {
      doc.removeEventListener('keydown', onDown, true);
      doc.removeEventListener('keyup', onUp, true);
    };
  }, []);

  const pickTheme = useCallback((id: string, mine: SavedTheme[]) => {
    applyTheme(themeOf(id, mine));
    setMyThemes(mine);
    setTheme(id);
    saveThemeChoice(id);
  }, []);
  // Tema novo entra no fim da lista; editado, fica no lugar dele. Nos dois casos passa a valer na hora.
  const saveTheme = (id: string | null, next: Omit<SavedTheme, 'id'>) => {
    const saved: SavedTheme = { ...next, id: id || 'meu-' + Date.now().toString(36) };
    const mine = id ? myThemes.map((t) => (t.id === id ? saved : t)) : myThemes.concat(saved);
    saveMine(mine);
    pickTheme(saved.id, mine);
  };
  const deleteTheme = (id: string) => {
    const mine = myThemes.filter((t) => t.id !== id);
    saveMine(mine);
    pickTheme(theme === id ? DEFAULT_THEME : theme, mine);
  };

  const toggleApp = useCallback((app: AppKeyName) => {
    setShelf((current) => {
      const has = current.includes(app);
      if (has && current.length === 1) return current;
      if (!has && current.length >= MAX_SHELF) return current;
      const next = has ? current.filter((k) => k !== app) : current.concat(app);
      saveShelf(next);
      return next;
    });
  }, []);

  const moveApp = useCallback((app: AppKeyName, step: number) => {
    setShelf((current) => {
      const from = current.indexOf(app);
      const to = from + step;
      if (from < 0 || to < 0 || to >= current.length) return current;
      const next = current.slice();
      next.splice(from, 1);
      next.splice(to, 0, app);
      saveShelf(next);
      return next;
    });
  }, []);

  const playPauseRef = useRef(() => {});
  const playPause = useCallback(() => {
    send(playing.current ? 'KEY_PAUSE' : 'KEY_PLAY');
    playing.current = !playing.current;
  }, [send]);
  playPauseRef.current = playPause;

  // No Mac a janela tem uma barra de título fina no topo; no celular, a barra de status.
  const top = Platform.OS === 'web' ? 40 : (Platform.OS === 'android' ? NativeStatusBar.currentHeight || 24 : 50) + 10;
  const bottom = Platform.OS === 'web' ? 22 : 30;
  // Tudo é medido em "u", para o controle caber inteiro em qualquer tela.
  const u = Math.min(width / 100, (height - top - bottom) / 222);
  const key19 = 19 * u;
  // Até 5 atalhos: quanto mais botões, menores eles ficam para caber na fileira.
  const appSize = Math.min(21 * u, (86 * u - (Math.max(shelf.length, 1) - 1) * 3.6 * u) / Math.max(shelf.length, 1));
  const usingIr = IR_AVAILABLE && (signal === 'ir' || (signal === 'auto' && status !== 'connected'));
  const dot = usingIr ? '#60a5fa' : status === 'connected' ? C.ok : status === 'offline' ? C.power : C.warn;

  return (
    <LinearGradient colors={[C.bgTop, C.bgBottom]} style={styles.page}>
      <StatusBar style={C.statusBar} />
      <View key={iconsReady ? 'pronto' : 'carregando'} importantForAccessibility={showSettings ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={showSettings} style={[styles.remote, { width: 86 * u, paddingTop: top, paddingBottom: bottom }]}>
        <View style={styles.row}>
          <Key width={15 * u} label={T.power} hint="P" onPress={key('KEY_POWER')} glow={C.glow}>
            <Ionicons name="power" size={7.4 * u} color={C.power} />
          </Key>
          <View style={{ alignSelf: 'center', alignItems: 'center' }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={T.setUpTv}
              hitSlop={8}
              onPress={() => {
                blink();
                setShowSettings(true);
              }}
              style={({ pressed }) => [styles.status, { height: 9.5 * u, borderRadius: 5 * u, paddingHorizontal: 3.6 * u }, pressed && { opacity: 0.6 }]}
            >
              <View style={[styles.dot, { backgroundColor: dot, boxShadow: `0 0 8 ${dot}` }]} />
              <Text style={[styles.statusText, { fontSize: 3.3 * u }]} numberOfLines={1}>{notice || (usingIr ? T.infrared : T.status[status])}</Text>
              <Ionicons name="chevron-forward" size={3.4 * u} color={C.faint} style={{ marginLeft: 1.2 * u }} />
            </Pressable>
            {led.on && (
              <View pointerEvents="none" style={{ position: 'absolute', top: 12.6 * u }}>
                <Led color={led.color} size={2.9 * u} />
              </View>
            )}
          </View>
          <Key
            width={15 * u}
            label={T.remoteSettings}
            hint={T.commaKey}
            onPress={() => setShowSettings(true)}
          >
            <Ionicons name="options-outline" size={7.2 * u} color={C.icon} />
          </Key>
        </View>

        <View style={styles.rowCenter}>
          <Key width={key19} label={T.numbersKey} hint="N" onPress={() => (usingIr && !irSupports('KEY_MORE') ? setShowNumbers(true) : send('KEY_MORE'))} onHold={() => setShowNumbers(true)}>
            <Ionicons name="settings-outline" size={3.6 * u} color={C.icon} />
            <Text style={[styles.num, { fontSize: 5 * u, lineHeight: 6 * u }]}>123</Text>
            <View style={{ flexDirection: 'row', marginTop: 0.4 * u }}>
              {['#e5392f', '#3fae4a', '#f2c230', '#2f7fe0'].map((color) => (
                <View key={color} style={{ width: 1.7 * u, height: 1.7 * u, borderRadius: u, marginHorizontal: 0.45 * u, backgroundColor: color }} />
              ))}
            </View>
          </Key>
          <Key width={15 * u} label={T.keyboard} hint="K" onPress={openText}>
            <MaterialCommunityIcons name="keyboard-outline" size={7.6 * u} color={C.icon} />
          </Key>
          <Key width={15 * u} label={touchMode ? T.useArrows : T.useTouch} hint="T" onPress={toggleTouch}>
            <MaterialCommunityIcons name={touchMode ? 'gamepad-circle-outline' : 'gesture-tap'} size={7.6 * u} color={C.icon} />
          </Key>
          <Key width={key19} label={T.mute} hint="M" onPress={key('KEY_MUTE')}>
            <Ionicons name="volume-mute" size={8 * u} color={C.icon} />
          </Key>
        </View>

        {touchMode ? <Touchpad size={68 * u} send={send} /> : <Dpad size={68 * u} send={send} />}

        <View style={styles.row}>
          <Key width={key19} label={T.back} hint="esc" onPress={key('KEY_RETURN')}>
            <Ionicons name="return-up-back" size={9 * u} color={C.icon} />
          </Key>
          <View style={{ marginTop: 9 * u }}>
            <Key width={key19} label={T.home} hint="H" onPress={key('KEY_HOME')}>
              <Ionicons name="home-outline" size={8.2 * u} color={C.icon} />
            </Key>
          </View>
          <Key width={key19} label={T.playPause} hint={T.spaceKey} onPress={playPause}>
            <MaterialCommunityIcons name="play-pause" size={10 * u} color={C.icon} />
          </Key>
        </View>

        <View style={[styles.row, { justifyContent: 'center' }]}>
          <Rocker
            width={25 * u}
            height={40 * u}
            name="VOL"
            hint="+   −"
            up={<Ionicons name="add" size={9.5 * u} color={C.icon} />}
            down={<Ionicons name="remove" size={9.5 * u} color={C.icon} />}
            upLabel={T.volumeUp}
            downLabel={T.volumeDown}
            onUp={key('KEY_VOLUP')}
            onDown={key('KEY_VOLDOWN')}
          />
          <View style={{ width: 10 * u }} />
          <Rocker
            width={25 * u}
            height={40 * u}
            name="CH"
            hint="]   ["
            up={<Ionicons name="chevron-up" size={8.5 * u} color={C.icon} />}
            down={<Ionicons name="chevron-down" size={8.5 * u} color={C.icon} />}
            upLabel={T.channelUp}
            downLabel={T.channelDown}
            onUp={key('KEY_CHUP')}
            onDown={key('KEY_CHDOWN')}
          />
        </View>

        <View style={[styles.row, shelf.length < 4 ? { justifyContent: 'space-around' } : null]}>
          {shelf.map((app, index) => (
            <AppKey key={app} app={app} index={index} size={appSize} onPress={launch(app)} onHold={() => setShowApps(true)} />
          ))}
        </View>
      </View>

      {intro && <Intro onDone={hideIntro} />}

      <Modal visible={showNumbers} transparent animationType="slide" onRequestClose={() => setShowNumbers(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowNumbers(false)}>
          <Pressable onPress={() => {}}>
            <LinearGradient colors={[C.sheetTop, C.sheetBottom]} style={styles.sheet}>
              <View style={styles.grabber} />
              {led.on && (
                <View pointerEvents="none" style={{ position: 'absolute', top: 16, right: 32 }}>
                  <Led color={led.color} size={11} />
                </View>
              )}
              <View style={styles.grid}>
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                  <Key key={n} width={72} label={n} onPress={key('KEY_' + n)}>
                    <Text style={styles.digit}>{n}</Text>
                  </Key>
                ))}
                <Key width={72} label={T.tvSettings} onPress={key('KEY_MENU')}>
                  <Ionicons name="settings-outline" size={26} color={C.icon} />
                </Key>
                <Key width={72} label="0" onPress={key('KEY_0')}>
                  <Text style={styles.digit}>0</Text>
                </Key>
                <Key width={72} label={T.close} onPress={() => setShowNumbers(false)}>
                  <Ionicons name="chevron-down" size={28} color={C.icon} />
                </Key>
              </View>
              <View style={styles.colors}>
                {[
                  ['KEY_RED', '#e5392f', T.colors.red],
                  ['KEY_GREEN', '#3fae4a', T.colors.green],
                  ['KEY_YELLOW', '#f2c230', T.colors.yellow],
                  ['KEY_BLUE', '#2f7fe0', T.colors.blue],
                ].map(([k, color, name]) => (
                  <Key key={k} width={58} height={34} label={name} hint={k.charAt(4)} onPress={key(k)}>
                    <View style={{ width: 26, height: 8, borderRadius: 4, backgroundColor: color }} />
                  </Key>
                ))}
              </View>
            </LinearGradient>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={showText} transparent animationType="fade" onRequestClose={() => setShowText(false)}>
        <Pressable style={[styles.backdrop, { justifyContent: 'flex-start', paddingTop: top + 20 }]} onPress={() => setShowText(false)}>
          <Pressable onPress={() => {}}>
            <LinearGradient colors={[C.sheetTop, C.sheetBottom]} style={[styles.sheet, styles.dialog]}>
              <Text style={styles.sheetTitle}>{T.typeOnTv}</Text>
              <TextInput
                value={text}
                onChangeText={(next) => {
                  setText(next);
                  unsentText.current = statusRef.current !== 'connected';
                  remote.current?.sendText(next);
                }}
                autoFocus
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
                onSubmitEditing={() => {
                  // Com o aviso na tela da TV, o texto ainda não foi: espera ela liberar.
                  if (statusRef.current === 'waiting') return;
                  remote.current?.endText();
                  setShowText(false);
                }}
                placeholder={T.typeHere}
                placeholderTextColor={C.inkFaint}
                style={[styles.input, { width: Math.min(width - 90, 320) }]}
              />
              <Text style={styles.hint}>
                {status === 'waiting'
                  ? T.typeWaiting
                  : status === 'offline' && !(IR_AVAILABLE && signal === 'ir')
                  ? T.typeOffline
                  : T.typeHelp}
              </Text>
            </LinearGradient>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={showApps} transparent animationType="slide" onRequestClose={() => setShowApps(false)}>
        <Pressable style={styles.backdrop} onPress={() => setShowApps(false)}>
          <Pressable onPress={() => {}}>
            <LinearGradient colors={[C.sheetTop, C.sheetBottom]} style={[styles.sheet, { width, alignItems: 'stretch' }]}>
              <View style={[styles.grabber, { alignSelf: 'center' }]} />
              <Text style={styles.sheetTitle}>{T.appShortcuts}</Text>
              <Text style={[styles.hint, { marginTop: 0, marginBottom: 10 }]}>
                {T.appHelp(MAX_SHELF, shelf.length)}
              </Text>
              {shelf.concat(APP_ORDER.filter((k) => !shelf.includes(k))).map((app) => {
                const on = shelf.includes(app);
                const at = shelf.indexOf(app);
                const blocked = (!on && shelf.length >= MAX_SHELF) || (on && shelf.length === 1);
                return (
                  <Pressable
                    key={app}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: blocked }}
                    accessibilityLabel={appName(app)}
                    onPress={() => {
                      if (!blocked) tap();
                      toggleApp(app);
                    }}
                    style={({ pressed }) => [styles.appRow, pressed && { backgroundColor: C.field }, blocked && !on && { opacity: 0.4 }]}
                  >
                    <View style={styles.appRowIcon}>
                      <AppIcon app={app} s={44} />
                    </View>
                    <Text style={styles.appRowName}>{appName(app)}</Text>
                    {on && (
                      <>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={T.moveBefore(appName(app))}
                          disabled={at === 0}
                          hitSlop={6}
                          onPress={() => {
                            tap();
                            moveApp(app, -1);
                          }}
                          style={({ pressed }) => [styles.moveBtn, at === 0 && { opacity: 0.25 }, pressed && { opacity: 0.6 }]}
                        >
                          <Ionicons name="chevron-up" size={20} color={C.ink} />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={T.moveAfter(appName(app))}
                          disabled={at === shelf.length - 1}
                          hitSlop={6}
                          onPress={() => {
                            tap();
                            moveApp(app, 1);
                          }}
                          style={({ pressed }) => [styles.moveBtn, at === shelf.length - 1 && { opacity: 0.25 }, pressed && { opacity: 0.6 }]}
                        >
                          <Ionicons name="chevron-down" size={20} color={C.ink} />
                        </Pressable>
                      </>
                    )}
                    <MaterialCommunityIcons name={on ? 'check-circle' : 'circle-outline'} size={24} color={on ? C.ink : C.inkFaint} />
                  </Pressable>
                );
              })}
            </LinearGradient>
          </Pressable>
        </Pressable>
      </Modal>

      <Settings
        visible={showSettings}
        onClose={() => {
          setShowSettings(false);
          setFound(null);
        }}
        width={width}
        top={top}
        bottom={bottom}
        tap={tap}
        tv={{
          ip,
          status: usingIr ? T.infrared : T.status[status],
          dot,
          scanning,
          found,
          onScan: runScan,
          onChoose: chooseTv,
          onIp: async (next) => {
            await saveIp(next);
            setIp(next);
          },
        }}
        theme={{ id: theme, mine: myThemes, onPick: (id) => pickTheme(id, myThemes), onSave: saveTheme, onDelete: deleteTheme }}
        signal={{
          value: signal,
          hasIr: IR_AVAILABLE,
          onChange: (value) => {
            signalRef.current = value;
            setSignal(value);
            AsyncStorage.setItem('signal', value);
          },
        }}
        sound={{
          value: sound,
          onChange: (v) => {
            feedback.sound = v;
            setSound(v);
            AsyncStorage.setItem('fb-sound', v ? '1' : '0');
            if (v) playClick();
          },
        }}
        vibrate={{
          value: vibrate,
          onChange: (v) => {
            feedback.vibrate = v;
            setVibrate(v);
            AsyncStorage.setItem('fb-vibrate', v ? '1' : '0');
          },
        }}
        led={{
          ...led,
          onChange: (on) => {
            setLed({ ...led, on });
            AsyncStorage.setItem('fb-led', on ? '1' : '0');
            if (on) blink();
          },
          onColor: (color) => {
            setLed({ ...led, color });
            AsyncStorage.setItem('led-color', color);
            blink();
          },
        }}
        shelf={{ count: shelf.length, onOpen: () => setShowApps(true) }}
        language={{
          value: language,
          onChange: (choice) => {
            setLanguage(choice);
            saveLang(choice);
          },
        }}
      />
    </LinearGradient>
  );
}

function makeStyles() {
  return StyleSheet.create({
  page: { flex: 1, alignItems: 'center' },
  remote: { flex: 1, alignItems: 'center', justifyContent: 'space-between' },
  row: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  rowCenter: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: C.pill,
    borderWidth: 1,
    borderColor: C.line,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  statusText: { color: C.text, fontWeight: '500' },
  num: { color: C.icon, fontWeight: '600', letterSpacing: 0.5 },
  rockerHalf: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rockerName: { color: C.keyDim, fontWeight: '700', letterSpacing: 2, textAlign: 'center' },
  appName: { color: C.dim, fontWeight: '500' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    paddingHorizontal: 30,
    paddingTop: 12,
    paddingBottom: 40,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.line,
  },
  dialog: { borderRadius: 30, paddingTop: 24, paddingBottom: 24, alignItems: 'stretch' },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: C.inkFaint, marginBottom: 22 },
  grid: { width: 72 * 3 + 44, flexDirection: 'row', flexWrap: 'wrap', columnGap: 22, rowGap: 18 },
  digit: { color: C.icon, fontSize: 27, fontWeight: '500' },
  colors: { width: 72 * 3 + 44, flexDirection: 'row', justifyContent: 'space-between', marginTop: 26 },
  sheetTitle: { color: C.ink, fontSize: 16, fontWeight: '600', marginBottom: 14 },
  input: {
    width: 250,
    color: C.ink,
    fontSize: 18,
    backgroundColor: C.field,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: C.line,
  },
  hint: { color: C.inkDim, fontSize: 12, lineHeight: 17, marginTop: 12, maxWidth: 320 },
  appRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 6, borderRadius: 14 },
  moveBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.field, marginRight: 10 },
  appRowIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  appRowName: { flex: 1, color: C.ink, fontSize: 16, fontWeight: '500' },
  intro: { backgroundColor: '#0b0b0d', alignItems: 'center', justifyContent: 'center' },
  introRing: { borderColor: '#f2f2f4', alignItems: 'center', justifyContent: 'center' },
  introDot: { backgroundColor: '#f2f2f4' },
  introName: { position: 'absolute', left: 0, right: 0, textAlign: 'center', color: '#f2f2f4', fontSize: 22, fontWeight: '300', letterSpacing: 9, paddingLeft: 9 },
  keyHint: { position: 'absolute', textAlign: 'center', color: C.hint, fontSize: 10, fontWeight: '600', letterSpacing: 0.4 },
  appBadge: { position: 'absolute', top: -3, right: -3, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.keyTop, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  appBadgeText: { color: C.icon, fontSize: 10, fontWeight: '700' },
});
}
let styles = makeStyles();
