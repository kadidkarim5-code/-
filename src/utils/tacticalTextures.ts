import * as THREE from 'three';

export interface TacticalTextureSet {
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  wallMap: THREE.CanvasTexture;
  containerRedMap: THREE.CanvasTexture;
  containerOliveMap: THREE.CanvasTexture;
  containerBump: THREE.CanvasTexture;
  crateMap: THREE.CanvasTexture;
  gunmetalMap: THREE.CanvasTexture;
  gripMap: THREE.CanvasTexture;
  skyMap: THREE.CanvasTexture;
  buildingMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createTacticalTextures(maxAnisotropy: number): TacticalTextureSet {
  const textures: THREE.CanvasTexture[] = [];
  const register = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(4, maxAnisotropy);
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // 1. Fine-grain cracked asphalt / courtyard concrete albedo + bump (512px — crisp & 4x lighter VRAM on mobile!)
  const [concC, conc] = makeCanvas(512, 512);
  const [concBC, concB] = makeCanvas(512, 512);
  const rng = seededRandom(42);
  conc.fillStyle = '#474542';
  conc.fillRect(0, 0, 512, 512);
  concB.fillStyle = '#808080';
  concB.fillRect(0, 0, 512, 512);

  // Soft large tonal weathering patches (no blocky squares!)
  for (let i = 0; i < 36; i++) {
    const px = rng() * 512;
    const py = rng() * 512;
    const pr = 22 + rng() * 58;
    const g = conc.createRadialGradient(px, py, 2, px, py, pr);
    const shade = rng() > 0.5 ? 'rgba(92,86,78,0.16)' : 'rgba(32,30,28,0.18)';
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(71,69,66,0)');
    conc.fillStyle = g;
    conc.beginPath();
    conc.arc(px, py, pr, 0, Math.PI * 2);
    conc.fill();
  }
  // Fine asphalt aggregate micro-speckle (1-1.5px)
  for (let i = 0; i < 6500; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const sz = 1 + rng() * 1.1;
    const v = 46 + Math.floor(rng() * 58);
    conc.fillStyle = `rgb(${v + 3},${v},${v - 4})`;
    conc.fillRect(x, y, sz, sz);
    const bv = 100 + Math.floor(rng() * 56);
    concB.fillStyle = `rgb(${bv},${bv},${bv})`;
    concB.fillRect(x, y, sz, sz);
  }
  // Subtle concrete slab seams
  conc.strokeStyle = 'rgba(22,20,18,0.52)';
  conc.lineWidth = 2;
  concB.strokeStyle = '#383838';
  concB.lineWidth = 2.5;
  for (let g = 0; g < 512; g += 256) {
    conc.beginPath();
    conc.moveTo(g, 0);
    conc.lineTo(g, 512);
    conc.stroke();
    conc.beginPath();
    conc.moveTo(0, g);
    conc.lineTo(512, g);
    conc.stroke();
    concB.beginPath();
    concB.moveTo(g, 0);
    concB.lineTo(g, 512);
    concB.stroke();
    concB.beginPath();
    concB.moveTo(0, g);
    concB.lineTo(512, g);
    concB.stroke();
  }
  // Fine asphalt hairline cracks
  conc.strokeStyle = 'rgba(18,17,15,0.48)';
  conc.lineWidth = 1.2;
  for (let c = 0; c < 8; c++) {
    let cx = rng() * 512;
    let cy = rng() * 512;
    conc.beginPath();
    conc.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rng() - 0.5) * 38;
      cy += (rng() - 0.5) * 38;
      conc.lineTo(cx, cy);
    }
    conc.stroke();
  }
  // Crisp faint weathered lane stripe
  conc.fillStyle = 'rgba(218, 174, 72, 0.28)';
  conc.fillRect(8, 248, 496, 8);

  const concreteMap = register(concC, true, 18, 18);
  const concreteBump = register(concBC, false, 18, 18);

  // 2. Weathered ballistic concrete barrier texture
  const [wallC, wall] = makeCanvas(256, 256);
  const wrng = seededRandom(11);
  wall.fillStyle = '#8b8378';
  wall.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = wrng() * 256;
    const y = wrng() * 256;
    const v = 105 + Math.floor(wrng() * 58);
    wall.fillStyle = `rgba(${v + 4},${v},${v - 8},0.55)`;
    wall.fillRect(x, y, 2 + wrng() * 4, 2 + wrng() * 3);
  }
  // Bottom dirt grime gradient
  const grime = wall.createLinearGradient(0, 150, 0, 256);
  grime.addColorStop(0, 'rgba(55,44,32,0)');
  grime.addColorStop(1, 'rgba(42,34,25,0.62)');
  wall.fillStyle = grime;
  wall.fillRect(0, 150, 256, 106);
  // Subtle hazard stripe
  wall.fillStyle = 'rgba(212,158,42,0.55)';
  for (let x = -32; x < 280; x += 36) {
    wall.beginPath();
    wall.moveTo(x, 212);
    wall.lineTo(x + 18, 212);
    wall.lineTo(x + 8, 232);
    wall.lineTo(x - 10, 232);
    wall.closePath();
    wall.fill();
  }
  const wallMap = register(wallC, true, 1, 1);

  // 3. Corrugated shipping container albedo + bump
  const makeContainer = (base: string, dark: string, rust: string, code: string) => {
    const [c, ctx] = makeCanvas(512, 256);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 18) {
      ctx.fillStyle = dark;
      ctx.fillRect(x, 0, 6, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x + 6, 0, 4, 256);
    }
    const r = seededRandom(code.charCodeAt(0) * 19);
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = rust;
      ctx.globalAlpha = 0.08 + r() * 0.22;
      ctx.fillRect(r() * 512, r() * 256, 8 + r() * 26, 4 + r() * 34);
    }
    ctx.globalAlpha = 1;
    // Steel frame border
    ctx.strokeStyle = 'rgba(15,15,18,0.55)';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 246);
    // Stencil unit code
    ctx.fillStyle = 'rgba(242,238,226,0.55)';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(code, 36, 58);
    return register(c, true, 1, 1);
  };

  const containerRedMap = makeContainer('#7c2d23', '#5a1e16', '#3d1c10', 'SEC-04A');
  const containerOliveMap = makeContainer('#43503b', '#2e3828', '#52341c', 'TAC-12B');

  const [contBC, contB] = makeCanvas(256, 128);
  for (let x = 0; x < 256; x += 9) {
    contB.fillStyle = '#383838';
    contB.fillRect(x, 0, 3, 128);
    contB.fillStyle = '#c8c8c8';
    contB.fillRect(x + 3, 0, 3, 128);
    contB.fillStyle = '#7c7c7c';
    contB.fillRect(x + 6, 0, 3, 128);
  }
  const containerBump = register(contBC, false, 2, 1);

  // 4. Military wooden supply crate
  const [crateC, crate] = makeCanvas(256, 256);
  crate.fillStyle = '#7c5d3a';
  crate.fillRect(0, 0, 256, 256);
  const crng = seededRandom(99);
  for (let y = 0; y < 256; y += 32) {
    crate.fillStyle = y % 64 === 0 ? 'rgba(60,40,22,0.16)' : 'rgba(255,225,180,0.06)';
    crate.fillRect(0, y, 256, 30);
    crate.strokeStyle = 'rgba(30,20,10,0.5)';
    crate.lineWidth = 2;
    crate.beginPath();
    crate.moveTo(0, y);
    crate.lineTo(256, y);
    crate.stroke();
  }
  for (let i = 0; i < 400; i++) {
    crate.fillStyle = 'rgba(40,26,12,0.14)';
    crate.fillRect(crng() * 256, crng() * 256, 16 + crng() * 48, 1.5);
  }
  crate.strokeStyle = '#3b2b1a';
  crate.lineWidth = 18;
  crate.strokeRect(9, 9, 238, 238);
  crate.fillStyle = 'rgba(24,22,18,0.68)';
  crate.font = 'bold 28px monospace';
  crate.fillText('9MM', 96, 136);
  const crateMap = register(crateC, true, 1, 1);

  // 5. Brushed nitride gunmetal slide texture
  const [gmC, gm] = makeCanvas(256, 256);
  gm.fillStyle = '#252930';
  gm.fillRect(0, 0, 256, 256);
  const grng = seededRandom(77);
  for (let y = 0; y < 256; y++) {
    const shade = 28 + Math.floor(grng() * 26);
    gm.fillStyle = `rgb(${shade},${shade + 3},${shade + 8})`;
    gm.fillRect(0, y, 256, 1);
  }
  for (let i = 0; i < 320; i++) {
    gm.fillStyle = 'rgba(180,195,215,0.08)';
    gm.fillRect(grng() * 256, grng() * 256, 18 + grng() * 48, 1);
  }
  const gunmetalMap = register(gmC, true, 1, 1);

  // 6. Stippled polymer pistol grip bump map
  const [gpC, gp] = makeCanvas(128, 128);
  gp.fillStyle = '#505050';
  gp.fillRect(0, 0, 128, 128);
  for (let y = 4; y < 128; y += 8) {
    for (let x = 4; x < 128; x += 8) {
      gp.fillStyle = '#c8c8c8';
      gp.beginPath();
      gp.arc(x + ((y / 8) % 2) * 3, y, 2.2, 0, Math.PI * 2);
      gp.fill();
    }
  }
  const gripMap = register(gpC, false, 1, 1);

  // 7. Golden dusk atmospheric sky dome gradient
  const [skyC, sky] = makeCanvas(512, 256);
  const grad = sky.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#131d2f');
  grad.addColorStop(0.32, '#2d3f59');
  grad.addColorStop(0.56, '#7a635d');
  grad.addColorStop(0.74, '#cf8d58');
  grad.addColorStop(0.86, '#e7b17b');
  grad.addColorStop(1.0, '#3e3832');
  sky.fillStyle = grad;
  sky.fillRect(0, 0, 512, 256);

  // Soft warm dusk sun glow on horizon
  const sunGlow = sky.createRadialGradient(340, 178, 4, 340, 178, 95);
  sunGlow.addColorStop(0, 'rgba(255,244,210,0.95)');
  sunGlow.addColorStop(0.25, 'rgba(255,192,120,0.55)');
  sunGlow.addColorStop(1, 'rgba(255,160,90,0)');
  sky.fillStyle = sunGlow;
  sky.fillRect(0, 0, 512, 256);

  // Subtle high dusk cloud wisps
  const srng = seededRandom(55);
  sky.fillStyle = 'rgba(255,220,185,0.12)';
  for (let i = 0; i < 24; i++) {
    sky.beginPath();
    sky.ellipse(srng() * 512, 85 + srng() * 75, 24 + srng() * 68, 3 + srng() * 7, 0, 0, Math.PI * 2);
    sky.fill();
  }
  const skyMap = new THREE.CanvasTexture(skyC);
  skyMap.colorSpace = THREE.SRGBColorSpace;
  skyMap.needsUpdate = true;
  textures.push(skyMap);

  // 8. Architectural dusk skyscraper / industrial facade with lit office windows
  const [bldC, bld] = makeCanvas(256, 256);
  const brng = seededRandom(123);
  bld.fillStyle = '#24262d';
  bld.fillRect(0, 0, 256, 256);
  for (let y = 12; y < 248; y += 22) {
    bld.fillStyle = 'rgba(12,14,18,0.55)';
    bld.fillRect(0, y - 4, 256, 3);
    for (let x = 10; x < 248; x += 20) {
      const litRoll = brng();
      if (litRoll > 0.72) {
        bld.fillStyle = litRoll > 0.88 ? 'rgba(255,214,152,0.82)' : 'rgba(182,208,236,0.48)';
      } else {
        bld.fillStyle = 'rgba(15,20,28,0.82)';
      }
      bld.fillRect(x, y, 12, 11);
    }
  }
  const buildingMap = register(bldC, true, 2, 2);

  return {
    concreteMap,
    concreteBump,
    wallMap,
    containerRedMap,
    containerOliveMap,
    containerBump,
    crateMap,
    gunmetalMap,
    gripMap,
    skyMap,
    buildingMap,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
