import * as THREE from 'three';
import { ALTITUDE_OFFSET, REALMS } from './config.js';
import { t } from './i18n.js';

export class HudController {
  constructor({ onAction, onSelectQuality, onSelectLang }) {
    this.onAction = onAction;
    this.onSelectQuality = onSelectQuality;
    this.onSelectLang = onSelectLang;

    this.selectedRealmIndex = 0;
    this.waypointRealmIndex = 0;

    this.el = {
      district: document.getElementById('district'),
      visited: document.getElementById('visited'),
      compass: document.getElementById('compass'),
      bearing: document.getElementById('bearing'),
      goal: document.getElementById('goal'),
      range: document.getElementById('range'),
      mode: document.getElementById('mode'),
      speed: document.getElementById('speed'),
      throttle: document.getElementById('throttle'),
      reserve: document.querySelector('#reserve i'),
      readout: document.getElementById('readout'),
      alt: document.getElementById('alt'),
      mileage: document.getElementById('mileage'),
      assist: document.getElementById('assist'),
      trial: document.getElementById('trial'),
      trialTime: document.querySelector('#trial b'),
      trialInfo: document.querySelector('#trial span'),
      guidePin: document.getElementById('guidePin'),
      guideLabel: document.querySelector('#guidePin span'),
      velocity: document.getElementById('velocity'),
      toast: document.getElementById('toast'),
      toastTitle: document.querySelector('#toast b'),
      toastSub: document.querySelector('#toast span'),
      panel: document.getElementById('panel'),
      chart: document.getElementById('chart'),
      manual: document.getElementById('manual'),
      map: document.getElementById('map'),
      pins: document.getElementById('pins'),
      destinations: document.getElementById('destinations'),
      record: document.getElementById('record'),
      tourBtn: document.querySelector('#tools button[data-do="tour"]'),
      soundBtn: document.querySelector('#tools button[data-do="sound"]'),
      invertBtn: document.getElementById('invert'),
      rendererInfo: document.getElementById('renderer'),
      renderStats: document.getElementById('renderStats'),
      photoBar: document.getElementById('photo'),
      photoFormat: document.getElementById('photoFormat'),
    };

    this.compassCtx = this.el.compass.getContext('2d');
    this.mapCtx = this.el.map.getContext('2d');
    this.toastTimer = 0;
    this._projVec = new THREE.Vector3();

    this._initVisitedDiamonds();
    this._bindEvents();
  }

  _initVisitedDiamonds() {
    this.el.visited.innerHTML = '';
    for (let i = 0; i < REALMS.length; i++) {
      const b = document.createElement('b');
      this.el.visited.appendChild(b);
    }
  }

  _bindEvents() {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-do]');
      if (btn) {
        this.onAction?.(btn.dataset.do, btn);
        return;
      }
      const qBtn = e.target.closest('[data-quality]');
      if (qBtn) {
        this.onSelectQuality?.(Number(qBtn.dataset.quality));
        return;
      }
      const lBtn = e.target.closest('[data-lang]');
      if (lBtn) {
        this.onSelectLang?.(lBtn.dataset.lang);
      }
    });

    this.el.panel.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.closePanel();
    });
  }

  showToast(title, sub = '') {
    this.el.toastTitle.textContent = t(title);
    this.el.toastSub.textContent = sub;
    this.el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.classList.remove('show');
    }, 3100);
  }

  openPanel(page, flight, modes) {
    this.el.panel.dataset.page = page;
    this.el.chart.hidden = page !== 'chart';
    this.el.manual.hidden = page !== 'help';
    document.body.classList.add('panel');
    if (!this.el.panel.open) this.el.panel.showModal();
    if (page === 'chart') {
      this.renderChart(flight, modes);
    }
  }

  closePanel() {
    if (this.el.panel.open) this.el.panel.close();
    document.body.classList.remove('panel');
  }

  isPanelOpen() {
    return this.el.panel.open;
  }

  setQualityUI(qualityPref, rendererLabel, fpsText) {
    document.querySelectorAll('[data-quality]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.quality) === qualityPref));
    });
    if (rendererLabel) this.el.rendererInfo.textContent = rendererLabel;
    if (fpsText) this.el.renderStats.textContent = fpsText;
  }

  renderChart(flight, modes) {
    const visitedCount = modes.visited.size;
    this.el.record.textContent = `${visitedCount} / ${REALMS.length} · ${flight.mileageKm.toFixed(2)} KM`;

    // Destination rows
    this.el.destinations.innerHTML = '';
    REALMS.forEach((r, idx) => {
      const distKm = (Math.hypot(r.x - flight.pos.x, r.z - flight.pos.z) / 1000).toFixed(1);
      const seen = modes.visited.has(r.id);
      const row = document.createElement('button');
      row.className = 'berth' + (idx === this.selectedRealmIndex ? ' sel' : '') + (seen ? ' seen' : '');
      row.innerHTML = `<strong>0${idx + 1}</strong> ${t(r.name)} <span>${t(seen ? '已探索' : '未探索')}</span><small>${distKm} KM</small>`;
      row.addEventListener('click', () => {
        this.selectedRealmIndex = idx;
        this.renderChart(flight, modes);
      });
      this.el.destinations.appendChild(row);
    });

    // Map canvas & pins
    const size = Math.max(240, this.el.map.clientWidth || 360);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.el.map.width = size * dpr;
    this.el.map.height = size * dpr;
    const ctx = this.mapCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.56;
    const scale = size / 4400;
    const toMap = (wx, wz) => [cx + wx * scale, cy + (wz + 850) * scale];

    // Radar concentric rings
    ctx.strokeStyle = 'rgba(220, 236, 255, 0.14)';
    ctx.lineWidth = 1;
    for (const rad of [0.22, 0.36, 0.48]) {
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, size * rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshairs
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 16);
    ctx.lineTo(size * 0.5, size - 16);
    ctx.moveTo(16, size * 0.5);
    ctx.lineTo(size - 16, size * 0.5);
    ctx.stroke();

    // Dashed route from player to selected realm
    const [px, py] = toMap(flight.pos.x, flight.pos.z);
    const sel = REALMS[this.selectedRealmIndex];
    const [tx, ty] = toMap(sel.x, sel.z);
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(255, 224, 160, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.restore();

    // Player chevron
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-flight.yaw);
    ctx.fillStyle = '#ffe0a0';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Interactive map pins
    this.el.pins.innerHTML = '';
    REALMS.forEach((r, idx) => {
      const [mx, my] = toMap(r.x, r.z);
      const pin = document.createElement('button');
      pin.className = idx === this.selectedRealmIndex ? 'sel' : '';
      pin.style.left = `${(mx / size) * 100}%`;
      pin.style.top = `${(my / size) * 100}%`;
      pin.innerHTML = `<span>${idx + 1}</span>`;
      pin.title = t(r.name);
      pin.addEventListener('click', () => {
        this.selectedRealmIndex = idx;
        this.renderChart(flight, modes);
      });
      this.el.pins.appendChild(pin);
    });
  }

  _drawCompass(yaw, targetAngle) {
    const canvas = this.el.compass;
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 42;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = this.compassCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Heading in degrees (0 = North = -Z)
    let heading = ((-yaw * 180) / Math.PI) % 360;
    if (heading < 0) heading += 360;
    this.el.bearing.textContent = String(Math.round(heading)).padStart(3, '0');

    const pxPerDeg = w / 110;
    const center = w * 0.5;
    const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

    ctx.textAlign = 'center';
    ctx.font = '600 10px "Avenir Next", Arial, sans-serif';

    const startDeg = Math.floor(heading - 60);
    const endDeg = Math.ceil(heading + 60);

    for (let d = startDeg; d <= endDeg; d++) {
      if (d % 5 !== 0) continue;
      const x = center + (d - heading) * pxPerDeg;
      const edgeFade = Math.max(0, 1 - Math.abs(x - center) / (w * 0.5));
      const norm = ((d % 360) + 360) % 360;
      const major = norm % 15 === 0;

      ctx.strokeStyle = `rgba(255,255,255,${(major ? 0.85 : 0.42) * edgeFade})`;
      ctx.lineWidth = major ? 1.4 : 1;
      ctx.beginPath();
      ctx.moveTo(x, h - (major ? 12 : 7));
      ctx.lineTo(x, h - 1);
      ctx.stroke();

      if (cardinals[norm]) {
        ctx.fillStyle = norm % 90 === 0 ? `rgba(255,224,160,${edgeFade})` : `rgba(255,255,255,${0.75 * edgeFade})`;
        ctx.fillText(cardinals[norm], x, h - 16);
      }
    }

    // Waypoint diamond on compass tape
    if (targetAngle !== null) {
      let targetDeg = ((-targetAngle * 180) / Math.PI) % 360;
      if (targetDeg < 0) targetDeg += 360;
      let diff = targetDeg - heading;
      while (diff > 180) diff -= 360;
      while (diff < -180) diff += 360;
      const wx = THREE.MathUtils.clamp(center + diff * pxPerDeg, 10, w - 10);
      ctx.save();
      ctx.translate(wx, h - 11);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = '#ffe0a0';
      ctx.fillRect(-3.5, -3.5, 7, 7);
      ctx.restore();
    }
  }

  update(flight, world, modes, camera) {
    // District & visited indicators
    const { realm, distance } = world.getNearestRealm(flight.pos);
    const inRealm = distance < realm.radius + 260;
    this.el.district.textContent = t(inRealm ? realm.name : '无尽云海');

    const diamonds = this.el.visited.children;
    for (let i = 0; i < REALMS.length; i++) {
      diamonds[i]?.classList.toggle('on', modes.visited.has(REALMS[i].id));
    }

    // Waypoint target (time trial ring or selected realm)
    const trialPos = modes.getActiveTrialTarget();
    const wpRealm = REALMS[this.waypointRealmIndex];
    const targetPos = trialPos || new THREE.Vector3(wpRealm.x, wpRealm.pad.y + 60, wpRealm.z);
    const dx = targetPos.x - flight.pos.x;
    const dz = targetPos.z - flight.pos.z;
    const targetYaw = Math.atan2(-dx, -dz);
    const distM = Math.round(flight.pos.distanceTo(targetPos));

    this._drawCompass(flight.yaw, targetYaw);
    this.el.goal.textContent = trialPos ? t('穿云计时') : t(wpRealm.name);
    this.el.range.textContent = distM >= 1000 ? `${(distM / 1000).toFixed(1)} KM` : `${distM} M`;

    // Speed, mode, throttle, boost reserve
    const kmh = Math.round(flight.speed * 3.6);
    this.el.speed.textContent = String(kmh);
    this.el.mode.textContent = t(flight.getFlightModeKey());
    this.el.throttle.style.transform = `scaleX(${Math.max(0.02, flight.throttle)})`;
    this.el.reserve.style.transform = `scaleX(${Math.max(0.01, flight.reserve)})`;
    this.el.readout.classList.toggle('power', flight.boosting);
    this.el.readout.classList.toggle('draft', flight.inDraft);

    // Altitude & mileage
    const altM = Math.round(ALTITUDE_OFFSET + flight.pos.y);
    this.el.alt.textContent = altM.toLocaleString('en-US');
    this.el.mileage.textContent = flight.mileageKm.toFixed(2);

    // Autopilot bar & button
    this.el.assist.hidden = !flight.autopilot;
    this.el.tourBtn?.setAttribute('aria-pressed', String(flight.autopilot));

    // Trial / Endless bar
    if (modes.trialActive) {
      this.el.trial.hidden = false;
      this.el.trialTime.textContent = `${modes.trialElapsed.toFixed(1)}s`;
      this.el.trialInfo.textContent = `${modes.trialIndex} / ${modes.trialRings.length}`;
    } else if (modes.endlessActive) {
      this.el.trial.hidden = false;
      this.el.trialTime.textContent = `${modes.endlessDistance.toFixed(2)} KM`;
      this.el.trialInfo.textContent = t('逐风远航');
    } else {
      this.el.trial.hidden = true;
    }

    // 3D projected guide pin
    this._projVec.copy(targetPos).project(camera);
    const inFront = this._projVec.z < 1;
    if (inFront && distM > 80) {
      const sx = (this._projVec.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-this._projVec.y * 0.5 + 0.5) * window.innerHeight;
      const clampedX = THREE.MathUtils.clamp(sx, 36, window.innerWidth - 36);
      const clampedY = THREE.MathUtils.clamp(sy, 72, window.innerHeight - 64);
      this.el.guidePin.hidden = false;
      this.el.guidePin.style.left = `${clampedX}px`;
      this.el.guidePin.style.top = `${clampedY}px`;
      this.el.guideLabel.textContent = `${trialPos ? `#${modes.trialIndex + 1}` : t(wpRealm.name)} · ${this.el.range.textContent}`;
    } else {
      this.el.guidePin.hidden = true;
    }
  }
}
