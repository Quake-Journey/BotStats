import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHome,homeProjection} from '../src/home.js';
import {game} from './support/achievement-fixtures.js';
import {aggregateMatches} from '../src/store.js';
import {winLabel,recentAwards} from '../public/home-ui.js';

test('home latest achievements count individual holders and sort awards by earned date',()=>{
  const holder=(name,day)=>({name,earnedAt:day?`2026-11-${String(day).padStart(2,'0')}T12:00:00Z`:null});
  const catalog={items:[{id:'human-award',holders:[holder('old',1),holder('new',4),holder('unknown',null)]},{id:'bot-award',audience:'bot',holders:[holder('bot',3),holder('another',2),holder('newbot',5)]}]};
  const before=JSON.stringify(catalog),result=recentAwards(catalog);
  assert.equal(result.total,6);assert.deepEqual(result.items.map(x=>x.holder.name),['newbot','new','bot','another']);
  assert.equal(JSON.stringify(catalog),before);assert.deepEqual(recentAwards({items:[]}),{total:0,items:[]});
});

test('home victory captions agree with the number in Russian and English',()=>{
  for(const [n,label] of [[0,'побед'],[1,'победа'],[2,'победы'],[5,'побед'],[11,'побед'],[12,'побед'],[14,'побед'],[21,'победа'],[22,'победы'],[111,'побед'],[114,'побед'],[124,'победы']])assert.equal(winLabel(n,'ru'),label);
  assert.equal(winLabel(1,'en'),'win');assert.equal(winLabel(2,'en'),'wins');
});

test('home counts wins, not rating points; forfeits belong to bots and profiles group skills',()=>{
  const a=game(1,{human:'A'}),b=game(2,{human:'B',skill:50,hs:0,bs:10}),c=game(3,{human:'A',status:'interrupted',hs:99,bs:0}),d=game(4,{human:'C',ratingExcluded:'changed_opponent'});
  for(const m of [a,b,c,d])Object.defineProperty(m,'rating',{get(){throw Error('Rating must not be calculated');}});
  const s=buildHome([a,b,c,d],new Date('2026-11-03T00:00:00Z'));
  assert.equal(s.matches,4);assert.equal(s.humanWins,1);assert.equal(s.botWins,2);assert.equal(s.uniqueHumans,3);
  assert.equal(s.players.filter(p=>p.isBot).length,1);assert.equal(s.players[0].name,'David-X');assert.equal(s.players[0].wins,2);
  assert.equal(s.players.find(p=>p.name==='C').wins,0);assert.equal(s.lastHumanWinAt,a.startedAt);assert.equal(s.lastBotWinAt,c.startedAt);
  for(const key of ['rating','gameplay','recordedSettings','participants.stats','modes.training.observations'])assert.equal(homeProjection[key],undefined);
});
test('home empty history and unknown dates preserve unknowns',()=>{
  assert.equal(buildHome([]).players.length,0);assert.equal(buildHome([]).lastHumanWinAt,null);
  const s=buildHome([game(1,{startedAt:null,durationSeconds:null,recordedSeconds:60})]);assert.equal(s.minutes,1);assert.equal(s.lastHumanWinAt,null);
});

test('home and profiles count the same maximum-skill duels without Training',()=>{
  const rows=[];
  const add=options=>{const m=game(rows.length,{human:'A',...options});rows.push(m);return m;};
  const legacy=add({});delete legacy.participants[1].skill;
  add({hs:0,bs:10,modes:{training:{initial:false,final:false}}});
  add({status:'interrupted'}); // The human was leading, but the bot wins by forfeit.
  add({hs:5,bs:5});
  add({skill:199});
  const variable=add({});
  Object.assign(variable.participants[1],{skillVariable:true,skillTimeline:[{fromMs:0,toMs:300000,value:199},{fromMs:300000,toMs:600000,value:200}]});
  add({modes:{training:{initial:true}}});
  add({modes:{training:{initial:false,final:false,variable:true}}});
  add({modes:{training:{initial:null,final:true}}});
  add({startObserved:false});
  add({ratingExcluded:'opponent_changed'});
  const god=add({bot:'GOD-X',skill:250});
  god.participants[1].skillTimeline=[{fromMs:0,toMs:600000,value:250}];
  add({bot:'GOD-X',skill:200,hs:0,bs:9});
  add({bot:'Human-X',skill:100,hs:0,bs:10});
  add({bot:'Human-X',skill:90,hs:0,bs:10,human:'B'});
  for(const stats of [buildHome(rows),aggregateMatches(rows)]){
    const byName=name=>stats.players.find(p=>p.name===name);
    for(const [name,expected] of [['A',[6,2]],['B',[0,0]],['David-X',[4,2]],['GOD-X',[1,0]],['Human-X',[1,1]]]){
      const {maxSkillMatches,maxSkillWins}=byName(name);
      assert.deepEqual([maxSkillMatches,maxSkillWins],expected,name);
    }
  }
});
