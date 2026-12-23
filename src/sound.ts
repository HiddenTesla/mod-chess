// 行棋与终局音效：全部用 Web Audio 实时合成（短噪声 + 木质共振 / 锣声 / 双音），
// 不引入任何音频文件，也不外链外部资源。

export type SoundKind = "move" | "capture" | "checkmate" | "draw";

let audioContext: AudioContext | null = null;
// 总音量，避免落子声过大
let masterGain: GainNode | null = null;

function ensureContext(): AudioContext | null {
  if (audioContext) return audioContext;

  const ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!ctor) return null;

  try {
    audioContext = new ctor();
    masterGain = audioContext.createGain();
    masterGain.gain.value = 0.7;
    masterGain.connect(audioContext.destination);
  } catch {
    // 浏览器不支持或被策略限制时静音
    audioContext = null;
    masterGain = null;
  }
  return audioContext;
}

// 首次用户交互时调用，解除浏览器自动播放限制
export function unlockAudio(): void {
  const ctx = ensureContext();
  if (ctx && ctx.state === "suspended") void ctx.resume();
}

function createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.ceil(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

// 木子落盘：短噪声（撞击）+ 两个快速衰减的正弦（木质共振）
function playKnock(
  ctx: AudioContext,
  out: AudioNode,
  start: number,
  capture: boolean,
): void {
  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, capture ? 0.06 : 0.045);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = capture ? 1300 : 1900;
  filter.Q.value = 1.2;
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(capture ? 0.55 : 0.4, start);
  noiseGain.gain.exponentialRampToValueAtTime(
    0.0001,
    start + (capture ? 0.12 : 0.09),
  );
  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(out);
  noise.start(start);
  noise.stop(start + (capture ? 0.13 : 0.1));

  const partials = capture ? [170, 290] : [250, 420];
  for (const [index, frequency] of partials.entries()) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency, start);
    // 轻微下滑，更像木子落盘的闷响
    osc.frequency.exponentialRampToValueAtTime(frequency * 0.82, start + 0.09);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(index === 0 ? 0.25 : 0.12, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + 0.1);
  }
}

// 终局锣声：几个不成谐的正弦，慢速衰减，用在将杀
function playGong(ctx: AudioContext, out: AudioNode, start: number): void {
  const partials = [174.6, 261.6, 392];
  for (const [index, frequency] of partials.entries()) {
    const peak = index === 0 ? 0.22 : index === 1 ? 0.12 : 0.07;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.1);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + 1.2);
  }
}

// 和棋：两声柔和中性的三角波，一高一低，像平局的叹声
function playDrawTones(ctx: AudioContext, out: AudioNode, start: number): void {
  const notes = [
    { frequency: 392, delay: 0 },
    { frequency: 349.2, delay: 0.2 },
  ];
  for (const note of notes) {
    const at = start + note.delay;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(note.frequency, at);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
    osc.connect(gain);
    gain.connect(out);
    osc.start(at);
    osc.stop(at + 0.36);
  }
}

// 播报音效：走子 / 吃子 / 将杀 / 和棋
export function playSound(kind: SoundKind = "move"): void {
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;

  // 尚未解锁时先尝试恢复，成功后再补播
  if (ctx.state === "suspended") {
    void ctx
      .resume()
      .then(() => playSound(kind))
      .catch(() => {});
    return;
  }

  const now = ctx.currentTime;
  switch (kind) {
    case "capture":
      playKnock(ctx, masterGain, now, true);
      break;
    case "checkmate":
      // 落子的闷响 + 一声余音很长的锣
      playKnock(ctx, masterGain, now, true);
      playGong(ctx, masterGain, now + 0.06);
      break;
    case "draw":
      playDrawTones(ctx, masterGain, now);
      break;
    default:
      playKnock(ctx, masterGain, now, false);
      break;
  }
}
