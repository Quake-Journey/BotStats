import { MongoClient } from 'mongodb';
import {computeAchievements,publicAchievements,achievementDetail} from './achievements.js';
import {trainingSkill} from './training.js';
import {TRAINING_SET_ID} from './training-definitions.js';
import {activateProgressSet} from './progress-achievements.js';
import {buildDynamics} from './dynamics.js';
import {buildChart,chartTypes,chartProjection,chartSelection,chartCacheKey,makeChartCache} from './charts.js';
import {buildHome,homeProjection} from './home.js';
import {playedAtMaxSkill} from './max-skill.js';
import {buildBotVictims} from './bot-victims.js';
import {pickupAverages} from './pickup-averages.js';
import { ratingPolicy, matchPoints, victoryPoints, resultKnown, ratingDetails, botDifficulty, victoryDuration } from '../public/rating.js';
import {humanPerformance} from '../public/performance-rating.js';
import {normalizeMatchResult} from '../public/match-result.js';
import {matchResultStages} from './match-results.js';
import {matchDurationStages} from './match-duration.js';
import {openMatchCatalog,dateOrder,listCollation} from './match-catalog.js';

const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const botFirst={$arrayElemAt:['$participants.isBot',0]};
const humanScore={$cond:[botFirst,{$arrayElemAt:['$participants.score',1]},{$arrayElemAt:['$participants.score',0]}]};
const botScore={$cond:[botFirst,{$arrayElemAt:['$participants.score',0]},{$arrayElemAt:['$participants.score',1]}]};
export function periodBounds(period,now=new Date()) {
  const days={today:1,three:3,week:7,month:30,year:365}[period];
  if(!days)return null;
  const today=new Date(now.getTime()+3*3600000).toISOString().slice(0,10);
  const midnight=Date.parse(today+'T00:00:00Z');
  return {from:new Date(midnight-(days-1)*86400000).toISOString().slice(0,10),to:today};
}
export function filters(query,now=new Date()) {
  query={...query,...periodBounds(query.period,now)};
  const q={};
  for(const key of ['map','status','modVersion'])if(query[key])q[key]=String(query[key]).slice(0,80);
  if(query.overtime==='1')q.overtime=true;
  if(query.q)q['participants.name']={$regex:escapeRegex(String(query.q).slice(0,80)),$options:'i'};
  const bot={isBot:true};
  if(query.bot)bot.profile=String(query.bot).slice(0,80);
  if(query.style)bot['styleTimeline.value']=String(query.style).slice(0,20);
  if(query.skill==='variable')bot.skillVariable=true;
  else if(query.skill && /^\d+$/.test(query.skill))bot['skillTimeline.value']=+query.skill;
  if(Object.keys(bot).length>1)q.participants={$elemMatch:bot};
  if(query.identity){const identity={isBot:query.kind==='bot'};identity[query.kind==='bot'?'profile':'name']=String(query.identity).slice(0,128);if(q.participants)q.$and=[{participants:q.participants},{participants:{$elemMatch:identity}}];else q.participants={$elemMatch:identity};if(q.$and)delete q.participants;}
  if(query.q&&query.playerSearch==='1')q.$and=[...(q.$and||[]),{participants:{$elemMatch:{isBot:false,name:{$regex:escapeRegex(String(query.q).slice(0,80)),$options:'i'}}}}];
  if(query.from && /^\d{4}-\d\d-\d\d$/.test(query.from)&&Number.isFinite(Date.parse(query.from+'T00:00:00+03:00')))q.startedAt={$gte:new Date(query.from+'T00:00:00+03:00').toISOString()};
  if(query.to && /^\d{4}-\d\d-\d\d$/.test(query.to)&&Number.isFinite(Date.parse(query.to+'T23:59:59.999+03:00')))q.startedAt={...q.startedAt,$lte:new Date(query.to+'T23:59:59.999+03:00').toISOString()};
  if(query.humanDefeats==='1'){
    q.$and=[...(q.$and||[]),{status:{$in:['completed','forfeit']}}];
    q.ratingExcluded=null;
    q.winnerIndex={$in:[0,1]};
    q.$expr={$and:[{$eq:[{$arrayElemAt:['$participants.isBot',{$ifNull:['$winnerIndex',0]}]},true]},{$gt:[botScore,humanScore]}]};
  }
  if(query.botDefeats==='1'){
    q.$and=[...(q.$and||[]),{status:'completed'},{$expr:{$and:[{$eq:[{$arrayElemAt:['$participants.isBot',{$ifNull:['$winnerIndex',0]}]},false]},{$gt:[humanScore,botScore]}]}}];
    q.ratingExcluded=null;
    q.winnerIndex={$in:[0,1]};
  }
  return q;
}

export function aggregateMatches(rows,includeMaps=true,asOf=new Date()){
  rows=rows.map(normalizeMatchResult);
  const players=new Map(),humanGames=new Map();let humanWins=0,botWins=0,finished=0,completedDurationSeconds=0,completedDurationMatches=0;
  let lastHumanWinAt=null,lastBotWinAt=null;
  for(const m of rows){
    const known=resultKnown(m),dateMs=Date.parse(m.startedAt),dated=Number.isFinite(dateMs)?new Date(dateMs).toISOString():null;
    const duration=m.status==='completed'?victoryDuration(m):{known:false};
    const difficulty=known&&m.status==='completed'&&m.winnerIndex!==null?botDifficulty(m):null;
    const maxSkill=known&&playedAtMaxSkill(m,difficulty);
    const botPing=m.participants.find(p=>p.isBot)?.ping,humanPing=m.participants.find(p=>!p.isBot)?.ping;
    if(duration.known){completedDurationSeconds+=duration.seconds;completedDurationMatches++;}
    if(known){finished++;if(m.winnerIndex!==null){
      if(m.participants[m.winnerIndex].isBot){botWins++;if(dated&&(!lastBotWinAt||dated>lastBotWinAt))lastBotWinAt=dated;}
      else {humanWins++;if(dated&&(!lastHumanWinAt||dated>lastHumanWinAt))lastHumanWinAt=dated;}
    }}
    for(let i=0;i<m.participants.length;i++){
      const p=m.participants[i],name=p.isBot?p.profile:p.name,key=`${p.isBot}:${name}`;
      if(!p.isBot){if(!humanGames.has(key))humanGames.set(key,[]);humanGames.get(key).push(m);}
      if(!players.has(key))players.set(key,{name,isBot:p.isBot,matches:0,finished:0,ratedMatches:0,wins:0,maxSkillMatches:0,maxSkillWins:0,losses:0,draws:0,forfeits:0,forfeitWins:0,overtimeMatches:0,overtimeWins:0,overtimeLosses:0,overtimeForfeits:0,points:0,score:0,opponentScore:0,kills:0,deaths:0,damage:0,statsMatches:0,completedDurationSeconds:0,completedDurationMatches:0,winBotSkillTotal:0,winBotSkillMatches:0,winBotPingTotal:0,winBotPingMatches:0,winHumanPingTotal:0,winHumanPingMatches:0});
      const r=players.get(key);r.matches++;r.score+=p.score;r.opponentScore+=m.participants[1-i].score;
      if(maxSkill){r.maxSkillMatches++;if(m.winnerIndex===i)r.maxSkillWins++;}
      // Match dates follow the same start timestamp shown in the match list.
      if(dated&&(!r.lastGameAt||dated>r.lastGameAt||(dated===r.lastGameAt&&String(m.id||'')>String(r.lastGameMatchId||'')))){
        r.lastGameAt=dated;r.lastGameMatchId=m.id||null;
      }
      if(dated&&known&&m.status==='completed'&&m.winnerIndex===i&&(!r.lastWinAt||dated>r.lastWinAt))r.lastWinAt=dated;
      r.completedMatches=(r.completedMatches||0)+Number(m.status==='completed');
      if(duration.known){r.completedDurationSeconds+=duration.seconds;r.completedDurationMatches++;}
      // Each ordinary win contributes one match-average skill. The shared
      // difficulty reader already weights changes within that match by time.
      if(m.winnerIndex===i&&difficulty?.known){r.winBotSkillTotal+=difficulty.averageSkill;r.winBotSkillMatches++;}
      // Match ping is already time-weighted from actual scoreboard observations.
      // Average the available winning-match means, without guessing missing pings.
      if(known&&m.status==='completed'&&m.winnerIndex===i&&Number.isFinite(botPing?.averageMs)&&botPing.averageMs>=0&&Number.isFinite(botPing.samples)&&botPing.samples>0){
        r.winBotPingTotal+=botPing.averageMs;r.winBotPingMatches++;
      }
      if(known&&m.status==='completed'&&m.winnerIndex===i&&Number.isFinite(humanPing?.averageMs)&&humanPing.averageMs>=0&&Number.isFinite(humanPing.samples)&&humanPing.samples>0){
        r.winHumanPingTotal+=humanPing.averageMs;r.winHumanPingMatches++;
      }
      r.victoryPoints=(r.victoryPoints||0)+(victoryPoints(m,i)??0);
      r.unscoredWins=(r.unscoredWins||0)+Number(known&&m.status==='completed'&&m.winnerIndex===i&&victoryPoints(m,i)===null);
      if(known){
        r.finished++;const points=matchPoints(m,i);
        // Human Average uses only normally completed games. A forfeit must
        // affect neither its numerator nor its denominator (bots keep their policy).
        if(points!==null&&(p.isBot||m.status==='completed')){r.ratedMatches++;r.points+=points;}
        if(m.winnerIndex===i){r.wins++;if(m.status==='forfeit')r.forfeitWins++;}
        else if(m.winnerIndex===null)r.draws++;
        else {r.losses++;if(m.status==='forfeit')r.forfeits++;}
        if(m.overtime){r.overtimeMatches++;if(m.status==='forfeit')r.overtimeForfeits++;else if(m.winnerIndex===i)r.overtimeWins++;else if(m.winnerIndex!==null)r.overtimeLosses++;}
      }
      if(p.stats){r.statsMatches++;r.kills+=p.stats.kills;r.deaths+=p.stats.deaths;r.damage+=p.stats.damageDealt;}
    }
  }
  const result={matches:rows.length,finished,interrupted:rows.length-finished,humanWins,botWins,fullStats:rows.filter(x=>x.statsComplete).length,minutes:Math.round(rows.reduce((s,x)=>s+(x.durationSeconds??x.recordedSeconds),0)/60),players:[...players.values()].map(p=>({...p,
    normalWins:p.wins-p.forfeitWins,normalLosses:p.losses-p.forfeits,winRate:p.finished?p.wins/p.finished*100:null,pointsPerMatch:p.ratedMatches?p.points/p.ratedMatches:null,
    normalMatches:p.finished-p.forfeits-p.forfeitWins,
    completedWinRate:p.finished-p.forfeits-p.forfeitWins?(p.wins-p.forfeitWins)/(p.finished-p.forfeits-p.forfeitWins)*100:null,
    forfeitRate:p.finished?p.forfeits/p.finished*100:null,
    unratedMatches:p.finished-(p.isBot?0:p.forfeits+p.forfeitWins)-p.ratedMatches,
    averageWinBotSkill:p.winBotSkillMatches?p.winBotSkillTotal/p.winBotSkillMatches:null,
    averageWinBotPingMs:p.winBotPingMatches?p.winBotPingTotal/p.winBotPingMatches:null,
    averageWinHumanPingMs:p.winHumanPingMatches?p.winHumanPingTotal/p.winHumanPingMatches:null,
    averageCompletedDurationSeconds:p.completedDurationMatches?p.completedDurationSeconds/p.completedDurationMatches:null,
    averageScore:p.matches?p.score/p.matches:null,averageOpponentScore:p.matches?p.opponentScore/p.matches:null,
    fragDifference:p.score-p.opponentScore,averageFragDifference:p.matches?(p.score-p.opponentScore)/p.matches:null,
    averageKills:p.statsMatches?p.kills/p.statsMatches:null,averageDeaths:p.statsMatches?p.deaths/p.statsMatches:null,
    killDeathDifference:p.statsMatches?p.kills-p.deaths:null,averageKillDeathDifference:p.statsMatches?(p.kills-p.deaths)/p.statsMatches:null,
    averageDamage:p.statsMatches?p.damage/p.statsMatches:null
  })).sort((a,b)=>b.points-a.points||b.wins-a.wins||b.matches-a.matches||a.name.localeCompare(b.name))};
  result.asOf=asOf.toISOString();
  result.uniqueHumans=humanGames.size;
  result.maxHumanWins=0;result.maxBotWins=0;
  for(const p of result.players){
    if(p.isBot)result.maxBotWins+=p.maxSkillWins;
    else result.maxHumanWins+=p.maxSkillWins;
  }
  result.lastHumanWinAt=lastHumanWinAt;
  result.lastBotWinAt=lastBotWinAt;
  for(const player of result.players){player.lastGameAt??=null;player.lastGameMatchId??=null;player.lastWinAt??=null;
    if(!player.isBot)player.performance=humanPerformance(humanGames.get(`false:${player.name}`)||[]);
  }
  result.ratingPolicy=ratingPolicy;
  result.completedMatches=rows.filter(m=>m.status==='completed').length;
  result.completedDurationMatches=completedDurationMatches;
  result.averageCompletedDurationSeconds=completedDurationMatches?completedDurationSeconds/completedDurationMatches:null;
  result.overtimeMatches=rows.filter(m=>m.overtime&&resultKnown(m)).length;
  if(includeMaps)result.byMap=[...new Set(rows.map(m=>m.map))].sort().map(map=>({map,...aggregateMatches(rows.filter(m=>m.map===map),false,asOf)}));
  return result;
}
export function matchSortStages(query) {
  const values={date:'$startedAt',map:'$map',match:{$concat:[{$arrayElemAt:['$participants.name',0]},' ',{$arrayElemAt:['$participants.name',1]}]},score:{$arrayElemAt:['$participants.score',0]},status:'$status',duration:{$ifNull:['$durationSeconds','$recordedSeconds']},version:'$modVersion',margin:{$subtract:[botScore,humanScore]},human:{$cond:[botFirst,{$arrayElemAt:['$participants.name',1]},{$arrayElemAt:['$participants.name',0]}]},bot:{$cond:[botFirst,{$arrayElemAt:['$participants.name',0]},{$arrayElemAt:['$participants.name',1]}]},humanScore};
  if(query.botDefeats==='1')values.margin={$subtract:[humanScore,botScore]};
  const key=Object.hasOwn(values,query.sort_matches)?query.sort_matches:'date';
  const direction=query.dir_matches==='asc'?1:-1;
  return [{$set:{sortValue:values[key],sortTie:key==='score'?{$arrayElemAt:['$participants.score',1]}:'$startedAt'}},{$set:{sortMissing:{$cond:[{$eq:[{$ifNull:['$sortValue',null]},null]},1,0]}}},{$sort:{sortMissing:1,sortValue:direction,sortTie:direction,id:1}}];
}
const participantFields=['name','profile','metadataProfile','isBot','score','skill','skillVariable','skillTimeline','style','styleVariable','styleTimeline'];
const fields=names=>Object.fromEntries(names.map(name=>[name,1]));
const listFields=fields(['id','map','startedAt','status','winnerIndex','forfeitBy','modVersion','durationSeconds','recordedSeconds','ratingExcluded','startObserved','timelineDurationMs','overtime','overtimeKind',
  ...participantFields.map(k=>'participants.'+k),
  ...['training','hardcore'].flatMap(mode=>['initial','changed','variable','final'].map(k=>'modes.'+mode+'.'+k))]);
const summaryFields={...listFields,statsComplete:1,'participants.ping.averageMs':1,'participants.ping.samples':1,
  'participants.stats.kills':1,'participants.stats.deaths':1,'participants.stats.damageDealt':1};
const facetFields=fields(['map','modVersion',...['isBot','profile','style','skill','styleTimeline.value','skillTimeline.value'].map(k=>'participants.'+k)]);
const card=m=>({...m,rating:{difficulty:{averageSkill:botDifficulty(m).averageSkill}}});

// Keep only the inputs used by the view, filters and legacy read-time corrections
// before unwinding MVDs. Detailed telemetry can be much larger than the match.
function manifestProjection(output){
  const paths=new Set([...Object.keys(output).filter(k=>output[k]&&k!=='_id'),
    ...Object.keys(facetFields),'participants.name','participants.score','participants.skillVariable','startedAt','overtime','ratingExcluded',
    'status','winnerIndex','forfeitBy','startObserved','durationSeconds','timelineDurationMs','startMs','endMs','overtimePlayed',
    'events.text','recordedSettings.snapshots.timeMs','recordedSettings.snapshots.event','recordedSettings.snapshots.settings.duration_seconds']);
  const projection={_id:0};
  for(const name of paths){
    const parts=name.split('.');
    if(parts.some((_,i)=>i>0&&paths.has(parts.slice(0,i).join('.'))))continue;
    projection['matches.'+name]=1;
  }
  return projection;
}
export async function openStore(config) {
  if(!/^q2pro_botstats(?:_[a-z0-9_]+)?$/.test(config.database))throw new Error('Use a separate q2pro_botstats database');
  const client=new MongoClient(config.mongoUri,{serverSelectionTimeoutMS:5000});
  await client.connect();const db=client.db(config.database),demos=db.collection('demos');
  await demos.createIndex({'matches.startedAt':-1});await demos.createIndex({'matches.map':1});
  await demos.createIndex({'matches.participants.name':1});
  await demos.createIndex({'matches.id':1});
  await demos.createIndex({'matches.participants.recoveredPickupTable.format':1},{sparse:true});
  await demos.createIndex({'matches.participants.observedPickups.name':1},{sparse:true});
  const sets=db.collection('achievement_sets');
  const progressActivatedAt=await activateProgressSet(sets);
  const trainingActivatedAt=await activateProgressSet(sets,new Date(),TRAINING_SET_ID);
  const base=(output,filter={})=>{
    const prefilter={};
    for(const key of ['map','startedAt','id'])if(filter[key])prefilter['matches.'+key]=filter[key];
    return [...(Object.keys(prefilter).length?[{$match:prefilter}]:[]),
      ...(output?[{$project:manifestProjection(output)}]:[]),{$unwind:'$matches'},
      {$replaceRoot:{newRoot:output?'$matches':{$mergeObjects:['$matches',{demo:'$demo',parserVersion:'$parserVersion',source:{$ifNull:['$source',null]}}]}}},
      ...matchResultStages(),...matchDurationStages()];
  };
  const catalogFields={...Object.fromEntries(Object.entries(listFields).filter(([key])=>!key.startsWith('modes.'))),statsComplete:1,scoreHistory:1,overtimePlayed:1,overtimePeriods:1,regulationSeconds:1,
    modes:1,'participants.stats':1,'participants.ping':1};
  const catalog=await openMatchCatalog(db,demos,()=>[...base(catalogFields),{$project:catalogFields}])
    .catch(async error=>{await client.close();throw error;});
  // A legacy database stays readable during its first backfill. Subsequent
  // starts only probe the indexed publication marker.
  await catalog.available();
  async function analytics(projection,filter,options){
    if(await catalog.available()){
      if(!filter.id)return catalog.scan(filter,projection,options);
      return catalog.rows.aggregate([{$match:filter},...catalog.visible,{$project:projection}],options).toArray();
    }
    return demos.aggregate([...base(projection,filter),{$match:filter},{$project:projection}],options).toArray();
  }
  let awardRevision=0,awardCache=null,awardPending=null;
  const chartCache=makeChartCache(),homeCache=makeChartCache({limit:8});
  const readCache=makeChartCache({limit:24,ttl:30000});
  async function chartData(type,query){
    if(!chartTypes.includes(type)&&type!=='balance')throw Object.assign(new Error('Unknown chart'),{status:400});
    const allowed=['period','from','to','q','map','bot','style','skill','modVersion','overtime','identity','kind','chartResults'];
    const selected=Object.fromEntries(allowed.filter(k=>query[k]).map(k=>[k,String(query[k]).slice(0,128)]));
    const now=new Date(),range={...selected,...periodBounds(selected.period,now)};
    return chartCache.get(chartCacheKey(type,range),async()=>{
      const projection={...chartProjection(type),startedAt:1},filter=filters(selected,now);
      const rows=await analytics(projection,filter,{maxTimeMS:5000});
      return {rows,value:buildChart(rows,type,range,now)};
    });
  }
  async function awardIndex(){
    const revision=awardRevision;
    if(awardCache?.revision===revision&&Date.now()-awardCache.at<30000)return awardCache.value;
    if(awardPending?.revision===revision)return awardPending.promise;
    const promise=(async()=>{
      const rows=await analytics(catalogFields,{});
      const value=computeAchievements(rows,{progressActivatedAt,trainingActivatedAt});
      if(awardRevision===revision)awardCache={revision,at:Date.now(),value};
      return value;
    })();
    awardPending={revision,promise};
    try{return await promise;}finally{if(awardPending?.promise===promise)awardPending=null;}
  }
  return {
    close:async()=>{await catalog.close();await client.close();},ping:()=>db.command({ping:1}),demo:sha=>demos.findOne({_id:sha}),
    async save(manifest){
      // Attribution is immutable after the first import, including unknown
      // legacy attribution. Re-parsing may update statistics but not provenance.
      const query={_id:manifest.demo.sha256};
      if(manifest.source)query.$or=[{source:null},{'source.id':manifest.source.id}];
      const {generation,count}=await catalog.prepare(manifest.matches);
      let previous;
      try{
        previous=await demos.findOneAndUpdate(query,[{$replaceWith:{$mergeObjects:[{$literal:{...manifest,_id:manifest.demo.sha256,importedAt:new Date(),[catalog.pointer]:generation,[catalog.countField]:count}},{source:{$cond:[{$eq:[{$type:'$demo'},'missing']},{$literal:manifest.source||null},{$ifNull:['$source',null]}]}}]}}],{upsert:true,projection:{[catalog.pointer]:1},returnDocument:'before',writeConcern:{w:1,j:true}});
      }catch(e){if(e.code===11000){await catalog.discard(generation);throw Object.assign(new Error('Demo belongs to another source'),{status:409});}throw e;}
      awardRevision++;awardCache=null;chartCache.clear();homeCache.clear();readCache.clear();
      await catalog.discard(previous?.[catalog.pointer]);
    },
    async home(query){
      const now=new Date(),filter=filters(query,now);
      return homeCache.get(JSON.stringify(filter),async()=>{
        const latestFields={_id:0,id:1,map:1,startedAt:1,durationSeconds:1,recordedSeconds:1,status:1,winnerIndex:1,overtime:1,overtimeKind:1,modes:1,
          'participants.name':1,'participants.profile':1,'participants.isBot':1,'participants.score':1,'participants.skill':1,'participants.style':1,'participants.skillVariable':1,'participants.styleVariable':1};
        const order={$sort:{startedAt:-1,id:1}};
        const indexed=await catalog.available();
        const [counts,latest]=await Promise.all([analytics(homeProjection,filter),
          indexed?catalog.rows.aggregate([{$match:filter},order,...catalog.visible,{$limit:1},{$project:latestFields}]).toArray()
            :demos.aggregate([...base(latestFields,filter),{$match:filter},order,{$limit:1},{$project:latestFields}]).toArray()]);
        return {...buildHome(counts,now),latest:latest[0]||null};
      });
    },
    async chart(type,query){return (await chartData(type,query)).value;},
    async chartMatches(type,query){
      if(!chartTypes.includes(type)||type==='items')throw Object.assign(new Error('Unsupported chart selection'),{status:400});
      const {rows}=await chartData(type,query),ids=new Set(chartSelection(rows,type,query)),page=Math.max(1,Math.min(10000,Math.floor(Number(query.chartPage)||1))),limit=20;
      const ordered=rows.filter(m=>ids.has(m.id)).sort((a,b)=>{
        const x=a.startedAt??'',y=b.startedAt??'';
        return x!==y?(x>y?-1:1):(a.id<b.id?-1:a.id>b.id?1:0);
      });
      const selected=ordered.slice((page-1)*limit,page*limit).map(m=>m.id),filter={id:{ $in:selected }};
      const items=query.shape==='card'
        ?await analytics(listFields,filter)
        :await demos.aggregate([...base(null,filter),{$match:filter},{$project:{events:0,stateHistory:0,scoreHistory:0,recordedSettings:0,gameplay:0}}]).toArray();
      const byId=new Map(items.map(m=>[m.id,m]));
      return {items:selected.map(id=>byId.get(id)).filter(Boolean),total:ids.size,page,pages:Math.ceil(ids.size/limit)};
    },
    async achievements(){return publicAchievements(await awardIndex());},
    async pickupAverages(query){
      const isBot=query.audience==='bot';
      const filter={...filters(query),status:'completed',durationSeconds:{$gte:300}};
      return readCache.get(JSON.stringify(['pickup-averages',filter,isBot]),async()=>{
        const projection={id:1,status:1,durationSeconds:1,statsComplete:1,'participants.name':1,'participants.profile':1,
          'participants.isBot':1,'participants.stats.pickups':1,'participants.stats.format':1};
        const rows=await analytics(projection,filter);
        // The catalog already holds official final stats. Only look up the
        // supplemental fields for qualifying duels identified by the two sparse indexes.
        const repaired=demos.find({'matches.status':'completed',$or:[{'matches.participants.recoveredPickupTable.format':{$exists:true}},
          {'matches.participants.observedPickups.name':{$exists:true}}]},
          {projection:{_id:0,'matches.id':1,'matches.participants.name':1,'matches.participants.recoveredPickupTable':1,'matches.participants.observedPickups':1}});
        const byId=new Map(rows.map(m=>[m.id,m]));
        for await(const doc of repaired)for(const m of doc.matches){
          const row=byId.get(m.id);if(!row)continue;
          for(const p of m.participants)if(p.recoveredPickupTable||p.observedPickups){
            const target=row.participants.find(x=>x.name===p.name);
            if(target){target.recoveredPickupTable=p.recoveredPickupTable;target.observedPickups=p.observedPickups;}
          }
        }
        return pickupAverages(rows,isBot);
      });
    },
    async achievement(id,query){return achievementDetail(await awardIndex(),id,query);},
    async victims(query){
      const filter=filters(query);
      return readCache.get(JSON.stringify(['victims',filter]),async()=>{
        const rows=await analytics(listFields,filter);
        return buildBotVictims(rows);
      });
    },
    async dynamics(query){
      // This view always includes all skills and technical results. Unrelated
      // rating-tab filters in a shared URL cannot silently remove forfeits.
      const allowed=['period','from','to','q','map','bot','style','modVersion'];
      const selected=Object.fromEntries(allowed.filter(k=>query[k]).map(k=>[k,query[k]]));
      const now=new Date(),range={...selected,...periodBounds(selected.period,now)};
      const filter=filters(selected,now),projection={startedAt:1,status:1,winnerIndex:1,ratingExcluded:1,'participants.isBot':1};
      return readCache.get(chartCacheKey('dynamics',range),async()=>{
        const rows=await analytics(projection,filter);
        return buildDynamics(rows,range,now);
      });
    },
    async match(id){const m=(await demos.aggregate([...base(null,{id}),{$match:{id}},{$limit:1}]).toArray())[0];return m?{...m,rating:ratingDetails(m)}:null;},
    async list(query){
      const page=Math.max(1,Math.min(10000,Math.floor(Number(query.page)||1))),limit=20;
      const compact=query.shape==='card',filter=filters(query),sort=matchSortStages(query);
      const readPage=async()=>{
        const options={collation:listCollation};
        const order=!query.sort_matches||query.sort_matches==='date'
          ?[{$sort:query.dir_matches==='asc'?{...dateOrder,startedAt:1}:dateOrder}]:sort;
        const [items,total]=await Promise.all([
          catalog.rows.aggregate([{$match:filter},...order,...catalog.visible,{$skip:(page-1)*limit},{$limit:limit},{$project:listFields}],options).toArray(),
          readCache.get(JSON.stringify(['count',filter]),async()=>{
            if(!Object.keys(filter).length)return catalog.total();
            return (await catalog.scan(filter,{id:1},options)).length;
          })
        ]);
        return {items:items.map(card),total,page,pages:Math.ceil(total/limit)};
      };
      if(await catalog.available()){
        const revision=awardRevision;
        const selected=await readCache.get(JSON.stringify(['cards',filter,sort,page]),readPage);
        if(compact||!selected.items.length)return selected;
        const ids={id:{$in:selected.items.map(m=>m.id)}};
        const details=await demos.aggregate([...base(null,ids),{$match:ids},{$project:{events:0,stateHistory:0,scoreHistory:0,recordedSettings:0,gameplay:0}}]).toArray();
        const byId=new Map(details.map(m=>[m.id,m]));
        if(revision===awardRevision&&byId.size===selected.items.length)return {...selected,items:selected.items.map(({id})=>{
          const m=byId.get(id);return {...m,rating:ratingDetails(m)};
        })};
      }
      const projection=compact?listFields:{events:0,stateHistory:0,scoreHistory:0,recordedSettings:0,gameplay:0};
      const [r]=await demos.aggregate([...base(compact?listFields:null,filter),{$match:filter},{$project:projection},
        {$facet:{total:[{$count:'n'}],items:[...sort,{$skip:(page-1)*limit},{$limit:limit},{$unset:['sortValue','sortTie','sortMissing']}]}}],
        {collation:{locale:'en',numericOrdering:true,strength:2}}).toArray();
      const total=r.total[0]?.n||0;
      const items=compact?r.items.map(card):r.items.map(m=>({...m,rating:ratingDetails(m)}));
      return {items,total,page,pages:Math.ceil(total/limit)};

    },
    async facets(){return readCache.get('facets',async()=>{
      const projection=Object.fromEntries(Object.keys(facetFields).map(k=>['matches.'+k,1]));
      const rows=await catalog.available()?await catalog.scan({},facetFields):await demos.aggregate([{$project:projection},{$unwind:'$matches'},{$replaceRoot:{newRoot:'$matches'}}]).toArray();
      const values=fn=>[...new Set(rows.flatMap(fn).filter(x=>x!==null&&x!==undefined))].sort();
      return {maps:values(x=>[x.map]),versions:values(x=>[x.modVersion]),bots:values(x=>x.participants.filter(p=>p.isBot).map(p=>p.profile)),styles:values(x=>x.participants.filter(p=>p.isBot).flatMap(p=>[p.style,...(p.styleTimeline||[]).map(x=>x.value)])),skills:values(x=>x.participants.filter(p=>p.isBot).flatMap(p=>[p.skill,...(p.skillTimeline||[]).map(x=>x.value)]))};
    });},
    async summary(query){
      const training=query.shape==='training';
      const filter=filters(training?{...query,status:'completed'}:query);
      if(training)filter['modes.training.initial']=true;
      const summary=await readCache.get(JSON.stringify(['summary',training,filter]),async()=>{
        const rows=await analytics(summaryFields,filter);
        return aggregateMatches(training?rows.filter(m=>trainingSkill(m)!==null):rows);
      });
      if(!['human','bot'].includes(query.audience))return summary;
      const audience=players=>players.filter(p=>p.isBot===(query.audience==='bot'));
      const players=audience(summary.players);
      if(query.shape==='directory')return {matches:summary.matches,players};
      const focus=query.focus;
      return {...summary,players:focus?players.map(p=>p.name===focus?p:{
        name:p.name,isBot:p.isBot,points:p.points,performance:p.performance,wins:p.wins,matches:p.matches,
        normalWins:p.normalWins,ratedMatches:p.ratedMatches
      }):players,byMap:summary.byMap.map(m=>({...m,players:audience(m.players).filter(p=>!focus||p.name===focus)}))};
    }
  };
}
