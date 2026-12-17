import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const files = {
  bell1: require('../assets/sounds/bell1.wav'),
  bell3: require('../assets/sounds/bell3.wav'),
  clap: require('../assets/sounds/clap.wav'),
  beep: require('../assets/sounds/beep.wav'),
};
export type SoundName = keyof typeof files;

let players: Partial<Record<SoundName, AudioPlayer>> = {};
let keepAlive: AudioPlayer | null = null;

export async function initSounds() {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true, // toca mesmo com a chave do silencioso ligada
      interruptionMode: 'mixWithOthers', // não pausa a música nem a gravação da Câmera
      shouldPlayInBackground: true, // continua com a tela travada ou em outro app
    });
  } catch {}
  for (const k of Object.keys(files) as SoundName[]) {
    if (!players[k]) players[k] = createAudioPlayer(files[k]);
  }
  if (!keepAlive) {
    keepAlive = createAudioPlayer(require('../assets/sounds/silence.wav'));
    keepAlive.loop = true;
  }
}

/**
 * Enquanto o treino roda, um áudio mudo em loop mantém o app acordado em segundo plano,
 * para o relógio seguir contando e os sinos tocarem com a tela travada.
 */
export function setBackgroundActive(on: boolean) {
  if (!keepAlive) return;
  try {
    if (on) {
      setIsAudioActiveAsync(true).catch(() => {});
      keepAlive.play();
    } else {
      keepAlive.pause();
    }
  } catch {}
}

export function play(name: SoundName) {
  const p = players[name];
  if (!p) return;
  try {
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {}
  if (name === 'bell1') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  if (name === 'bell3') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  if (name === 'clap') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
}
