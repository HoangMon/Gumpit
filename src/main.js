import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AIRFRAMES, PHOTO_ASPECTS, QUALITY_PRESETS, REALMS } from './config.js';
import { applyDomI18n, setLangPref, t, toggleLang } from './i18n.js';
import { MechaRig } from './mecha.js';
import { PilotCharacter } from './character.js';
import { GundamCockpit } from './cockpit.js';
import { createSkyEnvMap } from './envMap.js';
import { CloudWorld } from './world.js';
import { FlightController } from './flightPhysics.js';
import { FlightAudio } from './audio.js';
import { GameModes } from './modes.js';
import { HangarController } from './hangar.js';
import { HudController } from './hud.js';

// Load saved outfit or default Extreme Gundam (assets/models/extreme_gundam.glb)
const savedOutfit = (() => {
  try {
    const raw = localStorage.getItem('changfeng.outfit.v2');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (AIRFRAMES.some((a) => a.id === parsed.model)) {
        return { weapons: [], pilot: { id: 'bailu', archetype: 'child' }, ...parsed };
      }
    }
  } catch {}
  return { model: AIRFRAMES[0].id, ...AIRFRAMES[0].defaults, weapons: [], pilot: { id: 'bailu', archetype: 'child' } };
})();

const state = {
  outfit: savedOutfit,
  ridingGundam: true,
  cameraMode: 0, // 0: chase far, 1: chase close, 2: cockpit
  lookBack: false,
  orbitYaw: 0,
  orbitPitch: 0.14,
  orbitZoom: 1,
  rightDragging: false,
  leftDragging: false,
  photoMode: false,
  photoAspectIdx: 0,
  hudHidden: false,
  invertY: localStorage.getItem('changfeng.invert') === '1',
  timeOfDay: Number(localStorage.getItem('changfeng.tod') ?? 0),
  brightness: Number(localStorage.getItem('changfeng.bright') ?? 1.0),
  qualityPref: -1, // -1 auto, 0..3 presets
  attackCombo: 0,
  attackTimer: 0,
  attackDuration: 0.34,
  comboWindow: 0,
  fpsSamples: [],
  lastFps: 60,
};

// Renderer & Scene
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.environment = createSkyEnvMap(renderer, { studio: false });
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 14000);
scene.add(camera);

const cockpit = new GundamCockpit();
camera.add(cockpit.root);

// Cinematic post-processing (subtle Bloom for sun, runes, lanterns, waterfalls, thrusters)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.34, // strength (dreamy, not blown out)
  0.55, // radius
  0.82  // threshold
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());
let useComposer = true;

// Core subsystems
const world = new CloudWorld(scene);
const mecha = new MechaRig(state.outfit, { enableTrails: true });
scene.add(mecha.root);
mecha.attachTrails(scene);

const pilot = new PilotCharacter(state.outfit.pilot);
scene.add(pilot.root, pilot.beacon);
const boardPromptEl = document.getElementById('boardPrompt');

const flight = new FlightController(world);
flight.setAirframe(state.outfit.model);

const audio = new FlightAudio();
let cameraImpact = 0;
flight.onFootstep = (intensity) => audio.playFootstep(intensity);
flight.onLanded = (pos, strength) => {
  audio.playLanding(strength);
  mecha.triggerLandingVFX(pos, strength);
  cameraImpact = Math.max(cameraImpact, strength);
};
flight.onJump = (jumpNum, pos) => {
  audio.playJump(jumpNum);
  if (jumpNum === 2) mecha.triggerTakeoffVFX(pos);
};
flight.onTakeoff = (pos) => {
  audio.playTakeoff();
  mecha.triggerTakeoffVFX(pos);
  cameraImpact = Math.max(cameraImpact, 0.75);
};
world.onThunder = (boltPos) => {
  audio.playThunder(flight.pos.distanceTo(boltPos));
};

const modes = new GameModes(scene, {
  onToast: (title, sub) => hud.showToast(title, sub),
  onChime: (freq) => audio.playChime(freq),
});

const hud = new HudController({
  onAction: handleAction,
  onSelectQuality: applyQuality,
  onSelectLang: (pref) => {
    setLangPref(pref);
    hangar.renderOptions();
    if (hud.isPanelOpen() && hud.el.panel.dataset.page === 'chart') {
      hud.renderChart(flight, modes);
    }
  },
});

const hangar = new HangarController({
  initialOutfit: state.outfit,
  onEquip: (newOutfit) => {
    const prevPilot = state.outfit.pilot || {};
    const nextPilot = newOutfit.pilot || { id: 'bailu', archetype: 'child', bustSize: 'auto' };
    if (
      nextPilot.id !== prevPilot.id ||
      nextPilot.customGlbUrl !== prevPilot.customGlbUrl
    ) {
      pilot.loadCharacter(nextPilot);
    } else if (nextPilot.archetype !== prevPilot.archetype) {
      pilot.setArchetype(nextPilot.archetype);
    }
    pilot.setBustSize(nextPilot.bustSize || 'auto');

    state.outfit = newOutfit;
    if (newOutfit.customGlbUrl) {
      mecha.loadCustomGLB(newOutfit.customGlbUrl, newOutfit.customYawOffset ?? Math.PI);
      audio.playChime(698.46);
      hud.showToast(newOutfit.customName || 'GLB', t('装配并返回'));
      return;
    }
    const toSave = {
      ...newOutfit,
      pilot: nextPilot.customGlbUrl ? { id: 'bailu', archetype: nextPilot.archetype } : nextPilot,
    };
    localStorage.setItem('changfeng.outfit.v2', JSON.stringify(toSave));
    mecha.applyOutfit(newOutfit);
    flight.setAirframe(newOutfit.model);
    audio.playChime(698.46);
    hud.showToast(AIRFRAMES.find((a) => a.id === newOutfit.model)?.name || '机库', t('装配并返回'));
  },
  onClose: () => {},
});

// Input state
const keys = new Set();
let pendingMouseX = 0;
let pendingMouseY = 0;

function applyTimeOfDay(val, showToast = false) {
  state.timeOfDay = val;
  localStorage.setItem('changfeng.tod', String(val));
  world.setTimeOfDay(val);
  document.querySelectorAll('[data-time]').forEach((b) => {
    b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.time) - val) < 0.05));
  });
  if (showToast) {
    const label = val >= 0.8 ? '夜晚' : val >= 0.3 ? '黄昏' : '白昼';
    hud.showToast(label, 'O');
  }
}

function applyBrightness(val, showToast = false) {
  state.brightness = THREE.MathUtils.clamp(val, 0.5, 1.8);
  localStorage.setItem('changfeng.bright', String(state.brightness));
  renderer.toneMappingExposure = 1.12 * state.brightness;
  const slider = document.getElementById('brightnessSlider');
  const label = document.getElementById('brightnessVal');
  if (slider) slider.value = String(state.brightness);
  if (label) label.textContent = `${Math.round(state.brightness * 100)}%`;
  if (showToast) {
    hud.showToast('亮度', `${Math.round(state.brightness * 100)}%`);
  }
}

function applyQuality(pref) {
  state.qualityPref = pref;
  const resolved = pref < 0 ? 2 : pref;
  const preset = QUALITY_PRESETS[resolved] || QUALITY_PRESETS[2];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
  renderer.shadowMap.enabled = preset.shadows;
  useComposer = resolved >= 1;
  composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
  hud.setQualityUI(pref, useComposer ? 'WebGL 2 · Bloom' : 'WebGL 2', `${Math.round(state.lastFps)} FPS`);
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloomPass.resolution.set(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function fadeJump(fn) {
  const fade = document.getElementById('fade');
  fade.classList.add('on');
  setTimeout(() => {
    fn();
    mecha.resetTrails();
    setTimeout(() => fade.classList.remove('on'), 180);
  }, 240);
}

function togglePhotoMode(force) {
  state.photoMode = force !== undefined ? force : !state.photoMode;
  document.body.classList.toggle('still', state.photoMode);
  hud.el.photoBar.hidden = !state.photoMode;
  if (state.photoMode && document.pointerLockElement) {
    document.exitPointerLock();
  }
  if (!state.photoMode) {
    state.orbitYaw = 0;
    state.orbitPitch = 0.14;
    state.orbitZoom = 1;
  }
}

function savePhoto() {
  if (useComposer) composer.render();
  else renderer.render(scene, camera);
  const aspect = PHOTO_ASPECTS[state.photoAspectIdx];
  const srcW = canvas.width;
  const srcH = canvas.height;

  let outW = srcW;
  let outH = srcH;
  if (aspect.ratio) {
    if (srcW / srcH > aspect.ratio) {
      outW = Math.round(srcH * aspect.ratio);
    } else {
      outH = Math.round(srcW / aspect.ratio);
    }
  }

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');
  ctx.drawImage(canvas, (srcW - outW) * 0.5, (srcH - outH) * 0.5, outW, outH, 0, 0, outW, outH);

  const link = document.createElement('a');
  link.download = `longwind-${Date.now()}.png`;
  link.href = out.toDataURL('image/png');
  link.click();
  hud.showToast('保存画面', `${outW} × ${outH}`);
}

function handleAction(action) {
  audio.init();
  switch (action) {
    case 'hangar':
      if (document.pointerLockElement) document.exitPointerLock();
      hud.closePanel();
      togglePhotoMode(false);
      hangar.open(state.outfit);
      break;
    case 'chart':
      if (document.pointerLockElement) document.exitPointerLock();
      togglePhotoMode(false);
      hud.openPanel('chart', flight, modes);
      break;
    case 'help':
      if (document.pointerLockElement) document.exitPointerLock();
      togglePhotoMode(false);
      hud.setQualityUI(state.qualityPref, 'WebGL 2', `${Math.round(state.lastFps)} FPS`);
      hud.openPanel('help', flight, modes);
      break;
    case 'back':
      hud.closePanel();
      break;
    case 'tour':
      flight.setAutopilot(!flight.autopilot);
      audio.playChime(flight.autopilot ? 587.33 : 440);
      break;
    case 'time': {
      const next = state.timeOfDay < 0.25 ? 0.5 : state.timeOfDay < 0.75 ? 1 : 0;
      applyTimeOfDay(next, true);
      audio.playChime(next === 1 ? 392 : next === 0.5 ? 493.88 : 587.33);
      break;
    }
    case 'view': {
      state.cameraMode = (state.cameraMode + 1) % 3;
      const viewNames = ['远景跟随', '近景跟随', '驾驶舱 3D'];
      hud.showToast(viewNames[state.cameraMode], 'C');
      break;
    }
    case 'sound': {
      const enabled = audio.toggleMute();
      document.body.classList.toggle('quiet', !enabled);
      hud.el.soundBtn?.setAttribute('aria-pressed', String(enabled));
      break;
    }
    case 'photo':
      hud.closePanel();
      togglePhotoMode();
      break;
    case 'format':
      state.photoAspectIdx = (state.photoAspectIdx + 1) % PHOTO_ASPECTS.length;
      hud.el.photoFormat.textContent = t(PHOTO_ASPECTS[state.photoAspectIdx].label);
      break;
    case 'save':
      savePhoto();
      break;
    case 'hud':
      state.hudHidden = !state.hudHidden;
      document.body.classList.toggle('hidden', state.hudHidden);
      break;
    case 'invert':
      state.invertY = !state.invertY;
      localStorage.setItem('changfeng.invert', state.invertY ? '1' : '0');
      hud.el.invertBtn?.setAttribute('aria-pressed', String(state.invertY));
      break;
    case 'land': {
      const res = flight.toggleLand();
      if (res === 'landing') hud.showToast('进近中', '');
      if (res === 'takeoff') audio.playChime(523.25);
      break;
    }
    case 'aim':
      hud.waypointRealmIndex = hud.selectedRealmIndex;
      hud.closePanel();
      hud.showToast(REALMS[hud.waypointRealmIndex].name, t('标记航向'));
      break;
    case 'go': {
      const realm = REALMS[hud.selectedRealmIndex];
      hud.waypointRealmIndex = hud.selectedRealmIndex;
      hud.closePanel();
      fadeJump(() => flight.jumpToRealm(realm));
      hud.showToast(realm.name, realm.subtitle);
      break;
    }
    case 'navigate': {
      const realm = REALMS[hud.selectedRealmIndex];
      hud.waypointRealmIndex = hud.selectedRealmIndex;
      hud.closePanel();
      flight.setAutopilot(true, realm);
      hud.showToast(realm.name, t('自动飞往'));
      break;
    }
    case 'trial':
      hud.closePanel();
      modes.toggleTrial(flight.pos, flight.forward);
      break;
    case 'explore':
      hud.closePanel();
      modes.toggleEndless();
      break;
  }
}

// Time-of-day buttons & Brightness slider in Manual
document.querySelectorAll('[data-time]').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.init();
    applyTimeOfDay(Number(btn.dataset.time), true);
  });
});
document.getElementById('brightnessSlider')?.addEventListener('input', (e) => {
  applyBrightness(Number(e.target.value), false);
});

// Language switcher
document.querySelectorAll('[data-language-switch]').forEach((btn) => {
  btn.addEventListener('click', () => {
    toggleLang();
    hangar.renderOptions();
  });
});

// Keyboard controls
window.addEventListener('keydown', (e) => {
  if (hangar.openState) return;
  audio.init();
  keys.add(e.code);

  if (e.code === 'Tab') {
    e.preventDefault();
    if (hud.isPanelOpen()) hud.closePanel();
    else handleAction('chart');
    return;
  }

  if (hud.isPanelOpen()) {
    if (e.code === 'Escape') hud.closePanel();
    return;
  }

  switch (e.code) {
    case 'Space':
      if (!e.repeat) {
        if (!state.ridingGundam) {
          e.preventDefault();
          if (pilot.triggerJump()) audio.playJump(1);
        } else if (flight.landed) {
          e.preventDefault();
          flight.triggerJump();
        }
      }
      break;
    case 'Digit0': handleAction('hangar'); break;
    case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': {
      const idx = Number(e.code.slice(5)) - 1;
      hud.selectedRealmIndex = idx;
      hud.waypointRealmIndex = idx;
      fadeJump(() => flight.jumpToRealm(REALMS[idx]));
      hud.showToast(REALMS[idx].name, REALMS[idx].subtitle);
      break;
    }
    case 'KeyR': {
      if (!e.repeat) togglePilotMount();
      break;
    }
    case 'KeyG': handleAction('tour'); break;
    case 'KeyO': handleAction('time'); break;
    case 'BracketLeft': applyBrightness(state.brightness - 0.1, true); break;
    case 'BracketRight': applyBrightness(state.brightness + 0.1, true); break;
    case 'KeyC': handleAction('view'); break;
    case 'KeyB':
      if (!e.repeat) {
        state.lookBack = !state.lookBack;
        state.orbitYaw = 0;
        state.orbitPitch = 0.14;
        hud.showToast(state.lookBack ? '正面自由视角' : '跟随视角', 'B');
      }
      break;
    case 'KeyP': handleAction('photo'); break;
    case 'KeyV': handleAction('hud'); break;
    case 'KeyM': handleAction('sound'); break;
    case 'KeyH': handleAction('help'); break;
    case 'KeyF': handleAction('land'); break;
    case 'KeyI': handleAction('invert'); break;
    case 'KeyL': handleAction('trial'); break;
    case 'KeyN': handleAction('explore'); break;
    case 'KeyZ': flight.triggerBarrelRoll(1); break;
    case 'KeyX': flight.triggerBarrelRoll(-1); break;
    case 'KeyU': flight.triggerFlip(); break;
    case 'KeyT':
      flight.levelOut();
      state.orbitYaw = 0;
      state.orbitPitch = 0.14;
      state.orbitZoom = 1;
      break;
    case 'KeyY':
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.();
      break;
    case 'AltLeft':
    case 'AltRight':
      if (document.pointerLockElement) document.exitPointerLock();
      break;
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// Mouse controls (Pointer Lock, Left-Drag Steer, Right-Drag Orbit, Wheel Zoom)
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function togglePilotMount() {
  if (state.ridingGundam) {
    if (!flight.landed) {
      hud.showToast('Hạ cánh trước để xuống Gundam', 'F / R');
      return;
    }
    state.ridingGundam = false;
    if (state.cameraMode === 2) state.cameraMode = 0;
    state.lookBack = false;
    state.orbitYaw = 0;
    state.orbitPitch = 0.16;
    pilot.spawnBesideGundam(flight.pos, flight.yaw, world);
    pilot.beacon.visible = true;
    audio.playChime(523.25);
    hud.showToast('Chế độ Nhân vật · Không thể bay', 'R để lên lại Gundam');
  } else {
    const dist = pilot.pos.distanceTo(flight.pos);
    if (dist > 9.5) {
      hud.showToast(`Còn cách Gundam ${Math.round(dist)}m`, 'Lại gần để lên khoang lái');
      return;
    }
    state.ridingGundam = true;
    pilot.root.visible = false;
    pilot.beacon.visible = false;
    if (boardPromptEl) boardPromptEl.hidden = true;
    state.orbitYaw = 0;
    state.orbitPitch = 0.14;
    audio.playChime(783.99);
    mecha.triggerTakeoffVFX(flight.pos);
    cameraImpact = Math.max(cameraImpact, 0.35);
    hud.showToast('Đã lên khoang lái Gundam', 'Sẵn sàng cất cánh');
  }
}

boardPromptEl?.addEventListener('click', () => {
  audio.init();
  togglePilotMount();
});

function triggerMeleeAttack() {
  if (!state.ridingGundam) return;
  if (state.attackTimer > 0.16) return; // smooth combo buffer
  state.attackCombo = state.comboWindow > 0 ? (state.attackCombo % 3) + 1 : 1;
  state.attackDuration = state.attackCombo === 3 ? 0.54 : 0.42;
  state.attackTimer = state.attackDuration;
  state.comboWindow = 0.95;

  audio.playSlash(state.attackCombo);
  mecha.triggerAttackVFX(state.attackCombo);
  cameraImpact = Math.max(cameraImpact, state.attackCombo === 3 ? 0.36 : 0.16);
}

canvas.addEventListener('mousedown', (e) => {
  if (document.body.classList.contains('mobile')) return; // Mobile uses dedicated ⚔ Attack & touch camera drag!
  audio.init();
  if (e.button === 2 || state.photoMode) {
    state.rightDragging = true;
  } else if (e.button === 0) {
    state.leftDragging = true;
    if (!hud.isPanelOpen() && !hangar.openState) {
      if (document.pointerLockElement === canvas) {
        triggerMeleeAttack();
      } else {
        canvas.requestPointerLock?.();
        triggerMeleeAttack();
      }
    }
  }
});

window.addEventListener('mouseup', () => {
  state.rightDragging = false;
  state.leftDragging = false;
});

document.addEventListener('pointerlockchange', () => {
  document.body.classList.toggle('locked', document.pointerLockElement === canvas);
});

window.addEventListener('mousemove', (e) => {
  if (hud.isPanelOpen() || hangar.openState) return;
  // In Front Free-Look (Key B), Photo Mode, or Right-Drag: rotate ONLY the camera around Gundam!
  if (
    state.rightDragging ||
    (state.photoMode && state.leftDragging) ||
    (state.lookBack && (document.pointerLockElement === canvas || state.leftDragging))
  ) {
    state.orbitYaw -= e.movementX * 0.0055;
    state.orbitPitch = THREE.MathUtils.clamp(state.orbitPitch + e.movementY * 0.0045, -0.55, 0.95);
    return;
  }
  if (document.pointerLockElement === canvas || state.leftDragging) {
    const sign = state.invertY ? 1 : -1;
    pendingMouseX -= e.movementX * 0.0022;
    pendingMouseY += e.movementY * 0.0018 * sign;
  }
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  state.orbitZoom = THREE.MathUtils.clamp(state.orbitZoom + e.deltaY * 0.0008, 0.55, 2.2);
}, { passive: false });

// Auto-detect mobile / touch screen for minimal mobile UI
const isTouchDevice = () =>
  window.matchMedia('(pointer: coarse)').matches ||
  (navigator.maxTouchPoints > 0 && window.innerWidth <= 1024);

function updateMobileClass() {
  document.body.classList.toggle('mobile', isTouchDevice());
}
updateMobileClass();
window.addEventListener('resize', updateMobileClass);

// Virtual Analog Joystick (#turnPad) + Touch Camera Drag + Action Buttons
const touchStick = { id: null, x: 0, y: 0, cx: 0, cy: 0, maxR: 42 };
const turnPad = document.getElementById('turnPad');
const turnKnob = turnPad?.querySelector('i');

if (turnPad) {
  const updateStick = (clientX, clientY) => {
    const dx = clientX - touchStick.cx;
    const dy = clientY - touchStick.cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, touchStick.maxR);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(ang) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(ang) * clamped : 0;
    touchStick.x = kx / touchStick.maxR; // -1 (left) .. +1 (right)
    touchStick.y = -ky / touchStick.maxR; // -1 (back) .. +1 (forward)
    if (turnKnob) turnKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
  };
  const resetStick = () => {
    touchStick.id = null;
    touchStick.x = 0;
    touchStick.y = 0;
    if (turnKnob) turnKnob.style.transform = 'translate(0px, 0px)';
  };
  turnPad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    audio.init();
    const rect = turnPad.getBoundingClientRect();
    touchStick.id = e.pointerId;
    touchStick.cx = rect.left + rect.width * 0.5;
    touchStick.cy = rect.top + rect.height * 0.5;
    turnPad.setPointerCapture(e.pointerId);
    updateStick(e.clientX, e.clientY);
  });
  turnPad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== touchStick.id) return;
    e.preventDefault();
    updateStick(e.clientX, e.clientY);
  });
  turnPad.addEventListener('pointerup', (e) => { if (e.pointerId === touchStick.id) resetStick(); });
  turnPad.addEventListener('pointercancel', (e) => { if (e.pointerId === touchStick.id) resetStick(); });
}

// Single-finger drag on canvas to steer / orbit camera on mobile
const touchCam = { id: null, lastX: 0, lastY: 0 };
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  if (hud.isPanelOpen() || hangar.openState) return;
  audio.init();
  if (touchCam.id === null) {
    touchCam.id = e.pointerId;
    touchCam.lastX = e.clientX;
    touchCam.lastY = e.clientY;
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch' || e.pointerId !== touchCam.id) return;
  const dx = e.clientX - touchCam.lastX;
  const dy = e.clientY - touchCam.lastY;
  touchCam.lastX = e.clientX;
  touchCam.lastY = e.clientY;
  if (state.lookBack || state.photoMode) {
    state.orbitYaw -= dx * 0.0075;
    state.orbitPitch = THREE.MathUtils.clamp(state.orbitPitch + dy * 0.006, -0.55, 0.95);
  } else {
    const sign = state.invertY ? 1 : -1;
    pendingMouseX -= dx * 0.0042;
    pendingMouseY += dy * 0.0034 * sign;
  }
});
const endTouchCam = (e) => { if (e.pointerId === touchCam.id) touchCam.id = null; };
canvas.addEventListener('pointerup', endTouchCam);
canvas.addEventListener('pointercancel', endTouchCam);

// Touch hold buttons (Boost / Up-Jump / Down)
document.querySelectorAll('#touch [data-hold]').forEach((btn) => {
  const code = btn.dataset.hold;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    audio.init();
    btn.classList.add('pressed');
    if (code === 'KeyE') {
      if (!state.ridingGundam) {
        if (pilot.triggerJump()) audio.playJump(1);
      } else if (flight.landed) {
        flight.triggerJump();
      } else {
        keys.add(code);
      }
    } else {
      keys.add(code);
    }
  });
  const release = () => {
    btn.classList.remove('pressed');
    keys.delete(code);
  };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('pointerleave', release);
});

// Touch Attack (3-hit melee combo) & Front Free-Look toggle
document.getElementById('touchAttack')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  audio.init();
  triggerMeleeAttack();
});
document.getElementById('touchPilot')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  audio.init();
  togglePilotMount();
});
document.getElementById('touchLookBack')?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  audio.init();
  state.lookBack = !state.lookBack;
  state.orbitYaw = 0;
  state.orbitPitch = 0.14;
  hud.showToast(state.lookBack ? '正面自由视角' : '跟随视角', 'B');
});

// Camera update
const camTargetPos = new THREE.Vector3();
const camLookAt = new THREE.Vector3();
let camGroundBlend = 0; // 0 = flying (Gundam dead-center), 1 = walking (Gundam slightly below center)

function updateCamera(dt) {
  const speedRatio = Math.min(1, flight.speed / 150);
  const targetFov = state.cameraMode === 2 ? 72 : 58 + speedRatio * 10 + (flight.boosting ? 9 : 0);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
  camera.updateProjectionMatrix();

  const inCockpit = state.cameraMode === 2 && !state.photoMode;
  mecha.root.visible = !inCockpit;
  cockpit.root.visible = inCockpit;

  if (state.photoMode) {
    const dist = 11 * state.orbitZoom;
    const yaw = flight.yaw + state.orbitYaw;
    camTargetPos.set(
      flight.pos.x + Math.sin(yaw) * Math.cos(state.orbitPitch) * dist,
      flight.pos.y + Math.sin(state.orbitPitch) * dist + 1.5,
      flight.pos.z + Math.cos(yaw) * Math.cos(state.orbitPitch) * dist
    );
    camera.position.lerp(camTargetPos, 0.18);
    camera.lookAt(flight.pos.x, flight.pos.y + 0.8, flight.pos.z);
    return;
  }

  if (inCockpit) {
    // 3D Linear-Seat Gundam Cockpit View (with subtle footstep & touchdown bounce!)
    const walkBounce = flight.landed
      ? Math.pow(Math.abs(Math.sin(flight.walkPhase)), 0.75) * 0.25 * flight.walkSpeed
      : 0;
    const eyeOffset = new THREE.Vector3(0, 1.85 + walkBounce, -0.6).applyQuaternion(flight.quat);
    camera.position.copy(flight.pos).add(eyeOffset);
    if (cameraImpact > 0.01) {
      camera.position.y -= cameraImpact * 0.55;
      cameraImpact *= Math.max(0, 1 - dt * 8.5);
    }
    camera.quaternion.copy(flight.quat);
    return;
  }

  if (!state.ridingGundam) {
    // Close third-person human character camera (scaled to 1/4-scale Pilot!)
    const arch = pilot.getArchetypeSpec();
    const dist = (state.cameraMode === 0 ? 4.4 : 2.9) * state.orbitZoom;
    const camYaw = pilot.yaw + state.orbitYaw + (state.lookBack ? Math.PI : 0);
    const camPitch = THREE.MathUtils.clamp(state.orbitPitch, -0.35, 0.78);
    camTargetPos.set(
      pilot.pos.x + Math.sin(camYaw) * Math.cos(camPitch) * dist,
      pilot.pos.y + arch.height * 0.85 + Math.sin(camPitch) * dist,
      pilot.pos.z + Math.cos(camYaw) * Math.cos(camPitch) * dist
    );
    camera.position.lerp(camTargetPos, Math.min(1, dt * 11.0));
    camLookAt.set(pilot.pos.x, pilot.pos.y + arch.height * 0.72, pilot.pos.z);
    camera.lookAt(camLookAt);
    return;
  }

  // Smoothly blend framing between Flying (centered) and Walking (slightly below center)
  const targetGround = flight.landed ? 1 : 0;
  camGroundBlend += (targetGround - camGroundBlend) * Math.min(1, dt * 5.5);

  // Chase camera (Far / Close + Orbit + LookBack)
  const flyDist = state.cameraMode === 0 ? 16.0 : 9.6;
  const walkDist = state.cameraMode === 0 ? 13.5 : 8.8;
  const baseDist = THREE.MathUtils.lerp(flyDist, walkDist, camGroundBlend) * state.orbitZoom;
  const dist = baseDist + (flight.boosting ? 2.4 : 0);
  const backSign = state.lookBack ? -1 : 1;
  const camYaw = flight.yaw + state.orbitYaw + (state.lookBack ? Math.PI : 0);
  const camPitch = state.orbitPitch - flight.pitch * 0.35 * backSign;

  const camHeight = THREE.MathUtils.lerp(1.6, 2.8, camGroundBlend);
  camTargetPos.set(
    flight.pos.x + Math.sin(camYaw) * Math.cos(camPitch) * dist,
    flight.pos.y + Math.sin(camPitch) * dist + camHeight,
    flight.pos.z + Math.cos(camYaw) * Math.cos(camPitch) * dist
  );

  // Subtle boost camera shake + heavy touchdown impact thump
  if (flight.boosting) {
    camTargetPos.x += (Math.random() - 0.5) * 0.22;
    camTargetPos.y += (Math.random() - 0.5) * 0.22;
  }
  if (cameraImpact > 0.01) {
    camTargetPos.y -= cameraImpact * 1.15;
    camTargetPos.x += (Math.random() - 0.5) * 0.35 * cameraImpact;
    cameraImpact *= Math.max(0, 1 - dt * 8.5);
  }

  camera.position.lerp(camTargetPos, Math.min(1, dt * 9.0));

  // Flying: look right at Gundam center (0.2m torso center) -> dead-center on screen!
  // Walking: look slightly above Gundam (+2.4m) & slightly ahead -> Gundam sits slightly below screen center!
  const lookAhead = THREE.MathUtils.lerp(1.5, 5.5, camGroundBlend);
  const lookYOffset = THREE.MathUtils.lerp(0.25, 2.45, camGroundBlend);
  camLookAt.copy(flight.pos).addScaledVector(flight.forward, state.lookBack ? -lookAhead : lookAhead);
  camLookAt.y += lookYOffset;
  camera.lookAt(camLookAt);
}

// Initialize UI & start loop
applyDomI18n();
hud.el.invertBtn?.setAttribute('aria-pressed', String(state.invertY));
applyTimeOfDay(state.timeOfDay, false);
applyBrightness(state.brightness, false);
applyQuality(-1);
resize();
window.addEventListener('resize', resize);

// Hide loading veil smoothly
requestAnimationFrame(() => {
  document.body.classList.add('ready');
  hud.showToast(REALMS[0].name, REALMS[0].subtitle);
});

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (dt > 0.001) {
    state.fpsSamples.push(1 / dt);
    if (state.fpsSamples.length > 45) state.fpsSamples.shift();
    state.lastFps = state.fpsSamples.reduce((a, b) => a + b, 0) / state.fpsSamples.length;
  }

  if (!state.photoMode && !hangar.openState) {
    const stickThrottle = Math.abs(touchStick.y) > 0.12 ? touchStick.y : 0;
    const stickTurn = Math.abs(touchStick.x) > 0.12 ? touchStick.x : 0;
    const input = {
      throttle: THREE.MathUtils.clamp((keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + stickThrottle, -1, 1),
      turn: THREE.MathUtils.clamp((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + stickTurn, -1, 1),
      pitch: (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0),
      lift: (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0),
      boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      brake: keys.has('Space'),
      mouseYaw: pendingMouseX,
      mousePitch: pendingMouseY,
    };
    pendingMouseX = 0;
    pendingMouseY = 0;

    if (state.ridingGundam) {
      flight.update(dt, input);
      mecha.root.position.copy(flight.pos);
      mecha.root.quaternion.copy(flight.quat);
      if (state.attackTimer > 0) state.attackTimer = Math.max(0, state.attackTimer - dt);
      if (state.comboWindow > 0) state.comboWindow = Math.max(0, state.comboWindow - dt);

      const landNorm = flight.landingTimer > 0 ? Math.sin((flight.landingTimer / 0.58) * Math.PI) * flight.landingStrength : 0;
      const takeoffNorm = flight.takeoffTimer > 0 ? Math.sin((flight.takeoffTimer / 0.72) * Math.PI) : 0;
      const attackState = state.attackTimer > 0
        ? { active: true, combo: state.attackCombo, progress: 1 - state.attackTimer / state.attackDuration }
        : null;

      mecha.update(elapsed, {
        dt,
        speed: flight.speed,
        throttle: flight.throttle,
        boosting: flight.boosting,
        landed: flight.landed,
        walkPhase: flight.walkPhase,
        walkSpeed: flight.walkSpeed,
        landAmt: landNorm,
        inJump: flight.inJump,
        heightAboveGround: flight.heightAboveGround,
        takeoffAmt: takeoffNorm,
        attack: attackState,
        onPackEvent: (ev) => {
          if (ev === 'detach') {
            audio.playChime(440);
          } else if (ev === 'dock') {
            audio.playChime(880);
            mecha.triggerTakeoffVFX(flight.pos);
            cameraImpact = Math.max(cameraImpact, 0.45);
          }
        },
      });
      world.update(elapsed, dt, flight.pos, flight.speed, camera.position);
      modes.update(dt, flight.pos, flight.speed);
      audio.update(flight.speed, flight.throttle, flight.boosting, flight.landed);
    } else {
      // On-foot Pilot Character mode: strictly grounded (cannot fly without boarding Gundam!)
      pilot.update(dt, elapsed, input, world);
      mecha.update(elapsed, {
        dt,
        speed: 0,
        throttle: 0,
        boosting: false,
        landed: true,
        walkPhase: 0,
        walkSpeed: 0,
        landAmt: 0,
        inJump: false,
        heightAboveGround: 0,
        takeoffAmt: 0,
        attack: null,
      });
      const canBoard = pilot.pos.distanceTo(flight.pos) <= 9.5;
      pilot.updateBeacon(elapsed, flight.pos, canBoard);
      if (boardPromptEl) boardPromptEl.hidden = !canBoard;
      world.update(elapsed, dt, pilot.pos, Math.hypot(pilot.vel.x, pilot.vel.z), camera.position);
      audio.update(0, 0, false, true);
    }
  } else {
    world.update(elapsed, 0, flight.pos, 0, camera.position);
    pendingMouseX = 0;
    pendingMouseY = 0;
  }

  updateCamera(dt);
  cockpit.update(dt, flight, { turn: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) });
  hud.update(flight, world, modes, camera);
  if (useComposer) composer.render();
  else renderer.render(scene, camera);
}

animate();
