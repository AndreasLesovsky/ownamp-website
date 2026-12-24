// Text for the displays of the devices, drawn with the font of Android's interface. Two shades share one picture:
// the red channel holds the first, the green one the second.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from 'three';

const FAMILY = 'Interface';
const FIRST = '#f00';
const SECOND = '#0f0';

/** `files`: address of the font per weight. */
export const loadLettering = (files) =>
  Promise.all(Object.entries(files).map(async ([weight, url]) => { document.fonts.add(await new FontFace(FAMILY, `url(${url})`, { weight }).load()); }));

const fontOf = (weight, size) => `${weight} ${size.toFixed(2)}px ${FAMILY}, sans-serif`;

/** A canvas and its texture; it may be drawn again whenever the text changes. */
export class Lettering {
  constructor(width, height) {
    this.canvas = Object.assign(document.createElement('canvas'), { width, height });
    this.texture = Object.assign(new CanvasTexture(this.canvas), { colorSpace: NoColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  }

  draw(work) {
    const context = this.canvas.getContext('2d');
    context.globalCompositeOperation = 'source-over';
    context.fillStyle = '#000';
    context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // Where both shades meet, each keeps its own channel.
    context.globalCompositeOperation = 'lighter';
    work(context, this.canvas.width);
    this.texture.needsUpdate = true;
  }
}

/** Title and subtitle, centred. Sizes and places as shares of the width. */
export function drawLines(context, width, lines) {
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  lines.forEach(({ text, size, weight, baseline, top }, i) => {
    context.font = fontOf(weight, size * width);
    context.fillStyle = i ? SECOND : FIRST;
    context.fillText(text, width / 2, (baseline - top) * width);
  });
}

/** Text along the upper edge of a round display, on a dark band with round ends. */
export function drawArc(context, text, { x, y, radius, band, size }) {
  context.font = fontOf(500, size);
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  const letters = [...text];
  // Kerning included: the place of a letter follows from the width of the text up to it. Curved text is spaced a
  // little wider.
  const space = size * 0.055;
  const place = letters.map((letter, i) => (context.measureText(letters.slice(0, i + 1).join('')).width - context.measureText(letter).width / 2 + space * i) / radius);
  const length = (context.measureText(text).width + space * (letters.length - 1)) / radius;
  const end = length / 2 + 0.012;

  context.strokeStyle = FIRST;
  context.lineWidth = band;
  context.lineCap = 'round';
  context.beginPath();
  context.arc(x, y, radius, -Math.PI / 2 - end, -Math.PI / 2 + end);
  context.stroke();

  context.fillStyle = SECOND;
  letters.forEach((letter, i) => {
    context.save();
    context.translate(x, y);
    context.rotate(place[i] - length / 2);
    // Digits stand in the middle of the band.
    context.fillText(letter, 0, -radius + size * 0.37);
    context.restore();
  });
}
