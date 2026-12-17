// Regras do relógio: fases, tempos e formatação. Sem React aqui.

export type Cfg = {
  r: number; // número de rounds
  rd: number; // duração do round (s)
  d: number; // descanso (s)
  p: number; // preparação (s)
  w: number; // aviso antes do fim (s)
  tela: boolean; // manter a tela ligada durante o treino
};

export type PhaseType = 'prep' | 'luta' | 'desc';
export type Phase = { t: PhaseType; r: number; d: number };

export const DEFAULT_CFG: Cfg = { r: 3, rd: 300, d: 60, p: 10, w: 10, tela: false };

export const PRESETS = [
  { n: 'Amador', r: 3, rd: 180, d: 60 },
  { n: 'Profissional', r: 3, rd: 300, d: 60 },
  { n: 'Cinturão', r: 5, rd: 300, d: 60 },
  { n: 'Muay Thai', r: 5, rd: 180, d: 120 },
  { n: 'Sparring', r: 6, rd: 180, d: 60 },
  { n: 'Jiu-jitsu', r: 5, rd: 360, d: 60 },
];

export const fmtS = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const fmtMs = (ms: number) => fmtS(Math.max(0, Math.ceil(ms / 1000)));

export type NumKey = Exclude<keyof Cfg, 'tela'>;
export type Step = { k: NumKey; l: string; min: number; max: number; step: number; f: (v: number) => string };
export const STEPS: Step[] = [
  { k: 'r', l: 'Rounds', min: 1, max: 20, step: 1, f: (v) => String(v) },
  { k: 'rd', l: 'Duração do round', min: 30, max: 900, step: 30, f: fmtS },
  { k: 'd', l: 'Descanso', min: 0, max: 300, step: 15, f: (v) => (v ? fmtS(v) : 'Sem') },
  { k: 'p', l: 'Preparação', min: 0, max: 30, step: 5, f: (v) => (v ? `${v} s` : 'Sem') },
  { k: 'w', l: 'Aviso antes do fim', min: 0, max: 30, step: 5, f: (v) => (v ? `${v} s` : 'Sem') },
];

export function buildPhases(c: Cfg): Phase[] {
  const ph: Phase[] = [];
  if (c.p > 0) ph.push({ t: 'prep', r: 1, d: c.p });
  for (let i = 1; i <= c.r; i++) {
    ph.push({ t: 'luta', r: i, d: c.rd });
    if (i < c.r && c.d > 0) ph.push({ t: 'desc', r: i, d: c.d });
  }
  return ph;
}

export function sanitize(raw: unknown): Cfg {
  const c = { ...DEFAULT_CFG, ...(typeof raw === 'object' && raw ? (raw as Partial<Cfg>) : {}) };
  for (const s of STEPS) {
    const v = Number(c[s.k]);
    c[s.k] = Number.isFinite(v) ? Math.min(s.max, Math.max(s.min, Math.round(v))) : DEFAULT_CFG[s.k];
  }
  c.tela = c.tela === true;
  return c;
}
