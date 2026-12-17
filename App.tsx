import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Picker } from '@react-native-picker/picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  DEFAULT_CFG,
  PRESETS,
  STEPS,
  buildPhases,
  fmtMs,
  fmtS,
  sanitize,
  type Cfg,
  type Phase,
  type PhaseType,
  type Step,
} from './src/timer';
import { initSounds, play, setBackgroundActive } from './src/sounds';

const C = {
  bg: '#060608',
  ink: '#f7f7f4',
  mute: '#8b8b93',
  dim: '#55555c',
  track: '#17171b',
  card: '#121215',
  sheet: '#0f0f12',
  line: '#202024',
  red: '#ff3b30',
  rest: '#3aa8ff',
  prep: '#ffcc00',
};
const PHASE_COLOR: Record<PhaseType, string> = { prep: C.prep, luta: C.red, desc: C.rest };
const PHASE_NAME: Record<PhaseType, string> = { prep: 'PREPARE-SE', luta: 'LUTA', desc: 'DESCANSO' };
const KEEP = 'rounds-timer';

type Engine = {
  ph: Phase[];
  idx: number;
  endAt: number; // Date.now() em que a fase atual termina
  rem: number; // ms restantes (vale quando pausado)
  run: boolean;
  lastSec: number; // último segundo inteiro que já tocou som
};

export default function App() {
  return (
    <SafeAreaProvider>
      <Timer />
    </SafeAreaProvider>
  );
}

function Timer() {
  const [cfg, setCfg] = useState<Cfg>(DEFAULT_CFG);
  const [open, setOpen] = useState(false);
  const [, setFrame] = useState(0);
  const redraw = useCallback(() => setFrame((n) => (n + 1) % 1e6), []);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const e = useRef<Engine>({ ph: [], idx: 0, endAt: 0, rem: 0, run: false, lastSec: 999 }).current;

  const stopExtras = useCallback(() => {
    deactivateKeepAwake(KEEP).catch(() => {});
    setBackgroundActive(false);
  }, []);

  const reset = useCallback(
    (c: Cfg) => {
      e.ph = buildPhases(c);
      e.idx = 0;
      e.rem = e.ph[0].d * 1000;
      e.run = false;
      e.lastSec = 999;
      stopExtras();
      redraw();
    },
    [e, redraw, stopExtras],
  );

  useEffect(() => {
    initSounds();
    AsyncStorage.getItem('cfg')
      .then((s) => {
        const c = s ? sanitize(JSON.parse(s)) : DEFAULT_CFG;
        setCfg(c);
        reset(c);
      })
      .catch(() => reset(DEFAULT_CFG));
  }, [reset]);

  const tick = useCallback(() => {
    if (!e.run) return;
    const now = Date.now();
    const c = cfgRef.current;
    // Troca de fase pelo relógio real (recupera o tempo certo se o app ficou em segundo plano).
    while (e.idx < e.ph.length && now >= e.endAt) {
      const prev = e.ph[e.idx];
      const fresh = now - e.endAt < 1500;
      e.idx++;
      e.lastSec = 999;
      if (fresh && prev.t === 'luta') play('bell3');
      if (e.idx >= e.ph.length) {
        e.run = false;
        e.rem = 0;
        stopExtras();
        break;
      }
      if (fresh && e.ph[e.idx].t === 'luta') play('bell1');
      e.endAt += e.ph[e.idx].d * 1000;
    }
    if (e.run && e.idx < e.ph.length) {
      e.rem = e.endAt - now;
      const s = Math.ceil(e.rem / 1000);
      if (s < e.lastSec) {
        const first = e.lastSec === 999;
        e.lastSec = s;
        // Na entrada de uma fase, só a preparação conta o primeiro segundo.
        if (!first || e.ph[e.idx].t === 'prep') secondSound(e.ph[e.idx], s, c);
      }
    }
    redraw();
  }, [e, redraw, stopExtras]);

  useEffect(() => {
    const id = setInterval(tick, 50);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && tick());
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [tick]);

  const startPause = () => {
    if (e.idx >= e.ph.length) reset(cfg);
    e.run = !e.run;
    if (e.run) {
      const p = e.ph[e.idx];
      const fresh = e.rem === p.d * 1000;
      e.endAt = Date.now() + e.rem;
      if (fresh && p.t === 'luta') play('bell1');
      if (fresh && p.t === 'prep') {
        e.lastSec = p.d;
        play(p.d <= 3 ? 'tickhi' : 'tick');
      } else e.lastSec = Math.ceil(e.rem / 1000);
      setBackgroundActive(true);
      if (cfg.tela) activateKeepAwakeAsync(KEEP).catch(() => {});
    } else stopExtras();
    redraw();
  };

  const skip = () => {
    if (e.idx >= e.ph.length) return;
    const prev = e.ph[e.idx];
    e.idx++;
    e.lastSec = 999;
    if (prev.t === 'luta') play('bell3');
    if (e.idx >= e.ph.length) {
      e.run = false;
      e.rem = 0;
      stopExtras();
    } else {
      e.rem = e.ph[e.idx].d * 1000;
      if (e.run) {
        e.endAt = Date.now() + e.rem;
        if (e.ph[e.idx].t === 'luta') play('bell1');
      }
    }
    redraw();
  };

  const applyCfg = (c: Cfg) => {
    setCfg(c);
    AsyncStorage.setItem('cfg', JSON.stringify(c)).catch(() => {});
    reset(c);
  };

  const openSettings = () => {
    if (e.run) startPause();
    setOpen(true);
  };

  // ---------- estado para desenhar
  const p = e.ph[e.idx];
  const done = e.ph.length > 0 && !p;
  const fresh = !!p && !e.run && e.idx === 0 && e.rem === p.d * 1000;
  const live = !!p && !fresh && !done;
  const color = live ? PHASE_COLOR[p.t] : C.ink;
  const frac = done ? 1 : !live ? 0 : 1 - e.rem / (p.d * 1000);
  const secs = Math.max(0, Math.ceil(e.rem / 1000));
  const finalCount = live && p.t === 'luta' && cfg.w > 0 && secs <= cfg.w && p.d > cfg.w;
  const prepCount = live && p.t === 'prep';

  let label = 'PRONTO';
  let time = fmtS(cfg.rd);
  let sub = cfg.d ? `descanso ${fmtS(cfg.d)}` : 'sem descanso';
  let roundTxt = `${cfg.r} rounds`;
  if (done) {
    label = 'FIM DO TREINO';
    time = '0:00';
    sub = `${cfg.r} rounds concluídos`;
    roundTxt = 'Treino completo';
  } else if (live) {
    const r = p.t === 'prep' ? 1 : p.t === 'desc' ? p.r + 1 : p.r;
    const n = e.ph[e.idx + 1];
    label = e.run ? PHASE_NAME[p.t] : 'PAUSADO';
    time = prepCount ? String(secs) : fmtMs(e.rem);
    sub = n ? (n.t === 'luta' ? `round ${n.r} em seguida` : `descanso ${fmtS(n.d)} em seguida`) : 'último round';
    roundTxt = `Round ${r} de ${cfg.r}`;
  }

  const { width, height } = useWindowDimensions();
  const size = Math.min(width * 0.88, height * 0.5, 470);
  const big = prepCount || finalCount;
  const fontSize = Math.round(size * (prepCount ? 0.46 : 0.29));

  // "pulo" do número a cada segundo da contagem
  const pop = useRef(new Animated.Value(1)).current;
  const popKey = big && e.run ? secs : -1;
  useEffect(() => {
    if (popKey < 0) return;
    pop.setValue(1.14);
    Animated.timing(pop, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [popKey, pop]);

  return (
    <View style={s.root}>
      <StatusBar style="light" />
      <Glow color={live ? color : '#2a2a30'} strong={live && e.run} />
      <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
        <View style={s.top}>
          <View>
            <Text style={s.brand}>ROUNDS</Text>
            <Text style={s.roundTxt}>{roundTxt}</Text>
          </View>
          <Pressable onPress={openSettings} hitSlop={10} style={s.iconBtn} accessibilityLabel="Ajustes">
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={1.8} strokeLinecap="round">
              <Path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
              <Circle cx={16} cy={7} r={2} />
              <Circle cx={8} cy={17} r={2} />
            </Svg>
          </Pressable>
        </View>

        <RoundBar cfg={cfg} p={p} done={done} live={live} frac={frac} />

        <View style={s.dial}>
          <View style={{ width: size, height: size }}>
            <Ring size={size} frac={frac} color={finalCount ? C.red : color} active={live} />
            <View style={s.center}>
              <View style={[s.pill, { backgroundColor: live ? color + '26' : '#ffffff12' }]}>
                <View style={[s.pillDot, { backgroundColor: live ? color : C.mute }]} />
                <Text style={[s.pillTxt, { color: live ? color : C.mute }]}>{label}</Text>
              </View>
              <Animated.Text
                style={[
                  s.time,
                  { fontSize, color: finalCount ? C.red : prepCount ? C.prep : C.ink, transform: [{ scale: pop }] },
                ]}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {time}
              </Animated.Text>
              <Text style={s.sub}>{sub}</Text>
            </View>
          </View>
        </View>

        <View style={s.ctl}>
          <RoundBtn onPress={() => reset(cfg)} label="Zerar">
            <Path d="M4 12a8 8 0 1 0 2.3-5.6" />
            <Path d="M4 4v4h4" />
          </RoundBtn>
          <Pressable
            style={({ pressed }) => [
              s.go,
              { backgroundColor: e.run ? '#1d1d22' : C.ink, borderColor: e.run ? color : C.ink },
              pressed && { transform: [{ scale: 0.94 }] },
            ]}
            onPress={startPause}
            accessibilityLabel={e.run ? 'Pausar' : 'Iniciar'}
          >
            <Svg width={34} height={34} viewBox="0 0 24 24" fill={e.run ? C.ink : C.bg}>
              {e.run ? (
                <>
                  <Rect x={6} y={5} width={4.2} height={14} rx={1.4} />
                  <Rect x={13.8} y={5} width={4.2} height={14} rx={1.4} />
                </>
              ) : (
                <Path d="M8.5 5.2c0-.8.9-1.3 1.6-.9l9.3 5.9c.7.4.7 1.4 0 1.8l-9.3 5.9c-.7.4-1.6-.1-1.6-.9z" />
              )}
            </Svg>
          </Pressable>
          <RoundBtn onPress={skip} label="Pular fase">
            <Path d="M6 6l8 6-8 6z" />
            <Path d="M18 6v12" />
          </RoundBtn>
        </View>
      </SafeAreaView>

      <Settings open={open} cfg={cfg} onClose={() => setOpen(false)} onChange={applyCfg} />
    </View>
  );
}

/** Som de cada segundo, conforme a fase. */
function secondSound(p: Phase, sec: number, c: Cfg) {
  if (sec < 1) return;
  const sound = sec <= 3 ? 'tickhi' : 'tick';
  if (p.t === 'prep') play(sound);
  else if (p.t === 'luta' && c.w > 0 && sec <= c.w && p.d > c.w) play(sound);
  else if (p.t === 'desc' && sec <= 5) play(sound);
}

function Glow({ color, strong }: { color: string; strong: boolean }) {
  const { width, height } = useWindowDimensions();
  return (
    <Svg style={StyleSheet.absoluteFill} width={width} height={height} pointerEvents="none">
      <Defs>
        <RadialGradient id="g" cx="50%" cy="46%" rx="70%" ry="45%">
          <Stop offset="0" stopColor={color} stopOpacity={strong ? 0.34 : 0.16} />
          <Stop offset="0.55" stopColor={color} stopOpacity={strong ? 0.08 : 0.04} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#g)" />
    </Svg>
  );
}

function RoundBar({ cfg, p, done, live, frac }: { cfg: Cfg; p?: Phase; done: boolean; live: boolean; frac: number }) {
  const cur = done ? cfg.r + 1 : !p ? 1 : p.t === 'luta' ? p.r : p.t === 'desc' ? p.r + 1 : 1;
  return (
    <View style={s.bar}>
      {Array.from({ length: cfg.r }, (_, i) => {
        const n = i + 1;
        const fill = n < cur ? 1 : n === cur && live && p?.t === 'luta' ? frac : 0;
        return (
          <View key={n} style={s.seg}>
            <View style={[s.segFill, { width: `${fill * 100}%`, backgroundColor: n < cur ? C.ink : C.red }]} />
          </View>
        );
      })}
    </View>
  );
}

function Ring({ size, frac, color, active }: { size: number; frac: number; color: string; active: boolean }) {
  const r = 46;
  const len = 2 * Math.PI * r;
  const f = Math.min(1, Math.max(0, frac));
  const a = -Math.PI / 2 + f * 2 * Math.PI;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Circle cx={50} cy={50} r={r} stroke={C.track} strokeWidth={3.2} fill="none" />
      {f > 0.002 && (
        <>
          <Circle
            cx={50}
            cy={50}
            r={r}
            stroke={color}
            strokeWidth={3.2}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${len} ${len}`}
            strokeDashoffset={len * (1 - f)}
            transform="rotate(-90 50 50)"
          />
          {active && <Circle cx={50 + r * Math.cos(a)} cy={50 + r * Math.sin(a)} r={2.6} fill={C.ink} />}
        </>
      )}
    </Svg>
  );
}

function RoundBtn({ onPress, label, children }: { onPress: () => void; label: string; children: React.ReactNode }) {
  return (
    <Pressable style={({ pressed }) => [s.small, pressed && s.pressed]} onPress={onPress} accessibilityLabel={label}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        {children}
      </Svg>
    </Pressable>
  );
}

// ---------------- Ajustes

function Settings({ open, cfg, onClose, onChange }: { open: boolean; cfg: Cfg; onClose: () => void; onChange: (c: Cfg) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={s.sheet}>
        <View style={s.sheetHead}>
          <Text style={s.h2}>Ajustes</Text>
          <Pressable onPress={onClose} hitSlop={12} style={s.doneBtn}>
            <Text style={s.doneTxt}>Pronto</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
          <Text style={s.section}>Treinos prontos</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {PRESETS.map((x) => {
              const sel = x.r === cfg.r && x.rd === cfg.rd && x.d === cfg.d;
              return (
                <Pressable key={x.n} onPress={() => onChange({ ...cfg, r: x.r, rd: x.rd, d: x.d })} style={[s.chip, sel && s.chipSel]}>
                  <Text style={[s.chipName, sel && { color: C.bg }]}>{x.n}</Text>
                  <Text style={[s.chipSub, sel && { color: '#333' }]}>
                    {x.r} × {fmtS(x.rd)} · {fmtS(x.d)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={s.section}>Tempos</Text>
          <View style={s.group}>
            {STEPS.map((st, i) => (
              <StepRow
                key={st.k}
                st={st}
                v={cfg[st.k]}
                last={i === STEPS.length - 1}
                editing={editing === st.k}
                onToggleEdit={() => setEditing(editing === st.k ? null : st.k)}
                onSet={(v) => onChange({ ...cfg, [st.k]: v })}
              />
            ))}
          </View>

          <Text style={s.section}>Outros</Text>
          <View style={s.group}>
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Text style={s.rowTxt}>Manter tela ligada</Text>
                <Text style={s.rowHint}>o relógio funciona com a tela travada</Text>
              </View>
              <Switch value={cfg.tela} onValueChange={(v) => onChange({ ...cfg, tela: v })} trackColor={{ true: C.red, false: '#2a2a2e' }} />
            </View>
          </View>

          <Pressable
            onPress={() => {
              play('bell1');
              setTimeout(() => play('tick'), 1600);
              setTimeout(() => play('tick'), 2600);
              setTimeout(() => play('tickhi'), 3600);
              setTimeout(() => play('tickhi'), 4600);
              setTimeout(() => play('bell3'), 5600);
            }}
            style={({ pressed }) => [s.testBtn, pressed && s.pressed]}
          >
            <Text style={s.testTxt}>Testar sons</Text>
          </Pressable>
          <Text style={s.note}>
            Sino no início do round. Na preparação e nos últimos segundos do round, um bipe a cada segundo (mais agudo no 3, 2, 1).
            Badaladas no fim. Para o sino entrar nos vídeos da Câmera, deixe ligado Ajustes › Câmera › Gravar Som › Permitir
            Reprodução de Áudio.
          </Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

function StepRow({
  st,
  v,
  last,
  editing,
  onToggleEdit,
  onSet,
}: {
  st: Step;
  v: number;
  last: boolean;
  editing: boolean;
  onToggleEdit: () => void;
  onSet: (v: number) => void;
}) {
  const clamp = (x: number) => Math.min(st.max, Math.max(st.min, x));
  // Segurar o botão acelera o ajuste.
  const vRef = useRef(v);
  vRef.current = v;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRepeat = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const startRepeat = (dir: number) => {
    stopRepeat();
    const stepOnce = () => {
      const nv = clamp(vRef.current + st.step * dir);
      if (nv === vRef.current) {
        stopRepeat();
        return false;
      }
      vRef.current = nv;
      onSet(nv);
      return true;
    };
    stepOnce();
    let delay = 380;
    const loop = () => {
      timer.current = setTimeout(() => {
        if (!stepOnce()) return;
        delay = Math.max(60, delay * 0.8);
        loop();
      }, delay);
    };
    loop();
  };
  useEffect(() => stopRepeat, []);

  const mins = Math.floor(v / 60);
  const secs = v % 60;
  const maxMin = Math.floor(st.max / 60);
  return (
    <View style={!last && s.rowBorder}>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.rowTxt}>{st.l}</Text>
          {st.hint ? <Text style={s.rowHint}>{st.hint}</Text> : st.time ? <Text style={s.rowHint}>toque no tempo para escolher</Text> : null}
        </View>
        <View style={s.stp}>
          <StepBtn label="−" disabled={v <= st.min} onPressIn={() => startRepeat(-1)} onPressOut={stopRepeat} a11y={`Menos ${st.l}`} />
          <Pressable onPress={st.time ? onToggleEdit : undefined} disabled={!st.time} hitSlop={6} accessibilityLabel={`Escolher ${st.l}`}>
            <Text style={[s.val, st.time && s.valTap, editing && { color: C.red }]}>{st.f(v)}</Text>
          </Pressable>
          <StepBtn label="+" disabled={v >= st.max} onPressIn={() => startRepeat(1)} onPressOut={stopRepeat} a11y={`Mais ${st.l}`} />
        </View>
      </View>
      {st.time && editing && (
        <View style={s.pickers}>
          <View style={s.pickCol}>
            <Picker selectedValue={mins} onValueChange={(m) => onSet(clamp(Number(m) * 60 + secs))} itemStyle={s.pickItem} style={s.picker}>
              {Array.from({ length: maxMin + 1 }, (_, i) => (
                <Picker.Item key={i} label={String(i)} value={i} color={C.ink} />
              ))}
            </Picker>
            <Text style={s.pickLbl}>min</Text>
          </View>
          <View style={s.pickCol}>
            <Picker selectedValue={secs} onValueChange={(sec) => onSet(clamp(mins * 60 + Number(sec)))} itemStyle={s.pickItem} style={s.picker}>
              {Array.from({ length: 60 }, (_, i) => (
                <Picker.Item key={i} label={String(i).padStart(2, '0')} value={i} color={C.ink} />
              ))}
            </Picker>
            <Text style={s.pickLbl}>s</Text>
          </View>
        </View>
      )}
    </View>
  );
}

function StepBtn({
  label,
  disabled,
  onPressIn,
  onPressOut,
  a11y,
}: {
  label: string;
  disabled: boolean;
  onPressIn: () => void;
  onPressOut: () => void;
  a11y: string;
}) {
  return (
    <Pressable
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={disabled}
      accessibilityLabel={a11y}
      style={({ pressed }) => [s.stpBtn, disabled && { opacity: 0.3 }, pressed && s.pressed]}
    >
      <Text style={s.stpTxt}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  safe: { flex: 1, paddingHorizontal: 22 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  brand: { color: C.ink, fontSize: 13, fontWeight: '800', letterSpacing: 3 },
  roundTxt: { color: C.mute, fontSize: 15, fontWeight: '500', marginTop: 2 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff10',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#ffffff22',
  },
  bar: { flexDirection: 'row', gap: 5, marginTop: 16 },
  seg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: '#ffffff16', overflow: 'hidden' },
  segFill: { height: '100%', borderRadius: 2 },
  dial: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 26 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillTxt: { fontSize: 13, fontWeight: '700', letterSpacing: 1.4 },
  time: { fontWeight: '300', fontVariant: ['tabular-nums'], letterSpacing: -2, marginVertical: 4 },
  sub: { color: C.mute, fontSize: 15 },
  ctl: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 40, paddingBottom: 24, paddingTop: 8 },
  small: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#ffffff0e',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#ffffff26',
    alignItems: 'center',
    justifyContent: 'center',
  },
  go: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  pressed: { opacity: 0.6 },

  sheet: { flex: 1, backgroundColor: C.sheet, paddingHorizontal: 20, paddingTop: 18 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  h2: { color: C.ink, fontSize: 28, fontWeight: '700' },
  doneBtn: { backgroundColor: C.red, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999 },
  doneTxt: { color: '#fff', fontSize: 16, fontWeight: '700' },
  section: { color: C.mute, fontSize: 13, fontWeight: '600', letterSpacing: 0.4, marginTop: 22, marginBottom: 10 },
  chips: { gap: 10 },
  chip: { backgroundColor: C.card, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: C.line },
  chipSel: { backgroundColor: C.ink, borderColor: C.ink },
  chipName: { color: C.ink, fontSize: 15, fontWeight: '700' },
  chipSub: { color: C.mute, fontSize: 13, marginTop: 2, fontVariant: ['tabular-nums'] },
  group: { backgroundColor: C.card, borderRadius: 18, paddingHorizontal: 16, borderWidth: 1, borderColor: C.line },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 10 },
  rowTxt: { color: C.ink, fontSize: 16, fontWeight: '500' },
  rowHint: { color: C.dim, fontSize: 12, marginTop: 2 },
  stp: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stpBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#1e1e23', alignItems: 'center', justifyContent: 'center' },
  stpTxt: { color: C.ink, fontSize: 22, lineHeight: 26 },
  val: { color: C.ink, fontSize: 18, fontWeight: '600', minWidth: 66, textAlign: 'center', fontVariant: ['tabular-nums'] },
  valTap: { textDecorationLine: 'underline', textDecorationColor: '#ffffff40' },
  pickers: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingBottom: 8 },
  pickCol: { flexDirection: 'row', alignItems: 'center', width: 140 },
  picker: { flex: 1, height: 170, color: C.ink },
  pickItem: { color: C.ink, fontSize: 24, height: 170 },
  pickLbl: { color: C.mute, fontSize: 15, width: 34 },
  testBtn: { marginTop: 22, backgroundColor: C.card, borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: C.line },
  testTxt: { color: C.ink, fontSize: 16, fontWeight: '600' },
  note: { color: C.dim, fontSize: 13, lineHeight: 19, marginTop: 14 },
});
