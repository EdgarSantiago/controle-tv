import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LANGS, type LangChoice, T } from './i18n';
import { LED_COLORS, Led } from './led';
import { MAX_SHELF, type TvInfo } from './samsung';
import { C, PRESET_ORDER, type SavedTheme, type Theme, colorsOf, freeName, nameOf, themeOf } from './themes';
import { ColorPicker, type Draft, ThemeEditor } from './ThemeEditor';
import { ConfirmBar, Page, PageHeader, ui } from './ui';

export type Signal = 'auto' | 'wifi' | 'ir';
const SIGNALS: Signal[] = ['auto', 'wifi', 'ir'];
const IS_MAC = Platform.OS === 'web';

function validIp(text: string): boolean {
  const parts = text.split('.');
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

/** Miniatura do controle nas cores de um tema. */
function ThemeTile({ t, name, on, width, onPress }: { t: Theme; name: string; on: boolean; width: number; onPress: () => void }) {
  const s = ui();
  const ring = width * 0.5;
  const dot = { width: width * 0.17, height: width * 0.17, borderRadius: width, backgroundColor: t.keyTop };
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={T.themeNamed(name)} onPress={onPress} style={({ pressed }) => ({ width, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ borderRadius: 19, borderWidth: 2, borderColor: on ? C.ink : 'transparent', padding: 2 }}>
        <LinearGradient colors={[t.bgTop, t.bgBottom]} style={{ height: width * 1.18, borderRadius: 15, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'space-evenly', paddingVertical: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: width * 0.56 }}>
            <View style={[dot, { alignItems: 'center', justifyContent: 'center' }]}>
              <View style={{ width: '46%', height: '46%', borderRadius: width, backgroundColor: t.power }} />
            </View>
            <View style={[dot, { alignItems: 'center', justifyContent: 'center' }]}>
              <View style={{ width: '46%', height: '46%', borderRadius: width, backgroundColor: t.icon }} />
            </View>
          </View>
          <LinearGradient colors={[t.ringTop, t.ringBottom]} style={{ width: ring, height: ring, borderRadius: ring / 2, alignItems: 'center', justifyContent: 'center' }}>
            <LinearGradient colors={[t.okTop, t.okBottom]} style={{ width: ring * 0.52, height: ring * 0.52, borderRadius: ring }} />
          </LinearGradient>
        </LinearGradient>
      </View>
      <Text numberOfLines={2} style={[s.tileName, on && { color: C.ink }]}>{name}</Text>
    </Pressable>
  );
}

function Toggle({ label, value, onChange, children }: { label: string; value: boolean; onChange: (v: boolean) => void; children?: React.ReactNode }) {
  const s = ui();
  return (
    <View style={s.row}>
      <Text style={s.rowTitle}>{label}</Text>
      <View style={{ flex: 1, paddingLeft: 12 }}>{children}</View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: C.inkFaint, true: C.accent }}
        thumbColor={value ? C.accentText : '#ffffff'}
        {...(IS_MAC ? { activeThumbColor: C.accentText } : null)}
      />
    </View>
  );
}

/** Cores prontas do LED e, na última bolinha, qualquer outra cor. */
function LedColors({ color, width, onColor, onDragging, tap }: {
  color: string;
  width: number;
  onColor: (hex: string) => void;
  onDragging: (dragging: boolean) => void;
  tap: () => void;
}) {
  const s = ui();
  const [open, setOpen] = useState(false);
  // Enquanto o dedo arrasta, a cor muda só aqui; ao soltar, ela é salva e o LED pisca.
  const [mixing, setMixing] = useState<string | null>(null);
  const drag = useRef<{ on: boolean; hex: string }>({ on: false, hex: color });
  // Se a tela fechar no meio do arraste, a rolagem não pode ficar travada na próxima vez.
  useEffect(() => () => onDragging(false), [onDragging]);
  const shown = mixing || color;
  const custom = !LED_COLORS.some(([, hex]) => hex === shown);
  const size = Math.min(40, Math.floor(width / (LED_COLORS.length + 1)) - 2);
  const ring = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={{ paddingBottom: 10 }}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {LED_COLORS.map(([name, hex]) => (
          <Pressable
            key={hex}
            accessibilityRole="radio"
            accessibilityState={{ checked: hex === shown }}
            accessibilityLabel={T.ledColor(T.colors[name])}
            hitSlop={4}
            onPress={() => {
              tap();
              setOpen(false);
              onColor(hex);
            }}
            style={({ pressed }) => [s.roleRing, ring, hex === shown && { borderColor: C.ink }, pressed && { opacity: 0.6 }]}
          >
            <View style={[s.roleDot, { backgroundColor: hex }]} />
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ checked: custom, expanded: open }}
          accessibilityLabel={T.ledOther}
          hitSlop={4}
          onPress={() => {
            tap();
            setOpen(!open);
          }}
          style={({ pressed }) => [s.roleRing, ring, custom && { borderColor: C.ink }, pressed && { opacity: 0.6 }]}
        >
          {custom ? (
            <View style={[s.roleDot, { backgroundColor: shown }]} />
          ) : (
            <LinearGradient colors={['#ff4d4d', '#ffd21f', '#25e06a', '#2f8dff', '#b65cff']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.roleDot} />
          )}
        </Pressable>
      </View>
      {open && (
        <View style={{ marginTop: 14 }}>
          <ColorPicker
            color={shown}
            width={width}
            onChange={(hex) => {
              drag.current.hex = hex;
              if (drag.current.on) setMixing(hex);
              else onColor(hex);
            }}
            onActive={(on) => {
              drag.current.on = on;
              onDragging(on);
              if (on) return;
              setMixing(null);
              onColor(drag.current.hex);
            }}
          />
        </View>
      )}
    </View>
  );
}

export type SettingsProps = {
  visible: boolean;
  onClose: () => void;
  width: number;
  top: number;
  bottom: number;
  tap: () => void;
  tv: {
    ip: string | null;
    status: string;
    dot: string;
    scanning: boolean;
    /** null = ainda não procurou. */
    found: TvInfo[] | null;
    onScan: () => void;
    onChoose: (tv: TvInfo) => void;
    onIp: (ip: string) => void;
  };
  theme: {
    id: string;
    mine: SavedTheme[];
    onPick: (id: string) => void;
    onSave: (id: string | null, theme: Omit<SavedTheme, 'id'>) => void;
    onDelete: (id: string) => void;
  };
  signal: { value: Signal; hasIr: boolean; onChange: (signal: Signal) => void };
  sound: { value: boolean; onChange: (on: boolean) => void };
  vibrate: { value: boolean; onChange: (on: boolean) => void };
  led: { on: boolean; color: string; onChange: (on: boolean) => void; onColor: (hex: string) => void };
  shelf: { count: number; onOpen: () => void };
  language: { value: LangChoice; onChange: (choice: LangChoice) => void };
};

export function Settings(props: SettingsProps) {
  const { visible, onClose, top, bottom, tap, tv, theme, signal, sound, vibrate, led, shelf, language } = props;
  const s = ui();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const [ipText, setIpText] = useState<string | null>(null);
  const [ipWrong, setIpWrong] = useState(false);
  const [dragging, setDragging] = useState(false);

  const width = Math.min(props.width - 40, 460);
  const gap = 8;
  const tile = Math.floor((width - 28 - gap * 3) / 4);
  const custom = theme.mine.find((t) => t.id === theme.id);

  const edit = (next: Draft | null) => {
    setDraft(next);
    setDirty(false);
    setAsking(false);
    setIpText(null);
    setIpWrong(false);
  };
  const close = () => {
    edit(null);
    onClose();
  };
  // O "voltar" do Android e o Esc do Mac saem um passo por vez.
  const back = () => {
    if (asking) setAsking(false);
    else if (draft) dirty ? setAsking(true) : edit(null);
    else close();
  };
  const useIp = () => {
    const next = (ipText || '').trim();
    if (!validIp(next)) return setIpWrong(true);
    tv.onIp(next);
    close();
  };
  const grid = (ids: string[]) => (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: 12 }}>
      {ids.map((id) => (
        <ThemeTile
          key={id}
          t={themeOf(id, theme.mine)}
          name={nameOf(id, theme.mine)}
          on={theme.id === id}
          width={tile}
          onPress={() => {
            tap();
            setAsking(false);
            theme.onPick(id);
          }}
        />
      ))}
    </View>
  );

  return (
    <Page visible={visible} onBack={back}>
      {draft ? (
        <ThemeEditor
          draft={draft}
          fallbackName={draft.name || freeName(theme.mine)}
          width={width}
          top={top}
          bottom={bottom}
          asking={asking}
          onAsk={setAsking}
          onDirty={() => setDirty(true)}
          onSave={(next) => {
            theme.onSave(draft.id, next);
            edit(null);
          }}
          onClose={() => (asking || !dirty ? edit(null) : setAsking(true))}
          tap={tap}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', paddingTop: top }}>
          <View style={{ width }}>
            <PageHeader title={T.settings} back={T.closeSettings} onBack={close} />
          </View>
          <ScrollView
            style={{ alignSelf: 'stretch' }}
            contentContainerStyle={{ alignItems: 'center', paddingTop: 4, paddingBottom: bottom + 24 }}
            scrollEnabled={!dragging}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={{ width }}>
              <Text style={s.section}>{T.tv}</Text>
              <View style={[s.card, ipText === null && { paddingBottom: 7 }]}>
                <View style={s.row}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tv.dot, marginLeft: 4, marginRight: 13 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle}>{tv.status}</Text>
                    <Text style={s.note}>{tv.ip || T.noTv}</Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={T.findTvOnNetwork} accessibilityState={{ busy: tv.scanning }} disabled={tv.scanning} hitSlop={6} onPress={tv.onScan} style={({ pressed }) => [s.small, pressed && { opacity: 0.6 }]}>
                    {tv.scanning ? <ActivityIndicator size="small" color={C.ink} style={{ marginRight: 8 }} /> : null}
                    <Text style={s.smallText}>{tv.scanning ? T.searching : T.findTv}</Text>
                  </Pressable>
                </View>
                {(tv.found || []).map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={T.useTv(item.name, item.ip)}
                    onPress={() => {
                      close();
                      tv.onChoose(item);
                    }}
                    style={({ pressed }) => [s.row, { marginTop: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: C.field }, pressed && { opacity: 0.6 }]}
                  >
                    <Ionicons name="tv-outline" size={19} color={C.ink} style={{ marginRight: 12 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.rowTitle} numberOfLines={1}>{item.name}</Text>
                      <Text style={s.note}>{item.ip}</Text>
                    </View>
                    <Text style={s.smallText}>{T.use}</Text>
                  </Pressable>
                ))}
                {tv.found && !tv.found.length && !tv.scanning ? (
                  <Text style={[s.note, { marginTop: 8 }]}>{T.noneFound}</Text>
                ) : null}
                <View style={s.divider} />
                {ipText === null ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={T.typeIp} onPress={() => setIpText(tv.ip || '')} style={({ pressed }) => [s.row, { paddingLeft: 4 }, pressed && { opacity: 0.6 }]}>
                    <Text style={[s.rowTitle, { flex: 1 }]}>{T.typeIp}</Text>
                    <Ionicons name="chevron-down" size={18} color={C.inkDim} />
                  </Pressable>
                ) : (
                  <>
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                      <TextInput
                        accessibilityLabel={T.ipAddress}
                        value={ipText}
                        onChangeText={(text) => {
                          setIpText(text);
                          setIpWrong(false);
                        }}
                        onSubmitEditing={useIp}
                        autoFocus
                        keyboardType="numeric"
                        autoCorrect={false}
                        placeholder="192.168.0.10"
                        placeholderTextColor={C.inkFaint}
                        style={[s.input, { flex: 1, minWidth: 0 }]}
                      />
                      <Pressable accessibilityRole="button" accessibilityLabel={T.useIp} onPress={useIp} style={({ pressed }) => [s.primary, { height: 46, borderRadius: 14 }, pressed && { opacity: 0.7 }]}>
                        <Text style={s.primaryText}>{T.use}</Text>
                      </Pressable>
                    </View>
                    {ipWrong ? <Text accessibilityLiveRegion="polite" style={s.error}>{T.wrongIp}</Text> : null}
                  </>
                )}
              </View>

              <Text style={s.section}>{T.theme}</Text>
              <View style={s.card}>
                {grid(PRESET_ORDER)}
                {theme.mine.length ? (
                  <>
                    <Text style={[s.section, { marginTop: 20, marginLeft: 2 }]}>{T.madeByYou}</Text>
                    {grid(theme.mine.map((t) => t.id))}
                  </>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={T.createTheme}
                    onPress={() => {
                      tap();
                      edit({ id: null, name: '', colors: colorsOf(theme.id, theme.mine) });
                    }}
                    style={({ pressed }) => [s.wide, pressed && { opacity: 0.6 }]}
                  >
                    <Ionicons name="add" size={20} color={C.ink} style={{ marginRight: 5 }} />
                    <Text style={s.wideText}>{T.createTheme}</Text>
                  </Pressable>
                  {custom ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={T.editNamed(custom.name)}
                        onPress={() => {
                          tap();
                          edit({ ...custom });
                        }}
                        style={({ pressed }) => [s.wide, pressed && { opacity: 0.6 }]}
                      >
                        <Text style={s.wideText}>{T.edit}</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel={T.deleteNamed(custom.name)} onPress={() => setAsking(true)} style={({ pressed }) => [s.square, pressed && { opacity: 0.6 }]}>
                        <Ionicons name="trash-outline" size={19} color={C.ink} />
                      </Pressable>
                    </>
                  ) : null}
                </View>
                <Text style={[s.note, { marginTop: 10, marginLeft: 2 }]}>{T.newThemeHelp(nameOf(theme.id, theme.mine))}</Text>
              </View>

              {!IS_MAC && (
                <>
                  <Text style={s.section}>{T.sending}</Text>
                  <View style={s.card}>
                    <View style={s.segment}>
                      {SIGNALS.map((value) => {
                        const label = T.signals[value];
                        const disabled = value !== 'wifi' && !signal.hasIr;
                        const on = signal.hasIr ? signal.value === value : value === 'wifi';
                        return (
                          <Pressable
                            key={value}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on, disabled }}
                            accessibilityLabel={label}
                            disabled={disabled}
                            onPress={() => {
                              tap();
                              signal.onChange(value);
                            }}
                            style={[s.segmentItem, on && s.segmentOn, disabled && { opacity: 0.4 }]}
                          >
                            <Text style={[s.segmentText, on && { color: C.accentText }]}>{label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Text style={[s.note, { marginTop: 10, marginLeft: 2 }]}>
                      {T.signalHelp[signal.hasIr ? signal.value : 'none']}
                    </Text>
                  </View>
                </>
              )}

              <Text style={s.section}>{T.buttons}</Text>
              <View style={[s.card, { paddingHorizontal: 18, paddingVertical: 7 }]}>
                <Toggle label={T.sound} value={sound.value} onChange={sound.onChange} />
                {!IS_MAC && (
                  <>
                    <View style={s.divider} />
                    <Toggle label={T.vibration} value={vibrate.value} onChange={vibrate.onChange} />
                  </>
                )}
                <View style={s.divider} />
                <Toggle label={T.led} value={led.on} onChange={led.onChange}>
                  {led.on ? <Led color={led.color} size={12} /> : null}
                </Toggle>
                {led.on ? <LedColors color={led.color} width={width - 36} onColor={led.onColor} onDragging={setDragging} tap={tap} /> : null}
                <View style={s.divider} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={T.chooseApps}
                  onPress={() => {
                    close();
                    shelf.onOpen();
                  }}
                  style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}
                >
                  <Text style={[s.rowTitle, { flex: 1 }]}>{T.appShortcuts}</Text>
                  <Text style={[s.note, { marginRight: 6 }]}>{T.countOf(shelf.count, MAX_SHELF)}</Text>
                  <MaterialCommunityIcons name="chevron-right" size={22} color={C.inkDim} />
                </Pressable>
              </View>

              <View style={{ flexDirection: 'row' }}>
                <Ionicons name="language-outline" size={16} color={C.inkSoft} style={{ marginLeft: 4, marginTop: 1 }} />
                <Text style={s.section}>{T.language}</Text>
              </View>
              <View accessibilityRole="radiogroup" style={[s.card, { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }]}>
                {([['auto', T.languageAuto], ...LANGS] as [LangChoice, string][]).map(([value, name]) => {
                  const on = language.value === value;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={T.languageNamed(name)}
                      onPress={() => {
                        tap();
                        language.onChange(value);
                      }}
                      style={({ pressed }) => [s.small, { height: 40, borderRadius: 20 }, on && { backgroundColor: C.accent, borderColor: C.accentLine }, pressed && { opacity: 0.6 }]}
                    >
                      <Text style={[s.smallText, on && { color: C.accentText }]}>{name}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </ScrollView>
          {asking && custom ? (
            <ConfirmBar
              bottom={bottom}
              question={T.deleteAsk(custom.name)}
              no={T.cancel}
              yes={T.delete}
              onNo={() => setAsking(false)}
              onYes={() => {
                setAsking(false);
                theme.onDelete(custom.id);
              }}
            />
          ) : null}
        </View>
      )}
    </Page>
  );
}
