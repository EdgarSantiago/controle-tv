// Contas de cor usadas pelos temas e pelo seletor de cores. Cores são sempre "#rrggbb".
export type Hsv = { h: number; s: number; v: number };

/** Aceita "abc", "#abc", "aabbcc" ou "#aabbcc". Devolve "#rrggbb", ou null se não for uma cor. */
export function parseHex(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return null;
  const d = m[1].toLowerCase();
  return '#' + (d.length === 3 ? d.replace(/./g, '$&$&') : d);
}

function rgb(hex: string): number[] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function toHex(channels: number[]): string {
  return '#' + channels.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('');
}

/** Caminha de "a" até "b": 0 devolve "a", 1 devolve "b". */
export function mix(a: string, b: string, t: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return toHex(x.map((c, i) => c + (y[i] - c) * t));
}

export function alpha(hex: string, a: number): string {
  return `rgba(${rgb(hex).join(',')},${a})`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Claridade percebida, de 0 (preto) a 1 (branco). */
export function lightness(hex: string): number {
  const y = luminance(hex);
  return (y <= 0.008856 ? y * 903.3 : 116 * Math.cbrt(y) - 16) / 100;
}

/** Contraste WCAG entre duas cores, de 1 a 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Verdadeiro quando texto branco se lê melhor que preto sobre esta cor. */
export function isDark(hex: string): boolean {
  return contrast('#ffffff', hex) >= contrast('#000000', hex);
}

/** Cor de texto para um fundo: suave conforme "strength", mas nunca abaixo do contraste "min" (até 4.5 sempre dá). */
export function inkOn(bg: string, strength: number, min = 4.5): string {
  const base = isDark(bg) ? '#ffffff' : '#000000';
  for (let t = strength; t < 1; t += 0.04) {
    const ink = mix(bg, base, t);
    if (contrast(ink, bg) >= min) return ink;
  }
  return base;
}

export function hexToHsv(hex: string): Hsv {
  const [r, g, b] = rgb(hex).map((c) => c / 255);
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (v === r) h = ((g - b) / d + 6) % 6;
    else if (v === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: h * 60, s: v ? d / v : 0, v };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return toHex([f(5), f(3), f(1)]);
}
