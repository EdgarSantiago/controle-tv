import { useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { type Hsv, hexToHsv, hsvToHex, isDark, parseHex } from './colors';
import { C, type Colors, NAME_MAX, ROLES, type Role, type SavedTheme, type Theme, buildTheme, hardToSee } from './themes';
import { ConfirmBar, PageHeader, ui } from './ui';

const SWATCHES = [
  '#0b0b0d', '#3d3e44', '#8f9096', '#ffffff', '#f1e6d6', '#8a5a2b',
  '#e5352b', '#ff8a3d', '#f6c945', '#3fae5a', '#2f7fe0', '#8b5cf6',
];

/** Toque e arraste dentro de uma área: informa a posição do dedo a cada movimento. */
function useDrag(onPoint: (x: number, y: number) => void, onActive: (active: boolean) => void) {
  const latest = useRef({ onPoint, onActive });
  latest.current = { onPoint, onActive };
  const from = useRef({ x: 0, y: 0 });
  return useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { locationX, locationY } = e.nativeEvent;
        from.current = { x: locationX, y: locationY };
        latest.current.onActive(true);
        latest.current.onPoint(locationX, locationY);
      },
      onPanResponderMove: (_e, g) => latest.current.onPoint(from.current.x + g.dx, from.current.y + g.dy),
      onPanResponderRelease: () => latest.current.onActive(false),
      onPanResponderTerminate: () => latest.current.onActive(false),
    })
  ).current.panHandlers;
}

// No Mac, arrastar com o mouse não deve selecionar texto da página.
const NO_SELECT = Platform.OS === 'web' ? ({ userSelect: 'none', cursor: 'pointer' } as object) : null;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const HUES = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ff0000'] as const;
const AREA_H = 148;
const HUE_H = 30;

export function ColorPicker({ color, width, onChange, onActive }: {
  color: string;
  width: number;
  onChange: (hex: string) => void;
  onActive: (active: boolean) => void;
}) {
  const [picked, setPicked] = useState<Hsv>(() => hexToHsv(color));
  // Preto, branco e cinza não têm matiz: enquanto a cor não vier de fora, vale o que foi arrastado.
  const parsed = hexToHsv(color);
  const hsv = hsvToHex(picked) === color ? picked : { ...parsed, h: parsed.s ? parsed.h : picked.h };
  const pick = (next: Hsv) => {
    setPicked(next);
    onChange(hsvToHex(next));
  };
  const setHue = (h: number) =>
    // Num cinza ou preto, mudar só o matiz não mudaria nada na tela.
    pick({ h, s: hsv.s < 0.08 ? 0.55 : hsv.s, v: hsv.v < 0.15 ? 0.5 : hsv.v });
  const area = useDrag((x, y) => pick({ h: hsv.h, s: clamp(x / width), v: 1 - clamp(y / AREA_H) }), onActive);
  const hue = useDrag((x) => setHue(clamp(x / width) * 359.9), onActive);
  const nudge = (step: number) => setHue((hsv.h + step + 360) % 360);
  return (
    <View style={{ width }}>
      <View
        accessible
        accessibilityLabel="Tom da cor: para os lados muda a intensidade, para cima e para baixo muda o brilho"
        {...area}
        style={{ width, height: AREA_H, borderRadius: 16, backgroundColor: hsvToHex({ h: hsv.h, s: 1, v: 1 }), ...NO_SELECT }}
      >
        <LinearGradient pointerEvents="none" colors={['#ffffff', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
        <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', '#000000']} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
        <Thumb x={hsv.s * width} y={(1 - hsv.v) * AREA_H} color={color} />
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Matiz"
        accessibilityValue={{ min: 0, max: 360, now: Math.round(hsv.h) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 15 : -15)}
        {...hue}
        style={{ width, height: HUE_H, marginTop: 14, ...NO_SELECT }}
      >
        <LinearGradient pointerEvents="none" colors={HUES} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: HUE_H / 2 }]} />
        <Thumb x={(hsv.h / 360) * width} y={HUE_H / 2} color={hsvToHex({ h: hsv.h, s: 1, v: 1 })} />
      </View>
    </View>
  );
}

function Thumb({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute', left: x - 14, top: y - 14, width: 28, height: 28, borderRadius: 14,
        backgroundColor: color, borderWidth: 3, borderColor: '#ffffff', boxShadow: '0px 1px 5px rgba(0,0,0,0.5)',
      }}
    />
  );
}

/** Controle em miniatura. Tocar numa parte escolhe a cor dela. */
function Preview({ t, role, onRole }: { t: Theme; role: Role; onRole: (role: Role) => void }) {
  const part = (r: Role, radius: number) => ({
    borderRadius: radius,
    outlineWidth: role === r ? 2 : 0,
    outlineColor: t.text,
    outlineOffset: 3,
    outlineStyle: 'solid' as const,
  });
  const label = (r: Role) => 'Mudar a cor de ' + ROLES.find((x) => x.role === r)!.label;
  const round = (r: Role, icon: React.ReactNode) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label(r)} hitSlop={5} onPress={() => onRole(r)} style={[{ width: 42, height: 42, boxShadow: t.keyShadow }, part(r, 21)]}>
      <LinearGradient colors={[t.keyTop, t.keyBottom]} style={{ flex: 1, borderRadius: 21, borderWidth: 1, borderColor: t.hi, alignItems: 'center', justifyContent: 'center' }}>
        {icon}
      </LinearGradient>
    </Pressable>
  );
  const arrow = { position: 'absolute' as const };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label('bg')} onPress={() => onRole('bg')} style={{ borderRadius: 24, borderWidth: 2, borderColor: role === 'bg' ? C.ink : C.line }}>
      <LinearGradient colors={[t.bgTop, t.bgBottom]} style={{ height: 164, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', paddingHorizontal: 12 }}>
        <View style={{ alignItems: 'center', justifyContent: 'space-between', height: 128 }}>
          {round('power', <Ionicons name="power" size={20} color={t.power} />)}
          {round('icon', <Ionicons name="home-outline" size={20} color={t.icon} />)}
          <Pressable accessibilityRole="button" accessibilityLabel={label('accent')} hitSlop={6} onPress={() => onRole('accent')} style={[{ backgroundColor: t.accent, paddingHorizontal: 11, height: 24, justifyContent: 'center' }, part('accent', 12)]}>
            <Text style={{ color: t.accentText, fontSize: 11.5, fontWeight: '700' }}>Menu</Text>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={label('ring')} onPress={() => onRole('ring')} style={[{ width: 128, height: 128, boxShadow: t.ringShadow }, part('ring', 64)]}>
          <LinearGradient colors={[t.ringTop, t.ringBottom]} style={{ flex: 1, borderRadius: 64, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-up" size={15} color={t.arrow} style={[arrow, { top: 8 }]} />
            <Ionicons name="chevron-down" size={15} color={t.arrow} style={[arrow, { bottom: 8 }]} />
            <Ionicons name="chevron-back" size={15} color={t.arrow} style={[arrow, { left: 7 }]} />
            <Ionicons name="chevron-forward" size={15} color={t.arrow} style={[arrow, { right: 7 }]} />
            <Pressable accessibilityRole="button" accessibilityLabel={label('center')} onPress={() => onRole('center')} style={[{ width: 68, height: 68, boxShadow: t.okShadow }, part('center', 34)]}>
              <LinearGradient colors={[t.okTop, t.okBottom]} style={{ flex: 1, borderRadius: 34 }} />
            </Pressable>
          </LinearGradient>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={label('key')} hitSlop={5} onPress={() => onRole('key')} style={[{ width: 52, height: 116, boxShadow: t.keyShadow }, part('key', 26)]}>
          <LinearGradient colors={[t.keyTop, t.keyBottom]} style={{ flex: 1, borderRadius: 26, borderWidth: 1, borderColor: t.hi, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11 }}>
            <Ionicons name="add" size={21} color={t.icon} />
            <Text style={{ color: t.keyDim, fontSize: 9.5, fontWeight: '700', letterSpacing: 1.5 }}>VOL</Text>
            <Ionicons name="remove" size={21} color={t.icon} />
          </LinearGradient>
        </Pressable>
      </LinearGradient>
    </Pressable>
  );
}

export type Draft = { id: string | null; name: string; colors: Colors };

export function ThemeEditor({ draft, fallbackName, width, top, bottom, asking, onAsk, onDirty, onSave, onClose, tap }: {
  draft: Draft;
  /** Nome usado se o campo ficar vazio. */
  fallbackName: string;
  width: number;
  top: number;
  bottom: number;
  /** Mostra a pergunta de descartar as mudanças. */
  asking: boolean;
  onAsk: (asking: boolean) => void;
  onDirty: () => void;
  onSave: (theme: Omit<SavedTheme, 'id'>) => void;
  onClose: () => void;
  tap: () => void;
}) {
  const s = ui();
  const [name, setName] = useState(draft.name);
  const [colors, setColors] = useState<Colors>(draft.colors);
  const [role, setRole] = useState<Role>('bg');
  const [typed, setTyped] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const about = ROLES.find((r) => r.role === role)!;
  const color = colors[role];
  const weak = hardToSee(colors);
  const change = (patch: Partial<Colors>) => {
    setColors((current) => ({ ...current, ...patch }));
    onDirty();
  };
  const choose = (next: Role) => {
    tap();
    setTyped(null);
    setRole(next);
  };
  const gap = 8;
  const swatch = (width - gap * 11) / 12 >= 34 ? (width - gap * 11) / 12 : (width - gap * 5) / 6;
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingTop: top }}>
      <View style={{ width }}>
        <PageHeader
          title={draft.id ? 'Editar tema' : 'Novo tema'}
          back="Voltar para as configurações"
          onBack={onClose}
          action="Salvar"
          onAction={() => {
            tap();
            onSave({ name: name.trim() || fallbackName, colors });
          }}
        />
        <Preview t={buildTheme(name, colors)} role={role} onRole={choose} />
      </View>
      <ScrollView
        style={{ alignSelf: 'stretch', marginTop: 12 }}
        contentContainerStyle={{ alignItems: 'center', paddingTop: 4, paddingBottom: bottom + 24 }}
        scrollEnabled={!dragging}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width }}>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {ROLES.map((r) => {
              const on = r.role === role;
              return (
                <Pressable
                  key={r.role}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={'Cor: ' + r.label}
                  onPress={() => choose(r.role)}
                  hitSlop={4}
                  style={({ pressed }) => [{ width: Math.floor(width / 7), alignItems: 'center' }, pressed && { opacity: 0.6 }]}
                >
                  <View style={[s.roleRing, on && { borderColor: C.ink }]}>
                    <View style={[s.roleDot, { backgroundColor: colors[r.role] }]} />
                  </View>
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[s.roleName, { fontSize: Math.min(12, width / 28) }, on && { color: C.ink }]}>{r.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {weak.map(({ role: r, fix }) => (
            <View key={r} style={s.notice}>
              <Ionicons name="eye-off-outline" size={18} color={C.ink} />
              <Text style={s.noticeText}>
                {r === 'icon' ? 'Os ícones quase somem sobre os botões.' : 'O ícone de ligar quase some sobre o botão.'}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={'Corrigir a cor: ' + (r === 'icon' ? 'Ícones' : 'Ligar')} hitSlop={8} onPress={() => { tap(); setTyped(null); change({ [r]: fix }); }} style={({ pressed }) => [s.small, pressed && { opacity: 0.6 }]}>
                <Text style={s.smallText}>Corrigir</Text>
              </Pressable>
            </View>
          ))}

          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16, marginBottom: 12 }}>
            <Text style={[s.note, { flex: 1, marginRight: 12 }]}>{about.hint}</Text>
            <TextInput
              accessibilityLabel={'Código da cor: ' + about.label}
              value={typed ?? color.toUpperCase()}
              onChangeText={(input) => {
                const text = input.replace(/[^#0-9a-f]/gi, '');
                setTyped(text);
                const hex = parseHex(text);
                if (hex) change({ [role]: hex });
              }}
              onBlur={() => setTyped(null)}
              maxLength={7}
              autoCorrect={false}
              autoCapitalize="characters"
              returnKeyType="done"
              selectTextOnFocus
              style={[s.input, { width: 108, textAlign: 'center', fontSize: 15, paddingVertical: 8, fontVariant: ['tabular-nums'] }]}
            />
          </View>

          <ColorPicker
            key={role}
            color={color}
            width={width}
            onChange={(hex) => {
              setTyped(null);
              change({ [role]: hex });
            }}
            onActive={setDragging}
          />

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, marginTop: 16 }}>
            {SWATCHES.map((hex) => (
              <Pressable
                key={hex}
                accessibilityRole="button"
                accessibilityLabel={'Usar a cor ' + hex}
                onPress={() => {
                  tap();
                  setTyped(null);
                  change({ [role]: hex });
                }}
                style={({ pressed }) => ({
                  width: swatch, height: 36, borderRadius: 12, backgroundColor: hex, borderWidth: 1, borderColor: C.line,
                  alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1,
                })}
              >
                {hex === color ? <MaterialCommunityIcons name="check" size={18} color={isDark(hex) ? '#ffffff' : '#000000'} /> : null}
              </Pressable>
            ))}
          </View>

          <Text style={[s.section, { marginTop: 22 }]}>Nome do tema</Text>
          <TextInput
            accessibilityLabel="Nome do tema"
            value={name}
            onChangeText={(text) => {
              setName(text);
              onDirty();
            }}
            maxLength={NAME_MAX}
            placeholder={fallbackName}
            placeholderTextColor={C.inkFaint}
            returnKeyType="done"
            style={s.input}
          />
        </View>
      </ScrollView>
      {asking && (
        <ConfirmBar
          bottom={bottom}
          question="Sair sem salvar as mudanças?"
          no="Continuar editando"
          yes="Descartar"
          onNo={() => onAsk(false)}
          onYes={onClose}
        />
      )}
    </View>
  );
}
