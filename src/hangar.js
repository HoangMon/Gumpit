import * as THREE from 'three';
import { AIRFRAMES, FINISHES, PAINT_SWATCHES, WEAPON_INVENTORY } from './config.js';
import { MechaRig } from './mecha.js';
import { PilotCharacter, BUILTIN_CHARACTERS } from './character.js';
import { CHARACTER_ARCHETYPES, BUST_PHYSICS_PRESETS, updateCharacterRig } from './characterRig.js';
import { createSkyEnvMap } from './envMap.js';
import { t } from './i18n.js';

export class HangarController {
  constructor({ onEquip, onClose, initialOutfit }) {
    this.dialog = document.getElementById('hangar');
    this.stage = document.getElementById('stage');
    this.canvas = document.getElementById('hangarCanvas');
    this.onEquip = onEquip;
    this.onClose = onClose;

    this.committed = {
      ...initialOutfit,
      weapons: [...(initialOutfit.weapons || [])],
      pilot: { id: 'bailu', archetype: 'child', ...(initialOutfit.pilot || {}) },
    };
    this.draft = {
      ...initialOutfit,
      weapons: [...(initialOutfit.weapons || [])],
      pilot: { id: 'bailu', archetype: 'child', ...(initialOutfit.pilot || {}) },
    };
    this.activeTab = 'models';
    this.openState = false;

    this.yaw = 0.55;
    this.pitch = 0.12;
    this.distance = 8.4;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.rafId = 0;
    this.clock = new THREE.Clock();

    this._initScene();
    this._buildUI();
    this._bindEvents();
  }

  _initScene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.environment = createSkyEnvMap(this.renderer, { studio: true });
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.2, 100);

    // Studio 3-point lighting
    const hemi = new THREE.HemisphereLight(0xaad4ff, 0x16253a, 1.1);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d6, 2.4);
    key.position.set(6, 9, 7);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x6bd4ff, 1.7);
    rim.position.set(-7, 5, -6);
    this.scene.add(rim);

    // Turntable pedestal
    const ped = new THREE.Group();
    ped.position.y = -2.65;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.6, 0.28, 48),
      new THREE.MeshStandardMaterial({ color: 0x102236, metalness: 0.75, roughness: 0.28 })
    );
    ped.add(disc);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.18, 0.035, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xffe0a0 })
    );
    goldRing.rotation.x = Math.PI * 0.5;
    goldRing.position.y = 0.15;
    ped.add(goldRing);
    this.scene.add(ped);

    this.mecha = new MechaRig(this.draft, { enableTrails: false });
    this.mecha.root.position.y = 0.45;
    this.scene.add(this.mecha.root);

    // 1/4-scale Pilot Character preview standing right beside Gundam on the turntable!
    this.pilotPreview = new PilotCharacter(this.draft.pilot);
    this.pilotPreview.root.position.set(2.15, -2.51, 0.75);
    this.pilotPreview.root.rotation.y = -0.35;
    this.pilotPreview.root.visible = true;
    this.scene.add(this.pilotPreview.root);
  }

  _buildUI() {
    this.modelsEl = document.getElementById('models');
    this.paintsEl = document.getElementById('paints');
    this.finishesEl = document.getElementById('finishes');
    this.serialEl = document.getElementById('serial');
    this.airNameEl = document.getElementById('airName');
    this.weaponGroupsEl = document.getElementById('weaponGroups');
    this.weaponCountBadge = document.getElementById('weaponCountBadge');
    this.modelsPane = document.getElementById('modelsPane');
    this.weaponsPane = document.getElementById('weaponsPane');
    this.pilotPane = document.getElementById('pilotPane');
    this.tabModelsBtn = document.getElementById('tabModels');
    this.tabWeaponsBtn = document.getElementById('tabWeapons');
    this.tabPilotBtn = document.getElementById('tabPilot');
    this.pilotModelsEl = document.getElementById('pilotModels');
    this.pilotArchetypesEl = document.getElementById('pilotArchetypes');
    this.pilotBustSizesEl = document.getElementById('pilotBustSizes');

    this.renderOptions();
  }

  _setTab(tab) {
    this.activeTab = tab;
    if (this.modelsPane) this.modelsPane.hidden = tab !== 'models';
    if (this.weaponsPane) this.weaponsPane.hidden = tab !== 'weapons';
    if (this.pilotPane) this.pilotPane.hidden = tab !== 'pilot';
    this.tabModelsBtn?.setAttribute('aria-selected', String(tab === 'models'));
    this.tabWeaponsBtn?.setAttribute('aria-selected', String(tab === 'weapons'));
    this.tabPilotBtn?.setAttribute('aria-selected', String(tab === 'pilot'));
  }

  renderPilotOptions() {
    if (!this.pilotModelsEl || !this.pilotArchetypesEl) return;
    const p = this.draft.pilot || { id: 'bailu', archetype: 'child' };

    this.pilotModelsEl.innerHTML = '';
    for (const ch of BUILTIN_CHARACTERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = ch.name;
      btn.setAttribute('aria-pressed', String(!p.customGlbUrl && p.id === ch.id));
      btn.addEventListener('click', () => {
        this.draft.pilot = { id: ch.id, archetype: ch.archetype };
        this.pilotPreview?.loadCharacter(this.draft.pilot);
        this.renderPilotOptions();
      });
      this.pilotModelsEl.appendChild(btn);
    }
    if (p.customGlbUrl) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = p.customName || 'Custom Character';
      btn.setAttribute('aria-pressed', 'true');
      this.pilotModelsEl.appendChild(btn);
    }

    this.pilotArchetypesEl.innerHTML = '';
    for (const arch of Object.values(CHARACTER_ARCHETYPES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${arch.name} (${arch.height.toFixed(2)}m)`;
      btn.setAttribute('aria-pressed', String(p.archetype === arch.id));
      btn.addEventListener('click', () => {
        this.draft.pilot = { ...p, archetype: arch.id };
        this.pilotPreview?.setArchetype(arch.id);
        this.renderPilotOptions();
      });
      this.pilotArchetypesEl.appendChild(btn);
    }

    if (this.pilotBustSizesEl) {
      const curBust = p.bustSize || 'auto';
      this.pilotBustSizesEl.innerHTML = '';
      for (const bp of Object.values(BUST_PHYSICS_PRESETS)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = bp.name;
        btn.setAttribute('aria-pressed', String(curBust === bp.id));
        btn.addEventListener('click', () => {
          this.draft.pilot = { ...p, bustSize: bp.id };
          this.pilotPreview?.setBustSize(bp.id);
          this.renderPilotOptions();
        });
        this.pilotBustSizesEl.appendChild(btn);
      }
    }
  }

  _toggleWeapon(weaponDef) {
    const list = [...(this.draft.weapons || [])];
    const idx = list.indexOf(weaponDef.id);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      // Prevent hand overlap: replace existing weapon in same slot
      const filtered = list.filter((id) => {
        const w = WEAPON_INVENTORY.find((x) => x.id === id);
        if (!w) return false;
        if (weaponDef.slot === 'dual' || w.slot === 'dual') return false;
        return w.slot !== weaponDef.slot;
      });
      filtered.push(weaponDef.id);
      this.draft.weapons = filtered;
      this.mecha.applyOutfit(this.draft);
      this.renderOptions();
      return;
    }
    this.draft.weapons = list;
    this.mecha.applyOutfit(this.draft);
    this.renderOptions();
  }

  renderWeaponInventory() {
    if (!this.weaponGroupsEl) return;
    const equipped = this.draft.weapons || [];
    if (this.weaponCountBadge) this.weaponCountBadge.textContent = String(equipped.length);

    // Group weapons by ownerId
    const groupsMap = new Map();
    for (const w of WEAPON_INVENTORY) {
      if (!groupsMap.has(w.ownerId)) {
        groupsMap.set(w.ownerId, { ownerId: w.ownerId, ownerName: w.ownerName, items: [] });
      }
      groupsMap.get(w.ownerId).items.push(w);
    }

    // Pin currently selected model's weapon group right at the top!
    const groups = Array.from(groupsMap.values()).sort((a, b) => {
      if (a.ownerId === this.draft.model) return -1;
      if (b.ownerId === this.draft.model) return 1;
      return 0;
    });

    const slotLabel = { rightHand: 'Tay phải', leftHand: 'Tay trái / Khiên', dual: 'Song kiếm' };

    this.weaponGroupsEl.innerHTML = '';
    for (const g of groups) {
      const isNative = g.ownerId === this.draft.model;
      const box = document.createElement('div');
      box.className = 'weaponGroup' + (isNative ? ' ownerActive' : '');

      const hdr = document.createElement('div');
      hdr.className = 'weaponGroupHeader';
      hdr.innerHTML = `<span>${g.ownerName}</span>${isNative ? '<span class="ownerTag">ĐÚNG MODEL</span>' : ''}`;
      box.appendChild(hdr);

      const grid = document.createElement('div');
      grid.className = 'weaponList';
      for (const w of g.items) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'weaponBtn';
        btn.setAttribute('aria-pressed', String(equipped.includes(w.id)));
        btn.innerHTML = `<span>${w.name}</span><span class="weaponSlotTag">${slotLabel[w.slot] || w.slot}</span>`;
        btn.addEventListener('click', () => this._toggleWeapon(w));
        grid.appendChild(btn);
      }
      box.appendChild(grid);
      this.weaponGroupsEl.appendChild(box);
    }
  }

  renderOptions() {
    // Airframe buttons
    this.modelsEl.innerHTML = '';
    for (const af of AIRFRAMES) {
      const btn = document.createElement('button');
      btn.title = af.serial;
      btn.innerHTML = `${t(af.name)}${af.modularWings ? '<span class="modBadge" title="Cánh module tự bay tới">✦</span>' : ''}`;
      btn.setAttribute('aria-pressed', String(this.draft.model === af.id));
      btn.addEventListener('click', () => {
        delete this.draft.customGlbUrl;
        delete this.draft.customName;
        const rotBtn = document.getElementById('rotateGlbBtn');
        if (rotBtn) rotBtn.hidden = true;
        this.draft.model = af.id;
        this.draft.weapons = []; // Detach weapons by default when switching models for clean optimization!
        Object.assign(this.draft, af.defaults);
        this.mecha.applyOutfit(this.draft);
        this.renderOptions();
      });
      this.modelsEl.appendChild(btn);
    }

    // Paint channels
    this.paintsEl.innerHTML = '';
    const channels = [
      { key: 'armor', label: '主甲' },
      { key: 'silk', label: '飘带' },
      { key: 'glow', label: '辉光' },
    ];
    for (const ch of channels) {
      const row = document.createElement('div');
      row.className = 'paintRow';

      const lab = document.createElement('label');
      lab.textContent = t(ch.label);
      row.appendChild(lab);

      const swatches = document.createElement('div');
      swatches.className = 'swatches';
      for (const hex of PAINT_SWATCHES[ch.key]) {
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'swatch' + (this.draft[ch.key].toLowerCase() === hex.toLowerCase() ? ' active' : '');
        sw.style.background = hex;
        sw.addEventListener('click', () => {
          this.draft[ch.key] = hex;
          this.mecha.applyOutfit(this.draft);
          this.renderOptions();
        });
        swatches.appendChild(sw);
      }
      row.appendChild(swatches);

      const picker = document.createElement('input');
      picker.type = 'color';
      picker.value = this.draft[ch.key];
      picker.addEventListener('input', () => {
        this.draft[ch.key] = picker.value;
        this.mecha.applyOutfit(this.draft);
      });
      row.appendChild(picker);

      this.paintsEl.appendChild(row);
    }

    // Armor finishes
    this.finishesEl.innerHTML = '';
    for (const fin of FINISHES) {
      const btn = document.createElement('button');
      btn.textContent = t(fin.name);
      btn.setAttribute('aria-pressed', String(this.draft.finish === fin.id));
      btn.addEventListener('click', () => {
        this.draft.finish = fin.id;
        this.mecha.applyOutfit(this.draft);
        this.renderOptions();
      });
      this.finishesEl.appendChild(btn);
    }

    const af = AIRFRAMES.find((a) => a.id === this.draft.model) || AIRFRAMES[0];
    this.serialEl.textContent = af.serial;
    this.airNameEl.textContent = t(af.name);
    this.renderWeaponInventory();
    this.renderPilotOptions();
  }

  _bindEvents() {
    this.stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.stage.setPointerCapture(e.pointerId);
    });

    this.stage.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw -= dx * 0.008;
      this.pitch = Math.max(-0.45, Math.min(0.65, this.pitch + dy * 0.006));
    });

    this.stage.addEventListener('pointerup', () => {
      this.dragging = false;
    });

    this.stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.distance = Math.max(4.6, Math.min(13.5, this.distance + e.deltaY * 0.005));
    }, { passive: false });

    document.getElementById('reverseRig').addEventListener('click', () => {
      this.yaw += Math.PI;
    });
    document.getElementById('zoomIn').addEventListener('click', () => {
      this.distance = Math.max(4.6, this.distance - 1.1);
    });
    document.getElementById('zoomOut').addEventListener('click', () => {
      this.distance = Math.min(13.5, this.distance + 1.1);
    });
    document.getElementById('homeRig').addEventListener('click', () => {
      this.yaw = 0.55;
      this.pitch = 0.12;
      this.distance = 8.4;
    });

    document.getElementById('factory').addEventListener('click', () => {
      const af = AIRFRAMES.find((a) => a.id === this.draft.model) || AIRFRAMES[0];
      Object.assign(this.draft, af.defaults);
      this.mecha.applyOutfit(this.draft);
      this.renderOptions();
    });

    this.tabModelsBtn?.addEventListener('click', () => this._setTab('models'));
    this.tabWeaponsBtn?.addEventListener('click', () => this._setTab('weapons'));
    this.tabPilotBtn?.addEventListener('click', () => this._setTab('pilot'));

    const charGlbBtn = document.getElementById('importCharGlbBtn');
    const charGlbInput = document.getElementById('charGlbInput');
    charGlbBtn?.addEventListener('click', () => charGlbInput?.click());
    charGlbInput?.addEventListener('change', () => {
      const file = charGlbInput.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const name = file.name.replace(/\.(glb|gltf)$/i, '');
      const arch = this.draft.pilot?.archetype || 'adult';
      this.draft.pilot = { id: 'custom', archetype: arch, customGlbUrl: url, customName: name };
      this.pilotPreview?.loadCharacter(this.draft.pilot);
      this.renderPilotOptions();
    });
    document.getElementById('clearWeaponsBtn')?.addEventListener('click', () => {
      this.draft.weapons = [];
      this.mecha.applyOutfit(this.draft);
      this.renderOptions();
    });

    const cancel = () => {
      this.draft = { ...this.committed, weapons: [...(this.committed.weapons || [])] };
      this.mecha.applyOutfit(this.draft);
      this.close();
    };
    document.getElementById('discard').addEventListener('click', cancel);
    document.getElementById('leaveHangar').addEventListener('click', cancel);
    this.dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      cancel();
    });

    const glbBtn = document.getElementById('importGlbBtn');
    const rotBtn = document.getElementById('rotateGlbBtn');
    const glbInput = document.getElementById('glbInput');
    glbBtn?.addEventListener('click', () => glbInput?.click());
    rotBtn?.addEventListener('click', () => {
      if (!this.draft.customGlbUrl) return;
      this.draft.customYawOffset = ((this.draft.customYawOffset ?? Math.PI) + Math.PI * 0.5) % (Math.PI * 2);
      this.mecha.setCustomYawOffset(this.draft.customYawOffset);
    });
    glbInput?.addEventListener('change', () => {
      const file = glbInput.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      this.draft.customGlbUrl = url;
      this.draft.customName = file.name.replace(/\.(glb|gltf)$/i, '');
      this.draft.customYawOffset = Math.PI;
      this.mecha.loadCustomGLB(url, this.draft.customYawOffset, (rigStatus) => {
        this.serialEl.textContent = `GLB · ${rigStatus}`;
      });
      if (rotBtn) rotBtn.hidden = false;
      this.serialEl.textContent = 'GLB · LOADING...';
      this.airNameEl.textContent = this.draft.customName;
    });

    document.getElementById('equip').addEventListener('click', () => {
      this.committed = {
        ...this.draft,
        weapons: [...(this.draft.weapons || [])],
        pilot: { ...(this.draft.pilot || { id: 'bailu', archetype: 'child' }) },
      };
      this.onEquip?.({
        ...this.committed,
        weapons: [...this.committed.weapons],
        pilot: { ...this.committed.pilot },
      });
      this.close();
    });
  }

  open(currentOutfit) {
    this.committed = { ...currentOutfit };
    this.draft = { ...currentOutfit };
    this.mecha.applyOutfit(this.draft);
    this.renderOptions();
    this.openState = true;
    document.body.classList.add('panel');
    this.dialog.showModal();
    this._resize();
    this.clock.start();
    this._loop();
  }

  close() {
    if (!this.openState) return;
    this.openState = false;
    cancelAnimationFrame(this.rafId);
    if (this.dialog.open) this.dialog.close();
    document.body.classList.remove('panel');
    this.onClose?.();
  }

  _resize() {
    const rect = this.stage.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _loop() {
    if (!this.openState) return;
    this.rafId = requestAnimationFrame(() => this._loop());
    this._resize();

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const tSec = this.clock.elapsedTime;
    if (!this.dragging) {
      this.yaw += 0.0028;
    }

    this.mecha.update(tSec, { dt, speed: 12, throttle: 0.25, boosting: false, landed: false });
    if (this.pilotPreview?.rig) {
      updateCharacterRig(this.pilotPreview.rig, {
        dt,
        time: tSec,
        archetype: this.pilotPreview.archetype,
        moveSpeed: 0,
        walkPhase: 0,
        inAir: false,
      });
    }

    const cx = Math.sin(this.yaw) * Math.cos(this.pitch) * this.distance;
    const cy = Math.sin(this.pitch) * this.distance + 0.7;
    const cz = Math.cos(this.yaw) * Math.cos(this.pitch) * this.distance;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(0, 0.45, 0);

    this.renderer.render(this.scene, this.camera);
  }
}
