import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const files = {
  bell1: require('../assets/sounds/bell1.wav'), // início do round
  bell3: require('../assets/sounds/bell3.wav'), // fim do round / treino
  tick: require('../assets/sounds/tick.wav'), // contagem (cada segundo)
  tickhi: require('../assets/sounds/tickhi.wav'), // 3, 2, 1
};
export type SoundName = keyof typeof files;

// Vários players por som: um toque nunca espera o anterior terminar, então nenhum segundo é pulado.
const POOL = 4;
const pools: Partial<Record<SoundName, AudioPlayer[]>> = {};
const next: Partial<Record<SoundName, number>> = {};
let keepAlive: AudioPlayer | null = null;

export async function initSounds() {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true, // toca mesmo com a chave do silencioso
      interruptionMode: 'mixWithOthers', // não pausa música nem a gravação da Câmera
      shouldPlayInBackground: true, // continua com a tela travada
    });
  } catch {}
  for (const k of Object.keys(files) as SoundName[]) {
    if (pools[k]) continue;
    pools[k] = Array.from({ length: k.startsWith('bell') ? 2 : POOL }, () => {
      const p = createAudioPlayer(files[k]);
      p.volume = 1;
      return p;
    });
    next[k] = 0;
  }
  if (!keepAlive) {
    keepAlive = createAudioPlayer(require('../assets/sounds/silence.wav'));
    keepAlive.loop = true;
  }
}

/** Áudio mudo em loop enquanto o treino roda: mantém o app acordado em segundo plano. */
export function setBackgroundActive(on: boolean) {
  if (!keepAlive) return;
  try {
    if (on) {
      setIsAudioActiveAsync(true).catch(() => {});
      keepAlive.play();
    } else keepAlive.pause();
  } catch {}
}

export function play(name: SoundName) {
  const pool = pools[name];
  if (!pool) return;
  const i = next[name] ?? 0;
  next[name] = (i + 1) % pool.length;
  const p = pool[i];
  try {
    // Espera voltar ao início antes de tocar: sem isso, o iOS às vezes ignora o play.
    p.seekTo(0)
      .then(() => p.play())
      .catch(() => {
        try {
          p.play();
        } catch {}
      });
  } catch {}
  const H = Haptics;
  if (name === 'bell1') H.notificationAsync(H.NotificationFeedbackType.Success).catch(() => {});
  else if (name === 'bell3') H.notificationAsync(H.NotificationFeedbackType.Warning).catch(() => {});
  else if (name === 'tickhi') H.impactAsync(H.ImpactFeedbackStyle.Heavy).catch(() => {});
  else H.impactAsync(H.ImpactFeedbackStyle.Light).catch(() => {});
}
