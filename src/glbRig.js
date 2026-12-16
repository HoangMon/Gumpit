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
export function buildGLBRig(model, modelId = null) {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const min = box.min;

  const bones = [];
  const meshes = [];
  const skins = [];
  let primarySkin = null;
  model.traverse((n) => {
    if (n.isBone) bones.push(n);
    else if (n.isMesh) {
      meshes.push(n);
      if (n.isSkinnedMesh && n.skeleton) {
        if (!primarySkin) primarySkin = n.skeleton;
        if (!skins.includes(n.skeleton)) skins.push(n.skeleton);
      }
    }
  });

  const rig = {
    mode: 'none',
    modelId,
    count: 0,
    armRestDrop: 0, // 0 for A-pose/downward arms, -1.36 for horizontal T-pose arms
    elbowAxis: 'x', // 'x', 'y', or 'auto' (uses exact elbowAxisL/elbowAxisR vectors)
    elbowAxisL: null,
    elbowAxisR: null,
    bodyBounds: null,
    weaponBones: {}, // { [key]: { node, restPos, restQuat, restScale } }
    activeNativeWeapons: [], // [{ node, slot, restPos, restQuat, restScale, snapToHand }]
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
    packRoot: null,              // Modular Wing / Striker Pack root bone for detach/dock animation!
    packRestPos: null,
    packDockPos: null,           // Optional docked target position (e.g. Justice Fatum-00 parked at y=3)
    packDirBack: null,           // Unit vector for BACKWARD in packRoot.parent local space
    packDirUp: null,             // Unit vector for UPWARD in packRoot.parent local space
    packDirSide: null,           // Unit vector for SIDE in packRoot.parent local space
    packDetach: 0,               // 0 = docked on back, 1 = detached & flown away into sky
    packDockedNotified: true,
    stowedWingsUp: false,        // true for Gundam Unit 02: 2 upper wings up, 2 lower wings down
    foldWingsCloseOnGround: false, // true for Extreme Gundam: fold wings close (~50° gap) when landed
  };

  // Helper: register a weapon bone and hide it by default (detached for unarmed optimization)
  const registerWeaponBone = (key, node, snapToHand = true) => {
    if (!node) return;
    rig.weaponBones[key] = {
      node,
      restPos: node.position.clone(),
      restQuat: node.quaternion.clone(),
      restScale: node.scale.clone(),
      snapToHand,
    };
    node.scale.setScalar(0.0001);
  };

  // Helper: compute pack local-space Back/Up/Side axes & calibrate T-pose/A-pose arms + body bounds
  const finalizeProfileRig = (autoCalibrateArms = true) => {
    if (rig.packRoot) {
      const m2p = rig.packRoot.modelToParent;
      // Model space: +Z is front (-Z is back), +Y is up, +X is left
      rig.packDirBack = new THREE.Vector3(0, 0, -1).applyQuaternion(m2p).normalize();
      rig.packDirUp = new THREE.Vector3(0, 1, 0).applyQuaternion(m2p).normalize();
      rig.packDirSide = new THREE.Vector3(1, 0, 0).applyQuaternion(m2p).normalize();
    }

    if (autoCalibrateArms && rig.armL && rig.forearmL && rig.armR && rig.forearmR) {
      const pArmL = getNodeModelPos(rig.armL.node, model);
      const pForeL = getNodeModelPos(rig.forearmL.node, model);
      const pArmR = getNodeModelPos(rig.armR.node, model);
      const pForeR = getNodeModelPos(rig.forearmR.node, model);
      const vL = pForeL.clone().sub(pArmL);
      const vR = pForeR.clone().sub(pArmR);
      if (vL.lengthSq() > 1e-6 && vR.lengthSq() > 1e-6) {
        vL.normalize();
        vR.normalize();
        const angFromDown = Math.atan2(Math.abs(vL.x), Math.max(0.001, -vL.y));
        rig.armRestDrop = angFromDown > 0.34 ? -(angFromDown - 0.2) : 0;

        const fwd = new THREE.Vector3(0, 0, 1);
        const axL = new THREE.Vector3().crossVectors(vL, fwd);
        const axR = new THREE.Vector3().crossVectors(vR, fwd);
        if (axL.lengthSq() > 1e-5 && axR.lengthSq() > 1e-5) {
          rig.elbowAxis = 'auto';
          rig.elbowAxisL = axL.normalize();
          rig.elbowAxisR = axR.normalize();
        }
      }
    }

    // Compute clean head-to-foot body bounds matching Extreme Gundam / Unit 02 visual scale
    if (rig.head && (rig.ankleL || rig.shinL)) {
      const pHead = getNodeModelPos(rig.head.node, model);
      const pFootL = getNodeModelPos((rig.ankleL || rig.shinL).node, model);
      const pFootR = rig.ankleR ? getNodeModelPos(rig.ankleR.node, model) : pFootL;
      const pCenter = rig.spine ? getNodeModelPos(rig.spine.node, model) : pHead.clone().lerp(pFootL, 0.5);
      const footY = Math.min(pFootL.y, pFootR.y);
      const rawH = Math.abs(pHead.y - footY);
      if (rawH > 0.1) {
        rig.bodyBounds = {
          height: rawH * 1.38, // matches Extreme Gundam / Unit 02 on-screen size
          centerX: pCenter.x,
          centerY: (pHead.y + footY) * 0.5 + rawH * 0.04,
          centerZ: pCenter.z,
        };
      }
    }

    const collectFingers = (wristJoint, outArr) => {
      if (!wristJoint || outArr.length > 0) return;
      wristJoint.node.traverse((child) => {
        if (child !== wristJoint.node && child.isBone) {
          outArr.push(captureJoint(child, model));
        }
      });
    };
    collectFingers(rig.wristL, rig.fingersL);
    collectFingers(rig.wristR, rig.fingersR);

    rig.count = Object.entries(rig).filter(
      ([k, v]) => typeof v === 'object' && v && !Array.isArray(v) && v.node
    ).length;
    return rig;
  };

  // --- CASE A: SKELETON WITH BONES ---
  if (bones.length >= 4) {
    rig.mode = 'bones';

    // 0. Exact 18-joint binding for Extreme Gundam (assets/models/extreme_gundam.glb)
    //    Only match when modelId is 'extreme' OR an external un-identified GLB matching Extreme's 92-bone skin!
    const byNumSuffix = (num) => bones.find((b) => new RegExp(`_${num}$`).test(b.name || ''));
    const isExtremeBySkin = primarySkin && primarySkin.bones.length >= 90 && (primarySkin.bones[0]?.name || '') === '_rootJoint';
    const isExtreme = modelId === 'extreme' || (!modelId && isExtremeBySkin);

    if (isExtreme) {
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
    //     Only match when modelId is 'gundam02' OR an external un-identified 50-bone GLB!
    const isGundam02BySkin = primarySkin && primarySkin.bones.length === 50 && (primarySkin.bones[0]?.name || '') === '_rootJoint';
    const isGundam02 = modelId === 'gundam02' || (!modelId && isGundam02BySkin);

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

      // Register built-in Ootori Shield & Anti-Ship Sword bones (hidden by default for unarmed optimization)
      const shieldBone = byNumSuffix('048') || primarySkin?.bones?.[49];
      registerWeaponBone('048', shieldBone, false);

      const swordBone = byNumSuffix('046') || primarySkin?.bones?.[47];
      registerWeaponBone('046', swordBone, false);

      finalizeProfileRig(false);
      console.info('[GLB AutoRig] Exact Gundam Unit 02 skeleton bound:', rig.count, 'joints');
      return rig;
    }

    // 0c. Exact profiles for all 16 additional rigged Gundam GLB models!
    const skinBones = primarySkin?.bones || [];
    const skin2Bones = skins[1]?.bones || [];
    const pickIdx = (idx, skinArr = skinBones) => {
      const b = skinArr[idx];
      return b ? captureJoint(b, model) : null;
    };
    const pickNode = (idx, skinArr = skinBones) => skinArr[idx] || null;

    if (modelId === 'aile_strike' && skinBones.length >= 37) {
      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderL = pickIdx(7); rig.armL = pickIdx(8); rig.forearmL = pickIdx(9); rig.wristL = pickIdx(10);
      rig.shoulderR = pickIdx(13); rig.armR = pickIdx(14); rig.forearmR = pickIdx(15); rig.wristR = pickIdx(16);
      rig.thighL = pickIdx(22); rig.shinL = pickIdx(23); rig.ankleL = pickIdx(24);
      rig.thighR = pickIdx(25); rig.shinR = pickIdx(26); rig.ankleR = pickIdx(27);
      rig.skirtFrontL = pickIdx(28); rig.skirtFrontR = pickIdx(29);
      rig.skirtSideL = pickIdx(30); rig.skirtBackL = pickIdx(31);
      rig.skirtSideR = pickIdx(32); rig.skirtBackR = pickIdx(33);
      // Modular Aile Striker Pack (_019) + Left/Right Wings (_020, _021)
      const packNode = pickNode(19);
      if (packNode) { rig.packRoot = captureJoint(packNode, model); rig.packRestPos = packNode.position.clone(); }
      rig.wingL = pickIdx(20); rig.wingR = pickIdx(21);
      registerWeaponBone('033', pickNode(34), true);
      registerWeaponBone('034', pickNode(35), true);
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact Aile Strike bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'justice' && skinBones.length >= 65) {
      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderL = pickIdx(7); rig.armL = pickIdx(8); rig.forearmL = pickIdx(9); rig.wristL = pickIdx(10);
      rig.shoulderR = pickIdx(16); rig.armR = pickIdx(17); rig.forearmR = pickIdx(18); rig.wristR = pickIdx(19);
      rig.thighL = pickIdx(27); rig.shinL = pickIdx(28); rig.ankleL = pickIdx(29);
      rig.thighR = pickIdx(32); rig.shinR = pickIdx(33); rig.ankleR = pickIdx(34);
      rig.skirtFrontL = pickIdx(37); rig.skirtFrontR = pickIdx(38);
      rig.skirtSideL = pickIdx(39); rig.skirtSideR = pickIdx(41);
      // Modular Fatum-00 Flight Lifter (_63) docked cleanly behind Justice's chest (_21)!
      const fatumNode = pickNode(57);
      if (fatumNode) {
        const chestBack = pickNode(26);
        if (chestBack && fatumNode.parent) {
          const dockWorld = new THREE.Vector3();
          chestBack.getWorldPosition(dockWorld);
          const dockLocal = fatumNode.parent.worldToLocal(dockWorld.clone());
          fatumNode.position.copy(dockLocal);
          model.updateMatrixWorld(true);
        }
        rig.packRoot = captureJoint(fatumNode, model);
        rig.packRestPos = fatumNode.position.clone();
      }
      rig.wingL = pickIdx(59); rig.wingMidL = pickIdx(60);
      rig.wingR = pickIdx(62); rig.wingMidR = pickIdx(63);
      registerWeaponBone('45', pickNode(45), true);
      registerWeaponBone('47', pickNode(47), true);
      registerWeaponBone('50', pickNode(49), true);
      registerWeaponBone('53', pickNode(52), true);
      registerWeaponBone('54', pickNode(55), true);
      registerWeaponBone('55', pickNode(56), true);
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact Justice Gundam bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'bael' && skinBones.length >= 86) {
      // Fix the 22.7° diagonal tilt & twist baked onto Bael's armature parents (n[18] body & n[109] wings)!
      // In armature local space: +X = Left, +Y = Back, +Z = Up -> Rx(-90°) maps cleanly to Model (+X, +Y, +Z)!
      const bodyArmature = skinBones[0]?.parent?.parent; // n[18]
      const wingArmature = skin2Bones[0]?.parent?.parent; // n[109]
      for (const arm of [bodyArmature, wingArmature]) {
        if (arm) {
          arm.position.set(0, 0, 0);
          arm.quaternion.set(-0.7071068, 0, 0, 0.7071068);
          arm.scale.set(100, 100, 100);
        }
      }

      // Straighten Bael's hips, waist, chest, legs & arms into a clean upright symmetric standing bind pose!
      const hipsNode = pickNode(1);       // kua_01
      const waistNode = pickNode(2);      // YAO_00
      const chestNode = pickNode(3);      // xion_02
      const armLNode = pickNode(12);      // dabi.L_011
      const forearmLNode = pickNode(13);  // xiaobi.L_012
      const armRNode = pickNode(36);      // dabi.R_035
      const forearmRNode = pickNode(37);  // xiaobi.R_036
      const thighLNode = pickNode(61);    // dat.L_060
      const shinLNode = pickNode(62);     // xiaot.L_061
      const thighRNode = pickNode(75);    // dat.R_074
      const shinRNode = pickNode(76);     // xiaot.R_075

      const origHipsQ = hipsNode ? hipsNode.quaternion.clone() : new THREE.Quaternion();
      const origHipsPos = hipsNode ? hipsNode.position.clone() : new THREE.Vector3();
      // Stand kua_01 bolt-upright & facing dead-forward (+Z in model space = -Y in armature space)
      const targetHipsQ = new THREE.Quaternion(0.7071068, 0, 0, 0.7071068);
      const qFix = targetHipsQ.clone().multiply(origHipsQ.clone().invert());

      if (hipsNode) {
        hipsNode.position.set(0, 0.38, 3.09);
        hipsNode.quaternion.copy(targetHipsQ);
      }
      if (waistNode) waistNode.quaternion.set(0, 0, 0, 1);
      if (chestNode) chestNode.quaternion.set(0, 0, 0, 1);

      if (thighLNode) { thighLNode.position.set(0.36, -0.42, 0.04); thighLNode.quaternion.set(0, 0, 1, 0); }
      if (thighRNode) { thighRNode.position.set(-0.36, -0.42, 0.04); thighRNode.quaternion.set(0, 0, 1, 0); }
      if (shinLNode) shinLNode.quaternion.set(0, 0, 0, 1);
      if (shinRNode) shinRNode.quaternion.set(0, 0, 0, 1);

      if (armLNode) { armLNode.position.set(1.08, 0.80, 0); armLNode.quaternion.set(0, 0, -0.86, 0.51).normalize(); }
      if (armRNode) { armRNode.position.set(-1.08, 0.80, 0); armRNode.quaternion.set(0, 0, 0.86, 0.51).normalize(); }
      if (forearmLNode) forearmLNode.quaternion.set(0.12, 0, 0, 0.993).normalize();
      if (forearmRNode) forearmRNode.quaternion.set(0.12, 0, 0, 0.993).normalize();

      // Hide the 2 floating non-skinned Bael Sword meshes (.001_22_0 & .008_22_0) by default!
      for (const m of meshes) {
        if (!m.isSkinnedMesh) {
          m.visible = false;
        }
      }

      // Align Bael's separate wing pack (GG_085 on SKIN[1]) symmetrically behind the straightened chest!
      if (skin2Bones.length >= 19) {
        const packNode = pickNode(1, skin2Bones);
        const wingRNode = pickNode(2, skin2Bones);   // g1.R_086
        const wingLNode = pickNode(10, skin2Bones);  // g1.L_094
        const bladeRNode = pickNode(4, skin2Bones);  // g4.R_088
        const bladeLNode = pickNode(12, skin2Bones); // g4.L_096
        if (packNode) {
          packNode.quaternion.premultiply(qFix).normalize();
          const relOffset = packNode.position.clone().sub(origHipsPos).applyQuaternion(qFix);
          packNode.position.copy(hipsNode ? hipsNode.position : origHipsPos).add(relOffset);
        }
        // Symmetrize both wing mounts (original .glb had g1.R at x=-0.48 vs g1.L at x=+0.21!)
        if (wingRNode) { wingRNode.position.set(-0.35, 0.97, 0.14); wingRNode.quaternion.set(-0.05, 0.14, 0, 0.989).normalize(); }
        if (wingLNode) { wingLNode.position.set(0.35, 0.97, 0.14); wingLNode.quaternion.set(-0.05, -0.14, 0, 0.989).normalize(); }
        // Symmetrize both main wing blade hinges (g4.L_096 was rotated 35° differently from g4.R_088!)
        if (bladeRNode) bladeRNode.quaternion.set(-0.167, -0.682, 0.137, 0.698).normalize();
        if (bladeLNode) bladeLNode.quaternion.set(-0.167, 0.682, -0.137, 0.698).normalize();
        // Symmetrize the 3 feathered thruster sub-fins on each wing (1/2/3.L vs 1/2/3.R)
        const finPairs = [[5, 13, 0.124], [6, 14, 0.184], [7, 15, 0.278]];
        for (const [ri, li, zVal] of finPairs) {
          const fr = pickNode(ri, skin2Bones);
          const fl = pickNode(li, skin2Bones);
          if (fr) fr.quaternion.set(0, 0, zVal, Math.sqrt(1 - zVal * zVal));
          if (fl) fl.quaternion.set(0, 0, -zVal, Math.sqrt(1 - zVal * zVal));
        }
      }
      model.updateMatrixWorld(true);

      rig.spine = pickIdx(2); rig.chest = pickIdx(3); rig.head = pickIdx(5);
      rig.shoulderL = pickIdx(10); rig.armL = pickIdx(12); rig.forearmL = pickIdx(13); rig.wristL = pickIdx(14);
      rig.shoulderR = pickIdx(34); rig.armR = pickIdx(36); rig.forearmR = pickIdx(37); rig.wristR = pickIdx(38);
      rig.skirtSideL = pickIdx(58); rig.skirtFrontL = pickIdx(59); rig.skirtBackL = pickIdx(60);
      rig.thighL = pickIdx(61); rig.shinL = pickIdx(62); rig.ankleL = pickIdx(63);
      rig.skirtSideR = pickIdx(72); rig.skirtFrontR = pickIdx(73); rig.skirtBackR = pickIdx(74);
      rig.thighR = pickIdx(75); rig.shinR = pickIdx(76); rig.ankleR = pickIdx(77);
      // Modular Bael Wing Thruster Pack on SKIN[1] (GG_085) + Dual Bael Swords (t1_0102)
      if (skin2Bones.length >= 19) {
        const packNode = pickNode(1, skin2Bones);
        if (packNode) { rig.packRoot = captureJoint(packNode, model); rig.packRestPos = packNode.position.clone(); }
        rig.wingR = pickIdx(2, skin2Bones); rig.wingMidR = pickIdx(3, skin2Bones);
        rig.wingL = pickIdx(10, skin2Bones); rig.wingMidL = pickIdx(11, skin2Bones);
        registerWeaponBone('0102', pickNode(18, skin2Bones), false);
      }
      finalizeProfileRig(true);
      if (rig.bodyBounds) rig.bodyBounds.height *= 1.15; // Match Extreme Gundam / Unit 02 height
      console.info('[GLB AutoRig] Exact Gundam Bael un-tilted & bound:', rig.count, 'joints');
      return rig;
    }

    if ((modelId === 'barbatos_4th' || modelId === 'barbatos_1st') && skinBones.length >= 66) {
      if (modelId === 'barbatos_1st') {
        // Barbatos 1st Form was exported mid-action-pose; restore ALL posed bones to Barbatos 4th's clean standing bind pose!
        const setQ = (idx, x, y, z, w) => {
          const n = pickNode(idx);
          if (n) n.quaternion.set(x, y, z, w).normalize();
        };
        const hipsN = pickNode(2);
        if (hipsN) hipsN.position.set(0, 1.0, 0);
        setQ(1, 0.7071, 0, 0, 0.7071);   // root_01 (was twisted -50° sideways!)
        setQ(2, -0.7071, 0, 0, 0.7071);  // hips
        setQ(3, 0.5, 0.5, -0.5, -0.5);   // pelvis
        setQ(4, 0, 0, 0.015, 1.0);       // thighL
        setQ(5, 0, 0, -0.026, 1.0);      // shinL
        setQ(6, 0, 0, 0.549, 0.836);     // ankleL
        setQ(8, -0.015, 1.0, 0, 0);      // thighR
        setQ(9, 0, 0, 0.026, 1.0);       // shinR
        setQ(10, 0, 0, -0.549, 0.836);   // ankleR
        setQ(13, 0, 0, 0, 1.0);          // skirtL
        setQ(14, 0, 1.0, 0, 0);          // skirtFrontR
        setQ(15, 0, 1.0, 0, 0);          // skirtSideR
        setQ(16, 0.584, 0, 0, 0.812);    // spine
        setQ(17, 0.161, 0, 0, 0.987);    // chest
        setQ(19, 0, 0, 0, 1.0);          // head (was twisted +50°!)
        setQ(20, 0, 0, -0.7071, 0.7071); // shoulderL
        setQ(21, 0.5, 0.5, -0.5, 0.5);   // armL
        setQ(22, 0, 0, 0, 1.0);          // forearmL
        setQ(23, 0, 0, 0, 1.0);          // wristL
        setQ(35, 0, 0, -0.7071, 0.7071); // shoulderArmorL
        setQ(36, 0, 0, 0.7071, 0.7071);  // shoulderR
        setQ(37, 0.5, -0.5, 0.5, 0.5);   // armR
        setQ(38, 0, 0, 0, 1.0);          // forearmR
        setQ(39, 0, 0, 0, 1.0);          // wristR
        setQ(51, 0, 0, 0.7071, 0.7071);  // shoulderArmorR
        setQ(55, -0.14, -0.01, -0.72, 0.68);
        setQ(56, -0.14, 0.01, 0.72, 0.68);
        setQ(57, -0.11, 0.03, -0.19, 0.97);
        setQ(58, -0.11, -0.03, 0.19, 0.97);
        setQ(59, 0.5, 0.5, -0.5, -0.5);
        setQ(62, 0.5, -0.5, 0.5, -0.5);
        const subL = pickNode(59); if (subL) subL.position.set(0.15, 0.35, 1.54);
        const subR = pickNode(62); if (subR) subR.position.set(-0.15, 0.35, 1.54);
        model.updateMatrixWorld(true);
      }

      rig.spine = pickIdx(16); rig.chest = pickIdx(17); rig.head = pickIdx(19);
      rig.shoulderL = pickIdx(20); rig.armL = pickIdx(21); rig.forearmL = pickIdx(22); rig.wristL = pickIdx(23);
      rig.shoulderR = pickIdx(36); rig.armR = pickIdx(37); rig.forearmR = pickIdx(38); rig.wristR = pickIdx(39);
      rig.thighL = pickIdx(4); rig.shinL = pickIdx(5); rig.ankleL = pickIdx(6);
      rig.thighR = pickIdx(8); rig.shinR = pickIdx(9); rig.ankleR = pickIdx(10);
      rig.skirtFrontL = pickIdx(12); rig.skirtSideL = pickIdx(13);
      rig.skirtFrontR = pickIdx(14); rig.skirtSideR = pickIdx(15);
      registerWeaponBone('064', pickNode(65), true);
      if (skinBones.length >= 68) {
        registerWeaponBone('065', pickNode(66), true);
        registerWeaponBone('066', pickNode(67), true);
      }
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact Barbatos bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'gundam_ex' && skinBones.length >= 40) {
      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderL = pickIdx(7); rig.armL = pickIdx(8); rig.forearmL = pickIdx(9); rig.wristL = pickIdx(10);
      rig.shoulderR = pickIdx(13); rig.armR = pickIdx(14); rig.forearmR = pickIdx(15); rig.wristR = pickIdx(16);
      rig.thighL = pickIdx(26); rig.shinL = pickIdx(27); rig.ankleL = pickIdx(28);
      rig.thighR = pickIdx(29); rig.shinR = pickIdx(30); rig.ankleR = pickIdx(31);
      rig.skirtFrontL = pickIdx(32); rig.skirtFrontR = pickIdx(33);
      rig.skirtSideL = pickIdx(34); rig.skirtBackL = pickIdx(35);
      rig.skirtSideR = pickIdx(36); rig.skirtBackR = pickIdx(37);
      registerWeaponBone('019', pickNode(19), false);
      registerWeaponBone('037', pickNode(38), true);
      registerWeaponBone('038', pickNode(39), true);
      // Hide ignited pink beam saber flames sticking out of backpack saber rack (_022, _024 / BEAM material)
      const beam1 = pickNode(23); if (beam1) beam1.scale.setScalar(0.0001);
      const beam2 = pickNode(25); if (beam2) beam2.scale.setScalar(0.0001);
      for (const m of meshes) {
        if (m.material && /beam/i.test(m.material.name || '')) m.visible = false;
      }
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact Gundam EX bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'lah_gundam' && skinBones.length >= 68) {
      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderL = pickIdx(9); rig.armL = pickIdx(10); rig.forearmL = pickIdx(11); rig.wristL = pickIdx(12);
      rig.shoulderR = pickIdx(29); rig.armR = pickIdx(30); rig.forearmR = pickIdx(31); rig.wristR = pickIdx(32);
      rig.thighL = pickIdx(49); rig.shinL = pickIdx(50); rig.ankleL = pickIdx(51);
      rig.thighR = pickIdx(53); rig.shinR = pickIdx(54); rig.ankleR = pickIdx(55);
      rig.skirtFrontL = pickIdx(57); rig.skirtFrontR = pickIdx(58);
      rig.skirtSideL = pickIdx(59); rig.skirtBackL = pickIdx(60);
      rig.skirtSideR = pickIdx(61); rig.skirtBackR = pickIdx(62);
      registerWeaponBone('062', pickNode(63), true);
      registerWeaponBone('064', pickNode(65), true);
      registerWeaponBone('065', pickNode(66), true);
      registerWeaponBone('066', pickNode(67), true);
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact LAH Gundam bound:', rig.count, 'joints');
      return rig;
    }

    if ((modelId === 'rx78_2' || modelId === 'rx78_2_p2') && skinBones.length >= 45) {
      rig.spine = pickIdx(21); rig.chest = pickIdx(22); rig.head = pickIdx(24);
      rig.shoulderL = pickIdx(25); rig.armL = pickIdx(26); rig.forearmL = pickIdx(27); rig.wristL = pickIdx(28);
      rig.shoulderR = pickIdx(32); rig.armR = pickIdx(33); rig.forearmR = pickIdx(34); rig.wristR = pickIdx(35);
      rig.thighL = pickIdx(4); rig.shinL = pickIdx(5); rig.ankleL = pickIdx(6);
      rig.thighR = pickIdx(10); rig.shinR = pickIdx(11); rig.ankleR = pickIdx(12);
      rig.skirtSideL = pickIdx(16); rig.skirtFrontL = pickIdx(17);
      rig.skirtSideR = pickIdx(18); rig.skirtFrontR = pickIdx(19);
      registerWeaponBone('41', pickNode(41), true);
      if (modelId === 'rx78_2') {
        registerWeaponBone('45', pickNode(43), true);
        registerWeaponBone('46', pickNode(47), true);
      } else {
        registerWeaponBone('43', pickNode(43), true);
      }
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact RX-78-2 bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'ez8' && skinBones.length >= 82) {
      // Restore ALL 81 child bones from inverseBindMatrices (pure Y-up symmetric A-pose),
      // and rotate _rootJoint by Rx(+90°) to cancel its armature parent n[3]'s Rx(-90°)!
      model.updateMatrixWorld(true);
      const rootB = skinBones[0];
      const savedPos = rootB.position.clone();
      const savedScale = rootB.scale.clone();
      if (primarySkin) primarySkin.pose();
      rootB.position.copy(savedPos);
      rootB.quaternion.set(0.7071068, 0, 0, 0.7071068); // Cancels n[3]'s Rx(-90°) -> bolt upright Y-up!
      rootB.scale.copy(savedScale);
      // Hide Ez-8's floating non-skinned weapon mesh (n[90]) by default!
      for (const m of meshes) {
        if (!m.isSkinnedMesh) m.visible = false;
      }
      model.updateMatrixWorld(true);

      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderL = pickIdx(32); rig.armL = pickIdx(8); rig.forearmL = pickIdx(9); rig.wristL = pickIdx(11);
      rig.shoulderR = pickIdx(58); rig.armR = pickIdx(34); rig.forearmR = pickIdx(35); rig.wristR = pickIdx(37);
      rig.thighL = pickIdx(60); rig.shinL = pickIdx(61); rig.ankleL = pickIdx(63);
      rig.thighR = pickIdx(72); rig.shinR = pickIdx(73); rig.ankleR = pickIdx(75);
      rig.skirtFrontL = pickIdx(66); rig.skirtSideL = pickIdx(68); rig.skirtBackL = pickIdx(70);
      rig.skirtFrontR = pickIdx(78); rig.skirtSideR = pickIdx(80);
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact Ez-8 restored via skeleton.pose() & bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'gm_sniper' && skinBones.length >= 39) {
      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderL = pickIdx(8); rig.armL = pickIdx(9); rig.forearmL = pickIdx(10); rig.wristL = pickIdx(11);
      rig.shoulderR = pickIdx(14); rig.armR = pickIdx(15); rig.forearmR = pickIdx(16); rig.wristR = pickIdx(17);
      rig.thighL = pickIdx(21); rig.shinL = pickIdx(22); rig.ankleL = pickIdx(23);
      rig.thighR = pickIdx(25); rig.shinR = pickIdx(26); rig.ankleR = pickIdx(27);
      rig.skirtFrontL = pickIdx(28); rig.skirtFrontR = pickIdx(29);
      rig.skirtSideL = pickIdx(30); rig.skirtBackL = pickIdx(31);
      rig.skirtSideR = pickIdx(32); rig.skirtBackR = pickIdx(33);
      registerWeaponBone('033', pickNode(34), true);
      registerWeaponBone('037', pickNode(38), true);
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact GM Sniper Custom bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'rgm79_gm' && skinBones.length >= 42) {
      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderL = pickIdx(7); rig.armL = pickIdx(8); rig.forearmL = pickIdx(9); rig.wristL = pickIdx(10);
      rig.shoulderR = pickIdx(16); rig.armR = pickIdx(17); rig.forearmR = pickIdx(18); rig.wristR = pickIdx(19);
      rig.thighL = pickIdx(30); rig.shinL = pickIdx(31); rig.ankleL = pickIdx(32);
      rig.thighR = pickIdx(33); rig.shinR = pickIdx(34); rig.ankleR = pickIdx(35);
      rig.skirtFrontL = pickIdx(36); rig.skirtFrontR = pickIdx(37);
      rig.skirtSideL = pickIdx(38); rig.skirtBackL = pickIdx(39);
      rig.skirtSideR = pickIdx(40); rig.skirtBackR = pickIdx(41);
      registerWeaponBone('012', pickNode(12), false);
      registerWeaponBone('020', pickNode(21), false);
      registerWeaponBone('022', pickNode(23), false);
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact RGM-79 GM bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'kampfer' && skinBones.length >= 77) {
      // Restore ALL 76 child bones from inverseBindMatrices (100% symmetric Y-up A-pose),
      // and rotate _rootJoint by Rx(-90°) to cancel n[3]'s Rx(+90°) while keeping n[3]'s -X flip (+X=Left, +Y=Up, +Z=Front)!
      model.updateMatrixWorld(true);
      const rootB = skinBones[0];
      const savedPos = rootB.position.clone();
      const savedScale = rootB.scale.clone();
      if (primarySkin) primarySkin.pose();
      rootB.position.copy(savedPos);
      rootB.quaternion.set(-0.7071068, 0, 0, 0.7071068);
      rootB.scale.copy(savedScale);
      // Hide all 23 floating non-skinned weapon meshes (Shotguns, Bazookas, Chain Mine, Sturm Fausts) by default!
      for (const m of meshes) {
        if (!m.isSkinnedMesh) m.visible = false;
      }
      model.updateMatrixWorld(true);

      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderR = pickIdx(7); rig.armR = pickIdx(9); rig.forearmR = pickIdx(10); rig.wristR = pickIdx(12);
      rig.shoulderL = pickIdx(30); rig.armL = pickIdx(32); rig.forearmL = pickIdx(33); rig.wristL = pickIdx(35);
      rig.wingR = pickIdx(28); rig.wingLowR = pickIdx(29);
      rig.wingL = pickIdx(51); rig.wingLowL = pickIdx(52);
      rig.thighR = pickIdx(54); rig.shinR = pickIdx(55); rig.ankleR = pickIdx(57);
      rig.thighL = pickIdx(66); rig.shinL = pickIdx(67); rig.ankleL = pickIdx(69);
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact Kampfer restored via skeleton.pose() & bound:', rig.count, 'joints');
      return rig;
    }

    if (modelId === 'zaku_ii' && skinBones.length >= 30) {
      rig.spine = pickIdx(3); rig.chest = pickIdx(4); rig.head = pickIdx(6);
      rig.shoulderL = pickIdx(8); rig.armL = pickIdx(9); rig.forearmL = pickIdx(10); rig.wristL = pickIdx(11);
      rig.shoulderR = pickIdx(12); rig.armR = pickIdx(13); rig.forearmR = pickIdx(14); rig.wristR = pickIdx(15);
      rig.thighL = pickIdx(16); rig.shinL = pickIdx(17); rig.ankleL = pickIdx(18);
      rig.thighR = pickIdx(19); rig.shinR = pickIdx(20); rig.ankleR = pickIdx(21);
      rig.skirtFrontL = pickIdx(22); rig.skirtFrontR = pickIdx(23);
      rig.skirtSideL = pickIdx(24); rig.skirtSideR = pickIdx(25);
      registerWeaponBone('025', pickNode(26), true);
      registerWeaponBone('028', pickNode(29), true);
      finalizeProfileRig(true);
      console.info('[GLB AutoRig] Exact Zaku II bound:', rig.count, 'joints');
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

  // --- CASE B: NO BONES -> RUNTIME AUTO-SKINNING FOR UNRIGGED STATIC GUNDAMS ---
  // Converts unrigged / material-merged GLBs (Sazabi, Vitreous Sazabi, Zaku MK II, MV-01)
  // into real 12-bone SkinnedMeshes with smooth vertex weights so arms, forearms, thighs, shins,
  // spine, chest & head all animate smoothly (walk, run, fly, jump, land, 3-hit melee punch)!
  if (bones.length < 4 && meshes.length >= 1) {
    model.updateMatrixWorld(true);
    const invModelMat = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const mBox = new THREE.Box3();
    const vTmp = new THREE.Vector3();

    // Compute exact model-space bounding box of all static meshes
    const staticMeshes = meshes.filter((m) => !m.isSkinnedMesh && m.geometry && m.geometry.attributes?.position);
    if (staticMeshes.length > 0) {
      for (const m of staticMeshes) {
        const pos = m.geometry.attributes.position;
        const rel = new THREE.Matrix4().multiplyMatrices(invModelMat, m.matrixWorld);
        for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 1500))) {
          vTmp.fromBufferAttribute(pos, i).applyMatrix4(rel);
          mBox.expandByPoint(vTmp);
        }
      }
      const bMin = mBox.min;
      const bMax = mBox.max;
      const bSize = mBox.getSize(new THREE.Vector3());
      const bCenter = mBox.getCenter(new THREE.Vector3());
      const H = Math.max(bSize.y, 0.001);
      const halfW = Math.max(bSize.x * 0.5, 0.001);

      // Compute true torso/leg center Z from lower-body vertices (ny < 0.36) so giant rear backpacks/funnels
      // (like Sazabi's funnel pods) NEVER pull the skeleton pivot behind the body!
      let legZSum = 0;
      let legZCount = 0;
      for (const m of staticMeshes) {
        const pos = m.geometry.attributes.position;
        const rel = new THREE.Matrix4().multiplyMatrices(invModelMat, m.matrixWorld);
        for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 1000))) {
          vTmp.fromBufferAttribute(pos, i).applyMatrix4(rel);
          const ny = (vTmp.y - bMin.y) / H;
          if (ny < 0.36) {
            legZSum += vTmp.z;
            legZCount++;
          }
        }
      }
      const bodyCenterZ = legZCount > 10 ? legZSum / legZCount : bCenter.z;

      // Build clean 12-bone humanoid Gundam skeleton directly in model space (+X=Left, +Y=Up, +Z=Front)
      // Bone indices:
      // 0:root, 1:spine, 2:chest, 3:head, 4:armL, 5:forearmL, 6:armR, 7:forearmR, 8:thighL, 9:shinL, 10:thighR, 11:shinR
      const yHip = bMin.y + H * 0.44;
      const yChest = bMin.y + H * 0.65;
      const yShoulder = bMin.y + H * 0.76;
      const yElbow = bMin.y + H * 0.60;
      const yHead = bMin.y + H * 0.85;
      const yKnee = bMin.y + H * 0.24;
      const xShoulder = halfW * 0.46;
      const xElbow = halfW * 0.56;
      const xHip = halfW * 0.18;

      const mkBone = (name, x, y, z, parent) => {
        const b = new THREE.Bone();
        b.name = name;
        b.position.set(x, y, z);
        if (parent) parent.add(b);
        return b;
      };

      const bRoot = mkBone('auto_root', bCenter.x, yHip, bodyCenterZ, null);
      const bSpine = mkBone('auto_spine', 0, 0, 0, bRoot);
      const bChest = mkBone('auto_chest', 0, yChest - yHip, 0, bSpine);
      const bHead = mkBone('auto_head', 0, yHead - yChest, 0, bChest);
      const bArmL = mkBone('auto_armL', xShoulder, yShoulder - yChest, 0, bChest);
      const bForeL = mkBone('auto_forearmL', xElbow - xShoulder, yElbow - yShoulder, 0, bArmL);
      const bArmR = mkBone('auto_armR', -xShoulder, yShoulder - yChest, 0, bChest);
      const bForeR = mkBone('auto_forearmR', -xElbow + xShoulder, yElbow - yShoulder, 0, bArmR);
      const bThighL = mkBone('auto_thighL', xHip, 0, 0, bRoot);
      const bShinL = mkBone('auto_shinL', 0, yKnee - yHip, 0, bThighL);
      const bThighR = mkBone('auto_thighR', -xHip, 0, 0, bRoot);
      const bShinR = mkBone('auto_shinR', 0, yKnee - yHip, 0, bThighR);

      const skelBones = [bRoot, bSpine, bChest, bHead, bArmL, bForeL, bArmR, bForeR, bThighL, bShinL, bThighR, bShinR];
      const skeleton = new THREE.Skeleton(skelBones);

      const skinGroup = new THREE.Group();
      skinGroup.name = 'AutoSkinnedRig';
      skinGroup.add(bRoot);
      model.add(skinGroup);
      model.updateMatrixWorld(true);
      skeleton.calculateInverses();

      const clamp01 = (v) => Math.max(0, Math.min(1, v));
      const smooth = (e0, e1, x) => {
        const t = clamp01((x - e0) / (e1 - e0));
        return t * t * (3 - 2 * t);
      };

      // Convert each static mesh into a smoothly weighted SkinnedMesh in model space
      for (const m of staticMeshes) {
        const rel = new THREE.Matrix4().multiplyMatrices(invModelMat, m.matrixWorld);
        const geo = m.geometry.clone();
        geo.applyMatrix4(rel);
        const pos = geo.attributes.position;
        const count = pos.count;
        const indices = new Uint16Array(count * 4);
        const weights = new Float32Array(count * 4);

        const bDepth = Math.max(bSize.z * 0.5, 0.001);
        for (let i = 0; i < count; i++) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          const nx = (vx - bCenter.x) / halfW; // -1..+1
          const ny = (vy - bMin.y) / H;        // 0..1
          const nz = (vz - bodyCenterZ) / bDepth; // -1 (back) .. +1 (front) relative to true torso center!

          let i0 = 1, w0 = 1, i1 = 0, w1 = 0;

          if (ny < 0.43) {
            // Lower body strictly below waist skirts: Left leg (8/9) vs Right leg (10/11)
            const isL = nx >= 0;
            const thighIdx = isL ? 8 : 10;
            const shinIdx = isL ? 9 : 11;
            const legMask = smooth(0.04, 0.16, Math.abs(nx));
            const hipMask = 1 - smooth(0.36, 0.43, ny);
            const kneeBlend = 1 - smooth(0.18, 0.27, ny);
            if (kneeBlend > 0.01) {
              i0 = thighIdx; w0 = 1 - kneeBlend;
              i1 = shinIdx;  w1 = kneeBlend;
            } else {
              const wLeg = legMask * hipMask;
              i0 = thighIdx; w0 = wLeg;
              i1 = 0;        w1 = 1 - wLeg;
            }
          } else if (ny > 0.84 && Math.abs(nx) < 0.2 && nz > -0.25) {
            // Head (3) blending smoothly into Chest (2) at neck
            const headW = smooth(0.84, 0.88, ny);
            i0 = 3; w0 = headW;
            i1 = 2; w1 = 1 - headW;
          } else if (ny > 0.45 && ny < 0.78 && Math.abs(nx) > 0.44 && nz > -0.15) {
            // Arms ONLY (strictly excludes rear backpack/funnel pods nz <= -0.15 and upper chest!)
            const isL = nx >= 0;
            const armIdx = isL ? 4 : 6;
            const foreIdx = isL ? 5 : 7;
            const armMask = smooth(0.44, 0.56, Math.abs(nx)) * smooth(-0.15, 0.05, nz);
            const elbowBlend = 1 - smooth(0.54, 0.62, ny);
            if (armMask > 0.85 && elbowBlend > 0.01) {
              i0 = armIdx;  w0 = 1 - elbowBlend;
              i1 = foreIdx; w1 = elbowBlend;
            } else {
              i0 = armIdx; w0 = armMask;
              i1 = 2;      w1 = 1 - armMask;
            }
          } else {
            // Torso, waist skirts & rear backpack/funnels stay rigid on Spine (1) -> Chest (2)
            const chestW = smooth(0.50, 0.64, ny);
            i0 = 2; w0 = chestW;
            i1 = 1; w1 = 1 - chestW;
          }

          const sum = w0 + w1 || 1;
          indices[i * 4] = i0;
          indices[i * 4 + 1] = i1;
          weights[i * 4] = w0 / sum;
          weights[i * 4 + 1] = w1 / sum;
        }

        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));

        const sm = new THREE.SkinnedMesh(geo, m.material);
        sm.castShadow = true;
        sm.receiveShadow = true;
        sm.frustumCulled = false;
        sm.bind(skeleton);
        skinGroup.add(sm);
        m.visible = false; // Hide original static mesh now replaced by animated SkinnedMesh!
      }

      model.updateMatrixWorld(true);
      rig.mode = 'bones';
      rig.spine = captureJoint(bSpine, model);
      rig.chest = captureJoint(bChest, model);
      rig.head = captureJoint(bHead, model);
      rig.armL = captureJoint(bArmL, model);
      rig.forearmL = captureJoint(bForeL, model);
      rig.armR = captureJoint(bArmR, model);
      rig.forearmR = captureJoint(bForeR, model);
      rig.thighL = captureJoint(bThighL, model);
      rig.shinL = captureJoint(bShinL, model);
      rig.thighR = captureJoint(bThighR, model);
      rig.shinR = captureJoint(bShinR, model);
      rig.armRestDrop = 0;
      rig.elbowAxis = 'x';
      rig.isAutoSkinned = true;
      rig.count = 11;
      console.info('[GLB AutoRig] Runtime auto-skinned static model:', modelId, '->', staticMeshes.length, 'SkinnedMeshes, 12 bones');
      return rig;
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
      const backDist = 0.35 * Math.min(1, d * 4) + 15.5 * easeOut;
      const upDist = 11.5 * easeOut;
      const sideArc = Math.sin(d * Math.PI * 0.85) * 2.4;
      if (rig.packDirBack && rig.packDirUp && rig.packDirSide) {
        pNode.position
          .copy(rig.packRestPos)
          .addScaledVector(rig.packDirBack, backDist)
          .addScaledVector(rig.packDirUp, upDist)
          .addScaledVector(rig.packDirSide, sideArc);
      } else {
        pNode.position.set(
          rig.packRestPos.x + sideArc,
          rig.packRestPos.y + backDist,
          rig.packRestPos.z + upDist
        );
      }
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
    if (rig.elbowAxis === 'auto' && rig.elbowAxisL && rig.elbowAxisR) {
      const ax = isLeft ? rig.elbowAxisL : rig.elbowAxisR;
      _axis.copy(ax).applyQuaternion(joint.modelToParent).normalize();
      _qDelta.setFromAxisAngle(_axis, bend);
      joint.node.quaternion.copy(_qDelta).multiply(joint.rest);
    } else if (rig.elbowAxis === 'y') {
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
    // Auto-skinned static meshes use cleaner, tighter joint limits to prevent polygon stretching at hips/shoulders!
    const skinAmp = rig.isAutoSkinned ? 0.52 : 1.0;
    const legSpread = (rig.isAutoSkinned ? 0.04 : 0.24) - 0.03 * w * skinAmp + 0.06 * ld * skinAmp;
    const hipL = (-0.78 * w * s - 0.68 * ld) * skinAmp;
    const hipR = (0.78 * w * s - 0.68 * ld) * skinAmp;
    const kneeL = (liftL * 1.22 * w + (rig.isAutoSkinned ? 0.02 : 0.12) + 1.28 * ld) * skinAmp;
    const kneeR = (liftR * 1.22 * w + (rig.isAutoSkinned ? 0.02 : 0.12) + 1.28 * ld) * skinAmp;
    const ankL = -0.26 * w * s + liftL * 0.22 * w - 0.35 * ld;
    const ankR = 0.26 * w * s + liftR * 0.22 * w - 0.35 * ld;

    rotateJointModelSpace(rig.thighL, hipL, 0.15 * skinAmp, legSpread);
    rotateJointModelSpace(rig.thighR, hipR, -0.15 * skinAmp, -legSpread);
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
    const armOut = (rig.isAutoSkinned ? 0.04 : 0.22 * (1 - w) + 0.18 * w + 0.18 * ld);
    const armSwingL = (0.62 * w * s + 0.24 * ld) * skinAmp;
    const armSwingR = (-0.62 * w * s + 0.24 * ld) * skinAmp;
    const armYawL = (0.06 + Math.max(0, -s) * 0.16) * w * skinAmp;
    const armYawR = -(0.06 + Math.max(0, s) * 0.16) * w * skinAmp;
    rotateJointModelSpace(rig.armL, armSwingL, armYawL, armBase + armOut + breath * 0.35);
    rotateJointModelSpace(rig.armR, armSwingR, armYawR, -armBase - armOut - breath * 0.35);

    // NATURAL RUNNING ELBOW PUMP + braced elbows on landing
    const elbowL = (rig.isAutoSkinned ? 0.06 : 0.28) + ((0.68 + Math.max(0, -s) * 0.44) * w + 0.45 * ld) * skinAmp;
    const elbowR = (rig.isAutoSkinned ? 0.06 : 0.28) + ((0.68 + Math.max(0, s) * 0.44) * w + 0.45 * ld) * skinAmp;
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
  const airAmp = rig.isAutoSkinned ? 0.38 : 1.0;
  rotateJointModelSpace(rig.shoulderL, (0.06 * cruiseAmt - 0.12 * tk) * airAmp, -0.08 * cruiseAmt * airAmp, (0.08 + 0.12 * tk) * airAmp);
  rotateJointModelSpace(rig.shoulderR, (0.06 * cruiseAmt - 0.12 * tk) * airAmp, 0.08 * cruiseAmt * airAmp, -(0.08 + 0.12 * tk) * airAmp);

  // ARMS: Burst wide & back dramatically on takeoff -> settle into Hover/Cruise!
  const armOutL = (0.42 * hoverAmt + 0.36 * cruiseAmt + 0.26 * tk) * airAmp;
  const armOutR = (0.46 * hoverAmt + 0.36 * cruiseAmt + 0.26 * tk) * airAmp;
  const armL_Pitch = (-0.18 * hoverAmt + (0.56 + boost * 0.18) * cruiseAmt + 0.42 * tk + windFlutter) * airAmp;
  const armR_Pitch = (0.22 * hoverAmt + (0.62 + boost * 0.18) * cruiseAmt + 0.42 * tk - windFlutter) * airAmp;

  rotateJointModelSpace(rig.armL, armL_Pitch, 0.12 * hoverAmt * airAmp, armBase + armOutL + breath);
  rotateJointModelSpace(rig.armR, armR_Pitch, -0.12 * hoverAmt * airAmp, -armBase - armOutR - breath);

  // FOREARMS & WRISTS: Clean forward bend + natural poised fists in flight
  const elbowL = (0.54 * hoverAmt + (0.34 + boost * 0.1) * cruiseAmt + 0.24 * tk) * airAmp;
  const elbowR = (0.4 * hoverAmt + (0.34 + boost * 0.1) * cruiseAmt + 0.24 * tk) * airAmp;
  bendForearm(rig.forearmL, elbowL, 0.12 * hoverAmt * airAmp, true);
  bendForearm(rig.forearmR, elbowR, -0.12 * hoverAmt * airAmp, false);
  rotateJointModelSpace(rig.wristL, -0.12 * hoverAmt + 0.15 * cruiseAmt, 0.1, -0.08);
  rotateJointModelSpace(rig.wristR, -0.12 * hoverAmt + 0.15 * cruiseAmt, -0.1, 0.08);
  for (const f of rig.fingersL) rotateJointModelSpace(f, 0, 0, -0.58 - 0.2 * tk);
  for (const f of rig.fingersR) rotateJointModelSpace(f, 0, 0, 0.58 + 0.2 * tk);

  // LEGS: Wide real-life Gunpla / EXVS aerial stance (streamlined launch tuck on takeoff!)
  const flySpreadL = (0.26 * hoverAmt + 0.2 * cruiseAmt) * airAmp;
  const flySpreadR = (0.24 * hoverAmt + 0.2 * cruiseAmt) * airAmp;
  const hipL = (-0.48 * hoverAmt + (0.26 + boost * 0.1) * cruiseAmt - 0.18 * tk + sway) * airAmp;
  const hipR = (0.18 * hoverAmt + (0.4 + boost * 0.1) * cruiseAmt + 0.24 * tk - sway) * airAmp;
  const kneeL = (0.96 * hoverAmt + 0.32 * cruiseAmt + 0.32 * tk) * airAmp;
  const kneeR = (0.34 * hoverAmt + 0.14 * cruiseAmt + 0.12 * tk) * airAmp;
  const ankL = 0.5 * hoverAmt + 0.64 * cruiseAmt + 0.25 * tk;
  const ankR = 0.42 * hoverAmt + 0.64 * cruiseAmt + 0.25 * tk;

  rotateJointModelSpace(rig.thighL, hipL, (0.16 * hoverAmt + 0.08 * cruiseAmt) * airAmp, flySpreadL);
  rotateJointModelSpace(rig.thighR, hipR, -(0.16 * hoverAmt + 0.08 * cruiseAmt) * airAmp, -flySpreadR);
  rotateJointModelSpace(rig.shinL, kneeL, 0, 0);
  rotateJointModelSpace(rig.shinR, kneeR, 0, 0);
  rotateJointModelSpace(rig.ankleL, ankL, 0, 0);
  rotateJointModelSpace(rig.ankleR, ankR, 0, 0);
  setWaistSkirts(hipL, hipR, flySpreadL, flySpreadR, windFlutter * 1.5);

  // SPINE, CHEST & HEAD: Heroic skyward arch on takeoff launch!
  rotateJointModelSpace(rig.spine, (0.06 * hoverAmt + 0.16 * cruiseAmt - 0.22 * tk + breath * 0.5) * airAmp, 0.06 * hoverAmt * airAmp, 0);
  rotateJointModelSpace(rig.chest, (0.05 * cruiseAmt + boost * 0.06 - 0.12 * tk) * airAmp, -0.06 * hoverAmt * airAmp, 0);
  rotateJointModelSpace(rig.head, (-0.14 * hoverAmt - (0.52 + boost * 0.12) * cruiseAmt - 0.22 * tk) * airAmp, 0, 0);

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
    if (rig.elbowAxis === 'auto' && rig.elbowAxisL && rig.elbowAxisR) {
      const ax = isLeft ? rig.elbowAxisL : rig.elbowAxisR;
      _axis.copy(ax).applyQuaternion(joint.modelToParent).normalize();
      _qDelta.setFromAxisAngle(_axis, bend);
      const targetQ = _qDelta.clone().multiply(joint.rest);
      joint.node.quaternion.slerp(targetQ, blend);
    } else if (rig.elbowAxis === 'y') {
      blendJointModelSpace(joint, 0, isLeft ? -bend : bend, 0, blend);
    } else {
      blendJointModelSpace(joint, -bend, 0, 0, blend);
    }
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

/**
 * Toggles native GLB weapon bones based on the user's equipped weapon IDs.
 * Returns the list of weapon defs that need a procedural 3D weapon mesh (cross-model / unrigged).
 */
export function syncNativeWeapons(rig, equippedIds, modelId, weaponInventory) {
  const fallbackWeapons = [];
  if (!rig || !rig.weaponBones) {
    for (const id of equippedIds || []) {
      const def = weaponInventory.find((w) => w.id === id);
      if (def) fallbackWeapons.push(def);
    }
    return fallbackWeapons;
  }

  // First detach/hide all native weapon bones
  for (const key of Object.keys(rig.weaponBones)) {
    const wb = rig.weaponBones[key];
    wb.node.scale.setScalar(0.0001);
    wb.node.position.copy(wb.restPos);
    wb.node.quaternion.copy(wb.restQuat);
  }
  rig.activeNativeWeapons = [];

  for (const id of equippedIds || []) {
    const def = weaponInventory.find((w) => w.id === id);
    if (!def) continue;

    let matchedNative = false;
    if (def.ownerId === modelId && def.boneKeys && def.boneKeys.length > 0) {
      for (const bk of def.boneKeys) {
        const wb = rig.weaponBones[bk];
        if (wb) {
          wb.node.scale.copy(wb.restScale);
          rig.activeNativeWeapons.push({ ...wb, slot: def.slot });
          matchedNative = true;
        }
      }
    }
    if (!matchedNative) {
      fallbackWeapons.push(def);
    }
  }
  return fallbackWeapons;
}

const _wpPos = new THREE.Vector3();
const _wpQuat = new THREE.Quaternion();
const _wpParentQuat = new THREE.Quaternion();

/**
 * Keeps snapped native GLB weapons locked cleanly into the active Gundam's hand socket every frame.
 */
export function snapActiveNativeWeapons(rig) {
  if (!rig || !rig.activeNativeWeapons || rig.activeNativeWeapons.length === 0) return;
  for (const aw of rig.activeNativeWeapons) {
    if (!aw.snapToHand) continue;
    const handJoint = aw.slot === 'leftHand' ? rig.wristL || rig.forearmL : rig.wristR || rig.forearmR;
    if (!handJoint || !handJoint.node || !aw.node.parent) continue;

    handJoint.node.updateWorldMatrix(true, false);
    aw.node.parent.updateWorldMatrix(true, false);

    handJoint.node.getWorldPosition(_wpPos);
    handJoint.node.getWorldQuaternion(_wpQuat);
    aw.node.parent.getWorldQuaternion(_wpParentQuat);

    aw.node.position.copy(aw.node.parent.worldToLocal(_wpPos.clone()));
    aw.node.quaternion.copy(_wpParentQuat.invert().multiply(_wpQuat));
  }
}
