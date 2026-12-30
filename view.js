// Three.js scene: board, pieces, aim guide, particles and camera.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HALF, POCKETS, POCKET_R, BASE_Z } from './engine.js';

export const BOARD_THEMES = {
  classic:{ name:'Honey birch', wood:'#f4cd8c', grain:'#b97a3c', frame:'#8a2f14', frameGrain:'#3d1005', line:'#3a1d0e', accent:'#d0342a', floor:'#12565a', price:0 },
  walnut:{ name:'Walnut evening', wood:'#c6925c', grain:'#6f4522', frame:'#2f1a12', frameGrain:'#120905', line:'#1f0f07', accent:'#8f2a20', floor:'#3b2350', price:120 },
  ivory:{ name:'Ivory studio', wood:'#f1dfbb', grain:'#c7a672', frame:'#1f4a44', frameGrain:'#0e2b28', line:'#23403c', accent:'#c25a3a', floor:'#6a2430', price:200 },
};
export const STRIKERS = {
  pearl:{ name:'Pearl blue', base:'#dbe9ff', ring:'#2456c4', price:0 },
  sunset:{ name:'Sunset', base:'#ffb14a', ring:'#c2255c', price:80 },
  jade:{ name:'Jade', base:'#8ee3b8', ring:'#0d6b50', price:120 },
  royal:{ name:'Royal gold', base:'#2c1b47', ring:'#ffd15c', price:220 },
};
export const SKINS = {
  classic:{ name:'Classic', white:'#f3e3c0', black:'#1d1715', queen:'#c51f2c', price:0 },
  stone:{ name:'River stone', white:'#e6e9ec', black:'#27313d', queen:'#d9433b', price:100 },
  candy:{ name:'Candy', white:'#fff2a8', black:'#5b2a86', queen:'#ff3f72', price:160 },
};

function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function wood(g, s, base, grain, n=260) {
  g.fillStyle = base; g.fillRect(0,0,s,s);
  let seed = 11; const r = () => (seed = (seed*16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const y = r()*s, amp = 4 + r()*22, ph = r()*7, f = 1 + r()*2;
    g.strokeStyle = grain; g.globalAlpha = 0.04 + r()*0.16; g.lineWidth = 0.6 + r()*r()*7;
    g.beginPath();
    for (let x = 0; x <= s; x += s/64) { const yy = y + Math.sin(x/s*f*6.283 + ph)*amp + Math.sin(x/s*17 + ph*3)*3; x ? g.lineTo(x,yy) : g.moveTo(x,yy); }
    g.stroke();
  }
  g.globalAlpha = 1;
}

function surfaceTexture(th) {
  return canvasTex(2048, (g, s) => {
    wood(g, s, th.wood, th.grain);
    const k = s / (HALF*2);
    g.save(); g.translate(s/2, s/2); g.scale(k, k);
    const circle = (x,z,r,fill,stroke,w=0.16) => { g.beginPath(); g.arc(x,z,r,0,7); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w; g.stroke(); } };
    const line = (x1,z1,x2,z2,w=0.18) => { g.strokeStyle = th.line; g.lineWidth = w; g.beginPath(); g.moveTo(x1,z1); g.lineTo(x2,z2); g.stroke(); };
    for (let q = 0; q < 4; q++) {
      g.save(); g.rotate(q*Math.PI/2);
      line(-23.5, BASE_Z+1.59, 23.5, BASE_Z+1.59, 0.36); line(-23.5, BASE_Z-1.59, 23.5, BASE_Z-1.59, 0.14);
      for (const x of [-21.91, 21.91]) { circle(x, BASE_Z, 1.59, th.accent, th.line, 0.18); circle(x, BASE_Z, 0.95, null, '#f6dfb4', 0.14); }
      // corner arrow
      g.rotate(Math.PI/4);
      const far = (HALF-POCKET_R)*Math.SQRT2 - 4.2, near = far - 26.7;
      line(0, far, 0, near, 0.15);
      g.fillStyle = th.line; g.beginPath(); g.moveTo(0, far+1.1); g.lineTo(-0.8, far-1.2); g.lineTo(0, far-0.6); g.lineTo(0.8, far-1.2); g.fill();
      g.strokeStyle = th.line; g.lineWidth = 0.15; g.beginPath(); g.arc(0, near+3.2, 3.2, Math.PI*1.17, Math.PI*1.83, false); g.stroke();
      circle(0, near, 0.45, th.accent);
      g.restore();
    }
    circle(0,0,8.5,null,th.line,0.22); circle(0,0,8.0,null,th.accent,0.4);
    for (let i = 0; i < 8; i++) {
      g.save(); g.rotate(i*Math.PI/4); g.beginPath(); g.moveTo(0,-7.6); g.lineTo(1.15,-2.4); g.lineTo(0,-1.6); g.lineTo(-1.15,-2.4); g.closePath();
      g.fillStyle = i % 2 ? th.line : th.accent; g.globalAlpha = 0.55; g.fill(); g.restore();
    }
    circle(0,0,1.59,th.accent,th.line,0.18);
    g.restore();
    // soft occlusion along the cushions
    for (const [x0,y0,x1,y1] of [[0,0,0,60],[0,s,0,s-60],[0,0,60,0],[s,0,s-60,0]]) {
      const gr = g.createLinearGradient(x0,y0,x1,y1); gr.addColorStop(0,'rgba(40,15,0,.42)'); gr.addColorStop(1,'rgba(40,15,0,0)');
      g.fillStyle = gr; g.fillRect(0,0,s,s);
    }
  });
}

export class View {
  constructor(canvas) {
    const R = this.renderer = new THREE.WebGLRenderer({ canvas, antialias:true, powerPreference:'high-performance' });
    R.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.96;
    const S = this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(R); S.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.camera = new THREE.PerspectiveCamera(26, 1, 5, 1600);
    const sun = new THREE.DirectionalLight('#fff0d6', 1.5); sun.position.set(-58, 62, 6); sun.castShadow = true;
    sun.shadow.mapSize.set(2048,2048); Object.assign(sun.shadow.camera, { left:-52, right:52, top:52, bottom:-52, near:10, far:170 }); sun.shadow.bias = -0.0006;
    S.add(sun, new THREE.HemisphereLight('#ffe9c8', '#2a1a12', 0.35));
    this.board = new THREE.Group(); S.add(this.board);
    this.pieces = new THREE.Group(); S.add(this.pieces);
    this.meshes = new Map(); this.anims = []; this.skin = 'classic'; this.strikerStyle = 'pearl';
    this.blob = canvasTex(64, g => { const r = g.createRadialGradient(32,32,8,32,32,32); r.addColorStop(0,'rgba(0,0,0,.5)'); r.addColorStop(1,'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0,0,64,64); });
    // aim guide dots and ghost ring
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.3, 12).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ transparent:true, opacity:0.92, depthWrite:false }), 500);
    this.dots.frustumCulled = false; this.dots.count = 0; this.dots.setColorAt(0, new THREE.Color('#fff')); S.add(this.dots);
    this.ghost = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color:'#ffffff', transparent:true, opacity:0.85 }));
    this.ghost.visible = false; S.add(this.ghost);
    this.turnRing = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.34, 48).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color:'#ffd36b', transparent:true, opacity:0.9, depthWrite:false }));
    this.turnRing.visible = false; S.add(this.turnRing);
    this.extra = new THREE.Group(); S.add(this.extra);
    // particles
    const N = this.pn = 220;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N*3).fill(-999), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N*3), 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size:0.55, vertexColors:true, transparent:true, opacity:0.85, depthWrite:false }));
    this.points.frustumCulled = false; S.add(this.points); this.parts = []; this.pi = 0;
    this.cam = { az:0, el:1.0, dist:150, x:0, z:0 };
    this.want = { az:0, top:false, zoom:1, x:0 };
    this.ray = new THREE.Raycaster();
    this.margins = { top:0, bottom:0, left:0, right:0 };
  }

  buildBoard(theme) {
    const th = BOARD_THEMES[theme];
    for (const o of [...this.board.children]) { this.board.remove(o); o.traverse(m => { m.geometry?.dispose(); if (m.material) { m.material.map?.dispose(); m.material.dispose(); } }); }
    const square = (h, r=0.01) => { const s = new THREE.Shape(); s.moveTo(-h+r,-h); s.lineTo(h-r,-h); s.quadraticCurveTo(h,-h,h,-h+r); s.lineTo(h,h-r); s.quadraticCurveTo(h,h,h-r,h); s.lineTo(-h+r,h); s.quadraticCurveTo(-h,h,-h,h-r); s.lineTo(-h,-h+r); s.quadraticCurveTo(-h,-h,-h+r,-h); return s; };
    const shape = new THREE.Shape([[-HALF,-HALF],[HALF,-HALF],[HALF,HALF],[-HALF,HALF]].map(a => new THREE.Vector2(...a)));
    for (const p of POCKETS) { const h = new THREE.Path(); h.absarc(p.x, -p.z, POCKET_R-0.03, 0, Math.PI*2, true); shape.holes.push(h); }
    const geo = new THREE.ShapeGeometry(shape, 40);
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i)+HALF)/(2*HALF), (pos.getY(i)+HALF)/(2*HALF));
    geo.rotateX(-Math.PI/2);
    const top = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map:surfaceTexture(th), roughness:0.38, metalness:0, envMapIntensity:0.45 }));
    top.receiveShadow = true; this.board.add(top);

    const ftex = canvasTex(1024, (g,s) => wood(g, s, th.frame, th.frameGrain, 200));
    ftex.wrapS = ftex.wrapT = THREE.RepeatWrapping; ftex.repeat.set(1/50, 1/50);
    const fshape = square(HALF+4.3, 6); const inner = new THREE.Path(); inner.moveTo(-HALF-0.35,-HALF-0.35); inner.lineTo(-HALF-0.35,HALF+0.35); inner.lineTo(HALF+0.35,HALF+0.35); inner.lineTo(HALF+0.35,-HALF-0.35); inner.closePath(); fshape.holes.push(inner);
    const fgeo = new THREE.ExtrudeGeometry(fshape, { depth:5.6, bevelEnabled:true, bevelSize:0.35, bevelThickness:0.7, bevelSegments:5, curveSegments:24 });
    fgeo.rotateX(-Math.PI/2); fgeo.translate(0,-3.6,0);
    const frame = new THREE.Mesh(fgeo, new THREE.MeshPhysicalMaterial({ map:ftex, roughness:0.32, clearcoat:0.6, clearcoatRoughness:0.3, envMapIntensity:0.4 }));
    frame.castShadow = frame.receiveShadow = true; this.board.add(frame);

    const brass = new THREE.MeshStandardMaterial({ color:'#c99236', metalness:0.85, roughness:0.42, envMapIntensity:0.6 });
    const inlay = new THREE.ShapeGeometry((() => { const o = square(HALF+2.45, 2.5), i = new THREE.Path(square(HALF+2.05, 2.2).getPoints().reverse()); o.holes.push(i); return o; })(), 12).rotateX(-Math.PI/2);
    const strip = new THREE.Mesh(inlay, brass); strip.position.y = 2.72; this.board.add(strip);
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      const cs = new THREE.Shape(), E = HALF+4.3, L = 9;
      cs.moveTo(E-L, E); cs.lineTo(E-6, E); cs.quadraticCurveTo(E, E, E, E-6); cs.lineTo(E, E-L); cs.quadraticCurveTo(E-2.2, E-2.2, E-L, E);
      const cap = new THREE.Mesh(new THREE.ShapeGeometry(cs, 16).rotateX(-Math.PI/2), brass.clone());
      cap.material.side = THREE.DoubleSide; cap.scale.set(sx, 1, sz); cap.position.y = 2.76; this.board.add(cap);
      const screw = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI*2, 0, Math.PI/2), brass.clone()); screw.scale.y = 0.45; screw.position.set(sx*(E-2.7), 2.76, sz*(E-2.7)); this.board.add(screw);
    }

    const net = canvasTex(128, g => { g.fillStyle = '#0d0705'; g.fillRect(0,0,128,128); g.strokeStyle = '#6d5a48'; g.lineWidth = 2; for (let i=-128;i<256;i+=16) { g.beginPath(); g.moveTo(i,0); g.lineTo(i+128,128); g.moveTo(i,128); g.lineTo(i+128,0); g.stroke(); } });
    net.wrapS = THREE.RepeatWrapping; net.repeat.set(3,1);
    for (const p of POCKETS) {
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(POCKET_R-0.03, POCKET_R*0.85, 6, 40, 1, true), new THREE.MeshBasicMaterial({ map:net, side:THREE.BackSide }));
      wall.position.set(p.x,-3.01,p.z);
      const floor = new THREE.Mesh(new THREE.CircleGeometry(POCKET_R*0.85, 32).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color:'#050201' }));
      floor.position.set(p.x,-6,p.z);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(POCKET_R+0.05, 0.17, 10, 48).rotateX(Math.PI/2), new THREE.MeshStandardMaterial({ color:'#c79a4b', metalness:0.85, roughness:0.28 }));
      lip.position.set(p.x,0.02,p.z);
      this.board.add(wall, floor, lip);
    }
    const under = new THREE.Mesh(new THREE.PlaneGeometry(900,900).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color:'#ffffff', map:canvasTex(1024, (g,s) => { g.fillStyle = '#04141a'; g.fillRect(0,0,s,s); const r = g.createRadialGradient(s/2,s/2,20,s/2,s/2,s*0.22); r.addColorStop(0, th.floor); r.addColorStop(0.55, th.floor); r.addColorStop(1,'#04141a'); g.fillStyle = r; g.fillRect(0,0,s,s); const sh = g.createRadialGradient(s/2,s/2+6,s*0.05,s/2,s/2+6,s*0.085); sh.addColorStop(0,'rgba(0,0,0,.65)'); sh.addColorStop(1,'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(0,0,s,s); }), toneMapped:false }));
    under.position.y = -7; this.board.add(under);
    this.scene.background = new THREE.Color('#04141a');
  }

  pieceColor(b) {
    const k = SKINS[this.skin];
    if (b.type === 'color') return b.color;
    if (b.type === 'queen') return this.goldQueen ? '#ffc93c' : k.queen;
    return k[b.type];
  }

  makeMesh(b) {
    const r = b.r, striker = b.type === 'striker', h = striker ? 1.05 : 0.82 * (r > 1.8 && !striker ? 1.3 : 1), bv = 0.2;
    const prof = [[0.001,-h/2],[r-bv,-h/2],[r-bv*0.3,-h/2+bv*0.3],[r,-h/2+bv],[r,h/2-bv],[r-bv*0.3,h/2-bv*0.3],[r-bv,h/2],[0.001,h/2]].map(a => new THREE.Vector2(...a));
    const st = STRIKERS[this.strikerStyle];
    const col = striker ? st.base : this.pieceColor(b);
    const shiny = b.type === 'black' ? 0.14 : b.type === 'queen' ? 0.1 : 0.24;
    const mat = new THREE.MeshPhysicalMaterial({ color:col, roughness:shiny+0.14, clearcoat:0.7, clearcoatRoughness:shiny*0.6, metalness:(b.type === 'queen' && this.goldQueen) ? 0.75 : 0, envMapIntensity:0.55 });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), mat); body.castShadow = true; g.add(body);
    const face = canvasTex(256, (c) => {
      c.translate(128,128);
      const ring = (rr,w,s) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.arc(0,0,rr,0,7); c.stroke(); };
      const dark = 'rgba(0,0,0,.28)', light = 'rgba(255,255,255,.3)';
      if (striker) {
        ring(108,14,st.ring); ring(72,5,st.ring);
        c.fillStyle = st.ring; for (let i=0;i<8;i++) { c.rotate(Math.PI/4); c.beginPath(); c.moveTo(0,-62); c.lineTo(13,-18); c.lineTo(-13,-18); c.fill(); }
        c.beginPath(); c.arc(0,0,14,0,7); c.fill();
      } else {
        ring(100,7,dark); ring(91,3,light); ring(58,6,dark); ring(50,3,light); ring(20,5,dark);
        // a small off-centre mark so spin can be seen
        c.fillStyle = light; c.beginPath(); c.arc(0,-76,7,0,7); c.fill();
      }
    });
    const cap = new THREE.Mesh(new THREE.CircleGeometry(r-bv, 40).rotateX(-Math.PI/2), new THREE.MeshPhysicalMaterial({ map:face, transparent:true, roughness:0.5, clearcoat:0.25, envMapIntensity:0.5, polygonOffset:true, polygonOffsetFactor:-2 }));
    cap.position.y = h/2 + 0.012; g.add(cap);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(r*2.7, r*2.7).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ map:this.blob, transparent:true, depthWrite:false }));
    sh.position.y = -h/2 + 0.02; g.add(sh);
    g.userData = { h, shadow:sh };
    return g;
  }

  // (re)create meshes for a set of bodies
  setBodies(bodies) {
    for (const m of this.meshes.values()) { this.pieces.remove(m); m.traverse(o => { o.geometry?.dispose(); if (o.material) { if (o.material.map !== this.blob) o.material.map?.dispose(); o.material.dispose(); } }); }
    this.meshes.clear(); this.anims = [];
    for (const b of bodies) { const m = this.makeMesh(b); this.meshes.set(b.id, m); this.pieces.add(m); }
    this.sync(bodies);
  }
  sync(bodies) {
    for (const b of bodies) {
      const m = this.meshes.get(b.id); if (!m || this.anims.some(a => a.id === b.id)) continue;
      m.visible = b.on; m.userData.shadow.visible = true;
      m.position.set(b.x, m.userData.h/2 + 0.01, b.z); m.rotation.set(0, -b.a, 0);
    }
  }
  drop(id, p, vx, vz) {
    const m = this.meshes.get(id); if (!m) return;
    this.anims = this.anims.filter(a => a.id !== id);
    m.userData.shadow.visible = false;
    this.anims.push({ id, m, t:0, x:m.position.x, z:m.position.z, y:m.position.y, p:POCKETS[p], vx, vz });
  }
  burst(x, z, color, n, speed=8, up=7) {
    const c = new THREE.Color(color), col = this.points.geometry.attributes.color;
    for (let i = 0; i < n; i++) {
      const k = this.pi = (this.pi+1) % this.pn, a = Math.random()*6.283, v = speed*(0.3+Math.random());
      this.parts[k] = { x, y:0.9, z, vx:Math.cos(a)*v, vz:Math.sin(a)*v, vy:up*Math.random(), life:0.35+Math.random()*0.5 };
      col.setXYZ(k, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  // dotted polylines: paths = [{pts:[[x,z],...], color}]
  guide(paths, ghost) {
    const o = new THREE.Object3D(), c = new THREE.Color(); let n = 0;
    for (const { pts, color, gap = 1.35 } of paths) {
      let carry = 0.6; c.set(color);
      for (let i = 1; i < pts.length; i++) {
        const [x1,z1] = pts[i-1], [x2,z2] = pts[i], len = Math.hypot(x2-x1,z2-z1);
        for (let d = carry; d < len && n < 500; d += gap) {
          o.position.set(x1+(x2-x1)*d/len, 0.09, z1+(z2-z1)*d/len); o.updateMatrix();
          this.dots.setMatrixAt(n, o.matrix); this.dots.setColorAt(n, c); n++;
        }
        carry = len < carry ? carry - len : gap - ((len - carry) % gap);
      }
    }
    this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true; this.dots.instanceColor.needsUpdate = true;
    this.ghost.visible = !!ghost; if (ghost) { this.ghost.position.set(ghost.x, 0.1, ghost.z); this.ghost.scale.setScalar(ghost.r); }
  }

  // decorations for challenges and special modes
  setExtras({ marks = [], labels = [], obstacles = [], zone = null } = {}) {
    for (const o of [...this.extra.children]) { this.extra.remove(o); o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }
    this.markers = [];
    for (const id of marks) { const m = new THREE.Mesh(new THREE.RingGeometry(2, 2.4, 40).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color:'#3ff0ff', transparent:true, depthWrite:false })); this.extra.add(m); this.markers.push({ id, m, y:0.12 }); }
    labels.forEach((id, i) => {
      const t = canvasTex(64, g => { g.fillStyle = '#12233f'; g.beginPath(); g.arc(32,32,30,0,7); g.fill(); g.fillStyle = '#fff'; g.font = '700 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(i+1,32,35); });
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map:t, depthTest:false })); s.scale.set(2.4,2.4,1); this.extra.add(s); this.markers.push({ id, m:s, y:3.2 });
    });
    for (const o of obstacles) {
      let m;
      if (o.x2 === undefined) {
        m = new THREE.Mesh(new THREE.CylinderGeometry(o.r, o.r*1.08, 2.4, 32), new THREE.MeshStandardMaterial({ color:'#d2a14f', metalness:0.85, roughness:0.25 }));
        m.position.set(o.x, 1.2, o.z);
      } else {
        const len = Math.hypot(o.x2-o.x, o.z2-o.z);
        m = new THREE.Mesh(new THREE.CapsuleGeometry(o.r, len, 6, 16).rotateZ(Math.PI/2), new THREE.MeshStandardMaterial({ color:'#5d2c14', roughness:0.35 }));
        m.position.set((o.x+o.x2)/2, o.r, (o.z+o.z2)/2); m.rotation.y = -Math.atan2(o.z2-o.z, o.x2-o.x);
      }
      m.castShadow = true; this.extra.add(m);
    }
    if (zone) [[1,'#3ff0ff',0.22],[0.6,'#3ff0ff',0.3],[0.25,'#ffffff',0.55]].forEach(([k,color,op], i) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(zone.r*k, 48).rotateX(-Math.PI/2), new THREE.MeshBasicMaterial({ color, transparent:true, opacity:op, depthWrite:false }));
      m.position.set(zone.x, 0.03 + i*0.01, zone.z); this.extra.add(m);
    });
  }

  resize(margins) {
    this.margins = margins || this.margins;
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.renderer.domElement.style.width = w+'px'; this.renderer.domElement.style.height = h+'px';
    this.fitKey = '';
  }
  // find the camera distance and screen offset that keep the whole board inside the free area
  fit(az, el) {
    const w = innerWidth, h = innerHeight, m = this.margins, cam = this.camera;
    cam.aspect = w/h; cam.clearViewOffset(); cam.updateProjectionMatrix();
    const uw = Math.max(120, w - m.left - m.right), uh = Math.max(120, h - m.top - m.bottom);
    const edge = 41.7, pts = [];
    for (const x of [-edge,edge]) for (const z of [-edge,edge]) pts.push(new THREE.Vector3(x, 1.5, z));
    let lo = 60, hi = 1400, box;
    for (let i = 0; i < 24; i++) {
      const d = (lo+hi)/2; this.place(az, el, d, 0, 0); cam.updateMatrixWorld();
      const s = pts.map(p => p.clone().project(cam));
      box = { x0:Math.min(...s.map(p=>p.x)), x1:Math.max(...s.map(p=>p.x)), y0:Math.min(...s.map(p=>p.y)), y1:Math.max(...s.map(p=>p.y)) };
      if ((box.x1-box.x0)/2*w > uw || (box.y1-box.y0)/2*h > uh) lo = d; else hi = d;
    }
    const cx = (1 + (box.x0+box.x1)/2)/2*w, cy = (1 - (box.y0+box.y1)/2)/2*h;
    return { dist:hi, ox:cx - (m.left + uw/2), oy:cy - (m.top + uh/2) };
  }
  place(az, el, dist, x, z) {
    const c = this.camera, ce = Math.cos(el);
    c.position.set(x + Math.sin(az)*ce*dist, Math.sin(el)*dist, z + Math.cos(az)*ce*dist);
    c.up.set(-Math.sin(az)*Math.sin(el), ce, -Math.cos(az)*Math.sin(el));
    c.lookAt(x, 0, z);
  }

  render(dt, bodies) {
    const c = this.cam, w = this.want, k = 1 - Math.exp(-dt*4.5);
    const elT = w.top ? Math.PI/2 - 0.001 : (innerWidth < innerHeight ? 1.42 : 1.12);
    const key = [w.az.toFixed(3), elT, innerWidth, innerHeight, JSON.stringify(this.margins)].join();
    if (key !== this.fitKey) { this.fitKey = key; this.fitted = this.fit(w.az, elT); }
    // jump straight to the fitted view when the screen changes size; glide otherwise
    const size = innerWidth+'x'+innerHeight;
    if (size !== this.size) { this.size = size; c.dist = this.fitted.dist; c.el = elT; c.az = w.az; }
    let daz = w.az - c.az; c.az += daz*k; c.el += (elT - c.el)*k;
    c.dist += (this.fitted.dist*w.zoom - c.dist)*k; c.x += (w.x*Math.cos(w.az) - c.x)*k;
    this.place(c.az, c.el, c.dist, c.x, 0);
    this.camera.setViewOffset(innerWidth, innerHeight, this.fitted.ox, this.fitted.oy, innerWidth, innerHeight);
    for (const a of this.anims) {
      a.t += dt;
      const u = Math.min(1, a.t/0.5), e = 1 - (1-u)**2;
      a.m.position.set(a.x + (a.p.x - a.x)*e, a.y - (u*u)*5.6, a.z + (a.p.z - a.z)*e);
      a.m.rotation.x = e*0.7*Math.sign(a.vz||1); a.m.rotation.z = -e*0.7*Math.sign(a.vx||1);
      if (u >= 1) a.m.visible = false;
    }
    this.anims = this.anims.filter(a => a.t < 0.5);
    for (const mk of this.markers || []) { const b = bodies.find(b => b.id === mk.id); mk.m.visible = !!(b && b.on); if (b) mk.m.position.set(b.x, mk.y, b.z); }
    const pos = this.points.geometry.attributes.position;
    this.parts.forEach((p, i) => {
      if (!p) return; p.life -= dt;
      if (p.life <= 0) { pos.setXYZ(i, 0, -999, 0); this.parts[i] = null; return; }
      p.x += p.vx*dt; p.z += p.vz*dt; p.y = Math.max(0.1, p.y + p.vy*dt); p.vy -= 22*dt; p.vx *= 1-2*dt; p.vz *= 1-2*dt; pos.setXYZ(i, p.x, p.y, p.z);
    });
    pos.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  boardPoint(px, py) {
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2(px/innerWidth*2-1, -(py/innerHeight)*2+1), this.camera);
    const d = this.ray.ray.direction, o = this.ray.ray.origin, t = (0.5 - o.y)/d.y;
    return { x:o.x + d.x*t, z:o.z + d.z*t };
  }
  screenPoint(x, z) {
    const v = new THREE.Vector3(x, 0.5, z).project(this.camera);
    return { x:(v.x+1)/2*innerWidth, y:(1-v.y)/2*innerHeight };
  }
  // map a screen-space direction to a board angle, whatever the camera is doing
  boardAngle(sx, sy, fromX, fromZ) {
    const s = this.screenPoint(fromX, fromZ), p = this.boardPoint(s.x + sx*0.4, s.y + sy*0.4);
    return Math.atan2(p.z - fromZ, p.x - fromX);
  }
}
