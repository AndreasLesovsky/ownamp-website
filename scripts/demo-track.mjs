// Composes and synthesises the demo of the sound section: the loop visitors hear through the ten bands of the
// equalizer. Everything is calculated here; there is no sample and no recording.
//
//   node scripts/demo-track.mjs [file.wav] [--stems folder]
//
// Twelve bars in F minor at 93.75 BPM, three sections of four bars: chords with a plucked answer, the melody, the
// climax. One beat is 30 720 samples or 30 AAC frames, the loop 1 474 560 samples or 1440 frames (30.72 s), and at
// 44.1 kHz it is a whole number of samples as well. The loop is a circle: what rings on past the last bar continues
// in the first one, so its ends need neither a fade nor silence.
//
// The script writes a WAV and prints the ffmpeg command that turns it into src/files/demo.m4a.
import fs from 'node:fs/promises';
import path from 'node:path';
import { cache, src } from './lib/paths.mjs';

const SAMPLE_RATE = 48000;
const STEP = 7680; // a sixteenth, 160 ms
const BARS = 12;
const LENGTH = BARS * 16 * STEP;
const LEAD_IN = 736; // the first beat comes 15 ms after the seam, which lies where both channels cross zero
const SWING = 0.12; // every second sixteenth is late by this share of a sixteenth
// In dBTP. Encoding raises it by 0.2 dB: in the decoded file the page measures -4.5 and shows what the app would add,
// 3.5 dB up to -1 dBTP.
const TRUE_PEAK = -4.72;

const TAU = 2 * Math.PI;
const factor = (decibels) => 10 ** (decibels / 20);
const samples = (seconds) => Math.round(seconds * SAMPLE_RATE);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Repeatable random numbers between 0 and 1 (mulberry32): every run gives the same piece. */
function randomizer(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --------------------------------------------------------------------------------------------------- The score

// Drums: one string per bar, one character per sixteenth, from 1 (soft) to 9 (loud).
const drums = {
  kick: [
    '9.........7.....', '9......3..7.....', '9.........7.....', '9......3..7.....',
    '9......4..7.....', '9..3......7..3..', '9.....4.8.......', '9......4..7.....',
    '9......4..7.....', '9..3......7..3..', '9......4..7.....', '9.....4.8.......',
  ],
  rim: [
    '....8.......8...', '....8.......8..2', '....8.......8...', '....8..2....8...',
    '....6.......6...', '....6.......6...', '....6.......6...', '....6.......6...',
    '....6.......6...', '....6.......6...', '....6.......6...', '....6.......6...',
  ],
  snare: [
    '....4.......4...', '....4.......4...', '....4.......4...', '....4.......4.23',
    '....7..2....7...', '....7..2.2..7..1', '....7..2....7...', '....7..2.2..7.23',
    '....8..2.2..8...', '....8..2.2..8..2', '....8..2.2..8...', '....8..2.2..8.32',
  ],
  hat: [
    '4.7.4.7.4.7.4.7.', '4.7.4.7.4.7.4.72', '4.7.4.7.4.7.4.7.', '4.7.4.7.4.7.4...',
    '5.7.527.5.7.527.', '5.7.527.5.7.5...', '5.7.527.5.7.527.', '5.7.527.5.725...',
    '52..52..52..52..', '52..52..52..52..', '52..52..52..52..', '52..52..52......',
  ],
  open: [
    '................', '................', '................', '................',
    '................', '..............6.', '................', '................',
    '..6...6...6...6.', '..6...6...6...7.', '..6...6...6...6.', '..6...6...6.....',
  ],
  shaker: [
    '3152315231523152', '3152315231523152', '3152315231523152', '315231523152....',
    '4263426342634263', '4263426342634263', '4263426342634263', '426342634263....',
    '4263426342634263', '4263426342634263', '4263426342634263', '426342634263....',
  ],
};

// Lines: one string per bar, step:note:length:velocity. "~" ties a note to the one before it.
const bassLine = [
  '0:F1:5.5:.95 7:F1:1:.5 10:F2:3:.75 14:~Eb2:1.7:.7',
  '0:Db2:5.5:.9 7:Db2:1:.5 10:Ab1:3.2:.8 14:F1:1.8:.7',
  '0:~Eb1:6:.95 7:Eb1:1:.5 10:Bb1:3:.8 14:~Db2:1.7:.7',
  '0:C2:5:.9 7:C2:1:.5 10:Ab1:1.8:.75 12:Gb1:1.7:.7 14:E1:1.9:.8',
  '0:F1:3:.95 3:F1:.8:.45 6:Eb2:1:.6 7:~F2:2:.7 10:Ab1:2.6:.8 13:Bb1:.9:.55 14:~C2:1.7:.7',
  '0:Db2:3.4:.9 3:Db2:.7:.4 7:Ab1:2.2:.7 10:Db2:2:.8 13:C2:1:.6 14:~B1:1.9:.7',
  '0:Bb1:5:.9 6:F1:1.6:.65 8:Eb1:4.4:.95 13:Eb2:.8:.5 14:~G1:1.9:.75',
  '0:Ab1:5:.9 6:Eb2:1.5:.6 8:C2:3.5:.85 12:Bb1:1.7:.7 14:~C2:1.8:.75',
  '0:Db2:5.5:.95 7:Ab1:2:.7 10:Db2:3:.8 14:~D2:1.8:.7',
  '0:~Eb2:5.5:.9 7:Bb1:2:.7 10:Eb1:3.6:.95 14:~E1:1.9:.8',
  '0:~F1:6:.95 7:F1:1:.5 10:Eb2:1.8:.75 12:C2:1.7:.7 14:~Ab1:1.8:.7',
  '0:Bb1:4.6:.9 5:Bb1:.8:.5 6:Db2:1.7:.65 8:Gb1:5.6:.95',
];

// The last note of the melody resolves in the first bar, across the seam.
const leadLine = [
  '0:~G4:7:.5', '', '', '13:C5:1:.45 14:~Eb5:2:.6',
  '0:~G5:6:.85 6:~F5:1:.65 7:~Eb5:3:.75 10:~C5:4.6:.7',
  '4:Bb4:2:.5 6:~C5:1:.55 7:~Eb5:3:.75 10:~C5:2:.6 12:~G4:4:.7',
  '2:Ab4:2:.55 4:~C5:2:.6 6:~Db5:1:.65 7:~C5:3:.75 10:~Bb4:2:.6 12:~G4:3:.65',
  '0:C5:6:.75 6:~Bb4:1:.5 7:~Ab4:4.6:.65 13:C5:1:.5 14:~Eb5:2:.65',
  '0:~Ab5:6:.9 6:~G5:1:.7 7:~F5:3:.75 10:~Eb5:4.6:.75',
  '2:F5:2:.6 4:~Ab5:2:.7 6:~Bb5:1:.8 7:~C6:5.6:.95 13:~Bb5:1:.7 14:~Ab5:2:.75',
  '0:~G5:6:.85 6:~F5:1:.65 7:~Eb5:3:.75 10:~C5:4.6:.7',
  '2:Db5:2:.55 4:~C5:2:.6 6:~Bb4:1:.55 7:~Ab4:9:.7',
];

const pluckLine = [
  '', '6:C5:2:.7 8:Eb5:2:.6 10:G5:2:.8 13:F5:2:.6', '', '6:Bb4:2:.6 8:Eb5:2:.7 10:Bb5:2:.75',
  '', '', '', '',
  '1:C5:1:.5 3:F5:1:.6 5:Ab5:1:.5 7:C5:1:.6 9:Eb5:1:.5 11:Ab5:1:.6 13:F5:1:.5 15:C5:1:.5',
  '1:F5:1:.5 3:Ab5:1:.6 5:C5:1:.5 7:F5:1:.6 9:Bb5:1:.6 11:Ab5:1:.5 13:F5:1:.5 15:C5:1:.5',
  '1:G5:1:.5 3:C5:1:.5 5:Eb5:1:.5 7:G5:1:.6 9:Bb5:1:.6 11:G5:1:.5 13:Eb5:1:.5 15:C5:1:.5',
  '1:F5:1:.5 3:Db5:1:.5 5:Bb4:1:.5 7:F5:1:.6 9:Eb5:1:.5 11:C5:1:.45 13:Bb4:1:.35',
];

// Chords: the same with several notes. Without the lead, the top voice of the piano is the melody.
const pianoPart = [
  '0:Eb3+Ab3+C4+G4:9.6:.8 10:Ab3+C4+Eb4+Bb4:5.9:.6', // Fm11
  '0:F3+C4+Eb4+G4:6.8:.75 7:C4+Eb4+F4:3.6:.5 11:F3+Ab3+C4+Eb4:4.9:.6', // Dbmaj9#11
  '0:F3+Ab3+Db4+F4+C5:9.6:.8 10:F3+Ab3+Db4+Bb4:5.9:.6', // Eb13sus
  '0:E3+Bb3+Eb4+Ab4:6.8:.75 7:Bb3+Eb4+Gb4:3.6:.5 11:E3+Ab3+Bb3+Eb4:4.8:.6', // C7#5#9
  '0:Eb3+Ab3+C4+G4:6.8:.7 7:Ab3+C4+Eb4:2.6:.4 10:Eb3+Ab3+Bb3+Eb4:5.9:.55', // Fm11
  '0:F3+Ab3+C4+Eb4:6.8:.7 7:Ab3+C4+F4:2.6:.4 10:F3+C4+Eb4:5.9:.55', // Dbmaj9
  '0:Db3+Ab3+C4+F4:7.8:.7 8:Db3+G3+C4+F4:7.8:.65', // Bbm9, Eb13
  '0:C3+G3+Bb3+Eb4:7.8:.7 8:E3+Bb3+Eb4+Ab4:5.6:.65 14:E3+Bb3+Eb4:1.9:.5', // Abmaj9, C7#5#9
  '0:F3+C4+Eb4+Ab4:6.8:.75 7:C4+Eb4+F4:2.6:.5 10:F3+Ab3+C4+Eb4:5.9:.65', // Dbmaj9
  '0:F3+Ab3+Db4+F4+C5:6.8:.75 7:Db4+F4+Ab4:2.6:.5 10:F3+Ab3+Db4+F4:5.9:.65', // Eb13sus
  '0:Eb3+Ab3+C4+G4:6.8:.75 7:C4+Eb4+G4:2.6:.5 10:Eb3+Ab3+C4+Eb4:5.9:.65', // Fm9
  '0:Db3+Ab3+Db4+F4:7.8:.75 8:E3+Ab3+Bb3+Eb4:7.4:.7', // Bbm7, Gb13#11
];

const padPart = [
  '', '', '', '', '', '', '',
  '0:Bb3+C4+Eb4+G4:8:.45 8:Ab3+Bb3+Eb4+Ab4:8:.6',
  '0:Ab3+C4+Eb4+F4:16:.85',
  '0:Ab3+Db4+F4+C5:16:1',
  '0:Ab3+C4+Eb4+G4:16:.95',
  '0:F3+Ab3+Db4+F4:8:.85 8:Ab3+Bb3+Eb4+Ab4:7.5:.7',
];

/** 'Ab4' -> 68, the number of the key as in MIDI. */
function keyOf(name) {
  const [, letter, accidental, octave] = /^([A-G])(b?)(\d)$/.exec(name);
  return 12 * (Number(octave) + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter] - accidental.length;
}
const hertz = (key) => 440 * 2 ** ((key - 69) / 12);

/** Place of a sixteenth in the loop, swung. */
const position = (bar, step) => LEAD_IN + Math.round((bar * 16 + step + (step % 2 === 1 ? SWING : 0)) * STEP);

/** The notes of a part: { start, length } in samples, { keys, velocity, tied }. */
function notesOf(part) {
  return part.flatMap((bar, b) => bar.split(' ').filter(Boolean).map((note) => {
    const [step, names, length, velocity] = note.split(':');
    return {
      start: position(b, Number(step)), length: Math.round(Number(length) * STEP), velocity: Number(velocity),
      keys: names.replace('~', '').split('+').map(keyOf), tied: names.startsWith('~'),
    };
  }));
}

/** The strokes of a drum pattern with human inaccuracy; `late` and `loose` are milliseconds. */
function strokesOf(pattern, random, { late = 0, loose = 0 } = {}) {
  return pattern.flatMap((bar, b) => [...bar].flatMap((digit, step) => (digit === '.' ? [] : [{
    bar: b, step,
    start: position(b, step) + samples((late + (random() + random() - 1) * loose) / 1000),
    velocity: Math.min(1, (Number(digit) / 9) * (0.93 + 0.14 * random())),
  }])));
}

// -------------------------------------------------------------------------------------------- Building blocks

/** Runs a channel through a processor for two rounds. The first one only brings it into the state in which the loop ends. */
function around(input, process) {
  input.forEach((value) => process(value));
  return input.map((value) => process(value));
}

/** A stereo track without beginning or end. */
class Loop {
  constructor(left = new Float64Array(LENGTH), right = new Float64Array(LENGTH)) {
    this.left = left;
    this.right = right;
  }

  /** Adds a mono sound, panned with constant power from -1 (left) to 1 (right). */
  add(sound, start, gain = 1, pan = 0) {
    const l = gain * Math.SQRT2 * Math.cos(((pan + 1) * Math.PI) / 4);
    const r = gain * Math.SQRT2 * Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0, n = (start + LENGTH) % LENGTH; i < sound.length; i++, n = n + 1 === LENGTH ? 0 : n + 1) {
      this.left[n] += sound[i] * l;
      this.right[n] += sound[i] * r;
    }
  }

  mix(other, gain = 1) {
    for (let n = 0; n < LENGTH; n++) {
      this.left[n] += other.left[n] * gain;
      this.right[n] += other.right[n] * gain;
    }
    return this;
  }

  /** A copy that ran through processors, one of its own per channel. */
  through(create) {
    return new Loop(around(this.left, create()), around(this.right, create()));
  }

  /** A copy whose level follows a curve. */
  shaped(curve) {
    return new Loop(this.left.map((v, n) => v * curve[n]), this.right.map((v, n) => v * curve[n]));
  }
}

/** Fills an array from a function of the time in seconds. */
function render(seconds, value) {
  const out = new Float64Array(samples(seconds));
  for (let n = 0; n < out.length; n++) out[n] = value(n / SAMPLE_RATE, n);
  return out;
}

/** Interpolates between b and c. */
function cubic(a, b, c, d, t) {
  const c1 = 0.5 * (c - a);
  const c2 = a - 2.5 * b + 2 * c - 0.5 * d;
  const c3 = 0.5 * (d - a) + 1.5 * (b - c);
  return ((c3 * t + c2) * t + c1) * t + b;
}

// One sawtooth per half octave with all its harmonics up to 19 kHz and none above: nothing can alias.
const TABLE = 4096;
const sawtooths = Array.from({ length: 20 }, (_, i) => {
  const harmonics = Math.floor(19000 / (20 * 2 ** ((i + 1) / 2)));
  return Float64Array.from({ length: TABLE + 3 }, (__, n) => {
    let sum = 0;
    for (let k = 1; k <= harmonics; k++) sum += Math.sin((TAU * k * (n - 1)) / TABLE) / k;
    return (2 / Math.PI) * sum;
  });
});

/** Sawtooth at a phase in cycles, for a voice that does not play above `highest` hertz. */
function saw(phase, highest) {
  const table = sawtooths[clamp(Math.floor(2 * Math.log2(highest / 20)), 0, sawtooths.length - 1)];
  const at = (phase - Math.floor(phase)) * TABLE;
  const i = Math.floor(at);
  return cubic(table[i], table[i + 1], table[i + 2], table[i + 3], at - i);
}

/** State-variable filter with 12 dB per octave; its cutoff may move while it runs. */
function filter(type, cutoff, q = Math.SQRT1_2) {
  let g, one = 0, two = 0;
  const process = (input) => {
    const band = (one + g * (input - two)) / (1 + g * (g + 1 / q));
    const low = two + g * band;
    one = 2 * band - one;
    two = 2 * low - two;
    return type === 'low' ? low : type === 'band' ? band / q : input - band / q - low;
  };
  process.tune = (frequency) => { g = Math.tan((Math.PI * frequency) / SAMPLE_RATE); };
  process.tune(cutoff);
  return process;
}
const lowpass = (cutoff, q) => filter('low', cutoff, q);
const highpass = (cutoff, q) => filter('high', cutoff, q);
const bandpass = (cutoff, q) => filter('band', cutoff, q);

/** Four-pole ladder filter with a saturating input: the round tone of early synthesizers. */
function ladder(resonance) {
  const s = [0, 0, 0, 0];
  return (input, cutoff) => {
    const g = Math.tan((Math.PI * cutoff) / SAMPLE_RATE);
    const G = g / (1 + g);
    const feedback = (((s[0] * G + s[1]) * G + s[2]) * G + s[3]) / (1 + g);
    let x = Math.tanh((input * (1 + resonance / 2) - resonance * feedback) / (1 + resonance * G ** 4));
    for (let i = 0; i < 4; i++) {
      const v = (x - s[i]) * G;
      x = v + s[i];
      s[i] = x + v;
    }
    return x;
  };
}

/** Second-order section from its coefficients. */
function section(b0, b1, b2, a0, a1, a2) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/** Peaking equalizer after R. Bristow-Johnson. */
function peak(frequency, decibels, q) {
  const A = 10 ** (decibels / 40);
  const cos = -2 * Math.cos((TAU * frequency) / SAMPLE_RATE);
  const alpha = Math.sin((TAU * frequency) / SAMPLE_RATE) / (2 * q);
  return section(1 + alpha * A, cos, 1 - alpha * A, 1 + alpha / A, cos, 1 - alpha / A);
}

/** High shelf after R. Bristow-Johnson. */
function shelf(frequency, decibels) {
  const A = 10 ** (decibels / 40);
  const cos = Math.cos((TAU * frequency) / SAMPLE_RATE);
  const root = Math.sqrt(2 * A) * Math.sin((TAU * frequency) / SAMPLE_RATE);
  const up = A + 1 + (A - 1) * cos;
  const down = A + 1 - (A - 1) * cos;
  return section(A * (up + root), -2 * A * (A - 1 + (A + 1) * cos), A * (up - root), down + root, 2 * (A - 1 - (A + 1) * cos), down - root);
}

/** Several processors one after the other. */
const chain = (...processors) => (x) => processors.reduce((value, process) => process(value), x);

/** Fast Fourier transform in place, for lengths that are a power of two. */
function fourier(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const [r, m] = [re[i], im[i]];
      re[i] = re[j]; im[i] = im[j];
      re[j] = r; im[j] = m;
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2;
    const cos = Float64Array.from({ length: half }, (_, k) => Math.cos((TAU * k) / size));
    const sin = Float64Array.from({ length: half }, (_, k) => -Math.sin((TAU * k) / size));
    for (let from = 0; from < n; from += size) {
      for (let k = 0; k < half; k++) {
        const a = from + k;
        const b = a + half;
        const r = re[b] * cos[k] - im[b] * sin[k];
        const m = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - r; im[b] = im[a] - m;
        re[a] += r; im[a] += m;
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------- Instruments

const noise = (random) => random() * 2 - 1;
const attack = (t, seconds) => 1 - Math.exp(-t / seconds);
const decay = (t, seconds) => Math.exp(-t / seconds);

/** Adds decaying sine waves, { frequency, level, ring, phase }: the modes of struck wood, metal and strings. */
function addModes(out, modes) {
  for (const { frequency, level, ring, phase = 0 } of modes) {
    const w = (TAU * frequency) / SAMPLE_RATE;
    const r = Math.exp(-1 / (ring * SAMPLE_RATE));
    let y1 = (level * Math.sin(phase - w)) / r;
    let y2 = (level * Math.sin(phase - 2 * w)) / (r * r);
    for (let n = 0; n < out.length; n++) {
      const y = 2 * r * Math.cos(w) * y1 - r * r * y2;
      out[n] += y;
      y2 = y1; y1 = y;
    }
  }
  return out;
}

/** Bass drum: a sine that falls to F1, a felt beater and a little saturation. */
function kick(velocity, random) {
  const beater = chain(bandpass(1900, 0.6), lowpass(6000));
  let phase = 0;
  return render(0.6, (t) => {
    phase += (43.65 + 84 * decay(t, 0.04) + 240 * velocity * decay(t, 0.005)) / SAMPLE_RATE;
    const body = Math.sin(TAU * phase) * attack(t, 0.0009) * (0.55 * decay(t, 0.045) + 0.62 * decay(t, 0.12)) * Math.min(1, (0.6 - t) / 0.1);
    const click = beater(noise(random)) * attack(t, 0.0004) * decay(t, 0.0045) * 0.75 * velocity;
    return (Math.tanh(1.6 * (body * (0.55 + 0.45 * velocity) + click)) / Math.tanh(1.6)) * velocity ** 1.3;
  });
}

// Frequency, level and ring of a stick laid across the rim, tuned to notes that most of the chords share.
const wood = [[415.3, 0.5, 0.014], [523.3, 0.35, 0.02], [830.6, 1, 0.017], [1244.5, 0.4, 0.01], [1733, 0.8, 0.011], [2510, 0.35, 0.006], [3390, 0.2, 0.004]];

function rim(velocity, random) {
  const modes = wood.map(([frequency, level, ring]) => ({ frequency: frequency * (1 + 0.003 * noise(random)), level: level * (0.5 + 0.11 * random()), ring }));
  const tone = addModes(new Float64Array(samples(0.2)), modes);
  const stick = bandpass(3200, 0.6);
  return render(0.2, (t, n) => (tone[n] * attack(t, 0.0005) + stick(noise(random)) * 0.5 * decay(t, 0.0018)) * velocity);
}

// The higher modes of a drumhead. The two lowest, Ab3 and F4, bend with the stroke and are calculated there.
const skin = [[468, 0.2, 0.026], [553, 0.15, 0.021], [742, 0.12, 0.015], [968, 0.08, 0.011]];

/** Snare drum: the head, and the wires, which stay darker on soft strokes. */
function snare(velocity, random) {
  const wires = chain(highpass(1300), lowpass(4500 + 6500 * velocity, 0.6), peak(3000, -1.5, 0.8));
  const upper = addModes(new Float64Array(samples(0.45)), skin.map(([frequency, level, ring]) => ({ frequency, level: level * (0.8 + 0.4 * random()), ring })));
  let low = 0;
  let high = 0;
  return render(0.45, (t, n) => {
    const bend = 1 + 0.09 * decay(t, 0.012);
    low += (207.65 * bend) / SAMPLE_RATE;
    high += (349.2 * bend) / SAMPLE_RATE;
    const head = 0.62 * Math.sin(TAU * low) * decay(t, 0.055) + 0.42 * Math.sin(TAU * high) * decay(t, 0.036) + upper[n];
    const rattle = wires(noise(random)) * (0.9 * decay(t, 0.012) + 0.75 * decay(t, 0.04 + 0.045 * velocity));
    const sum = (head * (0.5 + 0.5 * velocity) + rattle * (0.55 + 0.45 * velocity)) * attack(t, 0.0006);
    return Math.tanh(1.2 * velocity * sum) * Math.min(1, (0.45 - t) / 0.05);
  });
}

// The modes of the one pair of cymbals this kit has, strongest around 9.5 kHz.
const metal = (() => {
  const random = randomizer(808);
  return Array.from({ length: 96 }, (_, i) => {
    const frequency = 1400 * (18500 / 1400) ** ((i + random()) / 96);
    return { frequency, level: factor(-7 * Math.log2(frequency / 9500) ** 2 + 6 * noise(random)) };
  });
})();

/** Hi-hat: a dense cluster of metal modes and noise, darker on soft strokes. `ring` tells how far it is open, in seconds. */
function hat(velocity, ring, random) {
  const seconds = Math.min(0.9, ring * 7 + 0.02);
  const tone = addModes(new Float64Array(samples(seconds)), metal.map(({ frequency, level }) => ({
    frequency, phase: TAU * random(), ring: ring * (9000 / frequency) ** 0.4 * (0.75 + 0.5 * random()),
    level: level * factor(-6 * (1 - velocity) * Math.max(0, Math.log2(frequency / 6000))) * (0.056 + 0.048 * random()),
  })));
  const air = chain(highpass(6200), highpass(4800), lowpass(10500 + 8000 * velocity));
  return render(seconds, (t, n) => {
    const hiss = air(noise(random)) * (0.55 * decay(t, ring * 0.35) + 0.4 * decay(t, ring));
    return (tone[n] + hiss) * attack(t, 0.0003) * Math.min(1, (seconds - t) / 0.006) * velocity;
  });
}

/** Soft cymbal: bands of noise, of which the bright ones bloom later and fade sooner, and the modes of the metal. */
function cymbal(random) {
  const bands = [[900, 0.06, 0.002, 0.55], [2100, 0.1, 0.004, 0.75], [4300, 0.21, 0.008, 0.7], [7600, 0.4, 0.012, 0.55], [12000, 0.5, 0.016, 0.36]]
    .map(([frequency, level, rise, fall]) => ({ band: chain(bandpass(frequency, 0.9), highpass(500)), level, rise, fall }));
  const shimmer = addModes(new Float64Array(samples(2.6)), metal.map(({ frequency, level }) => ({
    frequency, level: level * 0.02, phase: TAU * random(), ring: 0.7 * (6000 / frequency) ** 0.5 * (0.6 + 0.8 * random()),
  })));
  return render(2.6, (t, n) => {
    const hiss = noise(random);
    const wash = bands.reduce((sum, { band, level, rise, fall }) => sum + band(hiss) * level * attack(t, rise) * decay(t, fall), 0);
    return (wash + shimmer[n] * attack(t, 0.01)) * Math.min(1, (2.6 - t) / 0.4);
  });
}

/** Shaker: many small grains, thrown forwards and backwards. */
function shaker(velocity, forwards, random) {
  const shell = chain(highpass(5200), peak(forwards ? 8200 : 9800, 7, 1.4), lowpass(15500));
  const [rise, fall] = forwards ? [0.016, 0.026] : [0.024, 0.021];
  return render(0.16, (t) => {
    const grain = random() < 0.22 ? 2 * noise(random) : 0;
    const energy = t < rise ? Math.sin((Math.PI / 2) * (t / rise)) ** 2 : decay(t - rise, fall);
    return shell(grain) * energy * velocity * Math.min(1, (0.16 - t) / 0.02);
  });
}

/** Electric piano: a struck tine swings past a pickup, whose uneven field adds more harmonics the harder the stroke is. */
function electricPiano(key, velocity, seconds, random) {
  // Every key sits differently in front of its pickup, as on a real instrument.
  const offset = 0.27 + 0.13 * randomizer(key * 7919)();
  const frequency = hertz(key) * 2 ** ((1.5 * noise(random)) / 1200);
  const beating = frequency * (1.0004 + 0.0006 * random());
  const swing = 0.18 + 0.5 * velocity ** 1.3;
  const ring = 1.7 * 2 ** (-(key - 60) / 20);
  // The bell of the attack: the next two modes of a bar that is clamped at one end
  const bells = [[6.27, 0.016, 0.17], [17.55, 0.0026, 0.035]].map(([ratio, level, fall]) => ({ frequency: frequency * ratio, level: level * velocity, fall }))
    .filter((bell) => bell.frequency < 12000);
  const field = (distance) => 1 / (1 + (distance - offset) ** 2);
  let before = field(0);
  return render(seconds + 0.4, (t) => {
    let tine = swing * (0.62 * decay(t, ring) + 0.38 * decay(t, ring * 0.17)) * (0.88 * Math.sin(TAU * frequency * t) + 0.12 * Math.sin(TAU * beating * t));
    for (const bell of bells) tine += bell.level * decay(t, bell.fall) * Math.sin(TAU * bell.frequency * t);
    // The pickup hears how fast the field changes.
    const now = field(tine);
    const voltage = ((now - before) * SAMPLE_RATE) / (TAU * frequency);
    before = now;
    const damper = t < seconds ? 1 : decay(t - seconds, 0.06) * Math.min(1, (seconds + 0.4 - t) / 0.02);
    return voltage * (1.2 + 1.2 * velocity) * attack(t, 0.0021 - 0.001 * velocity) ** 2 * damper;
  });
}

/** Plucked string: harmonics of a string picked at a fifth of its length; the high ones fade first. */
function pluck(key, velocity, random) {
  const modes = [];
  for (let k = 1; k <= 24 && k * hertz(key) < 11000; k++) {
    modes.push({
      frequency: k * hertz(key) * Math.sqrt(1 + 0.00012 * k * k), ring: 0.42 / (1 + (k / 3.2) ** 1.6),
      level: (Math.sin(Math.PI * k * 0.21) / k ** 1.15) * Math.exp(-k * (0.16 - 0.09 * velocity)),
    });
  }
  const tone = addModes(new Float64Array(samples(1.6)), modes);
  const nail = bandpass(2400, 0.8);
  return render(1.6, (t, n) => (tone[n] * attack(t, 0.0007) + nail(noise(random)) * 0.12 * decay(t, 0.003)) * velocity * Math.min(1, (1.6 - t) / 0.1));
}

/** Pad: three detuned saws behind a slowly opening filter; each side of the picture gets its own. */
function pad(key, velocity, seconds, random) {
  const frequency = hertz(key);
  const voices = [-7, 1, 8].map((cents) => ({ phase: random(), step: (frequency * 2 ** ((cents + 1.5 * noise(random)) / 1200)) / SAMPLE_RATE }));
  const tone = lowpass(650, 0.6);
  return render(seconds + 1.1, (t, n) => {
    if (n % 32 === 0) tone.tune(650 + 900 * velocity * Math.min(1, t / 2.5));
    let sum = 0;
    for (const voice of voices) { voice.phase += voice.step; sum += saw(voice.phase, frequency * 1.02); }
    const swell = Math.min(1, t / 0.55) * clamp(1 - (t - seconds) / 1.1, 0, 1);
    return tone(sum / 3) * Math.sin((Math.PI / 2) * swell) ** 2 * velocity;
  });
}

/**
 * Plays a line of single notes around the whole loop. `voice` gets the pitch in hertz, the level and velocity of the
 * note, the seconds since it was struck, how far a held note has bloomed (0 to 1), and whether it starts from silence.
 */
function monophonic(line, { rise, release, glide }, voice) {
  const notes = notesOf(line);
  const speed = (seconds) => attack(1 / SAMPLE_RATE, seconds);
  const [up, down, slide, open, close, soft] = [rise, release, glide, 0.16, 0.03, 0.012].map(speed);
  const out = new Float64Array(LENGTH);
  let level = 0, velocity = 0, bloom = 0, pitch = notes.at(-1).keys[0], struck = 0, changed = 0;
  // The first of two rounds only brings the voice into the state in which the loop ends.
  for (let round = 0; round < 2; round++) {
    let index = notes.length - 1;
    for (let n = 0; n < LENGTH; n++) {
      let fresh = false;
      if (n === notes[(index + 1) % notes.length].start) {
        index = (index + 1) % notes.length;
        changed = n;
        if (!notes[index].tied) { struck = n; pitch = notes[index].keys[0]; fresh = level < 0.002; }
      }
      const note = notes[index];
      const next = notes[(index + 1) % notes.length];
      const since = (moment) => (n - moment + LENGTH) % LENGTH;
      const held = since(note.start) < (next.tied ? (next.start - note.start + LENGTH) % LENGTH : note.length);
      level += held ? (1 - level) * up : -level * down;
      velocity = fresh ? note.velocity : velocity + (note.velocity - velocity) * soft;
      bloom += since(changed) > samples(0.18) ? (1 - bloom) * open : -bloom * close;
      pitch += (note.keys[0] - pitch) * slide;
      out[n] = voice({ frequency: hertz(pitch), level, velocity, bloom, fresh, t: since(struck) / SAMPLE_RATE }, n);
    }
  }
  return out;
}

/** Bass: a round fundamental, and a sawtooth through a ladder filter that draws its outline. */
function bass() {
  const tone = ladder(0.6);
  // A laptop plays nothing of this line but its third to tenth harmonic.
  const outline = chain(highpass(70), peak(260, 5, 0.5));
  const cover = lowpass(2600);
  let phase = 0;
  return monophonic(bassLine, { rise: 0.004, release: 0.045, glide: 0.028 }, ({ frequency, level, velocity, fresh, t }) => {
    // One phase for both: detuned oscillators would cancel the low harmonics of some notes.
    phase = (fresh ? 0 : phase) + (frequency * (1 + 0.35 * decay(t, 0.008))) / SAMPLE_RATE;
    const cutoff = 190 + 1.2 * frequency + 70 * velocity + (240 + 760 * velocity) * decay(t, 0.13);
    const wave = 0.5 * Math.sin(TAU * phase) + 1.05 * outline(tone(0.95 * saw(phase, frequency * 1.4), cutoff));
    return cover(Math.tanh(0.9 * wave) * level * (0.45 + 0.55 * velocity));
  });
}

/** Lead: a soft synthesizer that swells on held notes; its vibrato sets in late. */
function lead(random) {
  const tone = ladder(0.6);
  const breath = chain(bandpass(2600, 0.7), lowpass(6500));
  let one = 0;
  let two = 0;
  return monophonic(leadLine, { rise: 0.026, release: 0.16, glide: 0.026 }, ({ frequency, level, velocity, bloom, fresh, t }, n) => {
    if (fresh) { one = 0; two = 0.25; }
    // Every slow movement makes whole turns around the loop.
    const turn = (TAU * n) / LENGTH;
    const vibrato = 1 + 0.0072 * bloom * Math.sin(163 * turn + 0.6 * Math.sin(7 * turn));
    const drift = 0.0009 * Math.sin(5 * turn) + 0.0007 * Math.sin(13 * turn + 1);
    const pitch = (frequency * vibrato * (1 - 0.02 * decay(t, 0.04))) / SAMPLE_RATE;
    one += pitch * (1 + drift);
    two += pitch * 1.0045 * (1 - drift);
    const highest = frequency * 1.05;
    const pulse = saw(one, highest) - saw(one + 0.4 + 0.07 * Math.sin(23 * turn), highest);
    const wave = 0.43 * pulse + 0.25 * saw(two, highest) + 0.15 * Math.sin(TAU * one);
    const swell = 0.74 + 0.26 * bloom;
    const air = breath(noise(random)) * (0.02 + 0.03 * decay(t, 0.09));
    return (tone(wave, 560 + frequency * (1.5 + 2.7 * velocity * swell * level)) + air) * level * swell * (0.25 + 0.75 * velocity);
  });
}

// ------------------------------------------------------------------------------------------------- The players

// Each one plays into its own track. Panning, small delays and uneven strokes belong to the performance.
const players = {
  kick(track, random) {
    for (const { start, velocity } of strokesOf(drums.kick, random, { loose: 1 })) track.add(kick(velocity, random), start);
  },
  rim(track, random) {
    for (const { start, velocity } of strokesOf(drums.rim, random, { late: 5, loose: 2 })) track.add(rim(velocity, random), start, 1, -0.12);
  },
  snare(track, random) {
    for (const { start, velocity } of strokesOf(drums.snare, random, { late: 6, loose: 3 })) track.add(snare(velocity, random), start, 1, 0.05);
  },
  hat(track, random) {
    for (const { start, velocity } of strokesOf(drums.hat, random, { late: 1, loose: 4 })) {
      track.add(hat(velocity ** 1.3, 0.014 + 0.018 * velocity * (0.6 + 0.8 * random()), random), start, 1, 0.36);
    }
    for (const { start, velocity, bar } of strokesOf(drums.open, random, { late: 1, loose: 3 })) {
      track.add(hat(velocity ** 1.3, bar < 8 ? 0.11 : 0.055, random), start, 1, 0.36);
    }
  },
  // Opens every section; the same sound backwards leads there.
  cymbal(track, random) {
    for (const [bar, level] of [[0, 0.45], [4, 0.8], [8, 1]]) {
      for (const pan of [-0.7, 0.7]) {
        const crash = cymbal(random);
        const swell = crash.slice(0, samples(1.1)).reverse().map((v, n, { length }) => v * (n / length) ** 1.5);
        track.add(crash, position(bar, 0), level, pan);
        track.add(swell, position(bar, 0) - swell.length, level * 0.4, -pan);
      }
    }
  },
  shaker(track, random) {
    for (const { start, velocity, step } of strokesOf(drums.shaker, random, { late: -9, loose: 5 })) track.add(shaker(velocity, step % 2 === 0, random), start, 1, -0.5);
  },
  bass(track) {
    track.add(bass(), 0);
  },
  // Chords are rolled by a few milliseconds, the outer voices are louder, low keys sit on the left.
  piano(track, random) {
    for (const { start, length, velocity, keys } of notesOf(pianoPart)) {
      keys.forEach((key, i) => {
        const accent = i === keys.length - 1 ? 1.1 : i === 0 ? 0.95 : 0.82;
        const sound = electricPiano(key, Math.min(1, velocity * accent * (0.92 + 0.16 * random())), length / SAMPLE_RATE, random);
        track.add(sound, start + samples(0.004 + 0.005 * i + 0.003 * random()), 0.25, clamp((key - 60) / 26, -0.4, 0.4));
      });
    }
  },
  pluck(track, random) {
    notesOf(pluckLine).forEach(({ start, velocity, keys }, i) => {
      track.add(pluck(keys[0], velocity, random), start + samples(0.004 * random()), 0.6, (i % 2 ? 0.5 : -0.5) + 0.1 * noise(random));
    });
  },
  lead(track, random) {
    track.add(lead(random), 0);
  },
  pad(track, random) {
    for (const { start, length, velocity, keys } of notesOf(padPart)) {
      for (const key of keys) for (const side of [-1, 1]) track.add(pad(key, velocity, length / SAMPLE_RATE, random), start - samples(0.12), 0.18, side);
    }
  },
};

// ----------------------------------------------------------------------------------------------------- Effects

/** Chorus: each side also hears two slowly moving copies. The movements make whole turns around the loop. */
function chorus(loop, { wet, turns, depth = 0.0019 }) {
  const read = (input, at) => {
    const i = Math.floor(at);
    const sample = (n) => input[(n + LENGTH) % LENGTH];
    return cubic(sample(i - 1), sample(i), sample(i + 1), sample(i + 2), at - i);
  };
  const side = (own, other, offset) => own.map((dry, n) => {
    const delay = (cycles, phase) => (0.0085 + depth * Math.sin(TAU * ((cycles * n) / LENGTH + phase + offset))) * SAMPLE_RATE;
    return dry + (wet / 2) * (read(own, n - delay(turns[0], 0)) + read(other, n - delay(turns[1], 0.3) - samples(0.0031)));
  });
  return new Loop(side(loop.left, loop.right, 0), side(loop.right, loop.left, 0.5));
}

/** The amplifier of the electric piano: the curve of a tube, and a tremolo that wanders between the sides. */
function suitcase(loop, { drive, bias, tremolo, turns }) {
  const tube = (v) => (Math.tanh(v * drive + bias) - Math.tanh(bias)) / (drive * (1 - Math.tanh(bias) ** 2));
  const swing = (n) => tremolo * Math.sin((TAU * turns * n) / LENGTH);
  return new Loop(loop.left.map((v, n) => tube(v) * (1 + swing(n))), loop.right.map((v, n) => tube(v) * (1 - swing(n))));
}

/** Echoes a dotted eighth apart that change sides and lose bass and treble each time. */
function pingPong(loop, feedback) {
  const time = 3 * STEP;
  const lines = [new Float64Array(time), new Float64Array(time)];
  const tones = lines.map(() => chain(highpass(380), lowpass(3600)));
  const out = new Loop();
  for (let n = 0; n < 2 * LENGTH; n++) {
    const at = n % LENGTH;
    const [left, right] = [lines[0][n % time], lines[1][n % time]];
    out.left[at] = left;
    out.right[at] = right;
    lines[0][n % time] = tones[0]((loop.left[at] + loop.right[at]) / 2 + right * feedback);
    lines[1][n % time] = tones[1](left);
  }
  return out;
}

/**
 * The echo of a room that never existed, one impulse response per side: noise that builds up quickly and whose
 * frequencies fade at their own pace. `decays` gives the seconds to -60 dB by frequency.
 */
function room({ decays, build, delay, seed }) {
  const size = 2 ** 18;
  const bands = Object.entries(decays).map(([frequency, seconds]) => ({ center: Math.log2(Number(frequency)), seconds }));
  return [0, 1].map((side) => {
    const random = randomizer(seed + side);
    const re = Float64Array.from({ length: size }, () => random() + random() + random() - 1.5);
    const im = new Float64Array(size);
    fourier(re, im);
    const out = new Float64Array(size);
    bands.forEach(({ center, seconds }, b) => {
      // Neighbouring bands blend into each other; the outer ones reach to the ends of the spectrum.
      const share = (k) => {
        const distance = Math.log2((k * SAMPLE_RATE) / size) - center;
        const neighbour = bands[distance < 0 ? b - 1 : b + 1];
        return neighbour ? Math.max(0, 1 - distance / (neighbour.center - center)) : 1;
      };
      const r = new Float64Array(size);
      const i = new Float64Array(size);
      for (let k = 1; k < size / 2; k++) { r[k] = re[k] * share(k); i[k] = -im[k] * share(k); }
      fourier(r, i);
      for (let n = samples(delay); n < size; n++) {
        const t = n / SAMPLE_RATE - delay;
        out[n] += r[n - samples(delay)] * 10 ** ((-3 * t) / seconds) * attack(t, build);
      }
    });
    const energy = Math.sqrt(out.reduce((sum, v) => sum + v * v, 0));
    return out.map((v) => v / energy);
  });
}

/** Lets a loop sound in a room (fast convolution); the end of the reverberation is folded back to the start. */
function reverb(loop, response) {
  const size = 2 ** 21;
  const [xr, xi, hr, hi] = [loop.left, loop.right, ...response].map((input) => { const padded = new Float64Array(size); padded.set(input); return padded; });
  fourier(xr, xi);
  fourier(hr, hi);
  // Left and right share one complex transform: take their spectra apart, multiply, join them again.
  const parts = (r, i, k, m) => [(r[k] + r[m]) / 2, (i[k] - i[m]) / 2, (i[k] + i[m]) / 2, (r[m] - r[k]) / 2];
  const yr = new Float64Array(size);
  const yi = new Float64Array(size);
  for (let k = 0; k < size; k++) {
    const m = (size - k) % size;
    const [ar, ai, br, bi] = parts(xr, xi, k, m);
    const [cr, ci, dr, di] = parts(hr, hi, k, m);
    yr[k] = ar * cr - ai * ci - (br * di + bi * dr);
    yi[k] = -(ar * ci + ai * cr + (br * dr - bi * di));
  }
  fourier(yr, yi);
  const out = new Loop();
  for (let n = 0; n < size; n++) {
    out.left[n % LENGTH] += yr[n] / size;
    out.right[n % LENGTH] -= yi[n] / size;
  }
  return out;
}

/** A level curve that makes room for every kick: down by `depth` dB just before it, back after `release` seconds. */
function ducking(depth, release) {
  const curve = new Float64Array(LENGTH);
  const [before, after] = [samples(0.006), samples(release)];
  // Always 0.5 instead of random numbers: the strokes as they are written
  for (const { start, velocity } of strokesOf(drums.kick, () => 0.5)) {
    for (let i = -before; i < after; i++) {
      const n = (start + i + LENGTH) % LENGTH;
      curve[n] = Math.max(curve[n], (0.5 + 0.5 * Math.cos((Math.PI * i) / (i < 0 ? before : after))) * velocity);
    }
  }
  return curve.map((v) => factor(-depth * v));
}

// Weights of a windowed sinc for the three places between two samples, and for the sample itself.
const FINE = 4;
const REACH = 16;
const sinc = Array.from({ length: FINE }, (_, place) => Float64Array.from({ length: 2 * REACH }, (__, i) => {
  const x = i - REACH + 1 - place / FINE;
  if (x === 0) return 1;
  if (Math.abs(x) >= REACH) return 0;
  return (Math.sin(Math.PI * x) / (Math.PI * x)) * (0.42 + 0.5 * Math.cos((Math.PI * x) / REACH) + 0.08 * Math.cos((TAU * x) / REACH));
}));

/** The circle cut open: a copy with some samples of the other end on both sides. */
function unrolled(input, margin) {
  const out = new Float64Array(input.length + 2 * margin);
  out.set(input.subarray(-margin));
  out.set(input, margin);
  out.set(input.subarray(0, margin), margin + input.length);
  return out;
}

/** Four times as many samples. */
function oversample(input) {
  const source = unrolled(input, REACH);
  const out = new Float64Array(input.length * FINE);
  for (let place = 0; place < FINE; place++) {
    const weights = sinc[place];
    for (let n = 0; n < input.length; n++) {
      let sum = 0;
      for (let i = 0; i < weights.length; i++) sum += weights[i] * source[n + i + 1];
      out[n * FINE + place] = sum;
    }
  }
  return out;
}

/** Back to a quarter of the samples; the same weights keep out what no longer fits. */
function undersample(input) {
  const source = unrolled(input, REACH * FINE);
  const out = new Float64Array(input.length / FINE);
  for (let place = 0; place < FINE; place++) {
    const weights = sinc[place];
    for (let n = 0; n < out.length; n++) {
      let sum = 0;
      for (let i = 0; i < weights.length; i++) sum += weights[i] * source[(n + i + 1) * FINE - place];
      out[n] += sum / FINE;
    }
  }
  return out;
}

const highest = (channels) => channels.reduce((top, channel) => channel.reduce((max, v) => Math.max(max, Math.abs(v)), top), 0);

/** The highest level between the samples, in dBTP. */
const truePeak = (loop) => 20 * Math.log10(highest([oversample(loop.left), oversample(loop.right)]));

/** Rounds the peaks like tape, at 192 kHz so that nothing aliases. A `drive` of 1 takes 2.4 dB off the highest one. */
function saturate(loop, drive) {
  const channels = [oversample(loop.left), oversample(loop.right)];
  const scale = highest(channels) / drive;
  return new Loop(...channels.map((channel) => undersample(channel.map((v) => Math.tanh(v / scale) * scale))));
}

/** A slow, gentle compressor for both sides together. It does not listen to the bass. */
function compress(loop, { threshold, ratio, rise, release }) {
  const speed = (seconds) => attack(1 / SAMPLE_RATE, seconds);
  const [average, up, down] = [0.01, rise, release].map(speed);
  const ears = [highpass(90), highpass(90)];
  const out = new Loop();
  let power = 0;
  let reduction = 0;
  for (let n = 0; n < 2 * LENGTH; n++) {
    const at = n % LENGTH;
    power += ((ears[0](loop.left[at]) ** 2 + ears[1](loop.right[at]) ** 2) / 2 - power) * average;
    // Between 4 dB below and 4 dB above the threshold it sets in gradually.
    const over = 10 * Math.log10(power + 1e-12) - threshold;
    const wanted = (over > 4 ? over : Math.max(0, over + 4) ** 2 / 16) * (1 - 1 / ratio);
    reduction += (wanted - reduction) * (wanted > reduction ? up : down);
    out.left[at] = loop.left[at] * factor(-reduction);
    out.right[at] = loop.right[at] * factor(-reduction);
  }
  return out;
}

// --------------------------------------------------------------------------------------------- Mix and master

// The mixing desk: the level of every track and what it sends to the echo and into the two rooms, in dB.
const desk = {
  kick: { level: -10.2 },
  rim: { level: -11, small: -6, large: -17 },
  snare: { level: -10.5, small: -7, large: -19 },
  hat: { level: -17.5, small: -13 },
  cymbal: { level: -26, large: -14 },
  shaker: { level: -22, small: -13 },
  bass: { level: -14.8 },
  piano: { level: -4.2, large: -17 },
  pluck: { level: -16, echo: -4.5, large: -8 },
  lead: { level: -13.2, echo: -9.5, large: -13 },
  pad: { level: -14, large: -11 },
};

/** Tone, width and room for the kick, track by track. */
function treat({ bass: low, piano, pluck: string, lead: melody, pad: chords, ...rest }) {
  const gently = ducking(2.5, 0.26);
  const amplified = suitcase(piano, { drive: 1.1, bias: 0.3, tremolo: 0.18, turns: 117 }).through(() => chain(highpass(105), peak(280, -2.5, 0.9), shelf(1800, 7)));
  return {
    ...rest,
    bass: low.shaped(ducking(7, 0.2)),
    piano: chorus(amplified, { wet: 0.5, turns: [16, 25] }).shaped(gently),
    pluck: string.through(() => chain(highpass(240), shelf(2000, 3))),
    lead: chorus(melody.through(() => chain(highpass(230), peak(800, -3.5, 0.6), shelf(2200, 3))), { wet: 0.3, turns: [19, 28] }),
    pad: chorus(chords.through(() => highpass(210)), { wet: 0.5, turns: [11, 17], depth: 0.0026 }).shaped(gently),
  };
}

/** Everything that is heard, by name. */
function mixDown(tracks) {
  const parts = Object.fromEntries(Object.entries(tracks).map(([name, track]) => [name, new Loop().mix(track, factor(desk[name].level))]));
  const bus = (send) => {
    const sum = new Loop();
    for (const [name, part] of Object.entries(parts)) if (desk[name][send] !== undefined) sum.mix(part, factor(desk[name][send]));
    return sum;
  };

  const small = room({ decays: { 250: 0.32, 1000: 0.36, 4000: 0.3, 12000: 0.18 }, build: 0.0015, delay: 0.003, seed: 100 });
  const large = room({ decays: { 250: 2.1, 500: 2.1, 1000: 1.9, 2000: 1.6, 4000: 1.2, 8000: 0.8, 16000: 0.5 }, build: 0.014, delay: 0.024, seed: 200 });
  const echo = pingPong(bus('echo'), 0.42);
  const rooms = {
    echo,
    small: reverb(bus('small').through(() => highpass(260)), small),
    large: reverb(bus('large').mix(echo, factor(-8)).through(() => chain(highpass(260), peak(600, -3, 0.7))), large),
  };

  // Kick, rim and snare share one bus that rounds the peaks they make together.
  const { kick: low, rim: click, snare: backbeat, ...others } = parts;
  return { drums: saturate(new Loop().mix(low).mix(click).mix(backbeat), 1.5), ...others, ...rooms };
}

function master(parts) {
  const sum = Object.values(parts).reduce((all, part) => all.mix(part), new Loop());
  // Nothing below 20 Hz, and the same on both sides below 130 Hz
  const middle = around(sum.left.map((v, n) => (v + sum.right[n]) / 2), highpass(20));
  const side = around(sum.left.map((v, n) => (v - sum.right[n]) / 2), chain(highpass(130), highpass(130)));
  const joined = new Loop(middle.map((v, n) => v + side[n]), middle.map((v, n) => v - side[n]));

  const balanced = joined.through(() => chain(peak(480, -1.2, 0.6), peak(3600, 1.8, 0.6)));
  const dense = saturate(compress(balanced, { threshold: -20, ratio: 2, rise: 0.025, release: 0.16 }), 1.25);
  return new Loop().mix(dense, factor(TRUE_PEAK - truePeak(dense)));
}

// ------------------------------------------------------------------------------------------------------ Output

/** 24-bit stereo WAV. */
async function writeWav(file, { left, right }) {
  const size = LENGTH * 6;
  const data = Buffer.alloc(44 + size);
  data.write('RIFF    WAVEfmt ', 'latin1');
  data.writeUInt32LE(36 + size, 4);
  data.writeUInt32LE(16, 16); // length of the format: PCM, 2 channels, rate, bytes per second, bytes per frame, bits
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(2, 22);
  data.writeUInt32LE(SAMPLE_RATE, 24);
  data.writeUInt32LE(SAMPLE_RATE * 6, 28);
  data.writeUInt16LE(6, 32);
  data.writeUInt16LE(24, 34);
  data.write('data', 36, 'latin1');
  data.writeUInt32LE(size, 40);
  for (let n = 0; n < LENGTH; n++) {
    data.writeIntLE(Math.round(clamp(left[n], -1, 1) * 8388607), 44 + n * 6, 3);
    data.writeIntLE(Math.round(clamp(right[n], -1, 1) * 8388607), 47 + n * 6, 3);
  }
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, data);
}

/**
 * The ffmpeg command for the published file, made for a loop without a gap. The encoder hears the loop with its own
 * surroundings, 2048 samples before and 4096 after it, and the surplus packets are dropped. What remains is an
 * ordinary file, one priming packet that its edit list skips and 1440 packets of music, but the seam is coded like
 * any other place, and decoders return exactly the samples of the loop.
 *
 * aac_mf is the encoder of Windows, by measurement the better one for this piece. Elsewhere ffmpeg's own does it, with
 * -c:a aac -aac_pns 0 and drop='lt(n,2)+gt(n,1442)', because its packets start one later. The peak shifts a little with
 * every encoding: after any change, measure the decoded file and adjust TRUE_PEAK.
 */
const encoding = (wav) => [
  `ffmpeg -y -stream_loop 2 -i "${wav}"`,
  `-af "atrim=start_sample=${LENGTH - 2048}:end_sample=${2 * LENGTH + 4096},asetpts=PTS-STARTPTS" -c:a aac_mf -b:a 160k`,
  `-bsf:a "noise=drop='lt(n,1)+gt(n,${LENGTH / 1024 + 1})',setts=ts=TS-2048:duration=1024"`,
  `-movie_timescale ${SAMPLE_RATE} -map_metadata -1 "${path.join(src, 'files/demo.m4a')}"`,
].join(' ');

const options = process.argv.slice(2);
const at = options.indexOf('--stems');
const folder = at < 0 ? null : options.splice(at, 2)[1];
const file = path.resolve(options[0] ?? path.join(cache, 'demo-track.wav'));

const tracks = Object.fromEntries(Object.entries(players).map(([name, play], i) => {
  const track = new Loop();
  play(track, randomizer(i + 1));
  return [name, track];
}));
const parts = mixDown(treat(tracks));
const finished = master(parts);
await writeWav(file, finished);
if (folder) for (const [name, part] of Object.entries(parts)) await writeWav(path.join(folder, `${name}.wav`), part);
console.log(`${BARS} bars, ${(15 * SAMPLE_RATE) / STEP} BPM, ${LENGTH / SAMPLE_RATE} s, ${truePeak(finished).toFixed(2)} dBTP\n\n${encoding(file)}`);
