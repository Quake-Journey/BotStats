import {UUID} from 'mongodb';

// Each generation contains all matches from one MVD. Publishing one pointer in
// the authoritative demo is atomic even on standalone MongoDB with no replica set.
const pointer='_botstatsCatalogV1';
const countField='_botstatsCatalogCount';
export const listCollation={locale:'en',numericOrdering:true,strength:2};
export const dateOrder={missingDate:1,startedAt:-1,id:1};

export async function openMatchCatalog(db,demos,projectMatches){
  const rows=db.collection('match_catalog_v1');
  await Promise.all([
    demos.createIndex({[pointer]:1}),
    demos.createIndex({[countField]:1}),
    rows.createIndexes([
      {key:{generation:1},name:'generation'},
      {key:dateOrder,name:'recent',collation:listCollation},
      ...['map','status','participants.name','participants.profile'].map(field=>({
        key:{[field]:1,...dateOrder},name:'recent_'+field.replace('.','_'),collation:listCollation
      })),
      {key:{id:1},name:'id'},{key:{map:1,startedAt:-1},name:'map_date'},
      {key:{startedAt:-1,id:1,generation:1},name:'started_at_id_generation'}
    ])
  ]);
  const visible=[
    {$lookup:{from:demos.collectionName,let:{key:'$generation'},as:'publication',
      pipeline:[{$match:{$expr:{$eq:['$'+pointer,'$$key']}}},{$project:{_id:0,[pointer]:1}},{$limit:1}]}},
    {$match:{'publication.0':{$exists:true}}},{$unset:['publication','generation','_id','missingDate']}
  ];
  async function stage(collection,source,expected){
    const generation=new UUID();
    const documents=await collection.aggregate([...source,...projectMatches()]).toArray();
    if(expected!==undefined&&documents.length!==expected)throw new Error('Incomplete match catalog generation');
    if(documents.length){
      try{
        await rows.insertMany(documents.map(m=>({...m,generation,missingDate:m.startedAt==null?1:0})),{writeConcern:{w:1,j:true}});
      }catch(error){await discard(generation);throw error;}
    }
    return {generation,count:documents.length};
  }
  const discard=generation=>generation&&rows.deleteMany({generation});
  let backfill=null,closed=false;
  // An operator may restore the source collection alone. If the catalog is
  // empty, invalidate only old pointers whose rows are actually missing.
  if(!await rows.findOne({},{projection:{_id:1}})){
    const heads=demos.find({[countField]:{$gt:0}},{projection:{_id:0,[pointer]:1}});
    for await(const head of heads){
      const generation=head[pointer];
      if(generation&&!await rows.findOne({generation},{projection:{_id:1}}))
        await demos.updateOne({[pointer]:generation},{$unset:{[pointer]:'',[countField]:''}});
    }
  }
  async function migrate(){
    const cursor=demos.find({[pointer]:null},{projection:{_id:1,importedAt:1},batchSize:50});
    try{
      for await(const demo of cursor){
        if(closed)return;
        const filter={_id:demo._id,importedAt:demo.importedAt??null,[pointer]:null};
        const {generation,count}=await stage(demos,[{$match:filter}]);
        const result=await demos.updateOne(filter,{$set:{[pointer]:generation,[countField]:count}},{writeConcern:{w:1,j:true}});
        if(!result.matchedCount)await discard(generation);
      }
    }finally{await cursor.close();}
  }
  async function available(){
    if(backfill)return false;
    if(!await demos.findOne({[pointer]:null},{projection:{[pointer]:1,_id:0}}))return true;
    if(!backfill&&!closed)backfill=migrate().catch(e=>console.error('[match catalog]',e.message)).finally(()=>{backfill=null;});
    return false;
  }
  // Use one existing settings record as the input for a literal aggregation.
  // It lets imports and backfill execute exactly the same legacy corrections
  // without writing a temporary copy of the MVD or requiring MongoDB $documents.
  const prepare=matches=>stage(db.collection('achievement_sets'),[{$limit:1},{$replaceWith:{$literal:{matches}}}],matches.length);
  let readingKeys;
  function publishedKeys(){
    if(!readingKeys){
      readingKeys=(async()=>{
        const keys=new Set();
        const cursor=demos.find({[pointer]:{$ne:null}},{projection:{_id:0,[pointer]:1},hint:{[pointer]:1}});
        for await(const head of cursor)keys.add(head[pointer].toString('hex'));
        return keys;
      })().finally(()=>{readingKeys=null;});
    }
    return readingKeys;
  }
  // Large reports already visit every qualifying row. Two covered scans of
  // tiny publication keys avoid thousands of random lookups into MVD documents.
  // A concurrent replacement takes the ordinary publication-checked path.
  async function scan(filter,projection,options={}){
    const before=await publishedKeys();
    const dbProjection=projection?{...projection,_id:0,generation:1}:{_id:0,missingDate:0};
    const result=[];
    for await(const row of rows.find(filter,{...options,projection:dbProjection})){
      if(before.has(row.generation.toString('hex'))){delete row.generation;result.push(row);}
    }
    const after=await publishedKeys();
    if(before.size===after.size&&[...before].every(key=>after.has(key)))return result;
    return rows.aggregate([{$match:filter},...visible,...(projection?[{$project:projection}]:[])],options).toArray();
  }
  async function total(){
    // Both the generation and its match count change in the same demo write.
    // Only numeric index keys are read, including for multi-match recordings.
    const [sum]=await demos.aggregate([{$group:{_id:null,n:{$sum:'$'+countField}}}],{hint:{[countField]:1}}).toArray();
    return sum?.n||0;
  }
  return {rows,visible,pointer,countField,prepare,discard,available,total,scan,async close(){closed=true;await backfill;}};
}
