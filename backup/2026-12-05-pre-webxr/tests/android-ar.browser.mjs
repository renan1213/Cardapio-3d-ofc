/**
 * Teste de navegador do AR Android e do VLibras (Playwright + Chromium).
 *
 * O QUE ISTO PROVA: o fluxo de câmera (getUserMedia real do Chromium com a câmera de TESTE
 * embutida do próprio navegador), o ciclo de vida do overlay, os gestos de toque, os erros e a
 * integração do VLibras (script oficial interceptado por um mock, pois o teste roda sem internet).
 * O QUE ISTO NÃO PROVA: a renderização do Three.js/GLB e o comportamento em Android físico.
 * A cena 3D é substituída por um duplo de teste. Teste no aparelho continua obrigatório.
 *
 * Uso: node tests/android-ar.browser.mjs   (precisa do pacote "playwright" e do Chromium)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  const fallback = process.env.PLAYWRIGHT_ENTRY || '/opt/npm-tools/node_modules/playwright/index.mjs';
  try { ({ chromium } = await import(pathToFileURL(fallback).href)); } catch {
    console.log('SKIP: pacote "playwright" não encontrado (npm i -D playwright && npx playwright install chromium).');
    process.exit(0);
  }
}

const root = path.resolve('.');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json' };

const TEST_PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="stylesheet" href="/src/style.css"></head><body>
<div id="app"><main><button id="open" class="btn btn--primary" data-android-ar="x-bacon">Ver na minha mesa</button><p id="texto">X-Bacon: pão, burger, bacon.</p></main></div>
<div class="sr-only" id="srAnnouncer" aria-live="polite" aria-atomic="true"></div>
<script type="module">
import { openAndroidAr } from '/src/lib/android-ar.js';
import { initVLibras } from '/src/lib/vlibras.js';
window.__initVLibras = initVLibras;

// Registro das chamadas ao getUserMedia e das trilhas criadas (para provar que são encerradas).
window.__gum = [];
window.__tracks = [];
const realGum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia = async (c) => {
  window.__gum.push(JSON.parse(JSON.stringify(c)));
  if (window.__gumFail) { const e = new Error('teste'); e.name = window.__gumFail; throw e; }
  const s = await realGum(c);
  s.getTracks().forEach((t) => window.__tracks.push(t));
  return s;
};

// Duplo de teste da cena 3D: mesma API do android-ar-scene.js, sem Three.js.
function fakeScene(glbUrl) {
  const log = { calls: [], disposed: 0, glbUrl };
  window.__scene = log;
  const st = { placed: false, x: 0, z: -0.7, yaw: 0, scale: 1.25 };
  const api = {
    onChange: null,
    hitPlane: (cx, cy) => ({ x: (cx / innerWidth - 0.5) * 2, z: -(0.3 + (cy / innerHeight) * 1.5) }),
    isPlaced: () => st.placed,
    getPosition: () => ({ x: st.x, z: st.z }),
    getScale: () => st.scale, getYaw: () => st.yaw,
    setPosition(x, z) { st.x = x; st.z = z; log.calls.push(['setPosition', +x.toFixed(3), +z.toFixed(3)]); api.onChange?.(); },
    place(x, z) { st.placed = true; log.calls.push(['place', +x.toFixed(3), +z.toFixed(3)]); st.x = x; st.z = z; api.onChange?.(); },
    placeAtScreenCenter() { api.place(0, -0.7); return true; },
    setScale(v) { st.scale = Math.min(4, Math.max(0.3, v)); log.calls.push(['setScale', +st.scale.toFixed(3)]); api.onChange?.(); },
    setYaw(v) { st.yaw = v; log.calls.push(['setYaw', +v.toFixed(3)]); api.onChange?.(); },
    remove() { st.placed = false; log.calls.push(['remove']); api.onChange?.(); },
    setFov(d) { log.fov = d; }, resize(w, h) { log.size = [w, h]; },
    setCameraQuaternion(q) { log.calls.push(['gyro', q ? 'on' : 'off']); },
    requestRender() {},
    dispose() { log.disposed++; },
  };
  return api;
}
window.__open = (opts = {}) => openAndroidAr({
  product: { id: 'x-bacon', name: 'X-Bacon' },
  glbUrl: new URL('/models/x-bacon/model.glb?v=2', location.href).href,
  trigger: document.getElementById('open'),
  env: { loadScene: opts.loadScene || (async () => ({ createArScene: async ({ glbUrl }) => fakeScene(glbUrl) })) },
});
window.__openFailingScene = () => window.__open({ loadScene: async () => ({ createArScene: async () => { throw new Error('GLB inválido'); } }) });
document.getElementById('open').addEventListener('click', () => window.__open());
</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/' || url === '/index.html') { res.writeHead(200, { 'content-type': MIME['.html'] }); return res.end(TEST_PAGE); }
  const candidates = [path.join(root, url), path.join(root, 'public', url)];
  const file = candidates.find((f) => f.startsWith(root) && fs.existsSync(f) && fs.statSync(f).isFile());
  if (!file) { res.writeHead(404); return res.end('nf'); }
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

const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--no-sandbox'],
});
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

async function newPage({ gumFail } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ANDROID_UA, permissions: ['camera'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (gumFail) await page.addInitScript((n) => { window.__gumFail = n; }, gumFail);
  await page.goto(base + '/');
  return { page, context, errors };
}
const state = (page) => page.evaluate(() => document.querySelector('.arcam')?.dataset.arcamState || null);
const waitState = (page, s, timeout = 8000) => page.waitForFunction((x) => document.querySelector('.arcam')?.dataset.arcamState === x, s, { timeout });
const calls = (page) => page.evaluate(() => window.__scene?.calls || []);

/* ================= 1. Fluxo principal: toque -> câmera real -> hambúrguer ================= */
{
  const { page, context, errors } = await newPage();
  await page.click('#open');
  await waitState(page, 'ready');

  check('toque no botão abre direto o overlay da câmera (sem etapa intermediária)', await page.evaluate(() => document.querySelectorAll('.arcam').length === 1 && !document.querySelector('.viewer.is-open, model-viewer')));
  const gum = await page.evaluate(() => window.__gum);
  check('a câmera física é solicitada (getUserMedia) uma única vez', gum.length === 1);
  check('pede a câmera TRASEIRA (facingMode environment) e nenhum áudio', gum[0]?.video?.facingMode?.ideal === 'environment' && gum[0]?.audio === false, JSON.stringify(gum[0]));

  const v = await page.evaluate(async () => {
    const video = document.querySelector('.arcam__video');
    const t0 = video.currentTime;
    await new Promise((r) => setTimeout(r, 700));
    return {
      isStream: video.srcObject instanceof MediaStream,
      live: video.srcObject.getVideoTracks()[0].readyState,
      hasSrcAttr: video.hasAttribute('src'), hasPoster: video.hasAttribute('poster'),
      w: video.videoWidth, h: video.videoHeight, advanced: video.currentTime - t0, paused: video.paused,
      muted: video.muted, playsinline: video.hasAttribute('playsinline'),
    };
  });
  check('o fundo é um MediaStream ao vivo (não arquivo, não imagem, sem poster)', v.isStream && v.live === 'live' && !v.hasSrcAttr && !v.hasPoster);
  check('o vídeo está tocando em tempo real (relógio avança, tem dimensões)', !v.paused && v.advanced > 0.3 && v.w > 0 && v.h > 0, `${v.w}x${v.h}, +${v.advanced.toFixed(2)}s`);
  check('vídeo inline e mudo (exigência do Chrome Android)', v.muted && v.playsinline);

  const sc = await page.evaluate(() => ({ glb: window.__scene.glbUrl, fov: window.__scene.fov, size: window.__scene.size }));
  check('a cena recebeu a URL do GLB original do X-Bacon', /\/models\/x-bacon\/model\.glb\?v=2$/.test(sc.glb), sc.glb);
  check('a perspectiva 3D é ajustada ao vídeo (FOV e tamanho do canvas)', sc.fov > 40 && sc.fov < 80 && sc.size[0] === 390 && sc.size[1] === 844, `fov=${sc.fov?.toFixed(1)}`);
  check('o hambúrguer entra posicionado no centro ao abrir', (await calls(page)).some((c) => c[0] === 'place'));
  check('o #app fica inerte e a página não rola atrás da câmera', await page.evaluate(() => document.getElementById('app').inert && document.body.classList.contains('is-locked')));

  const other = await page.evaluate(() => ({ imgs: document.querySelectorAll('.arcam img, .arcam picture').length, vids: document.querySelectorAll('.arcam video').length, canv: document.querySelectorAll('.arcam canvas').length, mv: document.querySelectorAll('model-viewer').length }));
  check('sem imagem estática, sem model-viewer; só 1 vídeo (câmera) e 1 canvas (3D)', other.imgs === 0 && other.vids === 1 && other.canv === 1 && other.mv === 0);

  // sem rotação automática
  const before = (await calls(page)).length;
  await page.waitForTimeout(1200);
  check('nenhuma rotação automática: parado, nada muda a cena', (await calls(page)).length === before && !(await calls(page)).slice(before).some((c) => c[0] === 'setYaw'));

  /* ---- posicionamento manual com gestos reais de toque (CDP) ---- */
  const cdp = await context.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });

  await touch('touchStart', [[300, 600]]); await touch('touchEnd', []);
  await page.waitForTimeout(80);
  const afterTap = (await calls(page)).slice(before);
  check('toque rápido escolhe onde colocar (place no ponto tocado)', afterTap.some((c) => c[0] === 'place' && c[1] > 0.3), JSON.stringify(afterTap));

  const b2 = (await calls(page)).length;
  await touch('touchStart', [[200, 500]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[200 - i * 15, 500 - i * 10]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(80);
  const drag = (await calls(page)).slice(b2).filter((c) => c[0] === 'setPosition');
  check('arrastar com um dedo move o hambúrguer', drag.length >= 3 && drag.at(-1)[1] < drag[0][1], `${drag.length} movimentos`);
  check('arrastar não é confundido com toque (não reposiciona com place)', !(await calls(page)).slice(b2).some((c) => c[0] === 'place'));

  const b3 = (await calls(page)).length;
  await touch('touchStart', [[150, 400], [250, 400]]);
  for (let i = 1; i <= 5; i++) await touch('touchMove', [[150 - i * 12, 400], [250 + i * 12, 400]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(80);
  const pinch = (await calls(page)).slice(b3).filter((c) => c[0] === 'setScale');
  check('pinça aumenta o tamanho', pinch.length > 0 && pinch.at(-1)[1] > 1.25, `→ ${pinch.at(-1)?.[1]}`);

  const b4 = (await calls(page)).length;
  await touch('touchStart', [[150, 400], [250, 400]]);
  for (let i = 1; i <= 6; i++) { const a = i * 0.12; await touch('touchMove', [[200 - 50 * Math.cos(a), 400 - 50 * Math.sin(a)], [200 + 50 * Math.cos(a), 400 + 50 * Math.sin(a)]]); }
  await touch('touchEnd', []);
  await page.waitForTimeout(80);
  const twist = (await calls(page)).slice(b4).filter((c) => c[0] === 'setYaw');
  check('girar dois dedos gira o hambúrguer', twist.length > 0 && Math.abs(twist.at(-1)[1]) > 0.3, `yaw=${twist.at(-1)?.[1]}`);

  /* ---- controles na tela ---- */
  await page.fill('[data-arcam-size]', '200');
  await page.dispatchEvent('[data-arcam-size]', 'input');
  check('controle de tamanho (slider) funciona', (await calls(page)).some((c) => c[0] === 'setScale' && c[1] === 2));
  await page.fill('[data-arcam-yaw]', '90');
  await page.dispatchEvent('[data-arcam-yaw]', 'input');
  check('controle de giro (slider) funciona', (await calls(page)).some((c) => c[0] === 'setYaw' && Math.abs(c[1] + Math.PI / 2) < 0.01));
  await page.click('[data-arcam-toggle]');
  check('"Remover" tira o hambúrguer; o botão vira "Colocar"', (await calls(page)).some((c) => c[0] === 'remove') && (await page.textContent('[data-arcam-toggle]')) === 'Colocar');
  await page.click('[data-arcam-toggle]');
  check('"Colocar" devolve o hambúrguer', (await page.textContent('[data-arcam-toggle]')) === 'Remover');
  const b5 = (await calls(page)).length;
  await page.click('[data-arcam-center]');
  check('"Centralizar" reposiciona', (await calls(page)).slice(b5).some((c) => c[0] === 'place'));
  check('aviso honesto: sobreposição sem rastreamento espacial', /não fica preso à mesa/.test(await page.textContent('[data-arcam-note]')));

  await page.screenshot({ path: '/home/claude/backup/proof/android-ar-overlay-390x844.png' });

  /* ---- teclado ---- */
  await page.focus('.arcam__canvas');
  const b6 = (await calls(page)).length;
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('+'); await page.keyboard.press(']');
  const keys = (await calls(page)).slice(b6).map((c) => c[0]);
  check('teclado: setas movem, + aumenta, ] gira', keys.includes('setPosition') && keys.includes('setScale') && keys.includes('setYaw'));

  /* ---- chamar de novo não duplica ---- */
  await page.evaluate(() => window.__open());
  check('abrir de novo não cria um segundo overlay nem pede outra câmera', await page.evaluate(() => document.querySelectorAll('.arcam').length === 1 && window.__gum.length === 1));

  /* ---- encerramento ---- */
  const tracks = () => page.evaluate(() => window.__tracks.map((t) => t.readyState));
  check('antes de fechar: trilha da câmera está "live"', (await tracks()).every((s) => s === 'live'));
  await page.click('.arcam__top [data-arcam-close]');
  await page.waitForTimeout(150);
  const closed = await page.evaluate(() => ({
    overlay: !!document.querySelector('.arcam'), inert: document.getElementById('app').inert,
    locked: document.body.classList.contains('is-locked'), cls: document.documentElement.classList.contains('arcam-open'),
    disposed: window.__scene.disposed, focus: document.activeElement?.id, histArcam: !!history.state?.arcam,
  }));
  check('fechar: todas as trilhas da câmera são encerradas ("ended")', (await tracks()).length > 0 && (await tracks()).every((s) => s === 'ended'), (await tracks()).join(','));
  check('fechar: overlay removido, página destravada e #app ativo de novo', !closed.overlay && !closed.inert && !closed.locked && !closed.cls);
  check('fechar: o WebGL/cena é descartado exatamente uma vez', closed.disposed === 1);
  check('fechar: o foco volta ao botão "Ver na minha mesa"', closed.focus === 'open');
  check('fechar: o histórico do navegador não fica com entrada da câmera', !closed.histArcam);
  check('sem erros de JavaScript no fluxo completo', errors.length === 0, errors.join(' | '));
  await context.close();
}

/* ================= 2. Botão voltar do Android e Esc ================= */
{
  const { page, context } = await newPage();
  await page.click('#open'); await waitState(page, 'ready');
  await page.goBack();
  await page.waitForTimeout(250);
  check('botão voltar do Android fecha a câmera e a trilha é encerrada', await page.evaluate(() => !document.querySelector('.arcam') && window.__tracks.every((t) => t.readyState === 'ended')));
  await page.click('#open'); await waitState(page, 'ready');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('Esc fecha a câmera', await page.evaluate(() => !document.querySelector('.arcam') && window.__tracks.every((t) => t.readyState === 'ended')));
  check('reabrir depois de fechar funciona (nova câmera)', await (async () => { await page.click('#open'); await waitState(page, 'ready'); return page.evaluate(() => window.__gum.length === 3); })());
  await context.close();
}

/* ================= 3. Erros tratados ================= */
{
  const { page, context } = await newPage({ gumFail: 'NotAllowedError' });
  await page.click('#open');
  await page.waitForFunction(() => document.querySelector('.arcam')?.dataset.arcamState === 'error');
  const e = await page.evaluate(() => ({ title: document.querySelector('[data-arcam-error-title]').textContent, text: document.querySelector('[data-arcam-error-text]').textContent, hidden: document.querySelector('[data-arcam-error]').hidden, panel: document.querySelector('[data-arcam-panel]').hidden, vidSrc: !!document.querySelector('.arcam__video').srcObject, canvasPlaced: !!window.__scene }));
  check('permissão negada: mensagem clara em português, com instrução', !e.hidden && /bloqueada/.test(e.title) && /permita/i.test(e.text), e.title);
  check('permissão negada: nenhuma câmera falsa, nenhum 3D, nenhum controle', !e.vidSrc && !e.canvasPlaced && e.panel);
  await page.evaluate(() => { window.__gumFail = null; });
  await page.click('[data-arcam-retry]');
  await waitState(page, 'ready');
  check('"Tentar novamente" depois de liberar a permissão abre a câmera', await page.evaluate(() => document.querySelector('[data-arcam-error]').hidden && window.__gum.length === 2));
  await context.close();
}
{
  const { page, context } = await newPage({ gumFail: 'NotFoundError' });
  await page.click('#open');
  await page.waitForFunction(() => document.querySelector('.arcam')?.dataset.arcamState === 'error');
  check('aparelho sem câmera: mensagem específica', /Nenhuma câmera/.test(await page.textContent('[data-arcam-error-title]')));
  await context.close();
}
{
  const { page, context } = await newPage();
  await page.evaluate(() => window.__openFailingScene());
  await page.waitForFunction(() => document.querySelector('.arcam')?.dataset.arcamState === 'error');
  check('falha ao carregar o GLB/3D: mensagem clara', /hambúrguer 3D/.test(await page.textContent('[data-arcam-error-title]')));
  check('falha do 3D: a câmera NÃO é trocada por visualizador falso', await page.evaluate(() => document.querySelectorAll('.arcam img, model-viewer').length === 0));
  await page.click('.arcam__error [data-arcam-close]');
  await page.waitForTimeout(100);
  check('falha do 3D: ao fechar a câmera é encerrada', await page.evaluate(() => !document.querySelector('.arcam') && window.__tracks.every((t) => t.readyState === 'ended')));
  await context.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA, permissions: ['camera'] });
  const page = await ctx.newPage();
  await page.addInitScript(() => { Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null }); });
  await page.goto(base + '/');
  await page.click('#open');
  await page.waitForFunction(() => document.querySelector('.arcam')?.dataset.arcamState === 'error');
  check('sem WebGL: mensagem clara e a câmera nem é pedida', /3D/.test(await page.textContent('[data-arcam-error-title]')) && (await page.evaluate(() => window.__gum.length)) === 0);
  await ctx.close();
}

/* ================= 4. VLibras ================= */
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA, permissions: ['camera'] });
  const page = await context.newPage();
  let scriptHits = 0;
  await context.route('https://vlibras.gov.br/app/vlibras-plugin.js', (route) => {
    scriptHits++;
    route.fulfill({ contentType: 'text/javascript', body: `window.VLibras={Widget:function(root){window.__vl=(window.__vl||0)+1;window.__vlRoot=root;var b=document.querySelector('[vw-access-button]');var w=document.querySelector('[vw-plugin-wrapper]');w.style.cssText='display:none;position:fixed;right:0;top:0;width:280px;height:100vh;background:#223';if(b){b.setAttribute('data-ready','1');b.style.cssText='position:fixed;right:0;top:50%;width:48px;height:48px;background:#06f';b.addEventListener('click',function(){w.style.display=w.style.display==='none'?'block':'none'})}}};` });
  });
  await page.goto(base + '/');
  await page.evaluate(() => window.__initVLibras({ immediate: true }));
  await page.evaluate(() => Promise.all([window.__initVLibras({ immediate: true }), window.__initVLibras()]));
  await page.waitForFunction(() => window.__vl === 1);
  const vl = await page.evaluate(() => ({ roots: document.querySelectorAll('[vw]').length, buttons: document.querySelectorAll('[vw-access-button]').length, scripts: document.querySelectorAll('script[src*="vlibras-plugin.js"]').length, calls: window.__vl, root: window.__vlRoot, ready: document.querySelector('[vw-access-button]').dataset.ready }));
  check('VLibras: 1 bloco, 1 botão, 1 script e 1 widget mesmo com 3 inicializações', vl.roots === 1 && vl.buttons === 1 && vl.scripts === 1 && vl.calls === 1 && scriptHits === 1, JSON.stringify(vl));
  check('VLibras: usa o script e a raiz oficiais de vlibras.gov.br', vl.root === 'https://vlibras.gov.br/app' && vl.ready === '1');
  const reach = await page.evaluate(() => { const b = document.getElementById('open').getBoundingClientRect(); const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return el?.id === 'open'; });
  check('VLibras: o botão do cardápio continua clicável (widget não cobre)', reach);
  check('VLibras: sem painel aberto, o X não aparece', await page.evaluate(() => document.getElementById('vlibrasClose').hidden));
  await page.click('[vw-access-button]');
  await page.waitForFunction(() => !document.getElementById('vlibrasClose').hidden);
  check('VLibras: ao abrir o avatar aparece o botão X (Fechar)', await page.evaluate(() => document.getElementById('vlibrasClose').getAttribute('aria-label') === 'Fechar o VLibras'));
  await page.click('#vlibrasClose');
  await page.waitForFunction(() => document.getElementById('vlibrasClose').hidden && getComputedStyle(document.querySelector('[vw-plugin-wrapper]')).display === 'none');
  check('VLibras: o X fecha o avatar e some', true);
  await page.click('[vw-access-button]');
  await page.waitForFunction(() => !document.getElementById('vlibrasClose').hidden);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('vlibrasClose').hidden);
  check('VLibras: Esc também fecha e dá para reabrir', true);
  await page.click('#open'); await waitState(page, 'ready');
  const hidden = await page.evaluate(() => getComputedStyle(document.querySelector('[vw]')).display);
  check('VLibras: some enquanto a câmera/RA está aberta (não interfere)', hidden === 'none', hidden);
  await page.click('.arcam__top [data-arcam-close]'); await page.waitForTimeout(150);
  check('VLibras: volta ao fechar a câmera', (await page.evaluate(() => getComputedStyle(document.querySelector('[vw]')).display)) !== 'none');
  check('VLibras: o texto do cardápio continua selecionável para tradução', (await page.evaluate(() => getComputedStyle(document.getElementById('texto')).userSelect)) !== 'none');
  await context.close();
}
{
  const context = await browser.newContext();
  const page = await context.newPage();
  await context.route('https://vlibras.gov.br/**', (route) => route.abort());
  await page.goto(base + '/');
  const result = await page.evaluate(() => window.__initVLibras({ immediate: true }).then(() => 'resolveu'));
  check('VLibras fora do ar: a página segue normal (promessa resolve, sem erro)', result === 'resolveu');
  await context.close();
}

await browser.close();
server.close();

const modelHash = crypto.createHash('sha256').update(fs.readFileSync('public/models/x-bacon/model.glb')).digest('hex');
check('GLB original do X-Bacon intacto (SHA-256 igual ao do início do trabalho)', modelHash === '22d366bbffffb24a47e3f48029f0e0d523d950fa31b46a6ecc81a7c6d9a0bf3d', modelHash.slice(0, 12));

console.log(failures ? `\nFALHOU: ${failures} verificação(ões)` : '\nOK: testes de navegador (câmera de teste do Chromium; cena 3D simulada por duplo de teste)');
process.exit(failures ? 1 : 0);
