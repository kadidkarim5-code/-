import * as THREE from 'three';
import type { TacticalTextureSet } from './tacticalTextures';

export interface CoverBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

export interface PistolRig {
  root: THREE.Group;
  slideGroup: THREE.Group;
  magGroup: THREE.Group;
  hammer: THREE.Mesh;
  trigger: THREE.Mesh;
  leftHand: THREE.Group;
  muzzleFlash: THREE.Group;
  muzzleLight: THREE.PointLight;
  muzzleAnchor: THREE.Object3D;
  ejectAnchor: THREE.Object3D;
  dispose: () => void;
}

export interface KnifeRig {
  root: THREE.Group;
  bladePivot: THREE.Group;
  trailMesh: THREE.Mesh;
  dispose: () => void;
}

export interface EnemyRig {
  root: THREE.Group;
  head: THREE.Group;
  torso: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  gunArm: THREE.Group;
  muzzleGlow: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  hitMeshes: THREE.Object3D[];
  disposeUnique: () => void;
}

interface SharedEnemyAssets {
  geometries: {
    thigh: THREE.BoxGeometry;
    knee: THREE.BoxGeometry;
    shin: THREE.BoxGeometry;
    boot: THREE.BoxGeometry;
    chest: THREE.BoxGeometry;
    plate: THREE.BoxGeometry;
    pouch: THREE.BoxGeometry;
    shoulder: THREE.BoxGeometry;
    skull: THREE.BoxGeometry;
    helmet: THREE.SphereGeometry;
    visor: THREE.BoxGeometry;
    mask: THREE.BoxGeometry;
    arm: THREE.BoxGeometry;
    gunStd: THREE.BoxGeometry;
    gunRush: THREE.BoxGeometry;
    barrelTip: THREE.CylinderGeometry;
    muzzleGlow: THREE.SphereGeometry;
    hpBg: THREE.PlaneGeometry;
    hpFill: THREE.PlaneGeometry;
    shadow: THREE.CircleGeometry;
  };
  materials: {
    uniformStd: THREE.MeshStandardMaterial;
    uniformRush: THREE.MeshStandardMaterial;
    armorStd: THREE.MeshStandardMaterial;
    armorRush: THREE.MeshStandardMaterial;
    helmetStd: THREE.MeshStandardMaterial;
    helmetRush: THREE.MeshStandardMaterial;
    visorStd: THREE.MeshStandardMaterial;
    visorRush: THREE.MeshStandardMaterial;
    skin: THREE.MeshStandardMaterial;
    boot: THREE.MeshStandardMaterial;
    gun: THREE.MeshStandardMaterial;
    hpBg: THREE.MeshBasicMaterial;
    hpFill: THREE.MeshBasicMaterial;
    shadow: THREE.MeshBasicMaterial;
  };
}

let cachedEnemyAssets: SharedEnemyAssets | null = null;

function getSharedEnemyAssets(): SharedEnemyAssets {
  if (cachedEnemyAssets) return cachedEnemyAssets;
  cachedEnemyAssets = {
    geometries: {
      thigh: new THREE.BoxGeometry(0.19, 0.46, 0.21),
      knee: new THREE.BoxGeometry(0.17, 0.12, 0.08),
      shin: new THREE.BoxGeometry(0.16, 0.36, 0.18),
      boot: new THREE.BoxGeometry(0.17, 0.14, 0.27),
      chest: new THREE.BoxGeometry(0.46, 0.56, 0.28),
      plate: new THREE.BoxGeometry(0.42, 0.42, 0.32),
      pouch: new THREE.BoxGeometry(0.09, 0.12, 0.07),
      shoulder: new THREE.BoxGeometry(0.14, 0.18, 0.24),
      skull: new THREE.BoxGeometry(0.24, 0.26, 0.24),
      helmet: new THREE.SphereGeometry(0.165, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      visor: new THREE.BoxGeometry(0.23, 0.085, 0.12),
      mask: new THREE.BoxGeometry(0.22, 0.1, 0.16),
      arm: new THREE.BoxGeometry(0.13, 0.13, 0.42),
      gunStd: new THREE.BoxGeometry(0.06, 0.11, 0.62),
      gunRush: new THREE.BoxGeometry(0.06, 0.11, 0.38),
      barrelTip: new THREE.CylinderGeometry(0.015, 0.015, 0.18, 8),
      muzzleGlow: new THREE.SphereGeometry(0.07, 8, 8),
      hpBg: new THREE.PlaneGeometry(0.62, 0.075),
      hpFill: new THREE.PlaneGeometry(0.58, 0.045),
      shadow: new THREE.CircleGeometry(0.46, 12),
    },
    materials: {
      uniformStd: new THREE.MeshStandardMaterial({ color: 0x2e3531, roughness: 0.88, metalness: 0.05 }),
      uniformRush: new THREE.MeshStandardMaterial({ color: 0x452222, roughness: 0.88, metalness: 0.05 }),
      armorStd: new THREE.MeshStandardMaterial({ color: 0x1a1e22, roughness: 0.56, metalness: 0.35 }),
      armorRush: new THREE.MeshStandardMaterial({ color: 0x201515, roughness: 0.56, metalness: 0.35 }),
      helmetStd: new THREE.MeshStandardMaterial({ color: 0x252b2a, roughness: 0.42, metalness: 0.4 }),
      helmetRush: new THREE.MeshStandardMaterial({ color: 0x2b1515, roughness: 0.42, metalness: 0.4 }),
      visorStd: new THREE.MeshStandardMaterial({
        color: 0x18222c,
        emissive: 0x0a1c28,
        emissiveIntensity: 0.35,
        roughness: 0.14,
        metalness: 0.9,
      }),
      visorRush: new THREE.MeshStandardMaterial({
        color: 0xff2a36,
        emissive: 0xff1e2d,
        emissiveIntensity: 1.5,
        roughness: 0.14,
        metalness: 0.9,
      }),
      skin: new THREE.MeshStandardMaterial({ color: 0xa47b5c, roughness: 0.78 }),
      boot: new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.65, metalness: 0.25 }),
      gun: new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.32, metalness: 0.86 }),
      hpBg: new THREE.MeshBasicMaterial({ color: 0x090b0f, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
      hpFill: new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
      shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false }),
    },
  };
  return cachedEnemyAssets;
}

export function disposeSharedEnemyAssets() {
  if (!cachedEnemyAssets) return;
  Object.values(cachedEnemyAssets.geometries).forEach((g) => g.dispose());
  Object.values(cachedEnemyAssets.materials).forEach((m) => m.dispose());
  cachedEnemyAssets = null;
}

export const ARENA_HALF_SIZE = 22;

function tagDisposeCollector(root: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geos.add(obj.geometry);
      if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
      else mats.add(obj.material);
    }
  });
  return () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };
}

/**
 * Composite multi-part realistic tactical 9mm pistol with:
 * - Stippled matte polymer frame, beveled grip, flared magwell & Picatinny rail
 * - Reciprocating brushed gunmetal slide with serrations, ejection cutout & tritium night sights
 * - Stainless steel barrel + chrome chamber hood visible on slide lock-back
 * - Removable magazine with visible brass 9mm cartridges
 * - Gloved right hand + animated left reload support hand
 * - Multi-plane muzzle flash star + dynamic bounce light
 */
export function createFirstPersonPistol(textures: TacticalTextureSet): PistolRig {
  const root = new THREE.Group();

  const polymerMat = new THREE.MeshStandardMaterial({
    color: 0x1c1e22,
    roughness: 0.82,
    metalness: 0.12,
    bumpMap: textures.gripMap,
    bumpScale: 0.008,
  });
  const slideMat = new THREE.MeshPhysicalMaterial({
    color: 0x2c323b,
    map: textures.gunmetalMap,
    roughness: 0.24,
    metalness: 0.92,
    clearcoat: 0.3,
    clearcoatRoughness: 0.35,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xd0d6de,
    roughness: 0.16,
    metalness: 0.96,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x181b20,
    roughness: 0.35,
    metalness: 0.88,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd6ad55,
    roughness: 0.26,
    metalness: 0.94,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xb87342,
    roughness: 0.3,
    metalness: 0.9,
  });
  const tritiumMat = new THREE.MeshStandardMaterial({
    color: 0x7cff9d,
    emissive: 0x22ff6a,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x262925,
    roughness: 0.88,
    metalness: 0.05,
  });
  const knuckleMat = new THREE.MeshStandardMaterial({
    color: 0x111316,
    roughness: 0.38,
    metalness: 0.5,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x3b3f36,
    roughness: 0.92,
    metalness: 0.02,
  });

  // Polymer Lower Frame
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.044, 0.36), polymerMat);
  frame.position.set(0, -0.008, -0.04);
  root.add(frame);

  // Sculpted Grip (angled rearward realistically)
  const gripGroup = new THREE.Group();
  gripGroup.position.set(0, -0.032, 0.075);
  gripGroup.rotation.x = 0.24;
  const gripBody = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.195, 0.082), polymerMat);
  gripBody.position.set(0, -0.088, 0);
  gripGroup.add(gripBody);

  // Flared tactical magwell collar
  const magwell = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.022, 0.094), darkMetalMat);
  magwell.position.set(0, -0.184, 0);
  gripGroup.add(magwell);

  // Beaver tail tang
  const beaver = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.026, 0.055), polymerMat);
  beaver.position.set(0, 0.025, 0.046);
  beaver.rotation.x = -0.35;
  gripGroup.add(beaver);
  root.add(gripGroup);

  // Trigger guard & articulated trigger
  const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.014, 0.105), polymerMat);
  guardBottom.position.set(0, -0.088, -0.015);
  const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.062, 0.016), polymerMat);
  guardFront.position.set(0, -0.058, -0.062);
  root.add(guardBottom, guardFront);

  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.044, 0.016), darkMetalMat);
  trigger.position.set(0, -0.048, 0.0);
  trigger.rotation.x = 0.22;
  root.add(trigger);

  // Under-barrel Picatinny accessory rail & tactical laser/light module
  const tacLight = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.036, 0.115), darkMetalMat);
  tacLight.position.set(0, -0.046, -0.155);
  root.add(tacLight);
  const tacLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.013, 0.008, 16),
    new THREE.MeshStandardMaterial({
      color: 0xeef6ff,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.4,
      roughness: 0.1,
      metalness: 0.9,
    }),
  );
  tacLens.rotation.x = Math.PI / 2;
  tacLens.position.set(0, -0.046, -0.214);
  root.add(tacLens);

  // Micro green laser emitter dot under lens
  const laserDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.004, 8),
    new THREE.MeshBasicMaterial({ color: 0x34ff78 }),
  );
  laserDot.position.set(0, -0.061, -0.214);
  laserDot.rotation.y = Math.PI;
  root.add(laserDot);

  // Stainless steel fixed barrel + threaded muzzle crown (exposed when slide racks back!)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 16), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.036, -0.095);
  root.add(barrel);

  const bore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.01, 0.01, 0.02, 12),
    new THREE.MeshBasicMaterial({ color: 0x050506 }),
  );
  bore.rotation.x = Math.PI / 2;
  bore.position.set(0, 0.036, -0.232);
  root.add(bore);

  const chamberHood = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.032, 0.088), steelMat);
  chamberHood.position.set(0, 0.036, 0.01);
  root.add(chamberHood);

  // External serrated hammer
  const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.036, 0.022), steelMat);
  hammer.position.set(0, 0.032, 0.132);
  hammer.rotation.x = -0.5;
  root.add(hammer);

  // Reciprocating Slide Group (beveled extruded profile + serrations + tritium sights!)
  const slideGroup = new THREE.Group();
  const slideShape = new THREE.Shape();
  slideShape.moveTo(-0.029, 0);
  slideShape.lineTo(0.029, 0);
  slideShape.lineTo(0.029, 0.044);
  slideShape.lineTo(0.02, 0.056);
  slideShape.lineTo(-0.02, 0.056);
  slideShape.lineTo(-0.029, 0.044);
  slideShape.closePath();
  const slideGeo = new THREE.ExtrudeGeometry(slideShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  slideGeo.translate(0, 0, -0.218);
  const slideBody = new THREE.Mesh(slideGeo, slideMat);
  slideBody.position.set(0, 0.008, 0);
  slideGroup.add(slideBody);

  // Rear & Front cocking serrations (tactile machined ridges)
  for (let i = 0; i < 6; i++) {
    const serRear = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.034, 0.005), darkMetalMat);
    serRear.position.set(0, 0.032, 0.052 + i * 0.011);
    slideGroup.add(serRear);
  }
  for (let i = 0; i < 4; i++) {
    const serFront = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.032, 0.005), darkMetalMat);
    serFront.position.set(0, 0.032, -0.175 + i * 0.011);
    slideGroup.add(serFront);
  }

  // Simulated ejection port darkening plate on the right side
  const ejectionPort = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.072), darkMetalMat);
  ejectionPort.position.set(0.029, 0.046, 0.006);
  slideGroup.add(ejectionPort);

  // Tritium 3-Dot Night Sights (Front post + Rear notch)
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.018, 0.014), darkMetalMat);
  frontSight.position.set(0, 0.07, -0.205);
  const frontDot = new THREE.Mesh(new THREE.CircleGeometry(0.0032, 10), tritiumMat);
  frontDot.position.set(0, 0.072, -0.197);
  slideGroup.add(frontSight, frontDot);

  const rearL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.02), darkMetalMat);
  rearL.position.set(-0.016, 0.07, 0.106);
  const rearR = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.02), darkMetalMat);
  rearR.position.set(0.016, 0.07, 0.106);
  const rearDotL = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 10), tritiumMat);
  rearDotL.position.set(-0.016, 0.072, 0.117);
  const rearDotR = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 10), tritiumMat);
  rearDotR.position.set(0.016, 0.072, 0.117);
  slideGroup.add(rearL, rearR, rearDotL, rearDotR);

  root.add(slideGroup);

  // Detachable Magazine Group with visible brass 9mm round at the top!
  const magGroup = new THREE.Group();
  magGroup.position.set(0, -0.032, 0.075);
  magGroup.rotation.x = 0.24;
  const magBody = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.195, 0.07), darkMetalMat);
  magBody.position.set(0, -0.095, 0);
  const magFloorplate = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.02, 0.088), polymerMat);
  magFloorplate.position.set(0, -0.198, 0.004);
  const magBrass = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.052, 10), brassMat);
  magBrass.rotation.x = Math.PI / 2;
  magBrass.position.set(0, 0.006, 0);
  const magBullet = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), copperMat);
  magBullet.scale.set(1, 1, 1.45);
  magBullet.position.set(0, 0.006, -0.03);
  magGroup.add(magBody, magFloorplate, magBrass, magBullet);
  root.add(magGroup);

  // Tactical Gloved Right Hand + Forearm Sleeve
  const rightHand = new THREE.Group();
  const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.125, 0.13), gloveMat);
  rPalm.position.set(0.012, -0.115, 0.105);
  rPalm.rotation.x = 0.2;
  const rKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.025, 0.095), knuckleMat);
  rKnuckle.position.set(0.046, -0.078, 0.085);
  rKnuckle.rotation.x = 0.2;
  const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.42, 12), sleeveMat);
  rForearm.rotation.x = Math.PI / 2 - 0.14;
  rForearm.position.set(0.055, -0.165, 0.34);
  rightHand.add(rPalm, rKnuckle, rForearm);
  root.add(rightHand);

  // Animated Left Support Hand (moves dynamically to drop/insert mag & rack slide!)
  const leftHand = new THREE.Group();
  const lPalm = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.11, 0.12), gloveMat);
  lPalm.position.set(-0.042, -0.12, 0.08);
  lPalm.rotation.z = 0.22;
  const lKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.085, 0.09), knuckleMat);
  lKnuckle.position.set(-0.082, -0.11, 0.065);
  const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.065, 0.42, 12), sleeveMat);
  lForearm.rotation.x = Math.PI / 2 - 0.1;
  lForearm.rotation.z = 0.38;
  lForearm.position.set(-0.18, -0.18, 0.32);
  leftHand.add(lPalm, lKnuckle, lForearm);
  root.add(leftHand);

  // Multi-Plane Star Muzzle Flash + Dynamic Light Bounce
  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.set(0, 0.036, -0.27);
  muzzleFlash.visible = false;
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd17c,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flashCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const f1 = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.09), flashMat);
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.09), flashMat);
  f2.rotation.z = Math.PI / 2;
  const f3 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), flashMat);
  f3.rotation.y = Math.PI / 2;
  const fCore = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), flashCoreMat);
  muzzleFlash.add(f1, f2, f3, fCore);
  root.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffb85a, 0, 12, 2);
  muzzleLight.position.set(0, 0.05, -0.35);
  root.add(muzzleLight);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.036, -0.25);
  root.add(muzzleAnchor);

  const ejectAnchor = new THREE.Object3D();
  ejectAnchor.position.set(0.045, 0.055, 0.005);
  root.add(ejectAnchor);

  return {
    root,
    slideGroup,
    magGroup,
    hammer,
    trigger,
    leftHand,
    muzzleFlash,
    muzzleLight,
    muzzleAnchor,
    ejectAnchor,
    dispose: tagDisposeCollector(root),
  };
}

/**
 * Composite multi-part Tactical Tanto Combat Knife with Damascus-gloss blade,
 * serrated spine, aluminum crossguard, ribbed G10 grip, glass breaker, and gloved hand.
 */
export function createFirstPersonKnife(textures: TacticalTextureSet): KnifeRig {
  const root = new THREE.Group();
  const bladePivot = new THREE.Group();
  root.add(bladePivot);

  const steelMat = new THREE.MeshPhysicalMaterial({
    color: 0xd5dbe3,
    roughness: 0.15,
    metalness: 0.96,
    clearcoat: 0.45,
    clearcoatRoughness: 0.15,
  });
  const spineMat = new THREE.MeshStandardMaterial({
    color: 0x3b414a,
    roughness: 0.35,
    metalness: 0.9,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x222624,
    roughness: 0.85,
    metalness: 0.08,
    bumpMap: textures.gripMap,
    bumpScale: 0.012,
  });
  const guardMat = new THREE.MeshStandardMaterial({
    color: 0x16191d,
    roughness: 0.3,
    metalness: 0.9,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x262925,
    roughness: 0.88,
    metalness: 0.05,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x3b3f36,
    roughness: 0.92,
    metalness: 0.02,
  });

  // Curved Tanto / Clip-point blade profile (heroic high-detail silhouette)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.028);
  bladeShape.lineTo(0.28, -0.024);
  bladeShape.lineTo(0.39, 0.022); // lethal tanto tip
  bladeShape.lineTo(0.31, 0.048);
  bladeShape.lineTo(0, 0.042);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  bladeGeo.translate(0, 0, -0.005);
  const blade = new THREE.Mesh(bladeGeo, steelMat);
  blade.rotation.y = Math.PI / 2;
  blade.position.set(0, 0.018, -0.045);
  bladePivot.add(blade);

  // Dark brushed fuller groove along blade
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.22), spineMat);
  fuller.position.set(0, 0.042, -0.17);
  bladePivot.add(fuller);

  // Crossguard
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.092, 0.024), guardMat);
  guard.position.set(0, 0.02, -0.035);
  bladePivot.add(guard);

  // Ergonomic ribbed G10 handle
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.046, 0.175), gripMat);
  handle.position.set(0, 0.02, 0.06);
  bladePivot.add(handle);

  // Glass breaker pommel
  const pommel = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.036, 4), guardMat);
  pommel.rotation.x = Math.PI / 2;
  pommel.position.set(0, 0.02, 0.165);
  bladePivot.add(pommel);

  // Gloved tactical hand gripping knife
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.095, 0.12), gloveMat);
  palm.position.set(0.012, 0.012, 0.07);
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.42, 12), sleeveMat);
  forearm.rotation.x = Math.PI / 2 - 0.1;
  forearm.position.set(0.065, -0.065, 0.3);
  bladePivot.add(palm, forearm);

  // Subtle metallic slash arc ribbon (flashes during attack!)
  const trailGeo = new THREE.RingGeometry(0.24, 0.44, 24, 1, -Math.PI * 0.4, Math.PI * 0.8);
  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xe2f1ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.position.set(-0.08, 0.06, -0.32);
  trailMesh.rotation.x = -Math.PI * 0.25;
  bladePivot.add(trailMesh);

  return {
    root,
    bladePivot,
    trailMesh,
    dispose: tagDisposeCollector(root),
  };
}

/**
 * Composite 12-part tactical enemy operative with bottom-center ground pivot (`y = 0`).
 * Shares cached geometries & materials across ALL waves to prevent mobile WebGL VRAM crashes!
 */
export function createEnemyOperative(enemyId: number, isRusher: boolean): EnemyRig {
  const shared = getSharedEnemyAssets();
  const G = shared.geometries;
  const M = shared.materials;
  const root = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];

  const uniformMat = isRusher ? M.uniformRush : M.uniformStd;
  const armorMat = isRusher ? M.armorRush : M.armorStd;
  const helmetMat = isRusher ? M.helmetRush : M.helmetStd;
  const visorMat = isRusher ? M.visorRush : M.visorStd;

  const tagHit = (mesh: THREE.Mesh, zone: 'head' | 'body') => {
    mesh.userData = { enemyId, hitZone: zone };
    mesh.castShadow = true;
    hitMeshes.push(mesh);
  };

  // Legs (pivoted at hip y = 0.88 so boots rest flush at y = 0)
  const makeLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, 0.88, 0);
    const thigh = new THREE.Mesh(G.thigh, uniformMat);
    thigh.position.set(0, -0.23, 0);
    tagHit(thigh, 'body');
    const knee = new THREE.Mesh(G.knee, armorMat);
    knee.position.set(0, -0.45, 0.09);
    const shin = new THREE.Mesh(G.shin, uniformMat);
    shin.position.set(0, -0.64, 0);
    tagHit(shin, 'body');
    const boot = new THREE.Mesh(G.boot, M.boot);
    boot.position.set(0, -0.81, 0.04);
    leg.add(thigh, knee, shin, boot);
    return leg;
  };
  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);
  root.add(leftLeg, rightLeg);

  // Armored Torso + Plate Carrier Rig + Pouches
  const torso = new THREE.Group();
  torso.position.set(0, 0.92, 0);
  const chest = new THREE.Mesh(G.chest, uniformMat);
  chest.position.set(0, 0.28, 0);
  tagHit(chest, 'body');
  const plate = new THREE.Mesh(G.plate, armorMat);
  plate.position.set(0, 0.31, 0);
  tagHit(plate, 'body');
  for (let i = -1; i <= 1; i++) {
    const pouch = new THREE.Mesh(G.pouch, armorMat);
    pouch.position.set(i * 0.115, 0.18, 0.17);
    torso.add(pouch);
  }
  const shL = new THREE.Mesh(G.shoulder, armorMat);
  shL.position.set(-0.29, 0.46, 0);
  const shR = new THREE.Mesh(G.shoulder, armorMat);
  shR.position.set(0.29, 0.46, 0);
  torso.add(chest, plate, shL, shR);
  root.add(torso);

  // Head + Ballistic Helmet + Glossy Visor Goggles + Mask
  const head = new THREE.Group();
  head.position.set(0, 1.56, 0);
  const skull = new THREE.Mesh(G.skull, M.skin);
  skull.position.set(0, 0.1, 0);
  tagHit(skull, 'head');
  const helmet = new THREE.Mesh(G.helmet, helmetMat);
  helmet.position.set(0, 0.15, 0);
  tagHit(helmet, 'head');
  const visor = new THREE.Mesh(G.visor, visorMat);
  visor.position.set(0, 0.135, 0.09);
  tagHit(visor, 'head');
  const mask = new THREE.Mesh(G.mask, armorMat);
  mask.position.set(0, 0.035, 0.055);
  tagHit(mask, 'head');
  head.add(skull, helmet, visor, mask);
  root.add(head);

  // Aiming Arm + Dark Tactical Carbine + Unique Telegraph Muzzle Glow material
  const gunArm = new THREE.Group();
  gunArm.position.set(0.28, 1.32, 0.06);
  const arm = new THREE.Mesh(G.arm, uniformMat);
  arm.position.set(0, -0.04, 0.18);
  const gun = new THREE.Mesh(isRusher ? G.gunRush : G.gunStd, M.gun);
  gun.position.set(-0.08, 0.02, isRusher ? 0.34 : 0.46);
  const barrelTip = new THREE.Mesh(G.barrelTip, M.gun);
  barrelTip.rotation.x = Math.PI / 2;
  barrelTip.position.set(-0.08, 0.04, isRusher ? 0.52 : 0.78);
  const muzzleGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff9b40,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleGlow = new THREE.Mesh(G.muzzleGlow, muzzleGlowMat);
  muzzleGlow.position.set(-0.08, 0.04, isRusher ? 0.62 : 0.88);
  gunArm.add(arm, gun, barrelTip, muzzleGlow);
  root.add(gunArm);

  // Floating subtle world-space health bar above operative (only shown after taking damage)
  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 2.02, 0);
  hpBarGroup.visible = false;
  const bg = new THREE.Mesh(G.hpBg, M.hpBg);
  const hpBarFill = new THREE.Mesh(G.hpFill, M.hpFill);
  hpBarFill.position.z = 0.004;
  hpBarGroup.add(bg, hpBarFill);
  root.add(hpBarGroup);

  // Ground contact shadow plane
  const shadowPlane = new THREE.Mesh(G.shadow, M.shadow);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  root.add(shadowPlane);

  return {
    root,
    head,
    torso,
    leftLeg,
    rightLeg,
    gunArm,
    muzzleGlow,
    hpBarFill,
    hpBarGroup,
    hitMeshes,
    disposeUnique: () => {
      muzzleGlowMat.dispose();
    },
  };
}

/**
 * Builds the golden-dusk industrial tactical compound with natural horizon expansion,
 * shipping containers, concrete ballistic barriers, crates, oil barrels, floodlight towers,
 * and distant skyline silhouettes blending into warm atmospheric fog.
 */
export function buildTacticalCompound(
  scene: THREE.Scene,
  textures: TacticalTextureSet,
): { covers: CoverBox[]; shootables: THREE.Object3D[]; dispose: () => void } {
  const group = new THREE.Group();
  const covers: CoverBox[] = [];
  const shootables: THREE.Object3D[] = [];

  // Atmospheric golden-dusk sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(180, 24, 16),
    new THREE.MeshBasicMaterial({ map: textures.skyMap, side: THREE.BackSide, fog: false }),
  );
  group.add(sky);

  // Expansive poured concrete courtyard extending way beyond playable bounds (no floating box!)
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.06,
    roughness: 0.88,
    metalness: 0.05,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  shootables.push(ground);

  const registerCover = (cx: number, cz: number, sx: number, sy: number, sz: number) => {
    covers.push({
      minX: cx - sx / 2,
      maxX: cx + sx / 2,
      minZ: cz - sz / 2,
      maxZ: cz + sz / 2,
      maxY: sy,
    });
  };

  // Corrugated Shipping Containers
  const contRedMat = new THREE.MeshStandardMaterial({
    map: textures.containerRedMap,
    bumpMap: textures.containerBump,
    bumpScale: 0.09,
    roughness: 0.62,
    metalness: 0.42,
  });
  const contOliveMat = new THREE.MeshStandardMaterial({
    map: textures.containerOliveMap,
    bumpMap: textures.containerBump,
    bumpScale: 0.09,
    roughness: 0.68,
    metalness: 0.36,
  });

  const addContainer = (x: number, y: number, z: number, w: number, h: number, d: number, olive: boolean) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), olive ? contOliveMat : contRedMat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    shootables.push(m);
    if (y < 0.2) registerCover(x, z, w, h, d);
  };

  addContainer(-10, 0, -11, 7.2, 2.7, 2.6, false);
  addContainer(-10, 2.7, -11, 7.2, 2.7, 2.6, true); // stacked upper container!
  addContainer(11, 0, -10, 2.6, 2.7, 7.2, true);
  addContainer(-13, 0, 8, 2.6, 2.7, 7.2, true);
  addContainer(12, 0, 10, 7.2, 2.7, 2.6, false);

  // Concrete Jersey Barriers for waist-high tactical peek-and-shoot cover
  const barrierMat = new THREE.MeshStandardMaterial({
    map: textures.wallMap,
    roughness: 0.9,
    metalness: 0.04,
  });
  const addBarrier = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.18, d), barrierMat);
    m.position.set(x, 0.59, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    shootables.push(m);
    registerCover(x, z, w, 1.18, d);
  };
  addBarrier(0, -6.5, 4.4, 0.65);
  addBarrier(-6, -1.5, 0.65, 3.6);
  addBarrier(6.5, -1.0, 0.65, 3.6);
  addBarrier(0, 8.5, 4.8, 0.65);

  // Wooden Military Supply Crates
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.crateMap,
    roughness: 0.85,
    metalness: 0.06,
  });
  const addCrate = (x: number, z: number, s: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
    m.position.set(x, s / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    shootables.push(m);
    registerCover(x, z, s, s, s);
  };
  addCrate(3.4, -6.2, 1.15);
  addCrate(-3.6, -6.2, 1.05);
  addCrate(8.2, 3.2, 1.25);
  addCrate(-8.4, 2.5, 1.25);

  // Hazard Steel Oil Barrels
  const barrelRed = new THREE.MeshStandardMaterial({ color: 0x8f241f, roughness: 0.45, metalness: 0.65 });
  const barrelDark = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.42, metalness: 0.72 });
  const addBarrel = (x: number, z: number, red: boolean) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 14), red ? barrelRed : barrelDark);
    m.position.set(x, 0.525, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    shootables.push(m);
    registerCover(x, z, 0.74, 1.05, 0.74);
  };
  addBarrel(-5.4, -10.8, true);
  addBarrel(-4.6, -11.3, false);
  addBarrel(8.8, -6.4, true);
  addBarrel(8.6, 5.2, false);

  // Perimeter Steel Fence Posts + Floodlight Towers (grounds the outdoor compound!)
  const steelTowerMat = new THREE.MeshStandardMaterial({ color: 0x272c32, roughness: 0.5, metalness: 0.8 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe4b5 });
  const towerPositions: Array<[number, number]> = [
    [-21, -21],
    [21, -21],
    [-21, 21],
    [21, 21],
  ];
  for (const [tx, tz] of towerPositions) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 9.5, 8), steelTowerMat);
    pole.position.set(tx, 4.75, tz);
    pole.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.6), steelTowerMat);
    head.position.set(tx, 9.6, tz);
    head.lookAt(0, 0, 0);
    const bulb = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.25), lampGlowMat);
    bulb.position.set(0, 0, 0.31);
    head.add(bulb);
    group.add(pole, head);
  }

  // Low concrete perimeter curb around playable zone (natural visual boundary)
  const curbMat = new THREE.MeshStandardMaterial({ map: textures.wallMap, roughness: 0.92 });
  const perimWalls: Array<[number, number, number, number]> = [
    [0, -ARENA_HALF_SIZE - 1, 46, 1.2],
    [0, ARENA_HALF_SIZE + 1, 46, 1.2],
    [-ARENA_HALF_SIZE - 1, 0, 1.2, 46],
    [ARENA_HALF_SIZE + 1, 0, 1.2, 46],
  ];
  for (const [px, pz, sx, sz] of perimWalls) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(sx, 2.2, sz), curbMat);
    w.position.set(px, 1.1, pz);
    w.receiveShadow = true;
    group.add(w);
    shootables.push(w);
  }

  // Distant industrial skyline & window-lit warehouse silhouettes extending into horizon fog
  const skylineMat = new THREE.MeshStandardMaterial({
    map: textures.buildingMap,
    emissive: 0xffb36b,
    emissiveMap: textures.buildingMap,
    emissiveIntensity: 0.35,
    roughness: 0.72,
    metalness: 0.32,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1c1e24, roughness: 0.85, metalness: 0.45 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const skylineData: Array<[number, number, number, number, number]> = [
    [-42, -52, 22, 16, 14],
    [-12, -58, 18, 22, 16],
    [22, -54, 26, 14, 15],
    [52, -32, 18, 26, 18],
    [54, 12, 16, 18, 24],
    [40, 48, 24, 14, 16],
    [-20, 56, 28, 19, 14],
    [-52, 26, 18, 24, 20],
    [-52, -16, 16, 15, 22],
  ];
  for (const [bx, bz, bw, bh, bd] of skylineData) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), skylineMat);
    b.position.set(bx, bh / 2, bz);
    group.add(b);
    // Rooftop mechanical parapet & antenna beacon
    const roofBox = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.35, 1.8, bd * 0.35), roofMat);
    roofBox.position.set(bx, bh + 0.9, bz);
    group.add(roofBox);
    if (bh >= 18) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6, 6), roofMat);
      mast.position.set(bx + bw * 0.2, bh + 3, bz);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), beaconMat);
      beacon.position.set(bx + bw * 0.2, bh + 6.1, bz);
      group.add(mast, beacon);
    }
  }

  scene.add(group);
  return { covers, shootables, dispose: tagDisposeCollector(group) };
}
