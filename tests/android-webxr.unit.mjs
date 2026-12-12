/**
 * Testes unitários da RA Android via WebXR (Node puro, sem navegador).
 * Cobrem detecção de suporte, parâmetros da sessão, mensagens de erro, gestos e garantias
 * estáticas do código. NÃO substituem o teste em aparelho Android físico com ARCore.
 */
import fs from 'node:fs';
import {
  XR_SCALE_MIN, XR_SCALE_MAX, XR_SCALE_DEFAULT, clampXrScale, xrPinchScale, xrTwistYaw,
  surfaceUpY, isHorizontalSurface, xrSessionInit, probeWebXr, describeXrError, androidXrButtonHtml, isInAppBrowser,
} from '../src/lib/android-webxr.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const read = (p) => fs.readFileSync(p, 'utf8');

/* ---- sessão ---- */
const root = { id: 'overlay' };
const init = xrSessionInit(root);
check('sessão: hit-test é OBRIGATÓRIO (sem superfície real não há RA)', init.requiredFeatures.includes('hit-test'));
check('sessão: dom-overlay é opcional e usa a camada do cardápio', init.optionalFeatures.includes('dom-overlay') && init.domOverlay.root === root);
check('sessão: não pede recursos que não usa', !init.requiredFeatures.includes('camera-access') && !init.optionalFeatures.includes('camera-access'));

/* ---- suporte ---- */
const okXr = { isSessionSupported: async (mode) => mode === 'immersive-ar' };
const chromeUa = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
check('suporte: Chrome com immersive-ar → ok', (await probeWebXr({ win: { isSecureContext: true }, nav: { xr: okXr, userAgent: chromeUa } })).ok === true);
const noXr = await probeWebXr({ win: { isSecureContext: true }, nav: { userAgent: chromeUa } });
check('suporte: sem navigator.xr → aviso claro, sem alternativa automática', !noXr.ok && noXr.code === 'no-webxr' && /WebXR/.test(noXr.text));
const arNo = await probeWebXr({ win: { isSecureContext: true }, nav: { xr: { isSessionSupported: async () => false }, userAgent: chromeUa } });
check('suporte: immersive-ar não suportado → aviso de incompatibilidade', !arNo.ok && arNo.code === 'ar-unsupported');
const arThrows = await probeWebXr({ win: { isSecureContext: true }, nav: { xr: { isSessionSupported: async () => { throw new Error('x'); } }, userAgent: chromeUa } });
check('suporte: isSessionSupported com erro → tratado como incompatível', !arThrows.ok);
check('suporte: http (sem HTTPS) → exige conexão segura', (await probeWebXr({ win: { isSecureContext: false }, nav: { xr: okXr, userAgent: chromeUa } })).code === 'insecure');
const inApp = await probeWebXr({ win: { isSecureContext: true }, nav: { userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) Instagram 300' } });
check('suporte: navegador do Instagram/WhatsApp → orienta abrir no Chrome', !inApp.ok && inApp.inApp && /Chrome/.test(inApp.text));
check('in-app: detecta WebView', isInAppBrowser('Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit') && !isInAppBrowser(chromeUa));

/* ---- erros da sessão ---- */
const err = (name) => Object.assign(new Error(name), { name });
check('erro: permissão negada → explica como liberar e permite tentar de novo', describeXrError(err('NotAllowedError')).code === 'permission' && describeXrError(err('NotAllowedError')).retry);
check('erro: hit-test indisponível → incompatível, sem simular superfície', describeXrError(err('NotSupportedError')).code === 'hit-test-unsupported' && !describeXrError(err('NotSupportedError')).retry);
check('erro: sessão já em uso', describeXrError(err('InvalidStateError')).code === 'busy');
check('erro: falha desconhecida → mensagem genérica com nova tentativa', describeXrError(err('Whatever')).code === 'session' && describeXrError(err('Whatever')).retry);
check('erro: nenhuma mensagem sugere Scene Viewer', !['NotAllowedError', 'NotSupportedError', 'InvalidStateError', 'X'].some((n) => /Scene Viewer/i.test(describeXrError(err(n)).text)));

/* ---- superfícies ---- */
check('superfície: pose identidade (mesa) é horizontal', near(surfaceUpY({ x: 0, y: 0, z: 0, w: 1 }), 1) && isHorizontalSurface({ x: 0, y: 0, z: 0, w: 1 }));
const wall = { x: Math.sin(Math.PI / 4), y: 0, z: 0, w: Math.cos(Math.PI / 4) };
check('superfície: parede (90°) é rejeitada', near(surfaceUpY(wall), 0, 1e-9) && !isHorizontalSurface(wall));
const tilt20 = { x: Math.sin(10 * Math.PI / 180), y: 0, z: 0, w: Math.cos(10 * Math.PI / 180) };
check('superfície: 20° de inclinação ainda vale', isHorizontalSurface(tilt20));
const yawOnly = { x: 0, y: Math.sin(0.6), z: 0, w: Math.cos(0.6) };
check('superfície: giro em Y não muda a horizontalidade', isHorizontalSurface(yawOnly));

/* ---- gestos ---- */
check('tamanho: padrão é o tamanho real do GLB (1 = 100%)', XR_SCALE_DEFAULT === 1);
check('tamanho: limites', clampXrScale(0.01) === XR_SCALE_MIN && clampXrScale(99) === XR_SCALE_MAX);
check('pinça: dobrar a distância dobra o tamanho', near(xrPinchScale(1, 100, 200), 2));
check('pinça: distância inválida não quebra', xrPinchScale(1.2, 0, 50) === 1.2);
check('giro: sem movimento, sem rotação', near(xrTwistYaw(0.7, 1, 1), 0.7));
check('giro: horário na tela → yaw negativo', xrTwistYaw(0, 0, 0.4) < 0);

/* ---- botão ---- */
const btn = androidXrButtonHtml({ id: 'x-bacon', name: 'X-Bacon' });
check('botão: <button data-android-ar> sem intent nem href', btn.startsWith('<button ') && btn.includes('data-android-ar="x-bacon"') && !btn.includes('intent://') && !btn.includes('href='));
check('botão: mantém o texto "Ver na minha mesa"', btn.includes('Ver na minha mesa'));

/* ---- garantias estáticas ---- */
const ctl = read('src/lib/android-webxr.js');
const scn = read('src/lib/android-webxr-scene.js');
const code = ctl + scn;
check('WebXR: requestSession(\'immersive-ar\') dentro do fluxo de toque', ctl.includes("nav.xr.requestSession('immersive-ar'"));
check('WebXR: hit-test real (viewer + toque)', scn.includes('requestHitTestSource({ space: viewerSpace })') && scn.includes('getHitTestResults(hitSource)') && scn.includes('requestHitTestSourceForTransientInput'));
check('WebXR: renderer Three.js ligado à sessão', scn.includes('renderer.xr.enabled = true') && scn.includes('renderer.xr.setSession(session)') && scn.includes('setAnimationLoop'));
check('WebXR: perda de rastreamento tratada', scn.includes('getViewerPose(refSpace)') && scn.includes('emulatedPosition') && ctl.includes('Rastreamento perdido'));
check('WebXR: toques nos controles não colocam o produto (beforexrselect)', ctl.includes("'beforexrselect'") && ctl.includes('preventDefault'));
check('WebXR: encerra e limpa (end, setAnimationLoop(null), cancel, dispose)', ctl.includes("addEventListener('end'") && scn.includes('setAnimationLoop(null)') && scn.includes('hitSource.cancel()') && scn.includes('renderer.dispose()'));
check('WebXR: colocação automática exige hit, aproximação só no botão', scn.includes('lock.sample(found ? reticlePos : null, time)') && scn.includes('if (state.surface) return placeAt(reticlePos);') && ctl.includes("event.target.closest('[data-xr-fix]') && scene.fixHere()"));
for (const forbidden of ['scene-viewer', 'com.google.ar.core', 'getUserMedia', 'srcObject', 'model-viewer', 'OrbitControls', 'autoRotate', 'location.href =', '.mp4']) {
  check(`WebXR: não usa ${forbidden}`, !code.includes(forbidden));
}
check('iPhone: ar-viewer.js não importa nada do Android', !read('src/lib/ar-viewer.js').includes('android-'));

/* ---- "Abrir no Chrome" (mensagem fora da câmera): mesmo intent seguro ---- */
const chromeHrefSrc = ctl.slice(ctl.indexOf('const chromeHref'), ctl.indexOf('box.innerHTML'));
check('intent: "Abrir no Chrome" não interpola search/hash e fixa scheme=https', chromeHrefSrc.length > 0 && !chromeHrefSrc.includes('${url.search}') && !chromeHrefSrc.includes('${url.hash}') && chromeHrefSrc.includes('scheme=https'));
check('intent: "Abrir no Chrome" aponta só host + caminho', chromeHrefSrc.includes('intent://${url.host}${url.pathname}#Intent;') && chromeHrefSrc.includes('package=com.android.chrome'));

console.log(failures ? `\nFALHOU: ${failures} verificação(ões)` : '\nOK: testes unitários WebXR Android');
process.exit(failures ? 1 : 0);
