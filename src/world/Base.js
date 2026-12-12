import * as THREE from 'three';
import { PartBuilder, M4 } from '../models/Loft.js';
import { helipadTexture, canvasTex, corrugatedNormal, radialGlowTexture, makeCanvas, noiseFill } from '../models/Textures.js';

/** Horizon Station: coastal rescue base with helipad, hangar, tower, fuel farm and lighthouse. */
export class RescueBase {
  constructor(terrain) {
    this.terrain = terrain;
    this.group = new THREE.Group();
    terrain.group.add(this.group);
    this.island = terrain.addIsland({ x: 0, z: 0, radius: 430, height: 55, type: 'base', seed: 3 });
    this.padPos = new THREE.Vector3(0, 0, 0);
    this.padRadius = 13;
    this.lights = [];
    this.build();
  }

  build() {
    const t = this.terrain;
    const g = this.group;
    const ground = t.heightAt(0, 0);
    const padTop = Math.max(ground, 8) + 1.2;
    this.padPos.set(0, padTop, 0);

    const glow = radialGlowTexture(64);
    const sprite = (color, size, pos) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.scale.setScalar(size); s.position.copy(pos); g.add(s); return s;
    };

    // ---------------- helipad deck
    const padTex = canvasTex(helipadTexture(1024, 'H'));
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.8 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(30, 1.2, 30), [
      new THREE.MeshStandardMaterial({ color: 0x5a5d60, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0x5a5d60, roughness: 0.8 }),
      padMat, new THREE.MeshStandardMaterial({ color: 0x4a4d50 }), new THREE.MeshStandardMaterial({ color: 0x5a5d60, roughness: 0.8 }), new THREE.MeshStandardMaterial({ color: 0x5a5d60, roughness: 0.8 }),
    ]);
    deck.position.set(0, padTop - 0.6, 0);
    deck.receiveShadow = true; deck.castShadow = true;
    g.add(deck);
    t.addStructure(-15, 15, -15, 15, padTop);
    // perimeter safety net + edge lights
    const pb = new PartBuilder();
    for (const s of [-1, 1]) {
      pb.add('net', new THREE.BoxGeometry(31, 0.05, 1.6), M4([0, padTop - 0.2, s * 15.8], [s * 0.25, 0, 0]));
      pb.add('net', new THREE.BoxGeometry(1.6, 0.05, 31), M4([s * 15.8, padTop - 0.2, 0], [0, 0, -s * 0.25]));
    }
    // support pillars
    for (const x of [-12, 0, 12]) for (const z of [-12, 0, 12]) {
      const h = padTop - t.heightAt(x, z);
      if (h > 0.5) pb.add('concrete', new THREE.CylinderGeometry(0.6, 0.7, h, 10), M4([x, padTop - 1.2 - h / 2 + 0.6, z]));
    }
    this.edgeLights = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = new THREE.Vector3(Math.cos(a) * 14, padTop + 0.15, Math.sin(a) * 14);
      pb.add('metal', new THREE.CylinderGeometry(0.1, 0.12, 0.25, 8), M4([p.x, padTop + 0.05, p.z]));
      this.edgeLights.push(sprite(new THREE.Color(0.3, 3.0, 0.6), 1.2, p));
    }
    // floodlight poles
    for (const [x, z] of [[-17, -17], [17, -17], [17, 17], [-17, 17]]) {
      const base = t.heightAt(x, z);
      const hgt = padTop + 7 - base;
      pb.add('metal', new THREE.CylinderGeometry(0.15, 0.2, hgt, 8), M4([x, base + hgt / 2, z]));
      pb.add('metal', new THREE.BoxGeometry(1.2, 0.5, 0.5), M4([x, base + hgt, z]));
      this.lights.push(sprite(new THREE.Color(3, 2.8, 2.4), 3.5, new THREE.Vector3(x * 0.95, base + hgt - 0.3, z * 0.95)));
    }
    this.padLight = new THREE.PointLight(0xfff0dd, 0, 70, 1.4);
    this.padLight.position.set(0, padTop + 14, 0);
    g.add(this.padLight);

    // windsock
    const wsBase = t.heightAt(22, -8);
    pb.add('metal', new THREE.CylinderGeometry(0.08, 0.1, padTop + 6 - wsBase, 8), M4([22, (padTop + 6 + wsBase) / 2, -8]));
    this.windsock = new THREE.Group();
    this.windsock.position.set(22, padTop + 6, -8);
    const sockGeo = new THREE.CylinderGeometry(0.45, 0.2, 2.6, 16, 4, true).rotateX(Math.PI / 2);
    sockGeo.translate(0, 0, 1.3);
    const sockC = makeCanvas(64, 64), sg = sockC.getContext('2d');
    for (let i = 0; i < 5; i++) { sg.fillStyle = i % 2 ? '#f2f2f2' : '#ff6a14'; sg.fillRect(0, i * 12.8, 64, 12.8); }
    const sockTex = canvasTex(sockC); sockTex.rotation = Math.PI / 2;
    const sock = new THREE.Mesh(sockGeo, new THREE.MeshStandardMaterial({ color: 0xff6a14, side: THREE.DoubleSide, roughness: 0.8 }));
    this.windsock.add(sock);
    this.sock = sock;
    g.add(this.windsock);

    // ---------------- hangar building
    const hx = -78, hz = 6;
    const hb = Math.max(t.heightAt(hx, hz), 8);
    const corr = corrugatedNormal(256, 64, 24);
    corr.repeat.set(12, 4);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xbfc4c8, roughness: 0.5, metalness: 0.6, normalMap: corr });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8e979e, roughness: 0.5, metalness: 0.7, normalMap: corr, side: THREE.DoubleSide });
    const walls = new THREE.Mesh(new THREE.BoxGeometry(48, 13, 36), wallMat);
    walls.position.set(hx, hb + 6.5, hz);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 36, 32, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2), roofMat);
    roof.scale.set(1, 0.3, 1);
    roof.position.set(hx, hb + 13, hz);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(36, 11), new THREE.MeshStandardMaterial({ color: 0x0d0f11, roughness: 1 }));
    door.position.set(hx + 24.05, hb + 5.5, hz); door.rotation.y = Math.PI / 2;
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(48, 1.2), new THREE.MeshStandardMaterial({ color: 0xe0601f, roughness: 0.6 }));
    stripe.position.set(hx, hb + 12.2, hz + 18.05);
    const signC = makeCanvas(1024, 128), sgc = signC.getContext('2d');
    sgc.fillStyle = '#e8eaec'; sgc.fillRect(0, 0, 1024, 128); sgc.fillStyle = '#c4501c'; sgc.font = 'bold 84px Arial'; sgc.textAlign = 'center'; sgc.fillText('HORIZON RESCUE STATION', 512, 96);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(30, 3.75), new THREE.MeshStandardMaterial({ map: canvasTex(signC), roughness: 0.6 }));
    sign.position.set(hx + 24.1, hb + 11.6, hz); sign.rotation.y = Math.PI / 2;
    for (const m of [walls, roof]) { m.castShadow = true; m.receiveShadow = true; }
    g.add(walls, roof, door, stripe, sign);
    t.addStructure(hx - 24, hx + 24, hz - 18, hz + 18, hb + 17);
    // apron
    const apronC = makeCanvas(512, 512); const ac = apronC.getContext('2d');
    ac.fillStyle = '#55585b'; ac.fillRect(0, 0, 512, 512);
    noiseFill(ac, 512, 512, { scale: 0.03, alpha: 0.3, color: [30, 30, 30], seed: 5, octaves: 4 });
    ac.strokeStyle = '#d8b030'; ac.lineWidth = 6; ac.beginPath(); ac.moveTo(0, 256); ac.lineTo(512, 256); ac.stroke();
    // runs from the hangar doors to the helipad's western edge, never under the deck
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(50, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvasTex(apronC), roughness: 0.85 }));
    apron.position.set(-40.5, Math.max(t.heightAt(-40.5, 6), 8) + 0.08, 6);
    apron.receiveShadow = true;
    g.add(apron);

    // ---------------- control tower
    const tx = 42, tz = -48;
    const tb = Math.max(t.heightAt(tx, tz), 8);
    pb.add('concrete', new THREE.CylinderGeometry(3, 3.6, 22, 16), M4([tx, tb + 11, tz]));
    pb.add('dark', new THREE.CylinderGeometry(5.2, 4.2, 0.6, 16), M4([tx, tb + 22.3, tz]));
    pb.add('dark', new THREE.CylinderGeometry(5.0, 5.2, 0.6, 16), M4([tx, tb + 26.3, tz]));
    pb.add('metal', new THREE.CylinderGeometry(0.06, 0.06, 6, 6), M4([tx, tb + 29.6, tz]));
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 4.4, 3.6, 16, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x1a2630, roughness: 0.05, metalness: 0.2, emissive: 0x2a3a40, emissiveIntensity: 0, clearcoat: 1 }));
    cab.position.set(tx, tb + 24.4, tz);
    this.towerCab = cab;
    g.add(cab);
    t.addStructure(tx - 5, tx + 5, tz - 5, tz + 5, tb + 27);
    this.beacon = new THREE.Group(); this.beacon.position.set(tx, tb + 32.6, tz);
    const bw = sprite(new THREE.Color(5, 5, 5), 4, new THREE.Vector3()); this.beacon.add(bw); bw.position.set(1, 0, 0);
    const bg = sprite(new THREE.Color(0.5, 6, 1), 4, new THREE.Vector3()); this.beacon.add(bg); bg.position.set(-1, 0, 0);
    g.add(this.beacon);
    this.beaconSprites = [bw, bg];

    // ---------------- fuel farm
    for (const [x, z] of [[58, 34], [70, 34], [58, 46]]) {
      const b = Math.max(t.heightAt(x, z), 8);
      pb.add('white', new THREE.CylinderGeometry(4.5, 4.5, 7, 24), M4([x, b + 3.5, z]));
      pb.add('metal', new THREE.CylinderGeometry(4.6, 4.6, 0.3, 24), M4([x, b + 7.1, z]));
      t.addStructure(x - 4.5, x + 4.5, z - 4.5, z + 4.5, b + 7.2);
    }
    // ambulance + crew buildings
    const ab = Math.max(t.heightAt(26, 18), 8);
    pb.add('white', new THREE.BoxGeometry(2.3, 2.6, 6), M4([26, ab + 1.5, 18]));
    pb.add('red', new THREE.BoxGeometry(2.32, 0.35, 6.02), M4([26, ab + 1.6, 18]));
    pb.add('dark', new THREE.BoxGeometry(2.0, 0.8, 0.1), M4([26, ab + 2.1, 21.02]));
    this.ambulancePos = new THREE.Vector3(26, ab, 18);
    const ob = Math.max(t.heightAt(30, 60), 8);
    pb.add('white', new THREE.BoxGeometry(26, 7, 14), M4([30, ob + 3.5, 60]));
    pb.add('dark', new THREE.BoxGeometry(26.1, 1.4, 14.1), M4([30, ob + 4.6, 60]));
    t.addStructure(17, 43, 53, 67, ob + 7);
    this.officePos = new THREE.Vector3(30, ob, 60);

    // ---------------- lighthouse on the eastern point
    let lx = 172, lz = 100;
    for (let r = 120; r < 600; r += 4) {
      const h = t.heightAt(r * 0.86, r * 0.5);
      if (h >= 6) { lx = r * 0.86; lz = r * 0.5; } else if (r > 200) break;
    }
    const lb = t.heightAt(lx, lz);
    pb.add('white', new THREE.CylinderGeometry(2.2, 3.2, 24, 20), M4([lx, lb + 12, lz]));
    pb.add('red', new THREE.CylinderGeometry(2.25, 2.4, 3.5, 20), M4([lx, lb + 16, lz]));
    pb.add('red', new THREE.CylinderGeometry(2.6, 2.3, 1.2, 20), M4([lx, lb + 28.2, lz]));
    pb.add('dark', new THREE.CylinderGeometry(2.7, 2.7, 0.4, 20), M4([lx, lb + 24.2, lz]));
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 3, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xfff4c8, emissive: 0xfff0c0, emissiveIntensity: 0, transparent: true, opacity: 0.85 }));
    lamp.position.set(lx, lb + 26, lz);
    this.lamp = lamp;
    g.add(lamp);
    t.addStructure(lx - 3, lx + 3, lz - 3, lz + 3, lb + 29);
    // rotating light beam
    this.lhBeam = new THREE.Group();
    this.lhBeam.position.set(lx, lb + 26, lz);
    const beamGeo = new THREE.ConeGeometry(18, 400, 24, 1, true);
    beamGeo.translate(0, -200, 0); beamGeo.rotateZ(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
    for (const s of [1, -1]) { const b = new THREE.Mesh(beamGeo, beamMat); b.rotation.y = s > 0 ? 0 : Math.PI; this.lhBeam.add(b); }
    this.lhBeamMat = beamMat;
    g.add(this.lhBeam);

    // ---------------- pier and moored boats
    const px0 = -60, pz0 = 330;
    const pierTop = 2.2;
    let pierStart = 0;
    for (let z = 150; z < 520; z += 4) { if (t.heightAt(-60, z) < pierTop - 0.5) { pierStart = z; break; } }
    if (pierStart) {
      pb.add('wood', new THREE.BoxGeometry(5, 0.4, 70), M4([px0, pierTop, pierStart + 33]));
      for (let z = pierStart; z < pierStart + 70; z += 7) for (const x of [-2.2, 2.2]) pb.add('wood', new THREE.CylinderGeometry(0.25, 0.25, 8, 6), M4([px0 + x, pierTop - 3.8, z]));
      this.pierEnd = new THREE.Vector3(px0, pierTop, pierStart + 68);
    }

    this.static = pb.build({
      net: new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.9, transparent: true, opacity: 0.85 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0x8d8f90, roughness: 0.85 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x6b7075, roughness: 0.4, metalness: 0.8 }),
      white: new THREE.MeshStandardMaterial({ color: 0xe6e6e2, roughness: 0.55 }),
      red: new THREE.MeshStandardMaterial({ color: 0xb02a22, roughness: 0.55 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.6, metalness: 0.4 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x6b5540, roughness: 0.95 }),
    });
    g.add(this.static);
  }

  update(dt, env, time) {
    const night = env.nightFactor;
    const dim = Math.max(night, env.storminess * 0.8);
    for (const s of this.edgeLights) s.material.opacity = 0.25 + dim * 0.75;
    for (const s of this.lights) s.material.opacity = dim;
    this.padLight.intensity = dim * 140;
    this.towerCab.material.emissiveIntensity = dim * 0.8;
    this.beacon.rotation.y += dt * 2.2;
    for (const s of this.beaconSprites) s.material.opacity = 0.2 + dim * 0.8;
    this.lamp.material.emissiveIntensity = 0.3 + dim * 4;
    this.lhBeam.rotation.y += dt * 0.6;
    this.lhBeamMat.opacity = dim * 0.07;
    // windsock points downwind and fills with wind speed
    const w = env.windSpeed;
    this.windsock.rotation.y = env.windDir + Math.sin(time * 3) * 0.08 * (w / 10);
    this.windsock.rotation.x = 0.0 + (1 - Math.min(1, w / 14)) * 1.1;
  }
}
