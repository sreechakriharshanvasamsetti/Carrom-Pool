import { POCKETS, COIN_R, standardLayout, makeBody } from './engine.js';

// Each challenge: coins per difficulty as [type,x,z], shots allowed, and a judge.
// judge(ctx) returns 'win', 'lose' or null (keep going). ctx.shot = this stroke, ctx.history = all strokes.
const LV = ['easy','medium','hard'];
const all = ctx => ctx.history.flatMap(h => h.pocketed);
export const CHALLENGES = [
  { id:'mark', name:'Marked coin', goal:'Pocket the coin with the glowing ring.', mark:['w0'],
    coins:{ easy:[['white',-22,-22]], medium:[['white',-12,-10],['black',-17,-16],['black',8,-6]], hard:[['white',9,-18],['black',14,-23],['black',4,-12],['black',17,-15]] },
    judge:c => all(c).includes('w0') ? 'win' : null },
  { id:'double', name:'Two in one', goal:'Pocket two coins with a single shot.',
    coins:{ easy:[['white',-27,-27],['black',27,-27]], medium:[['white',-18,-18],['black',-25,-25]], hard:[['white',-14,-8],['black',-19,-12]] },
    judge:c => c.shot.pocketed.length >= 2 ? 'win' : null },
  { id:'rebound', name:'Rebound', goal:'Bounce the striker off a cushion before it touches a coin, and pocket.',
    coins:{ easy:[['white',-27,8]], medium:[['white',22,2]], hard:[['white',-10,-20],['black',0,14]] },
    judge:c => c.shot.pocketed.length && c.shot.strikerBank ? 'win' : null },
  { id:'edge', name:'Use the edge', goal:'Pocket a coin after it has touched a cushion.',
    coins:{ easy:[['white',-35,-14]], medium:[['white',-24,-28]], hard:[['white',10,-30],['black',20,-22]] },
    judge:c => c.shot.banked.length ? 'win' : null },
  { id:'queen', name:'Queen and cover', goal:'Pocket the red Queen, then cover it with your coin.',
    coins:{ easy:[['queen',-27,-27],['white',27,-27]], medium:[['queen',0,-12],['white',16,-6]], hard:[['queen',0,0],['white',-8,-14],['black',-4,-4],['black',5,3]] },
    judge:c => {
      const i = c.history.findIndex(h => h.pocketed.includes('q'));
      if (i < 0) return c.shot.pocketed.includes('w0') ? 'lose' : null;
      if (c.history[i].pocketed.includes('w0') || (c.history[i+1] && c.history[i+1].pocketed.includes('w0'))) return 'win';
      return c.history[i+1] ? 'lose' : null;
    } },
  { id:'clear', name:'Clear the board', goal:'Pocket every coin before your shots run out.',
    coins:{ easy:[['white',-24,-24],['black',24,-24]], medium:[['white',-18,-14],['black',18,-14],['queen',0,-24]], hard:[['white',-6,0],['black',6,0],['queen',0,-6],['white',0,6]] },
    judge:c => c.left === 0 ? 'win' : null },
  { id:'soft', name:'Gentle touch', goal:'Pocket a coin without going over the power limit.', power:{ easy:.6, medium:.46, hard:.38 },
    coins:{ easy:[['white',-27,-24]], medium:[['white',-24,-20]], hard:[['white',18,-18]] },
    judge:c => c.shot.pocketed.length && c.shot.power <= c.limit + 1e-6 ? 'win' : null },
  { id:'angle', name:'Thin cut', goal:'Pocket a coin with a thin, angled hit (35° or more).', cut:35,
    coins:{ easy:[['white',-28,-14]], medium:[['white',-18,-4]], hard:[['white',14,6],['black',24,-8]] },
    judge:c => c.shot.pocketed.length && c.shot.cut >= 35 ? 'win' : null },
  { id:'sequence', name:'In order', goal:'Pocket the coins in number order: 1, 2, 3.', order:['w0','w1','w2'],
    coins:{ easy:[['white',-26,-26],['white',26,-26]], medium:[['white',-22,-20],['white',22,-20],['white',0,-4]], hard:[['white',-12,-8],['white',12,-16],['white',-20,6]] },
    judge:c => {
      const got = all(c), want = ['w0','w1','w2'].slice(0, c.total);
      if (got.some((id,i) => id !== want[i])) return 'lose';
      return got.length === want.length ? 'win' : null;
    } },
];
export const SHOTS = { easy:6, medium:4, hard:3 };
export const REWARD = { easy:20, medium:40, hard:70 };

export function challengeBodies(ch, level) {
  let w = 0, b = 0;
  return ch.coins[level].map(([type,x,z]) => makeBody(type === 'queen' ? 'q' : type === 'white' ? 'w'+(w++) : 'b'+(b++), type, x, z));
}

// Extra facts about a stroke that the judges need.
export function analyzeShot(events, sum, angle, power) {
  const touchedWall = new Set(); let strikerBank = false, contacted = false, cut = 0;
  const banked = [];
  for (const e of events) {
    if (e.t === 'wall') { if (e.a.type === 'striker') { if (!contacted) strikerBank = true; } else touchedWall.add(e.a.id); }
    if (e.t === 'hit' && !contacted && (e.a.type === 'striker' || e.b.type === 'striker')) {
      contacted = true;
      const s = e.a.type === 'striker' ? e.a : e.b, c = s === e.a ? e.b : e.a;
      const dx = c.x - s.x, dz = c.z - s.z, d = Math.hypot(dx,dz) || 1;
      cut = e.cut ?? Math.acos(Math.max(-1, Math.min(1, (Math.cos(angle)*dx + Math.sin(angle)*dz)/d))) * 180/Math.PI;
    }
    if (e.t === 'pocket' && touchedWall.has(e.a.id)) banked.push(e.a.id);
  }
  return { ...sum, strikerBank, banked, cut, power };
}
