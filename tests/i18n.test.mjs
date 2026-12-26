// Confere as traduções: nada vazio, nada esquecido em português e os mesmos dados em todas.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setup } from './harness.mjs';

const env = setup();
const { STRINGS, LANGS, pickLang } = env.load('src/i18n.ts');
const { PRESET_ORDER } = env.load('src/themes.ts');

// Cada texto com o caminho dele; as funções recebem argumentos reconhecíveis.
function flat(node, where = '') {
  if (typeof node === 'function') return [[where, node('<A>', '<B>')]];
  if (typeof node === 'string') return [[where, node]];
  return Object.entries(node).flatMap(([k, v]) => flat(v, where ? `${where}.${k}` : k));
}

test('traduções: os quatro idiomas têm os mesmos textos, todos preenchidos e com os mesmos dados', () => {
  const pt = new Map(flat(STRINGS.pt));
  assert.equal(LANGS.map(([lang]) => lang).sort().join(), Object.keys(STRINGS).sort().join());
  for (const [lang, strings] of Object.entries(STRINGS)) {
    const all = new Map(flat(strings));
    assert.deepEqual([...all.keys()].sort(), [...pt.keys()].sort(), lang);
    for (const [where, text] of all) {
      assert.ok(text.trim(), `${lang}: ${where} vazio`);
      for (const mark of ['<A>', '<B>']) assert.equal(text.includes(mark), pt.get(where).includes(mark), `${lang}: ${where} e ${mark}`);
      assert.doesNotMatch(text, /undefined|\[object/, `${lang}: ${where}`);
    }
    // Um tema pronto sem nome apareceria como "Grafite".
    assert.equal(new Set(PRESET_ORDER.map((id) => strings.presets[id] || 'Grafite?')).size, PRESET_ORDER.length, lang);
    for (const id of PRESET_ORDER) assert.ok(strings.presets[id], `${lang}: tema ${id}`);
    // O chinês não pode ter sobras em letras latinas, fora nomes e siglas.
    if (lang === 'zh') for (const [where, text] of all) assert.doesNotMatch(text.replace(/<[AB]>|Wi-Fi|IP/g, ''), /[a-zà-ú]{2,}/i, where);
    // Nomes de botões iguais confundem o leitor de tela.
    const keys = ['power', 'mute', 'back', 'home', 'playPause', 'up', 'down', 'left', 'right', 'volumeUp', 'volumeDown', 'channelUp', 'channelDown', 'keyboard', 'tvSettings', 'close'].map((k) => strings[k]);
    assert.equal(new Set(keys).size, keys.length, lang);
  }
});

test('idioma: segue a ordem do aparelho, cai no inglês e respeita a escolha', () => {
  const device = (...codes) => codes.map((languageCode) => ({ languageCode }));
  assert.equal(pickLang('auto', device('es')), 'es');
  assert.equal(pickLang('auto', device('fr', 'zh', 'en')), 'zh');
  assert.equal(pickLang('auto', device('fr', null)), 'en');
  assert.equal(pickLang('pt', device('en')), 'pt');
});
