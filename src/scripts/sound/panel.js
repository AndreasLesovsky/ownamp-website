// The faceplate of the sound section: ten faders, 17 presets, the response curve and a demo to hear them with.
import { EqualizerDesign, presets, truePeak } from './equalizer.js';

const CURVE_WIDTH = 1000;
const CURVE_HEIGHT = 240;
const RANGE = 15; // dB from the middle of the display to its edge
const LOWEST = 20;
const HIGHEST = 20000;
const TARGET = -1; // dBTP
const LOOP = 30.72; // seconds of music in the demo; some decoders leave a little silence before them

const format = new Intl.NumberFormat(document.documentElement.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });

export function initEqualizer(form) {
  const faders = [...form.querySelectorAll('.fader-input')];
  const values = [...form.querySelectorAll('.fader-value')];
  const { power, preset } = form.elements;
  const design = new EqualizerDesign(48000);
  let demo = null;

  const sliders = () => (power.checked ? faders.map((fader) => Number(fader.value)) : presets.flat);

  function draw() {
    faders.forEach((fader, i) => {
      const value = Number(fader.value) === 0 ? '0' : format.format(fader.value).replace(/[.,]0$/, '');
      values[i].textContent = value;
      fader.setAttribute('aria-valuetext', `${value} dB`);
    });
    form.classList.toggle('is-off', !power.checked);
    const filters = design.filters(sliders());
    const points = [];
    for (let x = 0; x <= CURVE_WIDTH; x += 5) {
      const hertz = LOWEST * (HIGHEST / LOWEST) ** (x / CURVE_WIDTH);
      points.push(`${x} ${((1 - design.response(filters, hertz) / RANGE) * (CURVE_HEIGHT / 2)).toFixed(1)}`);
    }
    form.querySelector('[data-eq-line]').setAttribute('d', `M${points.join('L')}`);
    form.querySelector('[data-eq-fill]').setAttribute('d', `M0 ${CURVE_HEIGHT / 2}L${points.join('L')}L${CURVE_WIDTH} ${CURVE_HEIGHT / 2}Z`);
    demo?.shape();
  }

  function showGain(gain) {
    form.querySelector('[data-eq-digits]').innerHTML = `${format.format(gain).replace(',', '<span class="comma">,</span>')} <span class="unit">dB</span>`;
    form.querySelector('[data-eq-gain]').textContent = Math.abs(gain) < 0.05 ? form.dataset.none : form.dataset.gain;
  }

  const choose = (name) => {
    presets[name].forEach((value, i) => { faders[i].value = value; });
    preset.value = name;
    draw();
  };

  faders.forEach((fader) => fader.addEventListener('input', () => { preset.value = 'custom'; draw(); }));
  preset.addEventListener('change', () => choose(preset.value));
  power.addEventListener('change', draw);
  form.addEventListener('reset', (event) => { event.preventDefault(); choose('flat'); });
  form.addEventListener('submit', (event) => event.preventDefault());

  const button = form.querySelector('[data-demo]');
  button.addEventListener('click', async () => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    if (!demo) {
      button.setAttribute('aria-disabled', 'true'); // the music is on its way
      demo = await openDemo(form, sliders, showGain).catch(() => null);
      button.removeAttribute('aria-disabled');
      if (!demo) return;
    }
    const playing = await demo.toggle();
    draw();
    button.querySelector('span').textContent = playing ? button.dataset.labelPause : button.dataset.labelPlay;
    const icon = button.querySelector('use');
    icon.setAttribute('href', icon.getAttribute('href').replace(/#.*/, playing ? '#pause' : '#play'));
  });

  choose('rock');
}

async function openDemo(form, sliders, showGain) {
  // Made at once, while the click still allows it to sound.
  const context = new AudioContext({ latencyHint: 'playback' });
  const buffer = await fetch(form.dataset.demo).then((response) => response.arrayBuffer()).then((data) => context.decodeAudioData(data)).catch((error) => {
    context.close();
    throw error;
  });

  // The same chain as in the app: ten filters, then one gain that follows from the measured True Peak.
  const design = new EqualizerDesign(context.sampleRate);
  const gain = new GainNode(context, { gain: 0 });
  const analyser = new AnalyserNode(context, { fftSize: 2048, smoothingTimeConstant: 0.78 });
  let chain = null;
  let source = null;
  let measuring = 0;

  const connect = (filters) => {
    const nodes = filters.filter(Boolean).map(({ b0, b1, b2, a1, a2 }) => new IIRFilterNode(context, { feedforward: [b0, b1, b2], feedback: [1, a1, a2] }));
    nodes.reduce((from, to) => from.connect(to));
    nodes.at(-1).connect(gain);
    return nodes;
  };
  gain.connect(analyser).connect(context.destination);

  // Measures the demo through the curve in the background, as the app does with every track.
  async function measure(filters) {
    const run = ++measuring;
    const offline = new OfflineAudioContext(2, buffer.length, buffer.sampleRate);
    const input = new AudioBufferSourceNode(offline, { buffer });
    const nodes = filters.filter(Boolean).map(({ b0, b1, b2, a1, a2 }) => new IIRFilterNode(offline, { feedforward: [b0, b1, b2], feedback: [1, a1, a2] }));
    nodes.reduce((from, to) => from.connect(to), input).connect(offline.destination);
    input.start();
    const rendered = await offline.startRendering();
    if (run !== measuring) return;
    const peak = truePeak([rendered.getChannelData(0), rendered.getChannelData(1)]);
    const decibels = Math.min(12, TARGET - peak);
    showGain(decibels);
    const factor = 10 ** (decibels / 20);
    if (demo.playing) gain.gain.setTargetAtTime(factor, context.currentTime, 0.12);
    else gain.gain.value = factor;
  }

  let pending = 0;
  const demo = {
    playing: false,
    shape() {
      const filters = design.filters(sliders());
      const next = connect(filters);
      if (source) {
        source.connect(next[0]);
        const old = chain;
        if (old) source.disconnect(old[0]);
      }
      chain?.at(-1).disconnect();
      chain = next;
      clearTimeout(pending);
      pending = setTimeout(() => measure(filters), 120);
    },
    async toggle() {
      await context.resume();
      if (this.playing) {
        source.stop();
        source = null;
      } else {
        const loopStart = Math.max(0, buffer.duration - LOOP);
        source = new AudioBufferSourceNode(context, { buffer, loop: true, loopStart, loopEnd: buffer.duration });
        source.connect(chain[0]);
        source.start(0, loopStart);
        spectrum(form.querySelector('[data-eq-spectrum]'), analyser, context.sampleRate, () => this.playing);
      }
      this.playing = !this.playing;
      return this.playing;
    },
  };
  // The first beat waits until the level is known, like every track in the app.
  const filters = design.filters(sliders());
  chain = connect(filters);
  await measure(filters);
  return demo;
}

/** Bars behind the curve, drawn from what is being heard. */
function spectrum(canvas, analyser, sampleRate, isPlaying) {
  const context = canvas.getContext('2d');
  const data = new Uint8Array(analyser.frequencyBinCount);
  const bars = 48;
  const draw = () => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!isPlaying()) return;
    analyser.getByteFrequencyData(data);
    context.fillStyle = getComputedStyle(canvas).color;
    context.globalAlpha = 0.34;
    for (let i = 0; i < bars; i++) {
      const from = LOWEST * (HIGHEST / LOWEST) ** (i / bars);
      const to = LOWEST * (HIGHEST / LOWEST) ** ((i + 1) / bars);
      const first = Math.floor((from / sampleRate) * analyser.fftSize);
      const last = Math.max(first + 1, Math.ceil((to / sampleRate) * analyser.fftSize));
      let level = 0;
      for (let bin = first; bin < last; bin++) level = Math.max(level, data[bin] ?? 0);
      const height = Math.round(((level / 255) ** 1.6 * canvas.height * 0.92) / 10) * 10;
      for (let y = 0; y < height; y += 10) context.fillRect((i * canvas.width) / bars + 3, canvas.height - y - 7, canvas.width / bars - 6, 6);
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
