// Game flow, controls and interface.
import * as E from './engine.js';
import * as C from './challenges.js';
import { SPECIALS, precisionRound } from './modes.js';
import { View, BOARD_THEMES, STRIKERS, SKINS } from './view.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const PACKS = { wood:{ name:'Rosewood clicks', price:0 }, marble:{ name:'Bright marble', price:90 }, soft:{ name:'Soft thud', price:90 } };
const SHOP = [['board','Board themes',BOARD_THEMES],['striker','Strikers',STRIKERS],['skin','Coin skins',SKINS],['sound','Sound packs',PACKS]];

// ------------------------------------------------------------ saved data
const KEY = 'squish-squash-carrom';
const save = { gold:0, owned:{ board:['classic'], striker:['pearl'], skin:['classic'], sound:['wood'] }, equip:{ board:'classic', striker:'pearl', skin:'classic', sound:'wood' }, done:{}, wins:{}, best:{}, vol:{ music:0.35, sfx:0.9, ambient:0.4, mute:false }, prefs:{ guide:'guide', top:false, rotate:true, track:true, zoom:true, autoReplay:true }, names:['Player 1','Player 2'] };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) for (const k in s) save[k] = (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) ? { ...save[k], ...s[k] } : s[k]; } catch {}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };

const canvas = $('c');
const view = new View(canvas), sound = new Sound(save.vol);
function applyLooks() {
  view.skin = save.equip.skin; view.strikerStyle = save.equip.striker; sound.pack = save.equip.sound;
}
applyLooks(); view.buildBoard(save.equip.board);

let G = null;           // current game
let drag = null;        // active pointer gesture
let menuOpen = true;
const world = () => G.world;

// ------------------------------------------------------------ helpers
const special = () => SPECIALS.find(s => s.id === G.cfg.id);
const challenge = () => C.CHALLENGES.find(c => c.id === G.cfg.id);
const side = () => G.cfg.mode === 'classic' ? G.match.turn : G.cfg.mode === 'special' ? G.sp.turn : 0;
const isAI = () => G.cfg.mode === 'classic' && G.cfg.ai && G.match.turn === 1;
const humanTurn = () => G && !menuOpen && G.phase === 'aim' && !isAI();
const coinsOn = type => world().bodies.filter(b => b.on && b.type !== 'striker' && (!type || b.type === type)).length;
const pname = i => (G.cfg.names || save.names)[i] || `Player ${i+1}`;

let toastTimer;
function toast(t, ms = 2600) {
  const el = $('toast'); el.textContent = t; el.style.opacity = 1;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.style.opacity = 0, ms);
}

// ------------------------------------------------------------ setting up
function buildTable() {
  const cfg = G.cfg, w = G.world = new E.World();
  view.goldQueen = false;
  let coins, extras = {};
  const strikerOpts = {};
  if (cfg.mode === 'challenge') {
    const ch = challenge();
    coins = C.challengeBodies(ch, cfg.level);
    G.history = []; G.shotsLeft = C.SHOTS[cfg.level]; G.total = coins.length;
    extras = { marks:ch.mark || (ch.id === 'queen' ? ['w0'] : []), labels:ch.order ? ch.order.slice(0, coins.length) : [] };
  } else if (cfg.mode === 'special') {
    const sp = special();
    coins = sp.build(); view.goldQueen = sp.id === 'golden';
    w.obstacles = sp.obstacles ? sp.obstacles() : [];
    Object.assign(strikerOpts, sp.striker || {});
    extras = { obstacles:w.obstacles };
    G.sp = { scores:[0,0], shots:[0,0], turn:0 };
  } else coins = E.standardLayout();
  w.bodies = [...coins, E.makeBody('s', 'striker', 0, E.BASE_Z, strikerOpts)];
  if (cfg.mode === 'special' && special().precision) { G.zone = precisionRound(w); extras.zone = G.zone; }
  G.extras = extras;
  view.setBodies(w.bodies); view.setExtras(extras);
}

function start(cfg) {
  G = { cfg, phase:'aim', strikerX:0, angle:-Math.PI/2, power:0, frames:[], match:E.newMatch(), arrange:false, pocketed:0, ai:null, t:0, wait:0 };
  buildTable(); closeScreen(); beginTurn();
  const intro = cfg.mode === 'challenge' ? challenge().goal : cfg.mode === 'special' ? special().blurb : cfg.mode === 'relax' ? 'Free play. No rules, no penalties.' : `${pname(0)} breaks with white.`;
  if (cfg.mode === 'classic' || cfg.mode === 'relax') toast(intro, 4200);
}

function beginTurn() {
  G.phase = 'aim'; G.power = 0; G.ai = null; drag = null;
  const s = side(), st = world().striker;
  E.placeStriker(world(), s, G.strikerX);
  G.strikerX = st.x; G.dispX = G.dispX ?? st.x;
  G.angle = s === 0 ? -Math.PI/2 : Math.PI/2;
  const twoHumans = (G.cfg.mode === 'classic' && !G.cfg.ai) || (G.cfg.mode === 'special' && G.cfg.players === 2);
  view.want.az = twoHumans && save.prefs.rotate && s === 1 ? Math.PI : 0;
  if (G.cfg.mode === 'special' && special().drift) for (const b of world().bodies) if (b.type !== 'striker') { const a = Math.random()*6.283; b.dx = Math.cos(a)*3.2; b.dz = Math.sin(a)*3.2; }
  if (isAI()) G.ai = { gen:E.aiSearch(world(), G.match, G.cfg.ai), t:0, shot:null };
  view.sync(world().bodies);
  refresh();
}

function moveStriker(x) {
  if (G.phase !== 'aim') return;
  const before = G.strikerX;
  E.placeStriker(world(), side(), clamp(x, -E.BASE_CIRCLE_X, E.BASE_CIRCLE_X));
  G.strikerX = world().striker.x;
  if (Math.floor(before/2.5) !== Math.floor(G.strikerX/2.5)) sound.tick();
  $('pos').value = G.strikerX * (view.want.az ? -1 : 1);
}

const powerLimit = () => G.cfg.mode === 'challenge' && challenge().power ? challenge().power[G.cfg.level] : 1;

function fire(angle, power) {
  if (G.phase !== 'aim') return;
  const w = world();
  if (!E.spotFree(w, w.striker.x, w.striker.z, w.striker.r, w.striker)) return toast('The striker is touching a coin. Slide it along the line.');
  G.before = w.bodies.map(b => ({ ...b }));
  G.left = { white:coinsOn('white'), black:coinsOn('black') };
  G.phase = 'rolling'; G.events = []; G.frames = []; G.acc = 0; G.steps = 0; G.hits = 0; G.wait = 0;
  G.shotAngle = angle; G.shotPower = power;
  E.shoot(w, angle, power);
  record(); sound.release(power); view.guide([]); $('pos').disabled = true; refreshTools();
}

const record = () => G.frames.push(world().bodies.map(b => [b.x, b.z, b.on, b.a]));

function handleEvent(e) {
  if (e.t === 'hit') {
    sound.hit([e.a.type, e.b.type], e.v, G.hits++);
    if (e.v > 110) view.burst((e.a.x+e.b.x)/2, (e.a.z+e.b.z)/2, '#ffe7bd', Math.min(12, e.v/28|0));
  } else if (e.t === 'wall') sound.wall(e.v);
  else if (e.t === 'pocket') {
    sound.pocket();
    const p = E.POCKETS[e.p];
    view.drop(e.a.id, e.p, e.vx, e.vz);
    if (e.a.type !== 'striker') { view.burst(p.x, p.z, e.a.type === 'queen' ? '#ff6a5f' : '#ffd36b', 26, 9, 14); G.pocketed++; }
    refreshCards();
  }
}

// ------------------------------------------------------------ after a stroke
function endStroke() {
  const sum = E.summarize(G.events);
  const next = () => ({ classic:endClassic, relax:endRelax, challenge:endChallenge, special:endSpecial })[G.cfg.mode](sum);
  if (save.prefs.autoReplay && sum.pocketed.length >= 2) replay(next); else next();
}

function bringBack(b, x, z) {
  Object.assign(b, E.freeSpotNear(world(), x, z, b.r, b), { on:true, vx:0, vz:0, w:0 });
}

function endClassic(sum) {
  const m = G.match, shooter = m.turn, res = E.applyStroke(m, G.left, sum);
  world().striker.on = false;
  if (res.messages.length) toast(res.messages.join(' '), 3600);
  if (sum.striker) sound.foul();
  if (res.boardWinner === null) {
    if (res.place.queen) bringBack(world().get('q'), 0, 0);
    for (const c of ['white','black']) for (let i = 0; i < res.place[c]; i++) {
      const b = world().bodies.find(b => !b.on && b.type === c);
      if (b) bringBack(b, 0, shooter === 0 ? -3.4 : 3.4);
    }
    if (m.turn !== shooter) G.strikerX = 0;
    return beginTurn();
  }
  G.phase = 'over'; sound.victory(); refresh();
  const w = res.boardWinner, humanWon = !G.cfg.ai || w === 0;
  if (m.over) {
    const champ = m.winner, gold = G.cfg.ai ? (champ === 0 ? { easy:30, medium:60, hard:100 }[G.cfg.ai] : 0) : 25;
    save.gold += gold; save.wins[pname(champ)] = (save.wins[pname(champ)] || 0) + 1; persist();
    dialog(`${pname(champ)} wins the match`, `<p>Final score ${m.scores[0]} – ${m.scores[1]} after ${m.board} board${m.board > 1 ? 's' : ''}.</p>${gold ? `<p class="mut">+${gold} gold</p>` : ''}`,
      [['Play again', () => start(G.cfg), true], ['Main menu', mainMenu]]);
  } else {
    if (humanWon) { save.gold += 10; persist(); }
    dialog(`${pname(w)} takes board ${m.board}`, `<p>${res.messages.join(' ')}</p><p>+${res.points} point${res.points > 1 ? 's' : ''}. Score ${m.scores[0]} – ${m.scores[1]}.</p><p class="mut">First to 25, or ahead after 8 boards.</p>`,
      [['Next board', () => { E.nextBoard(m); G.strikerX = 0; buildTable(); closeScreen(); beginTurn(); toast(`${pname(m.turn)} breaks with white.`); }, true], ['Main menu', mainMenu]]);
  }
}

function endRelax(sum) {
  if (sum.pocketed.length) toast(sum.pocketed.length > 1 ? `${sum.pocketed.length} in one shot. Lovely.` : 'Pocketed.');
  else if (sum.striker) toast('Striker pocketed. No penalty here.');
  beginTurn();
}

function endChallenge(sum) {
  const ch = challenge(), lv = G.cfg.level;
  G.shotsLeft--;
  let verdict = null;
  if (sum.striker) {
    // a fouled stroke is undone; it still uses a shot
    for (const b of G.before) Object.assign(world().get(b.id), b);
    sound.foul(); toast('Striker pocketed. That shot is undone.');
  } else {
    const shot = C.analyzeShot(G.events, sum, G.shotAngle, G.shotPower);
    G.history.push(shot);
    verdict = ch.judge({ shot, history:G.history, left:coinsOn(), total:G.total, limit:powerLimit() });
    if (!verdict && shot.pocketed.length) toast('Good. Keep going.');
  }
  if (!verdict && (G.shotsLeft <= 0 || coinsOn() === 0)) verdict = 'lose';
  if (!verdict) return beginTurn();
  G.phase = 'over'; view.sync(world().bodies); refresh();
  const again = ['Retry', () => start(G.cfg)], menu = ['All challenges', () => challengeMenu(lv)];
  if (verdict === 'win') {
    const key = `${ch.id}_${lv}`, gold = save.done[key] ? 5 : C.REWARD[lv];
    save.done[key] = 1; save.gold += gold; persist(); sound.victory();
    const i = C.CHALLENGES.indexOf(ch), nx = C.CHALLENGES[(i+1) % C.CHALLENGES.length];
    dialog('Challenge complete', `<p>${ch.name}, ${lv}.</p><p class="mut">+${gold} gold</p>`, [['Next challenge', () => start({ mode:'challenge', id:nx.id, level:lv }), true], again, menu]);
  } else { sound.foul(); dialog('Not this time', `<p>${ch.goal}</p>`, [[...again, true], menu]); }
}

function endSpecial(sum) {
  const sp = special(), st = G.sp, p = st.turn, w = world();
  st.shots[p]++;
  let got = 0, note = '';
  if (sp.precision) {
    const c = w.bodies.find(b => b.id === 'w0'), d = c && c.on ? Math.hypot(c.x - G.zone.x, c.z - G.zone.z) : 99;
    got = d < G.zone.r ? Math.min(10, Math.ceil(10 * (1.1 - d/G.zone.r))) : 0;
    note = got ? `${got} points, ${d.toFixed(1)} cm from centre` : 'Missed the target';
  } else {
    for (const id of sum.pocketed) got += sp.points(G.before.find(b => b.id === id));
    if (sp.chain) {
      const moved = G.before.filter(b => b.on && b.type !== 'striker').filter(b => { const n = w.get(b.id); return !n.on || Math.hypot(n.x-b.x, n.z-b.z) > 0.6; }).length;
      if (moved > 2) { got += moved - 2; note = `Chain of ${moved}! `; }
    }
    note += got ? `+${got}` : '';
  }
  st.scores[p] += got;
  if (sum.striker) { st.scores[p] = Math.max(0, st.scores[p] - 1); note += ' Striker pocketed: −1'; sound.foul(); }
  else if (got >= 8) sound.chime([660, 880, 1100]);
  if (note) toast(note.trim());
  const two = G.cfg.players === 2;
  const done = sp.precision ? st.shots[0] >= sp.maxShots && (!two || st.shots[1] >= sp.maxShots) : coinsOn() === 0 || st.shots[0] + st.shots[1] >= sp.maxShots * (two ? 2 : 1);
  if (two && (sp.precision || !sum.pocketed.length || sum.striker)) st.turn = 1 - p;
  if (!done) {
    if (sp.precision) { G.zone = precisionRound(w); G.extras.zone = G.zone; view.setBodies(w.bodies); view.setExtras(G.extras); }
    return beginTurn();
  }
  G.phase = 'over'; refresh(); sound.victory();
  const top = Math.max(...st.scores), prev = save.best[sp.id] || 0, gold = Math.min(60, Math.round(top));
  save.best[sp.id] = Math.max(prev, top); save.gold += gold; persist();
  const title = !two ? `${st.scores[0]} points` : st.scores[0] === st.scores[1] ? 'A tie' : `${pname(st.scores[0] > st.scores[1] ? 0 : 1)} wins`;
  dialog(title, `${two ? `<p>${st.scores[0]} – ${st.scores[1]}</p>` : ''}<p class="mut">${top > prev ? 'New best for ' + sp.name + '. ' : 'Best: ' + save.best[sp.id] + '. '}+${gold} gold</p>`, [['Play again', () => start(G.cfg), true], ['Main menu', mainMenu]]);
}

// ------------------------------------------------------------ replay
function replay(then) {
  if (!G.frames.length) return then && then();
  const prevPhase = G.phase;
  G.phase = 'replay'; view.anims = [];
  G.rep = { i:0, bodies:world().bodies.map(b => ({ ...b })), then:then || (() => { G.phase = prevPhase; }) };
  view.guide([]); toast('Slow motion. Tap to skip.', 2000); refreshTools();
}
function stepReplay(dt) {
  const r = G.rep, before = r.bodies.map(b => b.on);
  r.i += dt*60*0.35;
  const i = Math.min(G.frames.length-1, Math.floor(r.i)), f = G.frames[i], n = G.frames[Math.min(G.frames.length-1, i+1)], u = r.i - Math.floor(r.i);
  r.bodies.forEach((b,k) => {
    b.on = f[k][2]; b.x = f[k][0] + (n[k][0]-f[k][0])*u; b.z = f[k][1] + (n[k][1]-f[k][1])*u; b.a = f[k][3];
    if (before[k] && !b.on && i > 0) {
      const p = E.POCKETS.reduce((best,q,j) => Math.hypot(q.x-b.x,q.z-b.z) < Math.hypot(E.POCKETS[best].x-b.x,E.POCKETS[best].z-b.z) ? j : best, 0);
      view.drop(b.id, p, 1, 1); sound.pocket();
    }
  });
  view.sync(r.bodies);
  if (r.i >= G.frames.length + 8) finishReplay();
}
function finishReplay() {
  const r = G.rep; if (!r) return;
  G.rep = null; view.anims = []; view.sync(world().bodies);
  r.then(); refreshTools();
}

// ------------------------------------------------------------ aim guide
function rayCircle(x, z, dx, dz, cx, cz, R) {
  const ox = cx - x, oz = cz - z, t = ox*dx + oz*dz, d2 = ox*ox + oz*oz - t*t;
  if (t <= 0 || d2 >= R*R) return Infinity;
  return Math.max(0, t - Math.sqrt(R*R - d2));
}
function guidePaths(angle, power) {
  const w = world(), s = w.striker, dx = Math.cos(angle), dz = Math.sin(angle);
  let level = save.prefs.guide;
  const lv = G.cfg.mode === 'challenge' ? G.cfg.level : null;
  if (level === 'predict' && lv && lv !== 'easy') level = 'guide';
  if (level === 'off') return { paths:[] };
  if (level === 'predict') {
    const sim = w.clone(); E.shoot(sim, angle, Math.max(0.05, power || 0.55));
    const tr = sim.bodies.map(b => [[b.x, b.z]]);
    for (let i = 1; i <= 900; i++) { sim.step(null); if (i % 10 === 0) sim.bodies.forEach((b,k) => { if (b.on) tr[k].push([b.x,b.z]); }); }
    return { paths:sim.bodies.map((b,k) => ({ pts:tr[k], color:b.type === 'striker' ? '#ffffff' : b.type === 'queen' ? '#ff5a50' : '#7ef2ff' })).filter(p => p.pts.length > 1 && Math.hypot(p.pts.at(-1)[0]-p.pts[0][0], p.pts.at(-1)[1]-p.pts[0][1]) > 1) };
  }
  let best = Infinity, hit = null, nx = 0, nz = 0;
  for (const b of w.bodies) {
    if (!b.on || b === s) continue;
    const t = rayCircle(s.x, s.z, dx, dz, b.x, b.z, s.r + b.r);
    if (t < best) { best = t; hit = b; }
  }
  for (const o of w.obstacles) {
    const n = o.x2 === undefined ? 0 : Math.ceil(Math.hypot(o.x2-o.x, o.z2-o.z) / 0.5);
    for (let i = 0; i <= n; i++) {
      const cx = o.x + (n ? (o.x2-o.x)*i/n : 0), cz = o.z + (n ? (o.z2-o.z)*i/n : 0), t = rayCircle(s.x, s.z, dx, dz, cx, cz, s.r + o.r);
      if (t < best) { best = t; hit = 'obstacle'; nx = (s.x+dx*t-cx); nz = (s.z+dz*t-cz); }
    }
  }
  const L = E.HALF - s.r;
  const tx = dx > 0 ? (L - s.x)/dx : dx < 0 ? (-L - s.x)/dx : Infinity, tz = dz > 0 ? (L - s.z)/dz : dz < 0 ? (-L - s.z)/dz : Infinity;
  const wall = Math.min(tx, tz);
  if (wall < best) { best = wall; hit = 'wall'; nx = tx < tz ? 1 : 0; nz = tx < tz ? 0 : 1; }
  const limit = lv === 'hard' ? 24 : Infinity;
  const len = Math.min(best, limit), ex = s.x + dx*len, ez = s.z + dz*len;
  const paths = [{ pts:[[s.x + dx*s.r, s.z + dz*s.r], [ex, ez]], color:'#ffffff' }];
  if (len < best) return { paths };
  if (hit === 'wall' || hit === 'obstacle') {
    const m = Math.hypot(nx,nz) || 1; nx /= m; nz /= m;
    const d = dx*nx + dz*nz;
    paths.push({ pts:[[ex,ez], [ex + (dx - 2*d*nx)*12, ez + (dz - 2*d*nz)*12]], color:'#ffd36b' });
  } else if (hit) {
    let cx = hit.x - ex, cz = hit.z - ez; const m = Math.hypot(cx,cz) || 1; cx /= m; cz /= m;
    const c = dx*cx + dz*cz;
    paths.push({ pts:[[hit.x + cx*hit.r, hit.z + cz*hit.r], [hit.x + cx*(hit.r + 4 + 14*c), hit.z + cz*(hit.r + 4 + 14*c)]], color:'#7ef2ff' });
    paths.push({ pts:[[ex,ez], [ex + (dx - c*cx)*11, ez + (dz - c*cz)*11]], color:'#ffd36b' });
  }
  return { paths, ghost:{ x:ex, z:ez, r:s.r } };
}

function drawAim() {
  if (G.phase !== 'aim' || menuOpen || G.arrange) { view.guide([]); return; }
  const aiming = drag?.kind === 'aim' || G.ai?.shot || G.keys;
  const s = world().striker;
  const key = [s.x.toFixed(2), s.z, G.angle.toFixed(3), G.power.toFixed(2), save.prefs.guide, aiming, G.drifting ? Math.floor(G.t*12) : 0, world().bodies.map(b => b.on ? (b.x+b.z).toFixed(1) : '').join()].join('|');
  if (key === G.guideKey) return;
  G.guideKey = key;
  if (!aiming) { view.guide([]); return; }
  const g = guidePaths(G.angle, G.power), pull = G.power*11;
  if (pull > 0.5) g.paths.push({ pts:[[s.x - Math.cos(G.angle)*s.r, s.z - Math.sin(G.angle)*s.r], [s.x - Math.cos(G.angle)*(s.r+pull), s.z - Math.sin(G.angle)*(s.r+pull)]], color:'#ff6a4d', gap:0.8 });
  view.guide(g.paths, g.ghost);
}

// ------------------------------------------------------------ pointer and keyboard input
canvas.addEventListener('pointerdown', ev => {
  sound.unlock();
  if (G && G.phase === 'replay') return finishReplay();
  if (!humanTurn() || drag || ev.button > 0) { if (ev.button === 2) cancelAim(); return; }
  ev.preventDefault(); canvas.setPointerCapture(ev.pointerId);
  const p = view.boardPoint(ev.clientX, ev.clientY), s = world().striker;
  if (G.arrange) {
    const b = world().bodies.find(b => b.on && b !== s && Math.hypot(b.x-p.x, b.z-p.z) < b.r + 1);
    if (b) drag = { kind:'coin', id:ev.pointerId, b };
    return;
  }
  G.keys = false;
  drag = { kind:'aim', id:ev.pointerId, x:ev.clientX, y:ev.clientY };
  if (ev.pointerType !== 'mouse') {
    const sp = view.screenPoint(s.x, s.z);
    if (Math.hypot(sp.x-ev.clientX, sp.y-ev.clientY) < 46 || (Math.abs(p.z - s.z) < 4.5 && Math.abs(p.x) < 27)) { drag.kind = 'undecided'; drag.off = Math.abs(s.x - p.x) < 4 ? s.x - p.x : 0; }
  }
  G.power = 0;
});
canvas.addEventListener('pointermove', ev => {
  if (!humanTurn()) return;
  if (!drag) {
    if (ev.pointerType === 'mouse' && !G.arrange && (!G.keys || Math.abs(ev.movementX) > 3)) G.keys = false, moveStriker(view.boardPoint(ev.clientX, ev.clientY).x);
    return;
  }
  if (ev.pointerId !== drag.id) return;
  const p = view.boardPoint(ev.clientX, ev.clientY);
  if (drag.kind === 'coin') {
    const b = drag.b;
    if (E.POCKETS.some(k => Math.hypot(k.x-p.x, k.z-p.z) < 2.4)) { b.on = false; drag = null; sound.pocket(); }
    else { const x = clamp(p.x, -E.HALF+b.r, E.HALF-b.r), z = clamp(p.z, -E.HALF+b.r, E.HALF-b.r); if (E.spotFree(world(), x, z, b.r, b)) { b.x = x; b.z = z; } }
    view.sync(world().bodies); refreshCards(); return;
  }
  const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y, len = Math.hypot(dx,dy);
  if (drag.kind === 'undecided') {
    if (len < 10) return;
    drag.kind = Math.abs(dx) > Math.abs(dy)*1.3 ? 'move' : 'aim';
  }
  if (drag.kind === 'move') return moveStriker(p.x + drag.off);
  const max = clamp(innerHeight*0.24, 100, 210), s = world().striker;
  G.power = clamp((len - 14)/max, 0, 1) * powerLimit();
  if (len > 4) G.angle = view.boardAngle(-dx, -dy, s.x, s.z);
});
function release(ev) {
  if (!drag || ev.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (d.kind === 'coin') return;
  if (d.kind === 'aim' && ev.type === 'pointerup' && G.power > 0.015) fire(G.angle, G.power);
  else G.power = 0;
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('contextmenu', ev => { ev.preventDefault(); cancelAim(); });
function cancelAim() { drag = null; if (G) { G.power = 0; G.keys = false; } }

addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { if (drag || G?.keys) cancelAim(); else if (G && !menuOpen) mainMenu(); return; }
  if (!humanTurn() || G.arrange || /INPUT|SELECT|BUTTON/.test(document.activeElement.tagName)) return;
  const k = ev.key.toLowerCase(), dir = view.want.az ? -1 : 1;
  if (k === 'arrowleft' || k === 'arrowright') { moveStriker(G.strikerX + (k === 'arrowleft' ? -0.6 : 0.6)*dir); G.keys = true; }
  else if (k === 'a' || k === 'd') { G.angle += (k === 'a' ? -0.012 : 0.012); G.keys = true; if (!G.power) G.power = 0.4*powerLimit(); }
  else if (k === 'w' || k === 's') { G.power = clamp(G.power + (k === 'w' ? 0.03 : -0.03), 0.02, powerLimit()); G.keys = true; }
  else if (k === ' ' && G.keys && G.power) { G.keys = false; fire(G.angle, G.power); }
  else return;
  ev.preventDefault();
});
$('pos').addEventListener('input', ev => { if (humanTurn()) moveStriker(+ev.target.value * (view.want.az ? -1 : 1)); });

// ------------------------------------------------------------ HUD
function card(name, dot, score, sub, sub2, turn, chips = '') {
  return `<div class="card${turn ? ' turn' : ''}"><div class="row"><b>${dot ? `<span class="disc" style="background:${dot}"></span>` : ''}<span>${esc(name)}</span></b><span class="score">${score}</span></div>${chips}<div class="row"><span>${sub}</span><span>${sub2}</span></div></div>`;
}
// one dot per coin, filled once it has been pocketed
const chipRow = (color, got) => `<div class="chips">${Array.from({ length:9 }, (_,i) => `<i${i < got ? '' : ' class="no"'} style="background:${color}"></i>`).join('')}</div>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));

function refreshCards() {
  const c = G.cfg, skin = SKINS[save.equip.skin], q = G.world.get('q');
  let cards = '', status = '', title = '';
  if (c.mode === 'classic') {
    const m = G.match;
    title = `Classic · Board ${m.board}${c.ai ? ' · AI ' + c.ai : ''}`;
    cards = [0,1].map(i => { const col = E.colorOf(m,i); return card(pname(i), skin[col], m.scores[i], `${col === 'white' ? 'White' : 'Black'} · ${coinsOn(col)} left`, m.queen === 'covered' && m.queenBy === i ? '♛ Queen' : m.due[i] ? `Due ${m.due[i]}` : m.turn === i ? 'Your turn' : '', m.turn === i && G.phase !== 'over', chipRow(skin[col], 9 - coinsOn(col))); }).join('');
    status = `Queen: ${m.queen === 'covered' ? 'covered by ' + pname(m.queenBy) : m.queen === 'pending' ? 'pocketed, needs cover' : 'on the board'}`;
  } else if (c.mode === 'relax') {
    title = 'Relax';
    cards = card('Free play', '', G.pocketed, `White ${coinsOn('white')} · Black ${coinsOn('black')}`, 'pocketed', true);
    status = G.arrange ? 'Arrange: drag coins. Drop one in a pocket to remove it.' : `Queen: ${q.on ? 'on the board' : 'off the board'}`;
  } else if (c.mode === 'challenge') {
    const ch = challenge();
    title = `Challenge · ${c.level}`;
    cards = card(ch.name, '', Math.max(0, G.shotsLeft), `${coinsOn()} coin${coinsOn() === 1 ? '' : 's'} on board`, 'shots left', true);
    status = ch.goal + (ch.power ? ` Limit ${Math.round(powerLimit()*100)}%.` : '');
  } else {
    const sp = special(), st = G.sp, two = c.players === 2;
    title = sp.name;
    cards = (two ? [0,1] : [0]).map(i => card(pname(i), '', st.scores[i], sp.precision ? `Shot ${Math.min(sp.maxShots, st.shots[i]+1)} of ${sp.maxShots}` : `${coinsOn()} coins left`, sp.precision ? '' : `${Math.max(0, sp.maxShots*(two?2:1) - st.shots[0] - st.shots[1])} shots`, !two || st.turn === i)).join('');
    status = sp.blurb;
  }
  $('modeName').textContent = title; $('cards').innerHTML = cards; $('status').textContent = status;
}

const ICONS = {
  Aim:'<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  View:'<path d="M12 3l9 5-9 5-9-5 9-5zM3 14l9 5 9-5"/>',
  Camera:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  Replay:'<path d="M4 4v6h6M5 10a8 8 0 1 1 0 5"/>',
  Arrange:'<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  Add:'<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  Clear:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  Sound:'<path d="M4 9v6h4l5 4V5L8 9H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  Restart:'<path d="M20 4v6h-6M19 10a8 8 0 1 0 0 5"/>',
  Reset:'<circle cx="12" cy="12" r="3"/><circle cx="12" cy="5" r="2.5"/><circle cx="18" cy="15.5" r="2.5"/><circle cx="6" cy="15.5" r="2.5"/>',
  Menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
};
function button(label, fn, cls = '', disabled = false) {
  const b = document.createElement('button'); b.textContent = label; b.className = cls; b.disabled = disabled;
  b.onclick = () => { sound.unlock(); b.blur(); fn(); };
  return b;
}
function refreshTools() {
  const t = $('tools'); t.innerHTML = '';
  if (!G) return;
  const p = save.prefs, busy = G.phase !== 'aim';
  const add = (label, fn, cls, disabled, icon = label.split(/[ :]/)[0]) => {
    const b = button(label, fn, cls, disabled); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg><span>${label}</span>`; t.append(b);
  };
  add(`Aim: ${{ off:'off', guide:'guide', predict:'predict' }[p.guide]}`, () => { p.guide = { off:'guide', guide:'predict', predict:'off' }[p.guide]; persist(); refreshTools(); if (p.guide === 'predict' && G.cfg.mode === 'challenge' && G.cfg.level !== 'easy') toast('Prediction is limited to Easy challenges.'); });
  add(p.top ? '3D view' : 'Top view', () => { p.top = !p.top; view.want.top = p.top; persist(); refreshTools(); }, '', false, 'View');
  add('Reset camera', () => { p.top = false; view.want.top = false; view.fitKey = ''; persist(); refreshTools(); }, '', false, 'Camera');
  add('Replay', () => replay(), '', busy || !G.frames.length);
  if (G.cfg.mode === 'relax') {
    add('Arrange', () => { G.arrange = !G.arrange; cancelAim(); if (!G.arrange) beginTurn(); refresh(); }, G.arrange ? 'on' : '', busy);
    add('Add coin', () => { const b = world().bodies.find(b => !b.on && b.type !== 'striker'); if (b) { bringBack(b, 0, 0); view.anims = []; view.sync(world().bodies); refresh(); } }, '', busy || !world().bodies.some(b => !b.on && b.type !== 'striker'));
    add('Clear', () => { for (const b of world().bodies) if (b.type !== 'striker') b.on = false; view.sync(world().bodies); G.arrange = true; refresh(); }, '', busy);
  }
  add('Sound', () => soundPanel());
  add('Restart', () => confirmIf('Restart from the beginning?', () => start(G.cfg)));
  add('Reset board', () => confirmIf(G.cfg.mode === 'classic' ? 'Re-rack this board? Match scores stay.' : 'Reset the board?', resetBoard));
  add('Menu', mainMenu);
}
function confirmIf(text, fn) {
  if (G.cfg.mode === 'relax') return fn();
  dialog(text, '', [['Yes', () => { closeScreen(); fn(); }, true], ['Cancel', closeScreen]]);
}
function resetBoard() {
  G.rep = null; G.strikerX = 0; G.frames = [];
  if (G.cfg.mode === 'classic') {
    const m = G.match; Object.assign(m, { queen:'on', queenBy:null, due:[0,0], breakTries:0, broken:false, turn:m.breaker }); buildTable(); beginTurn();
  } else if (G.cfg.mode === 'relax') { G.arrange = false; G.pocketed = 0; buildTable(); beginTurn(); }
  else start(G.cfg);
}
function refresh() {
  if (!G) return;
  refreshCards(); refreshTools();
  $('pos').disabled = G.phase !== 'aim' || isAI() || G.arrange;
  $('pos').value = G.strikerX * (view.want.az ? -1 : 1);
  requestAnimationFrame(layout);
}

function layout() {
  const w = innerWidth, h = innerHeight, short = h <= 540 && w > h, wide = !short && w >= 900 && w > h*1.15;
  document.body.classList.toggle('short', short); document.body.classList.toggle('wide', wide);
  if ($('hud').hidden) view.resize({ top:0, bottom:0, left:0, right:0 });
  else if (short) view.resize({ top:2, bottom:2, left:170, right:202 });
  else if (wide) view.resize({ top:4, bottom:$('bottom').offsetHeight + 4, left:236, right:96 });
  else view.resize({ top:$('top').offsetHeight + 6, bottom:$('bottom').offsetHeight + 6, left:0, right:0 });
}
addEventListener('resize', layout);

// ------------------------------------------------------------ menus
function screen(build) {
  menuOpen = true; drag = null;
  const s = $('screen'); s.innerHTML = ''; s.hidden = false;
  const box = document.createElement('div'); box.className = 'box'; s.append(box); build(box); sound.slide(0);
}
function closeScreen() {
  menuOpen = false; $('screen').hidden = true; $('hud').hidden = false; layout(); refresh();
}
const html = (box, h) => box.insertAdjacentHTML('beforeend', h);
function rowOf(box, ...buttons) { const r = document.createElement('div'); r.className = 'row'; r.append(...buttons); box.append(r); return r; }
function grid(box, items) {
  const g = document.createElement('div'); g.className = 'grid';
  for (const [title, sub, fn, cls] of items) { const b = button('', fn, cls || ''); b.innerHTML = `<b>${title}</b><small>${sub}</small>`; g.append(b); }
  box.append(g);
}
function dialog(title, body, buttons) {
  screen(box => { box.classList.add('sm'); html(box, `<h2>${esc(title)}</h2>${body}`); rowOf(box, ...buttons.map(([l,f,p]) => button(l, f, p ? 'primary' : ''))); });
}

function mainMenu() {
  if (G && G.phase === 'replay') finishReplay();
  screen(box => {
    html(box, `<h1 class="logo">Carrom Pool</h1><p class="pill">● ${save.gold} gold</p>`);
    if (G && G.phase !== 'over') rowOf(box, button('Resume game', closeScreen, 'primary'));
    grid(box, [
      ['Classic Carrom', 'Full rules. Two players or against the computer.', classicMenu, 'hero'],
      ['Relax', 'Free play, arrange coins, try trick shots.', () => start({ mode:'relax' })],
      ['Challenges', `${Object.keys(save.done).length} of ${C.CHALLENGES.length*3} complete`, () => challengeMenu('easy')],
      ['Special modes', 'Golden Queen, Rainbow, Domino and more.', specialMenu],
      ['Unlocks', 'Boards, strikers, coins and sounds.', shopMenu],
      ['Sound and settings', 'Volumes, mute, camera.', soundPanel],
      ['How to play', 'Controls, rules and scores.', helpMenu],
    ]);
  });
}
const back = (fn = mainMenu) => button('Back', fn);

function classicMenu() {
  screen(box => {
    html(box, `<h2>Classic Carrom</h2><p class="mut">Player 1 starts with white. Colours swap each new board, because the breaker always plays white.</p>`);
    const names = [0,1].map(i => { const l = document.createElement('label'); l.className = 'field'; l.style.maxWidth = '360px'; l.innerHTML = `Player ${i+1}<input type="text" maxlength="14" value="${esc(save.names[i])}">`; box.append(l); return l.querySelector('input'); });
    const go = ai => () => { save.names = names.map((n,i) => n.value.trim() || `Player ${i+1}`); persist(); start({ mode:'classic', ai, names:ai ? [save.names[0], 'Computer'] : [...save.names] }); };
    grid(box, [['Two players', 'Pass the device between turns.', go(null)], ['AI: Easy', 'Loose aim.', go('easy')], ['AI: Medium', 'Solid player.', go('medium')], ['AI: Hard', 'Rarely misses a clear shot.', go('hard')]]);
    rowOf(box, back());
  });
}
function challengeMenu(level) {
  screen(box => {
    html(box, '<h2>Challenges</h2>');
    rowOf(box, ...['easy','medium','hard'].map(l => button(l[0].toUpperCase()+l.slice(1), () => challengeMenu(l), l === level ? 'on' : '')));
    html(box, `<p class="mut">${C.SHOTS[level]} shots each · ${C.REWARD[level]} gold on first win</p>`);
    grid(box, C.CHALLENGES.map(c => [`${save.done[c.id+'_'+level] ? '✓ ' : ''}${c.name}`, c.goal, () => start({ mode:'challenge', id:c.id, level })]));
    rowOf(box, back());
  });
}
function specialMenu() {
  let players = 1;
  const show = () => screen(box => {
    html(box, '<h2>Special modes</h2><p class="mut">Points games, separate from the Classic rules.</p>');
    rowOf(box, ...[1,2].map(n => button(n === 1 ? 'Solo' : 'Two players', () => { players = n; show(); }, players === n ? 'on' : '')));
    grid(box, SPECIALS.map(s => [s.name, s.blurb + (save.best[s.id] ? ` Best ${save.best[s.id]}.` : ''), () => start({ mode:'special', id:s.id, players })]));
    rowOf(box, back());
  });
  show();
}
function shopMenu() {
  screen(box => {
    html(box, `<h2>Unlocks</h2><p class="mut">Gold ${save.gold} · earned from challenges and games. Everything here is cosmetic.</p>`);
    for (const [kind, label, items] of SHOP) {
      html(box, `<h3>${label}</h3>`);
      grid(box, Object.entries(items).map(([id, it]) => {
        const own = save.owned[kind].includes(id), on = save.equip[kind] === id;
        return [it.name, on ? 'In use' : own ? 'Tap to use' : `${it.price} gold`, () => {
          if (!own) { if (save.gold < it.price) return toastIn(box, `You need ${it.price - save.gold} more gold.`); save.gold -= it.price; save.owned[kind].push(id); }
          save.equip[kind] = id; persist(); applyLooks();
          if (kind === 'board') view.buildBoard(id);
          if (G) { view.setBodies(G.world.bodies); }
          if (kind === 'sound') sound.hit(['white','black'], 200);
          const y = $('screen').scrollTop; shopMenu(); $('screen').scrollTop = y;
        }, on ? 'on' : ''];
      }));
    }
    rowOf(box, back());
  });
}
function toastIn(box, text) {
  let p = box.querySelector('.note');
  if (!p) { p = document.createElement('p'); p.className = 'note'; box.children[1].after(p); }
  p.textContent = text; p.scrollIntoView({ block:'nearest' });
}
function soundPanel() {
  const inGame = G && !menuOpen;
  screen(box => {
    box.classList.add('sm'); html(box, '<h2>Sound and settings</h2>');
    for (const [k,l] of [['music','Music'],['sfx','Game effects'],['ambient','Ambience']]) {
      const lab = document.createElement('label'); lab.className = 'field'; lab.innerHTML = `${l}<input type="range" min="0" max="1" step="0.05" value="${save.vol[k]}">`;
      lab.querySelector('input').oninput = e => { sound.unlock(); save.vol[k] = +e.target.value; sound.apply(); persist(); if (k === 'sfx') sound.hit(['white'], 160); };
      box.append(lab);
    }
    const toggle = (obj, key, label, after) => {
      const lab = document.createElement('label'); lab.className = 'field'; lab.innerHTML = `${label}<input type="checkbox" ${obj[key] ? 'checked' : ''}>`;
      lab.querySelector('input').onchange = e => { obj[key] = e.target.checked; persist(); after?.(); };
      box.append(lab);
    };
    toggle(save.vol, 'mute', 'Mute all sounds', () => sound.apply());
    toggle(save.prefs, 'rotate', 'Turn board for Player 2');
    toggle(save.prefs, 'track', 'Camera follows striker');
    toggle(save.prefs, 'zoom', 'Zoom in during shots');
    toggle(save.prefs, 'autoReplay', 'Slow-motion on 2+ pockets');
    rowOf(box, button('Done', inGame ? closeScreen : mainMenu, 'primary'));
  });
}
function helpMenu() {
  screen(box => {
    box.classList.add('sm'); html(box, `<h2>How to play</h2><ul class="help">
<li><b>Mouse:</b> move to slide the striker, press and drag back to aim and charge, release to shoot. Right-click or Esc cancels.</li>
<li><b>Touch:</b> drag sideways on the striker to place it, pull back to charge, release to shoot. You can also pull from anywhere on the board.</li>
<li><b>Keys:</b> arrows move, A/D aim, W/S power, Space shoots.</li>
<li><b>Classic:</b> pocket your own colour to shoot again. Pocket one of yours before the Queen, then cover her with your coin in the same or next shot.</li>
<li><b>Foul:</b> a pocketed striker costs one coin, returned to the centre.</li>
<li><b>Board:</b> clearing your coins wins 1 point per opponent coin left, plus 3 if you covered the Queen (not from 22 points). A match is 25 points or 8 boards.</li>
<li>Back shots are allowed. Arm and finger position rules don't apply on a screen.</li></ul>`);
    rowOf(box, back());
  });
}

// ------------------------------------------------------------ main loop
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last)/1000); last = now;
  if (!G) { view.render(dt, []); return; }
  const w = G.world, s = w.striker;
  let shown = w.bodies;
  if (!menuOpen) {
    G.t += dt;
    if (G.phase === 'rolling') {
      G.acc += dt;
      while (G.acc >= E.DT) {
        const ev = []; w.step(ev); G.acc -= E.DT;
        for (const e of ev) { G.events.push(e); handleEvent(e); }
        if (++G.steps % 10 === 0) record();
      }
      sound.slide(s.on ? Math.hypot(s.vx, s.vz) : 0);
      if (!w.moving()) {
        G.wait += dt;
        if (G.wait > 0.55 && !view.anims.length) { record(); sound.slide(0); endStroke(); }
      }
      view.sync(w.bodies);
    } else if (G.phase === 'replay') { stepReplay(dt); shown = G.rep?.bodies || G.world.bodies; }
    else if (G.phase === 'aim') {
      if (G.cfg.mode === 'special' && special().drift) drift(dt);
      if (G.ai) stepAI(dt);
    }
  }
  if (G.phase === 'aim') {
    view.sync(G.world.bodies);
    // glide the striker to its new spot
    const st = G.world.striker;
    G.dispX = (G.dispX ?? st.x) + (st.x - (G.dispX ?? st.x)) * (1 - Math.exp(-dt*18));
    const m = view.meshes.get('s'); if (m) m.position.x = G.dispX;
  }
  view.turnRing.visible = G.phase === 'aim' && !menuOpen && !G.arrange;
  if (view.turnRing.visible) { view.turnRing.position.set(G.dispX, 0.07, G.world.striker.z); view.turnRing.scale.setScalar(G.world.striker.r*(1 + Math.sin(G.t*3.5)*0.05)); }
  view.want.zoom = save.prefs.zoom && G.phase === 'rolling' ? 0.95 : 1;
  view.want.x = save.prefs.track && G.phase === 'aim' && !save.prefs.top && !drag ? G.strikerX*0.05*(view.want.az ? -1 : 1) : 0;
  drawAim();
  $('fill').style.width = `${G.power*100}%`; $('pct').textContent = `${Math.round(G.power*100)}%`;
  const lim = powerLimit(); $('cap').style.display = lim < 1 ? 'block' : 'none'; $('cap').style.left = `${lim*100}%`;
  view.render(dt, shown);
}

function drift(dt) {
  const w = G.world; G.drifting = true;
  for (const b of w.bodies) {
    if (!b.on || b.type === 'striker') continue;
    const x = b.x + (b.dx||0)*dt, z = b.z + (b.dz||0)*dt;
    if (Math.abs(x) < 28 && Math.abs(z) < 19 && E.spotFree(w, x, z, b.r, b)) { b.x = x; b.z = z; }
    else { b.dx = -(b.dx||0); b.dz = -(b.dz||0); }
  }
}

function stepAI(dt) {
  const a = G.ai; a.t += dt;
  if (!a.shot) {
    const end = performance.now() + 9;
    while (performance.now() < end) {
      const r = a.gen.next();
      if (r.done) break;
      if (r.value) { a.shot = r.value; a.t = 0; moveStriker(a.shot.x); break; }
    }
    return;
  }
  // show the computer lining up before it strikes
  G.angle = a.shot.angle; G.power = a.shot.power * clamp((a.t - 0.45)/0.7, 0, 1);
  if (a.t > 1.35) { G.ai = null; fire(a.shot.angle, a.shot.power); }
}

// keep the game in progress when the page is updated
window.claude?.hot?.snapshot(() => !G || G.phase === 'over' ? {} : {
  cfg:G.cfg, bodies:G.phase === 'rolling' ? G.before : G.world.bodies, match:G.match, sp:G.sp, history:G.history, shotsLeft:G.shotsLeft, zone:G.zone, pocketed:G.pocketed, strikerX:G.strikerX,
});
function boot(data) {
  // a quiet racked board behind the menu
  const preview = new E.World(); preview.bodies = [...E.standardLayout(), E.makeBody('s','striker',0,E.BASE_Z)];
  view.setBodies(preview.bodies); view.want.top = save.prefs.top; layout();
  if (data?.cfg) {
    start(data.cfg);
    Object.assign(G, { match:data.match, pocketed:data.pocketed || 0, strikerX:data.strikerX || 0 });
    for (const k of ['sp','history','shotsLeft','zone']) if (data[k] !== undefined) G[k] = data[k];
    for (const b of data.bodies) Object.assign(G.world.get(b.id) || (G.world.bodies.push({ ...b }), {}), b);
    if (G.zone) G.extras.zone = G.zone;
    view.setBodies(G.world.bodies); view.setExtras(G.extras); beginTurn();
  } else mainMenu();
  requestAnimationFrame(frame);
  window.__ready = true;
  window.__dbg = { get G() { return G; }, start, fire, moveStriker, view, E, save };
}
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
