import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {MongoClient} from 'mongodb';
import {openStore} from '../src/store.js';
import {TRAINING_SET_ID} from '../src/training-definitions.js';
import {game} from './support/achievement-fixtures.js';
import {victoryPoints} from '../public/rating.js';

test('training ranking filters, award activation, cache invalidation and restart', {
  skip:process.env.BOTSTATS_TEST_MONGO!=='1'
},async()=>{
  const config={mongoUri:'mongodb://127.0.0.1:27017',database:'q2pro_botstats_test_training_'+randomUUID().replaceAll('-','')};
  const client=await MongoClient.connect(config.mongoUri),db=client.db(config.database);
  let store;
  try{
    store=await openStore(config);
    const activation=await db.collection('achievement_sets').findOne({_id:TRAINING_SET_ID});
    const rows=Array.from({length:50},(_,i)=>game(i,{skill:133,map:i%2?'q2duel1':'q2dm1',modes:{training:{initial:true,final:true}},
      startedAt:new Date(Date.parse(activation.activatedAt)+(i-49)*1200000).toISOString()}));
    const extra=[game(51),game(52,{skill:134,modes:{training:{initial:true}}}),game(53,{status:'forfeit',skill:1,modes:{training:{initial:true}}})];
    const manifest={schemaVersion:1,parserVersion:'0.3.2',demo:{sha256:'c'.repeat(64),size:1,originalName:'training-test.mvd2'}};
    const query={shape:'training',audience:'human'};
    await store.save({...manifest,matches:[...extra,...rows.slice(0,49)]});
    assert.equal((await store.summary(query)).matches,49);
    assert.equal((await store.achievements()).items.some(x=>x.id.startsWith('training-')),false);
    await store.save({...manifest,matches:[...extra,...rows]});
    const r=await store.summary(query);
    assert.equal(r.matches,50);assert.equal(r.players.length,1);
    assert.equal(r.players[0].wins,50);
    assert.ok(Math.abs(r.players[0].victoryPoints-50*victoryPoints(rows[0],0))<0.00001);
    assert.equal((await store.summary({})).matches,53);
    assert.equal((await store.summary({...query,map:'q2dm1',audience:'bot'})).players[0].matches,25);
    assert.equal((await store.summary({...query,skill:'variable'})).matches,0);
    const get=()=>store.achievement('training-human-games',{player:'Tester'});
    assert.equal((await get()).evidence.total,50);
    await store.close();store=await openStore(config);
    assert.equal((await get()).evidence.total,50);
    assert.equal((await db.collection('achievement_sets').findOne({_id:TRAINING_SET_ID})).activatedAt,activation.activatedAt);
  }finally{await store?.close();await db.dropDatabase();await client.close();}
});
