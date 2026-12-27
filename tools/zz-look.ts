import { Match, quickMatch } from '../src/app/match.ts';
import { homesIn } from '../src/sim/town.ts';
import { turningNeeds } from '../src/sim/systems/towns.ts';
import { unitOf } from '../src/sim/data/units.ts';
const seed=+process.argv[2],from=+process.argv[3],to=+process.argv[4],step=+(process.argv[5]??1);
const cfg=quickMatch(seed,{maxAge:6,scouts:true}); for(const p of cfg.players)p.controller='computer';
const m=new Match(cfg),w=m.world; while(w.tick<to*600&&!w.outcome){ const ev=m.tick()!; if(w.tick>=from*600){ for(const e of ev) if(['town-captured','breach','storming','turning-started','broke','destroyed','cut-off','victory-clock','bell'].includes(e.type)) console.log((w.tick/600).toFixed(2),JSON.stringify(e).slice(0,110));
 if(w.tick%(600*step)===0) for(const p of w.players){ const g=p.goods; console.log(`== ${w.tick/600} ${p.name} ${Object.values(g).map(v=>v|0).join('/')}`);
  for(const t of w.towns.filter(t=>t.owner===p.id)) console.log(`   ${t.id}${t.capital?'*':''} age${t.age} ppl ${t.people}/${homesIn(t)} ${t.plots.map(x=>x?x.kind.slice(0,3):'.').join(' ')} ${turningNeeds(w,t).reason} walls ${Math.min(...t.walls)|0} wait ${Object.values(t.waiting).map(v=>v|0).join('/')}`);
  const by:Record<string,number>={}; for(const c of w.companies.filter(c=>c.owner===p.id)){const k=(c.standing?'S':'')+unitOf(c).name+':'+c.order.type+(c.state==='broken'?'!':''); by[k]=(by[k]??0)+1;} console.log('   ',JSON.stringify(by)); } } }
console.log(w.outcome);
