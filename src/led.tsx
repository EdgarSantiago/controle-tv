// A luzinha do controle: pisca a cada botão apertado, na cor escolhida nas configurações.
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { mix } from './colors';
import type { Strings } from './i18n';

export const LED_COLORS: [keyof Strings['colors'], string][] = [
  ['red', '#ff2419'],
  ['orange', '#ff8a1f'],
  ['yellow', '#ffd21f'],
  ['green', '#25e06a'],
  ['blue', '#2f8dff'],
  ['purple', '#b65cff'],
];
export const DEFAULT_LED = LED_COLORS[0][1];

// Um valor só: todo LED na tela (controle, números, configurações) acende junto.
const light = new Animated.Value(0);

/** Acende na hora e apaga em seguida. Chamado de novo antes de apagar, acende outra vez. */
export function blink() {
  light.stopAnimation();
  light.setValue(1);
  Animated.timing(light, { toValue: 0, delay: 80, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
}

export function Led({ color, size }: { color: string; size: number }) {
  const round = { width: size, height: size, borderRadius: size / 2 };
  const core = size * 0.5;
  return (
    <View pointerEvents="none" style={[round, { backgroundColor: mix(color, '#000000', 0.66), borderWidth: 1, borderColor: 'rgba(0,0,0,0.4)' }]}>
      {/* Reflexo do vidro, que só aparece com o LED apagado. */}
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center' }]}>
        <View style={{ width: size * 0.36, height: size * 0.2, marginTop: size * 0.08, borderRadius: size, backgroundColor: 'rgba(255,255,255,0.32)' }} />
      </View>
      <Animated.View
        style={[
          round,
          { position: 'absolute', left: -1, top: -1, alignItems: 'center', justifyContent: 'center', backgroundColor: color, opacity: light },
          { boxShadow: `0px 0px ${Math.round(size * 1.5)}px ${Math.round(size * 0.35)}px ${color}` },
        ]}
      >
        <View style={{ width: core, height: core, borderRadius: core / 2, backgroundColor: mix(color, '#ffffff', 0.6) }} />
      </Animated.View>
    </View>
  );
}
