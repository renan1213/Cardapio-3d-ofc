/**
 * Teste de navegador do botão "Ver na minha mesa" (Playwright + Chromium) sobre o dist/ real.
 * Uso: npm run build && npm run test:android:browser
 *
 * PROVA: o que o site entrega ao Android e ao iPhone (link, intent, nenhum getUserMedia, fallback).
 * NÃO PROVA: que o Scene Viewer abre, usa a câmera ou ancora o produto. Isso exige Android físico.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log('SKIP: pacote "playwright" não encontrado (npm i -D playwright && npx playwright install chromium).');
  process.exit(0);
}

const dist = path.resolve('dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(dist, url === '/' ? 'index.html' : url);
  if (!file.startsWith(dist) || !fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? ' — ' + detail : ''}`);
};

const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const browser = await chromium.launch();

async function newPage(userAgent, address = '/') {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent });
  await context.route((u) => !u.href.startsWith(base), (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__gum = 0;
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { window.__gum++; throw new Error('proibido'); };
    // Registra o destino do toque sem deixar o navegador de teste tentar abrir o intent://.
    window.__taps = [];
    window.addEventListener('click', (e) => {
      const a = e.target.closest?.('a[data-android-ar]');
      if (!a) return;
      window.__taps.push({ href: a.getAttribute('href'), blocked: e.defaultPrevented });
      e.preventDefault();
    });
  });
  await page.goto(base + address);
  await page.waitForSelector('.card');
  return { page, context, errors };
}

/* ---- Android: card e ficha ---- */
{
  const { page, context, errors } = await newPage(ANDROID_UA);
  for (const [where, selector] of [['card', '.card a[data-android-ar="x-bacon"]'], ['ficha', '#modalContent a[data-android-ar="x-bacon"]']]) {
    if (where === 'ficha') await page.click('[data-details="x-bacon"]');
    await page.click(selector);
    const tap = await page.evaluate(() => window.__taps.at(-1));
    check(`Android (${where}): o toque segue para o intent do Scene Viewer sem ser interceptado`, tap && !tap.blocked && tap.href.startsWith('intent://arvr.google.com/scene-viewer/1.0?') && tap.href.includes('mode=ar_only') && tap.href.includes('package=com.google.ar.core'));
    const file = new URL(tap.href.split('#Intent;')[0].replace('intent://', 'https://')).searchParams.get('file');
    check(`Android (${where}): GLB em URL HTTPS`, /^https:\/\/[^/]+\/models\/x-bacon\/model\.glb\?v=2$/.test(file), file);
  }
  check('Android: nenhuma câmera do site, canvas, vídeo ou modal 3D', await page.evaluate(() => window.__gum === 0 && !document.querySelector('.arcam, .viewer.is-open, model-viewer, #modalContent canvas, #modalContent video')));
  check('Android: sem os controles antigos', await page.evaluate(() => !document.querySelector('[data-arcam-size], [data-arcam-yaw], [data-arcam-center], [data-arcam-gyro]') && !/Centralizar|Acompanhar giro/.test(document.body.textContent)));
  check('Android: sem erros de JavaScript', errors.length === 0, errors.join(' | '));
  await context.close();
}

/* ---- Android sem ARCore: o Chrome segue o browser_fallback_url ---- */
{
  const { page, context } = await newPage(ANDROID_UA, '/?ar-indisponivel=1#produto=x-bacon');
  await page.waitForSelector('#modalContent [role="alert"]');
  check('fallback: ficha aberta com aviso claro e link da Play Store', await page.evaluate(() => /Não foi possível abrir a realidade aumentada/.test(document.querySelector('#modalContent [role="alert"]').textContent) && !!document.querySelector('#modalContent a[href*="id=com.google.ar.core"]')));
  check('fallback: parâmetro removido da barra (nova falha volta a avisar)', !page.url().includes('ar-indisponivel') && page.url().endsWith('#produto=x-bacon'), page.url());
  check('fallback: nenhuma RA simulada', await page.evaluate(() => window.__gum === 0 && !document.querySelector('.arcam, model-viewer')));
  await context.close();
}

/* ---- navegador embutido ---- */
{
  const { page, context } = await newPage('Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Instagram 300 Mobile');
  await page.click('.card a[data-android-ar="x-bacon"]');
  const tap = await page.evaluate(() => window.__taps.at(-1));
  check('navegador embutido: não tenta o intent e orienta abrir no Chrome', tap.blocked && /Chrome/.test(await page.textContent('#toast')));
  await context.close();
}

/* ---- iPhone ---- */
{
  const { page, context, errors } = await newPage(IOS_UA);
  check('iPhone: nenhum link Android no cardápio', (await page.locator('[data-android-ar], a[href^="intent:"]').count()) === 0);
  await page.click('[data-details="x-bacon"]');
  await page.click('[data-open-ar="x-bacon"]');
  await page.waitForSelector('.viewer.is-open model-viewer', { state: 'attached' });
  const mv = await page.evaluate(() => { const m = document.querySelector('.viewer model-viewer'); return [m.getAttribute('ar-modes'), m.getAttribute('ar-scale'), m.getAttribute('ar-placement'), m.getAttribute('src')]; });
  check('iPhone: Quick Look configurado como antes', JSON.stringify(mv) === JSON.stringify(['quick-look', 'fixed', 'floor', '/models/x-bacon/model.glb?v=2']), JSON.stringify(mv));
  check('iPhone: sem erros de JavaScript', errors.length === 0, errors.join(' | '));
  await context.close();
}

/* ---- VLibras ---- */
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA });
  await context.route((u) => !u.href.startsWith(base) && !u.href.startsWith('https://vlibras.gov.br/'), (route) => route.abort());
  const page = await context.newPage();
  let scriptHits = 0;
  await context.route('https://vlibras.gov.br/app/vlibras-plugin.js', (route) => {
    scriptHits++;
    route.fulfill({ contentType: 'text/javascript', body: `window.VLibras={Widget:function(root){window.__vl=(window.__vl||0)+1;window.__vlRoot=root;var b=document.querySelector('[vw-access-button]');var w=document.querySelector('[vw-plugin-wrapper]');w.style.cssText='display:none;position:fixed;right:0;top:0;width:280px;height:100vh;background:#223';if(b){b.setAttribute('data-ready','1');b.style.cssText='position:fixed;right:0;top:50%;width:48px;height:48px;background:#06f';b.addEventListener('click',function(){w.style.display=w.style.display==='none'?'block':'none'})}}};` });
  });
  await page.goto(base + '/');
  await page.waitForFunction(() => window.__vl === 1, null, { timeout: 15000 });
  check('VLibras: carrega um único widget oficial', scriptHits === 1 && (await page.locator('[vw]').count()) === 1);
  await page.click('[vw-access-button]');
  await page.waitForFunction(() => !document.getElementById('vlibrasClose').hidden);
  await page.click('#vlibrasClose');
  await page.waitForFunction(() => document.getElementById('vlibrasClose').hidden);
  check('VLibras: abre e fecha', true);
  await context.close();
}

await browser.close();
server.close();
console.log(failures ? `\nFALHOU: ${failures} verificação(ões)` : '\nOK: testes de navegador (não substituem o Android físico)');
process.exit(failures ? 1 : 0);
