/**
 * Gera as versões web do vídeo do prato (X-Bacon) + pôsteres + frame do card.
 *
 * Uso:
 *   node scripts/encode-dish-video.mjs "C:\caminho\video-original.mp4"
 *
 * Por que existe: o arquivo original é 4K vertical (2160×4096, 25 fps, ~64 MB).
 * Servir isso direto quebraria o cardápio no 4G. Este script:
 *   1. escolhe o quadro mais nítido do clipe (variância do Laplaciano) e usa
 *      como pôster (JPEG + WebP);
 *   2. recorta um frame 4:3 do prato para o cartão do cardápio;
 *   3. codifica H.264 (MP4) em 1080w e 720w e um loop curto de 8 s para o hero;
 *   4. codifica VP9 (WebM) nas mesmas medidas para navegadores que preferem.
 *
 * Tudo sem áudio: o vídeo do cardápio é ambiente, roda mudo em loop.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const source = process.argv[2];
if (!source || !fs.existsSync(source)) {
  console.error('Uso: node scripts/encode-dish-video.mjs "<video-original.mp4>"');
  process.exit(1);
}

const outDir = path.join(process.cwd(), 'public', 'media', 'x-bacon');
fs.mkdirSync(outDir, { recursive: true });

const run = (args) => execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });

const probe = (args) =>
  execFileSync('ffprobe', ['-v', 'error', ...args], { encoding: 'utf8' }).trim();

const duration = Number(
  probe(['-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', source])
);
const [srcW, srcH] = probe([
  '-select_streams', 'v:0',
  '-show_entries', 'stream=width,height',
  '-of', 'csv=p=0',
  source,
]).split(',').map(Number);

console.log(`origem: ${srcW}×${srcH} · ${duration.toFixed(2)} s`);

/* ------------------------------------------------ 1. quadro mais nítido */

const sampleW = 160;
const sampleH = Math.round((sampleW * srcH) / srcW / 2) * 2;
const laplacianVariance = (gray, w, h) => {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v =
        -4 * gray[i] +
        gray[i - 1] + gray[i + 1] + gray[i - w] + gray[i + w];
      sum += v;
      sumSq += v * v;
      n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
};

let best = { t: duration / 2, score: -1 };
for (let t = 0.5; t < duration - 0.3; t += 0.75) {
  const raw = execFileSync(
    'ffmpeg',
    ['-y', '-hide_banner', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', source,
      '-frames:v', '1', '-vf', `scale=${sampleW}:${sampleH},format=gray`,
      '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
    { maxBuffer: 1024 * 1024 * 16, stdio: ['ignore', 'pipe', 'ignore'] }
  );
  const score = laplacianVariance(raw, sampleW, sampleH);
  if (score > best.score) best = { t: Number(t.toFixed(2)), score };
}
console.log(`quadro mais nítido: t=${best.t}s (nitidez ${Math.round(best.score)})`);

/* ------------------------------------------------------------- 2. pôster */

const posterJpg = path.join(outDir, 'prato-poster.jpg');
const posterWebp = path.join(outDir, 'prato-poster.webp');
run(['-ss', String(best.t), '-i', source, '-frames:v', '1',
  '-vf', 'scale=720:-2', '-q:v', '3', posterJpg]);
run(['-ss', String(best.t), '-i', source, '-frames:v', '1',
  '-vf', 'scale=720:-2', '-c:v', 'libwebp', '-quality', '74', '-compression_level', '6', posterWebp]);

// frame 4:3 do prato para o cartão (assunto fica no terço inferior do clipe)
const cardJpg = path.join(outDir, 'prato-card.jpg');
const cardWebp = path.join(outDir, 'prato-card.webp');
const cropH = Math.round(srcW * 0.75 / 2) * 2;
const cropY = Math.round(srcH * 0.5);
run(['-ss', String(best.t), '-i', source, '-frames:v', '1',
  '-vf', `crop=${srcW}:${cropH}:0:${cropY},scale=960:720`, '-q:v', '3', cardJpg]);
run(['-ss', String(best.t), '-i', source, '-frames:v', '1',
  '-vf', `crop=${srcW}:${cropH}:0:${cropY},scale=960:720`, '-c:v', 'libwebp', '-quality', '72', '-compression_level', '6', cardWebp]);

/* ------------------------------------------------- 3. vídeo completo (MP4) */

const full = [
  { name: 'prato-1080', width: 1080, crf: 28 },
  { name: 'prato-720', width: 720, crf: 28 },
];
for (const variant of full) {
  run(['-i', source,
    '-vf', `scale=${variant.width}:-2`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', String(variant.crf),
    '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', '-an',
    path.join(outDir, `${variant.name}.mp4`)]);
}

/* ------------------------------------------------- 4. loop curto do hero */

const loopSeconds = Math.min(8, duration);
const loopStart = Math.max(0, Math.min(best.t - 2, duration - loopSeconds));
const loop = { name: 'prato-loop', width: 640, crf: 27, seconds: loopSeconds, start: loopStart };
run(['-ss', loopStart.toFixed(2), '-t', loopSeconds.toFixed(2), '-i', source,
  '-vf', `scale=${loop.width}:-2`,
  '-c:v', 'libx264', '-preset', 'slow', '-crf', String(loop.crf),
  '-profile:v', 'high', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', '-an',
  path.join(outDir, `${loop.name}.mp4`)]);

/* ------------------------------------------------------- 5. VP9 (opcional) */
/*
 * Medição neste projeto: VP9 (WebM) saiu MAIOR que o H.264 nas duas medidas
 * (720p: 2,1 MB vs 1,65 MB; 1080p: 3,6 MB vs 3,4 MB) — o clipe tem pouca
 * textura de alta frequência e o x264 com CRF 28 já é eficiente. Servir WebM
 * só adicionaria peso, mais um arquivo para manter e risco de compatibilidade
 * no Safari, então o cardápio publica apenas MP4/H.264.
 * Se um dia o clipe mudar, rode:  npm run video -- --webm
 */
if (process.argv.includes('--webm')) {
  for (const variant of [
    { name: 'prato-1080', width: 1080, crf: 40 },
    { name: 'prato-720', width: 720, crf: 40 },
  ]) {
    run(['-i', source,
      '-vf', `scale=${variant.width}:-2`,
      '-c:v', 'libvpx-vp9', '-crf', String(variant.crf), '-b:v', '0',
      '-row-mt', '1', '-cpu-used', '4', '-deadline', 'good',
      '-pix_fmt', 'yuv420p', '-an',
      path.join(outDir, `${variant.name}.webm`)]);
  }
}

/* ------------------------------------------------------------ 6. manifesto */

const files = fs
  .readdirSync(outDir)
  .filter((name) => /\.(mp4|webm|jpg|webp)$/.test(name))
  .sort();

const manifest = {
  source: {
    file: path.basename(source),
    width: srcW,
    height: srcH,
    duration: Number(duration.toFixed(2)),
    bytes: fs.statSync(source).size,
    sha256: crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'),
  },
  posterTime: best.t,
  loop: { start: Number(loopStart.toFixed(2)), seconds: Number(loopSeconds.toFixed(2)) },
  files: Object.fromEntries(
    files.map((name) => [
      name,
      {
        bytes: fs.statSync(path.join(outDir, name)).size,
        sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(outDir, name))).digest('hex'),
      },
    ])
  ),
};

fs.writeFileSync(path.join(outDir, 'video-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const total = Object.values(manifest.files).reduce((sum, f) => sum + f.bytes, 0);
console.log('\narquivos gerados:');
for (const [name, info] of Object.entries(manifest.files)) {
  console.log(`  ${name.padEnd(24)} ${String(Math.round(info.bytes / 1024)).padStart(6)} KB`);
}
console.log(`  total                    ${String(Math.round(total / 1024)).padStart(6)} KB`);
