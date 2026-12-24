import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EqualizerDesign, frequencies, presets, truePeak } from '../src/scripts/sound/equalizer.js';

const design = new EqualizerDesign(48000);

test('there are the 17 presets of the app with ten bands each', () => {
  assert.equal(Object.keys(presets).length, 17);
  for (const [name, gains] of Object.entries(presets)) {
    assert.equal(gains.length, 10, name);
    assert.ok(gains.every((gain) => Math.abs(gain) <= 12 && Number.isInteger(gain * 2)), name);
  }
});

test('a flat setting changes nothing', () => {
  const filters = design.filters(presets.flat);
  for (const hertz of [20, 440, 1000, 15000]) assert.ok(Math.abs(design.response(filters, hertz)) < 1e-9);
});

test('the response passes near every slider, although the filters overlap', () => {
  for (const [name, gains] of Object.entries(presets)) {
    const filters = design.filters(gains);
    frequencies.forEach((hertz, band) => {
      const error = Math.abs(design.response(filters, hertz) - gains[band]);
      assert.ok(error < 0.8, `${name} at ${hertz} Hz is ${error.toFixed(2)} dB off`);
    });
  }
});

test('the filters are stable', () => {
  for (const gains of Object.values(presets)) {
    for (const { a1, a2 } of design.filters(gains)) assert.ok(Math.abs(a2) < 1 && Math.abs(a1) < 1 + a2);
  }
});

test('the True Peak lies between the samples where the samples miss it', () => {
  // A sine at a quarter of the sample rate, sampled 45 degrees off its crest: samples at -3.01 dB, peak at 0 dB.
  const sine = Float32Array.from({ length: 4096 }, (_, n) => Math.sin((Math.PI / 2) * n + Math.PI / 4));
  assert.ok(Math.abs(truePeak([sine])) < 0.3);
});
