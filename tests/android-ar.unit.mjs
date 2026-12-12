/**
 * Testes unitários do Google Scene Viewer e das garantias de integração.
 * NÃO substituem o teste em aparelho Android físico compatível com ARCore.
 */
import { androidModelPath } from '../src/lib/android-model.js';
import fs from 'node:fs';
import {
  androidSceneViewerIntent, androidSceneViewerHref, androidArLinkHtml, arUnavailableUrl, isInAppBrowser,
  isPublicGlb, glbCandidates, resolvePublicGlbUrl, initialGlbUrl, AR_UNAVAILABLE_MESSAGE,
} from '../src/lib/android-scene-viewer.js';
import { vlibrasMarkup, VLIBRAS_SCRIPT_URL, VLIBRAS_APP_URL } from '../src/lib/vlibras.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const parse = (intent) => {
  const [url, extras] = intent.split('#Intent;');
  return {
    url: new URL(url.replace('intent://', 'https://')),
    extras: Object.fromEntries(extras.split(';').filter((p) => p.includes('=')).map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)])),
  };
};

/* ---- intent ---- */
const glb = 'https://x.app/models/x-bacon/model.glb?v=2';
const fallback = arUnavailableUrl('https://x.app/?mesa=4#topo', 'x-bacon');
const intent = androidSceneViewerIntent({ glbUrl: glb, title: 'X Bacon & Cia', fallbackUrl: fallback });
const { url, extras } = parse(intent);
check('intent: endereço oficial do Scene Viewer', intent.startsWith('intent://arvr.google.com/scene-viewer/1.0?') && intent.endsWith(';end;'));
check('intent: AR-only com o pacote do Google Play Services para RA', url.searchParams.get('mode') === 'ar_only' && extras.package === 'com.google.ar.core');
check('intent: não mistura o app do Google nem ar_preferred', !intent.includes('googlequicksearchbox') && !intent.includes('ar_preferred'));
check('intent: scheme e action corretos', extras.scheme === 'https' && extras.action === 'android.intent.action.VIEW');
check('intent: GLB chega inteiro (com ?v=2)', url.searchParams.get('file') === glb);
check('intent: título codificado sem "+"', url.searchParams.get('title') === 'X Bacon & Cia' && intent.includes('title=X%20Bacon%20%26%20Cia'));
check('intent: tamanho real travado e superfície horizontal (padrão)', url.searchParams.get('resizable') === 'false' && !url.searchParams.has('enable_vertical_placement'));
check('fallback: volta à ficha do produto com aviso, preservando a query', decodeURIComponent(extras['S.browser_fallback_url']) === 'https://x.app/?mesa=4&ar-indisponivel=1#produto=x-bacon');
check('fallback: um "#Intent;" no link da página não altera o lançamento', (() => {
  const evil = androidSceneViewerIntent({ glbUrl: glb, title: 't', fallbackUrl: arUnavailableUrl('https://x.app/?q=;package=evil;#Intent;package=evil;end', 'x-bacon') });
  return evil.split('#Intent;').length === 2 && parse(evil).extras.package === 'com.google.ar.core';
})());
check('fallback: mensagem clara sobre compatibilidade', /ARCore/.test(AR_UNAVAILABLE_MESSAGE) && /Google Play Services para RA/.test(AR_UNAVAILABLE_MESSAGE));

/* ---- botão ---- */
const link = androidArLinkHtml({ id: 'x-bacon', name: 'X-Bacon' }, '/models/x-bacon/model.glb?v=2', 'https://x.app/');
check('botão: <a href=intent://> pronto antes do toque, texto "Ver na minha mesa"', /^<a [^>]*href="intent:\/\//.test(link) && link.includes('data-android-ar="x-bacon"') && link.includes('Ver na minha mesa'));
check('botão: href escapado em HTML', link.includes('&amp;mode=ar_only') && !link.includes('&mode='));

/* ---- GLB HTTPS ---- */
check('GLB: de página http usa o domínio público HTTPS', initialGlbUrl('/m.glb', 'http://localhost:5173/', 'https://pub.app') === 'https://pub.app/m.glb' && glbCandidates('/m.glb', 'http://localhost/', 'https://pub.app').every((u) => u.startsWith('https://')));
check('GLB: o href do produto sempre usa HTTPS', parse(androidSceneViewerHref({ id: 'a', name: 'A' }, '/m.glb', 'https://x.app/')).url.searchParams.get('file').startsWith('https://'));
const reply = (status, type, bytes = 'glTF') => async () => new Response(bytes, { status, headers: { 'content-type': type } });
check('GLB: aceita 200 + model/gltf-binary + cabeçalho glTF', await isPublicGlb(glb, reply(200, 'model/gltf-binary')));
check('GLB: recusa login/redirect, tipo errado e conteúdo que não é glTF', !(await isPublicGlb(glb, reply(401, 'text/html'))) && !(await isPublicGlb(glb, reply(200, 'text/html'))) && !(await isPublicGlb(glb, reply(200, 'model/gltf-binary', '<htm'))));
const resolved = await resolvePublicGlbUrl('/m.glb', { pageUrl: 'https://protegido.app/', publicOrigin: 'https://pub.app', fetchImpl: async (u) => (u.startsWith('https://pub.app') ? new Response('glTF', { status: 200, headers: { 'content-type': 'model/gltf-binary' } }) : new Response('', { status: 401 })) });
check('GLB: domínio protegido cai no domínio público', resolved === 'https://pub.app/m.glb');

check('navegador embutido: detecta Instagram e WebView; Chrome normal não', isInAppBrowser('Mozilla/5.0 (Linux; Android 14; wv) Instagram 300') && !isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36'));

/* ---- VLibras ---- */
const markup = vlibrasMarkup();
check('VLibras: marcação oficial (vw, botão de acesso, wrapper)', markup.includes('vw class="enabled"') && markup.includes('vw-access-button') && markup.includes('vw-plugin-wrapper') && markup.includes('vw-plugin-top-wrapper'));
check('VLibras: script e app oficiais em vlibras.gov.br', VLIBRAS_SCRIPT_URL === 'https://vlibras.gov.br/app/vlibras-plugin.js' && VLIBRAS_APP_URL === 'https://vlibras.gov.br/app');

/* ---- garantias estáticas do fluxo Android ---- */
const sv = read('src/lib/android-scene-viewer.js');
const mainJs = read('src/main.js');
const imports = mainJs.match(/from '[^']+'/g).join(' ');
check('Android usa WebXR e XR8', !imports.includes('android-scene-viewer.js') && mainJs.includes('openAndroidWebXr(') && mainJs.includes('openAndroidAr('));
for (const forbidden of ['getUserMedia', 'srcObject', 'WebGLRenderer', 'requestSession', "from 'three", 'data-arcam', 'DeviceOrientation']) {
  check(`fluxo Android sem "${forbidden}"`, !sv.includes(forbidden) && !mainJs.includes(forbidden));
}
for (const control of ['Centralizar', 'Acompanhar giro', 'data-arcam-size', 'data-arcam-yaw']) {
  check(`fluxo Android sem o controle antigo "${control}"`, !sv.includes(control) && !mainJs.includes(control));
}
check('main.js: o clique Android só vale quando android === true', mainJs.includes("android ? event.target.closest('[data-android-ar]') : null"));
for (const base of ['/', '/experiencias/brasa-burger/']) {
  for (const product of JSON.parse(read('src/data/menu.json')).items.filter(i => i.model3d?.status === 'ready')) {
    product.model3d.glb = base + product.model3d.glb.slice(1);
    const android = androidModelPath(product);
    const path = `${base}models/${product.id}/model-android.glb?v=${product.model3d.assetVersion}-web1`;
    check(`GLB Android ${product.name} em ${base}`, android === path);
  }
}
check('main.js: hash malformado não derruba o módulo (decode dentro de try/catch)', /try\s*\{[\s\S]*?decodeURIComponent\(location\.hash\)[\s\S]*?\}\s*catch/.test(mainJs));
check('iPhone: ar-viewer.js não importa nada do Android', !read('src/lib/ar-viewer.js').includes("from './android-"));

console.log(failures ? `\nFALHOU: ${failures} verificação(ões)` : '\nOK: testes unitários Android/VLibras');
process.exit(failures ? 1 : 0);
