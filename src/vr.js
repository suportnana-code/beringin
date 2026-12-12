import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js';
import { settings } from './settings.js';

// VR: smooth locomotion (left stick), snap turn (right stick), teleport (point + trigger),
// jump (A), climbing by gripping bark and pulling, comfort vignette, wrist counter.
const GRAB_DIST = 0.22;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();

export class VRControls {
  constructor(renderer, scene, rig, camera, player, tree, audio) {
    Object.assign(this, { renderer, scene, rig, camera, player, tree, audio });
    this.hands = [];
    const factory = new XRControllerModelFactory();
    for (let i = 0; i < 2; i++) {
      const ctrl = renderer.xr.getController(i);
      const grip = renderer.xr.getControllerGrip(i);
      grip.add(factory.createControllerModel(grip));
      rig.add(ctrl, grip);
      const h = { i, ctrl, grip, handed: null, gamepad: null, grab: null, prevWorld: new THREE.Vector3(), vel: new THREE.Vector3() };
      ctrl.addEventListener('connected', e => { h.handed = e.data.handedness; h.gamepad = e.data.gamepad; if (h.handed === 'left') grip.add(this.wrist); });
      ctrl.addEventListener('disconnected', () => { h.gamepad = null; });
      ctrl.addEventListener('squeezestart', () => this.tryGrab(h));
      ctrl.addEventListener('squeezeend', () => this.release(h));
      ctrl.addEventListener('selectstart', () => { if (settings.vrMove === 'teleport' && h.handed === 'right') h.aiming = true; });
      ctrl.addEventListener('selectend', () => { if (h.aiming) { h.aiming = false; this.doTeleport(); } });
      this.hands.push(h);
    }
    this.snapReady = true; this.jumpPrev = false;
    this.buildTeleport();
    this.buildVignette();
    this.buildWrist();
    this.fade = 0; this.fadeTarget = 0; this.fadeDest = null;
  }

  // ---------- climbing ----------
  tryGrab(h) {
    h.grip.getWorldPosition(_a);
    const d = this.player.distanceToTree(_a, GRAB_DIST);
    if (d <= GRAB_DIST) {
      h.grab = { anchor: _a.clone() };
      this.audio.scrape(0.25);
      this.pulse(h, 0.5, 40);
    }
  }
  release(h) {
    if (!h.grab) return;
    h.grab = null;
    if (!this.hands.some(o => o.grab)) {
      // fling: carry hand velocity (inverted) as body momentum
      this.player.vel.copy(h.vel).multiplyScalar(-1).clampLength(0, 6);
      this.player.held = false;
    }
  }
  pulse(h, v, ms) { h.gamepad?.hapticActuators?.[0]?.pulse?.(v, ms); }

  // ---------- teleport arc ----------
  buildTeleport() {
    const N = 40;
    this.arcPts = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.arcPts, 3));
    this.arc = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffd38a, transparent: true, opacity: 0.8 }));
    this.arc.frustumCulled = false; this.arc.visible = false;
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.35, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd38a, transparent: true, opacity: 0.8 }));
    this.marker.visible = false;
    this.scene.add(this.arc, this.marker);
    this.ray = new THREE.Raycaster(); this.ray.firstHitOnly = true;
    this.tpTarget = null;
  }
  updateArc(h) {
    h.ctrl.getWorldPosition(_a);
    const dir = _b.set(0, 0, -1).applyQuaternion(h.ctrl.getWorldQuaternion(_q)).multiplyScalar(11);
    const p = _a.clone(), prev = p.clone(), N = this.arcPts.length / 3, dt = 0.06;
    let hit = null, n = 0;
    for (; n < N; n++) {
      this.arcPts.set([p.x, p.y, p.z], n * 3);
      prev.copy(p);
      dir.y -= 9.8 * dt;
      p.addScaledVector(dir, dt);
      const seg = p.clone().sub(prev), len = seg.length();
      this.ray.set(prev, seg.normalize()); this.ray.far = len;
      const hh = this.ray.intersectObject(this.tree.colMesh)[0];
      if (hh) { hit = { point: hh.point, ok: hh.face && hh.face.normal.y > 0.5 }; n++; this.arcPts.set([hh.point.x, hh.point.y, hh.point.z], n * 3); break; }
      if (p.y <= 0) { hit = { point: new THREE.Vector3(p.x, 0, p.z), ok: true }; n++; this.arcPts.set([p.x, 0, p.z], n * 3); break; }
    }
    this.arc.geometry.setDrawRange(0, n + 1);
    this.arc.geometry.attributes.position.needsUpdate = true;
    this.arc.visible = true;
    this.tpTarget = hit && hit.ok ? hit.point.clone() : null;
    this.marker.visible = !!this.tpTarget;
    if (this.tpTarget) this.marker.position.copy(this.tpTarget).add(_a.set(0, 0.03, 0));
    this.arc.material.color.set(this.tpTarget ? 0xffd38a : 0x885544);
  }
  doTeleport() {
    this.arc.visible = this.marker.visible = false;
    if (this.tpTarget) this.fadeTeleport(this.tpTarget.clone());
  }
  fadeTeleport(dest) { this.fadeDest = dest; this.fadeTarget = 1; }

  // ---------- vignette ----------
  buildVignette() {
    this.vigMat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: { uAmt: { value: 0 }, uFade: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uAmt, uFade; varying vec2 vUv;
        void main(){ float d = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0 - uAmt * 0.55, 1.15 - uAmt * 0.5, d) * uAmt;
          gl_FragColor = vec4(0.0, 0.0, 0.0, max(a, uFade)); }`,
    });
    this.vig = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), this.vigMat);
    this.vig.position.z = -0.3; this.vig.renderOrder = 999; this.vig.visible = false;
    this.camera.add(this.vig);
    this.vigAmt = 0;
  }

  // ---------- wrist counter ----------
  buildWrist() {
    const c = this.wristCanvas = document.createElement('canvas'); c.width = 256; c.height = 128;
    this.wristTex = new THREE.CanvasTexture(c); this.wristTex.colorSpace = THREE.SRGBColorSpace;
    this.wrist = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), new THREE.MeshBasicMaterial({ map: this.wristTex, transparent: true, depthWrite: false, fog: false }));
    this.wrist.position.set(0, 0.02, 0.08); this.wrist.rotation.set(-Math.PI / 2.4, 0, 0);
    this.wrist.material.opacity = 0;
    this.wristTimer = 0;
  }
  showWrist(text) {
    const g = this.wristCanvas.getContext('2d');
    g.clearRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(20,12,6,0.6)'; g.beginPath(); g.roundRect(8, 8, 240, 112, 30); g.fill();
    g.font = '60px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ffb040'; g.shadowBlur = 16; g.fillStyle = '#fff0c4'; g.fillText(text, 128, 66);
    this.wristTex.needsUpdate = true;
    this.wristTimer = 4;
  }

  // ---------- per frame ----------
  update(dt, playing) {
    const p = this.player;
    let move = new THREE.Vector3(), run = false, jump = false, moving = false;
    for (const h of this.hands) {
      const gp = h.gamepad;
      h.grip.getWorldPosition(_a);
      h.vel.subVectors(_a, h.prevWorld).divideScalar(Math.max(dt, 1e-3));
      if (!gp) { h.prevWorld.copy(_a); continue; }
      const ax = gp.axes[2] ?? 0, ay = gp.axes[3] ?? 0;
      if (h.handed === 'left' && settings.vrMove === 'smooth') {
        if (Math.hypot(ax, ay) > 0.15) {
          // move relative to head yaw
          this.camera.getWorldDirection(_b); _b.y = 0; _b.normalize();
          const right = new THREE.Vector3(-_b.z, 0, _b.x);
          move.addScaledVector(_b, -ay).addScaledVector(right, ax);
          run = gp.buttons[3]?.pressed; // stick click to run
        }
      }
      if (h.handed === 'right') {
        if (Math.abs(ax) > 0.7 && this.snapReady) { this.snapTurn(ax > 0 ? -1 : 1); this.snapReady = false; }
        if (Math.abs(ax) < 0.3) this.snapReady = true;
        const a = !!gp.buttons[4]?.pressed;
        if (a && !this.jumpPrev) jump = true;
        this.jumpPrev = a;
        if (h.aiming) this.updateArc(h);
      }
      h.prevWorld.copy(_a);
    }
    if (move.lengthSq() > 1) move.normalize();

    // climbing: keep each gripping hand pinned to its anchor by moving the body
    const grabbing = this.hands.filter(h => h.grab);
    if (grabbing.length) {
      p.held = true;
      const delta = new THREE.Vector3();
      for (const h of grabbing) { h.grip.getWorldPosition(_a); delta.add(_b.subVectors(h.grab.anchor, _a)); }
      delta.divideScalar(grabbing.length);
      this.rig.position.add(delta);
      if (delta.lengthSq() > 0.0004) this.audio.climb(dt);
      moving = delta.lengthSq() > 1e-5;
    } else p.held = false;

    if (playing && !this.fadeDest) p.update(dt, move, run, jump);
    moving = moving || move.lengthSq() > 0.02 || p.climbing || (!p.onGround && !p.held);

    // vignette & fades
    this.vigAmt += ((settings.vignette && moving ? 1 : 0) - this.vigAmt) * Math.min(1, dt * 6);
    if (this.fadeTarget) {
      this.fade = Math.min(1, this.fade + dt * 5);
      if (this.fade >= 1 && this.fadeDest) { this.rig.position.copy(this.fadeDest); p.vel.set(0, 0, 0); this.fadeDest = null; this.fadeTarget = 0; }
    } else this.fade = Math.max(0, this.fade - dt * 4);
    this.vigMat.uniforms.uAmt.value = this.vigAmt; this.vigMat.uniforms.uFade.value = this.fade;
    this.vig.visible = this.vigAmt > 0.01 || this.fade > 0.01;

    this.wristTimer -= dt;
    this.wrist.material.opacity += ((this.wristTimer > 0 && !document.body.classList.contains('recording') ? 1 : 0) - this.wrist.material.opacity) * Math.min(1, dt * 4);
    this.wrist.visible = this.wrist.material.opacity > 0.01;
  }

  snapTurn(dir) {
    // rotate the rig around the head so the view pivots in place
    const head = this.camera.getWorldPosition(new THREE.Vector3());
    const ang = dir * Math.PI / 6;
    this.rig.position.sub(head).applyAxisAngle(THREE.Object3D.DEFAULT_UP, ang).add(head);
    this.rig.rotateY(ang);
  }
}
