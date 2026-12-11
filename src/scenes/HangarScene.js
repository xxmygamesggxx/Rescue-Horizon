import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildHelicopter } from '../models/HelicopterModel.js';
import { PartBuilder, M4 } from '../models/Loft.js';
import { concreteTexture, canvasTex, corrugatedNormal, makeCanvas, noiseFill, heightToNormal } from '../models/Textures.js';
import { createSkyMaterial } from '../world/Sky.js';

/** Large maintenance hangar with a turntable preview of any helicopter in the catalogue. */
export class HangarScene {
  constructor(engine) {
    this.engine = engine;
    const scene = (this.scene = new THREE.Scene());
    const pm = new THREE.PMREMGenerator(engine.renderer);
    this.envTex = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environment = this.envTex;
    scene.environmentIntensity = 0.55;
    scene.background = new THREE.Color(0x0b0d10);
    this.cache = new Map();
    this.current = null;
    this.t = 0;
    this.build();
    this.controls = new OrbitControls(engine.camera, engine.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 9;
    this.controls.maxDistance = 38;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 2.2, 0);
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.5;
    this.controls.enabled = false;
  }

  build() {
    const s = this.scene;
    // floor: polished epoxy concrete with markings
    const fc = concreteTexture(2048, 21, [104, 108, 110]);
    const g = fc.getContext('2d');
    g.strokeStyle = 'rgba(230,180,40,0.85)'; g.lineWidth = 14;
    g.beginPath(); g.arc(1024, 1024, 520, 0, Math.PI * 2); g.stroke();
    g.setLineDash([60, 40]); g.beginPath(); g.moveTo(0, 1700); g.lineTo(2048, 1700); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(230,180,40,0.85)';
    for (let i = 0; i < 2048; i += 120) { g.beginPath(); g.moveTo(i, 1880); g.lineTo(i + 60, 1880); g.lineTo(i + 120, 1960); g.lineTo(i + 60, 1960); g.fill(); }
    const floorTex = canvasTex(fc);
    floorTex.anisotropy = 16;
    const hc = makeCanvas(512, 512); const hg = hc.getContext('2d'); hg.fillStyle = '#808080'; hg.fillRect(0, 0, 512, 512);
    noiseFill(hg, 512, 512, { scale: 0.05, alpha: 0.4, color: [60, 60, 60], seed: 4, octaves: 4 });
    const floorN = heightToNormal(hc, 0.6); floorN.repeat.set(6, 6);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(64, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorTex, normalMap: floorN, roughness: 0.32, metalness: 0.0, envMapIntensity: 1.2 }));
    floor.receiveShadow = true;
    s.add(floor);

    // turntable
    this.table = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.8, 0.25, 96), new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.35, metalness: 0.6 }));
    disc.position.y = 0.125; disc.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(9.6, 0.06, 8, 128), new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xff6a1a, emissiveIntensity: 2.5 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.26;
    this.table.add(disc, ring);
    s.add(this.table);

    // walls: corrugated steel
    const corr = corrugatedNormal(256, 64, 20); corr.repeat.set(16, 3);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x6f777f, roughness: 0.45, metalness: 0.75, normalMap: corr, side: THREE.DoubleSide });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(64, 22), wallMat); back.position.set(0, 11, -32);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(64, 22), wallMat); left.position.set(-32, 11, 0); left.rotation.y = Math.PI / 2;
    const right = left.clone(); right.position.x = 32; right.rotation.y = -Math.PI / 2;
    s.add(back, left, right);
    // big open doors at the front showing the evening sky and ocean
    const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), createSkyMaterial());
    const u = sky.material.uniforms;
    u.uZenith.value.setRGB(0.12, 0.2, 0.4); u.uHorizon.value.setRGB(1.0, 0.56, 0.3); u.uGround.value.setRGB(0.02, 0.05, 0.08);
    u.uSunDir.value.set(0.2, 0.06, 1).normalize(); u.uSunColor.value.setRGB(1.6, 0.85, 0.45); u.uCoverage.value = 0.45;
    s.add(sky);
    this.sky = sky;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(800, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b2030, roughness: 0.08, metalness: 0.2 }));
    sea.position.set(0, -1.5, 230);
    s.add(sea);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(64, 30).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3e4246, roughness: 0.8 }));
    apron.position.set(0, -0.01, 47);
    s.add(apron);

    // roof trusses and lights
    const pb = new PartBuilder();
    for (let z = -28; z <= 28; z += 8) {
      pb.add('steel', new THREE.BoxGeometry(64, 0.5, 0.4), M4([0, 20, z]));
      for (let x = -28; x <= 28; x += 4) pb.add('steel', new THREE.BoxGeometry(0.15, 2.8, 0.15), M4([x, 18.6, z], [0, 0, (x / 4) % 2 ? 0.5 : -0.5]));
      pb.add('steel', new THREE.BoxGeometry(64, 0.3, 0.3), M4([0, 17.2, z]));
      for (const x of [-31.5, 31.5]) pb.add('steel', new THREE.BoxGeometry(0.6, 20, 0.6), M4([x, 10, z]));
    }
    pb.add('roof', new THREE.BoxGeometry(64, 0.2, 64), M4([0, 21, 0]));
    // front door frame
    pb.add('steel', new THREE.BoxGeometry(64, 3, 1), M4([0, 20.5, 32]));
    for (const x of [-32, 32]) pb.add('steel', new THREE.BoxGeometry(1, 22, 1), M4([x, 11, 32]));
    // door panels slid aside
    for (const x of [-30, 30]) pb.add('door', new THREE.BoxGeometry(4, 19, 0.4), M4([x, 9.5, 31]));
    // props: tool carts, fuel drums, crates, stairs
    for (let i = 0; i < 5; i++) pb.add('drum', new THREE.CylinderGeometry(0.42, 0.42, 1.0, 16), M4([-26 + (i % 3) * 0.95, 0.5, -26 + Math.floor(i / 3) * 0.95]));
    for (const [x, z, sx, sy, sz] of [[24, -24, 2.4, 1.6, 1.6], [26.5, -24, 1.6, 1.0, 1.6], [24, -21.5, 1.6, 2.4, 1.6], [-24, 18, 1.2, 1.0, 2.4]]) pb.add('crate', new THREE.BoxGeometry(sx, sy, sz), M4([x, sy / 2, z]));
    pb.add('cart', new THREE.BoxGeometry(1.2, 0.9, 0.6), M4([14, 0.75, -10]));
    pb.add('cart', new THREE.BoxGeometry(1.2, 0.05, 0.6), M4([14, 0.3, -10]));
    for (let i = 0; i < 6; i++) pb.add('steel', new THREE.BoxGeometry(1.4, 0.12, 0.35), M4([-16, 0.25 + i * 0.32, -8 + i * 0.3]));
    pb.add('steel', new THREE.BoxGeometry(0.08, 2.4, 2.2), M4([-16.7, 1.2, -7.2], [0.6, 0, 0]));
    pb.add('steel', new THREE.BoxGeometry(0.08, 2.4, 2.2), M4([-15.3, 1.2, -7.2], [0.6, 0, 0]));
    // wall banner
    const bc = makeCanvas(1024, 256); const bg = bc.getContext('2d');
    bg.fillStyle = '#c8501e'; bg.fillRect(0, 0, 1024, 256);
    bg.fillStyle = '#fff'; bg.font = '300 84px Arial'; bg.textAlign = 'center'; bg.fillText('RESCUE  HORIZON', 512, 120);
    bg.font = 'bold 34px Arial'; bg.fillText('SO THAT OTHERS MAY LIVE', 512, 190);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(20, 5), new THREE.MeshStandardMaterial({ map: canvasTex(bc), roughness: 0.8 }));
    banner.position.set(0, 13, -31.8);
    s.add(banner);
    const built = pb.build({
      steel: new THREE.MeshStandardMaterial({ color: 0x4a5056, roughness: 0.5, metalness: 0.8 }),
      roof: new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.9 }),
      door: new THREE.MeshStandardMaterial({ color: 0x8a9298, roughness: 0.45, metalness: 0.7, normalMap: corr }),
      drum: new THREE.MeshStandardMaterial({ color: 0x1f4f8a, roughness: 0.5, metalness: 0.5 }),
      crate: new THREE.MeshStandardMaterial({ color: 0x6e5a3e, roughness: 0.9 }),
      cart: new THREE.MeshStandardMaterial({ color: 0xb8241c, roughness: 0.45, metalness: 0.4 }),
    });
    s.add(built);

    // lighting: hanging high-bay lamps + rim light from the doors
    s.add(new THREE.HemisphereLight(0x9fb3c8, 0x1a1a1a, 0.5));
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff3e0, emissiveIntensity: 6 });
    for (const [x, z, cast] of [[0, 0, true], [-14, -12, false], [14, -12, false], [-14, 12, false], [14, 12, false]]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.3, 24), lampMat);
      lamp.position.set(x, 16.5, z);
      s.add(lamp);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3.5, 4), new THREE.MeshBasicMaterial({ color: 0x111111 }));
      cable.position.set(x, 18.5, z); s.add(cable);
      const sl = new THREE.SpotLight(0xfff1de, cast ? 2200 : 900, 60, 0.75, 0.6, 1.8);
      sl.position.set(x, 16.2, z);
      sl.target.position.set(x * 0.4, 0, z * 0.4);
      sl.castShadow = cast;
      if (cast) { sl.shadow.mapSize.set(2048, 2048); sl.shadow.bias = -0.0002; sl.shadow.normalBias = 0.03; }
      s.add(sl, sl.target);
    }
    const rim = new THREE.DirectionalLight(0xffa66a, 1.6);
    rim.position.set(10, 8, 60);
    s.add(rim);
  }

  show(spec) {
    if (this.current) this.table.remove(this.current.root);
    let b = this.cache.get(spec.id);
    if (!b) {
      b = buildHelicopter(spec);
      b.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      for (const k of ['navL', 'navR', 'tailLight']) b.parts.nav[k].material.opacity = 0.8;
      b.parts.nav.beaconTop.material.opacity = 0; b.parts.nav.beaconBot.material.opacity = 0;
      b.parts.searchlight.beam.visible = false;
      this.cache.set(spec.id, b);
    }
    b.root.position.set(0, 0.25, 0);
    this.table.add(b.root);
    this.current = b;
    const s = b.dims.scale;
    this.controls.minDistance = 9 * s;
    this.controls.maxDistance = 38 * s;
    return b;
  }

  activate(spec) {
    const cam = this.engine.camera;
    cam.fov = 45; cam.near = 0.1; cam.updateProjectionMatrix();
    cam.position.set(14, 5, 16);
    this.controls.target.set(0, 2.2, 0);
    this.controls.enabled = true;
    this.show(spec);
    this.engine.setScene(this.scene, cam);
  }

  deactivate() { this.controls.enabled = false; }

  update(dt) {
    this.t += dt;
    this.controls.update();
    this.table.rotation.y += dt * 0.0;
    if (this.current) {
      const p = this.current.parts;
      p.main.bladeGroup.rotation.y -= dt * 0.25;
      p.tail.bladeGroup.rotation.y += dt * 1.0;
      const blink = (this.t % 1.2) < 0.12;
      p.nav.beaconTop.material.opacity = blink ? 1 : 0;
      for (const m of [this.current.materials.blade, this.current.materials.bladeTip]) m.opacity = 1;
    }
  }
}
