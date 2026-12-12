import * as THREE from 'three';
import { glowTexture } from './world.js';

// Nine large firefly lights, placed by probing the tree's collision BVH so they always sit
// in real nooks of the model: between roots, against the trunk, at branch tips, at the crown.
const ray = new THREE.Raycaster();
ray.firstHitOnly = true;

export class Orbs {
  constructor(scene, tree, audio) {
    this.scene = scene; this.tree = tree; this.audio = audio;
    this.onCollect = null;
    const H = tree.box.max.y, R = Math.max(tree.box.max.x, tree.box.max.z, -tree.box.min.x, -tree.box.min.z);
    this.summit = this.probeDown(0, 0, H + 20) ?? new THREE.Vector3(0, H, 0);

    // Every light sits ~1 m above a flat, walkable surface with headroom, so it can be
    // collected while standing (no jump needed).
    const spots = [];
    const used = [];
    const pick = (cands) => {
      for (const [x, z, fromY, minY, maxY] of cands) {
        const s = this.stand(x, z, fromY);
        if (s && s.y >= minY && s.y <= maxY && used.every(u => u.distanceTo(s) > 8)) { used.push(s); spots.push(s.clone().add(new THREE.Vector3(0, 1.0, 0))); return true; }
      }
      return false;
    };
    const ring = (r, a0, n, fromY, minY, maxY) => Array.from({ length: n }, (_, k) => { const a = a0 + k * 2.399; return [Math.cos(a) * r, Math.sin(a) * r, fromY, minY, maxY]; });
    // 1-2: between roots (on a root top or in a gap)
    pick(ring(15, 0.4, 24, 8, 0.3, 6)); pick(ring(19, 3.6, 24, 8, 0.3, 6));
    // 3-4: in the hollow under the trunk / low on the trunk flare
    pick(ring(2, 0, 12, 4.5, 0.5, 4).concat(ring(4, 1, 12, 4.5, 0.5, 4)));
    pick(ring(9, 2.0, 24, 14, 3, 14));
    // 5-7: out on the canopy rim / branch tips
    for (const a of [1.2, 3.0, 4.9]) pick([0.8, 0.72, 0.65, 0.58, 0.5].flatMap(f => ring(R * f, a, 4, H + 20, 18, H)));
    // 8: mid canopy shoulder
    pick([0.45, 0.35, 0.25].flatMap(f => ring(R * f, 5.9, 6, H + 20, 25, H)));
    // 9: the crown
    spots.push(this.summit.clone().add(new THREE.Vector3(0, 1.2, 0)));
    // Fallbacks if any probe missed
    while (spots.length < 9) spots.push(new THREE.Vector3(Math.cos(spots.length) * 12, 1, Math.sin(spots.length) * 12));
    this.summit.y += 0.2;

    const tex = glowTexture();
    this.canopyTarget = [];
    this.list = spots.slice(0, 9).map((p, i) => {
      const g = new THREE.Group(); g.position.copy(p);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false }));
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffc261, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      halo.scale.setScalar(2.2);
      const halo2 = halo.clone(); halo2.material = halo.material.clone(); halo2.material.opacity = 0.35; halo2.scale.setScalar(6);
      g.add(core, halo, halo2);
      scene.add(g);
      // where it settles in the canopy after collection
      const a = i / 9 * Math.PI * 2;
      this.canopyTarget.push(new THREE.Vector3(Math.cos(a) * R * 0.45, H * (0.62 + (i % 3) * 0.08), Math.sin(a) * R * 0.45));
      const hum = audio.createOrbHum(g, i);
      return { id: i, home: p.clone(), group: g, halo, halo2, hum, state: 'idle', t: 0, seed: Math.random() * 10 };
    });
  }

  probeDown(x, z, fromY) {
    ray.set(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0));
    const h = ray.intersectObject(this.tree.colMesh)[0];
    return h ? h.point.clone() : null;
  }
  // Walkable spot below (x, fromY, z): ground or wood facing up, with 2.2 m of headroom.
  stand(x, z, fromY) {
    ray.set(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0)); ray.far = Infinity;
    const h = ray.intersectObject(this.tree.colMesh)[0];
    let p;
    if (!h) p = new THREE.Vector3(x, 0, z);
    else if (h.face.normal.y > 0.75) p = h.point.clone();
    else return null;
    ray.set(p.clone().add(new THREE.Vector3(0, 0.1, 0)), new THREE.Vector3(0, 1, 0)); ray.far = 2.2;
    const up = ray.intersectObject(this.tree.colMesh)[0];
    ray.far = Infinity;
    return up ? null : p;
  }
  probeIn(angle, y, fromR) {
    const o = new THREE.Vector3(Math.cos(angle) * fromR, y, Math.sin(angle) * fromR);
    ray.set(o, new THREE.Vector3(-o.x, 0, -o.z).normalize());
    const h = ray.intersectObject(this.tree.colMesh)[0];
    if (!h) return null;
    // sit just in front of the surface
    return h.point.clone().addScaledVector(ray.ray.direction, -0.7);
  }

  restore(found) {
    for (const o of this.list) {
      const got = found.includes(o.id);
      o.state = got ? 'settled' : 'idle';
      o.group.position.copy(got ? this.canopyTarget[o.id] : o.home);
      o.group.scale.setScalar(got ? 0.6 : 1);
      o.hum.setActive(!got);
    }
  }

  update(dt, time, camera, playing) {
    const cam = camera.getWorldPosition(_c);
    for (const o of this.list) {
      const pulse = 0.85 + 0.15 * Math.sin(time * 2.2 + o.seed);
      o.halo.scale.setScalar(2.2 * pulse); o.halo2.material.opacity = 0.25 + 0.15 * Math.sin(time * 1.3 + o.seed);
      if (o.state === 'idle') {
        o.group.position.copy(o.home).add(_d.set(Math.sin(time * 0.8 + o.seed) * 0.15, Math.sin(time * 1.1 + o.seed) * 0.2, Math.cos(time * 0.7 + o.seed) * 0.15));
        if (playing && cam.distanceTo(o.group.position) < 2.6) this.collect(o);
      } else if (o.state === 'flying') {
        o.t += dt / 6;
        const k = THREE.MathUtils.smootherstep(o.t, 0, 1);
        // spiral up into the canopy
        const target = this.canopyTarget[o.id];
        _d.lerpVectors(o.from, target, k);
        const sw = Math.sin(k * Math.PI) * 6;
        _d.x += Math.cos(k * 9 + o.seed) * sw; _d.z += Math.sin(k * 9 + o.seed) * sw; _d.y += Math.sin(k * Math.PI) * 8;
        o.group.position.copy(_d);
        o.group.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.8 - k * 0.4);
        if (o.t >= 1) o.state = 'settled';
      } else {
        o.group.position.copy(this.canopyTarget[o.id]).add(_d.set(0, Math.sin(time * 0.6 + o.seed) * 0.4, 0));
      }
    }
  }

  collect(o) {
    o.state = 'flying'; o.t = 0; o.from = o.group.position.clone();
    o.hum.setActive(false);
    this.audio.chime();
    this.onCollect?.(o.id);
  }
}
const _c = new THREE.Vector3(), _d = new THREE.Vector3();
