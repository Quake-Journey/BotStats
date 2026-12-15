import {modeState} from '../public/match-modes.js';
import {botDifficulty,victoryDuration} from '../public/rating.js';

// This selection is shared by the training ranking and its awards.
export function trainingSkill(m){
  if(m.status!=='completed'||m.ratingExcluded||m.participants?.length!==2||
    modeState(m.modes?.training)!=='on'||m.modes.training.final===false)return null;
  const bot=m.participants.find(p=>p.isBot);
  if(!bot||bot.skillVariable||!m.participants.some(p=>!p.isBot))return null;
  const d=botDifficulty(m);
  if(!d.known||d.averageSkill*3>d.maximum*2||!victoryDuration(m).known||
    bot.skillTimeline?.some(s=>s.value!==d.averageSkill))return null;
  return {skill:d.averageSkill,maximum:d.maximum};
}

const valid=n=>Number.isSafeInteger(n)&&n>=0;
const weapons={
  'Railgun':'rail','Rocket Launcher':'rocket','R.Launch':'rocket','Chaingun':'chain','C.Gun':'chain',
  'Super Shotgun':'ssg','S.Shotgun':'ssg','HyperBlaster':'hyper','H.Blaster':'hyper',
  'Machinegun':'mg','M.Gun':'mg','Grenade Launcher':'gl','G.Launch':'gl','Shotgun':'sg','Blaster':'blaster'
};
function pickups(s){
  const counts=new Map();
  for(const p of s.pickups||[])if(valid(p.count)&&!counts.has(p.name))counts.set(p.name,p.count);
  for(const p of s.control||[])if(valid(p.pickups)&&!counts.has(p.name))counts.set(p.name,p.pickups);
  return counts;
}

export function trainingContributions(m,i,seconds,level){
  const p=m.participants[i],other=m.participants[1-i],won=m.winnerIndex===i;
  const values=new Map(),unique=new Map();
  const add=(key,n=1)=>{if(n>0)values.set('training:'+key,n)};
  const distinct=(key,v)=>{if(v)unique.set('training:'+key,v)};
  add('games');add('seconds',seconds);
  distinct('days',new Date(Date.parse(m.startedAt)+10800000).toISOString().slice(0,10));
  distinct('maps',m.map);distinct('rivals',other.isBot?other.profile:other.name);distinct('levels',level.skill);
  const ot=m.overtime===true||m.overtimePlayed===true,margin=p.score-other.score;
  if(seconds>=600)add('long');
  if(ot)add('overtime');
  if(Math.abs(margin)===1)add('close');
  if(won){
    add('wins');add('win:'+m.map);
    if(seconds>=600)add('longWins');
    if(ot)add('otWins');
    if(margin===1)add('byOne');
    if(margin>=10)add('big');
    if(other.score===0&&p.score>=5)add('shutout');
    if(level.skill*5>=level.maximum*3)add('tough');
    if(level.skill*4<=level.maximum)add('low');
    if(seconds>=120&&seconds<=300)add('sprint');
    if(other.score>=10)add('highScore');
  }
  if(!m.statsComplete||!p.stats)return {values,unique};
  const s=p.stats;
  if(valid(s.kills)){
    add('kills',s.kills);
    if(s.kills>=15)add('fifteen');
    if(won&&s.suicides===0&&s.kills>=5)add('clean');
  }
  if(valid(s.damageDealt)){
    add('damage',s.damageDealt);
    if(s.damageDealt>=3000)add('bigDamage');
  }
  const arsenal=new Map();
  for(const w of s.weapons||[]){
    const key=weapons[w.name];
    if(!Object.hasOwn(weapons,w.name)||arsenal.has(key)||!valid(w.kills))continue;
    arsenal.set(key,w.kills);
    add(key,w.kills);
    if(key==='rail'&&valid(w.shots)&&w.shots>=15&&valid(w.hits)&&w.hits<=w.shots&&w.hits*2>=w.shots)add('precise');
  }
  const counts=[...arsenal.values()];
  if(counts.filter(n=>n>0).length>=4)add('four');
  if(counts.filter(n=>n>=2).length>=3)add('three');
  if(arsenal.get('rail')>=3&&arsenal.get('rocket')>=3)add('pair');
  const items=pickups(s);
  for(const [name,key] of [['Mega Health','mega'],['Body Armor','red'],['Armor Shard','shards'],['Combat Armor','yellow'],['Adrenaline','adrenaline'],['Ammo Pack','packs']])add(key,items.get(name)??0);
  const sum=names=>names.reduce((a,name)=>a+(items.get(name)||0),0);
  add('health',sum(['Health 10','Health 25']));
  add('ammo',sum(['Shells','Rockets','Cells','Bullets','Slugs']));
  if(['Jacket Armor','Combat Armor','Body Armor'].every(name=>items.get(name)>0))add('wardrobe');
  if(won&&items.get('Mega Health')>=3&&sum(['Body Armor','Combat Armor'])>=5)add('control');
  if(won&&items.get('Rocket Launcher')>0&&items.get('Railgun')>0&&items.get('Chaingun')>0)add('kit');
  return {values,unique};
}
