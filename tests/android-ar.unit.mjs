/**
 * Testes unitários do AR Android (Node puro, sem navegador).
 * Cobrem matemática de posicionamento, regras de erro e garantias estáticas do código.
 * NÃO substituem o teste em aparelho Android físico.
 */
import fs from 'node:fs';
import {
  DEG, SCALE_MIN, SCALE_MAX, SCALE_DEFAULT, CAMERA_HEIGHT_M, CAMERA_PITCH_DEG,
  clamp, clampScale, coverVerticalFov, pinchScale, normalizeAngle, angleDelta, yawFromTwist,
  rayPlaneHit, clampToPlane, deviceQuaternion, rotateVector,
} from '../src/lib/android-ar-math.js';
import { describeCameraError, requestRearCamera, isInAppBrowser, checkSupport, androidArButtonHtml, stopStream } from '../src/lib/android-ar.js';
import { androidSceneViewerIntent, cameraFallbackUrl, launchAndroidAr, androidSceneViewerHref } from '../src/lib/android-scene-viewer.js';
import { vlibrasMarkup, VLIBRAS_SCRIPT_URL, VLIBRAS_APP_URL } from '../src/lib/vlibras.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

/* ---- perspectiva: o FOV casa com o vídeo exibido em object-fit: cover ---- */
const fovPortrait = coverVerticalFov({ videoWidth: 720, videoHeight: 1280, screenWidth: 390, screenHeight: 844 });
check('FOV: vídeo vertical em tela vertical usa o campo todo (≈69°)', near(fovPortrait, 69, 0.01), fovPortrait.toFixed(2));
const fovLandscape = coverVerticalFov({ videoWidth: 1280, videoHeight: 720, screenWidth: 844, screenHeight: 390 });
check('FOV: paisagem corta em altura e fica menor que o lado maior', fovLandscape < 69 && fovLandscape > 30, fovLandscape.toFixed(2));
check('FOV: dimensões inválidas caem num valor seguro', coverVerticalFov({ videoWidth: 0, videoHeight: 0, screenWidth: 0, screenHeight: 0 }) === 62);

/* ---- tamanho e gestos ---- */
check('tamanho: limites mínimo e máximo respeitados', clampScale(0.01) === SCALE_MIN && clampScale(99) === SCALE_MAX && clampScale(1) === 1);
check('pinça: dedos 2× mais afastados dobram o tamanho', near(pinchScale(1, 100, 200), 2));
check('pinça: aproximar os dedos diminui', near(pinchScale(1, 200, 100), 0.5));
check('pinça: nunca passa do limite', pinchScale(3, 10, 1000) === SCALE_MAX && pinchScale(0.4, 1000, 10) === SCALE_MIN);
check('pinça: distância inicial inválida não quebra', pinchScale(1.5, 0, 50) === 1.5);
check('ângulo: normaliza para (-π, π]', near(normalizeAngle(3 * Math.PI), Math.PI) && near(normalizeAngle(-3 * Math.PI), Math.PI) && near(normalizeAngle(0.5), 0.5));
check('ângulo: menor diferença atravessa ±π', near(angleDelta(3.0, -3.0), 2 * Math.PI - 6.0));
check('giro: dedos no sentido horário da tela giram o objeto no sentido horário visto de cima', yawFromTwist(0, 0, 0.5) < 0);
check('giro: sem movimento dos dedos, sem rotação', near(yawFromTwist(1.2, 0.7, 0.7), 1.2));

/* ---- plano virtual ---- */
const cam = { x: 0, y: CAMERA_HEIGHT_M, z: 0 };
const centerDir = { x: 0, y: -Math.sin(CAMERA_PITCH_DEG * DEG), z: -Math.cos(CAMERA_PITCH_DEG * DEG) };
const hit = rayPlaneHit(cam, centerDir);
check('plano: o centro da tela cai ~0,72 m à frente', hit && near(hit.x, 0) && near(-hit.z, CAMERA_HEIGHT_M / Math.tan(CAMERA_PITCH_DEG * DEG), 1e-9), hit && (-hit.z).toFixed(3));
check('plano: raio apontando para cima ou horizontal não acerta o chão', rayPlaneHit(cam, { x: 0, y: 0.2, z: -1 }) === null && rayPlaneHit(cam, { x: 0, y: 0, z: -1 }) === null);
const far = clampToPlane({ x: 0, z: -50 });
check('plano: distância máxima limitada', near(Math.hypot(far.x, far.z), 4));
const nearP = clampToPlane({ x: 0.01, z: 0.01 });
check('plano: distância mínima limitada', near(Math.hypot(nearP.x, nearP.z), 0.15));
check('plano: ponto na origem não gera NaN', Number.isFinite(clampToPlane({ x: 0, z: 0 }).z));
check('constantes: tamanho padrão dentro da faixa', SCALE_DEFAULT >= SCALE_MIN && SCALE_DEFAULT <= SCALE_MAX && clamp(5, 0, 3) === 3);

/* ---- giroscópio (opcional): direção em que a câmera traseira aponta ---- */
const look = (angles, screen = 0, offset = 0) => rotateVector(deviceQuaternion(angles, screen, offset), [0, 0, -1]);
const upright = look({ alpha: 0, beta: 90, gamma: 0 });
check('giroscópio: celular em pé, câmera olha horizontalmente para -Z', near(upright[0], 0, 1e-9) && near(upright[1], 0, 1e-9) && near(upright[2], -1, 1e-9), upright.map((n) => n.toFixed(3)).join(','));
const flat = look({ alpha: 0, beta: 0, gamma: 0 });
check('giroscópio: celular deitado, câmera olha para baixo', near(flat[1], -1, 1e-9), flat.map((n) => n.toFixed(3)).join(','));
const tilted = look({ alpha: 0, beta: 45, gamma: 0 });
check('giroscópio: inclinado 45° olha 45° para baixo', near(tilted[1], -Math.sin(45 * DEG), 1e-9) && near(tilted[2], -Math.cos(45 * DEG), 1e-9));
const turned = look({ alpha: 90, beta: 90, gamma: 0 });
check('giroscópio: girar 90° (alpha) leva o olhar para o lado', near(Math.abs(turned[0]), 1, 1e-9));
const zeroed = look({ alpha: 137, beta: 90, gamma: 0 }, 0, 137);
check('giroscópio: o deslocamento de alpha zera a direção inicial', near(zeroed[2], -1, 1e-9));

/* ---- erros de câmera ---- */
const deny = describeCameraError({ name: 'NotAllowedError' });
check('erro: permissão negada orienta a liberar a câmera e permite tentar de novo', deny.code === 'permission' && /permita/i.test(deny.text) && deny.retry);
check('erro: sem câmera', describeCameraError({ name: 'NotFoundError' }).code === 'no-camera');
check('erro: câmera em uso', describeCameraError({ name: 'NotReadableError' }).code === 'busy');
check('erro: genérico mantém mensagem clara', describeCameraError(new Error('x')).code === 'camera');
check('erro: navegador embutido recebe a dica do Chrome', /Chrome/.test(describeCameraError({ name: 'NotAllowedError' }, { inApp: true }).text));
check('navegador embutido: detecta Instagram e WebView; Chrome normal não', isInAppBrowser('Mozilla/5.0 (Linux; Android 14; wv) Instagram 300') && !isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36'));

const fakeDoc = { createElement: () => ({ getContext: () => ({ getExtension: () => null }) }) };
check('suporte: sem HTTPS é recusado com mensagem', checkSupport({ win: { isSecureContext: false }, nav: { mediaDevices: { getUserMedia() {} } }, doc: fakeDoc }).code === 'insecure');
check('suporte: sem getUserMedia é recusado', checkSupport({ win: { isSecureContext: true }, nav: {}, doc: fakeDoc }).code === 'no-api');
check('suporte: sem WebGL é recusado', checkSupport({ win: { isSecureContext: true }, nav: { mediaDevices: { getUserMedia() {} } }, doc: { createElement: () => ({ getContext: () => null }) } }).code === 'no-webgl');
check('suporte: com HTTPS, câmera e WebGL segue', checkSupport({ win: { isSecureContext: true }, nav: { mediaDevices: { getUserMedia() {} } }, doc: fakeDoc }).ok === true);

/* ---- requestRearCamera: câmera traseira e fallback de restrições ---- */
const seen = [];
const md = { getUserMedia: async (c) => { seen.push(c); if (seen.length < 3) { const e = new Error('x'); e.name = 'OverconstrainedError'; throw e; } return { id: 'stream' }; } };
const stream = await requestRearCamera(md);
check('câmera: pede facingMode environment (traseira) primeiro, sem áudio', seen[0].video.facingMode.ideal === 'environment' && seen[0].audio === false);
check('câmera: relaxa as restrições se o aparelho não atende', stream.id === 'stream' && seen.length === 3 && seen[2].video === true);
let denied = 0;
try { await requestRearCamera({ getUserMedia: async () => { denied++; const e = new Error('n'); e.name = 'NotAllowedError'; throw e; } }); } catch (e) { check('câmera: permissão negada falha na hora, sem insistir', e.name === 'NotAllowedError' && denied === 1); }
let stopped = 0;
stopStream({ getTracks: () => [{ stop: () => stopped++ }, { stop: () => stopped++ }] });
check('câmera: stopStream encerra todas as trilhas', stopped === 2);

/* ---- botão do cardápio ---- */
const btn = androidArButtonHtml({ id: 'x-bacon', name: 'X-Bacon' });
check('botão: é <button> direto no cardápio, com o texto "Ver na minha mesa"', /^<button /.test(btn) && btn.includes('data-android-ar="x-bacon"') && btn.includes('Ver na minha mesa') && !btn.includes('intent://') && !btn.includes('href='));


/* ---- Android: câmera nativa (Scene Viewer) como caminho principal ---- */
const intent = androidSceneViewerIntent({ glbUrl: 'https://x.app/models/x-bacon/model.glb?v=2', title: 'X-Bacon', fallbackUrl: cameraFallbackUrl('https://x.app/?a=1', 'x-bacon') });
check('Scene Viewer: intent ar_only para o ARCore com o GLB', intent.startsWith('intent://arvr.google.com/scene-viewer/1.0?') && intent.includes('mode=ar_only') && intent.includes('package=com.google.ar.core') && intent.endsWith(';end;'));
check('Scene Viewer: permite mover, girar e ajustar o tamanho (resizable=true)', intent.includes('resizable=true'));
check('Scene Viewer: se não existir, o retorno reabre o cardápio com a câmera do site', decodeURIComponent(intent.match(/S\.browser_fallback_url=([^;]+);/)[1]) === 'https://x.app/?a=1#ar-camera=x-bacon');
let nav = null, inPage = 0;
launchAndroidAr({ product: { id: 'x-bacon', name: 'X-Bacon' }, glbPath: '/models/x-bacon/model.glb?v=2', openInPageCamera: () => inPage++, navigate: (h) => { nav = h; }, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36', pageUrl: 'https://x.app/' });
check('toque no Chrome Android navega para o Scene Viewer (câmera nativa)', nav?.startsWith('intent://arvr.google.com/scene-viewer') && inPage === 0);
nav = null;
launchAndroidAr({ product: { id: 'x-bacon', name: 'X-Bacon' }, glbPath: '/models/x-bacon/model.glb', openInPageCamera: () => inPage++, navigate: (h) => { nav = h; }, userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) Instagram 300', pageUrl: 'https://x.app/' });
check('navegador embutido (Instagram/WhatsApp) usa a câmera dentro do site', nav === null && inPage === 1);

/* ---- VLibras ---- */
const markup = vlibrasMarkup();
check('VLibras: marcação oficial (vw, botão de acesso, wrapper)', markup.includes('vw class="enabled"') && markup.includes('vw-access-button') && markup.includes('vw-plugin-wrapper') && markup.includes('vw-plugin-top-wrapper'));
check('VLibras: script e app oficiais em vlibras.gov.br', VLIBRAS_SCRIPT_URL === 'https://vlibras.gov.br/app/vlibras-plugin.js' && VLIBRAS_APP_URL === 'https://vlibras.gov.br/app');

/* ---- garantias estáticas do código Android ---- */
const read = (p) => fs.readFileSync(p, 'utf8');
const ar = read('src/lib/android-ar.js');
const scene = read('src/lib/android-ar-scene.js');
const gest = read('src/lib/android-ar-gestures.js');
const androidAll = ar + scene + gest + read('src/lib/android-ar-math.js');
for (const forbidden of ['scene-viewer', 'com.google.ar.core', 'immersive-ar', 'requestSession', 'model-viewer', 'ar_preferred', 'googlequicksearchbox', 'autoRotate', 'auto-rotate', 'OrbitControls', 'capture.mp4', 'poster=', '.mp4', 'new Image(']) {
  check(`código Android não contém "${forbidden}"`, !androidAll.includes(forbidden));
}
check('câmera real: usa getUserMedia pelas APIs do navegador', ar.includes('getUserMedia') && ar.includes("facingMode: { ideal: 'environment' }"));
check('vídeo vem de srcObject (stream ao vivo), nunca de arquivo', ar.includes('video.srcObject = stream') && !/video\.src\s*=/.test(ar));
check('cena: usa o GLB recebido pelo botão (sem outro modelo embutido)', scene.includes('new GLTFLoader().load(glbUrl') && !/\.glb['"`]/.test(scene));
check('cena: fundo transparente (alpha) para ver a câmera por baixo', scene.includes('alpha: true') && scene.includes('setClearColor(0x000000, 0)') && !scene.includes('scene.background'));
check('cena: nenhuma rotação automática no loop (só renderiza sob demanda)', !/rotation\.y\s*\+=/.test(scene) && !/\.rotateY\(/.test(scene));
check('encerramento: para trilhas, solta srcObject e descarta o WebGL', ar.includes('stopStream(stream)') && ar.includes('video.srcObject = null') && scene.includes('forceContextLoss()') && scene.includes('renderer.dispose()'));
check('Android: o botão voltar fecha a câmera (history/popstate)', ar.includes('pushState') && ar.includes('popstate'));
check('VLibras escondido enquanto a câmera está aberta', read('src/style.css').includes('.arcam-open [vw]') && ar.includes("classList.add('arcam-open')"));

const mainJs = read('src/main.js');
check('main.js: o clique Android só vale quando android === true', mainJs.includes("android ? event.target.closest('[data-android-ar]') : null"));
const androidBlock = mainJs.slice(mainJs.indexOf('if (androidBtn) {'), mainJs.indexOf('const arBtn = event.target.closest'));
check('main.js: o bloco Android abre a câmera in-page e nunca o modal 3D nem o Scene Viewer', androidBlock.includes('openAndroidAr(') && !androidBlock.includes('launchAndroidAr') && !androidBlock.includes('arViewer.open') && !androidBlock.includes('openDetails'));
check('main.js: importa o módulo in-page (alias openAndroidCamera) e passa o GLB do produto', mainJs.includes("from './lib/android-ar.js'") && mainJs.includes('openAndroidAr as openAndroidCamera') && mainJs.includes('openAndroidCamera({ product, glbUrl:'));
check('main.js: sem WebXR, sem pré-verificação e sem preload do módulo antigo', !mainJs.includes('android-webxr.js') && !mainJs.includes('openAndroidWebXr') && !mainJs.includes('preflightWebXr') && !mainJs.includes('android-webxr-scene.js'));

const androidNoteStart = mainJs.indexOf('? `${androidArLink(item)}');
const androidNote = androidNoteStart === -1 ? '' : mainJs.slice(androidNoteStart, mainJs.indexOf('data-open-ar', androidNoteStart));
check('nota Android: cita HTTPS, autorização da câmera, posicionamento manual e ausência de detecção de superfícies', androidNote.includes('HTTPS') && /autoriza|permiss/i.test(androidNote) && /c[âa]mera/i.test(androidNote) && /posicionamento\s+(é\s+)?manual/i.test(androidNote) && /n[ãa]o h[áa] detec[çc][ãa]o autom[áa]tica/i.test(androidNote), androidNote.length ? '' : 'nota não encontrada');
check('nota Android: não exige ARCore', androidNote.length > 0 && !/ARCore/.test(androidNote));

/* ---- correções de segurança: intent, câmera no erro, wakeLock, hash malformado ---- */
const showErrorSrc = ar.slice(ar.indexOf('function showError('), ar.indexOf('/* ---- encerramento'));
check('segurança: "Abrir no Chrome" não interpola search/hash e fixa scheme=https', showErrorSrc.length > 0 && !showErrorSrc.includes('${url.search}') && !showErrorSrc.includes('${url.hash}') && showErrorSrc.includes('scheme=https'));
check('segurança: "Abrir no Chrome" aponta só host + caminho', showErrorSrc.includes('intent://${url.host}${url.pathname}#Intent;') && showErrorSrc.includes('package=com.android.chrome'));
check('erro irrecuperável: encerra o stream e solta o vídeo (Tentar novamente reabre)', /stopStream\(stream\)/.test(showErrorSrc) && showErrorSrc.includes('video.srcObject = null'));
check('erro irrecuperável: não chama stopStream sem checar o stream', /if \(stream\)/.test(showErrorSrc));
const wakeStart = ar.indexOf('const lock = await');
const wakeSrc = ar.slice(wakeStart - 120, wakeStart + 420);
check('wakeLock: fechar durante o pedido libera a trava e sai do start', wakeStart > 0 && wakeSrc.includes('if (stale())') && wakeSrc.includes('lock?.release?.()') && /if \(stale\(\)\)[^\n]*return;/.test(wakeSrc));
const releaseSrc = ar.slice(ar.indexOf('function releaseWakeLock('), ar.indexOf('function showError('));
check('wakeLock: releaseWakeLock solta o sentinel e zera a referência', releaseSrc.includes('wakeLock?.') === false && releaseSrc.includes('lock?.release?.()') && releaseSrc.includes('wakeLock = null'));
check('wakeLock: erro irrecuperável também solta a trava de tela', /releaseWakeLock\(\)/.test(showErrorSrc));
const closeSrc = ar.slice(ar.indexOf('function close('), ar.indexOf('/* ---- câmera + cena'));
check('wakeLock: close() solta a trava', /releaseWakeLock\(\)/.test(closeSrc) && !/wakeLock\?\.release/.test(closeSrc));
check('wakeLock: "Tentar novamente" solta o sentinel anterior antes de pedir outro', /releaseWakeLock\(\);[^\r\n]*\r?\n\s*try \{\r?\n\s*const lock = await nav\.wakeLock/.test(ar));
check('main.js: hash malformado não derruba o módulo (decode dentro de try/catch)', /try\s*\{[\s\S]*?decodeURIComponent\(location\.hash\)[\s\S]*?\}\s*catch/.test(mainJs));

console.log(failures ? `\nFALHOU: ${failures} verificação(ões)` : '\nOK: testes unitários Android/VLibras');
process.exit(failures ? 1 : 0);
