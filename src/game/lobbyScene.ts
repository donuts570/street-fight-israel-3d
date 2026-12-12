// The 3D lobby: a night street plaza you walk around in.
// Walk up to a glowing station and press E (or tap the button) to use it.
import * as THREE from 'three';

export type StationId = 'fight' | 'friends' | 'locker' | 'codes';
export type Station = { id: StationId; title: string; subtitle: string; color: number; pos: THREE.Vector2 };

export const STATIONS: Station[] = [
  { id: 'fight', title: 'זירת הקרב', subtitle: 'קרב נגד בוט', color: 0xff4d4d, pos: new THREE.Vector2(0, -16) },
  { id: 'friends', title: 'קרב עם חבר', subtitle: 'צור או הצטרף לחדר', color: 0x3fa9ff, pos: new THREE.Vector2(15, -4) },
  { id: 'locker', title: 'חדר הלבשה', subtitle: 'החלפת דמות', color: 0xffc83d, pos: new THREE.Vector2(-15, -4) },
  { id: 'codes', title: 'מסוף קודים', subtitle: 'פתח דמויות סודיות', color: 0xb46bff, pos: new THREE.Vector2(0, 17) }
];

export type LobbyHandle = {
  setInput(x: number, y: number): void; // joystick: x right, y down (both -1..1)
  setFighter(photo: string, color: string, name: string): void;
  setStatues(list: { photo: string; color: string; name: string }[]): void;
  dispose(): void;
};

const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');

function photoTexture(url: string): THREE.Texture {
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function textSprite(text: string, color: string, scale = 1): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 110px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = color; ctx.shadowBlur = 30;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 512, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(8 * scale, 2 * scale, 1);
  return sprite;
}

/** A simple 3D fighter: body, arms, legs and a photo face that always looks at the camera. */
export function makeFighterModel(photo: string, color: string): { group: THREE.Group; face: THREE.Mesh; limbs: THREE.Mesh[] } {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.55, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f2a, roughness: 0.8 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.9, 6, 16), mat);
  torso.position.y = 1.75; torso.castShadow = true; group.add(torso);
  const limbs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.8, 4, 10), mat);
    arm.geometry.translate(0, -0.45, 0);
    arm.position.set(side * 0.75, 2.25, 0); arm.castShadow = true; group.add(arm); limbs.push(arm);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.85, 4, 10), dark);
    leg.geometry.translate(0, -0.5, 0);
    leg.position.set(side * 0.28, 1.05, 0); leg.castShadow = true; group.add(leg); limbs.push(leg);
  }
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 40),
    new THREE.MeshBasicMaterial({ map: photoTexture(photo), side: THREE.DoubleSide })
  );
  face.position.y = 3.05; group.add(face);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.72, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide }));
  face.add(ring); ring.position.z = -0.001;
  return { group, face, limbs };
}

/** Turn a face so it looks straight at the camera, whatever its parent is doing. */
function billboard(face: THREE.Object3D, camera: THREE.Camera) {
  const parentQ = face.parent ? face.parent.getWorldQuaternion(new THREE.Quaternion()).invert() : new THREE.Quaternion();
  face.quaternion.copy(parentQ.multiply(camera.quaternion));
}

export function startLobbyScene(
  canvas: HTMLCanvasElement,
  onNearStation: (station: Station | null) => void
): LobbyHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1020);
  scene.fog = new THREE.Fog(0x0b1020, 30, 90);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);

  // Lights: moonlight + warm street lamps.
  scene.add(new THREE.HemisphereLight(0x8fb6ff, 0x2a1c12, 0.9));
  const moon = new THREE.DirectionalLight(0xbfd4ff, 1.6);
  moon.position.set(-20, 35, 15); moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 100 });
  scene.add(moon);

  // Ground: Jerusalem-stone style tiles.
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = tileCanvas.height = 256;
  const tctx = tileCanvas.getContext('2d')!;
  tctx.fillStyle = '#c9b58f'; tctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) { tctx.fillStyle = `rgba(${90 + Math.random() * 60},${70 + Math.random() * 50},${40 + Math.random() * 30},0.12)`; tctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
  tctx.strokeStyle = 'rgba(60,45,30,0.55)'; tctx.lineWidth = 4;
  tctx.strokeRect(0, 0, 128, 128); tctx.strokeRect(128, 0, 128, 128); tctx.strokeRect(0, 128, 128, 128); tctx.strokeRect(128, 128, 128, 128);
  const tileTex = new THREE.CanvasTexture(tileCanvas);
  tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping; tileTex.repeat.set(30, 30); tileTex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // Buildings around the plaza with lit windows.
  const buildingMat = new THREE.MeshStandardMaterial({ color: 0xd8c7a0, roughness: 0.95 });
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd38a });
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const r = 36 + Math.random() * 5;
    const h = 8 + Math.random() * 12;
    const b = new THREE.Mesh(new THREE.BoxGeometry(9, h, 7), buildingMat);
    b.position.set(Math.cos(angle) * r, h / 2, Math.sin(angle) * r);
    b.lookAt(0, h / 2, 0); b.castShadow = b.receiveShadow = true; scene.add(b);
    for (let w = 0; w < 9; w++) {
      if (Math.random() < 0.45) continue;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.4), windowMat);
      const row = Math.floor(w / 3);
      const y = -h / 2 + 2.5 + row * 3.2;
      if (y > h / 2 - 1) continue;
      win.position.set(-3 + (w % 3) * 3, y, 3.51);
      b.add(win);
    }
  }

  // Palm trees.
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5534, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f8a3a, roughness: 0.8, side: THREE.DoubleSide });
  for (const [x, z] of [[-24, -20], [24, -20], [-24, 18], [24, 18], [-8, 26], [8, 26], [-28, 6], [28, 6]]) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 9, 10), trunkMat);
    trunk.position.set(x, 4.5, z); trunk.castShadow = true; scene.add(trunk);
    for (let k = 0; k < 7; k++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 5), leafMat);
      leaf.geometry.translate(0, 2.5, 0);
      leaf.position.set(x, 9, z);
      leaf.rotation.set(1.1, (k / 7) * Math.PI * 2, 0, 'YXZ');
      leaf.castShadow = true; scene.add(leaf);
    }
  }

  // Street lamps.
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + 0.4;
    const x = Math.cos(angle) * 21, z = Math.sin(angle) * 21;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 6, 8), new THREE.MeshStandardMaterial({ color: 0x222831, metalness: 0.6 }));
    pole.position.set(x, 3, z); scene.add(pole);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffd79a }));
    bulb.position.set(x, 6.1, z); scene.add(bulb);
    const light = new THREE.PointLight(0xffc27a, 30, 18, 2);
    light.position.set(x, 5.8, z); scene.add(light);
  }

  // Stations: glowing pads with a sign and a beam of light.
  const stationVisuals: { station: Station; pad: THREE.Mesh; beam: THREE.Mesh }[] = [];
  const signs: THREE.Sprite[] = [];
  for (const station of STATIONS) {
    const color = new THREE.Color(station.color);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.2, 0.3, 48), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.3 }));
    pad.position.set(station.pos.x, 0.15, station.pos.y); pad.receiveShadow = true; scene.add(pad);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 14, 32, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.set(station.pos.x, 7, station.pos.y); scene.add(beam);
    const glow = new THREE.PointLight(station.color, 40, 14, 2);
    glow.position.set(station.pos.x, 3, station.pos.y); scene.add(glow);
    const title = textSprite(station.title, '#' + color.getHexString(), 1);
    title.position.set(station.pos.x, 6.2, station.pos.y); scene.add(title); signs.push(title);
    const sub = textSprite(station.subtitle, '#' + color.getHexString(), 0.55);
    sub.position.set(station.pos.x, 4.9, station.pos.y); scene.add(sub); signs.push(sub);
    stationVisuals.push({ station, pad, beam });
  }

  // Arena gate behind the fight station.
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x8c7a5c, roughness: 0.9 });
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 10, 1.6), gateMat);
    pillar.position.set(side * 5, 5, -21); pillar.castShadow = true; scene.add(pillar);
  }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(12, 1.6, 1.8), gateMat);
  arch.position.set(0, 10.4, -21); scene.add(arch);

  // Hall of fighters: statues of unlocked fighters in a ring (behind the codes station).
  const statueGroup = new THREE.Group(); scene.add(statueGroup);
  const statueFaces: THREE.Mesh[] = [];

  // The player.
  let player = makeFighterModel('/resources/shavuta-photo.jpg', '#c8f35b');
  scene.add(player.group);
  let nameTag = textSprite('', '#ffffff', 0.4);
  scene.add(nameTag);
  const pos = new THREE.Vector3(0, 0, 0);
  let heading = Math.PI; // facing toward -z (the arena)
  const input = { x: 0, y: 0 };
  const keys = new Set<string>();
  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (e.type === 'keydown') keys.add(e.key.toLowerCase()); else keys.delete(e.key.toLowerCase());
  };
  const clearKeys = () => keys.clear();
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);
  window.addEventListener('blur', clearKeys);

  let near: Station | null = null;
  let raf = 0;
  let last = performance.now();
  const camPos = new THREE.Vector3(0, 6.5, 11);

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  function frame(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    let ix = input.x, iy = input.y;
    if (keys.has('w') || keys.has('arrowup')) iy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iy += 1;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    const len = Math.hypot(ix, iy);
    const moving = len > 0.1;
    if (moving) {
      if (len > 1) { ix /= len; iy /= len; }
      // Movement is relative to the camera: "up" = away from the camera.
      const camDir = new THREE.Vector3(pos.x - camPos.x, 0, pos.z - camPos.z).normalize();
      const right = new THREE.Vector3(-camDir.z, 0, camDir.x);
      const move = new THREE.Vector3().addScaledVector(camDir, -iy).addScaledVector(right, ix);
      const speed = keys.has('shift') ? 13 : 8.5;
      pos.addScaledVector(move, speed * dt);
      const r = Math.hypot(pos.x, pos.z);
      if (r > 28) { pos.x *= 28 / r; pos.z *= 28 / r; }
      const targetHeading = Math.atan2(move.x, move.z);
      let diff = targetHeading - heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      heading += diff * Math.min(1, dt * 10);
    }
    const t = now / 1000;
    player.group.position.set(pos.x, moving ? Math.abs(Math.sin(t * 10)) * 0.12 : 0, pos.z);
    player.group.rotation.y = heading;
    const swing = moving ? Math.sin(t * 10) * 0.7 : Math.sin(t * 2) * 0.05;
    // limbs order: armL, legL, armR, legR
    player.limbs.forEach((limb, i) => {
      const isArm = i % 2 === 0;
      const left = i < 2;
      limb.rotation.x = (left ? 1 : -1) * (isArm ? swing : -swing);
    });

    // Third-person camera: follows the player with a soft delay.
    const desired = new THREE.Vector3(pos.x - Math.sin(heading) * 11, 6.5, pos.z - Math.cos(heading) * 11);
    camPos.lerp(desired, Math.min(1, dt * (moving ? 2.2 : 1.2)));
    camera.position.copy(camPos);
    camera.lookAt(pos.x, 2.4, pos.z);
    camera.updateMatrixWorld();
    billboard(player.face, camera);
    for (const face of statueFaces) billboard(face, camera);
    // Hide signs that are right in front of the camera so they never block the view.
    for (const sign of signs) sign.visible = sign.position.distanceTo(camera.position) > 9;
    nameTag.position.set(pos.x, 4.3 + player.group.position.y, pos.z);

    // Stations: pulse, and detect which one the player stands on.
    let found: Station | null = null;
    for (const v of stationVisuals) {
      const d = Math.hypot(pos.x - v.station.pos.x, pos.z - v.station.pos.y);
      const active = d < 3.4;
      if (active) found = v.station;
      (v.pad.material as THREE.MeshStandardMaterial).emissiveIntensity = active ? 1.6 : 0.5 + Math.sin(t * 3) * 0.15;
      (v.beam.material as THREE.MeshBasicMaterial).opacity = active ? 0.3 : 0.12;
      v.beam.rotation.y += dt * 0.4;
    }
    if (found !== near) { near = found; onNearStation(near); }

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    setInput(x, y) { input.x = x; input.y = y; },
    setFighter(photo, color, name) {
      scene.remove(player.group);
      player = makeFighterModel(photo, color);
      scene.add(player.group);
      scene.remove(nameTag);
      nameTag = textSprite(name, color, 0.45);
      scene.add(nameTag);
    },
    setStatues(list) {
      statueGroup.clear();
      statueFaces.length = 0;
      const shown = list.slice(0, 16);
      shown.forEach((f, i) => {
        // A half ring behind the codes station (the +z side of the plaza).
        const angle = Math.PI * 0.12 + (i / Math.max(1, shown.length - 1)) * Math.PI * 0.76;
        const model = makeFighterModel(f.photo, f.color);
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.8, 20), new THREE.MeshStandardMaterial({ color: 0x9a8a6a, roughness: 0.9 }));
        model.group.children.forEach(c => { c.position.y += 0.8; });
        plinth.position.y = 0.4; model.group.add(plinth);
        model.group.position.set(Math.cos(angle) * 25, 0, Math.sin(angle) * 25);
        model.group.scale.setScalar(1.15);
        model.group.lookAt(0, 0, 0);
        statueGroup.add(model.group);
        statueFaces.push(model.face);
      });
    },
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', clearKeys);
      window.removeEventListener('resize', resize);
      renderer.dispose();
    }
  };
}
