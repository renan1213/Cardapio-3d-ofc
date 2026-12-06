/**
 * Gera o QR Code que aponta direto para o cardápio (raiz do site).
 *
 * Uso:
 *   npm run qr -- --base-url https://seu-dominio.com
 *   node scripts/generate-qrs.mjs --base-url https://seu-dominio.com
 *
 * Sem --base-url, usa process.env.QR_BASE_URL ou http://localhost:5173.
 * Saída: public/qr/qr-cardapio.svg, public/qr/qr-cardapio.png e public/qr/qr-manifest.json
 */
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';

const args = process.argv.slice(2);
const getArg = (key, fallback) => {
  const inline = args.find((arg) => arg.startsWith(`--${key}=`));
  if (inline) return inline.slice(key.length + 3);
  const index = args.indexOf(`--${key}`);
  if (index >= 0 && args[index + 1]) return args[index + 1];
  return fallback;
};

const baseUrl = getArg('base-url', process.env.QR_BASE_URL || 'https://cardapio-3d-sable.vercel.app').replace(/\/+$/, '');
const menuUrl = `${baseUrl}/`;
const qrVersion = 3;
const quietZoneModules = 4;
const root = process.cwd();
const outDir = path.join(root, 'public', 'qr');

fs.mkdirSync(outDir, { recursive: true });

const svgPath = path.join(outDir, 'qr-cardapio.svg');
const pngPath = path.join(outDir, 'qr-cardapio.png');
const colors = { dark: '#0a0908', light: '#ffffff' };

fs.writeFileSync(
  svgPath,
  await QRCode.toString(menuUrl, { type: 'svg', version: qrVersion, errorCorrectionLevel: 'M', margin: quietZoneModules, width: 700, color: colors }),
  'utf8'
);
await QRCode.toFile(pngPath, menuUrl, { version: qrVersion, errorCorrectionLevel: 'M', margin: quietZoneModules, width: 1400, color: colors });

fs.writeFileSync(
  path.join(outDir, 'qr-manifest.json'),
  JSON.stringify(
    {
      note: 'Cartao Cardapio Online 10 x 10 cm; o QR abre o cardapio. A colocacao do produto no Android e feita pelo Scene Viewer com ARCore.',
      stickerSizeCm: 10,
      qrTileSizeCm: 7.43,
      qrActiveSizeCm: 7.43 * 29 / 37,
      qrVersion,
      quietZoneModules,
      url: menuUrl,
      baseUrl,
      generatedAt: new Date().toISOString(),
      files: ['public/qr/qr-cardapio.svg', 'public/qr/qr-cardapio.png'],
    },
    null,
    2
  ) + '\n',
  'utf8'
);

console.log(`QR Code gerado: ${menuUrl}`);
console.log(` - ${path.relative(root, svgPath)}`);
console.log(` - ${path.relative(root, pngPath)}`);
if (baseUrl.includes('localhost')) {
  console.log('\nDica: rode novamente com a URL de produção para imprimir as mesas:');
  console.log('  npm run qr -- --base-url https://seu-dominio.vercel.app');
}
