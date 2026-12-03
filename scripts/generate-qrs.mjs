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

const baseUrl = getArg('base-url', process.env.QR_BASE_URL || 'http://localhost:5173').replace(/\/+$/, '');
const menuUrl = `${baseUrl}/`;
const root = process.cwd();
const outDir = path.join(root, 'public', 'qr');

fs.mkdirSync(outDir, { recursive: true });

const svgPath = path.join(outDir, 'qr-cardapio.svg');
const pngPath = path.join(outDir, 'qr-cardapio.png');
const colors = { dark: '#0a0908', light: '#ffffff' };

fs.writeFileSync(
  svgPath,
  await QRCode.toString(menuUrl, { type: 'svg', margin: 1, width: 512, color: colors }),
  'utf8'
);
await QRCode.toFile(pngPath, menuUrl, { margin: 1, width: 1024, color: colors });

fs.writeFileSync(
  path.join(outDir, 'qr-manifest.json'),
  JSON.stringify(
    {
      note: 'O QR Code aponta diretamente para o cardápio da hamburgueria (raiz do site).',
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
