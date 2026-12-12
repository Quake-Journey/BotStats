import test from 'node:test';
import assert from 'node:assert/strict';
import {pickupAverages} from '../src/pickup-averages.js';
import {pickupAveragesPage} from '../public/pickup-averages-ui.js';

const game=(seconds,status,picks,format='extended')=>({durationSeconds:seconds,status,statsComplete:true,
  participants:[{name:'Gor',isBot:false,stats:{format,pickups:picks.map(([name,count])=>({name,count}))}},
    {name:'Human-X[100]',profile:'Human-X',isBot:true,stats:{format:'extended',pickups:[{name:'Railgun',count:8}]}}]});
test('completed 5:00 threshold, average for every item, totals, aliases and independent audiences',()=>{
  const rows=[game(300,'completed',[['MegaHealth',1],['Mega Health',2],['Railgun',3],['Bullets',4]]),
    game(301,'completed',[]),game(450,'completed',[['Mega Health',5]],'legacy'),
    game(299.9,'completed',[['Railgun',100]]),game(600,'forfeit',[['Railgun',200]]),game(null,'completed',[])];
  const people=pickupAverages(rows,false),p=people.rows[0];
  assert.equal(p.matches,3);assert.equal(p.full,2);assert.equal(p.itemAverage,3);assert.equal(p.weaponAverage,1.5);
  assert.deepEqual(p.counts.Railgun,{average:1.5,games:2});
  assert.deepEqual(p.counts['Mega Health'],{average:7/3,games:3});
  const b=pickupAverages(rows,true).rows[0];assert.equal(b.name,'Human-X');assert.equal(b.weaponAverage,8);
  const partial=game(300,'completed',[]);partial.participants[0].stats=null;
  partial.participants[0].observedPickups=[{name:'Railgun',count:20}];
  const observed=pickupAverages([partial],false).rows[0];assert.equal(observed.hud,1);assert.equal(observed.weaponAverage,20);
  for(const name of people.columns){
    const category=name==='Railgun'?'weapons':name==='Bullets'?'ammo':'health';
    const html=pickupAveragesPage(people,{params:new URLSearchParams({pickupGroup:category}),lang:'ru',link:()=>'',item:x=>x});
    assert.ok(html.includes('data-sort-key="item_'+encodeURIComponent(name)+'"'));
  }
});
