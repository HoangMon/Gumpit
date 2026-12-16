# 长风 · 云海飞行 (Longwind · Sea of Clouds)

A modular Three.js 3D mecha free-flight web game recreated from scratch with procedural 3D airframes, custom atmospheric sky & sea-of-clouds shaders, four distinct realms, interactive 3D hangar customization, procedural Web Audio, and bilingual Chinese/English UI.

## Quick Start

Because the project uses native ES Modules (`<script type="module">`), run it through any local HTTP server:

### Windows (Zero Dependencies)
```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```
This starts a local server at `http://localhost:8080/` and opens your browser automatically.

### Or with Node / Python / VS Code
- `npx serve .`
- `python -m http.server 8080`
- VS Code **Live Server** extension on `index.html`

## Project Structure

```
├── index.html             # Semantic UI, SVG icon sprites, HUD, Hangar, Chart & Manual dialogs
├── styles/flight.css      # Indigo glassmorphism HUD, Hangar, Chart & responsive styling
├── src/
│   ├── main.js            # Bootstrap, Three.js renderer, camera modes, input, photo mode, loop
│   ├── config.js          # 4 Realms, 3 Airframes, 4 Armor Finishes, paint swatches, quality presets
│   ├── i18n.js            # Bilingual Chinese (zh-CN) / English (EN) localization
│   ├── mecha.js           # Procedural 3D Mecha (Firekite / Aegis / Selene), silk ribbons, contrails, mach cone
│   ├── hangar.js          # Interactive 3D Hangar preview stage with live paint/material customization
│   ├── world.js           # Atmospheric sky shader, animated sea of clouds, 4 Realms, updrafts, cranes, lightning
│   ├── flightPhysics.js   # 6-DOF flight model, boost reserve, barrel rolls, 180° flip, auto-land, autopilot
│   ├── audio.js           # Procedural Web Audio synthesizer (wind, turbine, afterburner, chimes, thunder)
│   ├── modes.js           # Realm discovery, Time Trial (穿云计时), Endless Flight (逐风远航)
│   └── hud.js             # Sliding compass tape, 2D Flight Chart radar, gauges, 3D guide pin, toasts
└── start.ps1              # Built-in Windows PowerShell HTTP server
```

## Controls

| Action | Key |
|---|---|
| Throttle Up / Down | `W` / `S` |
| Bank & Turn | `A` / `D` or Mouse (click to lock, `Alt`/`Esc` to release) |
| Pitch Up / Down | `↑` / `↓` or Mouse |
| Vertical Lift / Descend | `E` / `Q` |
| Afterburner Boost / Airbrake | `Shift` / `Space` |
| Barrel Roll / 180° Flip | `Z` `X` / `U` |
| Auto-Land / Takeoff | `F` |
| Hangar (3D Mecha Customization) | `0` |
| Flight Chart / Autopilot Tour | `Tab` / `G` |
| Jump to Realm 1–4 / Reset | `1`–`4` / `R` |
| Camera View / Look Back / Orbit | `C` / `B` / Right-Drag + Scroll |
| Time Trial / Endless Flight | `L` / `N` |
| Photo Mode / Hide HUD | `P` / `V` |
| Audio Mute / Fullscreen / Manual | `M` / `Y` / `H` |
| Level Out / Invert Pitch | `T` / `I` |
