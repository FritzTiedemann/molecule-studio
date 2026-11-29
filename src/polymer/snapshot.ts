// A picture of a 3D view (3Dmol.js) with a small mark at the lower edge: where the structure comes from, and
// “Molecule Studio” (user's request 28.11.2026: every 3D structure can be saved as a picture, always with its origin).
import { label as t } from '../app-language';

/** The viewer's picture (PNG data URL) with the mark drawn in the lower right corner. */
export async function markedPicture(viewer: any, mark: string): Promise<string> {
  viewer.render();
  const source: string = viewer.pngURI();
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(Error(t('Das Bild der 3D-Ansicht ließ sich nicht lesen.', 'The 3D picture could not be read.')));
    img.src = source;
  });
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const g = canvas.getContext('2d')!;
  // The 3D view may be transparent where nothing is drawn: a white ground, so the picture looks the same everywhere.
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(image, 0, 0);
  const text = mark ? mark + ' · Molecule Studio' : 'Molecule Studio';
  const size = Math.max(10, Math.round(canvas.height / 64));
  g.font = `${size}px 'Segoe UI', Arial, sans-serif`;
  const w = g.measureText(text).width,
    pad = Math.round(size * 0.5);
  const x = canvas.width - w - pad * 2 - Math.round(size * 0.6),
    y = canvas.height - size - pad * 2 - Math.round(size * 0.5);
  g.fillStyle = 'rgba(255,255,255,0.78)';
  g.fillRect(x, y, w + pad * 2, size + pad * 1.6);
  g.fillStyle = 'rgba(60,72,84,0.85)';
  g.textBaseline = 'top';
  g.fillText(text, x + pad, y + pad * 0.7);
  return canvas.toDataURL('image/png');
}

/** Height of a 3D picture pasted into a drawing, in bond lengths: about five six-membered rings (user's test of
 * 29.11.2026 – pasted at one point per pixel, as Octet places a picture, it filled half a scheme). */
export const PICTURE_BONDS = 9;
const pictureSize = (image: string) =>
  new Promise<[number, number]>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => reject(Error(t('Das Bild ließ sich nicht lesen.', 'The picture could not be read.')));
    img.src = image;
  });
/** The picture alone as an Octet drawing (the program's own clipboard format), so that a paste into a scheme or a
 * molecule takes it at the height of PICTURE_BONDS bond lengths – with every pixel of the picture kept. */
export async function pictureAsDrawing(image: string): Promise<string> {
  const [w, h] = await pictureSize(image);
  const y = PICTURE_BONDS / 2,
    x = Math.round(((PICTURE_BONDS * w) / Math.max(1, h) / 2) * 1000) / 1000;
  return JSON.stringify({
    format: 'octet',
    version: 1,
    structure: { atoms: [], bonds: [] },
    // Octet reads picture data as hex or as base64.
    shapes: [{ kind: 'picture', x1: -x, y1: -y, x2: x, y2: y, picture: { PNG: image.split(',')[1] } }],
  });
}
/** Copies a 3D picture: the PNG for other programs, the drawing for Molecule Studio's own drawings. */
export async function copyPicture(image: string, text: string): Promise<void> {
  const octet = await pictureAsDrawing(image).catch(() => '');
  await window.studio.clipboardWrite({ image, text, ...(octet ? { custom: { kind: 'octet', octet } } : {}) });
}

/** Saves the picture as a PNG file (the program's export dialog) or copies it. */
export async function savePicture(viewer: any, mark: string, name: string, copy: boolean): Promise<string> {
  const image = await markedPicture(viewer, mark);
  if (copy) {
    await copyPicture(image, name);
    return t('Bild der 3D-Ansicht kopiert.', '3D picture copied.');
  }
  const r = await window.studio.export({ format: 'png', name: name + '-3D', image });
  return r ? t('Bild gespeichert.', 'Picture saved.') : '';
}
