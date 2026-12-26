import AsyncStorage from '@react-native-async-storage/async-storage';

export type Status = 'offline' | 'connecting' | 'waiting' | 'connected';

const APP_NAME = 'Controle';
// "Controle" em base64; a TV mostra esse nome no aviso de permissão.
const APP_NAME_B64 = 'Q29udHJvbGU=';
const TOKEN_KEY = 'samsung-token:'; // token por IP (mantido por compatibilidade)
const TOKEN_ID_KEY = 'samsung-token-id:'; // token por aparelho (uuid): sobrevive à troca de IP
const ID_FOR_IP_KEY = 'samsung-id-for-ip:'; // qual aparelho respondeu num IP
const IP_KEY = 'samsung-ip';
// Primeiro palpite, até o app achar a TV na rede. O da sua casa fica em .env.local, fora do Git:
// EXPO_PUBLIC_TV_IP=192.168.0.x
export const DEFAULT_IP = process.env.EXPO_PUBLIC_TV_IP || '192.168.0.10';

// Ids conferidos na própria TV (lista de apps instalados).
export const APPS = {
  freemytv: { name: 'Free My TV', id: 'FreeMyTVio.FreeMyTV' },
  stremio: { name: 'Stremio', id: 'IkWsFHtOY9.Stremio' },
  youtube: { name: 'YouTube', id: '111299001912' },
  netflix: { name: 'Netflix', id: '3201907018807' },
  tvplus: { name: 'TV Plus', id: 'HEPsqFNie0.tvplusstandalone' },
  browser: { name: 'Navegador', id: '3202010022079' },
  spotify: { name: 'Spotify', id: '3201606009684' },
  xbox: { name: 'Xbox', id: 'GHI3a0zMSx.XboxGamePass' },
};
export type AppKeyName = keyof typeof APPS;
export const APP_ORDER = Object.keys(APPS) as AppKeyName[];
export const MAX_SHELF = 5;
const SHELF_KEY = 'shelf-apps';
const DEFAULT_SHELF: AppKeyName[] = ['freemytv', 'stremio', 'youtube'];

export async function loadShelf(): Promise<AppKeyName[]> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(SHELF_KEY)) || 'null');
    if (Array.isArray(saved)) {
      const valid = saved.filter((k) => k in APPS).slice(0, MAX_SHELF) as AppKeyName[];
      if (valid.length) return valid;
    }
  } catch {}
  return DEFAULT_SHELF;
}

export async function saveShelf(shelf: AppKeyName[]): Promise<void> {
  await AsyncStorage.setItem(SHELF_KEY, JSON.stringify(shelf));
}

type Listener = (status: Status) => void;

// No Mac o app roda dentro de uma janela web, que não consegue aceitar o certificado
// da TV. Lá a conexão é feita pela parte nativa, e estas funções conversam com ela.
type Bridge = { postMessage: (message: object) => void };
export function nativeBridge(): Bridge | null {
  const w = globalThis as any;
  return (w.webkit && w.webkit.messageHandlers && w.webkit.messageHandlers.tv) || null;
}
let bridgeId = 1;
const bridgeHandlers: Record<number, (type: string, data: string) => void> = {};
(globalThis as any).__tv = (id: number, type: string, data: string) => {
  const handler = bridgeHandlers[id];
  if (handler) handler(type, data);
};

class BridgeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  private id = bridgeId++;
  constructor(private bridge: Bridge, url: string) {
    bridgeHandlers[this.id] = (type, data) => {
      if (type === 'open') this.onopen && this.onopen();
      else if (type === 'message') this.onmessage && this.onmessage({ data });
      else if (type === 'close') {
        delete bridgeHandlers[this.id];
        this.onclose && this.onclose({ code: Number(data) || 1006 });
      }
    };
    bridge.postMessage({ op: 'open', id: this.id, url });
  }
  send(data: string) {
    this.bridge.postMessage({ op: 'send', id: this.id, data });
  }
  close() {
    this.bridge.postMessage({ op: 'close', id: this.id });
  }
}

function bridgePost(bridge: Bridge, url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const id = bridgeId++;
    const timer = setTimeout(() => {
      delete bridgeHandlers[id];
      resolve(false);
    }, 8000);
    bridgeHandlers[id] = (_type, data) => {
      clearTimeout(timer);
      delete bridgeHandlers[id];
      resolve(data === '1');
    };
    bridge.postMessage({ op: 'post', id, url });
  });
}
// No Mac, um GET pela parte nativa (a janela web não alcança a TV direto). Devolve o corpo ou null.
function bridgeGet(bridge: Bridge, url: string, ms: number): Promise<string | null> {
  return new Promise((resolve) => {
    const id = bridgeId++;
    const timer = setTimeout(() => {
      delete bridgeHandlers[id];
      resolve(null);
    }, ms + 800);
    bridgeHandlers[id] = (_type, data) => {
      clearTimeout(timer);
      delete bridgeHandlers[id];
      resolve(data || null);
    };
    bridge.postMessage({ op: 'probe', id, url });
  });
}
// Avisos da TV sobre campos de texto: abriu um campo, mudou o texto, fechou.
export type ImeEvent = { type: 'start' | 'update' | 'end'; text?: string };
type ImeListener = (event: ImeEvent) => void;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8Bytes(text: string): number[] {
  const bytes: number[] = [];
  const encoded = encodeURIComponent(text);
  for (let i = 0; i < encoded.length; i++) {
    if (encoded[i] === '%') {
      bytes.push(parseInt(encoded.substr(i + 1, 2), 16));
      i += 2;
    } else {
      bytes.push(encoded.charCodeAt(i));
    }
  }
  return bytes;
}

export function toBase64(text: string): string {
  const b = utf8Bytes(text);
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < b.length ? B64[(n >> 6) & 63] : '=';
    out += i + 2 < b.length ? B64[n & 63] : '=';
  }
  return out;
}

export function fromBase64(data: string): string {
  const clean = data.replace(/[^A-Za-z0-9+/]/g, '');
  let escaped = '';
  for (let i = 0; i < clean.length; i += 4) {
    const c = [0, 1, 2, 3].map((k) => B64.indexOf(clean[i + k] || 'A'));
    const n = (c[0] << 18) | (c[1] << 12) | (c[2] << 6) | c[3];
    const count = Math.min(3, Math.floor(((clean.length - i) * 3) / 4));
    for (let k = 0; k < count; k++) {
      escaped += '%' + ('0' + ((n >> (16 - 8 * k)) & 255).toString(16)).slice(-2);
    }
  }
  try {
    return decodeURIComponent(escaped);
  } catch {
    return '';
  }
}

export async function loadIp(): Promise<string> {
  return (await AsyncStorage.getItem(IP_KEY)) || DEFAULT_IP;
}

export async function saveIp(ip: string): Promise<void> {
  await AsyncStorage.setItem(IP_KEY, ip);
}

// tokenAuth: a TV guarda a permissão por token, o que só acontece pela porta 8002 (2018 em diante).
export type TvInfo = { ip: string; id: string; name: string; model: string; tokenAuth: boolean };

function tidyName(name: unknown): string {
  return String(name || 'TV')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
}

async function httpGet(url: string, ms: number): Promise<string | null> {
  const bridge = nativeBridge();
  if (bridge) return bridgeGet(bridge, url, ms);
  const g = globalThis as any;
  const ctrl = typeof g.AbortController === 'function' ? new g.AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Pergunta ao endereço se ali mora uma TV Samsung, lendo o cartão de visita dela (porta 8001).
export async function probeTv(ip: string): Promise<TvInfo | null> {
  const body = await httpGet(`http://${ip}:8001/api/v2/`, 1500);
  if (!body) return null;
  try {
    const data = JSON.parse(body);
    const dev = data && data.device;
    if (!dev || dev.type !== 'Samsung SmartTV') return null;
    return {
      ip,
      id: String(dev.id || dev.duid || dev.udn || ip),
      name: tidyName(dev.name),
      model: String(dev.modelName || ''),
      tokenAuth: String(dev.TokenAuthSupport) === 'true',
    };
  } catch {
    return null;
  }
}

function subnetBases(hints: (string | null | undefined)[]): string[] {
  const bases: string[] = [];
  const add = (b: string) => {
    if (b && !bases.includes(b)) bases.push(b);
  };
  for (const h of hints) {
    if (h && /^\d{1,3}(\.\d{1,3}){3}$/.test(h)) add(h.split('.').slice(0, 3).join('.'));
  }
  ['192.168.0', '192.168.1', '192.168.15', '192.168.68', '10.0.0'].forEach(add);
  return bases;
}

async function inPool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      await fn(items[i++]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}

// Varre a rede local atrás de TVs Samsung. Para na primeira faixa (/24) que encontrar alguma.
export async function discoverTvs(hint?: string): Promise<TvInfo[]> {
  const stored = await AsyncStorage.getItem(IP_KEY);
  const bases = subnetBases([hint, stored, DEFAULT_IP]);
  const found: TvInfo[] = [];
  for (const base of bases) {
    const hosts: string[] = [];
    for (let n = 1; n <= 254; n++) hosts.push(`${base}.${n}`);
    await inPool(hosts, 40, async (ip) => {
      const tv = await probeTv(ip);
      if (tv && !found.some((f) => f.id === tv.id)) found.push(tv);
    });
    if (found.length) break;
  }
  return found;
}

// Anota qual aparelho responde neste IP, para não confundir uma TV com outra depois.
export async function rememberTv(tv: TvInfo): Promise<void> {
  await AsyncStorage.setItem(ID_FOR_IP_KEY + tv.ip, tv.id);
}

// Passa a usar esta TV: guarda o IP e o aparelho e leva junto o token já autorizado — mesmo que
// a TV tenha trocado de IP —, para não precisar confirmar de novo na tela.
export async function adoptTv(ip: string, id?: string): Promise<void> {
  const oldIp = await AsyncStorage.getItem(IP_KEY);
  if (id) await AsyncStorage.setItem(ID_FOR_IP_KEY + ip, id);
  let token = await AsyncStorage.getItem(TOKEN_KEY + ip);
  if (!token && id) token = await AsyncStorage.getItem(TOKEN_ID_KEY + id);
  if (!token && oldIp && oldIp !== ip) {
    // Token de outra TV não serve: esta aqui mostraria o aviso sem ninguém ter pedido.
    const oldId = await AsyncStorage.getItem(ID_FOR_IP_KEY + oldIp);
    if (!id || !oldId || oldId === id) token = await AsyncStorage.getItem(TOKEN_KEY + oldIp);
  }
  if (token) {
    await AsyncStorage.setItem(TOKEN_KEY + ip, token);
    if (id) await AsyncStorage.setItem(TOKEN_ID_KEY + id, token);
  }
  await AsyncStorage.setItem(IP_KEY, ip);
}

// Quantas vezes seguidas insistir quando a conexão cai entre abrir e a TV liberar.
const MAX_STALLS = 2;
// Depois disso, uma tentativa sem resposta está morta: a conexão leva no máximo 10 s e o aviso na
// tela da TV some em cerca de 30 s.
const CONNECTING_LIMIT = 15000;
const WAITING_LIMIT = 60000;

export class SamsungRemote {
  private ws: WebSocket | null = null;
  private status: Status = 'offline';
  private listeners: Listener[] = [];
  private imeListeners: ImeListener[] = [];
  private queue: string[] = [];
  private secure = true;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private hasToken = false;
  private pairing = false; // o usuário pediu para parear e a TV ainda não respondeu
  private unanswered = false; // a TV perguntou, mesmo com token, e ninguém respondeu
  private stalls = 0;
  private startedAt = 0;

  // Sem autoPair, só conecta sozinho se já houver token; sem token, espera um pair().
  constructor(private ip: string, private autoPair = true) {}

  // Token desta TV: primeiro pelo IP; se não houver, pelo aparelho (uuid) que responde neste IP.
  private async tokenForIp(): Promise<string | null> {
    const direct = await AsyncStorage.getItem(TOKEN_KEY + this.ip);
    if (direct) return direct;
    const id = await AsyncStorage.getItem(ID_FOR_IP_KEY + this.ip);
    if (id) return AsyncStorage.getItem(TOKEN_ID_KEY + id);
    return null;
  }

  // Guarda o token pelo IP e também pelo aparelho, para sobreviver a uma futura troca de IP.
  private async storeToken(token: string): Promise<void> {
    await AsyncStorage.setItem(TOKEN_KEY + this.ip, token);
    const id = await AsyncStorage.getItem(ID_FOR_IP_KEY + this.ip);
    if (id) await AsyncStorage.setItem(TOKEN_ID_KEY + id, token);
  }

  // Esquece o token recusado, sem tocar em um mais novo que já tenha sido guardado.
  private async forgetToken(token: string): Promise<void> {
    const id = await AsyncStorage.getItem(ID_FOR_IP_KEY + this.ip);
    const keys = [TOKEN_KEY + this.ip].concat(id ? TOKEN_ID_KEY + id : []);
    for (const key of keys) {
      if ((await AsyncStorage.getItem(key)) === token) await AsyncStorage.removeItem(key);
    }
  }

  onStatus(listener: Listener): () => void {
    this.listeners.push(listener);
    listener(this.status);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  onIme(listener: ImeListener): () => void {
    this.imeListeners.push(listener);
    return () => {
      this.imeListeners = this.imeListeners.filter((l) => l !== listener);
    };
  }

  // Substitui o texto inteiro do campo que está aberto na TV.
  sendText(text: string) {
    if (this.status !== 'connected' || !this.ws) return;
    this.ws.send(
      JSON.stringify({
        method: 'ms.remote.control',
        params: { Cmd: toBase64(text), DataOfCmd: 'base64', TypeOfRemote: 'SendInputString' },
      })
    );
  }

  endText() {
    if (this.status !== 'connected' || !this.ws) return;
    this.ws.send(JSON.stringify({ method: 'ms.remote.control', params: { TypeOfRemote: 'SendInputEnd' } }));
  }

  getStatus(): Status {
    return this.status;
  }

  private setStatus(status: Status) {
    if (this.status === status) return;
    this.status = status;
    this.listeners.forEach((l) => l(status));
  }

  // Conecta por ação do usuário: pode fazer a TV mostrar o aviso de permissão.
  pair(): Promise<void> {
    this.dropIfStuck();
    if (this.status !== 'connected') this.pairing = true;
    return this.connect();
  }

  // Abandona o socket atual; os eventos atrasados dele passam a ser ignorados.
  private drop() {
    const old = this.ws;
    this.ws = null;
    this.attempt++;
    this.pairing = false;
    try {
      old?.close();
    } catch {}
  }

  private dropIfStuck() {
    if (!this.ws || this.status === 'connected') return;
    const limit = this.status === 'waiting' ? WAITING_LIMIT : CONNECTING_LIMIT;
    if (Date.now() - this.startedAt > limit) this.drop();
  }

  // Volta do segundo plano. O socket pode ter morrido sem avisar (o sistema congela o app e nenhum
  // onclose chega), então refaz a conexão. Num primeiro pareamento (sem token) não mexe: o aviso
  // ainda pode estar na TV. Na TV antiga sem autoPair, só solta: as teclas voltam ao infravermelho.
  resume(): Promise<void> {
    this.stalls = 0;
    if (this.ws && (this.hasToken || (this.status === 'connected' && !this.secure))) this.drop();
    return this.connect();
  }

  async connect(): Promise<void> {
    if (this.closed) return;
    this.dropIfStuck();
    if (this.ws && (this.status === 'connected' || this.status === 'connecting' || this.status === 'waiting')) {
      return;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const attempt = ++this.attempt;
    this.setStatus('connecting');

    // O token só vale na 8002; na 8001 a TV o ignora e pergunta de novo.
    const token = this.secure ? await this.tokenForIp() : null;
    if (attempt !== this.attempt || this.closed) return;
    this.hasToken = !!token;
    if ((!token || this.unanswered) && !this.autoPair && !this.pairing) {
      this.queue = [];
      this.setStatus('offline');
      return;
    }

    const base = this.secure ? `wss://${this.ip}:8002` : `ws://${this.ip}:8001`;
    let url = `${base}/api/v2/channels/samsung.remote.control?name=${APP_NAME_B64}`;
    if (token) url += `&token=${token}`;

    let ws: WebSocket;
    try {
      const bridge = nativeBridge();
      ws = bridge ? (new BridgeSocket(bridge, url) as unknown as WebSocket) : new WebSocket(url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    this.startedAt = Date.now();
    let gotConnect = false;
    let opened = false;
    let refused = false;

    ws.onopen = () => {
      if (attempt !== this.attempt) {
        // No Android, fechar antes de abrir não tem efeito: o socket abandonado se fecha aqui.
        ws.close();
        return;
      }
      opened = true;
      console.log('[tv] abriu', this.secure ? '8002' : '8001', '| token enviado:', token ? 'sim' : 'nao');
      // Aberto, mas a TV só libera depois de mandar ms.channel.connect
      // (na primeira vez, depois que o aviso na tela é aceito).
      this.setStatus('waiting');
    };

    ws.onmessage = (event) => {
      if (attempt !== this.attempt) return;
      let msg: any;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg.event !== 'ms.channel.connect') console.log('[tv] evento', msg.event);
      if (msg.event === 'ms.channel.connect') {
        gotConnect = true;
        this.pairing = false;
        this.unanswered = false;
        this.stalls = 0;
        const data = msg.data || {};
        const clients: any[] = Array.isArray(data.clients) ? data.clients : [];
        const fromClient = clients.map((c) => c && c.attributes && c.attributes.token).filter(Boolean)[0];
        const newToken = data.token || fromClient;
        if (newToken) {
          this.hasToken = true;
          this.storeToken(String(newToken));
        }
        console.log('[tv] conectado; token recebido:', newToken ? 'sim' : 'nao', '| token enviado:', token ? 'sim' : 'nao');
        this.setStatus('connected');
        const pending = this.queue;
        this.queue = [];
        pending.forEach((key) => this.sendNow(key));
      } else if (msg.event === 'ms.remote.imeStart') {
        this.imeListeners.forEach((l) => l({ type: 'start' }));
      } else if (msg.event === 'ms.remote.imeUpdate') {
        const text = typeof msg.data === 'string' ? fromBase64(msg.data) : '';
        this.imeListeners.forEach((l) => l({ type: 'update', text }));
      } else if (msg.event === 'ms.remote.imeEnd') {
        this.imeListeners.forEach((l) => l({ type: 'end' }));
      } else if (msg.event === 'ms.channel.unauthorized') {
        // A TV recusou o token enviado: esquece (por IP e por aparelho).
        refused = true;
        if (token) {
          this.hasToken = false;
          this.forgetToken(token);
        }
        ws.close();
      } else if (msg.event === 'ms.channel.timeOut') {
        refused = true;
        this.unanswered = true;
        ws.close();
      }
    };

    ws.onerror = () => {
      // onclose vem em seguida e cuida da nova tentativa.
    };

    ws.onclose = async (event) => {
      if (attempt !== this.attempt) return;
      console.log('[tv] fechou', this.secure ? '8002' : '8001', 'codigo', event && event.code, 'abriu:', opened, 'liberou:', gotConnect);
      this.ws = null;
      this.setStatus('offline');
      if (gotConnect) {
        this.scheduleRetry();
      } else if (opened) {
        // A TV abriu e não liberou: não insiste sozinho, para não encher a tela dela de pedidos;
        // a próxima tecla tenta de novo. Com token e sem recusa, foi a rede que caiu no meio.
        this.pairing = false;
        if (token && !refused && this.stalls++ < MAX_STALLS) this.scheduleRetry();
      } else {
        // Nem abriu. A 8001 é só para TV antiga, que não usa token, e quem diz isso é a própria TV:
        // uma falha de rede na 8002 não basta para trocar de porta. Vale mesmo com token salvo, que
        // pode ter sido herdado de outra TV.
        const tv = this.secure ? await probeTv(this.ip) : null;
        if (attempt !== this.attempt || this.closed) return;
        this.secure = !tv || tv.tokenAuth;
        // O pedido do usuário vale para esta tentativa, não para um aviso inesperado mais tarde.
        if (this.secure) this.pairing = false;
        this.scheduleRetry();
      }
    };
  }

  private scheduleRetry() {
    if (this.closed || this.retryTimer) return;
    this.setStatus('offline');
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, 4000);
  }

  private sendNow(key: string) {
    if (!this.ws) return;
    this.ws.send(
      JSON.stringify({
        method: 'ms.remote.control',
        params: {
          Cmd: 'Click',
          DataOfCmd: key,
          Option: 'false',
          TypeOfRemote: 'SendRemoteKey',
        },
      })
    );
  }

  sendKey(key: string) {
    if (this.status === 'connected') {
      this.sendNow(key);
      return;
    }
    // Guarda só as últimas teclas para não despejar uma fila velha na TV.
    this.queue = this.queue.concat(key).slice(-3);
    this.connect();
  }

  async launchApp(appId: string): Promise<boolean> {
    const url = `http://${this.ip}:8001/api/v2/applications/${appId}`;
    const bridge = nativeBridge();
    if (bridge) return bridgePost(bridge, url);
    try {
      const res = await fetch(url, {
        method: 'POST',
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  destroy() {
    this.closed = true;
    this.attempt++;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
    }
    this.ws = null;
    this.listeners = [];
    this.imeListeners = [];
  }
}

export { APP_NAME };
