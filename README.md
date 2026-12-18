# Gumpit — 3D Gundam Free-Flight, Combat & Pilot Character Sandbox

[![Live Demo](https://img.shields.io/badge/Play%20Live-GitHub%20Pages-00d8ff?style=for-the-badge)](https://hoangmon.github.io/Gumpit/)
[![Three.js](https://img.shields.io/badge/Three.js-0.172.0-black?style=for-the-badge&logo=threedotjs)](https://threejs.org/)
[![Zero Build](https://img.shields.io/badge/Stack-Native%20ES%20Modules-f7df1e?style=for-the-badge&logo=javascript)](#game-engineering--programming-techniques)

**Gumpit** is a browser-based 3D mecha flight, melee combat, and human pilot sandbox built with **Three.js** and native **ES Modules** (zero bundler required). Pilot **16 rigged Gundam / Mobile Suit `.glb` models** across four aerial realms, dismount on foot as **13 playable Pilot Characters** scaled to 1/4 of a Gundam, customize loadouts in a live 3D Hangar, and switch seamlessly between chase cam, front-orbit cam, and a full 3D cockpit interior.

**Play Live:** https://hoangmon.github.io/Gumpit/

---

## Gundam & Mobile Suit Models (16 Rigged Airframes)

All Mobile Suits are loaded from `.glb` assets in `assets/models/`, auto-rigged by `src/glbRig.js`, and enter the world **unarmed by default** (native weapon bones detached/hidden for performance) until equipped via the **Hangar → Weapons** inventory.

| # | Model | Serial | Wing System | Signature Arsenal (Hangar Inventory) |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Ootori Strike Gundam** | `GAT-X105E` | ✦ Modular Auto-Dock | Anti-Ship Sword, Ootori Shield |
| 2 | **Aile Strike Gundam** | `GAT-X105` | ✦ Modular Auto-Dock | 57mm Beam Rifle, Anti-Beam Shield |
| 3 | **Justice Gundam** | `ZGMF-X09A` | ✦ Modular Auto-Dock | Dual Lacerta Beam Sabers, Lupus Beam Rifle, Bassel Boomerang, Anti-Beam Shield |
| 4 | **Gundam Bael** | `ASW-G-01` | ✦ Modular Auto-Dock | Dual Bael Swords |
| 5 | **Extreme Gundam** | `EX-01` | Folding Flight Wings | Unarmed / Cross-Model Weapon Mount |
| 6 | **Barbatos 4th Form** | `ASW-G-08` | Standard Thrusters | Giant Mace, Long Sword (Katana), 300mm Smoothbore Gun |
| 7 | **Barbatos 1st Form** | `ASW-G-08-1` | Standard Thrusters | Barbatos 1st Mace |
| 8 | **Gundam EX** | `RX-78(G)E` | Standard Thrusters | EX Beam Rifle, EX Combat Shield, Shoulder Gatling Gun |
| 9 | **LAH Gundam** | `EG-01` | Standard Thrusters | Beam Naginata (Javelin), LAH Beam Rifle, LAH Shield |
| 10 | **RX-78-2 Gundam** | `RX-78-2` | Standard Thrusters | BOWA Beam Rifle, RX-78-2 Shield, Hyper Bazooka |
| 11 | **RX-78-2 (Saber Ver.)** | `RX-78-2S` | Standard Thrusters | RX-78 Beam Saber, RX-78 Saber Shield |
| 12 | **RX-79[G] Ez-8** | `RX-79[G]Ez-8` | Standard Thrusters | Ground Combat Loadout |
| 13 | **GM Sniper Custom** | `RGM-79SC` | Standard Thrusters | R-4 Beam Sniper Rifle, Beam Spray Gun |
| 14 | **RGM-79 GM** | `RGM-79` | Standard Thrusters | GM Beam Spray Gun |
| 15 | **MS-18E Kämpfer** | `MS-18E` | High-Mobility Verniers | Heavy Assault Loadout |
| 16 | **MS-06 Zaku II** | `MS-06` | Standard Thrusters | Zeon Mobile Suit Loadout |

> **✦ Modular Wing Pack Mode**: On `Ootori Strike`, `Aile Strike`, `Justice`, and `Gundam Bael`, the flight pack automatically detaches and flies away upon landing, then swoops back in from behind and docks onto the Gundam when jumping above flight threshold or taking off.

---

## Pilot Characters (13 Playable Models)

Pilot characters run on a completely independent human skeleton engine (`src/characterRig.js` & `src/character.js`), scaled to **~1/4 of Gundam height** with ground-only physics (pilots must board their parked Gundam to fly). Players can also import any custom `.glb` pilot directly in the Hangar.

| # | Character | Default Archetype | Skeleton Standard | Secondary Physics & Animation Support |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Bailu (Star Rail)** | Child (`1.30m`) | Custom / Anime | Dragon Tail (10 cat-tail styles + silk run), Skirt/Cloth, Hair, 30 Fingers, Face |
| 2 | **Malfoy Draconia** | Adult Female (`1.64m`) | Custom / Anime | 2-Tier Bust, Skirt/Robe Cloth, Hair, 30 Fingers, Full Facial Rig |
| 3 | **Citlali (Genshin)** | Adult Female (`1.64m`) | MMD Index-Bound | 2-Tier Bust, Skirt (`Q_*`) & Pendants, Hair, 30 Fingers, Eyes |
| 4 | **Mint (NTE)** | Adult Female (`1.64m`) | `Bip001` (489 bones) | 2-Tier Bust, Cat Tail, Ribbons/Sleeves, Hair, 30 Fingers, 83-Bone Facial Rig |
| 5 | **Mint Swimsuit (NTE)** | Adult Female (`1.64m`) | `Bip001` (IBM Restored) | 2-Tier Bust, Cat Tail, Attached Chest Bow & Ribbon, Hair, 30 Fingers, Facial Rig |
| 6 | **Evita (AoV)** | Adult Female (`1.64m`) | `Bip001` (176 bones) | Flowing Hair Chains, 30 Fingers |
| 7 | **Happy Meek (Uma)** | Adult Female (`1.64m`) | Umamusume (~700 bones) | 2-Tier Bust, Horse Tail & Ears, Skirt/Ribbons, Hair, 30 Fingers, Facial Rig |
| 8 | **Hishi Miracle (Uma)** | Adult Female (`1.64m`) | Umamusume (~700 bones) | 2-Tier Bust, Horse Tail & Ears, Skirt/Ribbons, Hair, 30 Fingers, Facial Rig |
| 9 | **Ikuno Dictus (Uma)** | Adult Female (`1.64m`) | Umamusume (~700 bones) | 2-Tier Bust, Horse Tail & Ears, Skirt/Ribbons, Hair, 30 Fingers, Facial Rig |
| 10 | **Mei Satake (Uma)** | Adult Female (`1.64m`) | Umamusume (~700 bones) | 2-Tier Bust, Horse Tail & Ears, Skirt/Ribbons, Hair, 30 Fingers, Facial Rig |
| 11 | **Venus Paques (Uma)** | Adult Female (`1.64m`) | Umamusume (~700 bones) | 2-Tier Bust, Horse Tail & Ears, Skirt/Ribbons, Hair, 30 Fingers, Facial Rig |
| 12 | **Matina** | Adult Female (`1.64m`) | Static Mesh (0 bones) | Unrigged showcase model |
| 13 | **Pilot Model #3875** | Adult Female (`1.64m`) | Static Mesh (0 bones) | Unrigged showcase model |

---

## Core Features

### Mecha Flight, Ground Locomotion & Combat
- **Seamless Flight ↔ Ground Transitions**: Land anywhere across the world without locking to landing pads, complete with impact crouch absorption. While on foot in a Gundam, jump repeatedly—once jump altitude exceeds the flight threshold, thrusters ignite and smoothly transition back into free 3D flight.
- **3-Hit Melee Combat Combo (`Left Click`)**: Three distinct full-body punch animations synchronized with torso twist, leg stepping, wing/equipment recoil, and seamless upper-body blending while running.
- **Per-Gundam Plasma Thrusters & Boost VFX**: Custom-angled vernier plasma flames per airframe with animated Mach shock-diamonds, plus a 140-particle electric cyan-blue & crimson-red spark stream when boosting.
- **Unified Hangar (`0` / Top-Left Button)**:
  - **Airframes**: Switch between all 16 Gundams with live 3D turntable preview, armor/accent/glow color customization, and surface finishes.
  - **Weapons**: Owner-categorized arsenal (30+ weapons) with native GLB bone toggling and cross-model 3D weapon mounting.
  - **Pilot**: Select any of the 13 characters, switch between **4 Skeleton Archetypes** (`Child`, `Adult Female`, `Adult Male`, `Elder`), tune **Mass-Based Bust Physics** (`Auto`, `Small`, `Medium`, `Large`, `Extra`), or import a local `.glb` file.

### Independent Pilot Character System
- **Dismount & Board (`R`)**: Exit a landed Gundam to explore on foot at 1/4 scale. The parked Gundam projects a glowing holographic boarding beacon ring; walk within `9.5m` and press `R` to climb back into the cockpit.
- **15 Choreographed Idle Actions**: Automatically cycles through expressive full-body gestures—*Wave Hello*, *Brush Hair*, *Hand Inspect & Finger Wave*, *Peace Sign + Wink*, *Morning Stretch*, *Shy Foot-Tap*, *Ballet Balance*, *Thinking Chin-Rest*, *Joyful Bounce*, *Checking Shoe*, *Polite Bow*, *Arms Crossed*, *Sky Gaze*, *Rhythm Sway*, and *Relaxed Breathing*—each synchronized with **30 finger joints**, leg stances, and **facial expressions**.
- **10 Slow Cat-Tail Idle Styles & Silky Running Glide**: Tailed characters lazily cycle through 10 feline tail-wag moods when standing still and transition into a flowing, cloth-like aerodynamic glide when running.

### Cameras, Lighting & Cross-Platform UI
- **3 Camera Perspectives**:
  - **Third-Person Chase Cam** (centered on Gundam in flight; slightly elevated framing when walking).
  - **Front-Facing Inspection Orbit (`B`)**: Free 360° camera rotation around the front of the Gundam or Pilot without forcing the character to turn away.
  - **3D Cockpit Interior View**: Full first-person pilot seat view inside the Gundam's panoramic cockpit with HUD overlays and zero camera-clipping flicker.
- **Dynamic Day/Night Cycle & Brightness Slider**: Smooth atmospheric transitions from bright daylight to starry night skies with real-time exposure/lighting control.
- **Responsive Mobile Touch Controls**: Auto-detected minimal mobile UI featuring a 360° virtual analog joystick, single-finger canvas camera drag, and compact thumb action cluster (`Attack`, `Jump/Ascend`, `Descend`, `Boost`, `Camera`, `Board/Dismount`).

---

## Game Engineering & Programming Techniques

### 1. Zero-Build Native ES Module Architecture
The entire application runs directly in modern browsers using an `<script type="importmap">` loading **Three.js `0.172.0`** from CDN, with clean separation of concerns across 20 modular files in `src/`:
- **Core Loop & Input**: `src/main.js`, `src/modes.js`, `src/hud.js`, `src/i18n.js`
- **Mecha Pipeline**: `src/mecha.js`, `src/glbRig.js`, `src/weapons.js`, `src/flightPhysics.js`, `src/cockpit.js`
- **Pilot Character Pipeline**: `src/character.js`, `src/characterRig.js`
- **World, Rendering & Audio**: `src/world.js`, `src/shaders.js`, `src/textures.js`, `src/envMap.js`, `src/audio.js`, `src/hangar.js`, `src/config.js`

### 2. Decoupled Dual-Skeleton Procedural Rigging & Quaternion Retargeting
Mecha (`src/glbRig.js`) and human pilots (`src/characterRig.js`) use completely separate rigging architectures:
- **Basis-Invariant Joint Capture (`modelToParent`)**: At load time, each bone captures its rest quaternion and the rotation transform from **model space → bone parent space** (`inv(inv(qModel) * qParentWorld)`). Every procedural animation rotates around clean model-space axes (`X/Y/Z`) projected into local bone space via quaternion axis-angle composition and `Quaternion.slerp`, making animations invariant across **Mixamo, VRM, MMD, 3ds Max `Bip001`, Unreal, and Umamusume** bone orientations.
- **Auto-Calibrated Arm Drop & Forward Elbow Axes**: Computes the exact rest-pose vector `pForearm - pUpperArm` to automatically drop T-pose/A-pose arms to natural relaxed angles and derives each elbow's true hinge axis via `cross(armVec, +Z)`.
- **Inverse-Bind-Matrix (IBM) Pose Recovery**: For `.glb` files exported frozen mid-animation (such as `Mint Swimsuit` or tilted mecha armatures), unit-scale `inverseBindMatrices` are inverted and multiplied (`IBM[parent] * inv(IBM[child])`) selectively on core `Bip001-*` chains—restoring clean upright bind poses without disturbing non-unit intermediate facial or bust helper bones.
- **Pelvis-Roll Counter-Compensation**: Thigh joints automatically counter-rotate by `-hipRoll` and `-0.7 * hipTwist`, giving fluid feminine hip sway without introducing sideways knee wobble.

### 3. Real-Time 2nd-Order Spring-Damper Secondary Physics
Soft-body and cloth dynamics in `src/characterRig.js` are driven by explicit 2D damped harmonic oscillators (`a = k(x_target - x) - c·v + impulse`, clamped step `Δt ≤ 0.033s`):
- **2-Tier Mass-Based Bust Physics**: Primary (`bustL/R`) and delayed outer-tissue (`bustTipL/R`) springs respond to heel-strike impulses, alternating L/R footsteps, vertical acceleration, landing shock, and yaw turn inertia. Combines rotational pitch/sway with scale-normalized vertical soft-tissue translation (`bodyBounds.height * 0.011`) projected into local parent space.
- **Skirt & Cloth Chains with Thigh-Collision Lift**: Classifies cloth bones by spatial quadrant (`isFront`, `isBack`, `isLeft`, `isRight`) and parent chain depth (`calcChainDepth`), dynamically lifting front/back skirt strips based on live thigh pitch angles (`curHipL/R`) plus wind drag and fall updraft.
- **Multi-Segment Hair, Ears & Feline/Silk Tails**: Propagates phase-lagged waves (`d * 0.85` cat-tail lag) down arbitrary-depth bone chains with low-stiffness cloth springs (`k = 24, c = 6.2`) for liquid inertia.

### 4. Articulated 30-Finger & Living Facial Expression System
- **30-Bone Hand Articulation**: Maps Thumb, Index, Middle, Ring, and Pinky across proximal/intermediate/distal segments (supporting both named finger rigs and `Bip001 Finger0..4` / MMD index rigs) with per-gesture curl profiles.
- **Procedural Facial Life**: Drives independent L/R upper & lower eyelids (periodic natural blinking, playful winking, dreamy half-lids), randomized eye saccades with pose-specific gaze targets, asymmetric eyebrow lifts, jaw breathing, lip-corner smiles, cheek lifts, and VRM/MMD **BlendShape morph targets**.

### 5. Custom GLSL Shaders, Procedural World & VFX
- **Vernier Plasma Thruster Shader (`src/mecha.js`)**: Custom GLSL vertex/fragment shader rendering volumetric thruster cones with animated Mach shock-diamonds, core-to-edge color gradients, and view-dependent Fresnel edge fade, paired with a GPU `BufferGeometry` spark particle system for Boost trails.
- **Procedural Environment (`src/world.js`, `src/envMap.js`, `src/shaders.js`)**: Generates 4 distinct sky-island realms (*Emerald Gate*, *Snow Well*, *Sky Ark*, *Thunder Lake*), volumetric cloud layers, heightfield terrain sampling (`getGroundHeight`), and sphere-vs-world collision resolution (`resolveCollision`).

---

## Controls

### Desktop
| Key / Input | Action |
| :--- | :--- |
| **`W` `A` `S` `D`** | Move / Fly / Steer |
| **`Shift`** | Boost (Flight) / Sprint (On Foot) |
| **`Space`** | Jump / Ascend (Jump high enough in Gundam to initiate flight) |
| **`C` / `Ctrl`** | Descend |
| **`Left Click`** | 3-Hit Melee Combo (Gundam) |
| **`Mouse Drag`** | Orbit Camera |
| **`B`** | Toggle Front-Facing Inspection Camera |
| **`V`** | Cycle Camera Views (Chase / 3D Cockpit) |
| **`R`** | Dismount Pilot / Board Parked Gundam (within `9.5m`) |
| **`0`** | Open / Close 3D Hangar |

### Mobile
- **Left Virtual Joystick**: 360° omnidirectional movement & flight steering.
- **Canvas Single-Finger Drag**: Smooth camera orbit.
- **Right Action Buttons**: Attack (`⚔`), Ascend/Jump (`▲`), Descend (`▼`), Boost (`⚡`), Camera (`👁`), Board/Dismount (`👤`).

---

## Running Locally

Because the game uses ES Modules and fetches `.glb` assets, serve the workspace over HTTP rather than opening `index.html` directly via `file://`:

```powershell
# Using the included zero-dependency Windows PowerShell HTTP server
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

Then open **http://localhost:8080/** in your browser.
