// The equalizer's mathematics, ported from the app (EqualizerCurve.kt, EqualizerSettings.kt).
// Ten peaking filters in series after R. Bristow-Johnson's cookbook. Their gains are solved from the slider
// values, so the combined response passes through the sliders although neighbouring filters overlap.

export const frequencies = [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

/** The app's 17 presets in dB, from 31 Hz to 16 kHz. */
export const presets = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass_boost: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  bass_reducer: [-6, -5, -4, -2, 0, 0, 0, 0, 0, 0],
  treble_boost: [0, 0, 0, 0, 0, 0, 1, 3, 5, 6],
  treble_reducer: [0, 0, 0, 0, 0, 0, -1, -3, -5, -6],
  loudness: [5, 4, 2, 0, -1, -1, 0, 2, 3, 4],
  rock: [4, 3, 2, 0, -1, -1, 1, 3, 4, 4],
  pop: [-1, 0, 2, 3, 3, 2, 0, -1, -1, -1],
  hip_hop: [5, 4, 2, 2, -1, -1, 1, 0, 1, 2],
  electronic: [4, 4, 1, 0, -2, 1, 0, 1, 3, 4],
  rnb: [4, 5, 3, 0, -2, -1, 1, 2, 2, 3],
  jazz: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3],
  classical: [3, 2, 2, 1, -1, -1, 0, 1, 2, 3],
  acoustic: [3, 3, 2, 1, 1, 1, 2, 2, 2, 1],
  piano: [2, 1, 0, 2, 2, 1, 3, 3, 2, 2],
  vocal: [-3, -3, -2, 0, 1, 3, 4, 3, 1, 0],
  small_speakers: [5, 4, 3, 2, 1, 0, -1, -2, -3, -4],
};

const BANDS = frequencies.length;
const NOMINAL_GAIN = 12;
const MAX_FILTER_GAIN = 24;
// A band at or above this share of the sample rate cannot be realised.
const MAX_CENTER = 0.45;

function peaking(shape, gain) {
  const amplitude = 10 ** (gain / 40);
  const a0 = 1 + shape.alpha / amplitude;
  return {
    b0: (1 + shape.alpha * amplitude) / a0, b1: (-2 * shape.cos) / a0, b2: (1 - shape.alpha * amplitude) / a0,
    a1: (-2 * shape.cos) / a0, a2: (1 - shape.alpha / amplitude) / a0,
  };
}

function magnitude({ b0, b1, b2, a1, a2 }, cosW, cos2W) {
  const numerator = b0 * b0 + b1 * b1 + b2 * b2 + 2 * (b0 * b1 + b1 * b2) * cosW + 2 * b0 * b2 * cos2W;
  const denominator = 1 + a1 * a1 + a2 * a2 + 2 * (a1 + a1 * a2) * cosW + 2 * a2 * cos2W;
  return 10 * Math.log10(numerator / denominator);
}

/** Gauss-Jordan elimination with partial pivoting; `right` becomes the solution. */
function solve(matrix, right) {
  const n = matrix.length;
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    [right[column], right[pivot]] = [right[pivot], right[column]];
    for (let row = 0; row < n; row++) {
      if (row === column) continue;
      const factor = matrix[row][column] / matrix[column][column];
      for (let k = column; k < n; k++) matrix[row][k] -= factor * matrix[column][k];
      for (let k = 0; k < right[row].length; k++) right[row][k] -= factor * right[column][k];
    }
  }
  for (let row = 0; row < n; row++) right[row] = right[row].map((value) => value / matrix[row][row]);
  return right;
}

export class EqualizerDesign {
  #shapes;
  #compensation;

  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.#shapes = frequencies.map((hertz) => {
      if (hertz >= MAX_CENTER * sampleRate) return null;
      const w = (2 * Math.PI * hertz) / sampleRate;
      return { cos: Math.cos(w), alpha: Math.sin(w) * Math.sinh(((Math.LN2 / 2) * w) / Math.sin(w)) };
    });
    this.#compensation = this.#solveCompensation();
  }

  /** The filters for the slider values: { frequency, gain, b0, b1, b2, a1, a2 } per band. */
  filters(sliders) {
    return this.#shapes.map((shape, band) => {
      if (!shape) return null;
      const gain = this.#compensation[band].reduce((sum, weight, slider) => sum + weight * sliders[slider], 0);
      const limited = Math.min(MAX_FILTER_GAIN, Math.max(-MAX_FILTER_GAIN, gain));
      return { frequency: frequencies[band], gain: limited, ...peaking(shape, limited) };
    });
  }

  /** Combined response of the filters at a frequency, in dB. */
  response(filters, hertz) {
    const w = (2 * Math.PI * hertz) / this.sampleRate;
    const cosW = Math.cos(w);
    const cos2W = Math.cos(2 * w);
    return filters.reduce((sum, filter) => (filter ? sum + magnitude(filter, cosW, cos2W) : sum), 0);
  }

  // Least squares over the band centres and the points between neighbours.
  #solveCompensation() {
    const bands = [...this.#shapes.keys()].filter((band) => this.#shapes[band]);
    const points = [];
    bands.forEach((band, i) => {
      points.push({ hertz: frequencies[band], weights: { [band]: 1 } });
      const next = bands[i + 1];
      if (next !== undefined) points.push({ hertz: Math.sqrt(frequencies[band] * frequencies[next]), weights: { [band]: 0.5, [next]: 0.5 } });
    });
    const shares = points.map(({ hertz }) => {
      const w = (2 * Math.PI * hertz) / this.sampleRate;
      return bands.map((band) => magnitude(peaking(this.#shapes[band], NOMINAL_GAIN), Math.cos(w), Math.cos(2 * w)) / NOMINAL_GAIN);
    });
    const normal = bands.map((_, i) => bands.map((__, j) => shares.reduce((sum, row) => sum + row[i] * row[j], 0)));
    const right = bands.map((_, i) => Array.from({ length: BANDS }, (__, slider) => shares.reduce((sum, row, p) => sum + row[i] * (points[p].weights[slider] ?? 0), 0)));
    const solution = solve(normal, right);
    return Array.from({ length: BANDS }, (_, band) => (bands.includes(band) ? solution[bands.indexOf(band)] : new Array(BANDS).fill(0)));
  }
}

/** True Peak of samples in dBTP: 4-times oversampling with a windowed sinc, as ITU-R BS.1770 describes it. */
export function truePeak(channels) {
  const factor = 4;
  const half = 8;
  const kernels = Array.from({ length: factor }, (_, phase) => {
    const taps = Array.from({ length: half * 2 }, (__, i) => {
      const x = i - half + 1 - phase / factor;
      const window = 0.5 + 0.5 * Math.cos((Math.PI * x) / half);
      return (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * (Math.abs(x) < half ? window : 0);
    });
    const sum = taps.reduce((a, b) => a + b, 0);
    return taps.map((tap) => tap / sum);
  });
  let peak = 0;
  for (const samples of channels) {
    for (let n = half; n < samples.length - half; n++) {
      // Only neighbourhoods of large samples can hold the maximum.
      if (Math.abs(samples[n]) < peak * 0.5) continue;
      for (const taps of kernels) {
        let value = 0;
        for (let i = 0; i < taps.length; i++) value += taps[i] * samples[n + i - half + 1];
        if (value > peak) peak = value;
        else if (-value > peak) peak = -value;
      }
    }
  }
  return 20 * Math.log10(peak || 1e-9);
}
