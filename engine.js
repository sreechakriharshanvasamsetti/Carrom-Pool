// Carrom Pool: physics, rules, AI and challenge logic (no DOM, testable in Node).
// Units are centimetres, grams and seconds. x = right, z = towards Player 1.
export const HALF = 37;                 // 74 cm playing surface
export const POCKET_R = 2.225;          // 4.45 cm pockets
export const COIN_R = 1.55, COIN_M = 5.4;
export const STRIKER_R = 2.065, STRIKER_M = 15;
export const BASE_Z = 25.26, BASE_X = 18.25, BASE_CIRCLE_X = 21.91;
export const MAX_SPEED = 430, MIN_SPEED = 25;
export const DT = 1 / 600;
export const POCKETS = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]) => ({ x:a*(HALF-POCKET_R), z:b*(HALF-POCKET_R) }));

const E_BODY = 0.91, E_WALL = 0.72;

export function makeBody(id, type, x, z, o = {}) {
  const s = type === 'striker';
  return { id, type, x, z, vx:0, vz:0, w:0, a:0, r: o.r ?? (s ? STRIKER_R : COIN_R), m: o.m ?? (s ? STRIKER_M : COIN_M), on:true, value:o.value, color:o.color };
}

export class World {
  constructor() { this.bodies = []; this.obstacles = []; }
  clone() {
    const w = new World();
    w.bodies = this.bodies.map(b => ({ ...b }));
    w.obstacles = this.obstacles;
    return w;
  }
  get(id) { return this.bodies.find(b => b.id === id); }
  get striker() { return this.bodies.find(b => b.type === 'striker'); }
  moving() { return this.bodies.some(b => b.on && (b.vx || b.vz)); }
  stop() { for (const b of this.bodies) b.vx = b.vz = b.w = 0; }

  step(events, dt = DT) {
    const B = this.bodies;
    for (const b of B) {
      if (!b.on) continue;
      const v = Math.hypot(b.vx, b.vz);
      if (v > 0) {
        // powdered-board sliding friction plus a little speed-dependent drag
        const nv = v - ((b.type === 'striker' ? 125 : 105) + 0.28 * v) * dt;
        if (nv <= 0.8) { b.vx = b.vz = 0; }
        else { b.vx *= nv / v; b.vz *= nv / v; }
        b.x += b.vx * dt; b.z += b.vz * dt;
      }
      if (b.w) {
        b.a += b.w * dt;
        b.w *= 1 - 2.2 * dt;
        if (Math.abs(b.w) < 0.15) b.w = 0;
      }
    }
    for (let i = 0; i < B.length; i++) {
      const a = B[i]; if (!a.on) continue;
      for (let j = i + 1; j < B.length; j++) {
        const b = B[j]; if (!b.on) continue;
        const dx = b.x - a.x, dz = b.z - a.z, rr = a.r + b.r, d2 = dx*dx + dz*dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 1e-6, nx = dx / d, nz = dz / d;
        const ia = 1 / a.m, ib = 1 / b.m, pen = rr - d;
        a.x -= nx * pen * ia / (ia + ib); a.z -= nz * pen * ia / (ia + ib);
        b.x += nx * pen * ib / (ia + ib); b.z += nz * pen * ib / (ia + ib);
        const rvx = b.vx - a.vx, rvz = b.vz - a.vz, vn = rvx*nx + rvz*nz;
        if (vn >= 0) continue;
        const jn = -(1 + E_BODY) * vn / (ia + ib);
        a.vx -= jn*nx*ia; a.vz -= jn*nz*ia; b.vx += jn*nx*ib; b.vz += jn*nz*ib;
        // tangential (spin) impulse, limited by contact friction
        const tx = -nz, tz = nx;
        const vt = rvx*tx + rvz*tz - a.w*a.r - b.w*b.r;
        let jt = -vt / (3 * (ia + ib));
        const lim = 0.07 * jn; jt = Math.max(-lim, Math.min(lim, jt));
        a.vx -= jt*tx*ia; a.vz -= jt*tz*ia; b.vx += jt*tx*ib; b.vz += jt*tz*ib;
        a.w -= 2*jt*ia/a.r; b.w -= 2*jt*ib/b.r;
        if (events && -vn > 4) events.push({ t:'hit', a, b, v:-vn });
      }
    }
    for (const b of B) {
      if (!b.on) continue;
      // pocket: the centre of mass has to pass over the lip
      const p = POCKETS.findIndex(p => (p.x-b.x)**2 + (p.z-b.z)**2 < POCKET_R*POCKET_R);
      if (p >= 0) {
        if (events) events.push({ t:'pocket', a:b, p, v:Math.hypot(b.vx,b.vz), x:b.x, z:b.z, vx:b.vx, vz:b.vz });
        b.on = false; b.vx = b.vz = b.w = 0;
        continue;
      }
      for (const o of this.obstacles) {
        let cx = o.x, cz = o.z;
        if (o.x2 !== undefined) {
          const ex = o.x2 - o.x, ez = o.z2 - o.z;
          const t = Math.max(0, Math.min(1, ((b.x-o.x)*ex + (b.z-o.z)*ez) / (ex*ex + ez*ez)));
          cx = o.x + ex*t; cz = o.z + ez*t;
        }
        const dx = b.x - cx, dz = b.z - cz, rr = b.r + o.r, d2 = dx*dx + dz*dz;
        if (d2 >= rr*rr) continue;
        const d = Math.sqrt(d2) || 1e-6, nx = dx/d, nz = dz/d;
        b.x = cx + nx*rr; b.z = cz + nz*rr;
        const vn = b.vx*nx + b.vz*nz;
        if (vn < 0) { b.vx -= (1+E_WALL)*vn*nx; b.vz -= (1+E_WALL)*vn*nz; if (events && -vn > 6) events.push({ t:'wall', a:b, v:-vn }); }
      }
      const L = HALF - b.r;
      for (const [k, vk, tk, sgnT] of [['x','vx','vz',1], ['z','vz','vx',-1]]) {
        if (b[k] > L || b[k] < -L) {
          const s = Math.sign(b[k]);
          b[k] = s * L;
          if (b[vk] * s > 0) {
            const vn = Math.abs(b[vk]);
            b[vk] = -b[vk] * E_WALL;
            const vt = b[tk] + s*sgnT*b.w*b.r;
            const dv = -Math.max(-0.12*vn, Math.min(0.12*vn, vt/3));
            b[tk] += dv;
            b.w += s*sgnT*2*dv/b.r;
            if (events && vn > 6) events.push({ t:'wall', a:b, v:vn });
          }
        }
      }
    }
  }

  // Run until everything rests. Returns the ordered event log.
  settle(maxT = 14) {
    const ev = [];
    for (let i = 0; i < maxT / DT; i++) {
      this.step(ev);
      if ((i & 15) === 0 && !this.moving()) break;
    }
    this.stop();
    return ev;
  }
}

export const speedForPower = p => MIN_SPEED + (MAX_SPEED - MIN_SPEED) * Math.pow(Math.max(0, Math.min(1, p)), 1.35);
export const powerForSpeed = v => Math.pow(Math.max(0, Math.min(1, (v - MIN_SPEED) / (MAX_SPEED - MIN_SPEED))), 1 / 1.35);

export function shoot(world, angle, power) {
  const s = world.striker, v = speedForPower(power);
  s.vx = Math.cos(angle) * v; s.vz = Math.sin(angle) * v;
}

export function spotFree(world, x, z, r, ignore) {
  if (Math.abs(x) > HALF - r || Math.abs(z) > HALF - r) return false;
  if (POCKETS.some(p => Math.hypot(p.x-x, p.z-z) < POCKET_R + 0.3)) return false;
  for (const o of world.obstacles) {
    let cx = o.x, cz = o.z;
    if (o.x2 !== undefined) {
      const ex = o.x2-o.x, ez = o.z2-o.z, t = Math.max(0, Math.min(1, ((x-o.x)*ex+(z-o.z)*ez)/(ex*ex+ez*ez)));
      cx = o.x+ex*t; cz = o.z+ez*t;
    }
    if (Math.hypot(cx-x, cz-z) < r + o.r + 0.02) return false;
  }
  return !world.bodies.some(b => b.on && b !== ignore && Math.hypot(b.x-x, b.z-z) < b.r + r + 0.02);
}

// Legal striker x: between the base circles, or exactly covering one of them.
export function clampStrikerX(x) {
  const a = Math.abs(x), s = Math.sign(x) || 1;
  if (a <= BASE_X) return x;
  return s * (a > (BASE_X + BASE_CIRCLE_X) / 2 ? BASE_CIRCLE_X : BASE_X);
}

// Nearest legal, unobstructed place on a player's baseline.
export function placeStriker(world, side, wantX) {
  const s = world.striker, z = side === 0 ? BASE_Z : -BASE_Z;
  const want = clampStrikerX(wantX);
  s.on = true; s.vx = s.vz = s.w = 0; s.z = z;
  for (let d = 0; d <= 45; d += 0.1) {
    for (const x of [want + d, want - d]) {
      if (Math.abs(x) > BASE_CIRCLE_X + 0.01) continue;
      const c = clampStrikerX(x);
      if (spotFree(world, c, z, s.r, s)) { s.x = c; return true; }
    }
  }
  s.x = want; return false;
}

export function freeSpotNear(world, x, z, r, ignore) {
  if (spotFree(world, x, z, r, ignore)) return { x, z };
  for (let d = 0.3; d < 40; d += 0.3)
    for (let k = 0; k < 48; k++) {
      const a = -Math.PI/2 + k * Math.PI / 24;
      const px = x + Math.cos(a)*d, pz = z + Math.sin(a)*d;
      if (spotFree(world, px, pz, r, ignore)) return { x:px, z:pz };
    }
  return { x, z };
}

export function standardLayout(r = COIN_R, m = COIN_M) {
  const out = [makeBody('q', 'queen', 0, 0, { r, m })];
  let w = 0, k = 0;
  const d = 2*r + 0.012;
  const add = (white, ang, dist) => out.push(makeBody(white ? 'w'+(w++) : 'b'+(k++), white ? 'white' : 'black', Math.cos(ang)*dist, Math.sin(ang)*dist, { r, m }));
  // white "Y" with one arm pointing away from the breaker
  for (let i = 0; i < 6; i++) add(i % 2 === 0, -Math.PI/2 + i*Math.PI/3, d);
  for (let i = 0; i < 12; i++) add(i % 2 === 0, -Math.PI/2 + i*Math.PI/6, i % 2 === 0 ? 2*d : Math.sqrt(3)*d + 0.01);
  return out;
}

// ---------------------------------------------------------------- Classic rules
export function newMatch() {
  return { scores:[0,0], board:1, breaker:0, turn:0, queen:'on', queenBy:null, due:[0,0], breakTries:0, broken:false, over:false, winner:null };
}
export const colorOf = (m, p) => p === m.breaker ? 'white' : 'black';

// left = coins of each colour on the board BEFORE the stroke: {white, black}
// shot = {white, black, queen(bool), striker(bool), touched(bool)}
// Mutates m and returns what has to happen on the table.
export function applyStroke(m, left, shot) {
  const p = m.turn, o = 1 - p, mine = colorOf(m, p), theirs = colorOf(m, o);
  const own = shot[mine], opp = shot[theirs];
  const res = { place:{ white:0, black:0, queen:false }, messages:[], again:false, boardWinner:null, points:0 };
  const msg = s => res.messages.push(s);
  const ownLeft = left[mine] - own, oppLeft = left[theirs] - opp;
  const hadOwn = left[mine] < 9;

  if (!m.broken) {
    if (!shot.touched && !shot.striker) {
      m.breakTries++;
      if (m.breakTries < 3) { msg(`Break missed. ${3 - m.breakTries} more ${m.breakTries === 2 ? 'try' : 'tries'}.`); res.again = true; return res; }
      msg('Three missed breaks. Turn passes.'); m.breakTries = 0; m.turn = o; return res;
    }
    if (shot.touched) m.broken = true;
  }

  let again = own > 0;

  if (shot.queen) {
    if (shot.striker) {
      res.place.queen = true; m.queen = 'on'; again = hadOwn || own > 0;
      msg('Queen and striker pocketed: Queen returns.');
    } else if (!hadOwn && !own) {
      res.place.queen = true; m.queen = 'on'; again = false;
      msg('Pocket one of your own coins before the Queen. Queen returns.');
    } else if (own) {
      m.queen = 'covered'; m.queenBy = p; msg('Queen pocketed and covered!');
    } else {
      m.queen = 'pending'; m.queenBy = p; again = true; msg('Queen pocketed. Cover it with your next stroke.');
    }
  } else if (m.queen === 'pending' && m.queenBy === p) {
    if (own) { m.queen = 'covered'; msg('Queen covered!'); }
    else { m.queen = 'on'; m.queenBy = null; res.place.queen = true; msg('Cover missed. Queen returns to the centre.'); }
  }

  if (shot.striker) {
    m.due[p]++;
    msg('Foul: striker pocketed. One coin due.');
    if (!own && !shot.queen) again = false;
  }
  if (opp) msg(`${opp} opponent coin${opp > 1 ? 's' : ''} pocketed.`);

  const win = (w, pts) => {
    res.boardWinner = w;
    res.points = Math.max(1, Math.min(12, m.scores[w] >= 22 ? pts.base : pts.base + pts.queen));
  };
  const forfeit = () => m.scores[o] >= 22 ? 1 : 3;

  // Board endings
  if (m.queen !== 'covered' && ownLeft === 0) {
    msg('Last coin went in before the Queen was covered.');
    win(o, { base: forfeit(), queen:0 });
  } else if (m.queen !== 'covered' && oppLeft === 0) {
    msg("Opponent's last coin pocketed while the Queen was in play.");
    const n = Math.max(1, ownLeft);
    res.boardWinner = o; res.points = Math.min(12, n + (m.scores[o] >= 22 ? 0 : 3));
  } else if (ownLeft === 0 && !shot.striker && !m.due[p]) {
    win(p, { base: Math.max(1, oppLeft), queen: m.queenBy === p ? 3 : 0 });
  } else if (oppLeft === 0 && !(m.due[o] > 0)) {
    win(o, { base: Math.max(1, ownLeft), queen: m.queenBy === o ? 3 : 0 });
  }

  if (res.boardWinner !== null) {
    m.scores[res.boardWinner] += res.points;
    if (m.scores[res.boardWinner] >= 25 || (m.board >= 8 && m.scores[0] !== m.scores[1])) {
      m.over = true; m.winner = m.scores[0] > m.scores[1] ? 0 : 1;
    }
    return res;
  }

  // Pay dues out of coins already pocketed
  for (const pl of [p, o]) {
    const c = colorOf(m, pl);
    const pocketed = 9 - (pl === p ? ownLeft : oppLeft);
    const n = Math.min(m.due[pl], pocketed);
    if (n > 0) { res.place[c] += n; m.due[pl] -= n; msg(`${n} due coin returned to the board.`); }
  }

  res.again = again;
  if (!again) m.turn = o;
  return res;
}

export function nextBoard(m) {
  m.board++; m.breaker = 1 - m.breaker; m.turn = m.breaker;
  m.queen = 'on'; m.queenBy = null; m.due = [0,0]; m.breakTries = 0; m.broken = false;
}

export function summarize(events) {
  const s = { white:0, black:0, queen:false, striker:false, touched:false, pocketed:[] };
  for (const e of events) {
    if (e.t === 'pocket') {
      if (e.a.type === 'striker') s.striker = true;
      else {
        s.pocketed.push(e.a.id);
        if (e.a.type === 'white') s.white++;
        if (e.a.type === 'black') s.black++;
        if (e.a.type === 'queen') s.queen = true;
      }
    }
    if (e.t === 'hit' && (e.a.type === 'striker' || e.b.type === 'striker')) s.touched = true;
  }
  return s;
}

// ---------------------------------------------------------------- AI
function gauss() { return Math.sqrt(-2*Math.log(Math.random()+1e-12)) * Math.cos(2*Math.PI*Math.random()); }

export function candidateShots(world, side, targetIds) {
  const out = [], z = side === 0 ? BASE_Z : -BASE_Z, sr = world.striker.r;
  for (const id of targetIds) {
    const c = world.get(id); if (!c || !c.on) continue;
    for (const p of POCKETS) {
      const d = Math.hypot(p.x-c.x, p.z-c.z) || 1, ux = (p.x-c.x)/d, uz = (p.z-c.z)/d;
      const gx = c.x - ux*(c.r+sr), gz = c.z - uz*(c.r+sr);
      for (const x of [-BASE_CIRCLE_X, -16, -10, -5, 0, 5, 10, 16, BASE_CIRCLE_X, clampStrikerX(gx - ux*(gz-z)/(uz||1e-6))]) {
        if (!spotFree(world, x, z, sr, world.striker)) continue;
        const ax = gx-x, az = gz-z, al = Math.hypot(ax,az) || 1;
        const cut = (ax*ux + az*uz)/al;
        if (cut < 0.2) continue;
        out.push({ x, angle:Math.atan2(az,ax), ease: cut*cut / (1 + (al+d)/60), need: (al + d) / cut });
      }
    }
  }
  out.sort((a,b) => b.ease - a.ease);
  return out;
}

export function simulate(world, side, x, angle, power) {
  const w = world.clone(), s = w.striker;
  s.on = true; s.x = x; s.z = side === 0 ? BASE_Z : -BASE_Z; s.vx = s.vz = s.w = 0;
  shoot(w, angle, power);
  const ev = w.settle();
  return { world:w, events:ev, sum:summarize(ev) };
}

export const AI_LEVELS = {
  easy:   { budget:40,  aim:0.040, pow:0.14, pick:5 },
  medium: { budget:130, aim:0.014, pow:0.06, pick:2 },
  hard:   { budget:380, aim:0.0028, pow:0.015, pick:1 },
};

// Generator so the browser can spread the search over several frames.
export function* aiSearch(world, match, level) {
  const L = AI_LEVELS[level], p = match.turn, mine = colorOf(match, p);
  const own = world.bodies.filter(b => b.on && b.type === mine).map(b => b.id);
  const q = world.get('q');
  const left = { white: world.bodies.filter(b => b.on && b.type === 'white').length, black: world.bodies.filter(b => b.on && b.type === 'black').length };
  const queenOk = q && q.on && left[mine] < 9;
  const targets = [...own, ...(queenOk ? ['q'] : [])];
  const cands = candidateShots(world, p, targets);
  const tries = [];
  const z = p === 0 ? BASE_Z : -BASE_Z;
  if (!match.broken) {
    for (let i = 0; i < 24; i++) {
      const x = -15 + Math.random()*30, t = own[i % own.length], c = world.get(t);
      tries.push({ x, angle:Math.atan2(c.z - z, c.x - x + (Math.random()-.5)*3), power:0.7 + Math.random()*0.3 });
    }
  } else {
    for (const c of cands) {
      const base = powerForSpeed(Math.sqrt(2*150*c.need) * 1.25 + 40);
      for (const k of [1, 1.3, 0.85]) tries.push({ x:c.x, angle:c.angle, power:Math.min(1, base*k) });
      if (tries.length >= L.budget) break;
    }
    while (tries.length < Math.min(L.budget, 30)) {
      const x = (Math.random()*2-1)*BASE_X, t = world.get(targets[Math.floor(Math.random()*targets.length)]) || q;
      tries.push({ x, angle:Math.atan2(t.z - z, t.x - x), power:0.35 + Math.random()*0.6 });
    }
  }
  const scored = [];
  for (const t of tries.slice(0, L.budget)) {
    if (!spotFree(world, t.x, z, world.striker.r, world.striker)) continue;
    const r = simulate(world, p, t.x, t.angle, t.power);
    const m = structuredClone(match);
    const out = applyStroke(m, left, r.sum);
    let sc = 0;
    if (out.boardWinner !== null) sc += out.boardWinner === p ? 1000 : -1000;
    const theirs = mine === 'white' ? 'black' : 'white';
    sc += r.sum[mine]*40 - r.sum[theirs]*25 - (r.sum.striker ? 60 : 0) + (out.again ? 15 : 0);
    if (r.sum.queen) sc += out.place.queen ? -10 : 30;
    if (!r.sum.touched) sc -= 30;
    // prefer leaving own coins nearer to pockets
    for (const id of own) { const b = r.world.get(id); if (b.on) sc += Math.max(0, 30 - Math.min(...POCKETS.map(k => Math.hypot(k.x-b.x, k.z-b.z)))) * 0.15; }
    scored.push({ ...t, score:sc });
    yield null;
  }
  scored.sort((a,b) => b.score - a.score);
  const n = Math.min(L.pick, scored.length);
  const best = scored[Math.floor(Math.random()*n)] || { x:0, angle:p === 0 ? -Math.PI/2 : Math.PI/2, power:0.6 };
  yield { x:best.x, angle:best.angle + gauss()*L.aim, power:Math.max(0.08, Math.min(1, best.power*(1 + gauss()*L.pow))) };
}
