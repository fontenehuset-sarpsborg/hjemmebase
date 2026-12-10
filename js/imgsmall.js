// Gjør bilder små før opplasting: lengste side ned til maks (standard 1600 px) og WebP med kvalitet 0,8.
// Et mobilbilde på 3–5 MB blir typisk 150–350 kB uten synlig forskjell på skjerm.
// Faller tilbake til JPEG der nettleseren ikke kan lage WebP.

const load = (file) => new Promise((res, rej) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); res(img); };
  img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Kunne ikke lese bildet')); };
  img.src = url;
});
const toBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));

/** Returnerer { blob, type, ext, w, h, before, after } */
export async function shrink(file, { max = 1600, quality = 0.8 } = {}) {
  if (!/^image\//.test(file.type || '') || /gif|svg/.test(file.type)) return { blob: file, type: file.type, ext: (file.name.split('.').pop() || 'bin').toLowerCase(), before: file.size, after: file.size };
  const img = await load(file);
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h);
  let blob = await toBlob(c, 'image/webp', quality), type = 'image/webp', ext = 'webp';
  if (!blob || blob.type !== 'image/webp') { blob = await toBlob(c, 'image/jpeg', quality + 0.02); type = 'image/jpeg'; ext = 'jpg'; }
  if (blob.size >= file.size && s === 1) return { blob: file, type: file.type, ext: (file.name.split('.').pop() || 'jpg').toLowerCase(), w, h, before: file.size, after: file.size };
  return { blob, type, ext, w, h, before: file.size, after: blob.size };
}
export const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.round(n / 1024) + ' kB');
