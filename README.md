# ANIMA · Digital Human Studio

Create a clothed, rigged character from reference photos or one of eight starter models. Refine it in a live 3D viewport, key poses, combine motions on a playlist and export the performance. The editor processes references, audio and motion capture in the browser. It has no sign-in, API key or application server.

![The ANIMA character editor with the starter portrait and character browser](docs/studio.jpg)

## Open the studio

- **GitHub Pages or another static host** can serve the root of this repository directly. Keep `index.html`, `studio.css`, `studio.js`, `viewer.js`, `audio-worker.js`, `sw.js`, `NOTICES.txt` and the entire `assets/` directory together. All paths are relative. No build is necessary to serve the checked-in application.
- **Standalone offline edition** runs from a single file. Download `ANIMA-Offline.html` and open it in Chrome. To build that file from source, run `npm ci` and `npm run portable`. The output is in `dist/`. This edition embeds the models, assets, WebAssembly, fonts, workers and viewer. Opening the repository's unbundled `index.html` directly from disk will fail because browsers restrict file requests.
- **Local development** uses `npm run dev` or `python3 -m http.server 8080` at the repository root. Open [localhost](http://localhost:8080/). Use a secure context and grant browser access for a live camera. Uploaded video is another option.

On an 8 GB Chromebook, begin with one character at **Chromebook Balanced**. Try **Chromebook Eco** or select **WebGL 2** in Settings if performance drops. Use the bottom status bar to check the renderer. The Automatic setting attempts WebGPU first. A device loss switches the next launch to WebGL 2. Higher quality settings increase pixel density, shadows, hair detail and still-image resolution. The 4K setting targets a width of 3,840 pixels for individual stills.

## First performance

1. Open **Create** and select a starter close to your desired build. Choose **Guided set** for a front portrait and additional angles. Include the shoulders, hips and ankles in a standing photo. The video option lets you pick individual frames. Use your own likeness or references you have permission to use.
2. In **Customize**, compare the fit with the reference. Adjust height, proportions and facial features. Drag the face with **Sculpt in viewport** enabled. Use **Hair** and **Wardrobe** for the outfit. Check the result from another angle before animating.
3. Select **Animate → Clips → New clip**. Add a key pose, move ahead one second on the ruler, and change the arm. Enable **Pose** in the inspector to drag the wrist or ankle. Alt-drag rotates that joint. Key the second pose, play it and save the clip.
4. Select **Sequence → Try example sequence** on an empty playlist to see a walk, wave, glance, expression and hand gesture together. Add clips by dragging to tracks. Move or trim a block, adjust its fade, or use **Mixer** to mute, solo and key channel weights. **Steps** places sixteenth notes at the project tempo. **Patterns** saves a group of blocks for reuse.
5. Select **Autopilot → Start autopilot**. Starting in the studio loads a living room. Adjust the profile or individual action weights. Use **Record take**, then **End take**. Select **Edit source keys**, key your edits and choose **Apply to sequence**. Edited source keys affect all blocks using that take.
6. **Export** saves a rigged GLB, an embedded glTF, a static OBJ, a BVH skeleton performance in centimeters, an editable motion JSON, still images, a silent canvas recording or a self-contained animated HTML viewer. **Save editable project** preserves the full project in an `.anima` file. Use **Library → Projects → Restore** to reopen it.

Use Space to play or pause, the arrow keys to step one frame, K to key a control, Home to reframe, F to expand the viewport, G for the grid and Ctrl S to keep a project version. Ctrl Z undoes an edit.

## What is included

| Area | Implementation |
| --- | --- |
| Character | A fitted 55-joint rig with four skin influences per vertex, 263 shape controls, age and build bases, 52 facial morphs, eye motion, direct sculpting and skin painting |
| Photo fitting | Face and pose landmarks, angle-weighted feature ratios, local color sampling, several-view blending, normalized color projection and editable template geometry |
| Hair and clothing | 62 hairstyle choices including variants and a shaved option, 34 source hair meshes, five facial hair pieces, brows, lashes and 100 wearable items including shoes and accessories |
| Motion | 275 different body capture takes, 64 hand takes for both hands, 24 studio actions and 14 expression or gaze clips. These make 377 entries before your own clips |
| Animation | Keyframes, easing curves, wrist and ankle inverse kinematics, per-channel blending, pose and gesture capture, tempo grid, patterns and camera and light keys |
| Autopilot | 25 profiles, scene-aware action selection, activity history, energy, cooldowns, pathfinding on a floor grid, prop attachments and editable take recording |
| Stage | 20 scene choices including studio and green screen, adjustable lights and props, up to six characters and separate per-character playlists |

## Processing and privacy

The hosted app loads resource packs from its own site as needed. The service worker caches visited assets on HTTPS. It does not prefetch the entire library. Use the portable build for fully offline first use. MediaPipe inference runs in WebAssembly on the CPU. Three.js uses the GPU for rendering and skinning. The audio analyzer runs in a worker.

IndexedDB stores the current project and saved versions. OPFS caches model files when available. Local storage can be cleared by the browser and is scoped to the site or local file. Keep an exported project as a backup. Projects can contain reduced reference images, projected patches, imported audio and user textures. **Remove original photos** discards the reference copies and projection patches in the current project while retaining the fitted shape. Previously saved versions and downloaded files remain separate. Review them before sharing.

## Current boundaries

- Photo fitting estimates a likeness from visible landmarks on the template. It cannot reproduce unseen geometry. Profiles, obstructions and extreme lighting can produce errors. Background segmentation is disabled. Rear views can contribute body ratios when joints are detected. Hair style selection and clothing matching need manual refinement.
- The rig and assets are real-time character assets. Skin, strand ribbons, fabric deformation and room geometry are approximations. The panel draft is a fit guide. This build has no general sewing solver, full cloth collisions or full strand simulation. Extreme controls and some outfit combinations can intersect.
- Webcam and video tracking run one detector at a time for face, body or hands. Single-camera depth and hidden joints are uncertain. Speech drives the mouth from loudness and zero crossings. This does not identify phonemes. Imported GLB, embedded glTF, OBJ and compatible FBX files are temporary previews. Retargeting requires compatible joint names and may require correcting the rest pose.
- Autopilot uses authored actions and prop cues. Furniture contacts, grips, turns and foot planting can slide. Characters do not negotiate crowd collisions. Project playback retains prop cues. A character GLB or standalone viewer exports the selected rig with outfit and sampled joint and facial tracks. Lights, stage, other actors, live secondary physics, props and audio stay outside that export.
- Native MP4 recording and webcam permission depend on the browser. WebM is the recording fallback. Neither performance on physical Chromebook hardware nor physical webcam accuracy is certified.

## Source and verification

The checked-in packs are the data source for both builds. Source changes require rebuilding the bundles. Use Node 22 or newer, npm and Python 3.

```sh
npm ci
npm run build
npm test
npm run portable
```

The tests inspect every asset shard, check animation channel order and frame counts, sample all entries on the fitted rig, solve reachable and unreachable limb targets, and check interpolation, muted layers and obstacle routing. Optional end-to-end browser checks use Python Playwright. Set `CHROMIUM` to a local executable if needed.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/browser.py
python3 tests/browser.py --portable dist/ANIMA-Offline.html --full
python3 tests/browser.py --webgpu
```

The optional WebGPU test uses software Vulkan where supported. It verifies the rendering path. Frame rate depends on the device.

## Upstream integration

| Project | What this build uses |
| --- | --- |
| [Humanoit](https://github.com/azakhary/humanoit) | Seeded eye movement and waveform code. The character foundation uses the MakeHuman mesh and rig. |
| [Charbaby](https://github.com/directed-games/charbaby) | Face landmark task and adapted skin and crown sampling. A separate desktop reconstruction can be previewed as an embedded GLB. |
| [MPFB2](https://github.com/makehumancommunity/mpfb2) and MakeHuman | Preprocessed base, attachment mappings, weights, target deltas, expression morphs and textures. Blender is unnecessary for the browser workflow. |
| [Mesh-2-Hair](https://github.com/vibegameengine/mesh-2-hair) | Curve tangents and parallel-transport frames for tapered fibers on the fitted hair meshes. |
| [GarmentCode](https://github.com/maria-korosteleva/GarmentCode) | Adapted front and back half-panel geometry for the editable fit guide. |
| [Handcraft](https://github.com/kevintngo/handcraft) | Catalog and all 64 paired gesture takes, resampled at 30 Hz and converted to the shared finger axes. |

The body motion data was obtained from [Carnegie Mellon Motion Capture Database](http://mocap.cs.cmu.edu/), created with funding from NSF EIA-0196217, via the MotionBuilder BVH conversion. [NOTICES.txt](NOTICES.txt) records credits, snapshot identifiers, asset provenance and third-party terms. Retain applicable notices when redistributing assets and clips.
