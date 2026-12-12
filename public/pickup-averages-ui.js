import {pickupCategory} from './match-items.js';
import {renderTable} from './tables.js';

const groups=[
  ['armor','Броня','Armor'],['health','Здоровье','Health'],['weapons','Оружие','Weapons'],
  ['ammo','Боеприпасы','Ammo'],['equipment','Усиления','Power-ups'],['other','Прочее','Other']
];
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function pickupAveragesPage(data,{lang,params,link,item}){
  const ru=lang==='ru',bot=params.get('pickupAudience')==='bot',table='pickup_averages';
  const title=ru?'Подборы за матч':'Pickups per match';
  const fmt=new Intl.NumberFormat(lang,{maximumFractionDigits:2});
  const nav=(label,choices)=>`<nav class="pickup-choices" aria-label="${esc(label)}">${choices.map(([text,extra,active])=>
    `<a data-view="pickups" ${link({view:'pickups',...extra})} aria-current="${active?'page':'false'}">${esc(text)}</a>`).join('')}</nav>`;
  const audiences=nav(ru?'Участники':'Participants',[[ru?'Люди':'Humans',{pickupAudience:'human'},!bot],[ru?'Боты':'Bots',{pickupAudience:'bot'},bot]]);
  const available=groups.filter(([key])=>data.columns.some(n=>pickupCategory(n)===key));
  const group=available.find(([key])=>key===params.get('pickupGroup'))?.[0]||available[0]?.[0];
  const choices=nav(ru?'Группы предметов':'Item groups',available.map(([key,r,e])=>[ru?r:e,{pickupGroup:key},key===group]));
  const info=ru?'Завершённые матчи от 5:00, включая овертайм. Под средним указано число матчей в расчёте. Знак ≥ означает «не менее»: часть подборов известна только по сообщениям на экране. Прочерк — нет данных.':
    'Completed matches of at least 5:00, including overtime. Each average shows its sample size. ≥ means at least: some pickups are known only from on-screen messages. A dash means no data.';
  function average(key,label,read,games){
    return {key,label,value:read,render:r=>read(r)==null?'—':`<strong>${r.hud?'≥ ':''}${fmt.format(r.hud?Math.floor(read(r)*100)/100:read(r))}</strong><small class="pickup-sample">${ru?'матчей':'games'}: ${fmt.format(games(r))}</small>`};
  }
  const columns=[{key:'name',label:bot?(ru?'Бот':'Bot'):(ru?'Игрок':'Player'),text:true,value:r=>r.name,
    render:r=>`<a ${link({view:bot?'bots':'players',profile:r.name,kind:bot?'bot':'human',match:null})}>${esc(r.name)}</a>`},
    {key:'matches',label:ru?'Матчей':'Matches',value:r=>r.matches},
    average('items',ru?'Предметов без оружия':'Non-weapon items',r=>r.itemAverage,r=>r.totalGames),
    average('weapons',ru?'Всего оружия':'All weapons',r=>r.weaponAverage,r=>r.totalGames)];
  for(const name of data.columns.filter(n=>pickupCategory(n)===group)){
    columns.push(average('item_'+encodeURIComponent(name),item(name),r=>r.counts[name]?.average,r=>r.counts[name]?.games));
  }
  const body=data.rows.length?renderTable(table,columns,data.rows,{lang,params,defaultKey:'matches'}):
    `<p class="empty">${ru?'Нет завершённых матчей от пяти минут по этим фильтрам.':'No completed matches of five minutes or longer match these filters.'}</p>`;
  return `<section class="pickup-averages"><h2>${title}</h2>${audiences}<p class="sub">${info}</p>${available.length?choices:''}${body}</section>`;
}
