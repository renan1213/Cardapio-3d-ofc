import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { assetUrl } from './dom.js';

const PRELOAD_TTL_MS = 45_000;
let preloaded;

export function modelTextures(scenes, resources) {
  const textures = new Set();
  for (const scene of scenes) {
    scene.traverse((node) => {
      if (node.geometry) resources?.add(node.geometry);
      if (node.skeleton) resources?.add(node.skeleton);
      for (const material of [].concat(node.material || [])) {
        resources?.add(material);
        for (const value of Object.values(material)) {
          if (value?.isTexture) textures.add(value);
        }
      }
    });
  }
  return textures;
}

export function disposeModel(asset) {
  const resources = new Set();
  const textures = modelTextures(asset.scenes, resources);
  for (const texture of asset.decodedTextures || []) {
    if (texture) textures.add(texture);
  }
  const images = new Set();
  for (const texture of textures) {
    if (typeof texture.image?.close === 'function') images.add(texture.image);
    texture.dispose();
  }
  for (const resource of resources) resource.dispose();
  for (const image of images) image.close();
}

async function loadModel(url, signal, priority) {
  const response = await fetch(url, { signal, priority });
  if (!response.ok) throw new Error(`GLB: HTTP ${response.status}`);
  const data = await response.arrayBuffer();
  signal.throwIfAborted();
  const decoder = new DRACOLoader().setDecoderPath(assetUrl('/external/draco/')).setWorkerLimit(1);
  let asset;
  try {
    asset = await new GLTFLoader().setDRACOLoader(decoder).parseAsync(data, new URL('.', response.url).href);
  } finally {
    decoder.dispose();
  }
  try {
    signal.throwIfAborted();
    asset.decodedTextures = await asset.parser.getDependencies('texture');
    if (asset.decodedTextures.some((texture) => !texture?.image)) throw new Error('O GLB contém uma textura indisponível.');
    signal.throwIfAborted();
    return asset;
  } catch (error) {
    disposeModel(asset);
    throw error;
  }
}

function discardPreload(entry) {
  if (preloaded !== entry) return;
  clearTimeout(entry.timer);
  preloaded = null;
  entry.controller.abort();
  entry.promise.then(disposeModel, () => {});
}

export function preloadModel(url) {
  if (preloaded?.url === url) return preloaded.promise;
  if (preloaded) discardPreload(preloaded);
  const controller = new AbortController();
  const entry = { url, controller };
  entry.promise = loadModel(url, controller.signal, 'low').catch((error) => {
    if (preloaded === entry) {
      clearTimeout(entry.timer);
      preloaded = null;
    }
    throw error;
  });
  entry.timer = setTimeout(() => discardPreload(entry), PRELOAD_TTL_MS);
  preloaded = entry;
  return entry.promise;
}

export async function takeModel(url, signal) {
  signal.throwIfAborted();
  if (preloaded?.url !== url) return loadModel(url, signal, 'high');
  const entry = preloaded;
  preloaded = null;
  clearTimeout(entry.timer);
  const abort = () => entry.controller.abort(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  try {
    return await entry.promise;
  } catch {
    signal.throwIfAborted();
    return loadModel(url, signal, 'high');
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
