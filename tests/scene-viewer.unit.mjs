import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneViewerIntent, sceneViewerButtonHtml, modelConfig } from '../src/lib/ar-viewer.js';

const product = {
  id: 'x-bacon',
  name: 'X-Bacon',
  model3d: {
    glb: '/models/x-bacon/model.glb',
    assetVersion: '2',
    shareHash: '#produto=x-bacon',
    realSizeCm: { width: 11.9, height: 9.4, depth: 11.7 },
  },
};
globalThis.location = { href: 'https://cardapio-3d-sable.vercel.app/#produto=x-bacon' };

test('botao Android identifica o produto', () => {
  const html = sceneViewerButtonHtml(product);
  assert.match(html, /data-scene-viewer="x-bacon"/);
  assert.match(html, /Ver na minha mesa/);
});

test('intent chama Scene Viewer em modo AR-only e trava a escala', () => {
  const intent = sceneViewerIntent(product);
  assert.match(intent, /^intent:\/\/arvr\.google\.com\/scene-viewer\/1\.0\?/);
  assert.match(intent, /package=com\.google\.ar\.core/);
  const params = new URLSearchParams(intent.split('?')[1].split('#Intent')[0]);
  assert.equal(params.get('mode'), 'ar_only');
  assert.equal(params.get('resizable'), 'false');
  assert.equal(params.get('title'), 'X-Bacon');
  assert.equal(params.get('file'), 'https://cardapio-3d-sable.vercel.app/models/x-bacon/model.glb?v=2');
});

test('fallback retorna ao produto e informa indisponibilidade do ARCore', () => {
  const intent = sceneViewerIntent(product);
  const match = intent.match(/S\.browser_fallback_url=([^;]+)/);
  assert.ok(match);
  const fallback = new URL(decodeURIComponent(match[1]));
  assert.equal(fallback.origin, 'https://cardapio-3d-sable.vercel.app');
  assert.equal(fallback.searchParams.get('ar-indisponivel'), '1');
  assert.equal(fallback.hash, '#produto=x-bacon');
});

test('modelo mantém dimensoes fisicas e remove override antigo', () => {
  assert.deepEqual(product.model3d.realSizeCm, { width: 11.9, height: 9.4, depth: 11.7 });
  assert.equal(Object.hasOwn(product.model3d, 'androidWidthCm'), false);
  assert.equal(modelConfig(product).glb, '/models/x-bacon/model.glb?v=2');
});
