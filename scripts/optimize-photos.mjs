/**
 * Gera versões WebP das fotos do cardápio (mantém os JPEG originais).
 *
 * Uso: node scripts/optimize-photos.mjs [--force]
 *
 * Por que: as fotos de demonstração somam ~3,9 MB em JPEG. As mesmas imagens em
 * WebP ficam ~70% menores e são servidas via <picture> para navegadores
 * modernos; o JPEG continua como fallback. Ao trocar uma foto, rode este script
 * (ou `npm run photos:webp`) para gerar o .webp correspondente.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const mediaDir = path.join(root, 'public', 'media');
const force = process.argv.includes('--force');
const MAX_WIDTH = 1080;
const QUALITY = 76;

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.jpe?g$/i.test(entry.name) ? [full] : [];
  });

if (!fs.existsSync(mediaDir)) {
  console.error('public/media não existe');
  process.exit(1);
}

const photos = walk(mediaDir);
let created = 0;
let skipped = 0;
let before = 0;
let after = 0;

for (const jpg of photos) {
  const webp = jpg.replace(/\.jpe?g$/i, '.webp');
  const jpgStat = fs.statSync(jpg);
  before += jpgStat.size;

  if (!force && fs.existsSync(webp) && fs.statSync(webp).mtimeMs >= jpgStat.mtimeMs) {
    after += fs.statSync(webp).size;
    skipped++;
    continue;
  }

  const [w] = execFileSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width', '-of', 'csv=p=0', jpg],
    { encoding: 'utf8' }
  )
    .trim()
    .split(',');

  const width = Math.min(MAX_WIDTH, Number(w));
  execFileSync(
    'ffmpeg',
    ['-y', '-hide_banner', '-loglevel', 'error', '-i', jpg,
      '-vf', `scale=${width}:-2:flags=lanczos`,
      '-c:v', 'libwebp', '-quality', String(QUALITY), '-compression_level', '6',
      webp],
    { stdio: 'inherit' }
  );

  created++;
  after += fs.statSync(webp).size;
}

console.log(
  `WebP: ${created} gerado(s), ${skipped} reaproveitado(s) | ` +
    `${Math.round(before / 1024)} KB em JPEG -> ${Math.round(after / 1024)} KB em WebP ` +
    `(-${Math.max(0, Math.round((1 - after / before) * 100))}%)`
);
