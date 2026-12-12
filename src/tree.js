import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export const TREE_HEIGHT = 45;

export const treeUniforms = {
  uTime: { value: 0 },
  uGlow: { value: 0 },      // 0..1 overall glow from collected lights
  uFinale: { value: 0 },    // 0..1 full illumination
  uWind: { value: 1 },
};

function loadGLB(loader, url, onProgress) {
  return new Promise((res, rej) => loader.load(url, res, onProgress, rej));
}

// Loads render + collision versions of beringin.glb, scales the tree to TREE_HEIGHT
// with its base at y=0, and builds a world-space BVH for collision.
export async function loadTree(scene, onProgress) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const prog = { a: 0, b: 0 };
  const report = () => onProgress?.(prog.a * 0.85 + prog.b * 0.15);
  const [g, c] = await Promise.all([
    loadGLB(loader, 'models/beringin.glb', e => { if (e.total) { prog.a = e.loaded / e.total; report(); } }),
    loadGLB(loader, 'models/beringin_col.glb', e => { if (e.total) { prog.b = e.loaded / e.total; report(); } }),
  ]);

  // Normalize transform from the render model's world bbox.
  g.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g.scene);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const s = TREE_HEIGHT / size.y;
  const root = new THREE.Group();
  root.scale.setScalar(s);
  root.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  root.add(g.scene);
  scene.add(root);
  root.updateMatrixWorld(true);

  let renderMesh;
  g.scene.traverse(o => { if (o.isMesh) { renderMesh = o; o.castShadow = true; o.receiveShadow = true; } });
  patchMaterial(renderMesh.material, s);

  // Collision geometry baked into world space.
  const tmp = new THREE.Group();
  tmp.scale.copy(root.scale); tmp.position.copy(root.position);
  tmp.add(c.scene); tmp.updateMatrixWorld(true);
  let colSrc;
  c.scene.traverse(o => { if (o.isMesh && !colSrc) colSrc = o; });
  // Dequantize first (meshopt stores int16), then bake the world transform in float.
  const pos = colSrc.geometry.attributes.position;
  const f = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { f[i * 3] = pos.getX(i); f[i * 3 + 1] = pos.getY(i); f[i * 3 + 2] = pos.getZ(i); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(f, 3));
  geo.setIndex(colSrc.geometry.index);
  geo.applyMatrix4(colSrc.matrixWorld);
  geo.boundsTree = new MeshBVH(geo, { maxLeafTris: 10 });
  const colMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ wireframe: true, visible: false }));
  colMesh.name = 'treeCollider';
  scene.add(colMesh);

  const worldBox = new THREE.Box3().setFromObject(root);
  return { root, renderMesh, colMesh, bvh: geo.boundsTree, box: worldBox };
}

// Vertex sway for leaves/hanging roots + emissive glow that grows with collected lights.
function patchMaterial(mat, worldScale) {
  mat.side = THREE.DoubleSide; // the trunk base is hollow: you can stand inside it
  mat.envMapIntensity = 0.6;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, treeUniforms);
    sh.uniforms.uScale = { value: worldScale };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uWind; uniform float uScale;
        varying vec3 vWPos; varying float vSway;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 wp = modelMatrix * vec4(transformed, 1.0);
          float r = length(wp.xz);
          float h = wp.y / 45.0;
          // Trunk (r < ~7m) stays still; outer canopy and hanging roots sway more with height.
          float w = smoothstep(7.0, 18.0, r) * smoothstep(0.08, 0.45, h);
          float ph = wp.x * 0.11 + wp.z * 0.13;
          float g = sin(uTime * 1.1 + ph) * 0.6 + sin(uTime * 2.7 + ph * 2.3) * 0.25 + sin(uTime * 5.3 + ph * 5.1) * 0.08;
          vec3 d = vec3(g * 0.18, sin(uTime * 1.7 + ph * 1.7) * 0.05, cos(uTime * 1.3 + ph) * 0.14) * w * uWind;
          transformed += d / uScale;
          vSway = w;
        }`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uGlow; uniform float uFinale;
        varying vec3 vWPos; varying float vSway;
        float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // Bioluminescent speckles in the canopy, more as lights are found.
          vec3 sp = vWPos * 2.5;
          vec3 cell = floor(sp);
          float n = hash3(cell);
          float tw = 0.5 + 0.5 * sin(uTime * (1.0 + n * 2.0) + n * 40.0);
          float density = mix(0.992, 0.93, uGlow) - uFinale * 0.1;
          float dotShape = smoothstep(0.32, 0.05, length(fract(sp) - 0.5));
          float leafy = smoothstep(0.0, 0.08, diffuseColor.g - diffuseColor.r * 0.8);
          float speck = step(density, n) * tw * dotShape * leafy;
          float canopy = smoothstep(0.25, 0.6, vSway + vWPos.y / 60.0);
          vec3 warm = vec3(1.0, 0.72, 0.32);
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          totalEmissiveRadiance += warm * speck * canopy * (0.3 + 1.8 * uGlow);
          // Finale: whole tree breathes with golden light.
          float pulse = 0.75 + 0.25 * sin(uTime * 1.2 - vWPos.y * 0.15);
          totalEmissiveRadiance += warm * diffuseColor.rgb * (uGlow * 0.35 + uFinale * 2.6 * pulse) * (0.4 + lum);
        }`);
  };
  mat.needsUpdate = true;
}
