import {canonicalItemName,pickupCategory} from '../public/match-items.js';

// Extended tables omit actual zeroes. A legacy table only establishes a count
// for explicitly listed items. HUD counts are lower bounds over observed games.
export function pickupAverages(matches,isBot){
  const players=new Map(),items=new Set();
  for(const m of matches){
    if(m.status!=='completed'||!Number.isFinite(m.durationSeconds)||m.durationSeconds<300)continue;
    const p=m.participants.find(p=>p.isBot===isBot);
    if(!p)continue;
    const name=isBot?(p.profile||p.name.replace(/(?:\[\d+\]|>\d+)$/,'')):p.name;
    if(!players.has(name))players.set(name,{name,isBot,matches:0,full:0,hud:0,items:0,weapons:0,counts:new Map()});
    const row=players.get(name);row.matches++;
    const stats=p.stats||p.recoveredPickupTable;
    const hud=!stats&&Boolean(p.observedPickups?.length);
    if(!hud&&!Array.isArray(stats?.pickups))continue;
    const full=!hud&&stats.format!=='legacy'&&m.statsFormat!=='legacy'&&(m.statsComplete===true||stats.complete===true);
    if(full)row.full++;
    if(hud)row.hud++;
    const counts=new Map();
    for(const entry of hud?p.observedPickups:stats.pickups){
      if(!entry.name||!Number.isInteger(entry.count)||entry.count<0)continue;
      const item=canonicalItemName(entry.name);
      if(!counts.has(item)||entry.name===item)counts.set(item,entry.count);
    }
    for(const [item,count] of counts){
      items.add(item);
      if(!row.counts.has(item))row.counts.set(item,{sum:0,partial:0});
      const value=row.counts.get(item);value.sum+=count;
      if(!full&&!hud)value.partial++;
      else if(pickupCategory(item)==='weapons')row.weapons+=count;
      else row.items+=count;
    }
  }
  const columns=[...items].sort();
  const rows=Array.from(players.values(),row=>({
    name:row.name,isBot,matches:row.matches,full:row.full,hud:row.hud,totalGames:row.full+row.hud,
    itemAverage:row.full+row.hud?row.items/(row.full+row.hud):null,weaponAverage:row.full+row.hud?row.weapons/(row.full+row.hud):null,
    counts:Object.fromEntries(columns.map(name=>{
      const value=row.counts.get(name),games=row.full+row.hud+(value?.partial||0);
      return [name,{average:games&&(value||row.full)?(value?.sum||0)/games:null,games}];
    }))
  })).sort((a,b)=>a.name.localeCompare(b.name));
  return {columns,rows};
}
