import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {MongoClient,UUID} from 'mongodb';
import {openStore} from '../src/store.js';
import {game} from './support/achievement-fixtures.js';

test('indexed history backfills legacy demos and publishes entire replacements on standalone Mongo',{
  skip:process.env.BOTSTATS_TEST_MONGO!=='1'
},async()=>{
  const config={database:'q2pro_botstats_test_catalog_'+randomUUID().replaceAll('-',''),mongoUri:'mongodb://127.0.0.1:27017'};
  const client=await MongoClient.connect(config.mongoUri),db=client.db(config.database);
  const demos=db.collection('demos'),rows=db.collection('match_catalog_v1'),sha='a'.repeat(64);
  const manifest={demo:{sha256:sha},matches:Array.from({length:42},(_,i)=>({
    ...game(i,{human:'One',hs:i,bs:2}),id:sha+'-0-'+i,startedAt:i%9===0?null:new Date(Date.UTC(2026,1,i+1)).toISOString()
  }))};
  const interrupted=manifest.matches[0];interrupted.status='interrupted';
  let store;
  try{
    await demos.insertOne({_id:sha,...manifest});
    store=await openStore(config);
    for(let i=0;i<200&&!await demos.countDocuments({_id:sha,_botstatsCatalogCount:42});i++)await new Promise(r=>setTimeout(r,10));
    assert.equal(await rows.countDocuments(),42);
    // A crash before publishing a generation cannot create visible games.
    const orphan={...manifest.matches[1],id:'unpublished',generation:new UUID(),missingDate:0};
    await rows.insertOne(orphan);
    for(const dir_matches of ['asc','desc']){
      const actual=[];
      for(const page of [1,2,3]){
        const result=await store.list({shape:'card',page,dir_matches});
        assert.equal(result.total,42);actual.push(...result.items.map(m=>m.id));
      }
      assert.equal(new Set(actual).size,42);assert.equal(actual.includes('unpublished'),false);
      assert.ok(manifest.matches.find(m=>m.id===actual.at(-1)).startedAt===null);
      const first=await store.list({dir_matches});assert.equal(first.items[0].demo.sha256,sha);
    }
    assert.equal((await store.list({status:'forfeit',shape:'card'})).items[0].id,interrupted.id);
    const replace=matches=>store.save({...manifest,matches});
    await Promise.all([replace(manifest.matches.slice(3,10)),replace(manifest.matches.slice(15,18))]);
    const saved=await demos.findOne({_id:sha}),expected=saved.matches.map(m=>m.id).sort();
    assert.deepEqual((await store.list({shape:'card'})).items.map(m=>m.id).sort(),expected);
    assert.equal((await store.home({})).matches,expected.length);
    assert.equal((await store.summary({})).matches,expected.length);
    assert.equal(await rows.countDocuments(),expected.length+1);
    await store.close();store=await openStore(config);
    assert.equal((await store.list({shape:'card'})).total,expected.length);
    await store.close();store=null;
    await rows.drop();
    store=await openStore(config);
    assert.equal((await store.list({shape:'card'})).total,expected.length,'source-only restore can serve during rebuild');
    for(let i=0;i<200&&await rows.countDocuments()!==expected.length;i++)await new Promise(r=>setTimeout(r,10));
    assert.equal(await rows.countDocuments(),expected.length);
  }finally{if(store)await store.close();await db.dropDatabase();await client.close();}
});
