import AsyncStorage from '@react-native-async-storage/async-storage';
import { alpha, contrast, inkOn, isDark, lightness, mix, parseHex } from './colors';

/** As cores que a pessoa escolhe. Todo o resto do tema (sombras, degradês, textos) sai delas. */
export type Colors = {
  bg: string;
  key: string;
  icon: string;
  ring: string;
  center: string;
  power: string;
  accent: string;
};
export type Role = keyof Colors;

export const ROLES: { role: Role; label: string; hint: string }[] = [
  { role: 'bg', label: 'Fundo', hint: 'O corpo do controle e o fundo dos menus.' },
  { role: 'key', label: 'Botões', hint: 'As teclas e as barras de volume e canal.' },
  { role: 'icon', label: 'Ícones', hint: 'Os desenhos e números sobre os botões.' },
  { role: 'ring', label: 'Anel', hint: 'O anel das setas.' },
  { role: 'center', label: 'Centro', hint: 'O botão OK, no meio do anel.' },
  { role: 'power', label: 'Ligar', hint: 'O ícone de ligar e desligar.' },
  { role: 'accent', label: 'Menus', hint: 'Os botões e as opções marcadas dos menus.' },
];

export type Theme = {
  name: string;
  statusBar: 'light' | 'dark';
  bgTop: string; bgBottom: string;
  keyTop: string; keyBottom: string; keyDownTop: string; keyDownBottom: string;
  ringTop: string; ringBottom: string; ringShadow: string; arrow: string; spot: string;
  okTop: string; okBottom: string; okDownTop: string; okDownBottom: string; okShadow: string; okShadowDown: string; okHint: string;
  padTop: string; padBottom: string; padShadow: string; padInk: string;
  keyShadow: string; keyShadowDown: string; hi: string; pressOverlay: string;
  // Sobre os botões:
  icon: string; keyDim: string;
  // Sobre o fundo do controle:
  text: string; dim: string; faint: string; hint: string; pill: string; line: string;
  // Sobre os menus:
  sheetTop: string; sheetBottom: string; field: string;
  ink: string; inkSoft: string; inkDim: string; inkFaint: string;
  accent: string; accentText: string; accentLine: string;
  power: string; glow: string; ok: string; warn: string;
};

const BLACK = '#000000';
const WHITE = '#ffffff';
const lerp = (dark: number, light: number, l: number) => Number((dark + (light - dark) * l).toFixed(3));
const shade = (hex: string, dark: number, light: number) => mix(hex, BLACK, lerp(dark, light, lightness(hex)));

// Menus: o fundo escolhido, afastado dos tons médios até o texto ficar confortável de ler.
function sheetFrom(bg: string): [string, string] {
  const dark = isDark(bg);
  for (let t = dark ? 0 : 0.35; t < 1; t += 0.05) {
    const base = mix(bg, dark ? BLACK : WHITE, t);
    const pair: [string, string] = dark ? [mix(base, WHITE, 0.05), mix(base, BLACK, 0.3)] : [base, mix(base, BLACK, 0.05)];
    if (contrast(dark ? WHITE : BLACK, dark ? pair[0] : pair[1]) >= 12) return pair;
  }
  return dark ? ['#17181a', '#0a0a0c'] : [WHITE, '#eeeff2'];
}

/** Monta um tema completo a partir das cores escolhidas. */
export function buildTheme(name: string, c: Colors): Theme {
  const bgBottom = shade(c.bg, 0.68, 0.1);
  const bgMid = mix(c.bg, bgBottom, 0.5);
  const keyBottom = shade(c.key, 0.58, 0.1);
  const keyMid = mix(c.key, keyBottom, 0.5);
  const ringBottom = shade(c.ring, 0.58, 0.14);
  const centerBottom = shade(c.center, 0.72, 0.09);
  const padBottom = mix(c.bg, isDark(c.bg) ? WHITE : BLACK, 0.04);
  const [sheetTop, sheetBottom] = sheetFrom(c.bg);
  const sheetMid = mix(sheetTop, sheetBottom, 0.5);
  const page = lightness(bgMid);
  const key = lightness(c.key);
  const ring = lightness(c.ring);
  const center = lightness(c.center);
  const darkPage = isDark(bgMid);
  const darkSheet = isDark(sheetMid);
  const drop = (dark: number, light: number) => `rgba(0,0,0,${lerp(dark, light, page)})`;
  const shine = (l: number, dark: number) => `rgba(255,255,255,${lerp(dark, 1, l * l * l)})`;
  // O texto dos menus é medido na ponta do degradê onde ele se lê pior.
  const sheet = darkSheet ? sheetTop : sheetBottom;
  return {
    name,
    statusBar: isDark(c.bg) ? 'light' : 'dark',
    bgTop: c.bg, bgBottom,
    keyTop: c.key, keyBottom, keyDownTop: shade(c.key, 0.8, 0.18), keyDownBottom: shade(c.key, 0.62, 0.13),
    ringTop: c.ring, ringBottom,
    ringShadow: `0 14 26 ${drop(0.6, 0.18)}, inset 0 1.5 0 ${shine(ring, 0.2)}, inset 0 -2 4 rgba(0,0,0,${lerp(0.4, 0.1, ring)})`,
    arrow: inkOn(mix(c.ring, ringBottom, 0.5), 0.78, 3),
    spot: isDark(c.ring) ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)',
    okTop: c.center, okBottom: centerBottom,
    okDownTop: shade(c.center, 0.8, 0.18), okDownBottom: shade(c.center, 0.6, 0.12),
    okShadow: `0 0 0 3 rgba(0,0,0,${lerp(0.32, 0.07, ring)}), 0 6 10 rgba(0,0,0,${lerp(0.55, 0.16, ring)}), inset 0 1.5 0 ${shine(center, 0.12)}`,
    okShadowDown: `0 0 0 3 rgba(0,0,0,${lerp(0.36, 0.1, ring)}), inset 0 4 10 rgba(0,0,0,${lerp(0.85, 0.22, center)})`,
    okHint: inkOn(mix(c.center, centerBottom, 0.5), 0.5),
    padTop: shade(c.bg, 0.28, 0.12), padBottom,
    padShadow: `0 14 26 ${drop(0.6, 0.14)}, inset 0 3 10 ${drop(0.55, 0.14)}`,
    padInk: inkOn(padBottom, 0.5),
    keyShadow: `0 7 12 ${drop(0.55, 0.16)}, inset 0 1 0 ${shine(key, 0.13)}`,
    keyShadowDown: `0 1 2 ${drop(0.6, 0.18)}, inset 0 2 5 rgba(0,0,0,${lerp(0.75, 0.2, key)})`,
    hi: isDark(c.key) ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.07)',
    pressOverlay: `rgba(0,0,0,${lerp(0.42, 0.1, key)})`,
    icon: c.icon,
    keyDim: inkOn(keyMid, 0.55),
    text: inkOn(c.bg, 0.8), dim: inkOn(bgBottom, 0.55), faint: inkOn(c.bg, 0.4, 3), hint: inkOn(bgMid, 0.5),
    pill: isDark(c.bg) ? (lightness(c.bg) < 0.06 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.28)') : 'rgba(0,0,0,0.06)',
    line: darkPage ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.1)',
    sheetTop, sheetBottom,
    field: darkSheet ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.055)',
    ink: inkOn(sheet, 0.93, 9), inkSoft: inkOn(sheet, 0.78, 7), inkDim: inkOn(sheet, 0.6, 5.5), inkFaint: inkOn(sheet, 0.42, 3.4),
    accent: c.accent, accentText: inkOn(c.accent, 0.94),
    accentLine: contrast(c.accent, sheetMid) < 1.6 ? inkOn(sheet, 0.42, 3.4) : c.accent,
    power: c.power, glow: alpha(c.power, 0.22),
    ok: darkPage ? '#4ade80' : '#14803f', warn: darkPage ? '#fbbf24' : '#a86f00',
  };
}

const GRAFITE: Theme = {
  name: 'Grafite',
  statusBar: 'light',
  bgTop: '#202124', bgBottom: '#08080a',
  keyTop: '#3d3e44', keyBottom: '#1f2024', keyDownTop: '#131416', keyDownBottom: '#1d1e21',
  ringTop: '#6a6b71', ringBottom: '#3b3c41',
  ringShadow: '0 14 26 rgba(0,0,0,0.6), inset 0 1.5 0 rgba(255,255,255,0.28), inset 0 -2 4 rgba(0,0,0,0.35)',
  arrow: 'rgba(16,17,19,0.78)', spot: 'rgba(255,255,255,0.18)',
  okTop: '#2b2c30', okBottom: '#0e0f11', okDownTop: '#0b0b0d', okDownBottom: '#141518',
  okShadow: '0 0 0 3 rgba(0,0,0,0.28), 0 6 10 rgba(0,0,0,0.45), inset 0 1.5 0 rgba(255,255,255,0.12)',
  okShadowDown: '0 0 0 3 rgba(0,0,0,0.35), inset 0 4 10 rgba(0,0,0,0.8)',
  okHint: '#8f9096',
  padTop: '#18191c', padBottom: '#26272b', padShadow: '0 14 26 rgba(0,0,0,0.6), inset 0 3 10 rgba(0,0,0,0.55)', padInk: '#94959b',
  keyShadow: '0 7 12 rgba(0,0,0,0.55), inset 0 1 0 rgba(255,255,255,0.13)',
  keyShadowDown: '0 1 2 rgba(0,0,0,0.6), inset 0 2 5 rgba(0,0,0,0.7)',
  hi: 'rgba(255,255,255,0.1)', pressOverlay: 'rgba(0,0,0,0.38)',
  icon: '#f1f1f3', keyDim: '#a2a3a9',
  text: '#c9cace', dim: '#8f9096', faint: '#77787e', hint: '#85868c',
  pill: 'rgba(0,0,0,0.28)', line: 'rgba(255,255,255,0.08)',
  sheetTop: '#2c2d31', sheetBottom: '#17181a', field: 'rgba(255,255,255,0.065)',
  ink: '#f1f1f3', inkSoft: '#d0d1d5', inkDim: '#a9aab0', inkFaint: '#84858b',
  accent: '#ececee', accentText: '#111111', accentLine: '#ececee',
  power: '#ff4d42', glow: 'rgba(255,77,66,0.22)', ok: '#4ade80', warn: '#fbbf24',
};

const NOITE: Theme = {
  ...GRAFITE,
  name: 'Noite',
  bgTop: '#1b2438', bgBottom: '#060912',
  keyTop: '#36435f', keyBottom: '#182033', keyDownTop: '#0e1422', keyDownBottom: '#161d2e',
  ringTop: '#7385aa', ringBottom: '#3a4766', arrow: 'rgba(10,14,26,0.8)',
  okTop: '#222c44', okBottom: '#0a0e1a', okDownTop: '#080b15', okDownBottom: '#111728', okHint: '#8793ad',
  padTop: '#121929', padBottom: '#1f2940', padInk: '#8f9bb6',
  icon: '#eef2fb', keyDim: '#a3afc8',
  text: '#c3cce0', dim: '#8793ad', faint: '#74809c', hint: '#7f8bab',
  sheetTop: '#27324b', sheetBottom: '#121828',
  ink: '#eef2fb', inkSoft: '#cdd5e6', inkDim: '#a4afc6', inkFaint: '#7f8ba6',
  accent: '#dfe6f7', accentText: '#0c1220', accentLine: '#dfe6f7',
};

const PRETO: Theme = {
  ...GRAFITE,
  name: 'Preto',
  bgTop: '#000000', bgBottom: '#000000',
  keyTop: '#2a2b2f', keyBottom: '#111113', keyDownTop: '#060607', keyDownBottom: '#0e0e10',
  ringTop: '#4f5056', ringBottom: '#27282c', arrow: 'rgba(255,255,255,0.6)',
  okTop: '#1c1d20', okBottom: '#050506',
  padTop: '#0c0c0e', padBottom: '#18191c',
  sheetTop: '#1c1d20', sheetBottom: '#0a0a0c', pill: 'rgba(255,255,255,0.07)',
};

const CLARO: Theme = {
  name: 'Claro',
  statusBar: 'dark',
  bgTop: '#f6f6f8', bgBottom: '#dcdde2',
  keyTop: '#ffffff', keyBottom: '#e6e7eb', keyDownTop: '#d0d1d6', keyDownBottom: '#dadbe0',
  ringTop: '#d6d7dc', ringBottom: '#b4b5bc',
  ringShadow: '0 12 22 rgba(0,0,0,0.18), inset 0 1.5 0 rgba(255,255,255,0.9), inset 0 -2 4 rgba(0,0,0,0.1)',
  arrow: 'rgba(40,41,46,0.7)', spot: 'rgba(0,0,0,0.12)',
  okTop: '#ffffff', okBottom: '#e9eaee', okDownTop: '#d2d3d8', okDownBottom: '#dedfe4',
  okShadow: '0 0 0 3 rgba(0,0,0,0.07), 0 5 9 rgba(0,0,0,0.16), inset 0 1.5 0 rgba(255,255,255,1)',
  okShadowDown: '0 0 0 3 rgba(0,0,0,0.1), inset 0 3 8 rgba(0,0,0,0.22)',
  okHint: '#6c6d74',
  padTop: '#d9dadf', padBottom: '#ebecef', padShadow: '0 10 20 rgba(0,0,0,0.14), inset 0 3 8 rgba(0,0,0,0.14)', padInk: '#62636a',
  keyShadow: '0 6 11 rgba(0,0,0,0.16), inset 0 1 0 rgba(255,255,255,1)',
  keyShadowDown: '0 1 2 rgba(0,0,0,0.18), inset 0 2 5 rgba(0,0,0,0.2)',
  hi: 'rgba(0,0,0,0.07)', pressOverlay: 'rgba(0,0,0,0.1)',
  icon: '#2a2b30', keyDim: '#66676e',
  text: '#44454b', dim: '#5f6067', faint: '#83848c', hint: '#64656c',
  pill: 'rgba(0,0,0,0.06)', line: 'rgba(0,0,0,0.1)',
  sheetTop: '#ffffff', sheetBottom: '#eeeff2', field: 'rgba(0,0,0,0.05)',
  ink: '#2a2b30', inkSoft: '#44454b', inkDim: '#5f6067', inkFaint: '#7d7e86',
  accent: '#2a2b30', accentText: '#ffffff', accentLine: '#2a2b30',
  power: '#e5352b', glow: 'rgba(229,53,43,0.2)', ok: '#14803f', warn: '#a86f00',
};

type Preset = { theme: Theme; colors: Colors };
const tuned = (theme: Theme): Preset => ({
  theme,
  colors: { bg: theme.bgTop, key: theme.keyTop, icon: theme.icon, ring: theme.ringTop, center: theme.okTop, power: theme.power, accent: theme.accent },
});
const made = (name: string, colors: Colors): Preset => ({ theme: buildTheme(name, colors), colors });

export const PRESETS: Record<string, Preset> = {
  grafite: tuned(GRAFITE),
  preto: tuned(PRETO),
  noite: tuned(NOITE),
  claro: tuned(CLARO),
  vinho: made('Vinho', { bg: '#3a1420', key: '#642a3b', icon: '#fdebf0', ring: '#b26479', center: '#2f0e18', power: '#ff7a6b', accent: '#f3b6c4' }),
  floresta: made('Floresta', { bg: '#172a20', key: '#2f4d3d', icon: '#eef6f0', ring: '#86a892', center: '#12231a', power: '#ff6b57', accent: '#bfe3c9' }),
  areia: made('Areia', { bg: '#f1e6d6', key: '#fffaf1', icon: '#4a3a28', ring: '#d3bd9c', center: '#fff6e8', power: '#cf3b29', accent: '#8a5a2b' }),
  ceu: made('Céu', { bg: '#dce8f4', key: '#ffffff', icon: '#24384f', ring: '#9fb9d4', center: '#f3f8fd', power: '#d93a2b', accent: '#2b5c93' }),
};
export const PRESET_ORDER = ['grafite', 'preto', 'noite', 'claro', 'vinho', 'floresta', 'areia', 'ceu'];
export const DEFAULT_THEME = 'grafite';

/** Tema criado pela pessoa. Só as escolhas são guardadas; o resto é recalculado ao abrir. */
export type SavedTheme = { id: string; name: string; colors: Colors };
export const NAME_MAX = 18;

const built = new WeakMap<SavedTheme, Theme>();
export function themeOf(id: string, mine: SavedTheme[]): Theme {
  const saved = mine.find((t) => t.id === id);
  if (!saved) return (PRESETS[id] || PRESETS[DEFAULT_THEME]).theme;
  let theme = built.get(saved);
  if (!theme) built.set(saved, (theme = buildTheme(saved.name, saved.colors)));
  return theme;
}

export function colorsOf(id: string, mine: SavedTheme[]): Colors {
  return (mine.find((t) => t.id === id) || PRESETS[id] || PRESETS[DEFAULT_THEME]).colors;
}

/** "Meu tema", "Meu tema 2"… o primeiro que ainda não existe. */
export function freeName(mine: SavedTheme[]): string {
  const used = new Set(mine.map((t) => t.name));
  for (let n = 1; ; n++) {
    const name = n === 1 ? 'Meu tema' : `Meu tema ${n}`;
    if (!used.has(name)) return name;
  }
}

/** Cores de ícone que somem sobre os botões, com uma cor que se lê bem no lugar. */
export function hardToSee(c: Colors): { role: Role; fix: string }[] {
  const keyMid = mix(c.key, shade(c.key, 0.58, 0.1), 0.5);
  const out: { role: Role; fix: string }[] = [];
  if (contrast(c.icon, keyMid) < 3) out.push({ role: 'icon', fix: inkOn(keyMid, 0.92, 7) });
  if (contrast(c.power, keyMid) < 1.8) out.push({ role: 'power', fix: isDark(keyMid) ? '#ff8d84' : '#a81a10' });
  return out;
}

const THEME_KEY = 'theme';
const MINE_KEY = 'my-themes';

// O que veio do armazenamento pode estar incompleto; um tema sem todas as cores é ignorado.
function readSaved(raw: string | null): SavedTheme[] {
  let list: unknown;
  try {
    list = JSON.parse(raw || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out: SavedTheme[] = [];
  for (const item of list) {
    if (!item || typeof item.id !== 'string' || typeof item.name !== 'string' || !item.colors) continue;
    if (PRESETS[item.id] || out.some((t) => t.id === item.id)) continue;
    const colors = {} as Colors;
    for (const { role } of ROLES) {
      const hex = parseHex(item.colors[role]);
      if (hex) colors[role] = hex;
    }
    if (ROLES.every(({ role }) => colors[role])) out.push({ id: item.id, name: item.name.slice(0, NAME_MAX), colors });
  }
  return out;
}

export async function loadThemes(): Promise<{ id: string; mine: SavedTheme[] }> {
  const pairs = await AsyncStorage.multiGet([THEME_KEY, MINE_KEY]);
  const id = pairs[0][1] || DEFAULT_THEME;
  const mine = readSaved(pairs[1][1]);
  return { id: PRESETS[id] || mine.some((t) => t.id === id) ? id : DEFAULT_THEME, mine };
}

export function saveThemeChoice(id: string): Promise<void> {
  return AsyncStorage.setItem(THEME_KEY, id);
}

export function saveMine(mine: SavedTheme[]): Promise<void> {
  return AsyncStorage.setItem(MINE_KEY, JSON.stringify(mine));
}

// Tema em uso. Os componentes leem "C" a cada desenho, então trocar o tema é trocar "C" e
// redesenhar a tela.
export let C: Theme = GRAFITE;
export function setCurrent(theme: Theme): void {
  C = theme;
}
