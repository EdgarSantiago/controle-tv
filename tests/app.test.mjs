// O App.tsx de verdade, com um React mínimo: executa os hooks do App e lê os props da árvore.
import assert from 'node:assert/strict';
import { beforeEach, afterEach, mock, test } from 'node:test';
import { IP, TOKEN_KEY, flush, setup } from './harness.mjs';

const CARD = { type: 'Samsung SmartTV', id: 'uuid:tv', name: 'TV', TokenAuthSupport: 'true' };

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] }));
afterEach(() => mock.timers.reset());

function miniReact() {
  let slots; // os do componente que está sendo desenhado
  let at = 0;
  let dirty = false;
  let effects = [];
  let mounted = new Map(); // caminho na árvore → { type, slots }
  const changed = (a, b) => !a || !b || a.some((v, i) => !Object.is(v, b[i]));
  const hooks = {
    useState(initial) {
      const i = at++;
      const own = slots;
      if (!own[i]) own[i] = { value: typeof initial === 'function' ? initial() : initial };
      // Como no React, a função de mudar o estado é sempre a mesma.
      own[i].set ||= (next) => {
        const value = typeof next === 'function' ? next(own[i].value) : next;
        if (!Object.is(value, own[i].value)) dirty = true;
        own[i].value = value;
      };
      return [own[i].value, own[i].set];
    },
    useRef(current) {
      const i = at++;
      return (slots[i] ||= { current });
    },
    useCallback(fn, deps) {
      const i = at++;
      if (!slots[i] || changed(slots[i].deps, deps)) slots[i] = { fn, deps };
      return slots[i].fn;
    },
    useEffect(fn, deps) {
      const i = at++;
      const own = slots;
      if (own[i] && !changed(own[i].deps, deps)) return;
      const cleanup = own[i]?.cleanup;
      own[i] = { deps };
      effects.push(() => {
        cleanup?.();
        own[i].cleanup = fn();
      });
    },
  };
  // Só entra nos componentes de src/: as teclas do App.tsx são lidas direto pelos props.
  const render = (App, nested) => {
    let tree;
    do {
      dirty = false;
      effects = [];
      const next = new Map();
      const draw = (type, props, where) => {
        const old = mounted.get(where);
        const own = old && old.type === type ? old.slots : [];
        next.set(where, { type, slots: own });
        slots = own;
        at = 0;
        return expand(type(props), where);
      };
      const expand = (node, where) => {
        if (Array.isArray(node)) return node.map((n, i) => expand(n, `${where}/${n?.key ?? i}`));
        if (!node || !node.props) return node;
        const inside = typeof node.type === 'function' && nested.includes(node.type.name) ? draw(node.type, node.props, where + '>' + node.type.name) : expand(node.props.children, where + '.');
        return { ...node, inside };
      };
      tree = draw(App, {}, 'App');
      for (const [where, old] of mounted) if (next.get(where)?.slots !== old.slots) old.slots.forEach((s) => s.cleanup?.());
      mounted = next;
      effects.forEach((run) => run());
    } while (dirty);
    return tree;
  };
  return { hooks, render };
}

async function openApp({ stored = {}, os = 'android', ir = true, card = CARD, inside = [], device = ['pt'], bridge = false } = {}) {
  const { hooks, render } = miniReact();
  const irSent = [];
  const appState = [];
  const backPress = [];
  const led = { blinks: 0 };
  // Acender o LED é o único setValue(1) do app.
  class Value {
    constructor(now) {
      this.now = now;
    }
    setValue(v) {
      this.now = v;
      if (v === 1) led.blinks++;
    }
    stopAnimation() {}
    interpolate() {}
  }
  const jsx = (type, props, key) => ({ type, props, key });
  const any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any, construct: () => any });
  const mocks = {
    react: hooks,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': {
      Animated: { Value, View: 'Animated.View', timing: (value, { toValue }) => ({ start: () => void (value.now = toValue), stop() {} }) }, Image: 'Image', Modal: 'Modal', PanResponder: any, Pressable: 'Pressable', Switch: 'Switch',
      Text: 'Text', TextInput: 'TextInput', View: 'View', ScrollView: 'ScrollView',
      ActivityIndicator: 'ActivityIndicator', Easing: any, Keyboard: { dismiss() {}, addListener: () => ({ remove() {} }) },
      BackHandler: {
        addEventListener: (_type, fn) => {
          backPress.push(fn);
          return { remove: () => backPress.splice(backPress.indexOf(fn), 1) };
        },
      }, StatusBar: { currentHeight: 24 }, Platform: { OS: os },
      StyleSheet: { create: (s) => s, absoluteFill: {}, hairlineWidth: 1 },
      useWindowDimensions: () => ({ width: 400, height: 800 }),
      AppState: {
        addEventListener: (_type, fn) => {
          appState.push(fn);
          return { remove: () => appState.splice(appState.indexOf(fn), 1) };
        },
      },
    },
    'expo-status-bar': { StatusBar: 'StatusBar' },
    'expo-linear-gradient': { LinearGradient: 'LinearGradient' },
    'expo-haptics': any,
    'expo-audio': { createAudioPlayer: () => any, setAudioModeAsync: async () => {} },
    '@expo/vector-icons': { Ionicons: { font: {} }, MaterialCommunityIcons: { font: {} } },
    'expo-font': { useFonts: () => [true] },
    'expo-localization': { useLocales: () => device.map((languageCode) => ({ languageCode })) },
    expo: {
      requireOptionalNativeModule: () =>
        ir ? { hasEmitter: () => true, transmit: async (_f, pattern) => void irSent.push(pattern) } : null,
    },
  };
  const env = setup({ stored: { 'samsung-ip': IP, ...stored }, card, bridge, mocks });
  const App = env.load('App.tsx').default;
  const nested = ['Settings', 'ThemeTile', 'ThemeEditor', 'Page', 'NativePage', 'PageFill', 'PageHeader', 'ConfirmBar', 'LedColors', ...inside];
  env.themes = env.load('src/themes.ts');
  env.i18n = env.load('src/i18n.ts');
  let tree;
  env.settle = async () => {
    for (let i = 0; i < 4; i++) {
      tree = render(App, nested);
      await flush();
    }
  };
  const search = (match, node) => {
    if (Array.isArray(node)) {
      for (const n of node) {
        const hit = search(match, n);
        if (hit) return hit;
      }
    } else if (node && node.props) {
      return match(node) ? node : search(match, node.inside);
    }
    return null;
  };
  const find = (match) => search(match, tree);
  env.all = (match) => {
    const hits = [];
    search((n) => match(n) && hits.push(n) && false, tree);
    return hits;
  };
  env.led = led;
  env.look = (label) => find((n) => n.props.label === label || n.props.accessibilityLabel === label);
  env.press = async (label) => {
    const node = env.look(label);
    assert.ok(node, 'botão não encontrado: ' + label);
    node.props.onPress();
    await env.settle();
  };
  env.type = async (text) => {
    find((n) => n.type === 'TextInput').props.onChangeText(text);
    await env.settle();
  };
  env.done = async () => {
    find((n) => n.type === 'TextInput').props.onSubmitEditing();
    await env.settle();
  };
  env.openSettings = () => env.press(env.i18n.T.setUpTv);
  env.chooseSignal = async (label) => {
    await env.openSettings();
    await env.press(label);
  };
  env.write = async (label, text) => {
    env.look(label).props.onChangeText(text);
    await env.settle();
  };
  // Como no Android: quem registrou por último responde primeiro. Devolve se alguém respondeu.
  env.back = async () => {
    const handled = backPress.slice().reverse().some((fn) => fn());
    await env.settle();
    return handled;
  };
  env.appState = async (state) => {
    appState.slice().forEach((fn) => fn(state));
    await env.settle();
  };
  env.leaveAndReturn = async () => {
    await env.appState('background');
    await env.appState('active');
  };
  env.irSent = irSent;
  env.last = () => env.sockets[env.sockets.length - 1];
  await env.settle();
  return env;
}

test('Automático com IR e sem token: abrir, voltar e teclas só usam o infravermelho', async () => {
  const env = await openApp();
  await env.leaveAndReturn();
  const labels = ['Ligar ou desligar', 'Mudo', 'Voltar', 'Início', 'Reproduzir ou pausar', '5', 'Vermelho', 'Configurações da TV', 'Números, cores e configurações'];
  for (const label of labels) await env.press(label);
  mock.timers.tick(20000);
  await env.settle();
  assert.equal(env.sockets.length, 0);
  assert.equal(env.irSent.length, labels.length - 1, 'a última só abre os números no próprio app');
});

test('Automático com IR e sem token: abrir o teclado pareia e manda o que já foi digitado', async () => {
  const env = await openApp();
  await env.press('Teclado');
  assert.equal(env.sockets.length, 1);
  assert.equal(env.last().port, 8002);
  env.last().open();
  await env.type('oi');
  await env.done();
  env.last().event('ms.channel.connect', { token: 'NOVO' });
  await env.settle();
  assert.deepEqual(env.last().commands, ['base64']);
  assert.equal(env.last().sent[0].params.Cmd, Buffer.from('oi').toString('base64'));
  assert.equal(env.store.get(TOKEN_KEY), 'NOVO');
  assert.equal(env.store.get('samsung-id-for-ip:' + IP), CARD.id);
});

test('Automático com IR e sem token: escolher Wi-Fi pareia', async () => {
  const env = await openApp();
  await env.chooseSignal('Wi-Fi');
  assert.equal(env.sockets.length, 1);
});

test('Automático com IR e com token: conecta, refaz ao voltar e usa IR enquanto isso', async () => {
  const env = await openApp({ stored: { [TOKEN_KEY]: 'BOM' } });
  env.last().accept('BOM');
  await env.settle();
  await env.press('Mudo');
  assert.deepEqual(env.last().commands, ['KEY_MUTE']);
  await env.appState('active');
  assert.equal(env.sockets.length, 1, 'sem passar pelo segundo plano, nada muda');
  await env.leaveAndReturn();
  assert.equal(env.sockets.length, 2);
  await env.press('Mudo');
  assert.equal(env.irSent.length, 1);
  env.last().accept('BOM');
  await env.settle();
  await env.appState('active');
  assert.equal(env.sockets.length, 2);
  assert.ok(env.sockets.every((s) => s.port === 8002 && s.token === 'BOM'));
});

test('Wi-Fi: conecta uma vez ao abrir, mesmo sem token, e as teclas vão pela rede', async () => {
  const env = await openApp({ stored: { signal: 'wifi' } });
  assert.equal(env.sockets.length, 1);
  env.last().accept('NOVO');
  await env.settle();
  await env.press('Mudo');
  assert.deepEqual(env.last().commands, ['KEY_MUTE']);
  assert.equal(env.irSent.length, 0);
});

test('Só infravermelho: nada abre conexão', async () => {
  const env = await openApp({ stored: { signal: 'ir', [TOKEN_KEY]: 'BOM' } });
  await env.leaveAndReturn();
  await env.press('Mudo');
  assert.equal(env.sockets.length, 0);
});

test('Mac: conecta ao abrir e mantém a conexão quando a janela volta', async () => {
  const env = await openApp({ os: 'web', ir: false });
  assert.equal(env.sockets.length, 1);
  env.last().accept('NOVO');
  await env.settle();
  await env.leaveAndReturn();
  assert.equal(env.sockets.length, 1);
  await env.press('Mudo');
  assert.deepEqual(env.last().commands, ['KEY_MUTE']);
});

const saved = (env) => JSON.parse(env.store.get('my-themes') || '[]');

test('Temas: criar com as próprias cores salva, aplica na hora e volta ao abrir de novo', async () => {
  const env = await openApp();
  assert.equal(env.look('Tema Vinho'), null, 'fechada, a tela não fica montada');
  await env.openSettings();
  await env.press('Tema Vinho');
  assert.equal(env.store.get('theme'), 'vinho');
  await env.press('Criar tema');
  await env.press('Cor: Anel');
  await env.write('Código da cor: Anel', '#12a');
  await env.write('Nome do tema', '  Sala  ');
  await env.press('Salvar');
  const [mine] = saved(env);
  assert.equal(mine.name, 'Sala');
  assert.deepEqual(mine.colors, { ...env.themes.PRESETS.vinho.colors, ring: '#1122aa' }, 'só o anel mudou');
  assert.equal(env.store.get('theme'), mine.id);
  assert.equal(env.themes.C.ringTop, '#1122aa');

  const again = await openApp({ stored: Object.fromEntries(env.store) });
  assert.equal(again.themes.C.ringTop, '#1122aa');
  await again.openSettings();
  assert.equal(again.look('Tema Sala').props.accessibilityState.checked, true);
});

test('Temas: editar muda o mesmo tema e excluir volta para o Grafite', async () => {
  const env = await openApp();
  await env.openSettings();
  await env.press('Criar tema');
  await env.press('Salvar');
  mock.timers.tick(1000);
  await env.press('Criar tema');
  await env.press('Salvar');
  assert.deepEqual(saved(env).map((t) => t.name), ['Meu tema', 'Meu tema 2']);
  await env.press('Editar Meu tema 2');
  await env.write('Código da cor: Fundo', '#ffffff');
  await env.press('Salvar');
  assert.equal(saved(env).length, 2);
  assert.equal(saved(env)[1].colors.bg, '#ffffff');
  assert.equal(env.themes.C.statusBar, 'dark');
  await env.press('Excluir Meu tema 2');
  assert.equal(saved(env).length, 2, 'só exclui depois de confirmar');
  await env.press('Excluir');
  assert.deepEqual(saved(env).map((t) => t.name), ['Meu tema']);
  assert.equal(env.store.get('theme'), 'grafite');
  assert.equal(env.themes.C.name, 'Grafite');
});

test('Temas: voltar com mudanças pergunta antes de descartar; sem mudanças, sai direto', async () => {
  const env = await openApp();
  assert.equal(await env.back(), false, 'com a tela fechada, o voltar é do Android');
  await env.openSettings();
  await env.press('Criar tema');
  await env.back();
  assert.ok(env.look('Criar tema'));
  await env.press('Criar tema');
  await env.write('Código da cor: Fundo', '#ff0000');
  await env.back();
  assert.ok(env.look('Descartar'));
  await env.press('Continuar editando');
  assert.equal(env.look('Código da cor: Fundo').props.value, '#ff0000');
  await env.back();
  await env.press('Descartar');
  assert.ok(env.look('Criar tema'));
  assert.equal(saved(env).length, 0);
});

test('Configurações: IP inválido avisa e não troca a TV', async () => {
  const env = await openApp({ stored: { signal: 'ir' } });
  await env.openSettings();
  await env.press('Digitar o IP da TV');
  await env.write('Endereço IP da TV', '192.168.0.300');
  await env.press('Usar este IP');
  assert.equal(env.store.get('samsung-ip'), IP);
  await env.write('Endereço IP da TV', '192.168.0.60');
  await env.press('Usar este IP');
  assert.equal(env.store.get('samsung-ip'), '192.168.0.60');
});

const leds = (env) => env.all((n) => n.type?.name === 'Led').map((n) => n.props.color);

test('LED: todo botão do controle e das folhas pisca uma vez ao apertar', async () => {
  const env = await openApp({ inside: ['Key', 'Dpad', 'DpadArrow', 'Rocker', 'RockerHalf', 'AppKey'] });
  const buttons = env.all((n) => n.type === 'Pressable' && n.props.accessibilityRole === 'button' && !n.props.disabled);
  const names = buttons.map((n) => n.props.accessibilityLabel);
  for (const name of ['Ligar ou desligar', 'Configurar TV', 'Cima', 'OK', 'VOL mais', 'CH menos', 'Abrir YouTube', '7', 'Azul']) assert.ok(names.includes(name), name);
  for (const { props } of buttons) {
    const before = env.led.blinks;
    (props.onPressIn || props.onPress)();
    assert.equal(env.led.blinks, before + 1, props.accessibilityLabel);
    props.onPressOut?.();
  }
});

test('LED: a luz acende ao apertar e apaga sozinha', async () => {
  const env = await openApp({ inside: ['Led'] });
  const [light, ...others] = env.all((n) => n.type === 'Animated.View').map((n) => n.props.style.flat().find((s) => s.opacity)?.opacity).filter((v) => v && 'now' in v && v.now === 0);
  assert.ok(light, 'o brilho do LED segue o valor animado');
  assert.ok(others.every((v) => v === light), 'todos os LEDs acendem juntos');
  const seen = [];
  const { setValue } = light;
  light.setValue = function (v) {
    setValue.call(this, v);
    seen.push(this.now);
  };
  await env.press('Configurar TV');
  assert.deepEqual([...seen, light.now], [1, 0]);
});

test('LED: segurando o volume, pisca a cada repetição e para ao soltar', async () => {
  const env = await openApp({ inside: ['Rocker', 'RockerHalf'] });
  const { props } = env.all((n) => n.type === 'Pressable' && n.props.accessibilityLabel === 'VOL mais')[0];
  props.onPressIn();
  props.onLongPress();
  mock.timers.tick(450);
  assert.equal(env.led.blinks, 4);
  props.onPressOut();
  mock.timers.tick(1000);
  assert.equal(env.led.blinks, 4);
  assert.equal(env.irSent.length, 4, 'uma piscada por comando');
});

test('LED: começa vermelho; a cor escolhida vale na hora e volta ao abrir de novo', async () => {
  const env = await openApp();
  assert.deepEqual([...new Set(leds(env))], ['#ff2419']);
  await env.openSettings();
  await env.press('LED: Azul');
  assert.equal(env.store.get('led-color'), '#2f8dff');
  assert.deepEqual([...new Set(leds(env))], ['#2f8dff']);

  await env.press('LED: outra cor');
  const picker = () => env.all((n) => n.type?.name === 'ColorPicker')[0].props;
  picker().onActive(true);
  picker().onChange('#00ffcc');
  await env.settle();
  assert.equal(env.store.get('led-color'), '#2f8dff', 'arrastando, ainda não salva');
  picker().onActive(false);
  await env.settle();
  assert.equal(env.store.get('led-color'), '#00ffcc');

  const again = await openApp({ stored: Object.fromEntries(env.store) });
  assert.deepEqual([...new Set(leds(again))], ['#00ffcc']);
  await again.openSettings();
  again.look('LED ao tocar').props.onChange(false);
  await again.settle();
  assert.deepEqual(leds(again), [], 'desligado, some do controle');
  const off = await openApp({ stored: Object.fromEntries(again.store) });
  assert.deepEqual(leds(off), []);
});

test('LED: se a escolha de cor some no meio do arraste, a rolagem destrava', async () => {
  const env = await openApp();
  await env.openSettings();
  await env.press('LED: outra cor');
  const scroll = () => env.all((n) => n.type === 'ScrollView')[0].props.scrollEnabled;
  env.all((n) => n.type?.name === 'ColorPicker')[0].props.onActive(true);
  await env.settle();
  assert.equal(scroll(), false);
  env.look('LED ao tocar').props.onChange(false);
  await env.settle();
  assert.equal(scroll(), true);
});

test('LED: cor guardada inválida volta para o vermelho', async () => {
  const env = await openApp({ stored: { 'led-color': 'azulado' } });
  assert.deepEqual([...new Set(leds(env))], ['#ff2419']);
});

// Tudo o que a tela mostra ou o leitor de tela lê.
function words(env) {
  const out = new Set();
  const add = (v) => (Array.isArray(v) ? v.forEach(add) : typeof v === 'string' && out.add(v.trim()));
  env.all((n) => {
    for (const k of ['label', 'accessibilityLabel', 'placeholder', 'hint', 'name', 'title', 'question', 'yes', 'no', 'back', 'action', 'upLabel', 'downLabel']) {
      if (k === 'name' && typeof n.type !== 'function') continue; // nome de ícone
      add(n.props[k]);
    }
    if (n.type === 'Text') add(n.props.children);
  });
  return out;
}

test('Idioma: nenhuma tela mostra texto fora do idioma escolhido', async () => {
  const seen = {};
  const inside = ['Key', 'Dpad', 'DpadArrow', 'Rocker', 'RockerHalf', 'AppKey', 'Touchpad', 'Toggle', 'ColorPicker', 'Preview'];
  for (const lang of ['pt', 'en', 'es', 'zh']) {
    const mine = [{ id: 'meu-1', name: 'AAA', colors: { bg: '#111111', key: '#222222', icon: '#222222', ring: '#333333', center: '#111111', power: '#222222', accent: '#eeeeee' } }];
    const env = await openApp({ device: [lang], inside, stored: { theme: 'meu-1', 'my-themes': JSON.stringify(mine), 'shelf-apps': '["browser","tvplus"]' } });
    const all = new Set(words(env));
    const visit = async (label) => {
      await env.press(label);
      words(env).forEach((w) => all.add(w));
    };
    const { T } = env.i18n;
    await visit(T.useTouch);
    await visit(T.setUpTv);
    await visit(T.typeIp);
    await visit(T.useIp);
    await visit(T.deleteNamed('AAA'));
    await visit(T.cancel);
    for (const signal of [T.signals.wifi, T.signals.ir, T.signals.auto]) await visit(signal);
    await visit(T.ledOther);
    await visit(T.editNamed('AAA'));
    for (const role of env.themes.ROLES) await visit(T.colorOf(T.roles[role].label));
    await env.write(T.themeName, 'BBB');
    await visit(T.backToSettings);
    seen[lang] = all;
  }
  assert.ok(seen.zh.size > 90, 'a visita passou pelas telas: ' + seen.zh.size);
  // O que aparece igual em chinês e em português só pode ser marca, sigla, número ou nome de idioma.
  const fixed = ['AAA', 'OK', 'VOL', 'CH', 'Wi-Fi', 'esc', 'English', 'Português', 'Español', 'Free My TV', 'Stremio', 'YouTube', 'Netflix', 'TV Plus', 'Spotify', 'Xbox'];
  const same = (lang, cognates) => [...seen[lang]].filter((w) => seen.pt.has(w) && /[a-zà-ú]{2,}/i.test(w) && ![...fixed, ...cognates].includes(w));
  assert.deepEqual(same('zh', []), []);
  assert.deepEqual(same('en', ['TV', 'Menu', 'Menus']), []);
  // Palavras que são mesmo iguais em espanhol e português.
  const alike = ['TV', 'Teclado', 'Navegador', 'Abrir Navegador', 'Abrir TV Plus', 'Verde', 'Azul', 'LED: Verde', 'LED: Azul', 'Tema', 'Claro', 'Tema Claro', 'Tema AAA', 'Editar', 'Editar AAA', 'Editar tema', 'Automático', 'Idioma', 'Usar', 'Cancelar', 'Conectando…', 'Matiz', 'Centro', 'Descartar', '2 de 5'];
  assert.deepEqual(same('es', [...alike, ...['Automático', 'English', 'Português', 'Español', '简体中文'].map((n) => 'Idioma: ' + n)]), []);
});

test('Idioma: escolher troca na hora, fica salvo e "Automático" volta a seguir o aparelho', async () => {
  const env = await openApp({ device: ['es', 'en'] });
  assert.ok(env.look('Silenciar'));
  await env.openSettings();
  assert.equal(env.look('Idioma: Automático').props.accessibilityState.checked, true);
  await env.press('Idioma: 简体中文');
  assert.ok(env.look('静音'));
  assert.equal(env.look('Silenciar'), null);
  assert.equal(env.store.get('language'), 'zh');

  const again = await openApp({ device: ['es'], stored: Object.fromEntries(env.store) });
  assert.ok(again.look('静音'));
  await again.openSettings();
  await again.press('语言：自动');
  assert.ok(again.look('Silenciar'));
  const bad = await openApp({ device: ['en'], stored: { language: 'xx' } });
  assert.ok(bad.look('Mute'));
});

test('Mac: os menus da janela e a página acompanham o idioma do app', async () => {
  const env = await openApp({ os: 'web', ir: false, bridge: true, device: ['es'] });
  const sent = () => env.bridgeLog.filter((m) => m.op === 'lang');
  assert.equal(sent().at(-1).lang, 'es');
  assert.equal(env.document.documentElement.lang, 'es');
  await env.press('Ajustes del control');
  await env.press('Idioma: Português');
  assert.equal(sent().at(-1).lang, 'pt');
  assert.equal(env.document.documentElement.lang, 'pt-BR');
  // A janela ignora mensagens sem número.
  for (const m of sent()) assert.equal(typeof m.id, 'number');
  const count = sent().length;
  await env.press('Tema Preto');
  assert.equal(sent().length, count, 'só avisa quando muda');
});
