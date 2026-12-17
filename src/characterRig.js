import * as THREE from 'three';

/**
 * Independent Human Character Skeleton Archetypes (completely separate from Gundam mecha rig).
 * Heights are ~1/4 of Gundam scale (~5.4m-6.8m) and vary naturally by age & build:
 *  - child:        1.30m, energetic bouncy stride, lively arm swing
 *  - adult_female: 1.64m, graceful upright posture, natural feminine hip sway & soft arm flow
 *  - adult:        1.74m, athletic balanced stride, broader shoulder counter-rotation
 *  - elder:        1.58m, gentle forward spine stoop, slower deliberate careful steps
 */
export const CHARACTER_ARCHETYPES = {
  child: {
    id: 'child',
    name: 'Trẻ em',
    nameEn: 'Child',
    height: 1.30,
    walkSpeed: 2.8,
    runSpeed: 6.2,
    jumpSpeed: 8.8,
    freqMul: 1.18,
    strideScale: 0.86,
    kneeLift: 0.96,
    armSwing: 0.92,
    bounceAmp: 0.055,
    hipSway: 0.05,
    spineBasePitch: 0.02,
    headBasePitch: -0.02,
    armRestOut: 0.13,
    softness: 0.9,
  },
  adult_female: {
    id: 'adult_female',
    name: 'Người trưởng thành nữ',
    nameEn: 'Adult Female',
    height: 1.64,
    walkSpeed: 3.1,
    runSpeed: 6.8,
    jumpSpeed: 9.2,
    freqMul: 1.02,
    strideScale: 0.78,
    kneeLift: 0.78,
    armSwing: 0.62,
    bounceAmp: 0.038,
    hipSway: 0.105,
    spineBasePitch: 0.015,
    headBasePitch: -0.015,
    armRestOut: 0.08,
    softness: 1.0,
  },
  adult: {
    id: 'adult',
    name: 'Người trưởng thành nam',
    nameEn: 'Adult Male',
    height: 1.74,
    walkSpeed: 3.5,
    runSpeed: 7.6,
    jumpSpeed: 9.8,
    freqMul: 0.95,
    strideScale: 0.92,
    kneeLift: 0.88,
    armSwing: 0.84,
    bounceAmp: 0.048,
    hipSway: 0.04,
    spineBasePitch: 0.03,
    headBasePitch: -0.02,
    armRestOut: 0.12,
    softness: 0.75,
  },
  elder: {
    id: 'elder',
    name: 'Người già',
    nameEn: 'Elder',
    height: 1.58,
    walkSpeed: 2.0,
    runSpeed: 3.8,
    jumpSpeed: 6.4,
    freqMul: 0.75,
    strideScale: 0.56,
    kneeLift: 0.52,
    armSwing: 0.45,
    bounceAmp: 0.024,
    hipSway: 0.028,
    spineBasePitch: 0.22,
    headBasePitch: -0.16,
    armRestOut: 0.12,
    softness: 0.85,
  },
};

/**
 * Physically accurate mass-based Bust Soft-Body Physics presets (f = 1/(2π)*sqrt(k/m)).
 * Larger bust mass -> softer stiffness, lower damping, stronger inertia & delayed secondary rebound!
 */
export const BUST_PHYSICS_PRESETS = {
  auto: { id: 'auto', name: 'Tự động theo model' },
  small: { id: 'small', name: 'Nhỏ (Gọn)', k: 185, c: 12.0, amp: 0.85, maxPitch: 0.22, maxSide: 0.12, sag: 0.012 },
  medium: { id: 'medium', name: 'Vừa (Tự nhiên)', k: 124, c: 7.8, amp: 1.55, maxPitch: 0.36, maxSide: 0.20, sag: 0.028 },
  large: { id: 'large', name: 'Lớn (Nảy rõ)', k: 88, c: 5.8, amp: 2.30, maxPitch: 0.50, maxSide: 0.28, sag: 0.048 },
  extra: { id: 'extra', name: 'Rất lớn (Quán tính mạnh)', k: 66, c: 4.5, amp: 3.10, maxPitch: 0.62, maxSide: 0.34, sag: 0.072 },
};

const _vPos = new THREE.Vector3();
const _qModel = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qTotal = new THREE.Quaternion();
const _qTarget = new THREE.Quaternion();
const _axis = new THREE.Vector3();

function captureCharJoint(node, model) {
  model.updateMatrixWorld(true);
  model.getWorldQuaternion(_qModel);
  const invModel = _qModel.clone().invert();
  const parentWorldQ = new THREE.Quaternion();
  if (node.parent) node.parent.getWorldQuaternion(parentWorldQ);
  const parentInModel = invModel.clone().multiply(parentWorldQ);
  const modelToParent = parentInModel.clone().invert();
  return {
    node,
    rest: node.quaternion.clone(),
    modelToParent,
  };
}

function getModelPos(node, model) {
  model.updateMatrixWorld(true);
  node.getWorldPosition(_vPos);
  return model.worldToLocal(_vPos.clone());
}

function makeSpring2D(stiffness = 120, damping = 12) {
  return { x: 0, y: 0, vx: 0, vy: 0, k: stiffness, c: damping };
}

function stepSpring2D(sp, targetX, targetY, impulseX, impulseY, dt, limitX = 0.35, limitY = 0.35) {
  const step = Math.min(dt, 0.033);
  const ax = (targetX - sp.x) * sp.k - sp.vx * sp.c + impulseX;
  const ay = (targetY - sp.y) * sp.k - sp.vy * sp.c + impulseY;
  sp.vx += ax * step;
  sp.vy += ay * step;
  sp.x = THREE.MathUtils.clamp(sp.x + sp.vx * step, -limitX, limitX);
  sp.y = THREE.MathUtils.clamp(sp.y + sp.vy * step, -limitY, limitY);
}

/**
 * Automatically detects and binds a human character skeleton + secondary physics chains
 * (bust/chest jiggle, skirt/robe/dress cloth chains, hair strands, dragon tails) from any .glb file.
 */
export function buildCharacterRig(model, charId = '') {
  model.updateMatrixWorld(true);
  const bones = [];
  model.traverse((n) => {
    if (n.isBone) bones.push(n);
  });

  const rig = {
    mode: bones.length >= 4 ? 'bones' : 'none',
    count: 0,
    armDrop: 0,
    elbowAxisL: new THREE.Vector3(-1, 0, 0),
    elbowAxisR: new THREE.Vector3(-1, 0, 0),
    hips: null,
    spine: null,
    chest: null,
    neck: null,
    head: null,
    shoulderL: null,
    shoulderR: null,
    armL: null,
    armR: null,
    forearmL: null,
    forearmR: null,
    handL: null,
    handR: null,
    fingersL: [], // [{ joint, type: 'thumb'|'index'|'middle'|'ring'|'pinky', seg: 0|1|2 }]
    fingersR: [],
    thighL: null,
    thighR: null,
    shinL: null,
    shinR: null,
    footL: null,
    footR: null,
    // Secondary spring-damper physics bone groups!
    bustL: [],
    bustR: [],
    clothBones: [], // [{ joint, relX, relZ, depth }]
    hairBones: [],  // [{ joint, relX, depth }]
    tailBones: [],  // [{ joint, depth }]
    // Living facial expression bones & morph targets!
    face: {
      eyes: [],
      eyelidsTopL: [],
      eyelidsTopR: [],
      eyelidsLowL: [],
      eyelidsLowR: [],
      eyebrowsL: [],
      eyebrowsR: [],
      jaw: null,
      lipsCornerL: [],
      lipsCornerR: [],
      lipsMid: [],
      cheeks: [],
      morphMeshes: [],
      blinkTimer: 2.2,
      blinkDur: 0.16,
      blinkProg: 0,
      gazeTimer: 1.8,
      gazeX: 0,
      gazeY: 0,
      gazeCurX: 0,
      gazeCurY: 0,
      moodPhase: 0,
    },
    // Live 2nd-order spring states
    autoBustPreset: 'medium',
    idlePose: {
      index: 0,
      age: 0,
      duration: 4.5,
    },
    tailStyle: {
      index: Math.floor(Math.random() * 10),
      age: 0,
      duration: 4.2,
    },
    springs: {
      bustL: makeSpring2D(148, 11.0),
      bustR: makeSpring2D(148, 11.0),
      bustTipL: makeSpring2D(115, 8.8),
      bustTipR: makeSpring2D(115, 8.8),
      cloth: makeSpring2D(48, 7.2),
      hair: makeSpring2D(42, 6.4),
      tail: makeSpring2D(24, 6.2),
    },
    bodyBounds: null,
  };

  if (bones.length < 4) return rig;

  const isLeft = (raw) =>
    /(^|[._\-\s])(l|left)([._\-\s0-9]|$)|left|左/i.test(raw) ||
    /[a-z]L($|[0-9_.\-])/.test(raw);
  const isRight = (raw) =>
    /(^|[._\-\s])(r|right)([._\-\s0-9]|$)|right|右/i.test(raw) ||
    /[a-z]R($|[0-9_.\-])/.test(raw);
  const isTwistOrFinger = (s) => /twist|helper|ik|pole|roll|end|null|dummy|finger|thumb|index|middle|ring|pinky/i.test(s);

  const rawCloth = [];
  const rawHair = [];
  const rawTail = [];

  // Bulletproof index-based binding for Citlali (immune to any GLTF node name encoding/sanitization!)
  const isCitlali =
    charId === 'citlali' ||
    bones.some((b) => /_0165_191/.test(b.name || '') && /D_016_39/.test(b.name || ''));
  let skinBones = null;
  if (isCitlali) {
    model.traverse((n) => {
      if (!skinBones && n.isSkinnedMesh && n.skeleton && n.skeleton.bones.length >= 325) {
        skinBones = n.skeleton.bones;
      }
    });
  }

  if (isCitlali && skinBones) {
    const bindIdx = (idx) => (skinBones[idx] ? captureCharJoint(skinBones[idx], model) : null);
    rig.hips = bindIdx(7);
    rig.spine = bindIdx(164);
    rig.chest = bindIdx(166);
    rig.neck = bindIdx(167);
    rig.head = bindIdx(168);
    if (skinBones[170]) rig.face.eyes.push(captureCharJoint(skinBones[170], model));
    if (skinBones[172]) rig.face.eyes.push(captureCharJoint(skinBones[172], model));
    // Skinned MMD 'D' deform leg bones
    rig.thighL = bindIdx(14);
    rig.shinL = bindIdx(15);
    rig.footL = bindIdx(16);
    rig.thighR = bindIdx(24);
    rig.shinR = bindIdx(25);
    rig.footR = bindIdx(26);
    // Arms (Left +X, Right -X)
    rig.shoulderL = bindIdx(239);
    rig.armL = bindIdx(241);
    rig.forearmL = bindIdx(243);
    rig.handL = bindIdx(245);
    rig.shoulderR = bindIdx(277);
    rig.armR = bindIdx(279);
    rig.forearmR = bindIdx(281);
    rig.handR = bindIdx(283);
    // 2-tier Bust bones
    if (skinBones[315]) rig.bustL.push({ joint: captureCharJoint(skinBones[315], model), restPos: skinBones[315].position.clone(), tier: 0, weight: 1.0 });
    if (skinBones[316]) rig.bustL.push({ joint: captureCharJoint(skinBones[316], model), restPos: skinBones[316].position.clone(), tier: 1, weight: 0.90 });
    if (skinBones[318]) rig.bustR.push({ joint: captureCharJoint(skinBones[318], model), restPos: skinBones[318].position.clone(), tier: 0, weight: 1.0 });
    if (skinBones[319]) rig.bustR.push({ joint: captureCharJoint(skinBones[319], model), restPos: skinBones[319].position.clone(), tier: 1, weight: 0.90 });
    // 30 Articulated Fingers
    const fingerSpecs = [
      [247, 'L', 'thumb', 0], [248, 'L', 'thumb', 1], [249, 'L', 'thumb', 2],
      [251, 'L', 'index', 0], [252, 'L', 'index', 1], [253, 'L', 'index', 2],
      [255, 'L', 'middle', 0], [256, 'L', 'middle', 1], [257, 'L', 'middle', 2],
      [259, 'L', 'ring', 0], [260, 'L', 'ring', 1], [261, 'L', 'ring', 2],
      [263, 'L', 'pinky', 0], [264, 'L', 'pinky', 1], [265, 'L', 'pinky', 2],
      [285, 'R', 'thumb', 0], [286, 'R', 'thumb', 1], [287, 'R', 'thumb', 2],
      [289, 'R', 'index', 0], [290, 'R', 'index', 1], [291, 'R', 'index', 2],
      [293, 'R', 'middle', 0], [294, 'R', 'middle', 1], [295, 'R', 'middle', 2],
      [297, 'R', 'ring', 0], [298, 'R', 'ring', 1], [299, 'R', 'ring', 2],
      [301, 'R', 'pinky', 0], [302, 'R', 'pinky', 1], [303, 'R', 'pinky', 2],
    ];
    for (const [idx, side, type, seg] of fingerSpecs) {
      if (!skinBones[idx]) continue;
      const entry = { joint: captureCharJoint(skinBones[idx], model), type, seg };
      if (side === 'L') rig.fingersL.push(entry);
      else rig.fingersR.push(entry);
    }
    // Skirt (Q_*) + Pendant cloth & Hair chains
    for (const b of skinBones) {
      const s = (b.name || '').toLowerCase();
      if (/^q_\d+_|^\+pendant/i.test(s)) rawCloth.push(b);
      else if (/^\+hair|f_\d+_1_/i.test(s)) rawHair.push(b);
    }
  } else {
  // 1. Multi-standard human bone & secondary physics bone detection
  for (const b of bones) {
    const raw = b.name || '';
    const s = raw.toLowerCase();
    // Skip terminal leaf/helper/socket/adjust/handle/offset/locator bones (Bip001/UE/NTE/Umamusume)
    if (/_end_|push|avg|weapon|socket|adjust|handle|offset|attach|locator|target|pole|shade|height|footstep|root_foot|root_hand/i.test(s)) continue;
    const L = isLeft(raw);
    const R = isRight(raw);

    // Articulated human finger bones (Thumb/Index/Middle/Ring/Pinky AND Bip001 Finger0..4)
    const bipFinger = s.match(/finger([0-4])([12])?(?:[_\-\s]|$)/i);
    if (bipFinger) {
      const fTypes = ['thumb', 'index', 'middle', 'ring', 'pinky'];
      const fType = fTypes[parseInt(bipFinger[1], 10)] || 'index';
      const seg = bipFinger[2] === '2' ? 2 : bipFinger[2] === '1' ? 1 : 0;
      const entry = { joint: captureCharJoint(b, model), type: fType, seg };
      if (L) rig.fingersL.push(entry);
      else if (R) rig.fingersR.push(entry);
      continue;
    }
    if (/thumb|index|middle|ring|pinky|little/i.test(s) && !/lip|mouth|eye|brow|cheek|toe/i.test(s)) {
      const fType = /thumb/i.test(s)
        ? 'thumb'
        : /index/i.test(s)
          ? 'index'
          : /middle/i.test(s)
            ? 'middle'
            : /ring/i.test(s)
              ? 'ring'
              : 'pinky';
      const seg = /3|distal/i.test(s) ? 2 : /2|inter/i.test(s) ? 1 : 0;
      const entry = { joint: captureCharJoint(b, model), type: fType, seg };
      if (L) rig.fingersL.push(entry);
      else if (R) rig.fingersR.push(entry);
      continue;
    }

    // Facial expression bones (eyes, eyelids, eyebrows, jaw, lips, cheeks — supports VRM/MMD/UE/NTE Bon_*)
    if ((/(^|[_\s])eye[_\s]?[lr]/i.test(s) || /eyeball/i.test(s)) && !/eyelid|eyebrow|lash/i.test(s)) {
      rig.face.eyes.push(captureCharJoint(b, model));
      continue;
    }
    if (/eyelid.*(top|up)|upper.*lid|mabuta.*u|eye_double|eye_top|eye_up/i.test(s)) {
      const entry = { joint: captureCharJoint(b, model), restPos: b.position.clone() };
      if (R) rig.face.eyelidsTopR.push(entry);
      else rig.face.eyelidsTopL.push(entry);
      continue;
    }
    if (/eyelid.*(low|lo)|lower.*lid|mabuta.*l|eye_bottom/i.test(s)) {
      const entry = { joint: captureCharJoint(b, model), restPos: b.position.clone() };
      if (R) rig.face.eyelidsLowR.push(entry);
      else rig.face.eyelidsLowL.push(entry);
      continue;
    }
    if (/eyebrow|brow|mayu/i.test(s)) {
      const entry = { joint: captureCharJoint(b, model), restPos: b.position.clone(), isOuter: /outer|03/i.test(s) };
      if (R) rig.face.eyebrowsR.push(entry);
      else rig.face.eyebrowsL.push(entry);
      continue;
    }
    if (/^jaw|chin/i.test(s)) {
      rig.face.jaw = captureCharJoint(b, model);
      continue;
    }
    if (/lip.*(left|right)|mouth.*corner|colip/i.test(s)) {
      const entry = { joint: captureCharJoint(b, model), restPos: b.position.clone() };
      if (/left|_l_/i.test(s) || L) rig.face.lipsCornerL.push(entry);
      else rig.face.lipsCornerR.push(entry);
      continue;
    }
    if (/lip.*mid|uplip_m|lolip_m/i.test(s)) {
      rig.face.lipsMid.push({ joint: captureCharJoint(b, model), restPos: b.position.clone() });
      continue;
    }
    if (/cheek/i.test(s)) {
      rig.face.cheeks.push({ joint: captureCharJoint(b, model), restPos: b.position.clone() });
      continue;
    }

    // Bust / Chest soft-body physics bones (Bust01/02/03 L/R, Sp_Ch_Bust0_L_00/01, Breast, Mune, Oppai, Boob, Chichi)
    if (/bust|breast|mune|oppai|boob|chichi/i.test(s)) {
      const j = captureCharJoint(b, model);
      const tier = /03|003|tip/i.test(s) ? 2 : /02|002|mid|_01_/i.test(s) ? 1 : 0;
      const entry = { joint: j, restPos: b.position.clone(), tier, weight: tier === 0 ? 1.0 : tier === 1 ? 0.92 : 0.65 };
      if (L) rig.bustL.push(entry);
      else if (R) rig.bustR.push(entry);
      continue;
    }

    // Dragon / Animal Tail chain
    if (/tail/i.test(s) && !/ponytail|twintail/i.test(s)) {
      rawTail.push(b);
      continue;
    }

    // Hair & Animal Ear physics chains (Hair*, Kami*, Braid, Ponytail, Ahoge, Umamusume Sp_He_Ear*)
    if (/hair|kami|braid|ponytail|ahoge|sp_he_ear|^ear_0/i.test(s)) {
      rawHair.push(b);
      continue;
    }

    // Skirt / Robe / Dress / Coat / Sleeve / Ribbon / Fur / Calabash / NTE cloth chains
    if (/^sk_|skirt|^nq_|^wq_|dress|coat|cloak|cape|ribbon|sleeve|sode|^fur[a-z]|calabash|^yts|^m_yts|^bs[0-9]|^m_bs|piaodai|_xiu[ab]_|_tie[a-z]?_|_cloth[a-z]?_|callor/i.test(s)) {
      rawCloth.push(b);
      continue;
    }

    if (isTwistOrFinger(s)) continue;

    if (!rig.hips && /(^|[_\-\s])(hips?|pelvis|腰)([_\-\s0-9]|$)/i.test(s)) rig.hips = captureCharJoint(b, model);
    else if (!rig.chest && /(^|[_\-\s])(chest|upperchest|spine2|spine_02|上半身2)([_\-\s0-9]|$)/i.test(s)) rig.chest = captureCharJoint(b, model);
    else if (!rig.spine && /(^|[_\-\s])(spine|spine1|spine_01|waist|上半身)([_\-\s0-9]|$)/i.test(s)) rig.spine = captureCharJoint(b, model);
    else if (!rig.neck && /(^|[_\-\s])(neck|首)([_\-\s0-9]|$)/i.test(s)) rig.neck = captureCharJoint(b, model);
    else if (!rig.head && /(^|[_\-\s])(head|頭|头)([_\-\s0-9]|$)/i.test(s)) rig.head = captureCharJoint(b, model);
    else if (L && !rig.shoulderL && /shoulder|clavicle|肩/i.test(s)) rig.shoulderL = captureCharJoint(b, model);
    else if (R && !rig.shoulderR && /shoulder|clavicle|肩/i.test(s)) rig.shoulderR = captureCharJoint(b, model);
    else if (L && !rig.forearmL && /elbow|forearm|lower[_\s]?arm|ひじ|肘/i.test(s)) rig.forearmL = captureCharJoint(b, model);
    else if (R && !rig.forearmR && /elbow|forearm|lower[_\s]?arm|ひじ|肘/i.test(s)) rig.forearmR = captureCharJoint(b, model);
    else if (L && !rig.handL && /wrist|hand|手首/i.test(s)) rig.handL = captureCharJoint(b, model);
    else if (R && !rig.handR && /wrist|hand|手首/i.test(s)) rig.handR = captureCharJoint(b, model);
    else if (L && !rig.armL && /upper[_\s]?arm|left\s*arm|arm|腕/i.test(s) && !/forearm|lower|wrist|hand|shoulder/i.test(s)) rig.armL = captureCharJoint(b, model);
    else if (R && !rig.armR && /upper[_\s]?arm|right\s*arm|arm|腕/i.test(s) && !/forearm|lower|wrist|hand|shoulder/i.test(s)) rig.armR = captureCharJoint(b, model);
    else if (L && !rig.shinL && /knee|shin|calf|lower[_\s]?leg|ひざ|膝/i.test(s)) rig.shinL = captureCharJoint(b, model);
    else if (R && !rig.shinR && /knee|shin|calf|lower[_\s]?leg|ひざ|膝/i.test(s)) rig.shinR = captureCharJoint(b, model);
    else if (L && !rig.footL && /ankle|foot|足首/i.test(s) && !/toe/i.test(s)) rig.footL = captureCharJoint(b, model);
    else if (R && !rig.footR && /ankle|foot|足首/i.test(s) && !/toe/i.test(s)) rig.footR = captureCharJoint(b, model);
    else if (L && !rig.thighL && /thigh|up[_\s]?leg|upper[_\s]?leg|left\s*leg|leg|足/i.test(s) && !/lower|knee|shin|calf|ankle|foot|toe/i.test(s)) rig.thighL = captureCharJoint(b, model);
    else if (R && !rig.thighR && /thigh|up[_\s]?leg|upper[_\s]?leg|right\s*leg|leg|足/i.test(s) && !/lower|knee|shin|calf|ankle|foot|toe/i.test(s)) rig.thighR = captureCharJoint(b, model);
  }
  }

  // Classify cloth & hair bones by 3D spatial position + chain depth (limit to top 80 most important chain bones for 60fps!)
  const hipsPos = rig.hips ? getModelPos(rig.hips.node, model) : new THREE.Vector3();
  const headPos = rig.head ? getModelPos(rig.head.node, model) : new THREE.Vector3(0, 1.3, 0);

  const calcChainDepth = (node, set) => {
    let d = 0;
    let cur = node.parent;
    while (cur && set.has(cur) && d < 8) { d++; cur = cur.parent; }
    return d;
  };

  const clothSet = new Set(rawCloth);
  for (const b of rawCloth) {
    const depth = calcChainDepth(b, clothSet);
    if (depth > 3) continue; // Drive root + 3 segments per cloth strip for crisp silky motion at 60fps
    const p = getModelPos(b, model);
    const dx = p.x - hipsPos.x;
    const dz = p.z - hipsPos.z;
    rig.clothBones.push({
      joint: captureCharJoint(b, model),
      relX: dx,
      relZ: dz,
      depth,
      isFront: dz > 0.01,
      isBack: dz < -0.02,
      isLeft: dx > 0.015,
      isRight: dx < -0.015,
    });
    if (rig.clothBones.length >= 96) break;
  }

  const hairSet = new Set(rawHair);
  for (const b of rawHair) {
    const depth = calcChainDepth(b, hairSet);
    if (depth > 3) continue;
    const p = getModelPos(b, model);
    rig.hairBones.push({
      joint: captureCharJoint(b, model),
      relX: p.x - headPos.x,
      depth,
    });
    if (rig.hairBones.length >= 36) break;
  }

  const tailSet = new Set(rawTail);
  for (const b of rawTail) {
    const depth = calcChainDepth(b, tailSet);
    const p = getModelPos(b, model);
    rig.tailBones.push({
      joint: captureCharJoint(b, model),
      depth,
      relX: p.x - hipsPos.x,
    });
    if (rig.tailBones.length >= 28) break;
  }

  // 2. Auto-calibrate arm drop (T-pose / A-pose -> relaxed natural arms) & exact forward elbow bend axes!
  if (rig.armL && rig.forearmL && rig.armR && rig.forearmR) {
    const pArmL = getModelPos(rig.armL.node, model);
    const pForeL = getModelPos(rig.forearmL.node, model);
    const pArmR = getModelPos(rig.armR.node, model);
    const pForeR = getModelPos(rig.forearmR.node, model);
    const vL = pForeL.clone().sub(pArmL);
    const vR = pForeR.clone().sub(pArmR);
    if (vL.lengthSq() > 1e-6 && vR.lengthSq() > 1e-6) {
      vL.normalize();
      vR.normalize();
      const angFromDown = Math.atan2(Math.abs(vL.x), Math.max(0.001, -vL.y));
      rig.armDrop = angFromDown > 0.22 ? -(angFromDown - 0.08) : 0;

      const fwd = new THREE.Vector3(0, 0, 1);
      const axL = new THREE.Vector3().crossVectors(vL, fwd);
      const axR = new THREE.Vector3().crossVectors(vR, fwd);
      if (axL.lengthSq() > 1e-5) rig.elbowAxisL.copy(axL.normalize());
      if (axR.lengthSq() > 1e-5) rig.elbowAxisR.copy(axR.normalize());
    }
  }

  // 3. Compute exact head-to-foot body bounds for clean height normalization
  if (rig.head && (rig.footL || rig.shinL)) {
    const pHead = getModelPos(rig.head.node, model);
    const pFootL = getModelPos((rig.footL || rig.shinL).node, model);
    const pFootR = rig.footR ? getModelPos(rig.footR.node, model) : pFootL;
    const footY = Math.min(pFootL.y, pFootR.y);
    const rawH = Math.abs(pHead.y - footY);
    if (rawH > 0.05) {
      rig.bodyBounds = {
        height: rawH * 1.18,
        footY: footY - rawH * 0.05,
        centerX: hipsPos.x,
        centerZ: hipsPos.z,
      };
    }
  }

  // Detect facial morph targets (BlendShapes) on any SkinnedMesh for universal VRM/MMD/Mixamo support
  model.traverse((n) => {
    if (n.isMesh && n.morphTargetDictionary && n.morphTargetInfluences) {
      const dict = n.morphTargetDictionary;
      const findIdx = (re) => {
        for (const [k, idx] of Object.entries(dict)) {
          if (re.test(k)) return idx;
        }
        return -1;
      };
      const blink = findIdx(/blink|wink_both|まばたき|close.*eye/i);
      const smile = findIdx(/smile|happy|joy|笑い|にっこり/i);
      const mouthOpen = findIdx(/(^|[_\s])(aa|a|open|mouth_open|あ)($|[_\s])/i);
      const surprise = findIdx(/surprise|shock|びっくり/i);
      if (blink >= 0 || smile >= 0 || mouthOpen >= 0 || surprise >= 0) {
        rig.face.morphMeshes.push({ mesh: n, blink, smile, mouthOpen, surprise });
      }
    }
  });

  // Auto-estimate bust size from bone chain depth & protrusion ratio relative to shoulder width!
  if (rig.bustL.length > 0 && rig.shoulderL && rig.shoulderR) {
    const shW = Math.max(0.1, getModelPos(rig.shoulderL.node, model).distanceTo(getModelPos(rig.shoulderR.node, model)));
    const pRoot = getModelPos(rig.bustL[0].joint.node, model);
    const pTip = getModelPos(rig.bustL[rig.bustL.length - 1].joint.node, model);
    const ratio = pRoot.distanceTo(pTip) / shW;
    if (rig.bustL.length >= 3 || ratio > 0.28) rig.autoBustPreset = 'large';
    else if (rig.bustL.length === 2 || ratio > 0.16) rig.autoBustPreset = 'medium';
    else rig.autoBustPreset = 'small';
  }

  rig.count = Object.entries(rig).filter(
    ([, v]) => typeof v === 'object' && v && !Array.isArray(v) && v.node
  ).length;
  const faceCount =
    rig.face.eyes.length +
    rig.face.eyelidsTopL.length +
    rig.face.eyelidsTopR.length +
    rig.face.eyelidsLowL.length +
    rig.face.eyelidsLowR.length +
    rig.face.eyebrowsL.length +
    rig.face.eyebrowsR.length +
    rig.face.lipsCornerL.length +
    rig.face.lipsCornerR.length +
    (rig.face.jaw ? 1 : 0);
  console.info(
    `[CharacterRig] Bound ${rig.count} core joints | Physics: ${rig.bustL.length + rig.bustR.length} bust, ${rig.clothBones.length} cloth, ${rig.hairBones.length} hair, ${rig.tailBones.length} tail | Face: ${faceCount} bones, ${rig.face.morphMeshes.length} morph meshes`
  );
  return rig;
}

function slerpJoint(joint, rx, ry, rz, alpha = 0.28) {
  if (!joint) return;
  _qTotal.identity();
  if (Math.abs(rz) > 1e-4) {
    _axis.set(0, 0, 1).applyQuaternion(joint.modelToParent).normalize();
    _qDelta.setFromAxisAngle(_axis, rz);
    _qTotal.premultiply(_qDelta);
  }
  if (Math.abs(ry) > 1e-4) {
    _axis.set(0, 1, 0).applyQuaternion(joint.modelToParent).normalize();
    _qDelta.setFromAxisAngle(_axis, ry);
    _qTotal.premultiply(_qDelta);
  }
  if (Math.abs(rx) > 1e-4) {
    _axis.set(1, 0, 0).applyQuaternion(joint.modelToParent).normalize();
    _qDelta.setFromAxisAngle(_axis, rx);
    _qTotal.premultiply(_qDelta);
  }
  _qTarget.copy(_qTotal).multiply(joint.rest);
  joint.node.quaternion.slerp(_qTarget, alpha);
}

function slerpElbow(joint, axisVec, bend, alpha = 0.28) {
  if (!joint) return;
  _axis.copy(axisVec).applyQuaternion(joint.modelToParent).normalize();
  _qDelta.setFromAxisAngle(_axis, bend);
  _qTarget.copy(_qDelta).multiply(joint.rest);
  joint.node.quaternion.slerp(_qTarget, alpha);
}

/**
 * Natural lifelike human animation + real 2nd-order Spring-Damper secondary physics
 * for bust/chest jiggle, skirts/robes/cloth chains (with leg collision lift!), hair & tail!
 */
export function updateCharacterRig(rig, state) {
  if (!rig || rig.mode !== 'bones') return;
  const arch = CHARACTER_ARCHETYPES[state.archetype] || CHARACTER_ARCHETYPES.adult;
  const dt = Math.min(state.dt || 0.016, 0.04);
  const time = state.time || 0;
  const move = Math.min(1, Math.max(0, state.moveSpeed || 0));
  const phase = state.walkPhase || 0;
  const inAir = !!state.inAir;
  const vy = state.vy || 0;
  const landAmt = Math.min(1, Math.max(0, state.landAmt || 0));
  const accelY = state.accelY || 0;
  const accelFwd = state.accelFwd || 0;
  const yawVel = state.yawVel || 0;
  const smooth = Math.min(1, dt * 8.8); // Silky, fluid joint easing (no robotic snapping!)
  const limbSmooth = Math.min(1, dt * (arch.id === 'adult_female' ? 7.6 : 9.0));

  const breathFreq = arch.id === 'child' ? 2.8 : arch.id === 'elder' ? 1.7 : 2.2;
  const breath = Math.sin(time * breathFreq);
  const idleSway = Math.sin(time * 0.95) * (1 - move);
  const armBase = rig.armDrop || 0;

  // Helper: smoothly pose all 5 fingers on Left or Right hand with individual curl per finger!
  // Mathematically invariant across T-pose, A-pose & arms-down: rz = -curl (L) / +curl (R) always curls inward toward palm!
  const poseHandFingers = (fingers, isLeft, curls, alpha = 0.25) => {
    const sign = isLeft ? -1 : 1;
    for (const fg of fingers) {
      const base = curls[fg.type] ?? 0.25;
      const segScale = fg.seg === 0 ? 0.72 : fg.seg === 1 ? 1.05 : 0.88;
      const cVal = base * segScale;
      if (fg.type === 'thumb') {
        slerpJoint(fg.joint, cVal * 0.45, sign * cVal * 0.55, sign * cVal * 0.35, alpha);
      } else {
        slerpJoint(fg.joint, 0, 0, sign * cVal, alpha);
      }
    }
  };

  let curHipL = 0;
  let curHipR = 0;
  // Per-pose facial expression overrides (automatically matched to each of the 5 idle gestures!)
  const mood = {
    smile: 0.35,
    mouthOpen: 0.02,
    winkR: 0,
    softLids: 0,
    browLiftL: 0,
    browLiftR: 0,
    gazeOverrideX: null,
    gazeOverrideY: null,
  };
  let fingerCurlsL = { thumb: 0.16, index: 0.22, middle: 0.30, ring: 0.38, pinky: 0.44 };
  let fingerCurlsR = { thumb: 0.16, index: 0.22, middle: 0.30, ring: 0.38, pinky: 0.44 };

  if (inAir) {
    // Natural athletic human jump & descent
    const rising = THREE.MathUtils.clamp((vy + 4) / 14, 0, 1);
    curHipL = -0.52 * rising - 0.22 * (1 - rising);
    curHipR = -0.16 * rising - 0.42 * (1 - rising);

    slerpJoint(rig.hips, 0.06, 0, 0, smooth);
    slerpJoint(rig.spine, arch.spineBasePitch + 0.08 - 0.06 * rising, 0, 0, smooth);
    slerpJoint(rig.chest, 0.05, 0, 0, smooth);
    slerpJoint(rig.head, arch.headBasePitch - 0.08, 0, 0, smooth);

    slerpJoint(rig.thighL, curHipL, 0.04, 0.06, smooth);
    slerpJoint(rig.thighR, curHipR, -0.04, -0.06, smooth);
    slerpJoint(rig.shinL, 0.88 * rising + 0.48 * (1 - rising), 0, 0, smooth);
    slerpJoint(rig.shinR, 0.44 * rising + 0.78 * (1 - rising), 0, 0, smooth);
    slerpJoint(rig.footL, 0.28, 0, 0, smooth);
    slerpJoint(rig.footR, 0.28, 0, 0, smooth);

    const armRaise = arch.id === 'child' ? 0.52 : 0.34;
    slerpJoint(rig.armL, -0.32, 0.06, armBase + armRaise, smooth);
    slerpJoint(rig.armR, -0.22, -0.06, -armBase - armRaise, smooth);
    slerpElbow(rig.forearmL, rig.elbowAxisL, 0.68, smooth);
    slerpElbow(rig.forearmR, rig.elbowAxisR, 0.62, smooth);
  } else {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const sLag = Math.sin(phase - 0.55);      // Soft delayed forearm follow-through
    const sWrist = Math.sin(phase - 0.95);    // Delicate wrist trailing wave
    const isFem = arch.id === 'adult_female' || arch.id === 'child';

    // Silky, relaxed knee-lift curve (never locks knee rigidly straight!)
    const liftL = Math.pow(Math.max(0, c), 1.45);
    const liftR = Math.pow(Math.max(0, -c), 1.45);
    const runMix = Math.max(0, (move - 0.48) / 0.52); // 0 = gentle walk, 1 = light run

    // Walk vs Run stride: gentle compact walk -> wide athletic running stride!
    const stride = (0.44 + 0.56 * runMix) * arch.strideScale * move;
    curHipL = -stride * s - 0.34 * landAmt;
    curHipR = stride * s - 0.34 * landAmt;
    // Soft micro-bend when walking -> crisp high heel-kick knee fold when running!
    const kneeBase = isFem ? 0.08 : 0.06;
    const kneeL = kneeBase + liftL * (0.58 + 0.72 * runMix) * arch.kneeLift * move + 0.68 * landAmt;
    const kneeR = kneeBase + liftR * (0.58 + 0.72 * runMix) * arch.kneeLift * move + 0.68 * landAmt;
    const footL = -0.18 * s * move + liftL * (isFem ? 0.28 : 0.22) * move - 0.18 * landAmt;
    const footR = 0.18 * s * move + liftR * (isFem ? 0.28 : 0.22) * move - 0.18 * landAmt;

    // Choreographed, meaningful Idle Action Sequencer (15 fluid living gestures with synchronized body, legs, fingers & face!)
    const TOTAL_IDLE_POSES = 15;
    const idleFactor = Math.max(0, 1 - move * 6);
    if (idleFactor > 0.5 && rig.idlePose) {
      rig.idlePose.age += dt;
      if (rig.idlePose.age >= rig.idlePose.duration) {
        let next = Math.floor(Math.random() * TOTAL_IDLE_POSES);
        if (next === rig.idlePose.index) next = (next + 1) % TOTAL_IDLE_POSES;
        rig.idlePose.index = next;
        rig.idlePose.age = 0;
        rig.idlePose.duration = next === 0 ? 3.2 + Math.random() * 1.4 : 4.5 + Math.random() * 1.8;
      }
    } else if (rig.idlePose) {
      rig.idlePose.index = 0;
      rig.idlePose.age = 0;
    }

    const pIdx = rig.idlePose ? rig.idlePose.index : 0;
    const pU = rig.idlePose ? Math.min(1, rig.idlePose.age / Math.max(0.1, rig.idlePose.duration)) : 0;
    // Smooth ease-in (0..0.20) -> hold/animate (0.20..0.78) -> ease-out (0.78..1.0)
    const smoothstep = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
    const env = smoothstep(pU / 0.22) * (1 - smoothstep((pU - 0.78) / 0.22));
    const act = idleFactor * env;

    const poseSmooth = idleFactor > 0.5 ? Math.min(1, dt * 6.2) : limbSmooth;
    const torsoSmooth = idleFactor > 0.5 ? Math.min(1, dt * 5.8) : smooth;

    let pHipRoll = 0, pHipYaw = 0, pSpineX = 0, pChestX = 0, pChestY = 0;
    let pHeadX = 0, pHeadY = 0, pHeadZ = 0;
    let pArmLX = 0, pArmLY = 0, pArmLZ = 0, pElbL = 0, pHandLX = 0, pHandLZ = 0;
    let pArmRX = 0, pArmRY = 0, pArmRZ = 0, pElbR = 0, pHandRX = 0, pHandRZ = 0;
    let pThighLX = 0, pThighLZ = 0, pShinL = 0, pFootL = 0;
    let pThighRX = 0, pThighRZ = 0, pShinR = 0, pFootR = 0;

    if (act > 0.01) {
      if (pIdx === 1) {
        // ACTION 1: Friendly Wave Hello 👋 -> Radiant Cheerful Smile + Happy Open Mouth "Hi!"
        const wave = Math.sin(pU * Math.PI * 7.5);
        pHipRoll = -0.07; pHipYaw = 0.08; pChestY = -0.06;
        pHeadY = 0.06; pHeadZ = 0.10 + wave * 0.03; pHeadX = -0.04;
        pArmRX = -1.18; pArmRY = 0.16; pArmRZ = -0.52 - wave * 0.16; pElbR = 1.05;
        pHandRX = -0.18; pHandRZ = wave * 0.24;
        pArmLX = 0.08; pArmLZ = 0.06; pElbL = 0.28;
        pThighLX = -0.08; pThighLZ = 0.04; pShinL = 0.14;
        mood.smile = THREE.MathUtils.lerp(0.35, 1.0, act);
        mood.mouthOpen = 0.24 * act * (0.7 + 0.3 * Math.abs(wave));
        mood.browLiftL = 0.55 * act;
        mood.browLiftR = 0.55 * act;
        mood.gazeOverrideX = 0;
        mood.gazeOverrideY = -0.02;
        fingerCurlsR = {
          thumb: 0.06,
          index: 0.04 + wave * 0.04,
          middle: 0.05 - wave * 0.04,
          ring: 0.07 + wave * 0.04,
          pinky: 0.09 - wave * 0.04,
        };
      } else if (pIdx === 2) {
        // ACTION 2: Gently Brushing Hair Behind Ear ✨ -> Soft Shy Serene Smile + Dreamy Half-Lidded Eyes
        const sweep = Math.sin(Math.min(1, Math.max(0, (pU - 0.18) / 0.6)) * Math.PI);
        pHipRoll = 0.065; pChestY = 0.08;
        pHeadY = -0.10; pHeadZ = -0.13 - sweep * 0.04; pHeadX = 0.05;
        pArmLX = -1.28 + sweep * 0.22; pArmLY = -0.26 - sweep * 0.18; pArmLZ = 0.36; pElbL = 1.48 - sweep * 0.18;
        pHandLX = 0.18; pHandLZ = -0.22 * sweep;
        pArmRX = 0.05; pArmRZ = -0.05; pElbR = 0.22;
        pThighRX = -0.07; pThighRZ = -0.03; pShinR = 0.12;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.72, act);
        mood.softLids = 0.38 * act;
        mood.browLiftL = 0.18 * act;
        mood.browLiftR = 0.18 * act;
        mood.gazeOverrideX = 0.14;
        mood.gazeOverrideY = 0.08;
        fingerCurlsL = { thumb: 0.22, index: 0.10, middle: 0.14, ring: 0.42, pinky: 0.54 };
      } else if (pIdx === 3) {
        // ACTION 3: Inspecting Hand & Cascading Finger Wave 🖐 -> Curious Focused Gaze Looking Down at Hand!
        const w = pU * Math.PI * 4.5;
        pHipRoll = -0.04; pChestY = -0.08;
        pHeadX = 0.22; pHeadY = -0.14; pHeadZ = 0.06;
        pArmRX = -0.82; pArmRY = 0.42; pArmRZ = -0.12; pElbR = 1.12;
        pHandRX = -0.16; pHandRZ = Math.sin(w * 0.5) * 0.18;
        pArmLX = 0.06; pArmLZ = 0.04; pElbL = 0.24;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.10, act);
        mood.mouthOpen = 0.05 * act;
        mood.browLiftL = 0.65 * act;  // Curious raised eyebrow!
        mood.browLiftR = -0.15 * act;
        mood.gazeOverrideX = -0.18;   // Eyes track right hand!
        mood.gazeOverrideY = 0.24;
        fingerCurlsR = {
          thumb: 0.20 + 0.28 * (0.5 + 0.5 * Math.sin(w)),
          index: 0.12 + 0.46 * (0.5 + 0.5 * Math.sin(w - 0.7)),
          middle: 0.12 + 0.48 * (0.5 + 0.5 * Math.sin(w - 1.4)),
          ring: 0.16 + 0.52 * (0.5 + 0.5 * Math.sin(w - 2.1)),
          pinky: 0.18 + 0.54 * (0.5 + 0.5 * Math.sin(w - 2.8)),
        };
      } else if (pIdx === 4) {
        // ACTION 4: Confident Hand-on-Hip & Peace Sign ✌️ -> Cheeky Playful WINK + Bright Grin!
        const bob = Math.sin(pU * Math.PI * 3.0) * 0.04;
        pHipRoll = 0.095; pHipYaw = -0.14; pChestY = 0.12;
        pHeadY = -0.06; pHeadZ = -0.12; pHeadX = -0.04;
        pArmLX = 0.16; pArmLY = -0.44; pArmLZ = 0.34; pElbL = 1.15;
        fingerCurlsL = { thumb: 0.45, index: 0.52, middle: 0.58, ring: 0.62, pinky: 0.65 };
        pArmRX = -1.08 + bob; pArmRY = 0.22; pArmRZ = -0.36; pElbR = 1.32;
        pHandRX = -0.10; pHandRZ = 0.14 + bob;
        fingerCurlsR = { thumb: 0.78, index: 0.02, middle: 0.02, ring: 0.98, pinky: 0.98 };
        pThighRX = -0.10; pThighRZ = -0.04; pShinR = 0.18;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.98, act);
        mood.mouthOpen = 0.14 * act;
        mood.winkR = act;             // Playful right-eye WINK!
        mood.browLiftL = 0.55 * act;
        mood.browLiftR = -0.25 * act;
        mood.gazeOverrideX = 0.04;
        mood.gazeOverrideY = -0.03;
      } else if (pIdx === 5) {
        // ACTION 5: Morning Full-Body Stretch ☀️ (arms reach skyward, tiptoe lift, eyes closed in bliss!)
        const st = Math.sin(Math.min(1, Math.max(0, (pU - 0.1) / 0.8)) * Math.PI);
        pSpineX = -0.14 * st; pChestX = -0.14 * st;
        pHeadX = -0.18 * st; pHeadZ = 0.06 * st;
        pArmLX = -2.25 * st; pArmLZ = 0.42 * st; pElbL = 0.18;
        pArmRX = -2.25 * st; pArmRZ = -0.42 * st; pElbR = 0.18;
        pFootL = 0.28 * st; pFootR = 0.28 * st; // Gentle tiptoe rise!
        pThighLZ = 0.04; pThighRZ = -0.04;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.88, act);
        mood.softLids = 0.92 * st;
        mood.mouthOpen = 0.22 * st;
        mood.browLiftL = 0.35 * st; mood.browLiftR = 0.35 * st;
        fingerCurlsL = { thumb: 0.02, index: 0.02, middle: 0.02, ring: 0.04, pinky: 0.04 };
        fingerCurlsR = { ...fingerCurlsL };
      } else if (pIdx === 6) {
        // ACTION 6: Shy Hands Behind Back & Playful Foot-Tap 🌸
        const tap = Math.sin(pU * Math.PI * 6.0);
        const sway = Math.sin(pU * Math.PI * 2.0);
        pHipRoll = 0.06 * sway; pSpineX = 0.14; pChestY = 0.08 * sway;
        pHeadX = -0.08; pHeadY = -0.12 * sway; pHeadZ = -0.10;
        pArmLX = 0.38; pArmLY = 0.32; pArmLZ = 0.12; pElbL = 0.65;
        pArmRX = 0.38; pArmRY = -0.32; pArmRZ = -0.12; pElbR = 0.65;
        pThighRX = -0.16; pShinR = 0.24; pFootR = 0.18 + tap * 0.18; // Playful tiptoe tap!
        pThighLX = 0.04; pShinL = 0.06;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.78, act);
        mood.softLids = 0.28 * act;
        mood.browLiftL = 0.25 * act; mood.browLiftR = 0.25 * act;
        mood.gazeOverrideX = 0.20 * sway; mood.gazeOverrideY = 0.06;
        fingerCurlsL = { thumb: 0.35, index: 0.45, middle: 0.50, ring: 0.55, pinky: 0.58 };
        fingerCurlsR = { ...fingerCurlsL };
      } else if (pIdx === 7) {
        // ACTION 7: Graceful One-Foot Ballet Balance 🩰 (lifts right foot delicately, arms float like wings!)
        const bal = Math.sin(pU * Math.PI * 2.5) * 0.06;
        pHipRoll = -0.08; pHipYaw = 0.12; pChestY = -0.08;
        pHeadZ = 0.08 + bal; pHeadX = -0.05;
        pArmLX = -0.22; pArmLZ = 0.72 + bal; pElbL = 0.38; pHandLZ = -0.22;
        pArmRX = -0.28; pArmRZ = -0.78 - bal; pElbR = 0.42; pHandRZ = 0.22;
        pThighRX = -0.28; pThighRZ = -0.12; pShinR = 0.62; pFootR = 0.42; // Graceful pointed foot lift!
        pShinL = 0.04; pFootL = 0.06;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.82, act);
        mood.browLiftL = 0.30 * act; mood.browLiftR = 0.30 * act;
        fingerCurlsL = { thumb: 0.12, index: 0.06, middle: 0.14, ring: 0.24, pinky: 0.12 };
        fingerCurlsR = { ...fingerCurlsL };
      } else if (pIdx === 8) {
        // ACTION 8: Thoughtful Chin-Rest & Asymmetric Stance 🤔
        pHipRoll = 0.07; pHipYaw = -0.10; pSpineX = 0.04; pChestY = 0.08;
        pHeadX = -0.06; pHeadY = 0.14; pHeadZ = 0.11;
        // Left arm folded across waist supporting right elbow; right index finger near chin!
        pArmLX = -0.35; pArmLY = -0.58; pArmLZ = 0.10; pElbL = 1.25;
        pArmRX = -0.96; pArmRY = 0.44; pArmRZ = -0.12; pElbR = 1.62; pHandRX = -0.15;
        pThighLX = -0.12; pThighLZ = 0.06; pShinL = 0.22; pFootL = 0.10;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.12, act);
        mood.browLiftL = 0.55 * act; mood.browLiftR = -0.20 * act;
        mood.gazeOverrideX = 0.18; mood.gazeOverrideY = -0.22; // Looking up thoughtfully!
        fingerCurlsR = { thumb: 0.52, index: 0.08, middle: 0.72, ring: 0.82, pinky: 0.86 };
        fingerCurlsL = { thumb: 0.28, index: 0.32, middle: 0.36, ring: 0.42, pinky: 0.46 };
      } else if (pIdx === 9) {
        // ACTION 9: Joyful Rhythmic Bounce / Excited Cheer 🎉
        const hop = Math.abs(Math.sin(pU * Math.PI * 5.0));
        pSpineX = -0.04 * hop; pChestX = -0.06 * hop;
        pHeadZ = Math.sin(pU * Math.PI * 5.0) * 0.10;
        pArmLX = -0.78 - hop * 0.22; pArmLY = -0.22; pArmLZ = 0.24; pElbL = 1.38;
        pArmRX = -0.78 - hop * 0.22; pArmRY = 0.22; pArmRZ = -0.24; pElbR = 1.38;
        // Synchronized joyful knee bounce!
        pThighLX = -0.22 * (1 - hop); pShinL = 0.42 * (1 - hop); pFootL = 0.18 * hop;
        pThighRX = -0.22 * (1 - hop); pShinR = 0.42 * (1 - hop); pFootR = 0.18 * hop;
        mood.smile = THREE.MathUtils.lerp(0.35, 1.0, act);
        mood.mouthOpen = 0.26 * act;
        mood.browLiftL = 0.65 * act; mood.browLiftR = 0.65 * act;
        fingerCurlsL = { thumb: 0.62, index: 0.76, middle: 0.82, ring: 0.86, pinky: 0.88 };
        fingerCurlsR = { ...fingerCurlsL };
      } else if (pIdx === 10) {
        // ACTION 10: Checking Shoe / Flexing Foot & Ankle 👟
        const flex = Math.sin(pU * Math.PI * 5.0);
        pHipRoll = -0.07; pSpineX = 0.16; pChestX = 0.10;
        pHeadX = 0.34; pHeadY = -0.08; pHeadZ = 0.06; // Looking down right at foot!
        pArmLX = 0.10; pArmLY = -0.35; pArmLZ = 0.28; pElbL = 0.95;
        pArmRX = 0.10; pArmRY = 0.35; pArmRZ = -0.28; pElbR = 0.95;
        pThighRX = -0.44; pShinR = 0.28; pFootR = flex * 0.34; // Extends right leg & flexes ankle!
        pShinL = 0.10;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.25, act);
        mood.browLiftL = 0.35 * act; mood.browLiftR = 0.20 * act;
        mood.gazeOverrideX = -0.06; mood.gazeOverrideY = 0.28;
        fingerCurlsL = { thumb: 0.32, index: 0.40, middle: 0.45, ring: 0.50, pinky: 0.55 };
        fingerCurlsR = { ...fingerCurlsL };
      } else if (pIdx === 11) {
        // ACTION 11: Graceful Polite Bow 🙇‍♀️
        const bow = Math.sin(Math.min(1, Math.max(0, (pU - 0.12) / 0.76)) * Math.PI);
        pSpineX = 0.34 * bow; pChestX = 0.18 * bow;
        pHeadX = 0.14 * bow;
        pArmLX = -0.22; pArmLY = -0.44; pArmLZ = 0.04; pElbL = 0.82;
        pArmRX = -0.22; pArmRY = 0.44; pArmRZ = -0.04; pElbR = 0.82;
        pThighLX = 0.10 * bow; pShinL = 0.14 * bow; // Polite half-step back
        pThighRX = -0.08 * bow; pShinR = 0.12 * bow;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.75, act);
        mood.softLids = 0.65 * bow;
        mood.gazeOverrideX = 0; mood.gazeOverrideY = 0.22 * bow;
        fingerCurlsL = { thumb: 0.16, index: 0.12, middle: 0.16, ring: 0.22, pinky: 0.26 };
        fingerCurlsR = { ...fingerCurlsL };
      } else if (pIdx === 12) {
        // ACTION 12: Cool Arms-Crossed Confident Stance 😎
        pHipRoll = -0.085; pHipYaw = 0.16; pChestY = -0.12;
        pHeadX = -0.06; pHeadY = 0.10; pHeadZ = -0.06;
        pArmLX = -0.48; pArmLY = -0.68; pArmLZ = 0.16; pElbL = 1.48;
        pArmRX = -0.52; pArmRY = 0.68; pArmRZ = -0.16; pElbR = 1.48;
        pThighLX = -0.06; pThighLZ = 0.08; pShinL = 0.08;
        pThighRX = -0.12; pThighRZ = -0.08; pShinR = 0.20;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.48, act);
        mood.softLids = 0.26 * act; // Cool relaxed eyes
        mood.browLiftL = 0.40 * act; mood.browLiftR = -0.25 * act; // Confident smirk brow!
        mood.gazeOverrideX = -0.08; mood.gazeOverrideY = -0.04;
        fingerCurlsL = { thumb: 0.30, index: 0.35, middle: 0.40, ring: 0.45, pinky: 0.48 };
        fingerCurlsR = { ...fingerCurlsL };
      } else if (pIdx === 13) {
        // ACTION 13: Gazing Up at the Sky & Clouds ☁️ (right hand shading brow, wide open stance!)
        const scan = Math.sin(pU * Math.PI * 2.0) * 0.22;
        pHipRoll = 0.04; pSpineX = -0.10; pChestX = -0.10; pChestY = scan * 0.4;
        pHeadX = -0.28; pHeadY = scan; pHeadZ = 0.05;
        pArmRX = -1.48; pArmRY = 0.34; pArmRZ = -0.32; pElbR = 1.65; pHandRX = 0.22;
        pArmLX = 0.06; pArmLZ = 0.12; pElbL = 0.22;
        pThighLX = -0.14; pThighLZ = 0.06; pShinL = 0.16;
        pThighRX = 0.08; pThighRZ = -0.05; pShinR = 0.08;
        mood.smile = THREE.MathUtils.lerp(0.35, 0.68, act);
        mood.mouthOpen = 0.10 * act;
        mood.browLiftL = 0.58 * act; mood.browLiftR = 0.58 * act;
        mood.gazeOverrideX = scan * 0.6; mood.gazeOverrideY = -0.26; // Looking high up at clouds!
        fingerCurlsR = { thumb: 0.14, index: 0.04, middle: 0.04, ring: 0.06, pinky: 0.08 };
      } else if (pIdx === 14) {
        // ACTION 14: Playful Side-to-Side Rhythm Sway 🎵 (alternating knee dips, heel lifts & swaying arms!)
        const beat = Math.sin(pU * Math.PI * 4.0);
        const beatAbs = Math.abs(beat);
        pHipRoll = beat * 0.095; pChestY = -beat * 0.14;
        pHeadZ = beat * 0.12; pHeadY = -beat * 0.08;
        pArmLX = -0.24 + beat * 0.22; pArmLZ = 0.22 + beatAbs * 0.12; pElbL = 0.65 + beat * 0.2; pHandLZ = -beat * 0.18;
        pArmRX = -0.24 - beat * 0.22; pArmRZ = -0.22 - beatAbs * 0.12; pElbR = 0.65 - beat * 0.2; pHandRZ = -beat * 0.18;
        // Alternating soft knee dip & heel lift to the rhythm!
        pThighLX = -0.14 * Math.max(0, beat); pShinL = 0.28 * Math.max(0, beat); pFootL = 0.18 * Math.max(0, beat);
        pThighRX = -0.14 * Math.max(0, -beat); pShinR = 0.28 * Math.max(0, -beat); pFootR = 0.18 * Math.max(0, -beat);
        mood.smile = THREE.MathUtils.lerp(0.35, 0.90, act);
        mood.softLids = 0.22 * act;
        mood.browLiftL = 0.28 * act; mood.browLiftR = 0.28 * act;
        fingerCurlsL = { thumb: 0.12, index: 0.14 + beat * 0.08, middle: 0.20 - beat * 0.08, ring: 0.28, pinky: 0.34 };
        fingerCurlsR = { thumb: 0.12, index: 0.14 - beat * 0.08, middle: 0.20 + beat * 0.08, ring: 0.28, pinky: 0.34 };
      }
    } else if (move > 0.1) {
      // Natural walking -> athletic running finger curl
      const fRun = 0.22 + 0.52 * runMix;
      fingerCurlsL = { thumb: fRun * 0.7, index: fRun * 0.85, middle: fRun, ring: fRun * 1.1, pinky: fRun * 1.15 };
      fingerCurlsR = { ...fingerCurlsL };
    } else {
      // Gentle living micro-wave on relaxed idle fingers so hands are NEVER frozen mannequins!
      const fBreathe = Math.sin(time * 2.0) * 0.05;
      fingerCurlsL = { thumb: 0.15 + fBreathe, index: 0.20 + fBreathe, middle: 0.28 + fBreathe, ring: 0.36 + fBreathe, pinky: 0.44 + fBreathe };
      fingerCurlsR = { thumb: 0.15 - fBreathe, index: 0.20 - fBreathe, middle: 0.28 - fBreathe, ring: 0.36 - fBreathe, pinky: 0.44 - fBreathe };
    }

    // Fluid S-curve torso (hips -> spine -> chest -> neck -> head):
    // Keep hips roll subtle and COUNTER-ROTATE thighs by -hipRoll so legs NEVER swing side-to-side!
    const idleWeight = Math.sin(time * 0.85) * (1 - move);
    const turnBank = THREE.MathUtils.clamp(-yawVel * 0.045 * (0.3 + move * 0.7), -0.16, 0.16);
    const stepAbsorb = Math.cos(phase * 2) * 0.04 * move;
    const sprintLean = runMix * (isFem ? 0.28 : 0.34); // Distinct athletic forward back-lean when running!
    const hipTwist = (isFem ? 0.11 : 0.08) * move * s;
    const spineTwist = -(isFem ? 0.16 : 0.15) * move * s;
    const walkHipSway = (arch.hipSway ?? 0.04) * 0.55 * (1 - runMix * 0.55); // Gentle hip sway on walk, steady on run
    const hipRoll = walkHipSway * move * s + idleWeight * (isFem ? 0.045 : 0.03) + pHipRoll * act;

    // Legs: counter-rotate by -hipRoll & -hipTwist so knees track STRAIGHT forward (zero sideways leg wobble!)
    const legOut = arch.id === 'adult_female' ? 0.015 * (1 - move) : 0.035;
    slerpJoint(rig.thighL, curHipL + pThighLX * act, -hipTwist * 0.7, legOut - hipRoll + pThighLZ * act, poseSmooth);
    slerpJoint(rig.thighR, curHipR + pThighRX * act, -hipTwist * 0.7, -legOut - hipRoll + pThighRZ * act, poseSmooth);
    slerpJoint(rig.shinL, kneeL + pShinL * act, 0, 0, poseSmooth);
    slerpJoint(rig.shinR, kneeR + pShinR * act, 0, 0, poseSmooth);
    slerpJoint(rig.footL, footL + pFootL * act, 0, 0, poseSmooth);
    slerpJoint(rig.footR, footR + pFootR * act, 0, 0, poseSmooth);

    slerpJoint(rig.hips, 0.05 * landAmt + stepAbsorb * 0.6, hipTwist + idleWeight * 0.04 + pHipYaw * act, hipRoll, torsoSmooth);
    slerpJoint(
      rig.spine,
      arch.spineBasePitch + sprintLean + 0.14 * landAmt + breath * 0.034 - stepAbsorb * 0.8 + pSpineX * act,
      spineTwist * 0.65 - idleWeight * 0.03 + pChestY * 0.5 * act,
      -hipRoll * 0.75 + turnBank * 0.6,
      torsoSmooth
    );
    slerpJoint(
      rig.chest,
      0.04 * move + 0.11 * runMix + 0.06 * landAmt + breath * 0.04 + stepAbsorb * 0.5 + pChestX * act,
      spineTwist * 0.55 + pChestY * 0.5 * act,
      -hipRoll * 0.45 + turnBank * 0.4,
      torsoSmooth
    );
    // Fluid neck & head stabilization (counter-lifts cleanly during forward running lean so eyes look straight ahead!)
    const lookYaw = (Math.sin(time * 0.48) * 0.12 + Math.sin(time * 0.23) * 0.07) * (1 - move) * (1 - act * 0.8) + pHeadY * act;
    const lookPitch = Math.sin(time * 0.62 + 1.1) * 0.05 * (1 - move) * (1 - act * 0.8) + pHeadX * act;
    const headTilt = Math.sin(time * 0.52 + 0.6) * (isFem ? 0.065 : 0.04) * (1 - move) * (1 - act * 0.8) - hipRoll * 0.2 + pHeadZ * act;
    slerpJoint(
      rig.neck,
      -breath * 0.025 + lookPitch * 0.45 - sprintLean * 0.42,
      -spineTwist * 0.45 + lookYaw * 0.45 - yawVel * 0.04,
      headTilt * 0.45,
      torsoSmooth
    );
    slerpJoint(
      rig.head,
      arch.headBasePitch - sprintLean * 0.48 - 0.10 * landAmt - breath * 0.02 + lookPitch * 0.55,
      -spineTwist * 0.5 + lookYaw * 0.55 - yawVel * 0.06,
      headTilt * 0.55,
      torsoSmooth
    );

    // Soft, graceful arms: gentle clavicle roll, relaxed curved elbows, choreographed idle gestures & delicate wrists!
    const swing = (0.36 + 0.34 * runMix) * arch.armSwing * move;
    const armOut = arch.armRestOut + 0.03 * runMix + breath * 0.014;
    const armYawIn = isFem ? 0.08 + 0.06 * move : 0.04 * move;
    slerpJoint(rig.shoulderL, 0.02 * move - breath * 0.012, -0.055 * move * s, 0.02 + 0.025 * move * s, poseSmooth);
    slerpJoint(rig.shoulderR, 0.02 * move - breath * 0.012, -0.055 * move * s, -0.02 + 0.025 * move * s, poseSmooth);
    slerpJoint(rig.armL, swing * s + pArmLX * act, armYawIn + pArmLY * act, armBase + armOut + pArmLZ * act, poseSmooth);
    slerpJoint(rig.armR, -swing * s + pArmRX * act, -armYawIn + pArmRY * act, -armBase - armOut + pArmRZ * act, poseSmooth);

    const elbowBase = arch.id === 'adult_female' ? 0.28 : arch.id === 'elder' ? 0.24 : 0.16;
    const elbL = elbowBase + (0.20 + 0.56 * runMix + Math.max(0, -sLag) * 0.32) * move + 0.20 * landAmt + pElbL * act;
    const elbR = elbowBase + (0.20 + 0.56 * runMix + Math.max(0, sLag) * 0.32) * move + 0.20 * landAmt + pElbR * act;
    slerpElbow(rig.forearmL, rig.elbowAxisL, elbL, poseSmooth);
    slerpElbow(rig.forearmR, rig.elbowAxisR, elbR, poseSmooth);

    const wristAmp = isFem ? 0.14 : 0.08;
    slerpJoint(rig.handL, wristAmp * sWrist * move + 0.05 * (1 - move) + pHandLX * act, 0.04, -0.06 + pHandLZ * act, poseSmooth);
    slerpJoint(rig.handR, -wristAmp * sWrist * move + 0.05 * (1 - move) + pHandRX * act, -0.04, 0.06 + pHandRZ * act, poseSmooth);
  }

  // Apply live articulated finger poses on BOTH hands (30 finger joints!)
  poseHandFingers(rig.fingersL, true, inAir ? { thumb: 0.1, index: 0.12, middle: 0.15, ring: 0.18, pinky: 0.22 } : fingerCurlsL, 0.28);
  poseHandFingers(rig.fingersR, false, inAir ? { thumb: 0.1, index: 0.12, middle: 0.15, ring: 0.18, pinky: 0.22 } : fingerCurlsR, 0.28);

  // =========================================================================
  // REAL 2ND-ORDER SPRING-DAMPER SECONDARY PHYSICS (Bust, Cloth/Skirt, Hair, Tail)
  // =========================================================================
  const stepBounceVel = inAir ? 0 : Math.cos(phase * 2) * move * 18.0;
  const vertImpulse = THREE.MathUtils.clamp(-accelY * 0.45 - stepBounceVel * 0.35 - landAmt * 16.0, -28, 28);
  const sideImpulse = THREE.MathUtils.clamp(yawVel * 3.2, -16, 16);

  // 1. MASS-BASED BUST SOFT-BODY JIGGLE PHYSICS (larger bust -> lower stiffness, stronger inertia & secondary lag!)
  if (rig.bustL.length > 0 || rig.bustR.length > 0) {
    const presetKey = state.bustSize && state.bustSize !== 'auto' ? state.bustSize : rig.autoBustPreset || 'medium';
    const bp = BUST_PHYSICS_PRESETS[presetKey] || BUST_PHYSICS_PRESETS.medium;
    const isMoving = move > 0.04 || inAir || landAmt > 0.02;

    // Update spring physical parameters dynamically based on bust mass preset
    rig.springs.bustL.k = bp.k; rig.springs.bustL.c = bp.c;
    rig.springs.bustR.k = bp.k; rig.springs.bustR.c = bp.c;
    rig.springs.bustTipL.k = bp.k * 0.76; rig.springs.bustTipL.c = bp.c * 0.78;
    rig.springs.bustTipR.k = bp.k * 0.76; rig.springs.bustTipR.c = bp.c * 0.78;

    // Realistic heel-strike downward bounce + push-off rebound (clearly visible on walk, stronger on run, jump & landing!)
    const runBoost = 1 + Math.max(0, (move - 0.42) / 0.58) * 1.45;
    const stepWave = inAir ? 0 : Math.cos(phase * 2) * move * 42.0 * runBoost;
    const altStepL = inAir ? 0 : Math.sin(phase) * move * 14.5 * runBoost;
    const altStepR = -altStepL;

    const baseVertImp = THREE.MathUtils.clamp(
      (-accelY * 0.95 - stepWave * 0.75 - landAmt * 38.0) * bp.amp,
      -68,
      68
    );
    const baseSideImp = THREE.MathUtils.clamp((yawVel * 5.8) * bp.amp, -32, 32);
    const breathTarget = bp.sag - breath * (0.028 + bp.amp * 0.016);

    // Primary root springs (Bust01 L/R)
    stepSpring2D(
      rig.springs.bustL,
      breathTarget,
      0,
      baseVertImp + altStepL * bp.amp,
      baseSideImp + (isMoving ? Math.cos(phase) * move * 6.0 * bp.amp : 0),
      dt,
      bp.maxPitch,
      bp.maxSide
    );
    stepSpring2D(
      rig.springs.bustR,
      breathTarget,
      0,
      baseVertImp + altStepR * bp.amp,
      baseSideImp - (isMoving ? Math.cos(phase) * move * 6.0 * bp.amp : 0),
      dt,
      bp.maxPitch,
      bp.maxSide
    );

    // Secondary delayed outer-tissue springs (Bust02/03 L/R follow root with softer lag & elastic rebound!)
    stepSpring2D(
      rig.springs.bustTipL,
      rig.springs.bustL.x * 0.95,
      rig.springs.bustL.y * 0.95,
      rig.springs.bustL.vx * 2.4,
      rig.springs.bustL.vy * 2.0,
      dt,
      bp.maxPitch * 1.2,
      bp.maxSide * 1.2
    );
    stepSpring2D(
      rig.springs.bustTipR,
      rig.springs.bustR.x * 0.95,
      rig.springs.bustR.y * 0.95,
      rig.springs.bustR.vx * 2.4,
      rig.springs.bustR.vy * 2.0,
      dt,
      bp.maxPitch * 1.2,
      bp.maxSide * 1.2
    );

    // Subtle scale-normalized vertical soft-tissue bounce translation (along model Y in parent local space)
    const bustLiftUnit = (rig.bodyBounds ? rig.bodyBounds.height : 1.6) * 0.011;
    const applyBustBone = (item, sp) => {
      const w = item.weight;
      slerpJoint(item.joint, sp.x * w, sp.y * 0.65 * w, sp.y * 0.55 * w, 0.72);
      if (item.restPos) {
        _axis.set(0, 1, 0).applyQuaternion(item.joint.modelToParent).normalize();
        const dy = THREE.MathUtils.clamp(-sp.x * bustLiftUnit * w, -bustLiftUnit * 0.55, bustLiftUnit * 0.55);
        item.joint.node.position.copy(item.restPos).addScaledVector(_axis, dy);
      }
    };

    for (const item of rig.bustL) {
      applyBustBone(item, item.tier === 0 ? rig.springs.bustL : rig.springs.bustTipL);
    }
    for (const item of rig.bustR) {
      applyBustBone(item, item.tier === 0 ? rig.springs.bustR : rig.springs.bustTipR);
    }
  }

  // 2. SKIRT / ROBE / CLOTH CHAIN PHYSICS + LEG COLLISION LIFT!
  if (rig.clothBones.length > 0) {
    const windDrag = move * 0.32 + Math.max(0, -vy) * 0.025;
    const breezeX = Math.sin(time * 2.1) * 0.035;
    const breezeZ = Math.cos(time * 1.7) * 0.03;
    stepSpring2D(
      rig.springs.cloth,
      windDrag + breezeX,
      breezeZ,
      -accelFwd * 0.28 + vertImpulse * 0.14,
      sideImpulse * 0.55,
      dt,
      0.52,
      0.38
    );

    const liftFrontL = Math.max(0, -curHipL) * 0.85;
    const liftFrontR = Math.max(0, -curHipR) * 0.85;
    const pushBackL = Math.max(0, curHipL) * 0.72;
    const pushBackR = Math.max(0, curHipR) * 0.72;
    const fallFlutter = inAir && vy < -1 ? Math.min(0.45, -vy * 0.028) : 0;

    for (const c of rig.clothBones) {
      const lagWave = Math.sin(time * (4.5 + move * 5.5) - c.depth * 0.75 + c.relX * 5.0) * (0.035 + move * 0.065);
      const segMul = 0.72 + c.depth * 0.22;

      let rx = (rig.springs.cloth.x * 0.55 + lagWave) * segMul;
      let rz = (rig.springs.cloth.y * 0.55 + lagWave * 0.5) * segMul;

      // Leg-collision lift: front skirt lifts forward (-X) when thigh kicks forward; back skirt trails back (+X)!
      if (c.isFront) {
        const legPush = c.isLeft ? liftFrontL : c.isRight ? liftFrontR : Math.max(liftFrontL, liftFrontR) * 0.7;
        rx = -legPush * 0.82 - fallFlutter + lagWave * 0.7;
      } else if (c.isBack) {
        const legPush = c.isLeft ? pushBackL : c.isRight ? pushBackR : Math.max(pushBackL, pushBackR) * 0.7;
        rx = Math.max(rx, legPush * 0.78 + move * 0.24 + fallFlutter);
      }
      if (c.isLeft) rz += fallFlutter * 0.6 + liftFrontL * 0.22;
      if (c.isRight) rz -= fallFlutter * 0.6 + liftFrontR * 0.22;

      slerpJoint(c.joint, THREE.MathUtils.clamp(rx, -0.78, 0.78), 0, THREE.MathUtils.clamp(rz, -0.55, 0.55), 0.36);
    }
  }

  // 3. HAIR STRAND SPRING-CHAIN PHYSICS
  if (rig.hairBones.length > 0) {
    const hairDrag = move * 0.26 + Math.max(0, -vy) * 0.02;
    stepSpring2D(
      rig.springs.hair,
      hairDrag + Math.sin(time * 1.9) * 0.025,
      Math.cos(time * 1.5) * 0.025,
      -accelFwd * 0.2 + vertImpulse * 0.12,
      sideImpulse * 0.65,
      dt,
      0.45,
      0.35
    );
    for (const h of rig.hairBones) {
      const wave = Math.sin(time * (3.8 + move * 4.5) - h.depth * 0.7 + h.relX * 4.0) * (0.025 + move * 0.05);
      const segMul = 0.65 + h.depth * 0.24;
      slerpJoint(h.joint, (rig.springs.hair.x + wave) * segMul, 0, (rig.springs.hair.y + wave * 0.6) * segMul, 0.34);
    }
  }

  // 4. DRAGON / CAT / ANIMAL TAIL: 10 SLOW GRACEFUL CAT-TAIL SWAYS + SILKY CLOTH-LIKE GLIDE WHEN RUNNING!
  if (rig.tailBones.length > 0) {
    const tailRunMix = Math.max(0, (move - 0.42) / 0.58);
    const tailIdle = inAir ? 0 : Math.max(0, 1 - move * 4.5);
    // Advance random 10-style slow feline tail sequencer while standing idle
    if (rig.tailStyle) {
      if (tailIdle > 0.5) {
        rig.tailStyle.age += dt;
        if (rig.tailStyle.age >= rig.tailStyle.duration) {
          let next = Math.floor(Math.random() * 10);
          if (next === rig.tailStyle.index) next = (next + 1) % 10;
          rig.tailStyle.index = next;
          rig.tailStyle.age = 0;
          rig.tailStyle.duration = 5.2 + Math.random() * 2.6;
        }
      } else {
        rig.tailStyle.age = Math.max(0, rig.tailStyle.age - dt * 1.5);
      }
    }

    const tIdx = rig.tailStyle ? rig.tailStyle.index : 0;
    const tU = rig.tailStyle ? Math.min(1, rig.tailStyle.age / Math.max(0.1, rig.tailStyle.duration)) : 0;
    const tSmooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
    const tEnv = tSmooth(tU / 0.24) * (1 - tSmooth((tU - 0.76) / 0.24));
    const idleW = tailIdle * (0.35 + 0.65 * tEnv);

    // Soft cloth-like spring: streams back smoothly with speed, floats in air, trails gently around turns
    const airLift = inAir ? THREE.MathUtils.clamp(-vy * 0.038, -0.32, 0.40) : 0;
    const clothDrag = move * 0.16 + tailRunMix * 0.28;
    stepSpring2D(
      rig.springs.tail,
      clothDrag + airLift - landAmt * 0.18,
      THREE.MathUtils.clamp(-yawVel * 0.18, -0.42, 0.42),
      vertImpulse * 0.06,
      sideImpulse * 0.55,
      dt,
      0.48,
      0.48
    );

    const maxDepth = Math.max(1, ...rig.tailBones.map((tb) => tb.depth));
    for (const tb of rig.tailBones) {
      const d = tb.depth;
      const tipFrac = d / maxDepth; // 0 at root -> 1 at tip
      const catLag = d * 0.85;      // Deep silky wave delay from base to tip like a real cat tail!

      // A) 10 Slow, Graceful Cat-Tail Idle Styles (lazy, hypnotic side-to-side feline drift)
      let iPitch = 0, iYaw = 0, iRoll = 0;
      if (idleW > 0.01) {
        if (tIdx === 0) {
          // 0: Classic Lazy Cat Pendulum (slow wide swing side-to-side)
          iYaw = Math.sin(time * 1.15 - catLag) * (0.20 + tipFrac * 0.26);
          iPitch = Math.cos(time * 0.75 - catLag) * 0.05;
          iRoll = iYaw * 0.22;
        } else if (tIdx === 1) {
          // 1: Slow S-Curve Glide (silky feline S-wave drifting back and forth)
          iYaw = Math.sin(time * 1.45 - catLag * 1.15) * (0.18 + tipFrac * 0.24);
          iPitch = -0.06 + Math.sin(time * 0.9 - catLag) * 0.06;
          iRoll = iYaw * 0.25;
        } else if (tIdx === 2) {
          // 2: Sleepy Figure-8 Drift (∞)
          const w = time * 1.05 - catLag * 0.9;
          iYaw = Math.sin(w) * (0.18 + tipFrac * 0.22);
          iPitch = Math.sin(w * 2.0) * (0.06 + tipFrac * 0.09);
          iRoll = Math.cos(w) * 0.08;
        } else if (tIdx === 3) {
          // 3: Curious Question-Mark Curve (?) with slow gentle sway
          iPitch = d === 0 ? -0.22 : 0.12 + tipFrac * 0.18 + Math.sin(time * 1.1 - catLag) * 0.05;
          iYaw = Math.sin(time * 1.0 - catLag) * (0.12 + tipFrac * 0.14);
        } else if (tIdx === 4) {
          // 4: Calm Base + Slow Cat Tip-Curl (base nearly still, outer tip drifts slowly)
          iYaw = Math.sin(time * 1.35 - catLag) * (0.04 + tipFrac * tipFrac * 0.34);
          iPitch = 0.06 - Math.cos(time * 1.35 - catLag) * 0.08 * tipFrac;
        } else if (tIdx === 5) {
          // 5: Regal High Cat Arch + Slow Sweep
          iPitch = d === 0 ? -0.26 : -0.06 + tipFrac * 0.16;
          iYaw = Math.sin(time * 0.95 - catLag) * (0.14 + tipFrac * 0.18);
          iRoll = iYaw * 0.20;
        } else if (tIdx === 6) {
          // 6: Cozy Side-Wrap Rest (curls lazily to one side with gentle breathing sway)
          iYaw = 0.16 + tipFrac * 0.20 + Math.sin(time * 0.9 - catLag) * 0.07;
          iPitch = 0.08 - tipFrac * 0.04;
          iRoll = 0.08 * tipFrac;
        } else if (tIdx === 7) {
          // 7: Soft Floating Wave (gentle up-down rise while swinging lazily)
          iPitch = -0.10 * (0.5 + 0.5 * Math.sin(time * 1.25 - catLag * 0.7));
          iYaw = Math.sin(time * 1.1 - catLag) * (0.18 + tipFrac * 0.20);
          iRoll = iYaw * 0.20;
        } else if (tIdx === 8) {
          // 8: Slow Hypnotic Swirl
          const w = time * 1.15 - catLag * 0.95;
          iYaw = Math.cos(w) * (0.15 + tipFrac * 0.20);
          iPitch = Math.sin(w) * (0.07 + tipFrac * 0.11) - 0.06;
          iRoll = Math.sin(w) * 0.10;
        } else {
          // 9: Curious Slow Lift & Gentle Settle
          const lift = Math.sin(tU * Math.PI);
          iPitch = (d === 0 ? -0.24 : -0.05) * lift;
          iYaw = Math.sin(time * 1.25 - catLag) * (0.16 + tipFrac * 0.22);
          iRoll = iYaw * 0.18;
        }
      }

      // B) Silky Cloth-Like Glide When Walking & Running (streams smoothly like fabric in wind!)
      let mPitch = 0, mYaw = 0, mRoll = 0;
      if (move > 0.01 || inAir) {
        const moveW = inAir ? 1 : move;
        // Smooth traveling silk-ribbon wind wave (tiny at root, graceful trailing ripple at tip!)
        const clothFreq = 3.2 + 2.4 * tailRunMix;
        const silkWave = Math.sin(time * clothFreq - d * 0.95) * (0.05 + 0.09 * tailRunMix) * (0.20 + 0.80 * tipFrac);
        // Very subtle stride float so it stays synced to running rhythm without stiff whipping
        const strideFloat = Math.cos(phase * 2 - d * 0.65) * (0.03 + 0.045 * tailRunMix) * (0.3 + 0.7 * tipFrac);
        const gentleHipFollow = -Math.sin(phase - d * 0.72) * (0.07 + 0.04 * (1 - tailRunMix)) * (0.35 + 0.65 * tipFrac);
        // Root streams straight back horizontally like a trailing ribbon; outer segments flatten into airstream
        const streamBack = d === 0 ? -(0.16 * move + 0.34 * tailRunMix) : (0.05 * tailRunMix * tipFrac);
        mPitch = (streamBack + strideFloat + silkWave * 0.45) * moveW;
        mYaw = (gentleHipFollow + silkWave) * moveW;
        mRoll = (gentleHipFollow + silkWave) * 0.22 * moveW;
      }

      const blendMove = inAir ? 1 : Math.min(1, move * 2.2);
      const rx = THREE.MathUtils.lerp(iPitch * idleW, mPitch, blendMove) + rig.springs.tail.x * (0.35 + tipFrac * 0.40);
      const ry = THREE.MathUtils.lerp(iYaw * idleW, mYaw, blendMove) + rig.springs.tail.y * (0.45 + tipFrac * 0.55);
      const rz = THREE.MathUtils.lerp(iRoll * idleW, mRoll, blendMove);
      // Silky low-alpha slerp (0.14) gives real liquid cat-tail & flowing-fabric inertia!
      slerpJoint(tb.joint, THREE.MathUtils.clamp(rx, -0.64, 0.64), THREE.MathUtils.clamp(ry, -0.68, 0.68), THREE.MathUtils.clamp(rz, -0.38, 0.38), 0.14);
    }
  }

  // =========================================================================
  // 5. LIVING FACIAL EXPRESSIONS (Natural Blink, Eye Saccades, Smile, Brows & Breath!)
  // =========================================================================
  const f = rig.face;
  if (f) {
    // Periodic natural blinking (every 2.4 - 4.6s)
    f.blinkTimer -= dt;
    if (f.blinkTimer <= 0) {
      f.blinkProg += dt / f.blinkDur;
      if (f.blinkProg >= 1) {
        f.blinkProg = 0;
        f.blinkTimer = 2.4 + Math.random() * 2.2;
      }
    }
    const blinkVal = f.blinkTimer <= 0 ? Math.sin(Math.min(1, f.blinkProg) * Math.PI) : 0;

    // Natural eye gaze micro-saccades (shifts every 1.4 - 3.2s + glances into turns)
    f.gazeTimer -= dt;
    if (f.gazeTimer <= 0) {
      f.gazeTimer = 1.4 + Math.random() * 1.8;
      f.gazeX = (Math.random() - 0.5) * 0.16;
      f.gazeY = (Math.random() - 0.5) * 0.08;
    }
    const targetGazeX = mood.gazeOverrideX !== null
      ? mood.gazeOverrideX
      : f.gazeX - THREE.MathUtils.clamp(yawVel * 0.04, -0.14, 0.14);
    const targetGazeY = mood.gazeOverrideY !== null
      ? mood.gazeOverrideY
      : f.gazeY + (inAir ? -0.06 : 0);
    f.gazeCurX += (targetGazeX - f.gazeCurX) * Math.min(1, dt * 10);
    f.gazeCurY += (targetGazeY - f.gazeCurY) * Math.min(1, dt * 10);

    // Emotion mix: synchronized 1-to-1 with each idle pose, walking, sprinting & jumping!
    const focusAmt = Math.max(0, (move - 0.55) / 0.45);
    const smileAmt = THREE.MathUtils.clamp(inAir ? 0.85 : mood.smile * (1 - focusAmt * 0.7), 0, 1);
    const openAmt = THREE.MathUtils.clamp(
      (inAir ? 0.22 : mood.mouthOpen) + focusAmt * 0.08 + Math.max(0, breath) * 0.025,
      0,
      0.38
    );

    // Eye gaze rotation
    for (const eye of f.eyes) {
      slerpJoint(eye, f.gazeCurY, f.gazeCurX, 0, 0.45);
    }

    // Independent Left & Right eyelids: natural periodic blink + playful right-eye WINK on Peace Sign + dreamy soft lids!
    const closeL = Math.max(blinkVal, mood.softLids * 0.85);
    const closeR = Math.max(blinkVal, mood.winkR, mood.softLids * 0.85);
    for (const lid of f.eyelidsTopL) slerpJoint(lid.joint, closeL * 0.46 + focusAmt * 0.08, 0, 0, 0.65);
    for (const lid of f.eyelidsTopR) slerpJoint(lid.joint, closeR * 0.46 + focusAmt * 0.08, 0, 0, 0.65);
    for (const lid of f.eyelidsLowL) slerpJoint(lid.joint, -closeL * 0.14 - smileAmt * 0.14, 0, 0, 0.55);
    for (const lid of f.eyelidsLowR) slerpJoint(lid.joint, -closeR * 0.16 - smileAmt * 0.14, 0, 0, 0.55);

    // Expressive Left & Right eyebrows (asymmetric curious raise on Inspect Hand, cheerful lift on Wave, cheeky arch on Wink!)
    for (const brow of f.eyebrowsL) {
      const lift = -(mood.browLiftL * 0.22 + (inAir ? 0.16 : 0)) + focusAmt * 0.14;
      const tilt = brow.isOuter ? (focusAmt * 0.08 - smileAmt * 0.06) : 0;
      slerpJoint(brow.joint, lift, 0, tilt, 0.32);
    }
    for (const brow of f.eyebrowsR) {
      const lift = -(mood.browLiftR * 0.22 + (inAir ? 0.16 : 0)) + focusAmt * 0.14;
      const tilt = brow.isOuter ? (focusAmt * 0.08 - smileAmt * 0.06) : 0;
      slerpJoint(brow.joint, lift, 0, -tilt, 0.32);
    }

    // Clearly visible Smile, Cheerful Mouth Open & Cheek Lift!
    if (f.jaw) {
      slerpJoint(f.jaw, openAmt, 0, 0, 0.34);
    }
    for (const c of f.lipsCornerL) {
      slerpJoint(c.joint, -smileAmt * 0.28, smileAmt * 0.16, smileAmt * 0.22, 0.32);
    }
    for (const c of f.lipsCornerR) {
      slerpJoint(c.joint, -smileAmt * 0.28, -smileAmt * 0.16, -smileAmt * 0.22, 0.32);
    }
    for (const ch of f.cheeks) {
      slerpJoint(ch.joint, -smileAmt * 0.12, 0, 0, 0.3);
    }

    // Universal MorphTarget blendshape driver (for any VRM/MMD/Mixamo character with morphs)
    for (const mm of f.morphMeshes) {
      const inf = mm.mesh.morphTargetInfluences;
      if (mm.blink >= 0) inf[mm.blink] = Math.max(blinkVal, mood.softLids * 0.5);
      if (mm.smile >= 0) inf[mm.smile] = THREE.MathUtils.clamp(smileAmt * 0.85, 0, 1);
      if (mm.mouthOpen >= 0) inf[mm.mouthOpen] = THREE.MathUtils.clamp(openAmt * 2.2, 0, 1);
      if (mm.surprise >= 0) inf[mm.surprise] = THREE.MathUtils.clamp((mood.browLiftL + mood.browLiftR) * 0.4, 0, 1);
    }
  }
}
