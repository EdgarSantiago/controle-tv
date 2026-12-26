// Rodar: node --test "tests/*.test.mjs"
import assert from 'node:assert/strict';
import { beforeEach, afterEach, mock, test } from 'node:test';
import { IP, TOKEN_KEY, flush, setup } from './harness.mjs';

const MODERN = { type: 'Samsung SmartTV', id: 'uuid:tv', name: 'TV', TokenAuthSupport: 'true' };
const LEGACY = { type: 'Samsung SmartTV', id: 'uuid:velha', name: 'TV velha' };

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }));
afterEach(() => mock.timers.reset());

function make(options = {}, autoPair) {
  const env = setup(options);
  const { SamsungRemote } = env.load('src/samsung.ts');
  env.remote = new SamsungRemote(IP, autoPair);
  env.last = () => env.sockets[env.sockets.length - 1];
  env.ports = () => env.sockets.map((s) => s.port);
  return env;
}
async function retry() {
  mock.timers.tick(4000);
  await flush();
}
async function connected(options, autoPair) {
  const env = make({ stored: { [TOKEN_KEY]: 'BOM' }, card: MODERN, ...options }, autoPair);
  env.remote.connect();
  await flush();
  env.last().accept('BOM');
  await flush();
  assert.equal(env.remote.getStatus(), 'connected');
  return env;
}

test('com token: falhas de rede insistem na 8002 e não apagam o token', async () => {
  const env = await connected();
  env.last().drop();
  for (let i = 0; i < 5; i++) {
    await retry();
    env.last().drop();
    await flush();
  }
  assert.deepEqual([...new Set(env.ports())], [8002]);
  assert.ok(env.sockets.every((s) => s.token === 'BOM'));
  assert.equal(env.store.get(TOKEN_KEY), 'BOM');
  await retry();
  env.last().accept('BOM');
  assert.equal(env.remote.getStatus(), 'connected');
});

test('voltar do segundo plano refaz o socket morto com o token', async () => {
  const env = await connected();
  const dead = env.last();
  env.remote.resume();
  assert.notEqual(env.remote.getStatus(), 'connected', 'deixa de valer já, antes da próxima tecla');
  await flush();
  assert.equal(env.sockets.length, 2);
  assert.ok(dead.closed);
  assert.equal(env.last().port, 8002);
  assert.equal(env.last().token, 'BOM');
  env.remote.sendKey('KEY_UP');
  env.last().accept('BOM');
  assert.deepEqual(env.last().commands, ['KEY_UP']);
  assert.deepEqual(dead.commands, []);
  dead.drop(); // o fim atrasado do socket antigo não derruba o novo
  await retry();
  assert.equal(env.remote.getStatus(), 'connected');
  assert.equal(env.sockets.length, 2);
});

test('queda entre abrir e a TV liberar: tenta de novo, com limite', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'BOM' } });
  env.remote.connect();
  await flush();
  for (let i = 0; i < 5; i++) {
    if (env.last().dropped) break;
    env.last().open();
    env.last().drop();
    env.last().dropped = true;
    await retry();
  }
  assert.deepEqual(env.ports(), [8002, 8002, 8002]);
  assert.equal(env.store.get(TOKEN_KEY), 'BOM');
});

test('token recusado pela 8002 é esquecido, sem insistir sozinho', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'RUIM', ['samsung-id-for-ip:' + IP]: 'uuid:tv', 'samsung-token-id:uuid:tv': 'RUIM' } });
  env.remote.connect();
  await flush();
  env.last().open();
  env.last().event('ms.channel.unauthorized');
  env.last().drop();
  await flush();
  await retry();
  assert.equal(env.store.has(TOKEN_KEY), false);
  assert.equal(env.store.has('samsung-token-id:uuid:tv'), false);
  assert.equal(env.sockets.length, 1);
});

test('aviso ignorado na TV (timeOut) não apaga o token nem insiste', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'BOM' } });
  env.remote.connect();
  await flush();
  env.last().open();
  env.last().event('ms.channel.timeOut');
  env.last().drop();
  await flush();
  await retry();
  assert.equal(env.store.get(TOKEN_KEY), 'BOM');
  assert.equal(env.sockets.length, 1);
});

test('Wi-Fi sem token: pareia pela 8002, guarda o token e o usa na volta', async () => {
  const env = make({ card: MODERN });
  env.remote.connect();
  await flush();
  assert.equal(env.last().token, null);
  env.last().open();
  assert.equal(env.remote.getStatus(), 'waiting');
  env.last().event('ms.channel.connect', { token: 'NOVO' });
  await flush();
  assert.equal(env.store.get(TOKEN_KEY), 'NOVO');
  env.remote.resume();
  await flush();
  assert.equal(env.last().token, 'NOVO');
  assert.deepEqual(env.ports(), [8002, 8002]);
});

test('Wi-Fi sem token: TV com token ou rede fora nunca vai para a 8001', async () => {
  for (const card of [MODERN, null]) {
    const env = make({ card });
    env.remote.connect();
    await flush();
    for (let i = 0; i < 3; i++) {
      env.last().drop();
      await flush();
      await retry();
    }
    assert.deepEqual(env.ports(), [8002, 8002, 8002, 8002]);
  }
});

test('TV antiga, sem token: cai na 8001 e fica nela', async () => {
  const env = make({ card: LEGACY });
  env.remote.connect();
  await flush();
  env.last().drop();
  await flush();
  await retry();
  assert.equal(env.last().port, 8001);
  env.last().accept();
  env.remote.resume();
  await flush();
  env.last().accept();
  env.last().drop();
  await flush();
  await retry();
  assert.deepEqual(env.ports(), [8002, 8001, 8001, 8001]);
});

test('sem autoPair e sem token: abrir, voltar e teclas não abrem conexão', async () => {
  const env = make({ card: MODERN }, false);
  env.remote.connect();
  await flush();
  env.remote.resume();
  await flush();
  env.remote.sendKey('KEY_UP');
  await flush();
  await retry();
  assert.equal(env.sockets.length, 0);
  assert.equal(env.remote.getStatus(), 'offline');

  env.remote.pair();
  await flush();
  env.last().accept('NOVO');
  await flush();
  assert.deepEqual(env.last().commands, [], 'tecla antiga não sai depois');
  env.last().drop();
  await retry();
  assert.equal(env.last().token, 'NOVO', 'pareado, reconecta sozinho');
});

test('sem autoPair: pedido que falhou não vira aviso inesperado na TV depois', async () => {
  const env = make({ card: null }, false);
  env.remote.pair();
  await flush();
  env.last().drop();
  await flush();
  await retry();
  await retry();
  assert.equal(env.sockets.length, 1);
});

test('sem autoPair: pair() já conectado não deixa pedido pendente', async () => {
  const env = await connected({}, false);
  env.remote.pair();
  env.store.delete(TOKEN_KEY);
  env.last().drop();
  await flush();
  await retry();
  assert.equal(env.sockets.length, 1);
});

test('sem autoPair: TV antiga pareia pela 8001 quando o usuário pede', async () => {
  const env = make({ card: LEGACY }, false);
  env.remote.pair();
  await flush();
  env.last().drop();
  await flush();
  await retry();
  assert.deepEqual(env.ports(), [8002, 8001]);
});

test('TV antiga com token herdado de outra: usa a 8001, sem o token', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'DE-OUTRA' }, card: LEGACY });
  env.remote.connect();
  await flush();
  env.last().drop();
  await flush();
  await retry();
  assert.deepEqual(env.ports(), [8002, 8001]);
  assert.equal(env.last().token, null);
  env.last().accept();
  assert.equal(env.remote.getStatus(), 'connected');
});

test('voltar refaz a conexão mesmo quando a TV não repete o token', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'BOM' }, card: MODERN });
  env.remote.connect();
  await flush();
  env.last().accept();
  env.remote.resume();
  await flush();
  assert.deepEqual(env.sockets.map((s) => s.token), ['BOM', 'BOM']);
});

test('voltar com o aviso ainda na TV preserva o pedido; se ele morreu, dá para pedir de novo', async () => {
  const env = make({ card: MODERN }, false);
  env.remote.pair();
  await flush();
  env.last().open();
  mock.timers.tick(20000);
  env.remote.resume();
  await flush();
  assert.equal(env.sockets.length, 1);
  assert.equal(env.last().closed, false);

  mock.timers.tick(60000);
  env.remote.resume();
  await flush();
  assert.equal(env.remote.getStatus(), 'offline', 'voltar não refaz o pedido sozinho');
  assert.equal(env.sockets.length, 1);
  env.remote.pair();
  await flush();
  assert.equal(env.sockets.length, 2);
});

test('aviso que sumiu sem resposta: pedir de novo refaz a conexão', async () => {
  const env = make({ card: MODERN }, false);
  env.remote.pair();
  await flush();
  env.last().open();
  mock.timers.tick(61000);
  env.remote.pair();
  await flush();
  assert.equal(env.sockets.length, 2);
});

test('sem autoPair: TV que não dá token não é reconectada sozinha', async () => {
  const env = make({ card: MODERN }, false);
  env.remote.pair();
  await flush();
  env.last().accept();
  env.last().drop();
  await flush();
  await retry();
  assert.equal(env.sockets.length, 1);
});

test('sem autoPair: na volta, a TV antiga é solta para as teclas irem por infravermelho', async () => {
  const env = make({ card: LEGACY }, false);
  env.remote.pair();
  await flush();
  env.last().drop();
  await flush();
  await retry();
  env.last().accept();
  env.remote.resume();
  await flush();
  assert.equal(env.remote.getStatus(), 'offline');
  assert.ok(env.last().closed);
  assert.equal(env.sockets.length, 2);
  env.remote.pair();
  await flush();
  assert.deepEqual(env.ports(), [8002, 8001, 8001]);
});

test('trocar de TV não leva o token de outra; trocar só de IP leva', async () => {
  const other = '192.168.0.99';
  const stored = { 'samsung-ip': IP, [TOKEN_KEY]: 'BOM', ['samsung-id-for-ip:' + IP]: 'uuid:tv' };
  for (const [id, expected] of [['uuid:outra', undefined], ['uuid:tv', 'BOM']]) {
    const env = setup({ stored });
    await env.load('src/samsung.ts').adoptTv(other, id);
    assert.equal(env.store.get('samsung-token:' + other), expected);
  }
});

test('conexão travada antes de abrir: a próxima tecla refaz', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'BOM' } });
  env.remote.connect();
  await flush();
  env.remote.sendKey('KEY_UP');
  await flush();
  assert.equal(env.sockets.length, 1);
  mock.timers.tick(16000);
  env.remote.sendKey('KEY_UP');
  await flush();
  assert.equal(env.sockets.length, 2);
});

test('socket abandonado antes de abrir se fecha quando abre', async () => {
  const env = make({ card: MODERN });
  env.remote.connect();
  await flush();
  env.remote.destroy();
  env.last().closed = false; // no Android, esse close() não teve efeito
  env.last().open();
  assert.ok(env.last().closed);
});

test('sem autoPair: token que a TV não honrou não gera aviso a cada volta', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'VELHO' }, card: MODERN }, false);
  env.remote.connect();
  await flush();
  env.last().open();
  env.last().event('ms.channel.timeOut');
  env.last().drop();
  await flush();
  for (let i = 0; i < 3; i++) {
    env.remote.resume();
    await flush();
  }
  assert.equal(env.sockets.length, 1);
  env.remote.pair();
  await flush();
  env.last().accept('NOVO');
  env.remote.resume();
  await flush();
  assert.equal(env.sockets.length, 3, 'pareado de novo, volta a reconectar sozinho');
});

test('sem autoPair: pedido recusado na TV não se repete sozinho', async () => {
  const env = make({ card: MODERN }, false);
  env.remote.pair();
  await flush();
  env.last().open();
  env.last().event('ms.channel.unauthorized');
  env.last().drop();
  await flush();
  env.remote.resume();
  await flush();
  await retry();
  assert.equal(env.sockets.length, 1);
});

test('tecla durante a consulta à TV: a queda antiga não mexe na conexão nova', async () => {
  const env = make({ card: LEGACY });
  env.remote.connect();
  await flush();
  env.last().drop(); // a consulta ao cartão fica pendente
  env.remote.sendKey('KEY_UP');
  await flush();
  assert.equal(env.sockets.length, 2);
  assert.equal(env.remote.getStatus(), 'connecting');
  env.last().open();
  await retry();
  assert.equal(env.remote.getStatus(), 'waiting');
  assert.deepEqual(env.ports(), [8002, 8002]);
});

test('recusa de um token antigo não apaga o mais novo', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'VELHO' } });
  env.remote.connect();
  await flush();
  env.last().open();
  env.store.set(TOKEN_KEY, 'NOVO');
  env.last().event('ms.channel.unauthorized');
  await flush();
  assert.equal(env.store.get(TOKEN_KEY), 'NOVO');
});

test('voltar ao app renova o limite de quedas', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'BOM' } });
  const stall = async () => {
    env.last().open();
    env.last().drop();
    await flush();
    await retry();
  };
  env.remote.connect();
  await flush();
  for (let i = 0; i < 3; i++) await stall();
  assert.equal(env.sockets.length, 3);
  env.remote.resume();
  await flush();
  await stall();
  assert.equal(env.sockets.length, 5);
});

test('Mac: conecta, envia e reconecta pela ponte nativa', async () => {
  const env = make({ stored: { [TOKEN_KEY]: 'BOM' }, card: MODERN, bridge: true });
  const opens = () => env.bridgeLog.filter((m) => m.op === 'open');
  env.remote.connect();
  await flush();
  assert.match(opens()[0].url, /^wss:.*:8002\/.*token=BOM$/);
  env.native(opens()[0].id, 'open');
  env.native(opens()[0].id, 'message', JSON.stringify({ event: 'ms.channel.connect', data: {} }));
  env.remote.sendKey('KEY_UP');
  assert.equal(JSON.parse(env.bridgeLog.at(-1).data).params.DataOfCmd, 'KEY_UP');
  env.native(opens()[0].id, 'close', '1006');
  await flush();
  await retry();
  assert.match(opens()[1].url, /^wss:.*:8002\/.*token=BOM$/);
});
