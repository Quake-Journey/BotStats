import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {game} from './support/achievement-fixtures.js';
import {trainingSkill} from '../src/training.js';
import {TRAINING_DEFINITIONS as defs,TRAINING_SET_ID} from '../src/training-definitions.js';
import {activateProgressSet,PROGRESS_SET_ID,computeProgressAchievements} from '../src/progress-achievements.js';
import {achievementDetail,computeAchievements,publicAchievements} from '../src/achievements.js';
import {buildHome} from '../src/home.js';
import {aggregateMatches} from '../src/store.js';
import {winBalance} from '../public/win-balance.js';

const practice=(n,opts={})=>game(n,{skill:100,modes:{training:{initial:true,final:true}},...opts});
test('max skill bars count decisive results and forfeits, including legacy demos',()=>{
  const games=[game(1),game(2,{status:'forfeit'}),game(3,{bot:'GOD-X',skill:250}),game(4,{bot:'Human-X',skill:100,status:'interrupted'}),
    game(5,{hs:5,bs:5}),game(6,{bot:'God-X',skill:200}),practice(7,{skill:200}),game(8,{modes:{training:{initial:false,variable:true,final:false}}}),game(9),game(10)];
  games[8].participants[1].skillVariable=true;
  games[9].participants[1].skillTimeline=[{fromMs:0,toMs:0,value:100},{fromMs:0,toMs:600000,value:200}];
  for(const s of [buildHome(games),aggregateMatches(games)]){
    assert.deepEqual([s.maxHumanWins,s.maxBotWins],[2,2]);
    assert.deepEqual([s.humanWins,s.botWins],[7,2]);
    assert.match(winBalance(s,'ru',true),/50%/);
  }
  assert.doesNotMatch(winBalance(buildHome([]),'en',true),/<rect|NaN/);
});

test('training uses profile-specific floor thresholds, never a partial, forfeit or a skill average',()=>{
  for(const [bot,limit] of [['Human',66],['Human-X',66],['God-X',166],['GOD',166],['David-X',133]]){
    assert.equal(trainingSkill(practice(1,{bot,skill:limit})).skill,limit);
    assert.equal(trainingSkill(practice(1,{bot,skill:limit+1})),null);
  }
  for(const opts of [{skill:0},{status:'interrupted'},{status:'forfeit'},{startObserved:false},{ratingExcluded:'opponent_changed'},{seconds:0},
    ...[undefined,{initial:true,final:false},{initial:false,final:true},{initial:true,changed:true},{initial:true,variable:true},{initial:null,final:true}].map(training=>({modes:{training}}))]){
    assert.equal(trainingSkill(practice(1,opts)),null);
  }
  const m=practice(1),b=m.participants[1];
  b.skillTimeline=[{fromMs:0,toMs:300000,value:50},{fromMs:300000,toMs:600000,value:100}];
  assert.equal(trainingSkill(m),null);
  b.skillTimeline[0].value=100;
  assert.ok(trainingSkill(m));
  b.skillVariable=true;assert.equal(trainingSkill(m),null);
});

const boosts={'rail':'Railgun','chain':'C.Gun','rocket':'R.Launch','ssg':'S.Shotgun','hyper':'H.Blaster','mg':'M.Gun','gl':'G.Launch','sg':'Shotgun','blaster':'Blaster'};
const items={mega:'Mega Health',shards:'Armor Shard',red:'Body Armor',yellow:'Combat Armor',adrenaline:'Adrenaline',packs:'Ammo Pack',health:'Health 25',ammo:'Shells'};
function series(d){
  const key=d.metric.slice(9),bot=d.audience==='bot';
  const unit=key==='seconds'?600:key==='damage'?2000:key==='kills'?10:items[key]&&d.threshold>=100?10:1;
  return Array.from({length:Math.ceil(d.threshold/unit)},(_,i)=>{
    const score=key==='highScore'?16:15,other=key==='highScore'?10:key==='byOne'||key==='close'?score-1:0;
    const m=practice(i,{bot:key==='rivals'&&!bot?'Guest'+i:'David-X',human:key==='rivals'&&bot?'Guest'+i:'Tester',
      map:key==='maps'?'map'+i:key.startsWith('win:')?key.slice(4):'q2dm1',
      skill:key==='levels'?80+i:key==='low'?50:125,hs:bot?other:score,bs:bot?score:other,
      seconds:key==='sprint'?180:600,overtime:true,startedAt:new Date(Date.UTC(2026,1,i+1)).toISOString()});
    const p=m.participants[Number(bot)],weapon=boosts[key];
    const kit=weapon?[weapon]:['Railgun','Rocket Launcher','Chaingun','Machinegun'];
    const picks=items[key]?[items[key]]:['Rocket Launcher','Railgun','Chaingun','Mega Health','Body Armor','Combat Armor','Jacket Armor'];
    p.stats={kills:key==='kills'?unit:15,damageDealt:key==='damage'?unit:3200,suicides:0,
      weapons:kit.map(name=>({name,kills:weapon?1:3,shots:16,hits:8})),
      pickups:picks.map(name=>({name,count:items[key]?unit:5}))};
    return m;
  });
}
const start='2026-01-01T00:00:00.000Z';
test('every training target can be crossed once. No retroactivity, duplicates or evidence gaps',async()=>{
  assert.equal(defs.filter(x=>x.audience==='human').length,50);
  assert.equal(defs.filter(x=>x.audience==='bot').length,20);
  assert.equal(new Set(defs.map(x=>x.id)).size,70);
  const pictures=new Set();
  for(const d of defs){
    assert.ok(d.name.ru&&d.name.en&&d.description.ru&&d.description.en);
    const icon=await readFile(new URL('../public/'+d.icon,import.meta.url),'utf8');
    pictures.add(icon.match(/<path d="([^"]+)" stroke="url/)[1]);
    const rows=series(d),last=rows.at(-1),owner=d.audience==='bot'?'David-X':'Tester';
    const award=(input,date)=>computeProgressAchievements(input,null,date)[d.audience].get(owner)?.awards.get(d.id);
    assert.equal(award(rows.slice(0,-1),start),undefined,d.id);
    const a=award([...rows,last].reverse(),start);
    assert.ok(a,d.id);assert.equal(a.evidence.length,rows.length,d.id);
    assert.equal(award(rows,a.earnedAt),undefined,d.id);
    assert.equal(award(rows,null),undefined,d.id);
    assert.equal(award(rows.map(m=>({...m,status:'forfeit'})),start),undefined,d.id);
    const index=computeAchievements(rows,{trainingActivatedAt:start});
    const detail=achievementDetail(index,d.id,{player:owner});
    assert.equal(detail.evidence.total,rows.length,d.id);
    assert.ok(detail.evidence.matches.every(Boolean));
    assert.ok(!('threshold' in detail));
  }
  assert.equal(pictures.size,70);
});
test('training activation survives restart, retains past progress and cannot activate November badges',async()=>{
  const sets=new Map(),collection={
    async updateOne({_id},update){if(!sets.has(_id))sets.set(_id,update.$setOnInsert);},
    async findOne({_id}){return sets.get(_id);}
  };
  await activateProgressSet(collection,new Date(start));
  const d=defs.find(x=>x.metric==='training:games'&&x.audience==='human'),rows=series(d);
  const last=rows.at(-1);
  const date=await activateProgressSet(collection,new Date(last.startedAt),TRAINING_SET_ID);
  assert.notEqual(TRAINING_SET_ID,PROGRESS_SET_ID);
  assert.equal(await activateProgressSet(collection,new Date(),TRAINING_SET_ID),date);
  assert.equal(sets.get(PROGRESS_SET_ID).activatedAt,start);
  assert.equal(publicAchievements(computeAchievements(rows,{progressActivatedAt:start})).items.some(a=>a.id.startsWith('training-')),false);
  assert.ok(publicAchievements(computeAchievements(rows,{trainingActivatedAt:date})).items.some(a=>a.id===d.id));
  const first=practice(1);first.statsComplete=false;
  first.participants[0].stats.pickups=[{name:'Ammo Pack',count:100}];
  const metrics=computeProgressAchievements([first],null,start).human.get('Tester').metrics;
  assert.equal(metrics.has('training:packs'),false);
  assert.equal(metrics.get('training:games'),1);
});
