# Z-Axis Awards submission: BERINGIN

Copy each field into the form at https://www.meshy.ai/z-axis-awards/submit
Fill in the parts marked [ISI] yourself.

---

## Title
BERINGIN

## Track
XR (explorable virtual worlds, ready-to-use avatars and immersive XR experiences)

## Entrant / team
[ISI: your name, or the team members' names]

## Cover image
Use a landscape shot of the tree at dusk, with UI hidden (press V). The start of `screenshots/desktop-dusk.jpg` works as a draft. A 16:9 capture from a wider window looks better.

## Demo video (public link on YouTube / Vimeo / Bilibili)
[ISI: link]
Suggested 60–90 s shot list (record with V pressed so no UI shows):
1. Title menu orbit around the tree at golden dusk (5 s)
2. Walking up to the roots in first person, hanging roots swaying (10 s)
3. Walking through the hollow under the trunk (8 s)
4. Climbing the bark: desktop, and in VR gripping with the controllers (15 s)
5. Finding a light: chime, the light spirals up into the canopy (10 s)
6. Dusk turning into a starry night as more lights are found (10 s)
7. Finale: the whole tree glows and the camera rises to the view from the crown (15 s)

## Link to experience the work (optional, but strongly recommended)
[ISI: Vercel URL, e.g. https://beringin.vercel.app]
Works in a Windows browser (keyboard + mouse) and in the Meta Quest Browser (Enter VR).

---

## Description

**BERINGIN** is a calm WebXR exploration of one giant banyan tree, 45 metres tall, standing alone in a meadow at dusk. There are no enemies and no game over. You find nine large firefly lights hidden where the tree is hardest to reach: between the roots, in the hollow beneath the trunk, out on the canopy rim and at the very crown. Each light you find rises into the canopy, and the tree glows a little more. Dusk slowly turns into a starry night. When all nine are found, the whole banyan lights up and you look out over the world from its crown.

In Indonesia the *beringin* is a tree of shelter, memory and quiet awe. The experience is built to make you feel small next to it: you climb its stilt roots, walk under its trunk, and hear the wind and crickets in its leaves.

**How it is experienced**
- *Desktop (Windows browser):* WASD + mouse look, Space to jump, Shift to run. Walk into bark to climb.
- *VR (Meta Quest Browser, Enter VR):* smooth locomotion or point-and-trigger teleport, 30° snap turn, A to jump. The core mechanic is climbing: grip the bark or roots with the controller and pull your body up. A comfort vignette (can be turned off) and a light counter on your left wrist round it out.
- Falling never kills you: you drift down softly and land on your feet.
- Every lit-up light has a positional, humming sound, so you can find hidden lights by ear.
- English / Indonesian text. Settings and progress are saved in the browser.

**Where AI and 3D were used**
- The **banyan tree, the only 3D model in the work, was generated with Meshy** (`beringin.glb`, with base colour, normal and metallic-roughness textures at 2K). It is the center of the whole experience: the world, the level layout, the collision and the goal all come from its shape.
- **Everything else is procedural code, not models:** the sky with its dusk-to-night cycle and stars, the meadow ground, low mist, fireflies, light dust, the nine light orbs, and all audio. The audio (wind, leaf rustle, crickets, music that grows fuller with every light, chimes, footsteps on soil vs wood, climbing scrapes) is synthesized live with the Web Audio API.
- The nine lights are **placed automatically by probing the AI-generated mesh** with BVH raycasts. Each one sits above a real walkable nook of the generated tree, so the level design comes from the AI model itself.
- Leaves and hanging roots sway through a vertex shader. A fragment shader adds bioluminescent speckles that spread across the canopy as lights are found.

**Creative workflow**
1. Generated the giant banyan in Meshy (textured, about 895k triangles).
2. Optimised it for standalone VR with glTF-Transform + meshoptimizer: a render mesh simplified to about 161k triangles with meshopt compression and WebP textures at 2K (41 MB → 3.3 MB), plus a separate 71k-triangle collision mesh.
3. Built a capsule character controller on three-mesh-bvh, so you can walk on roots and branches, climb bark, and never pass through the trunk.
4. Added WebXR locomotion, controller climbing, teleport, a comfort vignette and the wrist HUD.
5. Polished the mood: one shadow-casting light updated only when the sun moves, limited particles, and foveated rendering, all aimed at 72 fps on Quest.
6. Deployed as a static HTTPS site on Vercel (WebXR needs HTTPS).

---

## AI and creative tools used (declaration)
- **Meshy**: AI generation of the banyan tree 3D model and its PBR textures (the key 3D asset)
- **Claude (Anthropic) / Claude Code**: AI coding assistant used to write the WebXR code, shaders, procedural audio and asset pipeline
- **Three.js**: 3D rendering and WebXR
- **three-mesh-bvh**: collision and raycasting against the tree
- **glTF-Transform, meshoptimizer, sharp**: model simplification, compression and texture conversion
- **Vite**: build tool
- **Vercel**: hosting
- **Web Audio API**: all sound, synthesized in code
[ISI: add any other tool you used, e.g. video editing software]

## Process screenshots (optional, also proof of use for the Meshy tool award)
- A screenshot of the tree in your Meshy workspace / generation page [ISI]
- `screenshots/menu.jpg`, `screenshots/desktop-dusk.jpg`, `screenshots/desktop-finale.jpg`
- Optional: the wireframe/collision view, or a before/after of the triangle count

---

## Build in Public (optional, extra prize)
- Post a video showing BERINGIN on Instagram, TikTok, YouTube, X or Facebook, from your own account.
- Use the event tag and link shown in the submission page's Build in Public step [ISI: copy the exact tag from the form].
- Mark it as a paid campaign: the platform's paid-partnership label, or **#ad** where there is no such label.
- Paste the link into the Build in Public step. Keep the video public and unedited until 31 Jan 2027.

Draft caption:
> Climbing a 45 m banyan tree in WebXR 🌳✨ Nine firefly lights hide in its roots, its hollow and its crown. Find them all and the whole tree lights up. Built for the Z-Axis Awards (XR track) with a tree generated in @MeshyAI. Plays in the browser and on Quest. [link] [event tag] #ad

## Deadline
Submissions close **24 January 2027, 23:59 UTC**.
