import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';

export type GraphicsPreset = 'medium' | 'high' | 'extra-high' | 'ultra-high';

const graphicsProfiles: Record<GraphicsPreset, { renderScale: number; maxPixelRatio: number; shadows: boolean; shadowMapSize: number; anisotropy: number; exposure: number }> = {
  medium: { renderScale: 1, maxPixelRatio: 1.2, shadows: true, shadowMapSize: 1536, anisotropy: 8, exposure: 1.05 },
  high: { renderScale: 1.12, maxPixelRatio: 1.5, shadows: true, shadowMapSize: 2048, anisotropy: 10, exposure: 1.08 },
  'extra-high': { renderScale: 1.28, maxPixelRatio: 1.75, shadows: true, shadowMapSize: 3072, anisotropy: 14, exposure: 1.10 },
  'ultra-high': { renderScale: 1.45, maxPixelRatio: 2, shadows: true, shadowMapSize: 4096, anisotropy: 16, exposure: 1.12 }
};


function makeProceduralStoneTexture(seed: number, tileCount = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 768;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create stone texture canvas');
  const hash = (x: number, y: number) => {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const noise = (x: number, y: number, scale: number, cells: number) => {
    const px=x/scale, py=y/scale, ix=Math.floor(px), iy=Math.floor(py);
    const fx=smooth(px-ix), fy=smooth(py-iy);
    const x0=((ix%cells)+cells)%cells, y0=((iy%cells)+cells)%cells, x1=(x0+1)%cells, y1=(y0+1)%cells;
    const a=THREE.MathUtils.lerp(hash(x0,y0),hash(x1,y0),fx);
    const b=THREE.MathUtils.lerp(hash(x0,y1),hash(x1,y1),fx);
    return THREE.MathUtils.lerp(a,b,fy);
  };
  const image=ctx.createImageData(canvas.width,canvas.height);
  for(let y=0;y<canvas.height;y++) for(let x=0;x<canvas.width;x++){
    const coarse=noise(x,y,192,4), medium=noise(x,y,48,16), fine=noise(x,y,12,64), grain=noise(x,y,3,256);
    const value=103+coarse*48+medium*30+fine*23+grain*14, i=(y*canvas.width+x)*4;
    image.data[i]=Math.min(255,value*1.04); image.data[i+1]=Math.min(255,value);
    image.data[i+2]=Math.min(255,value*0.91); image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  for(let i=0;i<2400;i++){
    const x=random()*canvas.width,y=random()*canvas.height,r=0.35+random()*3.2;
    ctx.beginPath();ctx.ellipse(x,y,r*(1.2+random()),r,random()*Math.PI,0,Math.PI*2);
    ctx.fillStyle=random()>0.5?'rgba(245,223,184,0.16)':'rgba(35,26,19,0.13)';ctx.fill();
  }
  for(let i=0;i<28;i++){
    let x=random()*canvas.width,y=random()*canvas.height;
    ctx.beginPath();ctx.moveTo(x,y);
    for(let j=0;j<5;j++){x+=(random()-0.5)*34;y+=4+random()*12;ctx.lineTo(x,y);}
    ctx.strokeStyle='rgba(35,25,17,0.18)';ctx.lineWidth=0.6+random()*1.2;ctx.stroke();
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=THREE.RepeatWrapping;texture.wrapT=THREE.RepeatWrapping;
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;texture.needsUpdate=true;
  void tileCount;
  return texture;
}

export type ArenaPlayer = {
  id?: string; x?: number; z?: number; color?: string; facing?: number; pose?: string; guarding?: boolean;
  attackUntil?: number; ultUntil?: number; worldGear?: string[]; photo?: string;
};

export function startArena3D(
  canvas: HTMLCanvasElement,
  getPlayers: () => ArenaPlayer[],
  getLocalPlayerIndex: () => number = () => 0,
  graphicsPreset: GraphicsPreset = 'medium',
  onFps?: (fps: number) => void
): () => void {
  const profile = graphicsProfiles[graphicsPreset] || graphicsProfiles['medium'];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1) * profile.renderScale, profile.maxPixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = profile.exposure;
  renderer.shadowMap.enabled = profile.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5b7085);
  scene.fog = new THREE.FogExp2(0x93806a, 0.0022);
  // A tighter third-person view: high enough to read arena spacing, but still behind the fighter.
  const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 220);
  scene.add(new THREE.HemisphereLight(0xdcecff, 0x382b21, 1.55));
  scene.add(new THREE.AmbientLight(0xffdfbd, 0.24));
  const sun = new THREE.DirectionalLight(0xffe6c6, 3.6);
  sun.position.set(-22, 38, 18);
  sun.castShadow = profile.shadows;
  sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 110;
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 48;
  sun.shadow.camera.bottom = -48;
  sun.shadow.bias = -0.00012;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = graphicsPreset === 'ultra-high' ? 5 : 3.5;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9ccfff, 0.95);
  fill.position.set(22, 15, -28);
  scene.add(fill);
  const warmRim = new THREE.DirectionalLight(0xffb66f, 0.72);
  warmRim.position.set(8, 18, 34);
  scene.add(warmRim);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(155, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color(0x263f5b) },
        horizon: { value: new THREE.Color(0xe3b47f) },
        haze: { value: new THREE.Color(0x9e9a91) }
      },
      vertexShader: `varying vec3 vWorld; void main(){ vec4 world = modelMatrix * vec4(position,1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }`,
      fragmentShader: `uniform vec3 zenith; uniform vec3 horizon; uniform vec3 haze; varying vec3 vWorld; void main(){ float h = clamp(normalize(vWorld).y,0.0,1.0); vec3 sky = mix(horizon,zenith,smoothstep(0.03,0.88,h)); sky = mix(sky,haze,0.20*(1.0-h)); gl_FragColor = vec4(sky,1.0); }`
    })
  );
  scene.add(skyDome);

  const stoneTexture = makeProceduralStoneTexture(17, 4);
  stoneTexture.repeat.set(3, 3);
  stoneTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), profile.anisotropy);
  const arenaFloorTexture = makeProceduralStoneTexture(39, 5);
  arenaFloorTexture.repeat.set(4, 4);
  arenaFloorTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), profile.anisotropy);
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(19, 19, 0.8, 192), new THREE.MeshStandardMaterial({
    color: 0xd1b995, map: stoneTexture, bumpMap: stoneTexture, bumpScale: 0.12, roughness: 0.97, metalness: 0.0
  }));
  floor.position.y = -0.45;
  floor.receiveShadow = profile.shadows;
  scene.add(floor);
  const fightingFloor = new THREE.Mesh(new THREE.CircleGeometry(16.5, 192), new THREE.MeshPhysicalMaterial({
    color: 0xe3cda8, map: arenaFloorTexture, bumpMap: arenaFloorTexture, bumpScale: 0.085,
    roughness: 0.98, metalness: 0.0, clearcoat: 0.015, clearcoatRoughness: 0.98
  }));
  fightingFloor.rotation.x = -Math.PI / 2;
  fightingFloor.position.y = -0.025;
  fightingFloor.receiveShadow = profile.shadows;
  scene.add(fightingFloor);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(16.2, 0.22, 12, 100), new THREE.MeshStandardMaterial({ color: 0xd7bd8e, metalness: 0.25 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.03;
  ring.castShadow = profile.shadows;
  scene.add(ring);

  const stone = new THREE.MeshStandardMaterial({ color: 0xf4e0c0, map: stoneTexture, bumpMap: stoneTexture, bumpScale: 0.16, roughness: 0.94, metalness: 0.0 });
  const darkStoneTexture = makeProceduralStoneTexture(91, 5);
  darkStoneTexture.repeat.set(2, 2);
  darkStoneTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), profile.anisotropy);
  const darkStone = new THREE.MeshStandardMaterial({ color: 0xb7a083, map: darkStoneTexture, bumpMap: darkStoneTexture, bumpScale: 0.18, roughness: 0.96, metalness: 0.0 });
  for (let row = 0; row < 5; row++) {
    const radius = 19.2 + row * 2.0;
    const step = Math.PI * 2 / 64;
    for (let i = 0; i < 64; i++) {
      const angle = i * step;
      const block = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0 + row * 0.14, 1.6), (i + row) % 5 === 0 ? darkStone : stone);
      block.position.set(Math.cos(angle) * radius, 0.25 + row * 0.72, Math.sin(angle) * radius);
      block.lookAt(0, block.position.y, 0);
      block.castShadow = profile.shadows;
      block.receiveShadow = profile.shadows;
      scene.add(block);
    }
  }
  for (let i = 0; i < 24; i++) {
    const angle = i / 24 * Math.PI * 2;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 12, 12), stone);
    pillar.position.set(Math.cos(angle) * 27, 6, Math.sin(angle) * 27);
    pillar.castShadow = profile.shadows;
    pillar.receiveShadow = profile.shadows;
    scene.add(pillar);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.8, 12), darkStone);
    cap.position.set(pillar.position.x, 12.2, pillar.position.z);
    cap.castShadow = profile.shadows;
    cap.receiveShadow = profile.shadows;
    scene.add(cap);
  }

  // Tiered seating, carved cornices and arches give the arena a full amphitheatre silhouette.
  const seatingStone = new THREE.MeshStandardMaterial({ color: 0x9e896e, map: stoneTexture, bumpMap: stoneTexture, bumpScale: 0.11, roughness: 0.96 });
  const seatingTrim = new THREE.MeshStandardMaterial({ color: 0xc9b18c, map: stoneTexture, bumpMap: stoneTexture, bumpScale: 0.08, roughness: 0.9 });
  for(let row=0;row<8;row++){
    const radius=29+row*1.15,height=3.35+row*0.62;
    const terrace=new THREE.Mesh(new THREE.TorusGeometry(radius,0.46,8,192),row%2?seatingStone:seatingTrim);
    terrace.rotation.x=Math.PI/2;terrace.position.y=height;terrace.receiveShadow=profile.shadows;terrace.castShadow=profile.shadows;scene.add(terrace);
    const lip=new THREE.Mesh(new THREE.TorusGeometry(radius-0.38,0.105,6,192),seatingTrim);
    lip.rotation.x=Math.PI/2;lip.position.y=height-0.28;lip.castShadow=profile.shadows;scene.add(lip);
  }
  const archMaterial=new THREE.MeshStandardMaterial({color:0xd0b995,map:stoneTexture,bumpMap:stoneTexture,bumpScale:0.12,roughness:0.91});
  for(let bay=0;bay<24;bay++){
    const center=(bay+0.5)*Math.PI*2/24,half=Math.PI/24,points:THREE.Vector3[]=[];
    for(let step=0;step<=16;step++){
      const t=step/16,angle=center-half+t*half*2,y=12.05+Math.sin(t*Math.PI)*3.65;
      points.push(new THREE.Vector3(Math.cos(angle)*27,y,Math.sin(angle)*27));
    }
    const curve=new THREE.CatmullRomCurve3(points);
    const arch=new THREE.Mesh(new THREE.TubeGeometry(curve,32,0.28,10,false),archMaterial);
    arch.castShadow=profile.shadows;arch.receiveShadow=profile.shadows;scene.add(arch);
  }
  const cornice=new THREE.Mesh(new THREE.TorusGeometry(27.1,0.42,10,192),seatingTrim);
  cornice.rotation.x=Math.PI/2;cornice.position.y=16;cornice.castShadow=profile.shadows;scene.add(cornice);

  // Instanced spectators keep draw calls low while making the stands feel occupied.
  const crowdRows=8,crowdPerRow=64,crowdCount=crowdRows*crowdPerRow;
  const bodyGeo=new THREE.CapsuleGeometry(0.105,0.30,2,6),headGeo=new THREE.SphereGeometry(0.105,7,6);
  const clothes=[0x8d3430,0x344c66,0x78603e,0x64734d,0x4c3e61,0xb18b55,0x414b51,0x9b5843,0x647b84,0x6b5b4a];
  const bodies=new THREE.InstancedMesh(bodyGeo,new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.92}),crowdCount);
  const heads=new THREE.InstancedMesh(headGeo,new THREE.MeshStandardMaterial({color:0xc99d78,roughness:0.9}),crowdCount);
  bodies.castShadow=false;heads.castShadow=false;
  const dummy=new THREE.Object3D();let seed=2207;
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  let idx=0;
  for(let row=0;row<crowdRows;row++)for(let seat=0;seat<crowdPerRow;seat++){
    const angle=seat/crowdPerRow*Math.PI*2+row*0.018,radius=29.5+row*1.12+(rnd()-0.5)*0.22;
    const y=3.3+row*0.62,x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
    dummy.position.set(x,y+0.23,z);dummy.rotation.set((rnd()-0.5)*0.12,angle+Math.PI,(rnd()-0.5)*0.1);
    dummy.scale.set(0.82+rnd()*0.28,0.82+rnd()*0.30,0.9);dummy.updateMatrix();bodies.setMatrixAt(idx,dummy.matrix);
    bodies.setColorAt(idx,new THREE.Color(clothes[Math.floor(rnd()*clothes.length)]));
    dummy.position.set(x,y+0.52,z);dummy.rotation.set(0,0,0);dummy.scale.setScalar(0.9+rnd()*0.22);
    dummy.updateMatrix();heads.setMatrixAt(idx,dummy.matrix);idx++;
  }
  bodies.instanceMatrix.needsUpdate=true;heads.instanceMatrix.needsUpdate=true;
  if(bodies.instanceColor)bodies.instanceColor.needsUpdate=true;
  scene.add(bodies,heads);

  // Sun-faded fabric banners with old-gold edging.
  const bannerTexture=(base:string,accent:string)=>{
    const c=document.createElement('canvas');c.width=256;c.height=512;const ctx=c.getContext('2d');
    if(!ctx)throw new Error('Could not create banner texture');
    ctx.fillStyle=base;ctx.fillRect(0,0,256,512);ctx.fillStyle=accent;ctx.fillRect(18,0,14,512);ctx.fillRect(224,0,14,512);
    const fade=ctx.createLinearGradient(0,0,256,0);fade.addColorStop(0,'rgba(0,0,0,.2)');fade.addColorStop(.5,'rgba(255,255,255,.08)');fade.addColorStop(1,'rgba(0,0,0,.18)');
    ctx.fillStyle=fade;ctx.fillRect(0,0,256,512);ctx.strokeStyle='rgba(229,194,133,.78)';ctx.lineWidth=5;ctx.strokeRect(8,8,240,496);
    ctx.beginPath();ctx.moveTo(48,90);ctx.lineTo(208,90);ctx.lineTo(128,230);ctx.closePath();ctx.fillStyle='rgba(226,195,139,.42)';ctx.fill();
    return new THREE.CanvasTexture(c);
  };
  const bannerMaps=[bannerTexture('#762f2a','#c6a06c'),bannerTexture('#263f50','#b48c58'),bannerTexture('#4c392c','#c6a06c')];
  const bannerMaterials=bannerMaps.map(map=>new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide,roughness:0.95,metalness:0}));
  for(let i=0;i<12;i++){
    const angle=i/12*Math.PI*2,banner=new THREE.Mesh(new THREE.PlaneGeometry(2,3.8,8,16),bannerMaterials[i%bannerMaterials.length]);
    banner.position.set(Math.cos(angle)*27.8,10.1,Math.sin(angle)*27.8);banner.lookAt(0,10.1,0);banner.rotateZ(0.06*Math.sin(i*2));
    banner.castShadow=profile.shadows;scene.add(banner);
  }

  // Subtle sunlight dust in the arena air.
  const dustPositions=new Float32Array(180*3);
  for(let i=0;i<180;i++){const angle=i*2.399963,radius=2+((i*37)%140)/10;dustPositions[i*3]=Math.cos(angle)*radius;dustPositions[i*3+1]=0.5+((i*19)%65)/10;dustPositions[i*3+2]=Math.sin(angle)*radius;}
  const dustGeometry=new THREE.BufferGeometry();dustGeometry.setAttribute('position',new THREE.BufferAttribute(dustPositions,3));
  const dust=new THREE.Points(dustGeometry,new THREE.PointsMaterial({color:0xffe2ad,size:0.075,transparent:true,opacity:graphicsPreset==='medium'?0.22:0.34,depthWrite:false,sizeAttenuation:true}));
  scene.add(dust);

  const floorInlay = new THREE.MeshStandardMaterial({ color: 0x987a50, metalness: 0.38, roughness: 0.62 });
  for (const radius of [5.2, 8.8, 12.2, 15.4]) {
    const line = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.045, 7, 160), floorInlay);
    line.rotation.x = Math.PI / 2;
    line.position.y = 0.018;
    line.receiveShadow = profile.shadows;
    scene.add(line);
  }
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 1.05), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xc4a675 : 0x66513a, roughness: 0.75 }));
    marker.position.set(Math.cos(angle) * 16.9, 0.025, Math.sin(angle) * 16.9);
    marker.rotation.y = -angle;
    scene.add(marker);
  }
  const torchLights: Array<{ light: THREE.PointLight; flame: THREE.Mesh }> = [];
  for (let i = 0; i < 8; i++) {
    const angle = i / 8 * Math.PI * 2;
    const x = Math.cos(angle) * 28, z = Math.sin(angle) * 28;
    const torch = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffbd66, emissive: 0xff7c26, emissiveIntensity: 3.2, roughness: 0.35 }));
    torch.position.set(x, 8.4, z);
    scene.add(torch);
    const glow = new THREE.PointLight(0xffa34d, 22, 18, 2);
    glow.position.set(x, 8.5, z);
    scene.add(glow);
    torchLights.push({ light: glow, flame: torch });
  }

  const arenaLoader = new ThreeMFLoader();
  arenaLoader.setCrossOrigin('anonymous');
  let importedArena: THREE.Object3D | null = null;
  let running = true;
  void arenaLoader.loadAsync('https://app-c8q5qt.v2.appdeploy.ai/resources/models/colosseum.3mf').then(model => {
    if (!running) return;
    // 3MF exports from the uploaded colosseum use Z-up; rotate it onto the Three.js ground plane.
    model.rotation.x = -Math.PI / 2;
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const scaleFactor = 72 / Math.max(size.x, size.z, 0.001);
    model.scale.setScalar(scaleFactor);
    model.updateMatrixWorld(true);
    const scaledBounds = new THREE.Box3().setFromObject(model);
    const center = scaledBounds.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= scaledBounds.min.y;
    model.traverse(child => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = profile.shadows;
      mesh.receiveShadow = profile.shadows;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach(material => {
        const surface = material as THREE.MeshStandardMaterial;
        if ('roughness' in surface) surface.roughness = Math.max(surface.roughness ?? 0.8, 0.86);
        if ('metalness' in surface) surface.metalness = Math.min(surface.metalness ?? 0, 0.08);
        if ('envMapIntensity' in surface) surface.envMapIntensity = 0.35;
      });
    });
    importedArena = model;
    scene.add(model);
    // Keep the playable floor and fighters clear inside the imported colosseum.
    floor.renderOrder = 2;
    fightingFloor.renderOrder = 3;
  }).catch(error => console.error('Could not load colosseum combat arena', error));

  type FighterView = { sprite: THREE.Sprite; shadow: THREE.Mesh; lastPhoto: string };
  const fighters: FighterView[] = [];
  const textureLoader = new THREE.TextureLoader();
  textureLoader.setCrossOrigin('anonymous');
  const makeFighter = (): FighterView => {
    const material = new THREE.SpriteMaterial({
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.025
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(3.2, 4.25, 1);
    sprite.position.y = 2.1;
    scene.add(sprite);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 24),
      new THREE.MeshBasicMaterial({ color: 0x11100d, transparent: true, opacity: 0.42, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.055;
    scene.add(shadow);
    return { sprite, shadow, lastPhoto: '' };
  };
  fighters.push(makeFighter(), makeFighter());

  const resize = () => {
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas);
  window.addEventListener('resize', resize);
  resize();

  const clock = new THREE.Clock();
  const cameraTarget = new THREE.Vector3();
  const cameraPosition = new THREE.Vector3();
  let fpsFrames = 0;
  let fpsWindowStart = performance.now();
  const render = () => {
    if (!running) return;
    const now = performance.now();
    fpsFrames += 1;
    if (onFps && now - fpsWindowStart >= 500) {
      onFps(Math.round(fpsFrames * 1000 / (now - fpsWindowStart)));
      fpsFrames = 0;
      fpsWindowStart = now;
    }
    const delta = Math.min(clock.getDelta(), 0.05);
    const fireTime = now * 0.001;
    torchLights.forEach((torch,index)=>{
      const flicker=0.84+Math.sin(fireTime*8.2+index*2.3)*0.10+Math.sin(fireTime*17.1+index)*0.06;
      torch.light.intensity=22*flicker;
      torch.flame.scale.setScalar(1+(1-flicker)*0.55);
    });
    const dustAttr=dustGeometry.getAttribute('position') as THREE.BufferAttribute;
    for(let i=0;i<dustAttr.count;i++){const y=dustAttr.getY(i);dustAttr.setY(i,y>7?0.5:y+delta*(0.12+(i%4)*0.025));}
    dustAttr.needsUpdate=true;
    const players = (getPlayers() || []).slice(0, 2);
    const localIndex = getLocalPlayerIndex() === 1 ? 1 : 0;
    const main = players[localIndex] || players[0];
    const mainX = ((typeof main?.x === 'number' ? main.x : 0.5) - 0.5) * 28;
    const mainZ = ((typeof main?.z === 'number' ? main.z : (localIndex === 0 ? 0.76 : 0.24)) - 0.5) * 28;

    players.forEach((player, index) => {
      const view = fighters[index];
      if (!view) return;
      const x = ((typeof player.x === 'number' ? player.x : 0.5) - 0.5) * 28;
      const z = ((typeof player.z === 'number' ? player.z : (index === 0 ? 0.76 : 0.24)) - 0.5) * 28;
      const attacking = !!player.attackUntil && player.attackUntil > Date.now();
      const walking = player.pose === 'walk';
      const bob = walking ? Math.abs(Math.sin(performance.now() / 100)) * 0.14 : 0;
      view.sprite.position.set(x, 2.05 + bob + (attacking ? 0.08 : 0), z);
      view.shadow.position.set(x, 0.055, z);
      view.shadow.scale.setScalar(player.guarding ? 1.16 : 1);

      const photo = player.photo || '';
      if (photo && view.lastPhoto !== photo) {
        view.lastPhoto = photo;
        textureLoader.load(photo, texture => {
          if (!running || view.lastPhoto !== photo) {
            texture.dispose();
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), profile.anisotropy);
          const material = view.sprite.material as THREE.SpriteMaterial;
          material.map?.dispose();
          material.map = texture;
          material.needsUpdate = true;
          const aspect = texture.image.width / Math.max(1, texture.image.height);
          view.sprite.scale.set(Math.max(2.25, Math.min(4.4, 3.65 * aspect)), 4.25, 1);
        }, undefined, error => console.warn('Could not load fighter PNG', error));
      }
    });

    // Fixed third-person orientation keeps joystick directions stable even when the
    // opponent circles around. Player two gets the mirrored arena view.
    const forwardX = 0;
    const forwardZ = localIndex === 0 ? -1 : 1;
    cameraPosition.set(mainX - forwardX * 8.2, 5.8, mainZ - forwardZ * 8.2);
    camera.position.lerp(cameraPosition, Math.min(1, delta * 7.5));
    cameraTarget.set(
      mainX + forwardX * 4.0,
      1.35,
      mainZ + forwardZ * 4.0
    );
    camera.lookAt(cameraTarget);

    renderer.render(scene, camera);
    requestAnimationFrameId = requestAnimationFrame(render);
  };
  let requestAnimationFrameId = requestAnimationFrame(render);
  return () => {
    running = false;
    cancelAnimationFrame(requestAnimationFrameId);
    resizeObserver?.disconnect();
    window.removeEventListener('resize', resize);
    fighters.forEach(fighter => {
      const material = fighter.sprite.material as THREE.SpriteMaterial;
      material.map?.dispose();
      material.dispose();
      fighter.shadow.geometry.dispose();
      const shadowMaterial = fighter.shadow.material as THREE.Material;
      shadowMaterial.dispose();
      scene.remove(fighter.sprite, fighter.shadow);
    });
    if (importedArena) scene.remove(importedArena);
    renderer.dispose();
  };
}

export type LobbyWorldState = {
  x: number;
  z: number;
  heading: number;
  color: string;
  moving: boolean;
  gear?: string[];
  photo?: string;
};

export type WorldAnchor = { x: number; y: number; panelX: number; panelY: number; visible: boolean };
export type WorldAnchors = Record<'shop' | 'arena' | 'multiplayer', WorldAnchor>;

export function startLobby3D(
  canvas: HTMLCanvasElement,
  getState: () => LobbyWorldState,
  onAnchors?: (anchors: WorldAnchors) => void,
  graphicsPreset: GraphicsPreset = 'ultra-high',
  onFps?: (fps: number) => void
): () => void {
  const profile = graphicsProfiles[graphicsPreset] || graphicsProfiles['ultra-high'];
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1) * profile.renderScale, profile.maxPixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = profile.exposure;
  renderer.shadowMap.enabled = profile.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x07111e, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07111e);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 220);
  scene.fog = new THREE.FogExp2(0x07111e, 0.006);
  const clock = new THREE.Clock();

  scene.add(new THREE.HemisphereLight(0x9bdcff, 0x101827, 2.0));
  const keyLight = new THREE.DirectionalLight(0xffe4c2, 2.3);
  keyLight.position.set(-18, 32, 20);
  keyLight.castShadow = profile.shadows;
  keyLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 140;
  keyLight.shadow.camera.left = -62;
  keyLight.shadow.camera.right = 62;
  keyLight.shadow.camera.top = 62;
  keyLight.shadow.camera.bottom = -62;
  keyLight.shadow.bias = -0.00012;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.camera.updateProjectionMatrix();
  scene.add(keyLight);
  const cyanLight = new THREE.PointLight(0x19cfff, 95, 48, 2);
  cyanLight.position.set(-20, 8, -8);
  scene.add(cyanLight);
  const amberLight = new THREE.PointLight(0xff9c4d, 110, 48, 2);
  amberLight.position.set(20, 8, -8);
  scene.add(amberLight);
  const purpleLight = new THREE.PointLight(0xb68aff, 65, 38, 2);
  purpleLight.position.set(0, 8, -35);
  scene.add(purpleLight);

  const standard = (color: number, emissive = 0x000000, intensity = 0.0, metalness = 0.35) =>
    new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, metalness, roughness: 0.48 });

  const addBox = (x: number, y: number, z: number, width: number, height: number, depth: number,
                  color: number, emissive = 0x000000, intensity = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), standard(color, emissive, intensity));
    mesh.position.set(x, y, z);
    mesh.castShadow = profile.shadows;
    mesh.receiveShadow = profile.shadows;
    scene.add(mesh);
    return mesh;
  };

  const addLine = (x: number, z: number, width: number, depth: number, color: number, y = 0.035) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.035, depth), new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };

  const cityGroundTexture = makeProceduralStoneTexture(213, 8);
  cityGroundTexture.repeat.set(18, 18);
  cityGroundTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), profile.anisotropy);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(116, 116),
    new THREE.MeshStandardMaterial({ color: 0x87949c, map: cityGroundTexture, bumpMap: cityGroundTexture, bumpScale: 0.025, metalness: 0.08, roughness: 0.93 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = profile.shadows;
  scene.add(ground);

  const grid = new THREE.GridHelper(116, 58, 0x16455a, 0x132a39);
  grid.position.y = -0.105;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.18;
  scene.add(grid);

  // Main boulevard and the three paths leading to the buildings.
  addBox(0, -0.035, -8, 7.5, 0.035, 61, 0x142b3e, 0x0c4260, 0.45);
  addLine(0, -8, 0.10, 59, 0x40b9df);
  addLine(-20, -8, 28, 0.11, 0x238cb2);
  addLine(20, -8, 28, 0.11, 0xe1a45f);
  addLine(0, -35, 25, 0.11, 0xa98bff);
  addBox(0, 0.005, 12, 30, 0.06, 15, 0x192f42, 0x12405a, 0.28);

  // Distant city blocks frame the district without blocking the landmarks.
  const addCityBuilding = (x: number, z: number, w: number, h: number, d: number, color: number, seed: number) => {
    addBox(x, h / 2 - 0.08, z, w, h, d, color, 0x102b46, 0.22);
    const rows = Math.floor(h / 1.05);
    const cols = Math.max(1, Math.floor(w / 1.05));
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      if ((row * 7 + col * 3 + seed) % 5 === 0) continue;
      const windowColor = (row + col + seed) % 3 === 0 ? 0x4bdcff : 0xffc27c;
      addBox(x - w / 2 + 0.5 + col * 1.05, 0.5 + row * 1.05, z - d / 2 - 0.025,
        0.28, 0.34, 0.045, windowColor, windowColor, 0.72);
    }
  };
  addCityBuilding(-43, -23, 7, 16, 8, 0x17283b, 1);
  addCityBuilding(-34, -39, 7, 21, 8, 0x1a2d43, 2);
  addCityBuilding(43, -23, 8, 18, 8, 0x17283b, 3);
  addCityBuilding(34, -39, 7, 21, 8, 0x1a2d43, 4);
  addCityBuilding(-43, 12, 8, 12, 8, 0x1b2d40, 5);
  addCityBuilding(43, 12, 8, 12, 8, 0x1b2d40, 6);

  // Physical bases beneath the imported assets make both locations read as real places.
  const shopBase = new THREE.Mesh(
    new THREE.BoxGeometry(21, 0.38, 17),
    new THREE.MeshStandardMaterial({ color: 0x132e43, metalness: 0.62, roughness: 0.36, emissive: 0x07364c, emissiveIntensity: 0.65 })
  );
  shopBase.position.set(-20, 0.12, -8);
  scene.add(shopBase);
  const shopTrim = new THREE.Mesh(new THREE.BoxGeometry(21.25, 0.08, 17.25), new THREE.MeshBasicMaterial({ color: 0x32d9ff }));
  shopTrim.position.set(-20, 0.34, -8);
  scene.add(shopTrim);

  // Visible 3D storefront fallback: the uploaded FBX replaces this when it loads successfully.
  const shopFallback = new THREE.Group();
  const fallbackPart = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x,y,z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    shopFallback.add(mesh);
    return mesh;
  };
  const fallbackWall = new THREE.MeshStandardMaterial({ color: 0x152b40, metalness: 0.48, roughness: 0.42 });
  const fallbackGlass = new THREE.MeshPhysicalMaterial({ color: 0x4bdfff, transparent: true, opacity: 0.24, metalness: 0.16, roughness: 0.12 });
  const fallbackGlow = new THREE.MeshBasicMaterial({ color: 0x39dfff });
  fallbackPart(new THREE.BoxGeometry(15,7.2,9), fallbackWall, 0,3.65,0);
  fallbackPart(new THREE.BoxGeometry(15.4,0.22,9.4), fallbackGlow, 0,7.25,0);
  fallbackPart(new THREE.BoxGeometry(15.4,0.18,9.4), fallbackGlow, 0,0.16,0);
  fallbackPart(new THREE.BoxGeometry(9.2,4.1,0.10), fallbackGlass, 0,3.05,4.58);
  fallbackPart(new THREE.BoxGeometry(2.2,3.3,0.16), fallbackGlow, 0,2.0,4.70);
  fallbackPart(new THREE.BoxGeometry(3.0,4.4,0.20), fallbackWall, 0,3.0,4.76);
  fallbackPart(new THREE.BoxGeometry(0.14,4.2,0.15), fallbackGlow, -5.1,3.15,4.72);
  fallbackPart(new THREE.BoxGeometry(0.14,4.2,0.15), fallbackGlow, 5.1,3.15,4.72);
  fallbackPart(new THREE.BoxGeometry(0.14,4.2,0.15), fallbackGlow, -7.3,3.15,4.72);
  fallbackPart(new THREE.BoxGeometry(0.14,4.2,0.15), fallbackGlow, 7.3,3.15,4.72);
  shopFallback.position.set(-20,0,-8);
  scene.add(shopFallback);

  const arenaBase = new THREE.Mesh(
    new THREE.CylinderGeometry(13.2, 13.2, 0.42, 72),
    new THREE.MeshStandardMaterial({ color: 0x1c2e43, metalness: 0.62, roughness: 0.38, emissive: 0x623719, emissiveIntensity: 0.42 })
  );
  arenaBase.position.set(20, 0.15, -8);
  scene.add(arenaBase);
  const arenaRing = new THREE.Mesh(
    new THREE.TorusGeometry(13.15, 0.16, 10, 90),
    new THREE.MeshBasicMaterial({ color: 0xffb76b })
  );
  arenaRing.rotation.x = Math.PI / 2;
  arenaRing.position.set(20, 0.38, -8);
  scene.add(arenaRing);

  // A third building remains dedicated to online rooms.
  addBox(0, 4.1, -35, 15, 8.2, 11, 0x182345, 0x6f4ec1, 0.55);
  addBox(0, 4.25, -29.38, 11.5, 5.8, 0.16, 0x10243d, 0x9a70ff, 0.72);
  addBox(0, 8.35, -35, 16, 0.28, 12, 0x403267, 0xb68aff, 0.82);
  for (const x of [-5, -2.5, 0, 2.5, 5]) addBox(x, 4, -29.25, 0.10, 4.8, 0.12, 0xc5a6ff, 0x9a70ff, 0.8);

  // Street lamps and illuminated markers around the hub.
  for (const [x, z, color] of [[-9, 8, 0x40dfff], [9, 8, 0xffb76b], [-9, -23, 0x40dfff], [9, -23, 0xffb76b], [0, -25, 0xb68aff]] as const) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.4, 10), standard(0x314b63));
    post.position.set(x, 2.2, z);
    scene.add(post);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), new THREE.MeshBasicMaterial({ color }));
    lamp.position.set(x, 4.45, z);
    scene.add(lamp);
  }

  const playerMaterial = new THREE.SpriteMaterial({ color: 0xffffff, transparent: true, depthWrite: false, alphaTest: 0.025 });
  const playerSprite = new THREE.Sprite(playerMaterial);
  playerSprite.scale.set(2.3, 3.6, 1);
  playerSprite.visible = false;
  scene.add(playerSprite);
  const textureLoader = new THREE.TextureLoader();
  textureLoader.setCrossOrigin('anonymous');
  let activePhoto = '';
  let photoRequest = 0;

  const placeModel = (object: THREE.Object3D, x: number, z: number, width: number, depth: number, height: number, zUp: boolean) => {
    if (zUp) object.rotation.x = -Math.PI / 2;
    object.updateMatrixWorld(true);
    let bounds = new THREE.Box3().setFromObject(object);
    let size = bounds.getSize(new THREE.Vector3());
    if (!zUp && size.y < size.z * 0.45) {
      object.rotation.x = -Math.PI / 2;
      object.updateMatrixWorld(true);
      bounds = new THREE.Box3().setFromObject(object);
      size = bounds.getSize(new THREE.Vector3());
    }
    const factor = Math.min(
      width / Math.max(size.x, 0.001),
      depth / Math.max(size.z, 0.001),
      height / Math.max(size.y, 0.001)
    );
    object.scale.multiplyScalar(factor);
    object.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(object);
    const center = bounds.getCenter(new THREE.Vector3());
    object.position.x += x - center.x;
    object.position.y -= bounds.min.y;
    object.position.z += z - center.z;
    object.updateMatrixWorld(true);
    object.traverse(child => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach(material => {
        const mat = material as THREE.MeshStandardMaterial;
        if ('roughness' in mat) mat.roughness = Math.min(mat.roughness ?? 0.6, 0.68);
        if ('metalness' in mat) mat.metalness = Math.max(mat.metalness ?? 0, 0.18);
      });
    });
    scene.add(object);
  };

  let running = true;
  const modelSpots = {
    shop: { x: -20, z: -8 },
    soloArena: { x: 20, z: -8 },
    onlineArena: { x: 0, z: -35 }
  };
  const modelLoad = async () => {
    const shopLoader = new FBXLoader();
    const arenaLoader = new ThreeMFLoader();
    shopLoader.setCrossOrigin('anonymous');
    arenaLoader.setCrossOrigin('anonymous');
    const [shopResult, arenaResult] = await Promise.allSettled([
      shopLoader.loadAsync('https://app-c8q5qt.v2.appdeploy.ai/resources/models/shop.fbx'),
      arenaLoader.loadAsync('https://app-c8q5qt.v2.appdeploy.ai/resources/models/colosseum.3mf')
    ]);
    if (!running) return;
    if (shopResult.status === 'fulfilled') {
      shopFallback.visible = false;
      placeModel(shopResult.value, modelSpots.shop.x, modelSpots.shop.z, 18, 14, 12, false);
    } else {
      shopFallback.visible = true;
      console.error('Could not load the uploaded shop model; showing the 3D storefront fallback', shopResult.reason);
    }
    if (arenaResult.status === 'fulfilled') {
      // The same uploaded colosseum is used for both arena destinations:
      // the challenge arena and the online multiplayer arena.
      placeModel(arenaResult.value, modelSpots.soloArena.x, modelSpots.soloArena.z, 24, 24, 8, true);
      placeModel(arenaResult.value.clone(true), modelSpots.onlineArena.x, modelSpots.onlineArena.z, 24, 24, 8, true);
    } else {
      console.error('Could not load the uploaded colosseum model from AppDeploy', arenaResult.reason);
    }
  };
  void modelLoad();

  const desiredCamera = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const projectVector = new THREE.Vector3();
  const anchorWorld = {
    shop: new THREE.Vector3(-20, 13.2, -8),
    arena: new THREE.Vector3(20, 9.2, -8),
    multiplayer: new THREE.Vector3(0, 9.2, -35)
  };
  const panelWorld = {
    shop: new THREE.Vector3(-20, 3.1, 0.8),
    arena: new THREE.Vector3(20, 2.8, 0.8),
    multiplayer: new THREE.Vector3(0, 3.2, -23.0)
  };
  let lastAnchorUpdate = 0;
  let animationFrame = 0;

  const resize = () => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas);
  window.addEventListener('resize', resize);
  resize();

  let lobbyFpsFrames = 0;
  let lobbyFpsStart = performance.now();
  const render = () => {
    if (!running) return;
    const now = performance.now();
    lobbyFpsFrames += 1;
    if (onFps && now - lobbyFpsStart >= 500) {
      onFps(Math.round(lobbyFpsFrames * 1000 / (now - lobbyFpsStart)));
      lobbyFpsFrames = 0;
      lobbyFpsStart = now;
    }
    const delta = Math.min(clock.getDelta(), 0.05);
    const s = getState();
    if (s.photo && s.photo !== activePhoto) {
      activePhoto = s.photo;
      const requestId = ++photoRequest;
      textureLoader.load(s.photo, texture => {
        if (!running || requestId !== photoRequest) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
        playerMaterial.map?.dispose();
        playerMaterial.map = texture;
        playerMaterial.needsUpdate = true;
        playerSprite.visible = true;
        const aspect = texture.image.width / Math.max(1, texture.image.height);
        playerSprite.scale.set(3.15 * aspect, 3.55, 1);
      }, undefined, error => console.warn('Could not load the selected character image', error));
    }

    const bob = s.moving ? Math.abs(Math.sin(performance.now() * 0.014)) * 0.10 : 0;
    playerSprite.position.set(s.x, 1.78 + bob, s.z);

    const heading = s.heading || 0;
    desiredCamera.set(
      s.x - Math.sin(heading) * 8.4,
      5.1,
      s.z + Math.cos(heading) * 8.4
    );
    camera.position.lerp(desiredCamera, Math.min(1, delta * 8.5));
    lookTarget.set(
      s.x + Math.sin(heading) * 1.25,
      1.45,
      s.z - Math.cos(heading) * 2.2
    );
    camera.lookAt(lookTarget);

    renderer.render(scene, camera);

    if (onAnchors && performance.now() - lastAnchorUpdate > 95) {
      const next = {} as WorldAnchors;
      (Object.keys(anchorWorld) as Array<keyof WorldAnchors>).forEach(id => {
        projectVector.copy(anchorWorld[id]).project(camera);
        const visible = projectVector.z > -1 && projectVector.z < 1;
        const panelPoint = new THREE.Vector3().copy(panelWorld[id]).project(camera);
        next[id] = {
          x: (projectVector.x * 0.5 + 0.5) * canvas.clientWidth,
          y: (-projectVector.y * 0.5 + 0.5) * canvas.clientHeight,
          panelX: (panelPoint.x * 0.5 + 0.5) * canvas.clientWidth,
          panelY: (-panelPoint.y * 0.5 + 0.5) * canvas.clientHeight,
          visible
        };
      });
      onAnchors(next);
      lastAnchorUpdate = performance.now();
    }
    animationFrame = requestAnimationFrame(render);
  };
  animationFrame = requestAnimationFrame(render);

  return () => {
    running = false;
    cancelAnimationFrame(animationFrame);
    resizeObserver?.disconnect();
    window.removeEventListener('resize', resize);
    playerMaterial.map?.dispose();
    playerMaterial.dispose();
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      materials.forEach(material => material.dispose());
    });
    renderer.dispose();
  };
}
