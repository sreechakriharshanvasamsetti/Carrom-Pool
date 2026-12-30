// Special variations. Kept completely apart from the Classic rules.
import { makeBody, standardLayout, spotFree, COIN_R } from './engine.js';

const coin = (id, type, x, z, o) => makeBody(id, type, x, z, o);
const RAINBOW = [['#ff5d73',5],['#ff9f43',3],['#ffd93d',2],['#4cd964',2],['#3ec1ff',1],['#8b7bff',1]];

export const SPECIALS = [
  { id:'golden', name:'Golden Queen', blurb:'The golden Queen is worth 10. Every other coin is worth 1.',
    build:() => standardLayout(), points:b => b.type === 'queen' ? 10 : 1, maxShots:30 },
  { id:'rainbow', name:'Rainbow Carrom', blurb:'Colours carry different values: pink 5, orange 3, yellow and green 2, blue and violet 1.',
    build:() => standardLayout().map((b,i) => { if (b.type !== 'queen') { const [color,value] = RAINBOW[(i-1) % 6]; Object.assign(b, { type:'color', color, value }); } return b; }),
    points:b => b.type === 'queen' ? 8 : b.value, maxShots:30 },
  { id:'domino', name:'Domino Carrom', blurb:'Coins stand in chains. Set off one end and earn a bonus for every coin that joins in.',
    build:() => {
      const out = []; let n = 0;
      for (const [sx,sz] of [[-1,-1],[1,-1],[-1,0.25],[1,0.25]])
        for (let i = 0; i < 5; i++) {
          const t = i * (2*COIN_R + 0.7);
          out.push(coin((n%2?'b':'w')+n, n%2?'black':'white', sx*(6 + t*0.707), sz === 0.25 ? 2 + t*0.45*1.2 - (sx*0) : -6 - t*0.707, {}));
          n++;
        }
      out.push(coin('q','queen',0,-3));
      return out;
    }, points:b => b.type === 'queen' ? 5 : 2, chain:true, maxShots:16 },
  { id:'obstacle', name:'Obstacle Carrom', blurb:'Brass pegs and wooden bars stand in the way. Play around them or off them.',
    build:() => standardLayout().filter((b,i) => i < 7).concat([[-20,-14],[20,-14],[-20,8],[20,8],[0,-24]].map(([x,z],i) => coin((i%2?'b':'w')+(20+i), i%2?'black':'white', x, z))),
    obstacles:() => [{x:-11,z:11,r:1.6},{x:11,z:11,r:1.6},{x:-11,z:-11,r:1.6},{x:11,z:-11,r:1.6},{x:-7,z:-17,x2:7,z2:-17,r:0.9},{x:-27,z:-3,x2:-19,z2:-3,r:0.9},{x:19,z:-3,x2:27,z2:-3,r:0.9}],
    points:b => b.type === 'queen' ? 5 : 2, maxShots:24 },
  { id:'moving', name:'Moving Target', blurb:'The coins circle slowly until you release. Time your shot.',
    build:() => Array.from({length:9}, (_,i) => { const a = i*Math.PI*2/9, d = i%2 ? 15 : 8; return coin(i === 0 ? 'q' : (i%2?'b':'w')+i, i === 0 ? 'queen' : i%2 ? 'black' : 'white', Math.cos(a)*d, Math.sin(a)*d - 2); }),
    points:b => b.type === 'queen' ? 6 : 2, drift:true, maxShots:20 },
  { id:'mega', name:'Mega Striker', blurb:'Oversized coins and a giant striker. Big, loud collisions.',
    build:() => [coin('q','queen',0,0,{r:2.1,m:9.5})].concat(Array.from({length:8}, (_,i) => { const a = i*Math.PI/4; return coin((i%2?'b':'w')+i, i%2?'black':'white', Math.cos(a)*5.9, Math.sin(a)*5.9, {r:2.1,m:9.5}); })),
    striker:{ r:3, m:32 }, points:b => b.type === 'queen' ? 5 : 2, maxShots:18 },
  { id:'precision', name:'Precision Carrom', blurb:'Stop your coin on the glowing target. Closer scores more. Eight shots.',
    build:() => [], points:() => 0, precision:true, maxShots:8 },
];

export function precisionRound(world, rnd = Math.random) {
  world.bodies = world.bodies.filter(b => b.type === 'striker');
  let x, z; do { x = -16 + rnd()*32; z = -10 + rnd()*22; } while (!spotFree(world, x, z, COIN_R));
  world.bodies.push(coin('w0','white',x,z));
  return { x: -24 + rnd()*48, z: -26 + rnd()*30, r: 7 };
}
