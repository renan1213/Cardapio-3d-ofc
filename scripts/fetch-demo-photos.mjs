/**
 * Baixa as fotografias demonstrativas do cardápio (licenças CC0 / CC BY / CC BY-SA).
 *
 * Uso: node scripts/fetch-demo-photos.mjs
 *
 * As imagens são demonstração de layout/produto. Substitua os arquivos mantendo
 * exatamente o mesmo nome para publicar as fotografias oficiais da hamburgueria.
 * Créditos e licenças são gravados em public/media/photo-credits.json.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const outRoot = path.join(root, 'public', 'media');

const PHOTOS = [
  // ---------- Hambúrgueres ----------
  {
    file: 'burgers/x-bacon.jpg',
    title: 'Food Burger (bacon burger series)',
    creator: 'StockSnap',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'StockSnap.io',
    sourceUrl: 'https://stocksnap.io/photo/FCQCRGLO23',
    candidates: [
      'https://cdn.stocksnap.io/img-thumbs/960w/FCQCRGLO23.jpg',
    ],
  },
  {
    file: 'burgers/brasa-classico.jpg',
    title: 'Burger Food',
    creator: 'StockSnap',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'StockSnap.io',
    sourceUrl: 'https://stocksnap.io/photo/WOA0EWC9HM',
    candidates: [
      'https://cdn.stocksnap.io/img-thumbs/960w/WOA0EWC9HM.jpg',
    ],
  },
  {
    file: 'burgers/duplo-cheddar.jpg',
    title: 'Restaurant Burgers',
    creator: 'StockSnap',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'StockSnap.io',
    sourceUrl: 'https://stocksnap.io/photo/FBE5FAB915',
    candidates: [
      'https://cdn.stocksnap.io/img-thumbs/960w/FBE5FAB915.jpg',
    ],
  },
  {
    file: 'burgers/onion-crunch.jpg',
    title: 'Ham Burger',
    creator: 'StockSnap',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'StockSnap.io',
    sourceUrl: 'https://stocksnap.io/photo/JSFGN9B9CV',
    candidates: [
      'https://cdn.stocksnap.io/img-thumbs/960w/JSFGN9B9CV.jpg',
    ],
  },
  {
    file: 'burgers/smash-brasa.jpg',
    title: 'Hamburger Burger',
    creator: 'StockSnap',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'StockSnap.io',
    sourceUrl: 'https://stocksnap.io/photo/6M8TLM10UT',
    candidates: [
      'https://cdn.stocksnap.io/img-thumbs/960w/6M8TLM10UT.jpg',
    ],
  },
  {
    file: 'burgers/veggie-brasa.jpg',
    title: 'Plant-Based Burger',
    creator: 'WordPress Photo Directory',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'WordPress Photo Directory',
    sourceUrl: 'https://wordpress.org/photos/photo/15061dfd6c522fd23/',
    candidates: [
      'https://pd.w.org/2022/01/15061dfd6c522fd23.47557222-2048x1365.jpg',
    ],
  },

  // ---------- Acompanhamentos ----------
  {
    file: 'sides/batata-rustica.jpg',
    title: 'French Fries',
    creator: 'StockSnap',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'StockSnap.io',
    sourceUrl: 'https://stocksnap.io/photo/G7ZACZQ6O4',
    candidates: [
      'https://cdn.stocksnap.io/img-thumbs/960w/G7ZACZQ6O4.jpg',
    ],
  },
  {
    file: 'sides/batata-cheddar-bacon.jpg',
    title: 'Hall of Flame Burgers Cheese Fries',
    creator: 'Robert Couse-Baker',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Hall_of_Flame_Burgers_Cheese_Fries_(39781076150).jpg',
    candidates: [
      'https://upload.wikimedia.org/wikipedia/commons/9/9a/Hall_of_Flame_Burgers_Cheese_Fries_%2839781076150%29.jpg',
    ],
  },
  {
    file: 'sides/onion-rings.jpg',
    title: 'Onion rings - Honest Burgers 2025-07-21',
    creator: 'Wikimedia Commons contributor',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Onion_rings_-_Honest_Burgers_2025-07-21.jpg',
    candidates: [
      'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f9/Onion_rings_-_Honest_Burgers_2025-07-21.jpg/1920px-Onion_rings_-_Honest_Burgers_2025-07-21.jpg',
    ],
  },
  {
    file: 'sides/nuggets.jpg',
    title: '02023 0279 Chicken nuggets',
    creator: 'Wikimedia Commons contributor',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:02023_0279_Chicken_nuggets.jpg',
    candidates: [
      'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9d/02023_0279_Chicken_nuggets.jpg/1920px-02023_0279_Chicken_nuggets.jpg',
    ],
  },

  // ---------- Bebidas ----------
  {
    file: 'drinks/milkshake-chocolate.jpg',
    title: 'Awesome Milkshake',
    creator: 'WordPress Photo Directory',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'WordPress Photo Directory',
    sourceUrl: 'https://wordpress.org/photos/photo/512632c56b74baa96/',
    candidates: [
      'https://pd.w.org/2022/09/512632c56b74baa96.91146237-2048x1360.jpg',
    ],
  },
  {
    file: 'drinks/suco-laranja.jpg',
    title: '02024 1286 Orange juice',
    creator: 'Wikimedia Commons contributor',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    source: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:02024_1286_Orange_juice.jpg',
    candidates: [
      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a9/02024_1286_Orange_juice.jpg/1920px-02024_1286_Orange_juice.jpg',
    ],
  },
  {
    file: 'drinks/cerveja-ipa.jpg',
    title: 'Beer Glass',
    creator: 'StockSnap',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'StockSnap.io',
    sourceUrl: 'https://stocksnap.io/photo/EWO2FJILM1',
    candidates: [
      'https://cdn.stocksnap.io/img-thumbs/960w/EWO2FJILM1.jpg',
    ],
  },
  {
    file: 'drinks/refrigerante.jpg',
    title: 'Cola Drink',
    creator: 'StockSnap',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    source: 'StockSnap.io',
    sourceUrl: 'https://stocksnap.io/photo/KCU8WMSMFP',
    candidates: [
      'https://cdn.stocksnap.io/img-thumbs/960w/KCU8WMSMFP.jpg',
    ],
  },
];

async function grab(url) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'cardapio-digital/1.0 (demo assets)',
          Accept: 'image/jpeg,image/*',
        },
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 2000) throw new Error('arquivo pequeno demais');
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('não é JPEG');
      return buf;
    } catch (e) {
      lastErr = e;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2500 * attempt));
    }
  }
  throw lastErr;
}

const credits = [];
let failures = 0;

for (const photo of PHOTOS) {
  const dest = path.join(outRoot, photo.file);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  let saved = false;
  for (const url of photo.candidates) {
    try {
      const buf = await grab(url);
      await fs.writeFile(dest, buf);
      credits.push({
        file: '/media/' + photo.file,
        title: photo.title,
        creator: photo.creator,
        license: photo.license,
        licenseUrl: photo.licenseUrl,
        source: photo.source,
        sourceUrl: photo.sourceUrl,
        downloadedFrom: url,
        bytes: buf.length,
      });
      console.log(`ok   ${photo.file.padEnd(34)} ${Math.round(buf.length / 1024)} KB`);
      saved = true;
      break;
    } catch (e) {
      console.warn(`retry ${photo.file}: ${e.message}`);
    }
  }
  if (!saved) { failures++; console.error('FALHOU ' + photo.file); }
}

await fs.writeFile(
  path.join(outRoot, 'photo-credits.json'),
  JSON.stringify({
    note: 'Fotografias demonstrativas de banco (CC0 / CC BY / CC BY-SA). São exemplos de layout: substitua pelos arquivos oficiais mantendo os mesmos nomes de arquivo.',
    generatedAt: new Date().toISOString(),
    photos: credits,
  }, null, 2) + '\n'
);

console.log(`\n${credits.length} fotos, ${failures} falhas.`);
process.exit(failures ? 1 : 0);
