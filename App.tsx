import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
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
import Svg, { Circle, Path, Rect } from 'react-native-svg';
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
} from './src/timer';
import { initSounds, play, setBackgroundActive } from './src/sounds';

const C = {
  bg: '#0b0b0c',
  ink: '#f5f5f2',
  mute: '#8a8a90',
  track: '#1d1d20',
  card: '#161618',
  sheet: '#141416',
  line: '#232326',
  red: '#ff3b30',
  rest: '#64d2ff',
  prep: '#ffd60a',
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
  warned: boolean;
  lastBeep: number;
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

  const e = useRef<Engine>({ ph: [], idx: 0, endAt: 0, rem: 0, run: false, warned: false, lastBeep: 99 }).current;

  const reset = useCallback(
    (c: Cfg) => {
      e.ph = buildPhases(c);
      e.idx = 0;
      e.rem = e.ph[0].d * 1000;
      e.run = false;
      e.warned = false;
      e.lastBeep = 99;
      deactivateKeepAwake(KEEP).catch(() => {});
      setBackgroundActive(false);
      redraw();
    },
    [e, redraw],
  );

  // Carrega os últimos ajustes e prepara os sons.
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

  const finish = useCallback(() => {
    e.run = false;
    e.rem = 0;
    deactivateKeepAwake(KEEP).catch(() => {});
    setBackgroundActive(false);
  }, [e]);

  // Avança as fases pelo relógio real; recupera o tempo certo se o app voltar do segundo plano.
  const tick = useCallback(() => {
    if (!e.run) return;
    const now = Date.now();
    const c = cfgRef.current;
    while (e.idx < e.ph.length && now >= e.endAt) {
      const prev = e.ph[e.idx];
      const late = now - e.endAt < 1500; // só toca se a troca acabou de acontecer
      e.idx++;
      e.warned = false;
      e.lastBeep = 99;
      if (late && prev.t === 'luta') play('bell3');
      if (e.idx >= e.ph.length) {
        finish();
        break;
      }
      if (late && e.ph[e.idx].t === 'luta') play('bell1');
      e.endAt += e.ph[e.idx].d * 1000;
    }
    if (e.idx < e.ph.length && e.run) {
      e.rem = e.endAt - now;
      const p = e.ph[e.idx];
      const s = Math.ceil(e.rem / 1000);
      if (p.t === 'luta' && c.w > 0 && !e.warned && e.rem <= c.w * 1000 && p.d > c.w) {
        e.warned = true;
        play('clap');
      }
      if (p.t !== 'luta' && s >= 1 && s <= 3 && s < e.lastBeep) {
        e.lastBeep = s;
        play('beep');
      }
    }
    redraw();
  }, [e, finish, redraw]);

  useEffect(() => {
    const id = setInterval(tick, 100);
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
      const fresh = e.rem === e.ph[e.idx].d * 1000;
      e.endAt = Date.now() + e.rem;
      if (fresh && e.ph[e.idx].t === 'luta') play('bell1');
      setBackgroundActive(true);
      if (cfg.tela) activateKeepAwakeAsync(KEEP).catch(() => {});
    } else {
      setBackgroundActive(false);
      deactivateKeepAwake(KEEP).catch(() => {});
    }
    redraw();
  };

  const skip = () => {
    if (e.idx >= e.ph.length) return;
    const prev = e.ph[e.idx];
    e.idx++;
    e.warned = false;
    e.lastBeep = 99;
    if (prev.t === 'luta') play('bell3');
    if (e.idx >= e.ph.length) {
      finish();
    } else {
      e.rem = e.ph[e.idx].d * 1000;
      if (e.ph[e.idx].t === 'luta' && e.run) play('bell1');
      if (e.run) e.endAt = Date.now() + e.rem;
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

  // --- estado para desenhar
  const p = e.ph[e.idx];
  const done = e.ph.length > 0 && !p;
  const fresh = !!p && !e.run && e.idx === 0 && e.rem === p.d * 1000;
  const color = done || fresh || !p ? C.mute : PHASE_COLOR[p.t];
  const frac = done ? 1 : fresh || !p ? 0 : 1 - e.rem / (p.d * 1000);
  const warn = !!p && e.run && p.t === 'luta' && cfg.w > 0 && e.rem <= cfg.w * 1000 && p.d > cfg.w;

  let label = 'PRONTO';
  let time = fmtS(cfg.rd);
  let sub = cfg.d ? `descanso ${fmtS(cfg.d)}` : 'sem descanso';
  let top = `${cfg.r} × ${fmtS(cfg.rd)}`;
  if (done) {
    label = 'FIM';
    time = '0:00';
    sub = `${cfg.r} rounds concluídos`;
    top = 'Treino completo';
  } else if (p && !fresh) {
    const r = p.t === 'prep' ? 1 : p.t === 'desc' ? p.r + 1 : p.r;
    const n = e.ph[e.idx + 1];
    label = e.run ? PHASE_NAME[p.t] : 'PAUSADO';
    time = fmtMs(e.rem);
    sub = n ? (n.t === 'luta' ? `round ${n.r} em seguida` : 'descanso em seguida') : 'último round';
    top = `Round ${r} de ${cfg.r}`;
  }
  const curRound = done ? cfg.r + 1 : !p ? 1 : p.t === 'luta' ? p.r : p.t === 'desc' ? p.r + 1 : 1;

  const { width, height } = useWindowDimensions();
  const size = Math.min(width * 0.86, height * 0.5, 460);

  return (
    <SafeAreaView style={s.root} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={s.top}>
        <Text style={s.topTxt}>{top}</Text>
        <Pressable onPress={openSettings} hitSlop={10} style={s.icon} accessibilityLabel="Ajustes">
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.mute} strokeWidth={1.6} strokeLinecap="round">
            <Path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
            <Circle cx={16} cy={7} r={2} />
            <Circle cx={8} cy={17} r={2} />
          </Svg>
        </Pressable>
      </View>

      <View style={s.dial}>
        <View style={{ width: size, height: size }}>
          <Ring size={size} frac={frac} color={color} />
          <View style={s.center}>
            <Text style={[s.label, { color }]}>{label}</Text>
            <Pulse on={warn}>
              <Text
                style={[s.time, { fontSize: Math.round(size * 0.3), color: warn ? C.red : C.ink }]}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {time}
              </Text>
            </Pulse>
            <Text style={s.sub}>{sub}</Text>
            <View style={s.dots}>
              {Array.from({ length: cfg.r }, (_, i) => {
                const n = i + 1;
                const bg = n < curRound ? C.ink : n === curRound && p?.t === 'luta' && !fresh ? C.red : C.track;
                return <View key={n} style={[s.dot, { backgroundColor: bg }]} />;
              })}
            </View>
          </View>
        </View>
      </View>

      <View style={s.ctl}>
        <Pressable style={({ pressed }) => [s.small, pressed && s.pressed]} onPress={() => reset(cfg)} accessibilityLabel="Zerar">
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M4 12a8 8 0 1 0 2.3-5.6" />
            <Path d="M4 4v4h4" />
          </Svg>
        </Pressable>
        <Pressable
          style={({ pressed }) => [s.go, pressed && { transform: [{ scale: 0.94 }] }]}
          onPress={startPause}
          accessibilityLabel={e.run ? 'Pausar' : 'Iniciar'}
        >
          <Svg width={30} height={30} viewBox="0 0 24 24" fill={C.bg}>
            {e.run ? (
              <>
                <Rect x={6.5} y={5} width={4} height={14} rx={1} />
                <Rect x={13.5} y={5} width={4} height={14} rx={1} />
              </>
            ) : (
              <Path d="M8 5.5v13l11-6.5z" />
            )}
          </Svg>
        </Pressable>
        <Pressable style={({ pressed }) => [s.small, pressed && s.pressed]} onPress={skip} accessibilityLabel="Pular fase">
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M6 6l8 6-8 6z" />
            <Path d="M18 6v12" />
          </Svg>
        </Pressable>
      </View>

      <Settings open={open} cfg={cfg} onClose={() => setOpen(false)} onChange={applyCfg} />
    </SafeAreaView>
  );
}

function Ring({ size, frac, color }: { size: number; frac: number; color: string }) {
  const r = 47;
  const len = 2 * Math.PI * r;
  const f = Math.min(1, Math.max(0, frac));
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" style={{ transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={50} cy={50} r={r} stroke={C.track} strokeWidth={1.6} fill="none" />
      {f > 0.002 && (
        <Circle
          cx={50}
          cy={50}
          r={r}
          stroke={color}
          strokeWidth={1.6}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${len} ${len}`}
          strokeDashoffset={len * (1 - f)}
        />
      )}
    </Svg>
  );
}

function Pulse({ on, children }: { on: boolean; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on) {
      v.stopAnimation();
      v.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 0.45, duration: 500, useNativeDriver: true }),
        Animated.timing(v, { toValue: 1, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on, v]);
  return <Animated.View style={{ opacity: v }}>{children}</Animated.View>;
}

function Settings({ open, cfg, onClose, onChange }: { open: boolean; cfg: Cfg; onClose: () => void; onChange: (c: Cfg) => void }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={s.sheet}>
        <View style={s.sheetHead}>
          <Text style={s.h2}>Ajustes</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={s.done}>Pronto</Text>
          </Pressable>
        </View>
        <ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {PRESETS.map((x) => {
              const sel = x.r === cfg.r && x.rd === cfg.rd && x.d === cfg.d;
              return (
                <Pressable key={x.n} onPress={() => onChange({ ...cfg, r: x.r, rd: x.rd, d: x.d })} style={[s.chip, sel && s.chipSel]}>
                  <Text style={[s.chipTxt, sel && { color: C.bg }]}>
                    {x.n} · {x.r}×{fmtS(x.rd)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {STEPS.map((st, i) => {
            const v = cfg[st.k];
            const set = (dir: number) => onChange({ ...cfg, [st.k]: Math.min(st.max, Math.max(st.min, v + st.step * dir)) });
            return (
              <View key={st.k} style={s.row}>
                <Text style={s.rowTxt}>{st.l}</Text>
                <View style={s.stp}>
                  <StepBtn label="−" disabled={v <= st.min} onPress={() => set(-1)} a11y={`Menos ${st.l}`} />
                  <Text style={s.val}>{st.f(v)}</Text>
                  <StepBtn label="+" disabled={v >= st.max} onPress={() => set(1)} a11y={`Mais ${st.l}`} />
                </View>
              </View>
            );
          })}
          <View style={[s.row, { borderBottomWidth: 0 }]}>
            <Text style={s.rowTxt}>Manter tela ligada</Text>
            <Switch
              value={cfg.tela}
              onValueChange={(v) => onChange({ ...cfg, tela: v })}
              trackColor={{ true: C.red, false: '#2a2a2e' }}
              accessibilityLabel="Manter tela ligada"
            />
          </View>
          <Pressable
            onPress={() => {
              play('bell1');
              setTimeout(() => play('clap'), 1300);
            }}
            style={s.test}
          >
            <Text style={s.testTxt}>Testar som</Text>
          </Pressable>
          <Text style={s.note}>
            Sino no início do round, três badaladas no fim, “tac-tac” no aviso e bipes nos 3 últimos segundos do descanso. O relógio
            continua com a tela travada e enquanto você grava com a Câmera; o sino entra no vídeo. Para isso, deixe ligado Ajustes ›
            Câmera › Gravar Som › Permitir Reprodução de Áudio.
          </Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

function StepBtn({ label, disabled, onPress, a11y }: { label: string; disabled: boolean; onPress: () => void; a11y: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={a11y}
      style={({ pressed }) => [s.stpBtn, disabled && { opacity: 0.3 }, pressed && s.pressed]}
    >
      <Text style={s.stpTxt}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingHorizontal: 22 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44, marginTop: 6 },
  topTxt: { color: C.mute, fontSize: 15, fontWeight: '500' },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dial: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  label: { fontSize: 14, fontWeight: '600', letterSpacing: 1.2 },
  time: { fontWeight: '200', fontVariant: ['tabular-nums'], letterSpacing: -1, marginVertical: 6 },
  sub: { color: C.mute, fontSize: 14 },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7, marginTop: 18, maxWidth: 220 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  ctl: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 44, paddingBottom: 26, paddingTop: 8 },
  small: { width: 56, height: 56, borderRadius: 28, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  go: { width: 88, height: 88, borderRadius: 44, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  sheet: { flex: 1, backgroundColor: C.sheet, paddingHorizontal: 22, paddingTop: 18 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  h2: { color: C.ink, fontSize: 22, fontWeight: '600' },
  done: { color: C.red, fontSize: 17, fontWeight: '600' },
  chips: { gap: 8, paddingBottom: 10 },
  chip: { borderWidth: 1, borderColor: '#2a2a2e', borderRadius: 999, paddingVertical: 10, paddingHorizontal: 14 },
  chipSel: { backgroundColor: C.ink, borderColor: C.ink },
  chipTxt: { color: C.ink, fontSize: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  rowTxt: { color: C.ink, fontSize: 16, flexShrink: 1 },
  stp: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stpBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#1f1f22', alignItems: 'center', justifyContent: 'center' },
  stpTxt: { color: C.ink, fontSize: 22, lineHeight: 26 },
  val: { color: C.ink, fontSize: 17, fontWeight: '500', minWidth: 64, textAlign: 'center', fontVariant: ['tabular-nums'] },
  test: { paddingVertical: 14 },
  testTxt: { color: C.ink, fontSize: 15, fontWeight: '500', textDecorationLine: 'underline' },
  note: { color: C.mute, fontSize: 13, lineHeight: 19, marginBottom: 40 },
});
