import * as THREE from 'three';
import { settings } from './settings.js';

const GRAVITY = 20;
const WALK = 4.2, RUN = 8.5, JUMP = 6.5, CLIMB = 3.2;
const SAFE_FALL = -7; // "soft landing": fall speed is capped after a moment in the air

const _tri = new THREE.Vector3(), _cap = new THREE.Vector3(), _box = new THREE.Box3(), _seg = new THREE.Line3();
const _ray = new THREE.Ray();
const DIRS = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0.2, 0).normalize(), new THREE.Vector3(-0.5, 0.2, 0.86).normalize(), new THREE.Vector3(-0.5, 0.2, -0.86).normalize()];
const _v = new THREE.Vector3(), _s0 = new THREE.Vector3(), _dir = new THREE.Vector3();

export class Player {
  constructor(camera, rig, bvh) {
    this.camera = camera; this.rig = rig; this.bvh = bvh;
    this.radius = 0.35; this.height = 1.7;
    this.pos = rig.position;            // feet position (rig origin)
    this.vel = new THREE.Vector3();
    this.safe = new THREE.Vector3(0, 0, 30);
    this.onGround = false; this.surface = 'ground';
    this.airTime = 0; this.landDip = 0;
    this.yaw = 0; this.pitch = 0;
    this.keys = {};
    this.wall = new THREE.Vector3();    // accumulated horizontal wall normal this frame
    this.ceiling = false;
    this.climbing = false; this.held = false; // held = VR hand grabbing (no gravity)
    this.stepDist = 0;
    this.events = { step: null, land: null, climb: null, jump: null };
    this.enabled = false;
  }

  // ---- desktop input ----
  bindDesktop(dom) {
    addEventListener('keydown', e => { this.keys[e.code] = true; if (e.code === 'Space') e.preventDefault(); });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    // Fallback when pointer lock is unavailable/denied: hold a mouse button and drag to look.
    let drag = false;
    dom.addEventListener('mousedown', () => { drag = true; });
    addEventListener('mouseup', () => { drag = false; });
    addEventListener('mousemove', e => {
      if (document.pointerLockElement !== dom && !drag) return;
      const k = 0.0022 * settings.sens;
      this.yaw -= e.movementX * k;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * k, -1.5, 1.5);
    });
  }

  desktopWish(out) {
    const f = (this.keys.KeyW || this.keys.ArrowUp ? 1 : 0) - (this.keys.KeyS || this.keys.ArrowDown ? 1 : 0);
    const r = (this.keys.KeyD || this.keys.ArrowRight ? 1 : 0) - (this.keys.KeyA || this.keys.ArrowLeft ? 1 : 0);
    out.set(r, 0, -f);
    if (out.lengthSq() > 1) out.normalize();
    out.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw);
    return out;
  }

  // wish: world-space horizontal direction (length 0..1); run: bool; jump: bool
  update(dt, wish, run, jump) {
    const speed = run ? RUN : WALK;
    const wantsMove = wish.lengthSq() > 0.01;

    // Climbing: pushing into a steep wooden wall lifts you up (desktop & VR smooth mode).
    // Also climbs when the move is blocked by wood (round roots give messy normals), and
    // stays latched briefly so contacts flickering between frames don't drop you.
    const wallLen = this.wall.length();
    if (wallLen > 0.05) _v.copy(this.wall).normalize(); else _v.set(-wish.x, 0, -wish.z);
    const into = wallLen > 0.05 && wish.dot(_v) < -0.25;
    const blocked = wantsMove && this.lastHSpeed < speed * 0.3 && (this.touchWood || wallLen > 0.05);
    this.blockedTime = blocked ? (this.blockedTime || 0) + dt : 0;
    if (!this.held && wantsMove && (into || this.blockedTime > 0.12)) this.climbLatch = 0.3;
    else this.climbLatch = wantsMove ? (this.climbLatch || 0) - dt : 0;
    this.climbing = !this.held && this.climbLatch > 0;

    if (this.held) {
      this.vel.set(0, 0, 0);
    } else if (this.climbing) {
      this.vel.x = wish.x * speed * 0.35;
      this.vel.z = wish.z * speed * 0.35;
      this.vel.y = CLIMB;
      // Overhang: slide outward along its underside instead of sticking.
      if (this.ceiling) { this.vel.addScaledVector(_v, CLIMB * 0.9); this.vel.y = CLIMB * 0.6; }
      this.events.climb?.(dt);
    } else {
      const accel = this.onGround ? 14 : 3;
      const tx = wish.x * speed, tz = wish.z * speed;
      this.vel.x += (tx - this.vel.x) * Math.min(1, accel * dt);
      this.vel.z += (tz - this.vel.z) * Math.min(1, accel * dt);
      this.vel.y -= GRAVITY * dt;
      if (this.airTime > 0.45 && this.vel.y < SAFE_FALL) this.vel.y += (SAFE_FALL - this.vel.y) * Math.min(1, 6 * dt);
      if (jump && this.onGround) { this.vel.y = JUMP; this.onGround = false; this.events.jump?.(); }
    }

    // Substeps keep fast movement from tunnelling through thin roots.
    const steps = 4;
    const wasGround = this.onGround, fallSpeed = this.vel.y;
    this.wall.set(0, 0, 0); this.ceiling = false; this.touchWood = false;
    let grounded = false;
    const px = this.pos.x, pz = this.pos.z;
    for (let i = 0; i < steps; i++) {
      this.pos.addScaledVector(this.vel, dt / steps);
      grounded = this.collide(dt / steps) || grounded;
    }
    this.lastHSpeed = Math.hypot(this.pos.x - px, this.pos.z - pz) / Math.max(dt, 1e-4);
    // Ground plane
    if (this.pos.y <= 0) { this.pos.y = 0; if (this.vel.y < 0) this.vel.y = 0; grounded = true; this.surface = 'ground'; }
    if (this.pos.y < -30) this.respawn();
    // Never end up inside the trunk: if the first surface above the chest faces away from us,
    // we're inside solid wood -> return to the last safe spot.
    if (this.insideTree()) { this.pos.copy(this.safe); this.vel.set(0, 0, 0); }
    else this.safe.copy(this.pos);

    this.onGround = grounded;
    if (grounded) {
      if (!wasGround && this.airTime > 0.25) { this.landDip = Math.min(0.35, -fallSpeed * 0.04); this.events.land?.(this.surface, -fallSpeed); }
      this.airTime = 0;
      const hs = Math.hypot(this.vel.x, this.vel.z);
      this.stepDist += hs * dt;
      const stride = run ? 2.1 : 1.6;
      if (this.stepDist > stride) { this.stepDist = 0; this.events.step?.(this.surface, run); }
    } else this.airTime += dt;
    this.landDip *= Math.exp(-6 * dt);
  }

  collide(dt) {
    const r = this.radius;
    _seg.start.set(this.pos.x, this.pos.y + r, this.pos.z);
    _seg.end.set(this.pos.x, this.pos.y + this.height - r, this.pos.z);
    _box.makeEmpty(); _box.expandByPoint(_seg.start); _box.expandByPoint(_seg.end);
    _box.min.addScalar(-r); _box.max.addScalar(r);
    const s0 = _s0.copy(_seg.start);
    let grounded = false;
    const self = this;
    this.bvh.shapecast({
      intersectsBounds: b => b.intersectsBox(_box),
      intersectsTriangle: tri => {
        const d = tri.closestPointToSegment(_seg, _tri, _cap);
        if (d < r) {
          const depth = r - d;
          self.touchWood = true;
          _dir.subVectors(_cap, _tri).normalize();
          _seg.start.addScaledVector(_dir, depth);
          _seg.end.addScaledVector(_dir, depth);
          if (_dir.y > 0.55) grounded = true;
          else if (_dir.y < -0.35) self.ceiling = true;
          else { self.wall.x += _dir.x; self.wall.z += _dir.z; self.wall.y = 0; }
        }
      },
    });
    const dx = _seg.start.x - s0.x, dy = _seg.start.y - s0.y, dz = _seg.start.z - s0.z;
    this.pos.x += dx; this.pos.y += dy; this.pos.z += dz;
    if (grounded) { this.surface = 'wood'; if (this.vel.y < 0) this.vel.y = 0; }
    if (this.ceiling && this.vel.y > 0 && !this.climbing) this.vel.y = 0;
    // Kill velocity into walls so we slide instead of bounce.
    const len = Math.hypot(dx, dz);
    if (len > 1e-5) {
      const nx = dx / len, nz = dz / len, vn = this.vel.x * nx + this.vel.z * nz;
      if (vn < 0) { this.vel.x -= vn * nx; this.vel.z -= vn * nz; }
    }
    return grounded;
  }

  insideTree() {
    _ray.origin.set(this.pos.x, this.pos.y + 1.0, this.pos.z);
    let inside = 0;
    for (const d of DIRS) {
      _ray.direction.copy(d);
      const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide);
      if (hit && hit.face && hit.face.normal.dot(d) > 0) inside++;
    }
    return inside >= 2;
  }

  respawn() { this.pos.set(0, 0, 30); this.safe.copy(this.pos); this.vel.set(0, 0, 0); this.yaw = 0; }

  applyDesktopCamera() {
    this.camera.position.set(0, this.height - 0.1 - this.landDip, 0);
    this.camera.rotation.set(this.pitch, 0, 0, 'YXZ');
    this.rig.rotation.set(0, this.yaw, 0);
  }

  // Closest distance from a world point to the tree surface (for VR grabbing).
  distanceToTree(p, maxDist) {
    const hit = this.bvh.closestPointToPoint(p, {}, 0, maxDist);
    return hit ? hit.distance : Infinity;
  }
}
