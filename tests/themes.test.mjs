// Regras dos temas: qualquer combinação de cores precisa continuar legível.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setup } from './harness.mjs';

const load = (stored) => {
  const env = setup({ stored });
  return { ...env.load('src/themes.ts'), ...env.load('src/colors.ts'), store: env.store };
};

test('qualquer cor de fundo deixa os textos do controle e dos menus legíveis', () => {
  const { buildTheme, contrast, PRESETS } = load();
  const steps = ['00', '33', '66', '99', 'cc', 'ff'];
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const hex = '#' + r + g + b;
    const t = buildTheme('x', { bg: hex, key: hex, ring: hex, center: hex, accent: hex, icon: hex, power: hex });
    for (const sheet of [t.sheetTop, t.sheetBottom]) {
      assert.ok(contrast(t.ink, sheet) >= 7, `título ${hex}`);
      assert.ok(contrast(t.inkDim, sheet) >= 4.5, `texto de apoio ${hex}`);
      assert.ok(contrast(t.inkFaint, sheet) >= 3, `bordas ${hex}`);
    }
    assert.ok(contrast(t.accentText, t.accent) >= 4.5, `botão ${hex}`);
    assert.ok(contrast(t.text, t.bgTop) >= 4.5, `estado ${hex}`);
    assert.ok(contrast(t.dim, t.bgBottom) >= 4.5, `nome dos apps ${hex}`);
  }
  for (const { theme: t } of Object.values(PRESETS)) {
    assert.ok(contrast(t.inkDim, t.sheetTop) >= 4.5 && contrast(t.inkDim, t.sheetBottom) >= 4.5, t.name);
    assert.ok(contrast(t.keyDim, t.keyTop) >= 3.5 && contrast(t.keyDim, t.keyBottom) >= 3.5, 'VOL e CH em ' + t.name);
  }
});

test('ícone que some no botão é apontado, e a correção resolve', () => {
  const { hardToSee, PRESETS } = load();
  for (const [id, { colors }] of Object.entries(PRESETS)) assert.equal(hardToSee(colors).length, 0, id);
  for (const key of ['#000000', '#777777', '#ffffff', '#e5352b', '#f6c945', '#2f7fe0']) {
    let colors = { ...PRESETS.grafite.colors, key, icon: key, power: key };
    const weak = hardToSee(colors);
    assert.deepEqual(weak.map((w) => w.role).join(), 'icon,power', key);
    for (const { role, fix } of weak) colors = { ...colors, [role]: fix };
    assert.equal(hardToSee(colors).length, 0, 'corrigido sobre ' + key);
  }
});

test('hex e hsv: ida e volta não muda a cor', () => {
  const { hexToHsv, hsvToHex, parseHex } = load();
  for (let i = 0; i < 4096; i++) {
    const hex = '#' + ((i * 4099) % 0x1000000).toString(16).padStart(6, '0');
    assert.equal(hsvToHex(hexToHsv(hex)), hex);
  }
  assert.equal(parseHex('ABC'), '#aabbcc');
  for (const bad of ['', '#12', '#12345', 'azul', null, 7]) assert.equal(parseHex(bad), null);
});

test('armazenamento estragado não derruba o app nem os temas bons', async () => {
  const good = { id: 'meu-1', name: 'Bom', colors: { bg: '#000', key: '#111', icon: '#fff', ring: '#222', center: '#333', power: '#f00', accent: '#0f0' } };
  const { loadThemes } = load({ theme: 'meu-1', 'my-themes': JSON.stringify([null, { id: 'x' }, { ...good, id: 'meu-2', colors: { bg: '#000' } }, good, good]) });
  const { id, mine } = await loadThemes();
  assert.equal(id, 'meu-1');
  assert.equal(mine.map((t) => t.id).join(), 'meu-1');
  for (const raw of ['{', '7', 'null']) {
    const now = await load({ theme: 'meu-1', 'my-themes': raw }).loadThemes();
    assert.equal(now.id, 'grafite');
    assert.equal(now.mine.length, 0);
  }
});
