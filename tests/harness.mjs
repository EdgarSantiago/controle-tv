// Roda o código do app no Node com armazenamento, WebSocket, fetch e módulos nativos simulados.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const IP = '192.168.0.50';
export const TOKEN_KEY = 'samsung-token:' + IP;

/** Deixa correrem as promessas pendentes (armazenamento, fetch). Não depende de timers. */
export async function flush() {
  for (let i = 0; i < 60; i++) await Promise.resolve();
}

// card: o que a TV responde em :8001/api/v2/ (null = não responde).
export function setup({ stored = {}, card = null, bridge = false, mocks = {} } = {}) {
  const store = new Map(Object.entries(stored));
  const sockets = [];
  const env = { store, sockets, card };

  class FakeSocket {
    constructor(url) {
      this.url = url;
      this.port = Number(new URL(url).port);
      this.token = new URL(url).searchParams.get('token');
      this.sent = [];
      this.closed = false;
      sockets.push(this);
    }
    send(data) {
      this.sent.push(JSON.parse(data));
    }
    // Como num socket morto: fechar não gera onclose.
    close() {
      this.closed = true;
    }
    // Ações da TV ou da rede:
    open() {
      this.onopen();
    }
    event(event, data) {
      this.onmessage({ data: JSON.stringify({ event, data }) });
    }
    drop(code = 1006) {
      this.onclose({ code });
    }
    accept(token) {
      this.open();
      this.event('ms.channel.connect', token ? { token } : {});
    }
    get commands() {
      return this.sent.map((m) => m.params.DataOfCmd);
    }
  }

  const AsyncStorage = {
    getItem: async (k) => (store.has(k) ? store.get(k) : null),
    setItem: async (k, v) => void store.set(k, v),
    removeItem: async (k) => void store.delete(k),
    multiGet: async (keys) => keys.map((k) => [k, store.has(k) ? store.get(k) : null]),
  };
  const sandbox = {
    console: { log() {} },
    process: { env: {} },
    URL,
    WebSocket: FakeSocket,
    setTimeout: (...a) => globalThis.setTimeout(...a),
    clearTimeout: (...a) => globalThis.clearTimeout(...a),
    setInterval: (...a) => globalThis.setInterval(...a),
    clearInterval: (...a) => globalThis.clearInterval(...a),
    Date: { now: () => Date.now() },
    fetch: async () => {
      if (!env.card) throw new Error('rede fora');
      return { ok: true, text: async () => JSON.stringify({ device: env.card }) };
    },
  };
  if (bridge) {
    // Janela do Mac: a parte nativa recebe { op, id, url } e responde por __tv(id, tipo, dado).
    env.bridgeLog = [];
    const postMessage = (m) => {
      env.bridgeLog.push(m);
      if (m.op === 'probe') sandbox.__tv(m.id, 'probe', env.card ? JSON.stringify({ device: env.card }) : '');
    };
    sandbox.webkit = { messageHandlers: { tv: { postMessage } } };
    env.document = sandbox.document = { documentElement: {}, addEventListener() {}, removeEventListener() {} };
    env.native = (id, type, data = '') => sandbox.__tv(id, type, data);
  }
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const cache = {};
  const load = (file) => {
    if (cache[file]) return cache[file];
    const js = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: file,
    }).outputText;
    const exports = (cache[file] = {});
    const require = (name) => {
      if (name === '@react-native-async-storage/async-storage') return { __esModule: true, default: AsyncStorage };
      if (name in mocks) return mocks[name];
      if (/\.(png|wav)$/.test(name)) return 1;
      if (name.startsWith('.')) {
        const base = path.resolve(path.dirname(file), name);
        return load(existsSync(base + '.ts') ? base + '.ts' : base + '.tsx');
      }
      throw new Error('import sem simulação: ' + name);
    };
    vm.runInContext(`(function (exports, require) {${js}\n})`, sandbox, { filename: file })(exports, require);
    return exports;
  };
  env.load = (rel) => load(path.join(ROOT, rel));
  return env;
}
