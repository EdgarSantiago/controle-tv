import { requireOptionalNativeModule } from 'expo';

// Infravermelho: o celular fala com a TV como um controle comum, sem rede e sem pareamento.
// Só existe em aparelhos Android que têm o emissor.
type IrModule = { hasEmitter(): boolean; transmit(frequency: number, pattern: number[]): Promise<void> };
const native = requireOptionalNativeModule<IrModule>('AroIr');

export function hasIr(): boolean {
  try {
    return !!native && native.hasEmitter();
  } catch {
    return false;
  }
}

// Comandos do protocolo infravermelho das TVs Samsung (endereço 0x07).
const CODES: Record<string, number> = {
  KEY_POWER: 0x02,
  KEY_UP: 0x60,
  KEY_DOWN: 0x61,
  KEY_LEFT: 0x65,
  KEY_RIGHT: 0x62,
  KEY_ENTER: 0x68,
  KEY_RETURN: 0x58,
  KEY_HOME: 0x79,
  KEY_MENU: 0x1a,
  KEY_VOLUP: 0x07,
  KEY_VOLDOWN: 0x0b,
  KEY_MUTE: 0x0f,
  KEY_CHUP: 0x12,
  KEY_CHDOWN: 0x10,
  KEY_PLAY: 0x47,
  KEY_PAUSE: 0x4a,
  KEY_1: 0x04,
  KEY_2: 0x05,
  KEY_3: 0x06,
  KEY_4: 0x08,
  KEY_5: 0x09,
  KEY_6: 0x0a,
  KEY_7: 0x0c,
  KEY_8: 0x0d,
  KEY_9: 0x0e,
  KEY_0: 0x11,
  KEY_RED: 0x6c,
  KEY_GREEN: 0x14,
  KEY_YELLOW: 0x15,
  KEY_BLUE: 0x16,
};

export function irSupports(key: string): boolean {
  return key in CODES;
}

// Monta o pulso: cabeçalho, 32 bits (endereço, endereço, comando, comando invertido), fecho.
export function irPattern(command: number): number[] {
  const pattern = [4500, 4500];
  const bytes = [0x07, 0x07, command & 0xff, ~command & 0xff];
  for (const byte of bytes) {
    for (let bit = 0; bit < 8; bit++) {
      pattern.push(560, (byte >> bit) & 1 ? 1690 : 560);
    }
  }
  pattern.push(560, 46000);
  return pattern;
}

/** Envia a tecla por infravermelho. Devolve false se não há emissor ou a tecla não existe em infravermelho. */
export function sendIr(key: string): boolean {
  if (!native || !(key in CODES)) return false;
  native.transmit(38000, irPattern(CODES[key])).catch(() => {});
  return true;
}
