// Peças comuns às telas de configurações e de criação de temas.
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Keyboard, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { C, type Theme } from './themes';

type PageProps = { visible: boolean; onBack: () => void; children: React.ReactNode };

/** Tela inteira que sobe por cima do controle. */
export function Page(props: PageProps) {
  // No Mac, o Modal já cuida do Esc e do foco.
  if (Platform.OS === 'web') {
    return (
      <Modal visible={props.visible} animationType="slide" onRequestClose={props.onBack}>
        <PageFill>{props.children}</PageFill>
      </Modal>
    );
  }
  return <NativePage {...props} />;
}

function PageFill({ children }: { children: React.ReactNode }) {
  return (
    <LinearGradient colors={[C.sheetTop, C.sheetBottom]} style={{ flex: 1 }}>
      {children}
    </LinearGradient>
  );
}

// No celular não é um Modal: a janela dele copia a cor dos ícones da barra de status só ao abrir,
// e eles sumiriam ao trocar de um tema escuro para um claro.
function NativePage({ visible, onBack, children }: PageProps) {
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [keyboard, setKeyboard] = useState(0);
  const down = useRef(new Animated.Value(1)).current;
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    if (visible) setMounted(true);
    else Keyboard.dismiss();
    const anim = Animated.timing(down, {
      toValue: visible ? 0 : 1,
      duration: visible ? 280 : 200,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
    return () => anim.stop();
  }, [visible, down]);
  useEffect(() => {
    if (!visible) return;
    const subs = [
      BackHandler.addEventListener('hardwareBackPress', () => {
        back.current();
        return true;
      }),
      // No Android a altura informada não conta a barra de navegação; o topo do teclado, sim.
      Keyboard.addListener('keyboardDidShow', (e) => setKeyboard(Math.max(e.endCoordinates.height, height - e.endCoordinates.screenY))),
      Keyboard.addListener('keyboardDidHide', () => setKeyboard(0)),
    ];
    return () => {
      subs.forEach((s) => s.remove());
      setKeyboard(0);
    };
  }, [visible, height]);
  if (!visible && !mounted) return null;
  return (
    <Animated.View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { transform: [{ translateY: down.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }] }]}
    >
      <PageFill>
        <View style={{ flex: 1, paddingBottom: keyboard }}>{children}</View>
      </PageFill>
    </Animated.View>
  );
}

export function PageHeader({ title, back, onBack, action, onAction }: {
  title: string;
  /** Descrição do botão da esquerda para leitores de tela. */
  back: string;
  onBack: () => void;
  action?: string;
  onAction?: () => void;
}) {
  const s = ui();
  return (
    <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel={back} hitSlop={8} onPress={onBack} style={({ pressed }) => [s.round, pressed && { opacity: 0.6 }]}>
        <Ionicons name={action ? 'chevron-back' : 'close'} size={22} color={C.ink} />
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} style={s.title}>{title}</Text>
      {action ? (
        <Pressable accessibilityRole="button" accessibilityLabel={action} hitSlop={8} onPress={onAction} style={({ pressed }) => [s.primary, pressed && { opacity: 0.7 }]}>
          <Text style={s.primaryText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Pergunta fixa no rodapé, antes de algo que não dá para desfazer. */
export function ConfirmBar({ question, no, yes, bottom, onNo, onYes }: {
  question: string;
  no: string;
  yes: string;
  bottom: number;
  onNo: () => void;
  onYes: () => void;
}) {
  const s = ui();
  return (
    <View accessibilityLiveRegion="polite" style={[s.confirm, { paddingBottom: bottom + 6 }]}>
      <Text style={s.confirmText}>{question}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={no} onPress={onNo} style={({ pressed }) => [s.wide, pressed && { opacity: 0.6 }]}>
          <Text style={s.wideText}>{no}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={yes} onPress={onYes} style={({ pressed }) => [s.wide, { backgroundColor: '#c92a20' }, pressed && { opacity: 0.7 }]}>
          <Text style={[s.wideText, { color: '#ffffff' }]}>{yes}</Text>
        </Pressable>
      </View>
    </View>
  );
}

let cache: { theme: Theme; styles: ReturnType<typeof make> } | null = null;
/** Estilos dos menus no tema em uso. */
export function ui() {
  if (!cache || cache.theme !== C) cache = { theme: C, styles: make() };
  return cache.styles;
}

function make() {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', height: 44, marginBottom: 14 },
    title: { flex: 1, color: C.ink, fontSize: 21, fontWeight: '700', marginLeft: 12 },
    round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.field },
    primary: { height: 40, paddingHorizontal: 20, borderRadius: 20, justifyContent: 'center', backgroundColor: C.accent, borderWidth: 1, borderColor: C.accentLine },
    primaryText: { color: C.accentText, fontSize: 15, fontWeight: '700' },
    section: { color: C.inkSoft, fontSize: 14, fontWeight: '600', marginBottom: 8, marginLeft: 4 },
    card: { backgroundColor: C.field, borderRadius: 20, padding: 14, marginBottom: 22 },
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
    divider: { height: 1, backgroundColor: C.line, marginVertical: 8 },
    rowTitle: { color: C.ink, fontSize: 16, fontWeight: '500' },
    note: { color: C.inkDim, fontSize: 13, lineHeight: 18 },
    small: { height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', borderWidth: 1, borderColor: C.inkFaint },
    smallText: { color: C.ink, fontSize: 14, fontWeight: '600' },
    wide: { flex: 1, minHeight: 46, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.field, paddingHorizontal: 10 },
    wideText: { color: C.ink, fontSize: 15, fontWeight: '600' },
    square: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: C.field },
    input: {
      color: C.ink, fontSize: 16, backgroundColor: C.field, borderRadius: 14, borderWidth: 1, borderColor: C.line,
      paddingHorizontal: 14, paddingVertical: 11,
    },
    roleRing: { width: 42, height: 42, borderRadius: 21, padding: 3, borderWidth: 2, borderColor: 'transparent' },
    roleDot: { flex: 1, borderRadius: 17, borderWidth: 1, borderColor: C.inkFaint },
    roleName: { color: C.inkDim, fontSize: 12, fontWeight: '600', marginTop: 4 },
    notice: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, backgroundColor: C.field, borderRadius: 16, paddingVertical: 9, paddingLeft: 13, paddingRight: 9 },
    noticeText: { flex: 1, color: C.ink, fontSize: 13.5, lineHeight: 18 },
    confirm: {
      position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 18, backgroundColor: C.sheetTop,
      borderTopLeftRadius: 26, borderTopRightRadius: 26, borderWidth: 1, borderColor: C.line, boxShadow: '0px -10px 30px rgba(0,0,0,0.35)',
    },
    confirmText: { color: C.ink, fontSize: 16, fontWeight: '600', marginBottom: 14, textAlign: 'center' },
    segment: { flexDirection: 'row', backgroundColor: C.field, borderRadius: 14, padding: 3 },
    segmentItem: { flex: 1, minHeight: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
    segmentOn: { backgroundColor: C.accent, borderColor: C.accentLine },
    segmentText: { color: C.inkSoft, fontSize: 13, fontWeight: '600' },
    tileName: { color: C.inkDim, fontSize: 12.5, fontWeight: '600', marginTop: 6, textAlign: 'center' },
    error: { color: C.ink, fontSize: 13, lineHeight: 18, marginTop: 8 },
  });
}
