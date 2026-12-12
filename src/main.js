import * as THREE from 'three';
import { settings, progress, saveSettings, saveProgress, t, applyLang } from './settings.js';
import { loadTree, treeUniforms } from './tree.js';
import { createWorld } from './world.js';
import { Player } from './player.js';
import { Orbs } from './orbs.js';
import { AudioSys } from './audio.js';
import { VRControls } from './vr.js';

const $ = id => document.getElementById(id);
const isQuest = /OculusBrowser|Quest/i.test(navigator.userAgent);

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !isQuest, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isQuest ? 1 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 2000);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

applyLang();
const world = createWorld(scene, { lowEnd: isQuest });
const audio = new AudioSys(camera);

// ---------- load ----------
const tree = await loadTree(scene, p => {
  $('loadfill').style.width = (p * 100).toFixed(0) + '%';
});
const player = new Player(camera, rig, tree.bvh);
player.respawn();
player.bindDesktop(renderer.domElement);
const orbs = new Orbs(scene, tree, audio);
const vr = new VRControls(renderer, scene, rig, camera, player, tree, audio);

player.events.step = (surf, run) => audio.footstep(surf, run);
player.events.land = (surf, v) => audio.land(surf, v);
player.events.climb = dt => audio.climb(dt);
player.events.jump = () => audio.footstep(player.surface, true);

$('loading').classList.add('hidden');
$('menu').classList.remove('hidden');

// ---------- state ----------
let night = progress.found.length / 9 * 0.85, finale = progress.found.length >= 9 ? 1 : 0;
let playing = false, ending = null;
const updateProgressText = () => { $('progress').textContent = t('progress', { n: progress.found.length }); };
updateProgressText();

function flashCounter() {
  const txt = `${progress.found.length} / 9`;
  $('counter').textContent = txt; $('counter').classList.add('show');
  clearTimeout(flashCounter.t); flashCounter.t = setTimeout(() => $('counter').classList.remove('show'), 3500);
  vr.showWrist(txt);
}
function showMessage(key, ms = 4500) {
  $('message').textContent = t(key); $('message').classList.add('show');
  clearTimeout(showMessage.t); showMessage.t = setTimeout(() => $('message').classList.remove('show'), ms);
}

orbs.onCollect = (id) => {
  if (!progress.found.includes(id)) progress.found.push(id);
  saveProgress(); flashCounter(); updateProgressText();
  audio.setProgress(progress.found.length);
  if (progress.found.length >= 9) startFinale(); else showMessage('found', 3500);
};
orbs.restore(progress.found);
audio.setProgress(progress.found.length);

// ---------- menu ----------
const canvas = renderer.domElement;
const lock = () => { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
function play() {
  audio.start();
  $('menu').classList.add('hidden');
  playing = true;
  lock();
  $('crosshair').classList.remove('hidden');
  if (!progress.found.length) setTimeout(() => showMessage('hint1', 5000), 1500);
}
$('btnPlay').onclick = play;
canvas.addEventListener('click', () => { if (playing && !renderer.xr.isPresenting) lock(); });
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && playing && !renderer.xr.isPresenting && !ending) {
    playing = false;
    $('btnPlay').textContent = t('resume');
    $('menu').classList.remove('hidden'); $('crosshair').classList.add('hidden');
  }
});

navigator.xr?.isSessionSupported('immersive-vr').then(ok => { if (ok) $('btnVR').classList.remove('hidden'); });
$('btnVR').onclick = async () => {
  audio.start();
  const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
  await renderer.xr.setSession(session);
  $('menu').classList.add('hidden'); playing = true;
  session.addEventListener('end', () => { playing = false; $('menu').classList.remove('hidden'); camera.position.set(0, 0, 0); });
};

// settings panel
const sMusic = $('sMusic'), sSfx = $('sSfx'), sSens = $('sSens'), sMove = $('sMove'), sVig = $('sVig'), sLang = $('sLang');
function fillSettings() {
  sMusic.value = settings.music; sSfx.value = settings.sfx; sSens.value = settings.sens;
  sMove.value = settings.vrMove; sVig.checked = settings.vignette; sLang.value = settings.lang;
}
$('btnSettings').onclick = () => { fillSettings(); $('settings').classList.remove('hidden'); };
$('btnBack').onclick = () => { $('settings').classList.add('hidden'); };
const onSet = () => {
  Object.assign(settings, { music: +sMusic.value, sfx: +sSfx.value, sens: +sSens.value, vrMove: sMove.value, vignette: sVig.checked, lang: sLang.value });
  saveSettings(); applyLang(); updateProgressText(); audio.applyVolumes();
  if (playing) $('btnPlay').textContent = t('resume');
};
[sMusic, sSfx, sSens, sMove, sVig, sLang].forEach(el => el.addEventListener('input', onSet));
$('btnReset').onclick = () => {
  progress.found = []; saveProgress(); orbs.restore([]); updateProgressText();
  night = 0; finale = 0; ending = null; audio.setProgress(0);
};

// recording mode: V hides all UI
addEventListener('keydown', e => {
  if (e.code === 'KeyV') document.body.classList.toggle('recording');
});

// ---------- finale ----------
function startFinale() {
  ending = { t: 0, from: null };
  audio.finale();
  setTimeout(() => showMessage('finale', 6000), 2500);
  setTimeout(() => showMessage('finale2', 5000), 10000);
}
const topPoint = new THREE.Vector3(0, tree.box.max.y + 4, 0);
const _p = new THREE.Vector3();
function updateEnding(dt) {
  ending.t += dt;
  if (renderer.xr.isPresenting) {
    // VR: fade, place the player at the crown, fade back in.
    if (!ending.vrDone && ending.t > 3) {
      ending.vrDone = true;
      vr.fadeTeleport(orbs.summit.clone());
    }
    return false;
  }
  // Desktop: slow cinematic flight from the player to an overlook above the crown, then back.
  const T = 18;
  if (ending.t > T) { if (!ending.done) { ending.done = true; player.pos.copy(orbs.summit); player.vel.set(0, 0, 0); } return false; }
  if (!ending.from) ending.from = camera.getWorldPosition(new THREE.Vector3());
  const k = THREE.MathUtils.smoothstep(ending.t, 0, 9) * (1 - THREE.MathUtils.smoothstep(ending.t, 14, T) * 0);
  const ang = ending.t * 0.12 + 0.6;
  _p.set(Math.cos(ang) * 38, topPoint.y + 6, Math.sin(ang) * 38);
  const pos = ending.from.clone().lerp(_p, k);
  camera.position.copy(rig.worldToLocal(pos));
  const look = new THREE.Vector3(0, 30, 0).lerp(new THREE.Vector3(Math.cos(ang + 2.4) * 200, 5, Math.sin(ang + 2.4) * 200), THREE.MathUtils.smoothstep(ending.t, 8, 16));
  camera.lookAt(look);
  camera.quaternion.premultiply(rig.quaternion.clone().invert());
  return true;
}

// ---------- loop ----------
const clock = new THREE.Clock();
const wish = new THREE.Vector3();
let time = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 30);
  time += dt;
  const target = Math.min(1, progress.found.length / 9 * 0.85 + (ending ? 0.15 : 0));
  night += (target - night) * Math.min(1, dt * 0.15);
  if (ending) finale = Math.min(1, finale + dt * 0.12);
  treeUniforms.uTime.value = time;
  treeUniforms.uGlow.value += (progress.found.length / 9 - treeUniforms.uGlow.value) * Math.min(1, dt * 0.5);
  treeUniforms.uFinale.value = finale;
  world.update(dt, time, night, renderer);

  let cinematic = false;
  if (renderer.xr.isPresenting) {
    vr.update(dt, playing);
  } else if (playing) {
    if (ending && !ending.done) cinematic = updateEnding(dt);
    if (!cinematic) {
      player.desktopWish(wish);
      player.update(dt, wish, !!(player.keys.ShiftLeft || player.keys.ShiftRight), !!player.keys.Space);
      player.applyDesktopCamera();
    }
  } else if (!play.started) {
    // menu: slow orbit
    const a = time * 0.04;
    rig.position.set(Math.cos(a) * 70, 0, Math.sin(a) * 70); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld();
    camera.position.set(0, 14, 0); camera.lookAt(0, 20, 0);
  }
  if (ending && renderer.xr.isPresenting) updateEnding(dt);
  orbs.update(dt, time, camera, playing);
  audio.update(dt, night, camera);
  renderer.render(scene, camera);
});

// restore player position after menu orbit
$('btnPlay').addEventListener('click', () => { if (!play.started) { play.started = true; player.respawn(); } }, { capture: true });

window.__beringin = { player, orbs, tree, camera, scene, renderer };
