const DICT = {
  '长风 · 云海飞行': 'Longwind · Sea of Clouds',
  '长 风': 'Longwind',
  '长风': 'Longwind',
  '机库': 'Hangar',
  '退出': 'Exit',
  '海拔': 'Altitude',
  '油门': 'Throttle',
  '单击画面转向': 'Click to steer',
  'Alt / Esc 释放鼠标': 'Alt / Esc to release',
  '升降': 'Lift',
  '着陆': 'Land',
  '起飞': 'Takeoff',
  '巡航': 'Cruise',
  '操作': 'Controls',
  '自动巡航': 'Autopilot',
  '接管': 'Take over',
  '悬停': 'Hover',
  '加力': 'Boost',
  '滑翔': 'Glide',
  '爬升': 'Climb',
  '俯冲': 'Dive',
  '步行': 'Walk',
  '跳跃': 'Jump',
  '远景跟随': 'Chase Far',
  '近景跟随': 'Chase Close',
  '驾驶舱 3D': '3D Cockpit',
  '正面自由视角': 'Front Free-Look',
  '跟随视角': 'Follow Camera',
  '已着陆': 'Landed',
  '进近中': 'Landing',
  '继续飞行': 'Resume',
  '拖动环绕 · 滚轮变焦 · V 隐藏界面': 'Drag to orbit · Scroll to zoom · V to hide controls',
  '原幅': 'Original',
  '保存画面': 'Save photo',
  '拖动旋转 · 滚轮缩放': 'Drag to rotate · Scroll to zoom',
  '机体': 'Airframe',
  '涂装': 'Paint',
  '恢复预设': 'Reset paint',
  '装甲材质': 'Armor finish',
  '取消': 'Cancel',
  '装配并返回': 'Equip & return',
  '主甲': 'Armor',
  '飘带': 'Silk',
  '辉光': 'Glow',
  '极限高达': 'Extreme Gundam',
  '二号机高达': 'Gundam Unit 02',
  '高达维达尔': 'Gundam Vidar',
  '导入 .GLB 模型': 'Import .GLB',
  '赤鸢': 'Firekite',
  '玄甲': 'Aegis',
  '望舒': 'Selene',
  '珠光釉': 'Pearl',
  '哑光陶': 'Matte',
  '拉丝钛': 'Brushed',
  '镜面铬': 'Chrome',
  '青崖天门': 'Emerald Gate',
  '雪岭天井': 'Snow Well',
  '扶摇云舟': 'Sky Ark',
  '雷池': 'Thunder Lake',
  '无尽云海': 'Open Sky',
  '云 海 航 图': 'FLIGHT CHART',
  '四境巡游': 'Four Realms',
  '标记航向': 'Set course',
  '前往起点': 'Jump to start',
  '自动飞往': 'Fly there',
  '逐风远航': 'Endless flight',
  '穿云计时': 'Time trial',
  '飞行手册': 'Flight manual',
  '自动': 'Auto',
  '流畅': 'Fast',
  '均衡': 'Balanced',
  '精细': 'High',
  '电影': 'Cinema',
  '画质': 'Quality',
  '天色': 'Time of day',
  '白昼': 'Day',
  '黄昏': 'Dusk',
  '夜晚': 'Night',
  '亮度': 'Brightness',
  '操纵': 'Flight',
  '探索': 'Explore',
  '加速 · 减速': 'Throttle up / down',
  '倾斜转弯': 'Bank & turn',
  '抬头 · 俯冲': 'Pitch up / down',
  '垂直升降': 'Vertical lift',
  '加力 · 空刹': 'Boost / Airbrake',
  '横滚 · 翻身折返': 'Barrel roll / 180° flip',
  '自动着陆 · 起飞': 'Auto-land / Takeoff',
  '穿云计时 · 逐风远航': 'Time trial / Endless flight',
  '航图 · 自动巡航': 'Chart / Autopilot',
  '切换空域 · 复位': 'Jump realm / Reset',
  '换镜头 · 回望': 'Camera / Look back',
  '环绕 · 变焦': 'Orbit / Zoom',
  '右键拖动 · 滚轮': 'Right-drag · Scroll',
  '定格 · 隐藏仪表': 'Photo mode / Hide HUD',
  '声音 · 全屏': 'Audio / Fullscreen',
  '改平 · 重置镜头': 'Level out / Reset cam',
  '反转纵轴': 'Invert pitch',
  '定格取景': 'Photo mode',
  '航图': 'Chart',
  '返回飞行': 'Resume flight',
  '已探索': 'Visited',
  '未探索': 'Unvisited',
  '天门石桥': 'Gate Bridge',
  '天井前坪': 'Well Approach',
  '云舟前甲板': 'Ark Foredeck',
  '引雷台': 'Lightning Platform',
  '武器库': 'Weapons',
  '卸下全部': 'Unarmed',
  '默认空手优化 · 按所属机体分类选择武器': 'Unarmed by default · Weapons grouped by model',
};

let langPref = localStorage.getItem('changfeng.lang') || 'auto';
let currentLang = resolveLang(langPref);

function resolveLang(pref) {
  if (pref === 'zh' || pref === 'en') return pref;
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function getLang() {
  return currentLang;
}

export function getLangPref() {
  return langPref;
}

export function t(zh) {
  if (currentLang === 'zh') return zh;
  return DICT[zh] ?? zh;
}

export function setLangPref(pref) {
  langPref = pref;
  currentLang = resolveLang(pref);
  localStorage.setItem('changfeng.lang', pref);
  applyDomI18n();
}

export function toggleLang() {
  setLangPref(currentLang === 'zh' ? 'en' : 'zh');
}

export function applyDomI18n() {
  document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
  document.title = t('长风 · 云海飞行');

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    el.textContent = t(key);
  });

  const sw = document.getElementById('langSwitch');
  if (sw) sw.textContent = currentLang === 'zh' ? 'EN' : '中文';

  const intro = document.getElementById('manualIntro');
  if (intro) {
    intro.textContent =
      currentLang === 'zh'
        ? '单击飞行画面锁定鼠标，按 Alt 或 Esc 释放。按 W 给油，上推鼠标爬升。按 F 自动着陆，或在平地上方悬停后按住 Q 缓降。'
        : 'Click the viewport to lock mouse steering (Alt or Esc to release). Hold W for throttle, move mouse to steer. Press F to auto-land or takeoff.';
  }

  document.querySelectorAll('#languages button').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === langPref));
  });
}
