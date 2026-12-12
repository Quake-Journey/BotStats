import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MongoClient} from 'mongodb';
import {parseMvd,PARSER_VERSION} from '../src/parser.js';

const root=fileURLToPath(new URL('../',import.meta.url));

// Old recordings can survive on the website after rotation on the game server.
// Patch only match detail fields. The indexed catalog contains no observed pickups.
export async function backfillPickups(config,{decoder=path.join(root,'bin','mvd-decoder.exe')}={}){
  if(!/^q2pro_botstats(?:_[a-z0-9_]+)?$/.test(config.database))throw Error('Invalid BotStats database');
  const client=new MongoClient(config.mongoUri,{serverSelectionTimeoutMS:5000});
  const result={checked:0,updated:0,noEvidence:0,changedDuringScan:0,errors:0};
  const storage=path.resolve(root,config.storageDir||'data','demos');
  try{
    await client.connect();
    const docs=client.db(config.database).collection('demos');
    const query={_hudPickupsChecked:{$ne:true},parserVersion:{$ne:PARSER_VERSION},
      matches:{$elemMatch:{participants:{$elemMatch:{stats:null,observedPickups:{$exists:false},recoveredPickupTable:{$exists:false}}}}}};
    const cursor=docs.find(query,{projection:{demo:1,importedAt:1,parserVersion:1,'matches.id':1,
      'matches.participants.name':1,'matches.participants.isBot':1,'matches.participants.stats.format':1,'matches.participants.observedPickups':1,'matches.participants.recoveredPickupTable':1}}).batchSize(8);
    for await(const doc of cursor){
      try{
        if(!/^[a-f0-9]{64}$/.test(doc._id))throw Error('Invalid archive key');
        const parsed=await parseMvd(path.join(storage,doc._id+'.mvd2'),decoder,{originalName:doc.demo.originalName});
        if(parsed.demo.sha256!==doc._id)throw Error('Stored recording SHA-256 mismatch');
        const fields={_hudPickupsChecked:true};
        for(const [i,m] of doc.matches.entries()){
          const current=parsed.matches.find(x=>x.id===m.id);
          if(!current)throw Error('Could not match recorded duel '+m.id);
          for(const [j,p] of m.participants.entries()){
            if(p.stats||p.observedPickups||p.recoveredPickupTable)continue;
            const participant=current.participants.find(x=>x.name===p.name&&x.isBot===p.isBot);
            if(!participant)throw Error('Could not match duel participant '+m.id);
            const key=`matches.${i}.participants.${j}`;
            if(participant.stats){
              const {pickups,control,format}=participant.stats;
              fields[key+'.recoveredPickupTable']={pickups,control,format:format||current.statsFormat,complete:current.statsComplete};
            }else if(participant.observedPickups?.length)fields[key+'.observedPickups']=participant.observedPickups;
          }
        }
        // A concurrent ingest may have replaced/reordered the entire manifest.
        const write=await docs.updateOne({_id:doc._id,importedAt:doc.importedAt??null,
          parserVersion:doc.parserVersion??null,_hudPickupsChecked:{$ne:true}},{$set:fields});
        result.checked++;
        if(!write.matchedCount)result.changedDuringScan++;
        else if(Object.keys(fields).length>1)result.updated++;
        else result.noEvidence++;
      }catch(e){result.errors++;console.error(doc._id,e.message);}
    }
    return result;
  }finally{await client.close();}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const config=JSON.parse(await readFile(process.argv[2]||path.join(root,'server.production.json'),'utf8'));
  const result=await backfillPickups(config);
  console.log(JSON.stringify(result));
  if(result.errors||result.changedDuringScan)process.exitCode=1;
}
