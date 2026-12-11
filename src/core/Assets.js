import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Blender-authored assets (see blender/generate_assets.py). Everything here is optional:
 * callers fall back to procedural geometry when an asset is missing or fails to load.
 */
const store = new Map(); // node name -> THREE.Object3D (world transform baked to the node's own origin)

export async function loadAssets(files = ['models/rocks.glb', 'models/props.glb'], timeoutMs = 8000) {
  const loader = new GLTFLoader();
  const one = (url) => new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), timeoutMs);
    loader.load(url, (g) => { clearTimeout(t); resolve(g); }, undefined, (err) => { clearTimeout(t); console.warn('asset failed', url, err?.message || err); resolve(null); });
  });
  // GLB first; an embedded-glTF .json twin is accepted for hosts that do not serve .glb
  const results = await Promise.all(files.map(async (url) => (await one(url)) || (url.endsWith('.glb') ? one(url.replace(/\.glb$/, '.json')) : null)));
  for (const gltf of results) {
    if (!gltf) continue;
    for (const child of gltf.scene.children) {
      child.position.set(0, 0, 0); // authored side by side for preview; recentre
      child.updateMatrixWorld(true);
      child.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        const m = o.material;
        if (m && m.isMeshStandardMaterial) { m.envMapIntensity = 1; if (m.vertexColors) m.color.setScalar(1); }
      });
      store.set(child.name, child);
    }
  }
  return store.size;
}

export const Assets = {
  has: (name) => store.has(name),
  /** A fresh clone of a named node (meshes share geometry and materials). */
  clone: (name) => (store.has(name) ? store.get(name).clone(true) : null),
  /** The first mesh's geometry and material of a named node, for instancing. */
  mesh(name) {
    const n = store.get(name);
    if (!n) return null;
    let found = null;
    n.traverse((o) => { if (!found && o.isMesh) found = o; });
    return found ? { geometry: found.geometry, material: found.material } : null;
  },
};
