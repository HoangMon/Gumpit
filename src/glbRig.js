import * as THREE from 'three';

const _vPos = new THREE.Vector3();
const _qModel = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qInvParent = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qTotal = new THREE.Quaternion();
const _axis = new THREE.Vector3();

/**
 * Computes each node's rest transform and its parent's rotation relative to `model` root,
 * so we can apply clean anatomical rotations in MODEL space (X=right, Y=up, Z=front)
 * regardless of Blender / Mixamo / Maya bone roll conventions!
 */
function captureJoint(node, model) {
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

function getNodeModelPos(node, model) {
  model.updateMatrixWorld(true);
  node.getWorldPosition(_vPos);
  return model.worldToLocal(_vPos.clone());
}

/**
 * Analyzes a loaded GLTF/GLB scene and builds an animation rig:
 *  1. First tries multi-language bone name matching (EN / Mixamo / Bip01 / JP / CN / camelCase).
 *  2. Falls back to 3D spatial bone classification (works even on unnamed/numeric bones!).
 *  3. If the model has NO bones at all, tries spatial mesh-group pivoting for multi-mesh GLBs.
 */
export function buildGLBRig(model) {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const min = box.min;

  const bones = [];
  const meshes = [];
  let primarySkin = null;
  model.traverse((n) => {
    if (n.isBone) bones.push(n);
    else if (n.isMesh) {
      meshes.push(n);
      if (n.isSkinnedMesh && n.skeleton && !primarySkin) {
        primarySkin = n.skeleton;
      }
    }
  });

  const rig = {
    mode: 'none',
    count: 0,
    armRestDrop: 0, // 0 for A-pose/downward arms, -1.16 for horizontal T-pose arms
    elbowAxis: 'x', // 'x' for downward bind arms, 'y' for horizontal T-pose bind arms
    spine: null,
    chest: null,
    head: null,
    shoulderL: null,
    shoulderR: null,
    armL: null,
    armR: null,
    forearmL: null,
    forearmR: null,
    wristL: null,
    wristR: null,
    fingersL: [],
    fingersR: [],
    thighL: null,
    thighR: null,
    shinL: null,
    shinR: null,
    ankleL: null,
    ankleR: null,
    skirtFrontL: null,
    skirtFrontR: null,
    skirtSideL: null,
    skirtSideR: null,
    skirtBackL: null,
    skirtBackR: null,
    wingL: null,
    wingR: null,
    wingMidL: null,
    wingMidR: null,
    wingLowL: null,
    wingLowR: null,
    boomL: null,
    boomR: null,
    cannonL: null,
    cannonR: null,
    packRoot: null,              // Ootori Striker Pack root bone (_031) for detach/dock animation!
    packRestPos: null,
    packDetach: 0,               // 0 = docked on back, 1 = detached & flown away into sky
    packDockedNotified: true,
    stowedWingsUp: false,        // true for Gundam Unit 02: 2 upper wings up, 2 lower wings down
    foldWingsCloseOnGround: false, // true for Extreme Gundam: fold wings close (~50° gap) when landed
  };

  // --- CASE A: SKELETON WITH BONES ---
  if (bones.length >= 4) {
    rig.mode = 'bones';

    // 0. Exact 18-joint binding for Extreme Gundam (assets/models/extreme_gundam.glb)
    //    Matches dot-free numeric suffixes OR exact skeleton.bones index.
    const byNumSuffix = (num) => bones.find((b) => new RegExp(`_${num}$`).test(b.name || ''));
    const isExtremeBySuffix = byNumSuffix('014') && byNumSuffix('035') && byNumSuffix('082') && byNumSuffix('073');
    const isExtremeBySkin = primarySkin && primarySkin.bones.length >= 90 && (primarySkin.bones[0]?.name || '') === '_rootJoint';

    if (isExtremeBySuffix || isExtremeBySkin) {
      const pick = (num, skinIdx) => {
        const b = byNumSuffix(num) || primarySkin?.bones?.[skinIdx];
        return b ? captureJoint(b, model) : null;
      };
      rig.spine = pick('03', 3);
      rig.chest = pick('04', 4);
      rig.head = pick('06', 6) || pick('05', 5);
      rig.shoulderL = pick('013', 13);
      rig.armL = pick('014', 14);
      rig.forearmL = pick('015', 15);
      rig.wristL = pick('016', 16);
      rig.shoulderR = pick('034', 35);
      rig.armR = pick('035', 36);
      rig.forearmR = pick('036', 37);
      rig.wristR = pick('037', 38);

      // Collect articulated finger bones under each wrist for natural combat fist curl
      const collectFingers = (wristJoint, outArr) => {
        if (!wristJoint) return;
        wristJoint.node.traverse((child) => {
          if (child !== wristJoint.node && child.isBone) {
            outArr.push(captureJoint(child, model));
          }
        });
      };
      collectFingers(rig.wristL, rig.fingersL);
      collectFingers(rig.wristR, rig.fingersR);
      rig.thighL = pick('082', 83);
      rig.shinL = pick('083', 84);
      rig.ankleL = pick('084', 85);
      rig.thighR = pick('073', 74);
      rig.shinR = pick('074', 75);
      rig.ankleR = pick('075', 76);
      // 6 Waist Skirt Armor Flaps (Front / Side / Back)
      rig.skirtFrontL = pick('089', 90);
      rig.skirtFrontR = pick('080', 81);
      rig.skirtSideL = pick('090', 91);
      rig.skirtSideR = pick('081', 82);
      rig.skirtBackL = pick('088', 89);
      rig.skirtBackR = pick('079', 80);
      rig.wingL = pick('056', 57);
      rig.wingMidL = pick('057', 58);
      rig.wingR = pick('064', 65);
      rig.wingMidR = pick('065', 66);
      rig.foldWingsCloseOnGround = true; // Fold wings close (~50° gap) behind back when landed!
      rig.count = Object.entries(rig).filter(([k, v]) => typeof v === 'object' && v && !Array.isArray(v)).length;
      console.info('[GLB AutoRig] Exact Extreme Gundam skeleton bound:', rig.count, 'joints');
      return rig;
    }

    // 0b. Exact 18-joint binding for Gundam Unit 02 (assets/models/gundam_02.glb, 50-bone skeleton)
    const isGundam02 =
      (byNumSuffix('08') && byNumSuffix('013') && byNumSuffix('019') && byNumSuffix('022')) ||
      (primarySkin && primarySkin.bones.length === 50 && (primarySkin.bones[0]?.name || '') === '_rootJoint');

    if (isGundam02) {
      const pick = (num, skinIdx) => {
        const b = byNumSuffix(num) || primarySkin?.bones?.[skinIdx];
        return b ? captureJoint(b, model) : null;
      };
      rig.spine = pick('03', 3);
      rig.chest = pick('04', 4);
      rig.head = pick('06', 6) || pick('05', 5);
      rig.shoulderL = pick('07', 7);
      rig.armL = pick('08', 8);
      rig.forearmL = pick('09', 9);
      rig.wristL = pick('00', 10);
      rig.shoulderR = pick('012', 13);
      rig.armR = pick('013', 14);
      rig.forearmR = pick('014', 15);
      rig.wristR = pick('015', 16);
      rig.thighL = pick('019', 20);
      rig.shinL = pick('020', 21);
      rig.ankleL = pick('021', 22);
      rig.thighR = pick('022', 23);
      rig.shinR = pick('023', 24);
      rig.ankleR = pick('024', 25);
      // 6 Waist Skirt Armor Flaps (Front / Side / Back)
      rig.skirtFrontL = pick('025', 26);
      rig.skirtFrontR = pick('026', 27);
      rig.skirtSideL = pick('027', 28);
      rig.skirtSideR = pick('029', 30);
      rig.skirtBackL = pick('028', 29);
      rig.skirtBackR = pick('030', 31);
      rig.armRestDrop = -1.36; // Tuck Gundam Unit 02 T-pose arms neatly closer to the body!
      rig.elbowAxis = 'y';     // Horizontal T-pose forearms bend forward around ±Y!
      rig.stowedWingsUp = true; // Fold Ootori 4 X-wings UPWARD into standby mode when landed!
      // Actual 4 X-Wings on Ootori pack:
      rig.wingL = pick('040', 41);
      rig.wingLowL = pick('041', 42);
      rig.wingR = pick('042', 43);
      rig.wingLowR = pick('043', 44);
      // Ootori Striker Pack root bone (_031) for automatic detach on land & swoop-dock on jump/takeoff!
      const packBone = byNumSuffix('031') || primarySkin?.bones?.[32];
      if (packBone) {
        rig.packRoot = captureJoint(packBone, model);
        rig.packRestPos = packBone.position.clone();
      }

      // 2 Lower rear weapon booms hanging behind legs + 2 upper shoulder cannon mounts:
      rig.boomL = pick('038', 39);
      rig.boomR = pick('036', 37);
      rig.cannonL = pick('034', 35);
      rig.cannonR = pick('032', 33);

      // Temporarily hide built-in Ootori Shield & Anti-Ship Sword bones cleanly
      const shieldBone = byNumSuffix('048') || primarySkin?.bones?.[49];
      if (shieldBone) shieldBone.scale.setScalar(0.0001);

      const swordBone = byNumSuffix('046') || primarySkin?.bones?.[47];
      if (swordBone) swordBone.scale.setScalar(0.0001);

      rig.count = Object.entries(rig).filter(([k, v]) => typeof v === 'object' && v && !Array.isArray(v)).length;
      console.info('[GLB AutoRig] Exact Gundam Unit 02 skeleton bound:', rig.count, 'joints');
      return rig;
    }

    const isLeft = (s) =>
      /(^|[._\-\s])(l|left)([._\-\s]|$)|left|左/i.test(s) ||
      /[a-z]L($|[0-9_.\-])/.test(s);
    const isRight = (s) =>
      /(^|[._\-\s])(r|right)([._\-\s]|$)|right|右/i.test(s) ||
      /[a-z]R($|[0-9_.\-])/.test(s);

    // 1. Multi-language name pass
    for (const b of bones) {
      const raw = b.name || '';
      const s = raw.toLowerCase();
      const L = isLeft(raw);
      const R = isRight(raw);

      if (!rig.head && /head|neck|helm|頭|头/i.test(s)) rig.head = captureJoint(b, model);
      else if (!rig.spine && /spine2|chest|upper.*body|torso|上半身|胸|spine/i.test(s)) rig.spine = captureJoint(b, model);
      else if (L && !rig.forearmL && /forearm|lower.*arm|elbow|ひじ|肘|前臂/i.test(s)) rig.forearmL = captureJoint(b, model);
      else if (R && !rig.forearmR && /forearm|lower.*arm|elbow|ひじ|肘|前臂/i.test(s)) rig.forearmR = captureJoint(b, model);
      else if (L && !rig.armL && /upper.*arm|arm|shoulder|腕|肩|臂/i.test(s) && !/forearm|lower|hand|finger/i.test(s)) rig.armL = captureJoint(b, model);
      else if (R && !rig.armR && /upper.*arm|arm|shoulder|腕|肩|臂/i.test(s) && !/forearm|lower|hand|finger/i.test(s)) rig.armR = captureJoint(b, model);
      else if (L && !rig.shinL && /shin|calf|lower.*leg|knee|ひざ|膝|小腿/i.test(s)) rig.shinL = captureJoint(b, model);
      else if (R && !rig.shinR && /shin|calf|lower.*leg|knee|ひざ|膝|小腿/i.test(s)) rig.shinR = captureJoint(b, model);
      else if (L && !rig.thighL && /thigh|upper.*leg|leg|足|脚|大腿/i.test(s) && !/lower|shin|calf|foot|toe/i.test(s)) rig.thighL = captureJoint(b, model);
      else if (R && !rig.thighR && /thigh|upper.*leg|leg|足|脚|大腿/i.test(s) && !/lower|shin|calf|foot|toe/i.test(s)) rig.thighR = captureJoint(b, model);
      else if (L && !rig.wingL && /wing|binder|thruster|funnel|翼/i.test(s)) rig.wingL = captureJoint(b, model);
      else if (R && !rig.wingR && /wing|binder|thruster|funnel|翼/i.test(s)) rig.wingR = captureJoint(b, model);
    }

    // 2. Spatial 3D fallback for any missing slots (handles numeric/unnamed bones!)
    const bonePts = bones.map((b) => {
      const p = getNodeModelPos(b, model);
      return {
        b,
        nx: p.x / Math.max(size.x * 0.5, 0.001), // -1..+1
        ny: (p.y - min.y) / Math.max(size.y, 0.001), // 0..1
        nz: p.z / Math.max(size.z * 0.5, 0.001),
      };
    });

    const pickClosest = (filterFn, targetX, targetY) => {
      let best = null;
      let bestD = Infinity;
      for (const item of bonePts) {
        if (!filterFn(item)) continue;
        const d = Math.hypot((item.nx - targetX) * 1.4, item.ny - targetY);
        if (d < bestD) {
          bestD = d;
          best = item.b;
        }
      }
      return best ? captureJoint(best, model) : null;
    };

    if (!rig.armL) rig.armL = pickClosest((p) => p.nx > 0.14 && p.nx < 0.58 && p.ny > 0.64 && p.ny < 0.86, 0.3, 0.76);
    if (!rig.armR) rig.armR = pickClosest((p) => p.nx < -0.14 && p.nx > -0.58 && p.ny > 0.64 && p.ny < 0.86, -0.3, 0.76);
    if (!rig.forearmL && rig.armL) {
      const child = rig.armL.node.children.find((c) => c.isBone);
      if (child) rig.forearmL = captureJoint(child, model);
    }
    if (!rig.forearmR && rig.armR) {
      const child = rig.armR.node.children.find((c) => c.isBone);
      if (child) rig.forearmR = captureJoint(child, model);
    }
    if (!rig.thighL) rig.thighL = pickClosest((p) => p.nx > 0.05 && p.nx < 0.35 && p.ny > 0.38 && p.ny < 0.58, 0.16, 0.48);
    if (!rig.thighR) rig.thighR = pickClosest((p) => p.nx < -0.05 && p.nx > -0.35 && p.ny > 0.38 && p.ny < 0.58, -0.16, 0.48);
    if (!rig.shinL && rig.thighL) {
      const child = rig.thighL.node.children.find((c) => c.isBone);
      if (child) rig.shinL = captureJoint(child, model);
    }
    if (!rig.shinR && rig.thighR) {
      const child = rig.thighR.node.children.find((c) => c.isBone);
      if (child) rig.shinR = captureJoint(child, model);
    }
    if (!rig.spine) rig.spine = pickClosest((p) => Math.abs(p.nx) < 0.12 && p.ny > 0.5 && p.ny < 0.72, 0, 0.6);
    if (!rig.head) rig.head = pickClosest((p) => Math.abs(p.nx) < 0.12 && p.ny > 0.8 && p.ny < 0.96, 0, 0.87);

    rig.count = Object.entries(rig).filter(([k, v]) => k !== 'mode' && k !== 'count' && v).length;
    console.info('[GLB AutoRig] Skeleton mode:', rig.count, 'joints mapped', {
      armL: rig.armL?.node.name,
      armR: rig.armR?.node.name,
      thighL: rig.thighL?.node.name,
      thighR: rig.thighR?.node.name,
      spine: rig.spine?.node.name,
    });
    return rig;
  }

  // --- CASE B: NO BONES -> SPATIAL MULTI-MESH AUTO-PIVOTING ---
  // Common on Sketchfab: static Gundam made of 20-200 separate Mesh parts!
  if (meshes.length >= 6) {
    const invModelMat = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const groups = {
      armL: [],
      armR: [],
      thighL: [],
      thighR: [],
      wingL: [],
      wingR: [],
    };

    for (const m of meshes) {
      if (m.isSkinnedMesh) continue;
      const mb = new THREE.Box3().setFromObject(m);
      const mc = mb.getCenter(new THREE.Vector3()).applyMatrix4(invModelMat);
      const mSize = mb.getSize(new THREE.Vector3());
      // Skip huge merged torso/body meshes
      if (mSize.y > size.y * 0.62 && mSize.x > size.x * 0.55) continue;

      const nx = mc.x / Math.max(size.x * 0.5, 0.001);
      const ny = (mc.y - min.y) / Math.max(size.y, 0.001);
      const nz = mc.z / Math.max(size.z * 0.5, 0.001);

      // Classify meshes by 3D region (in standard +Z-facing GLB, +X is character's left, -Z is back)
      if (ny > 0.52 && ny < 0.92 && nz < -0.22 && Math.abs(nx) > 0.12) {
        if (nx > 0) groups.wingL.push(m);
        else groups.wingR.push(m);
      } else if (ny > 0.44 && ny < 0.86 && Math.abs(nx) > 0.34) {
        if (nx > 0) groups.armL.push(m);
        else groups.armR.push(m);
      } else if (ny < 0.46 && Math.abs(nx) > 0.06) {
        if (nx > 0) groups.thighL.push(m);
        else groups.thighR.push(m);
      }
    }

    const createPivot = (list, pivotLocalPos) => {
      if (!list.length) return null;
      const piv = new THREE.Group();
      piv.position.copy(pivotLocalPos);
      model.add(piv);
      model.updateMatrixWorld(true);
      for (const m of list) {
        piv.attach(m);
      }
      return captureJoint(piv, model);
    };

    const yShoulder = min.y + size.y * 0.76;
    const yHip = min.y + size.y * 0.47;
    const xShoulder = size.x * 0.2;
    const xHip = size.x * 0.11;

    rig.armL = createPivot(groups.armL, new THREE.Vector3(xShoulder, yShoulder, 0));
    rig.armR = createPivot(groups.armR, new THREE.Vector3(-xShoulder, yShoulder, 0));
    rig.thighL = createPivot(groups.thighL, new THREE.Vector3(xHip, yHip, 0));
    rig.thighR = createPivot(groups.thighR, new THREE.Vector3(-xHip, yHip, 0));
    rig.wingL = createPivot(groups.wingL, new THREE.Vector3(xShoulder * 0.7, yShoulder, -size.z * 0.18));
    rig.wingR = createPivot(groups.wingR, new THREE.Vector3(-xShoulder * 0.7, yShoulder, -size.z * 0.18));

    rig.count = Object.entries(rig).filter(([k, v]) => k !== 'mode' && k !== 'count' && v).length;
    if (rig.count > 0) {
      rig.mode = 'meshes';
      console.info('[GLB AutoRig] Spatial multi-mesh mode:', rig.count, 'limb pivots created from', meshes.length, 'meshes');
    }
  }

  return rig;
}

/**
 * Applies a rotation around MODEL-SPACE axes (rx around +X, ry around +Y, rz around +Z)
 * converted cleanly into the joint's parent space so poses are always anatomically accurate.
 */
function rotateJointModelSpace(joint, rx, ry, rz) {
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

  // Pre-multiply in parent space around the rest orientation
  joint.node.quaternion.copy(_qTotal).multiply(joint.rest);
}

/**
 * Updates the auto-rigged GLB robot every frame with dynamic Gundam flight posing!
 * Model space convention (standard GLTF facing +Z):
 *   +X = Character Left, +Y = Up, +Z = Front.
 */
export function updateGLBRig(
  rig,
  time,
  speedRatio,
  boost,
  landed,
  walkPhase = 0,
  walkSpeed = 0,
  landAmt = 0,
  inJump = false,
  takeoffAmt = 0,
  attack = null,
  dt = 0.016,
  onPackEvent = null,
  heightAboveGround = 0
) {
  if (!rig || rig.count === 0) return;

  // --- OOTORI STRIKER PACK AUTO-DETACH (ON LAND) & SWOOP-DOCK (WHEN HIGH >= 9m OR FLYING) ---
  if (rig.packRoot && rig.packRestPos) {
    const wantDetached = landed && heightAboveGround < 9.0;
    const prev = rig.packDetach;
    const rate = wantDetached ? 0.85 : 1.75; // Smooth dramatic fly-away (~1.15s), fast heroic swoop-dock (~0.57s)
    rig.packDetach = THREE.MathUtils.clamp(
      rig.packDetach + (wantDetached ? 1 : -1) * dt * rate,
      0,
      1
    );

    // Fire audio/VFX events on unlatch & lock-in!
    if (prev <= 0.02 && rig.packDetach > 0.02 && wantDetached) {
      rig.packDockedNotified = false;
      onPackEvent?.('detach');
    } else if (!wantDetached && rig.packDetach <= 0.03 && !rig.packDockedNotified) {
      rig.packDockedNotified = true;
      onPackEvent?.('dock');
    }

    const d = rig.packDetach;
    const pNode = rig.packRoot.node;
    if (d <= 0.001) {
      pNode.position.copy(rig.packRestPos);
      pNode.quaternion.copy(rig.packRoot.rest);
      pNode.scale.setScalar(1);
    } else {
      const easeOut = d * d;
      // In _rootJoint space: +Y is BACKWARD behind Gundam, +Z is UPWARD into sky, +X is slight bank
      const backDist = 0.35 * Math.min(1, d * 4) + 15.5 * easeOut;
      const upDist = 11.5 * easeOut;
      const sideArc = Math.sin(d * Math.PI * 0.85) * 2.4;
      pNode.position.set(
        rig.packRestPos.x + sideArc,
        rig.packRestPos.y + backDist,
        rig.packRestPos.z + upDist
      );
      // Pitch nose up when climbing away, or dive-align when swooping in from behind!
      const pitchAngle = wantDetached ? -0.45 * Math.min(1, d * 2) : 0.32 * d;
      const bankAngle = sideArc * 0.14;
      rotateJointModelSpace(rig.packRoot, pitchAngle, 0, bankAngle);

      // Smoothly shrink into distant clouds once far away so it disappears cleanly while on foot
      const sc = d > 0.82 ? Math.max(0.0001, 1 - (d - 0.82) / 0.18) : 1;
      pNode.scale.setScalar(sc);
    }
  }

  const breath = Math.sin(time * 2.5) * 0.045;
  const armBase = rig.armRestDrop || 0;
  const bendForearm = (joint, bend, twist, isLeft) => {
    if (!joint) return;
    if (rig.elbowAxis === 'y') {
      rotateJointModelSpace(joint, 0, isLeft ? -bend : bend, 0);
    } else {
      rotateJointModelSpace(joint, -bend, twist, 0);
    }
  };
  const setWings = (sweep, flare, midSweep, midFlare, isGrounded = false) => {
    if (rig.stowedWingsUp && isGrounded) {
      // While detaching & flying away as an unmanned jet drone, spread all 4 X-wings wide!
      const droneAmt = rig.packRoot ? Math.min(1, rig.packDetach * 2.5) : 0;
      const upL = THREE.MathUtils.lerp(0.68 + flare * 0.22, 0.18, droneAmt);
      const lowL = THREE.MathUtils.lerp(-0.58 - flare * 0.15, -0.12, droneAmt);
      rotateJointModelSpace(rig.wingL, 0, sweep * 0.4 + 0.35 * droneAmt, upL);
      rotateJointModelSpace(rig.wingR, 0, -sweep * 0.4 - 0.35 * droneAmt, -upL);
      rotateJointModelSpace(rig.wingLowL, 0, sweep * 0.35 + 0.3 * droneAmt, lowL);
      rotateJointModelSpace(rig.wingLowR, 0, -sweep * 0.35 - 0.3 * droneAmt, -lowL);
    } else if (rig.foldWingsCloseOnGround && isGrounded) {
      // Extreme Gundam grounded: fold both wings close behind back leaving ~50° gap (~65° sweep each = 1.13 rad)!
      const closeSweep = 1.13 + (sweep - 0.06) * 0.18;
      const closeFlare = -0.06 + flare * 0.12;
      rotateJointModelSpace(rig.wingL, 0, closeSweep, closeFlare);
      rotateJointModelSpace(rig.wingR, 0, -closeSweep, -closeFlare);
      rotateJointModelSpace(rig.wingMidL, 0, 0.14, 0);
      rotateJointModelSpace(rig.wingMidR, 0, -0.14, 0);
    } else {
      rotateJointModelSpace(rig.wingL, 0, sweep, flare);
      rotateJointModelSpace(rig.wingR, 0, -sweep, -flare);
      rotateJointModelSpace(rig.wingMidL, 0, midSweep, midFlare);
      rotateJointModelSpace(rig.wingMidR, 0, -midSweep, -midFlare);
      rotateJointModelSpace(rig.wingLowL, 0, sweep * 0.9, -flare * 0.35);
      rotateJointModelSpace(rig.wingLowR, 0, -sweep * 0.9, flare * 0.35);
    }

    // Spread the 2 lower rear booms slightly outward in a clean V-angle!
    if (rig.boomL || rig.boomR) {
      const boomSpread = isGrounded ? 0.26 : 0.3;
      rotateJointModelSpace(rig.boomL, 0.06, 0, boomSpread);
      rotateJointModelSpace(rig.boomR, 0.06, 0, -boomSpread);
    }
    if (rig.cannonL || rig.cannonR) {
      rotateJointModelSpace(rig.cannonL, 0, 0, 0);
      rotateJointModelSpace(rig.cannonR, 0, 0, 0);
    }
  };

  const setWaistSkirts = (hipL, hipR, spreadL, spreadR, flutter = 0) => {
    // Front skirts lift cleanly upward (-X) whenever the corresponding thigh swings forward (hip < 0)!
    const frontL = Math.min(0, hipL) * 0.92 - 0.08 - Math.abs(flutter);
    const frontR = Math.min(0, hipR) * 0.92 - 0.08 - Math.abs(flutter);
    rotateJointModelSpace(rig.skirtFrontL, frontL, 0, spreadL * 0.35);
    rotateJointModelSpace(rig.skirtFrontR, frontR, 0, -spreadR * 0.35);

    // Side skirts flare outward (+Z left / -Z right) with leg spread & slight step/wind sway
    rotateJointModelSpace(rig.skirtSideL, hipL * 0.18, 0, spreadL * 0.95 + 0.1 + flutter);
    rotateJointModelSpace(rig.skirtSideR, hipR * 0.18, 0, -spreadR * 0.95 - 0.1 - flutter);

    // Rear skirts push smoothly back (+X) whenever legs trail backward (hip > 0)
    const backL = Math.max(0, hipL) * 0.8 + 0.08;
    const backR = Math.max(0, hipR) * 0.8 + 0.08;
    rotateJointModelSpace(rig.skirtBackL, backL, 0, spreadL * 0.25);
    rotateJointModelSpace(rig.skirtBackR, backR, 0, -spreadR * 0.25);
  };

  // =========================================================================
  // 1. GROUNDED MODE: Jump Pose / Touchdown Crouch / Standing Idle / Heavy Walk
  // =========================================================================
  if (landed) {
    // Mid-air grounded jump pose (Jump 1 & Jump 2 before triple-jump takeoff!)
    if (inJump) {
      rotateJointModelSpace(rig.thighL, -0.58, 0.14, 0.24);
      rotateJointModelSpace(rig.thighR, -0.22, -0.14, -0.24);
      rotateJointModelSpace(rig.shinL, 1.12, 0, 0);
      rotateJointModelSpace(rig.shinR, 0.68, 0, 0);
      rotateJointModelSpace(rig.ankleL, 0.42, 0, 0);
      rotateJointModelSpace(rig.ankleR, 0.42, 0, 0);
      setWaistSkirts(-0.58, -0.22, 0.24, 0.24, 0.05);

      rotateJointModelSpace(rig.shoulderL, -0.06, 0, 0.12);
      rotateJointModelSpace(rig.shoulderR, -0.06, 0, -0.12);
      rotateJointModelSpace(rig.armL, -0.34, 0.14, armBase + 0.44);
      rotateJointModelSpace(rig.armR, 0.24, -0.14, -armBase - 0.44);
      bendForearm(rig.forearmL, 0.78, 0.12, true);
      bendForearm(rig.forearmR, 0.58, -0.12, false);
      rotateJointModelSpace(rig.wristL, -0.14, 0.1, -0.08);
      rotateJointModelSpace(rig.wristR, -0.14, -0.1, 0.08);
      for (const f of rig.fingersL) rotateJointModelSpace(f, 0, 0, -0.68);
      for (const f of rig.fingersR) rotateJointModelSpace(f, 0, 0, 0.68);

      rotateJointModelSpace(rig.spine, 0.14, 0, 0);
      rotateJointModelSpace(rig.chest, 0.08, 0, 0);
      rotateJointModelSpace(rig.head, -0.16, 0, 0);

      // Wings flare halfway open on jump!
      setWings(0.18, 0.24, 0.06, 0.12, false);
      return;
    }

    const w = Math.min(1, Math.max(0, walkSpeed));
    const ld = Math.min(1, Math.max(0, landAmt)); // 1 on touchdown -> smoothly decays to 0
    const s = Math.sin(walkPhase);
    const c = Math.cos(walkPhase);
    // Sharper mechanical knee-lift curve for heavy Mobile Suit stomp feel
    const liftL = Math.pow(Math.max(0, c), 0.72);
    const liftR = Math.pow(Math.max(0, -c), 0.72);

    // Wide, powerful Gundam leg stance + deep shock-absorbing crouch on touchdown!
    const legSpread = 0.24 - 0.03 * w + 0.1 * ld;
    const hipL = -0.78 * w * s - 0.68 * ld;
    const hipR = 0.78 * w * s - 0.68 * ld;
    const kneeL = liftL * 1.22 * w + 0.12 + 1.28 * ld;
    const kneeR = liftR * 1.22 * w + 0.12 + 1.28 * ld;
    const ankL = -0.26 * w * s + liftL * 0.22 * w - 0.35 * ld;
    const ankR = 0.26 * w * s + liftR * 0.22 * w - 0.35 * ld;

    rotateJointModelSpace(rig.thighL, hipL, 0.15, legSpread);
    rotateJointModelSpace(rig.thighR, hipR, -0.15, -legSpread);
    rotateJointModelSpace(rig.shinL, kneeL, 0, 0);
    rotateJointModelSpace(rig.shinR, kneeR, 0, 0);
    rotateJointModelSpace(rig.ankleL, ankL, 0, -0.06);
    rotateJointModelSpace(rig.ankleR, ankR, 0, 0.06);
    setWaistSkirts(hipL, hipR, legSpread, legSpread, Math.abs(s) * 0.04 * w);

    // Broad combat shoulders with subtle athletic follow-through
    const stompRecoil = Math.abs(s) * 0.04 * w;
    rotateJointModelSpace(rig.shoulderL, 0.05 * w + 0.14 * ld, -0.06 * w * s, 0.06 + stompRecoil + 0.08 * ld);
    rotateJointModelSpace(rig.shoulderR, 0.05 * w + 0.14 * ld, -0.06 * w * s, -0.06 - stompRecoil - 0.08 * ld);

    // NATURAL GUNDAM RUNNING ARM ARC (arms tucked neatly closer to torso!)
    const armOut = 0.22 * (1 - w) + 0.18 * w + 0.18 * ld;
    const armSwingL = 0.62 * w * s + 0.24 * ld;
    const armSwingR = -0.62 * w * s + 0.24 * ld;
    const armYawL = (0.06 + Math.max(0, -s) * 0.16) * w;
    const armYawR = -(0.06 + Math.max(0, s) * 0.16) * w;
    rotateJointModelSpace(rig.armL, armSwingL, armYawL, armBase + armOut + breath * 0.35);
    rotateJointModelSpace(rig.armR, armSwingR, armYawR, -armBase - armOut - breath * 0.35);

    // NATURAL RUNNING ELBOW PUMP + braced elbows on landing
    const elbowL = 0.28 + (0.68 + Math.max(0, -s) * 0.44) * w + 0.45 * ld;
    const elbowR = 0.28 + (0.68 + Math.max(0, s) * 0.44) * w + 0.45 * ld;
    bendForearm(rig.forearmL, elbowL, 0.14 * w, true);
    bendForearm(rig.forearmR, elbowR, -0.14 * w, false);

    // Keep wrists clean & neutral (natural alignment with forearms during walking!)
    const lagS = Math.sin(walkPhase - 0.45);
    rotateJointModelSpace(rig.wristL, 0.05 * w * lagS, 0, 0);
    rotateJointModelSpace(rig.wristR, -0.05 * w * lagS, 0, 0);

    const fistCurl = 0.42 + 0.34 * w + 0.25 * ld;
    for (const f of rig.fingersL) rotateJointModelSpace(f, 0, 0, -fistCurl);
    for (const f of rig.fingersR) rotateJointModelSpace(f, 0, 0, fistCurl);

    // Aggressive forward combat torso lean + deep impact lean on touchdown
    rotateJointModelSpace(rig.spine, 0.18 * w + 0.3 * ld + breath * 0.25, -0.16 * w * s, 0);
    rotateJointModelSpace(rig.chest, 0.09 * w + 0.14 * ld, -0.08 * w * s, 0);
    rotateJointModelSpace(rig.head, -0.2 * w - 0.32 * ld, 0.14 * w * s, 0);

    // WINGS: Wide flare on standing & landing air-brake -> tuck backward while walking
    const idleAmt = 1 - w;
    const wingSweep = 0.06 * idleAmt + 0.44 * w - 0.08 * ld;
    const wingFlare = 0.24 * idleAmt - 0.14 * w + 0.26 * ld + Math.abs(s) * 0.04 * w + breath * 0.5 * idleAmt;
    const wingMid = -0.08 * idleAmt + 0.22 * w - 0.12 * ld;
    setWings(wingSweep, wingFlare, wingMid, 0.08 * idleAmt - 0.08 * w, true);

    if (attack && attack.active) {
      applyMeleeComboOverlay(rig, attack, armBase, true, w);
    }
    return;
  }

  // =========================================================================
  // 2. AIRBORNE MODE: Takeoff Launch Surge -> Heroic Hover -> Supersonic Jet-Strike
  // =========================================================================
  const tk = Math.min(1, Math.max(0, takeoffAmt)); // 1 at launch peak -> 0 as it blends into flight
  const hoverAmt = Math.max(0, 1 - speedRatio * 1.15);
  const cruiseAmt = Math.min(1, speedRatio * 1.1);
  const sway = Math.cos(time * 1.8) * 0.04;
  const windFlutter = Math.sin(time * 9.5) * 0.02 * (cruiseAmt + boost * 0.8);

  // Broad heroic shoulders (flare open on takeoff launch!)
  rotateJointModelSpace(rig.shoulderL, 0.06 * cruiseAmt - 0.12 * tk, -0.08 * cruiseAmt, 0.08 + 0.12 * tk);
  rotateJointModelSpace(rig.shoulderR, 0.06 * cruiseAmt - 0.12 * tk, 0.08 * cruiseAmt, -0.08 - 0.12 * tk);

  // ARMS: Burst wide & back dramatically on takeoff -> settle into Hover/Cruise!
  const armOutL = 0.42 * hoverAmt + 0.36 * cruiseAmt + 0.26 * tk;
  const armOutR = 0.46 * hoverAmt + 0.36 * cruiseAmt + 0.26 * tk;
  const armL_Pitch = -0.18 * hoverAmt + (0.56 + boost * 0.18) * cruiseAmt + 0.42 * tk + windFlutter;
  const armR_Pitch = 0.22 * hoverAmt + (0.62 + boost * 0.18) * cruiseAmt + 0.42 * tk - windFlutter;

  rotateJointModelSpace(rig.armL, armL_Pitch, 0.12 * hoverAmt, armBase + armOutL + breath);
  rotateJointModelSpace(rig.armR, armR_Pitch, -0.12 * hoverAmt, -armBase - armOutR - breath);

  // FOREARMS & WRISTS: Clean forward bend + natural poised fists in flight
  const elbowL = 0.54 * hoverAmt + (0.34 + boost * 0.1) * cruiseAmt + 0.24 * tk;
  const elbowR = 0.4 * hoverAmt + (0.34 + boost * 0.1) * cruiseAmt + 0.24 * tk;
  bendForearm(rig.forearmL, elbowL, 0.12 * hoverAmt, true);
  bendForearm(rig.forearmR, elbowR, -0.12 * hoverAmt, false);
  rotateJointModelSpace(rig.wristL, -0.12 * hoverAmt + 0.15 * cruiseAmt, 0.1, -0.08);
  rotateJointModelSpace(rig.wristR, -0.12 * hoverAmt + 0.15 * cruiseAmt, -0.1, 0.08);
  for (const f of rig.fingersL) rotateJointModelSpace(f, 0, 0, -0.58 - 0.2 * tk);
  for (const f of rig.fingersR) rotateJointModelSpace(f, 0, 0, 0.58 + 0.2 * tk);

  // LEGS: Wide real-life Gunpla / EXVS aerial stance (streamlined launch tuck on takeoff!)
  const flySpreadL = 0.26 * hoverAmt + 0.2 * cruiseAmt;
  const flySpreadR = 0.24 * hoverAmt + 0.2 * cruiseAmt;
  const hipL = -0.48 * hoverAmt + (0.26 + boost * 0.1) * cruiseAmt - 0.18 * tk + sway;
  const hipR = 0.18 * hoverAmt + (0.4 + boost * 0.1) * cruiseAmt + 0.24 * tk - sway;
  const kneeL = 0.96 * hoverAmt + 0.32 * cruiseAmt + 0.32 * tk;
  const kneeR = 0.34 * hoverAmt + 0.14 * cruiseAmt + 0.12 * tk;
  const ankL = 0.5 * hoverAmt + 0.64 * cruiseAmt + 0.25 * tk;
  const ankR = 0.42 * hoverAmt + 0.64 * cruiseAmt + 0.25 * tk;

  rotateJointModelSpace(rig.thighL, hipL, 0.16 * hoverAmt + 0.08 * cruiseAmt, flySpreadL);
  rotateJointModelSpace(rig.thighR, hipR, -0.16 * hoverAmt - 0.08 * cruiseAmt, -flySpreadR);
  rotateJointModelSpace(rig.shinL, kneeL, 0, 0);
  rotateJointModelSpace(rig.shinR, kneeR, 0, 0);
  rotateJointModelSpace(rig.ankleL, ankL, 0, 0);
  rotateJointModelSpace(rig.ankleR, ankR, 0, 0);
  setWaistSkirts(hipL, hipR, flySpreadL, flySpreadR, windFlutter * 1.5);

  // SPINE, CHEST & HEAD: Heroic skyward arch on takeoff launch!
  rotateJointModelSpace(rig.spine, 0.06 * hoverAmt + 0.16 * cruiseAmt - 0.22 * tk + breath * 0.5, 0.06 * hoverAmt, 0);
  rotateJointModelSpace(rig.chest, 0.05 * cruiseAmt + boost * 0.06 - 0.12 * tk, -0.06 * hoverAmt, 0);
  rotateJointModelSpace(rig.head, -0.14 * hoverAmt - (0.52 + boost * 0.12) * cruiseAmt - 0.22 * tk, 0, 0);

  // TWIN / QUAD WINGS: Dramatic WIDE BURST OPEN on takeoff -> sharp backward delta-sweep at speed!
  const wingSweep = Math.max(-0.08, 0.1 * hoverAmt + (0.62 + boost * 0.24) * cruiseAmt - 0.22 * tk);
  const wingFlare = 0.18 * hoverAmt - 0.12 * cruiseAmt + 0.44 * tk + breath;
  setWings(wingSweep, wingFlare, 0.22 * cruiseAmt + 0.15 * boost - 0.18 * tk, 0.12 * hoverAmt + 0.22 * tk);

  if (attack && attack.active) {
    applyMeleeComboOverlay(rig, attack, armBase, false, 0);
  }
}

const _qTarget = new THREE.Quaternion();

/**
 * Smoothly slerps a joint from its current pose (idle/walk/fly) toward a target model-space pose.
 * Eliminates all snapping/popping when entering or exiting combat animations!
 */
function blendJointModelSpace(joint, rx, ry, rz, alpha) {
  if (!joint || alpha <= 1e-4) return;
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
  joint.node.quaternion.slerp(_qTarget, Math.min(1, Math.max(0, alpha)));
}

function smoothstep01(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * Silky-smooth 3-Hit Gundam Punch Combo Overlay (Left-Click):
 *  - Uses smoothstep enter/exit slerp blending so there is ZERO snapping/popping.
 *  - Wings, cannons, and rear booms follow with natural delayed inertia (~0.08 phase lag).
 */
function applyMeleeComboOverlay(rig, attack, armBase, isGrounded = false, walkSpeed = 0) {
  const p = attack.progress; // 0 -> 1

  // Smooth enter (0..0.14) and smooth exit (0.72..1.0) blend envelope
  const enter = smoothstep01(p / 0.14);
  const exit = 1 - smoothstep01((p - 0.72) / 0.28);
  const blend = enter * exit;
  if (blend <= 0.001) return;

  // Upper/Lower body layering: keep running legs 100% intact while running & punching!
  const legBlend = isGrounded ? blend * Math.max(0, 1 - walkSpeed * 1.8) : blend;

  // Primary strike curve: smooth coil (0..0.24) -> crisp acceleration (0.24..0.52) -> soft settle
  const wind = p < 0.24 ? smoothstep01(p / 0.24) : 1 - smoothstep01((p - 0.24) / 0.16);
  const strike = p < 0.2 ? 0 : p < 0.52 ? smoothstep01((p - 0.2) / 0.24) : 1 - smoothstep01((p - 0.52) / 0.48);

  // Secondary delayed inertia for wings, cannons & booms (natural organic follow-through!)
  const pLag = Math.max(0, p - 0.08);
  const lagStrike = pLag < 0.2 ? 0 : pLag < 0.54 ? smoothstep01((pLag - 0.2) / 0.26) : 1 - smoothstep01((pLag - 0.54) / 0.46);
  const gearBlend = smoothstep01(pLag / 0.16) * (1 - smoothstep01((p - 0.76) / 0.24));

  // Keep Extreme Gundam's grounded folded wings anchored around 1.13 rad (no wild 80° flinging!)
  const baseWingSweep = rig.foldWingsCloseOnGround && isGrounded ? 1.13 : 0;
  const wingRecoilScale = rig.foldWingsCloseOnGround && isGrounded ? 0.26 : 0.72;
  const blendAttackWings = (sweepL, flareL, sweepR, flareR, midL, midR) => {
    blendJointModelSpace(rig.wingL, 0, baseWingSweep + sweepL * wingRecoilScale, flareL * wingRecoilScale, gearBlend);
    blendJointModelSpace(rig.wingR, 0, -baseWingSweep + sweepR * wingRecoilScale, flareR * wingRecoilScale, gearBlend);
    blendJointModelSpace(rig.wingMidL, 0, (rig.foldWingsCloseOnGround && isGrounded ? 0.14 : 0) + midL * wingRecoilScale, 0, gearBlend);
    blendJointModelSpace(rig.wingMidR, 0, (rig.foldWingsCloseOnGround && isGrounded ? -0.14 : 0) + midR * wingRecoilScale, 0, gearBlend);
  };

  const blendForearm = (joint, bend, isLeft) => {
    if (!joint) return;
    if (rig.elbowAxis === 'y') blendJointModelSpace(joint, 0, isLeft ? -bend : bend, 0, blend);
    else blendJointModelSpace(joint, -bend, 0, 0, blend);
  };

  if (attack.combo === 1) {
    // === PUNCH 1: RIGHT STRAIGHT POWER PUNCH ===
    const twist = -0.32 * wind + 0.52 * strike;
    blendJointModelSpace(rig.spine, 0.18 * strike, twist, 0, blend);
    blendJointModelSpace(rig.chest, 0.1 * strike, twist * 0.6, 0, blend);
    blendJointModelSpace(rig.head, -0.12 * strike, -twist * 0.85, 0, blend);

    blendJointModelSpace(rig.shoulderR, -0.26 * strike + 0.16 * wind, 0.22 * strike, -0.05, blend);
    blendJointModelSpace(rig.armR, 0.48 * wind - 1.48 * strike, 0.14 * strike, -armBase - 0.16, blend);
    blendForearm(rig.forearmR, 1.25 * wind + 0.14 * strike, false);

    blendJointModelSpace(rig.armL, -0.52 * strike, 0.28 * strike, armBase + 0.22, blend);
    blendForearm(rig.forearmL, 1.28 * strike + 0.35 * wind, true);

    // Synchronized combat footwork (blends out smoothly when running so running legs stay intact!)
    blendJointModelSpace(rig.thighL, -0.44 * strike - 0.12 * wind, 0.16, 0.24, legBlend);
    blendJointModelSpace(rig.shinL, 0.52 * strike + 0.24 * wind, 0, 0, legBlend);
    blendJointModelSpace(rig.thighR, 0.36 * strike - 0.08 * wind, -0.22 * strike - 0.12, -0.24, legBlend);
    blendJointModelSpace(rig.shinR, 0.24 * strike + 0.26 * wind, 0, 0, legBlend);

    // Delayed organic wing & gear reaction (anchored to current wing base!)
    blendAttackWings(
      0.16 * wind + 0.24 * lagStrike,
      0.18 * lagStrike,
      0.14 * wind - 0.16 * lagStrike,
      -0.22 * lagStrike,
      0.14 * lagStrike,
      -0.14 * lagStrike
    );
    blendJointModelSpace(rig.wingLowR, 0, 0.14 * lagStrike, 0.2 * lagStrike, gearBlend);
    blendJointModelSpace(rig.wingLowL, 0, 0.24 * lagStrike, -0.18 * lagStrike, gearBlend);
    blendJointModelSpace(rig.boomL, 0.22 * lagStrike, 0, 0.32 + 0.1 * lagStrike, gearBlend);
    blendJointModelSpace(rig.boomR, 0.26 * lagStrike, 0, -0.32 - 0.12 * lagStrike, gearBlend);
    blendJointModelSpace(rig.cannonR, -0.2 * lagStrike, 0.12 * lagStrike, -0.08 * lagStrike, gearBlend);
    blendJointModelSpace(rig.cannonL, 0.08 * lagStrike, 0, 0.06 * lagStrike, gearBlend);
  } else if (attack.combo === 2) {
    // === PUNCH 2: LEFT RISING UPPERCUT ===
    const twist = 0.38 * wind - 0.56 * strike;
    blendJointModelSpace(rig.spine, 0.28 * wind - 0.16 * strike, twist, 0.06 * strike, blend);
    blendJointModelSpace(rig.chest, 0.14 * wind - 0.1 * strike, twist * 0.58, 0, blend);
    blendJointModelSpace(rig.head, -0.14 * wind + 0.05 * strike, -twist * 0.82, 0, blend);

    blendJointModelSpace(rig.shoulderL, -0.22 * strike, -0.18 * strike, 0.14 * strike, blend);
    blendJointModelSpace(rig.armL, 0.32 * wind - 2.08 * strike, -0.18 * strike, armBase + 0.2, blend);
    blendForearm(rig.forearmL, 1.35 * wind + 0.78 * strike, true);

    blendJointModelSpace(rig.armR, 0.48 * strike, -0.14, -armBase - 0.24, blend);
    blendForearm(rig.forearmR, 0.85, false);

    // Synchronized crouch -> rising uppercut leg extension (only when standing/flying)
    blendJointModelSpace(rig.thighL, -0.4 * wind + 0.3 * strike, 0.2 * strike + 0.12, 0.24, legBlend);
    blendJointModelSpace(rig.shinL, 0.82 * wind + 0.16 * strike, 0, 0, legBlend);
    blendJointModelSpace(rig.thighR, -0.38 * wind - 0.4 * strike, -0.16, -0.24, legBlend);
    blendJointModelSpace(rig.shinR, 0.78 * wind + 0.36 * strike, 0, 0, legBlend);

    // Delayed skyward wing pulse (anchored to current wing base!)
    const upFlare = -0.14 * wind + 0.36 * lagStrike;
    blendAttackWings(
      0.18 * wind - 0.12 * lagStrike,
      upFlare,
      -0.18 * wind + 0.12 * lagStrike,
      -upFlare,
      -0.12 * lagStrike,
      0.12 * lagStrike
    );
    blendJointModelSpace(rig.wingLowL, 0, 0.18 * wind, -0.28 * lagStrike, gearBlend);
    blendJointModelSpace(rig.wingLowR, 0, -0.18 * wind, 0.28 * lagStrike, gearBlend);
    blendJointModelSpace(rig.boomL, 0.36 * lagStrike - 0.1 * wind, 0, 0.36, gearBlend);
    blendJointModelSpace(rig.boomR, 0.36 * lagStrike - 0.1 * wind, 0, -0.36, gearBlend);
    blendJointModelSpace(rig.cannonL, -0.26 * lagStrike, 0, 0.12 * lagStrike, gearBlend);
    blendJointModelSpace(rig.cannonR, -0.18 * lagStrike, 0, -0.08 * lagStrike, gearBlend);
  } else {
    // === PUNCH 3: HEAVY RIGHT ROUNDHOUSE HOOK FINISHER ===
    const twist = -0.54 * wind + 0.74 * strike;
    blendJointModelSpace(rig.spine, 0.24 * strike, twist, -0.1 * strike, blend);
    blendJointModelSpace(rig.chest, 0.14 * strike, twist * 0.65, 0, blend);
    blendJointModelSpace(rig.head, -0.18 * strike, -twist * 0.88, 0, blend);

    blendJointModelSpace(rig.shoulderR, -0.28 * strike, 0.34 * strike, -0.1, blend);
    blendJointModelSpace(
      rig.armR,
      0.38 * wind - 1.4 * strike,
      -0.55 * wind + 0.88 * strike,
      -armBase - (0.45 * wind + 0.24 * strike),
      blend
    );
    blendForearm(rig.forearmR, 0.5 * wind + 0.88 * strike, false);

    blendJointModelSpace(rig.armL, 0.62 * strike, -0.28 * strike, armBase + 0.36, blend);
    blendForearm(rig.forearmL, 0.78, true);

    // Wide martial-arts finisher stance (only when standing/flying)
    blendJointModelSpace(rig.thighL, -0.56 * strike - 0.18 * wind, 0.2, 0.3, legBlend);
    blendJointModelSpace(rig.shinL, 0.74 * strike + 0.36 * wind, 0, 0, legBlend);
    blendJointModelSpace(rig.thighR, 0.44 * strike - 0.12 * wind, -0.28 * strike - 0.14, -0.3, legBlend);
    blendJointModelSpace(rig.shinR, 0.32 * strike + 0.34 * wind, 0, 0, legBlend);

    // Delayed Full-Burst wing & boom flare (anchored to current wing base!)
    const burstFlare = -0.12 * wind + 0.42 * lagStrike;
    const burstSweep = 0.28 * wind - 0.18 * lagStrike;
    blendAttackWings(burstSweep, burstFlare, -burstSweep, -burstFlare, -0.18 * lagStrike, 0.18 * lagStrike);
    blendJointModelSpace(rig.wingLowL, 0, burstSweep * 0.75, -0.38 * lagStrike, gearBlend);
    blendJointModelSpace(rig.wingLowR, 0, -burstSweep * 0.75, 0.38 * lagStrike, gearBlend);
    blendJointModelSpace(rig.boomL, 0.32 * lagStrike, 0, 0.44 * lagStrike + 0.26, gearBlend);
    blendJointModelSpace(rig.boomR, 0.32 * lagStrike, 0, -0.44 * lagStrike - 0.26, gearBlend);
    blendJointModelSpace(rig.cannonL, -0.28 * lagStrike, -0.16 * lagStrike, 0.16 * lagStrike, gearBlend);
    blendJointModelSpace(rig.cannonR, -0.28 * lagStrike, 0.16 * lagStrike, -0.16 * lagStrike, gearBlend);
  }

  for (const f of rig.fingersL) blendJointModelSpace(f, 0, 0, -0.84, blend);
  for (const f of rig.fingersR) blendJointModelSpace(f, 0, 0, 0.84, blend);
}
