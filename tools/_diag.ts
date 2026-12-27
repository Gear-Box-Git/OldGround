import { Match, quickMatch } from '../src/app/match.ts';
import { turningNeeds } from '../src/sim/systems/towns.ts';
import { peopleOf, homesIn, giftCount } from '../src/sim/town.ts';
import { characterOf } from '../src/ai/characters.ts';
import { landShare } from '../src/sim/systems/victory.ts';
const [seed,n,ages,to,step]=process.argv.slice(2).map(Number);
const c = quickMatch(seed,{maxAge:ages as 6,scouts:true}); const [a,b]=c.players;
c.players=Array.from({length:n},(_,i)=>({...(i%2?b:a),team:i,controller:'computer' as const,difficulty:'fair' as const}));
const m=new Match(c), w=m.world;
console.log(w.players.map(p=>characterOf(w,p.id).name).join(', '));
while(w.tick<to*600&&!w.outcome){ m.tick(); if(w.tick%(step*600)===0) for(const p of w.players){ const t=w.towns.find(t=>t.owner===p.id&&t.capital); if(!t)continue; const mine=w.towns.filter(t=>t.owner===p.id&&!t.free), cs=w.companies.filter(c=>c.owner===p.id&&!c.scouts); const k:Record<string,number>={}; for(const c of cs) k[c.kind+(c.standing?'*':'')]=(k[c.kind+(c.standing?'*':'')]??0)+1; const o:Record<string,number>={}; for(const c of cs) o[c.order.type]=(o[c.order.type]??0)+1;
 const work:Record<string,string>={}; for(const g of ['grain','timber','clay','metal']) work[g]=mine.flatMap(t=>t.worksites).filter(s=>s.good===g).reduce((n,s)=>[n[0]+s.workers,n[1]+s.maxWorkers],[0,0]).join('/');
 console.log(w.tick/600,p.id,'age',mine.map(t=>t.age+(t.capital?'c':'')+(w.tick<t.resistsUntil?'r':'')).join(' '),'ppl',t.people+'/'+peopleOf(w,t)+'/'+homesIn(t),'tot',Math.round(mine.reduce((n,t)=>n+peopleOf(w,t),0)),'gifts',giftCount(t)+'/'+t.layers.length*3,'land',landShare(w,p.team).toFixed(2),Object.entries(p.goods).map(([g,x])=>g[0]+Math.round(x)).join(' '),JSON.stringify(work),JSON.stringify(k),JSON.stringify(o),'|',turningNeeds(w,t).reason,'|',t.plots.map(p=>p?p.kind.slice(0,3)+(p.progress<1?'~':''):'-').join(','),'pacts',w.pacts.filter(k=>k.a===p.id||k.b===p.id).length);}}
console.log(w.outcome,w.tick/600);
