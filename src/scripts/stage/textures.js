// Pictures for the stage: covers from files, spines and names drawn with the page's own type.
import { CanvasTexture, ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, Texture } from 'three';

// Colours are taken as they are in the file: the shaders work with what the visitor would see in an <img>.
const loader = new ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

const finish = (texture, anisotropy = 8) => Object.assign(texture, {
  colorSpace: NoColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy, needsUpdate: true,
});

export async function loadTexture(url) {
  const texture = new Texture(await loader.loadAsync(url));
  texture.flipY = false;
  return finish(texture);
}

/** Uploads a texture in a frame of its own, so that no frame has to carry several. */
export const upload = (renderer, texture) => new Promise((resolve) => {
  requestAnimationFrame(() => {
    renderer.initTexture(texture);
    setTimeout(resolve, 0);
  });
});

const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

/** Black or white, whichever is easier to read on a colour. */
function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? '#141414' : '#f6f4ef';
}

/** The spines of the record cases, one column per album, read from top to bottom. */
export function drawSpines(albums, columns = 16) {
  const width = 72;
  const height = 1024;
  const canvas = canvasOf(width * columns, height);
  const context = canvas.getContext('2d');
  albums.slice(0, columns).forEach(({ artist, album, colors }, i) => {
    // The darkest or the most saturated colour of a cover makes the better spine.
    const paper = colors[i % 3 === 1 ? 0 : colors.length - 1];
    const ink = inkOn(paper);
    context.save();
    context.translate(i * width, 0);
    context.fillStyle = paper;
    context.fillRect(0, 0, width, height);
    context.fillStyle = 'rgba(0, 0, 0, .28)';
    context.fillRect(0, 0, 3, height);
    context.fillRect(width - 3, 0, 3, height);
    context.translate(width / 2, 44);
    context.rotate(Math.PI / 2);
    context.textBaseline = 'middle';
    context.fillStyle = ink;
    context.font = `${i % 2 ? 640 : 700} 34px Archivo, sans-serif`;
    context.fillText(artist, 0, 1, 470);
    const next = Math.min(context.measureText(artist).width, 470) + 26;
    context.globalAlpha = 0.74;
    context.font = '450 32px Archivo, sans-serif';
    context.fillText(album, next, 1, 900 - next);
    context.restore();
  });
  const texture = new CanvasTexture(canvas);
  return finish(texture);
}

/** A name as large as the window, for the wall behind a device. Returns the texture and its proportions. */
export function drawName(text) {
  const size = 420;
  const probe = canvasOf(8, 8).getContext('2d');
  const font = `640 ${size}px Archivo, sans-serif`;
  const style = (context) => Object.assign(context, { font, letterSpacing: `${-0.055 * size}px`, fontStretch: 'semi-condensed', textBaseline: 'alphabetic', fillStyle: '#fff' });
  style(probe);
  const width = Math.ceil(probe.measureText(text).width + size * 0.12);
  const canvas = canvasOf(width, Math.round(size * 1.06));
  style(canvas.getContext('2d')).fillText(text, size * 0.04, size * 0.8);
  return { texture: finish(new CanvasTexture(canvas)), aspect: canvas.width / canvas.height };
}
