import * as THREE from 'three';

// Everything except the tree is generated here: sky, grass field, lights, fog, fireflies, dust, mist.
export function createWorld(scene, { lowEnd }) {
  const u = { uTime: { value: 0 }, uNight: { value: 0 }, uSunDir: { value: new THREE.Vector3() }, uFog: { value: new THREE.Color() } };

  // ---------- Sky dome ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      uniform float uTime, uNight; uniform vec3 uSunDir, uFog; varying vec3 vDir;
      float h(vec3 p){ p = fract(p*0.3183+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        vec3 duskTop = vec3(0.20,0.28,0.55), duskMid = vec3(0.95,0.55,0.28), duskLow = vec3(1.0,0.78,0.45);
        vec3 nightTop = vec3(0.01,0.015,0.05), nightMid = vec3(0.05,0.06,0.14), nightLow = vec3(0.16,0.10,0.12);
        vec3 top = mix(duskTop, nightTop, uNight), mid = mix(duskMid, nightMid, uNight), low = mix(duskLow, nightLow, uNight);
        low = mix(low, uFog, 0.75);
        vec3 col = mix(uFog, low, smoothstep(-0.02, 0.04, y));
        col = mix(col, mid, smoothstep(0.02, 0.14, y));
        col = mix(col, top, smoothstep(0.12, 0.7, y));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(1.0,0.6,0.25) * (pow(sd, 8.0) * 0.6 + pow(sd, 900.0) * 6.0) * (1.0 - uNight);
        // stars
        vec3 sp = d * 260.0; vec3 c = floor(sp); float s = h(c);
        float star = step(0.9975, s) * smoothstep(0.9, 0.2, length(fract(sp) - 0.5) * 2.0);
        star *= 0.6 + 0.4 * sin(uTime * (1.0 + s * 4.0) + s * 50.0);
        col += vec3(0.9,0.95,1.0) * star * smoothstep(0.35, 0.95, uNight) * smoothstep(0.0, 0.15, y) * 2.0;
        // faint milky band
        float band = exp(-pow(dot(d, normalize(vec3(0.3,0.5,0.8))) * 4.0, 2.0));
        col += vec3(0.25,0.25,0.4) * band * h(floor(d*90.0)) * 0.25 * smoothstep(0.5, 1.0, uNight) * smoothstep(0.0,0.2,y);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1;
  scene.add(sky);

  // ---------- Fog ----------
  scene.fog = new THREE.FogExp2(0xd9905a, 0.0045);

  // ---------- Ground: procedural meadow ----------
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x6d7a35, roughness: 1, metalness: 0 });
  groundMat.onBeforeCompile = sh => {
    sh.uniforms.uNight = u.uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGP = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vGP; uniform float uNight;
      float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(gh(i),gh(i+vec2(1,0)),f.x), mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float n = gn(vGP.xz*0.08)*0.5 + gn(vGP.xz*0.4)*0.3 + gn(vGP.xz*3.0)*0.2;
        float r = length(vGP.xz);
        vec3 dry = vec3(0.62,0.55,0.28), lush = vec3(0.30,0.40,0.14), dirt = vec3(0.32,0.23,0.14);
        vec3 c = mix(lush, dry, smoothstep(0.35, 0.75, n));
        c = mix(dirt, c, smoothstep(9.0, 22.0, r + n * 6.0)); // bare soil under the canopy
        c *= 0.85 + gh(floor(vGP.xz*12.0))*0.3;               // grass blade speckle
        diffuseColor.rgb = c;`);
  };
  const ground = new THREE.Mesh(new THREE.CircleGeometry(800, 64), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- Lights (one shadow-casting light only) ----------
  const hemi = new THREE.HemisphereLight(0xffd4a0, 0x3a2a18, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb070, 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowEnd ? 1024 : 2048, lowEnd ? 1024 : 2048);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -45; sc.right = sc.top = 45; sc.near = 10; sc.far = 220;
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.6;
  sun.shadow.autoUpdate = false; // re-rendered only when the sun moves noticeably
  scene.add(sun, sun.target);
  const moon = new THREE.DirectionalLight(0x8fa6ff, 0); // no shadows
  moon.position.set(-60, 120, 40);
  scene.add(moon);

  // ---------- Particles ----------
  const glowTex = makeGlowTexture();
  const fireflies = makePoints(lowEnd ? 140 : 320, glowTex, u, {
    color: new THREE.Color(1.0, 0.85, 0.35), size: 0.35, area: [6, 40, 0.5, 22], speed: 1, night: true,
  });
  const dust = makePoints(lowEnd ? 160 : 400, glowTex, u, {
    color: new THREE.Color(1.0, 0.9, 0.7), size: 0.12, area: [3, 30, 1, 30], speed: 0.25, night: false,
  });
  scene.add(fireflies, dust);

  const mist = makeMist(lowEnd ? 18 : 30, u);
  scene.add(mist);

  const fogDusk = new THREE.Color(0xd9905a), fogNight = new THREE.Color(0x0b0d1c);
  const sunDusk = new THREE.Color(0xffa860), sunNight = new THREE.Color(0x5566aa);
  const hemiSkyDusk = new THREE.Color(0xffd4a0), hemiSkyNight = new THREE.Color(0x26304f);
  let lastShadowNight = -1;

  return {
    uniforms: u, sun, fireflies, dust,
    // night: 0 = golden dusk, 1 = starry night
    update(dt, time, night, renderer) {
      u.uTime.value = time; u.uNight.value = night;
      const elev = THREE.MathUtils.lerp(0.16, -0.12, night);   // sun sinks below horizon
      const az = 0.9;
      u.uSunDir.value.set(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev));
      const sElev = Math.max(elev, 0.12);                      // light keeps a shadow-casting angle
      sun.position.set(Math.cos(az) * Math.cos(sElev), Math.sin(sElev), Math.sin(az) * Math.cos(sElev)).multiplyScalar(120);
      sun.target.position.set(0, 12, 0);
      sun.intensity = THREE.MathUtils.lerp(3.0, 0.25, night);
      sun.color.copy(sunDusk).lerp(sunNight, night);
      moon.intensity = night * 0.6;
      hemi.intensity = THREE.MathUtils.lerp(0.9, 0.22, night);
      hemi.color.copy(hemiSkyDusk).lerp(hemiSkyNight, night);
      scene.fog.color.copy(fogDusk).lerp(fogNight, night);
      u.uFog.value.copy(scene.fog.color);
      scene.fog.density =THREE.MathUtils.lerp(0.0045, 0.0065, night);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(1.0, 1.25, night);
      if (Math.abs(night - lastShadowNight) > 0.01) { sun.shadow.needsUpdate = true; lastShadowNight = night; }
    },
  };
}

function makeGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const glowTexture = makeGlowTexture;

// area: [rMin, rMax, yMin, yMax] in a ring around the trunk
function makePoints(n, tex, u, o) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = o.area[0] + Math.sqrt(Math.random()) * (o.area[1] - o.area[0]);
    p[i * 3] = Math.cos(a) * r; p[i * 3 + 1] = o.area[2] + Math.random() * (o.area[3] - o.area[2]); p[i * 3 + 2] = Math.sin(a) * r;
    seed[i] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 15, 0), 60);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...u, uTex: { value: tex }, uColor: { value: o.color }, uSize: { value: o.size }, uSpeed: { value: o.speed }, uNightOnly: { value: o.night ? 1 : 0 } },
    vertexShader: `
      attribute float seed; uniform float uTime, uSize, uSpeed; varying float vA; varying float vS;
      void main(){
        vec3 p = position; float t = uTime * uSpeed + seed * 100.0;
        p += vec3(sin(t*0.7+seed*6.0)*1.6, sin(t*0.9+seed*3.0)*0.8, cos(t*0.6+seed*9.0)*1.6);
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * 600.0 / -mv.z, 1.0, 64.0);
        vA = 0.5 + 0.5 * sin(uTime * (1.5 + seed * 2.0) + seed * 30.0); vS = seed;
      }`,
    fragmentShader: `
      uniform sampler2D uTex; uniform vec3 uColor; uniform float uNight, uNightOnly; varying float vA; varying float vS;
      void main(){
        float vis = mix(1.0, smoothstep(0.05, 0.6, uNight + vS * 0.3), uNightOnly);
        vec4 t = texture2D(uTex, gl_PointCoord);
        gl_FragColor = vec4(uColor * t.rgb, t.a * vA * vis * mix(0.35, 1.0, uNightOnly));
      }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; return pts;
}

// Low ground mist hugging the roots: large soft billboards.
function makeMist(n, u) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, r = 8 + Math.random() * 22;
    p[i * 3] = Math.cos(a) * r; p[i * 3 + 1] = 0.6 + Math.random() * 1.2; p[i * 3 + 2] = Math.sin(a) * r; seed[i] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u,
    vertexShader: `attribute float seed; uniform float uTime; varying float vS;
      void main(){ vec3 p = position; p.x += sin(uTime*0.05 + seed*10.0)*3.0; p.z += cos(uTime*0.04 + seed*7.0)*3.0;
        vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(9000.0 / -mv.z, 2.0, 900.0); vS = seed; }`,
    fragmentShader: `uniform float uNight, uTime; varying float vS;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
        float a = smoothstep(0.5, 0.0, d) * 0.07;
        vec3 col = mix(vec3(1.0,0.82,0.62), vec3(0.45,0.5,0.75), uNight);
        gl_FragColor = vec4(col, a); }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; return pts;
}
