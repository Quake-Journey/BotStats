// Purpose-built 24-unit pictograms. Each badge is self-contained and has no external font.
import {mkdir,writeFile} from 'node:fs/promises';
import {TRAINING_DEFINITIONS} from '../src/training-definitions.js';

const human={
  games:'M3 9v6m3-9v12m12-12v12m3-9v6M6 12h12',
  seconds:'M12 5a8 8 0 1 0 8 8a8 8 0 0 0-8-8M9 2h6m-3 7v4l4 2m1-9 2-2',
  days:'M4 5h16v15H4zM8 3v4m8-4v4M4 10h16m-12 5 3 2 5-4',
  maps:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15',
  rivals:'M3 10V6l5-3 4 3v4l-4 3zM2 20v-3l6-2 5 2v3M16 4l4 2v5l-4 2m1 3 5 2v2',
  levels:'M3 19v-5h5V9h5V4h7M8 19h12v-8m-4 4 4-4 3 4',
  long:'M5 2h14M5 22h14M7 2v5l10 10v5M17 2v5L7 17v5M8 18h8',
  wins:'M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v3l4 3m10-6h4v3l-4 3m-5 5v4m-5 1h10',
  longwins:'M3 5l5 8h8l5-8h-6l-3 4-3-4zM12 13a4 4 0 1 0 .1 0',
  overtime:'M20 9a9 9 0 1 0 0 7M15 5l6 5V3M12 7v6l-4 2',
  otwins:'M19 11a8 8 0 1 1-10-8m8-1v7m-4-4h8M8 13l3 3 5-6',
  byone:'M5 6l7-4v19M5 21h14M18 7h5m-2.5-2.5v5',
  close:'M12 2v19M7 21h10M3 7l18-3M5 7l-4 8q4 4 8 0zM19 5l-4 8q4 4 8 0z',
  big:'M4 19l8-6 8 6M4 12l8-6 8 6M4 5l8-4 8 4',
  shutout:'M4 11h16v10H4zM7 11V8a5 5 0 1 1 10 0v3M12 15v2',
  tough:'M3 18a10 10 0 1 1 18 0M12 15l6-8M6 12l-2-1M12 7V4M5 20h14',
  sprint:'M11 5h6l-3 6 6 1-9 9m3-10-4 4H4m-2-5h6M18 3a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  clean:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-6',
  highscore:'M3 8h17l-5-5m6 13H4l5 5',
  'win:q2dm1':'M2 18h20M4 17V6h6v6h6V4h5v13M7 21h10',
  'win:ztn2dm3':'M3 5l9-3 9 3-9 4zM6 9v5q6 4 12 0V9m3-4v10M8 20h8',
  'win:q2duel5':'M5 9l2-6h12l2 6-9 12L2 9l5-6M3 9h18M8 9l4 12 4-12-4-6-4 6',
  'win:q2duel1':'M5 21V3l14 3-4 4 4 4-14-2M2 21h8',
  kills:'M5 14a9 9 0 1 1 14 0l-2 2v5H7v-5zM8 10l2 2m6-2-2 2m-4 6v3m4-3v3',
  damage:'M11 2l2 7 8-3-4 6 5 5-8-1-2 6-3-6-7 2 5-6-4-6 6 3z',
  fifteen:'M3 4l2 16M8 4l2 16M13 4l2 16M18 4l2 16M2 17 22 7',
  four:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  three:'M12 21V4m-4 4 4-5 4 5M3 5v7l9 5 9-5V5',
  rail:'M3 21 21 3M2 15 15 2m-5 20L22 10',
  rocket:'M7 12Q12 2 21 3q0 9-9 14zM8 10 4 9l-2 5 5-1m7 3 1 4-5 2 1-5m-4 0-4 4m12-13 1 1',
  chain:'M12 8a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7M6 19a4 4 0 1 0 0-8a4 4 0 1 0 0 8M18 19a4 4 0 1 0 0-8a4 4 0 1 0 0 8',
  ssg:'M3 6h6v14H3zM15 6h6v14h-6zM2 17h8m4 0h8M6 2v1m12-1v1',
  hyper:'M13 1 4 14h7l-1 9 10-14h-8z',
  mg:'M2 5h14l4 3-4 3H2zM2 15h10l4 3-4 3H2zM6 5v6M6 15v6',
  gl:'M10 6a8 8 0 1 0 .1 0M10 6l1-4 6 1 4 6M14 7l4-3M8 10l-2 3',
  sg:'M5 14l9-10 6 6-9 10zM7 12l6 6m5-15 3-1M3 20l4 2m-5-7 1 1',
  blaster:'M16 3 8 10v4h5l8-8zM4 13l-2 7 8-2M6 8 3 9M15 17l-3 5',
  precise:'M12 4a8 8 0 1 0 .1 0M12 1v6m0 10v6M1 12h6m10 0h6M12 12h.1',
  pair:'M4 4l16 16M4 20 20 4M3 9V3h6m6 0h6v6M4 16l4 4m8 0 4-4',
  mega:'M3 19V5l9 9 9-9v14M9 19h6',
  red:'M5 3l4-1q3 7 6 0l4 1 3 7-4 2v9H6v-9l-4-2zM9 12l3 3 3-3',
  shards:'M4 6l9-4-4 12zM12 16l9-12v11zM4 16l4 5 8-1',
  yellow:'M3 5l9-3 9 3-2 11-7 6-7-6zM5 8l7 5 7-5',
  adrenaline:'M2 13h5l3-10 4 18 3-8h5',
  packs:'M4 10q0-5 5-5h6q5 0 5 5v11H4zM9 5V2h6v3M8 18v-6h8v6M10 8h4',
  wardrobe:'M3 9l9-6 9 6-9 5zM3 13l9 5 9-5M4 18l8 4 8-4',
  health:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  ammo:'M3 19V8l2-4 2 4v11m3 0V8l2-4 2 4v11m3 0V8l2-4 2 4v11M2 20h20',
  control:'M2 7l5 4 5-8 5 8 5-4-3 10H5zM6 21h12',
  kit:'M2 7h20v13H2zM8 6V3h8v3M2 12h20m-15-2v5m10-5v5'
};
const bot={
  games:'M3 7h18v13H3zM12 7V2m-2 0h4M7 12h2m6 0h2m-8 4h6',
  seconds:'M5 5h14v14H5zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M12 9v4h3',
  rivals:'M12 2l4 5-4 5-4-5zM3 15l4-5 4 5-4 5zM13 15l4-5 4 5-4 5z',
  days:'M4 4h16v17H4zM9 2h6v5H9zM8 11h8m-8 5h5',
  wins:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  byone:'M4 5h16v14H4zM9 10l3-3v9m-3 0h6',
  otwins:'M6 3h12l2 5-8 6-8-6zM12 14v8m-5-4h10M12 6v3l2 1',
  clean:'M8 2h8v4l4 2 3 4-3 4-4 2v4H8v-4l-4-2-3-4 3-4 4-2zM12 9a3 3 0 1 0 .1 0',
  shutout:'M3 4h18v16H3zM7 4v16m5-16v16m5-16v16M3 11h18',
  big:'M4 21l8-10 8 10M5 11l7-9 7 9',
  rail:'M2 12Q12-2 22 12 12 26 2 12zM12 8a4 4 0 1 0 .1 0M12 2v2m0 16v2',
  chain:'M12 12Q5 3 14 2q6 1-2 10 9-7 10 2-1 6-10-2 7 9-2 10-6-1 2-10-9 7-10-2 1-6 10 2z',
  rocket:'M9 16V7l3-5 3 5v9zM9 10l-5 6v4l5-4m6-6 5 6v4l-5-4M12 19v3',
  ssg:'M5 6a5 5 0 1 0 .1 0M19 6a5 5 0 1 0 .1 0M6 3h12M6 19h12',
  three:'M9 3h6v6H9zM2 15h6v6H2zM16 15h6v6h-6zM12 9v3m-7 3v-3h14v3',
  bigdamage:'M3 20h18M5 16v-6m5 6V4m5 12V8m5 8V2',
  packs:'M3 6l9-4 9 4v12l-9 4-9-4zM3 6l9 5 9-5m-9 5v11M8 4l9 5',
  mega:'M2 6h18v12H2zM22 10v4M6 10v4m5-4v4m5-4v4',
  yellow:'M3 17V9l4-5h10l4 5v8l-5 4H8zM3 10l5 4h8l5-4M10 18h4',
  low:'M12 12V2a10 10 0 0 1 10 10zM7 5a9 9 0 1 0 12 12M4 13v2m4 2v2'
};
const palettes=[['#b4ffeb','#27c6a6'],['#ffe8a6','#f5a12b'],['#b3edff','#419afa'],['#ffbcca','#ff5e76'],['#dfcaff','#b483ff'],['#ffe4b2','#ff8045']];
const dir=new URL('../public/achievements/training/',import.meta.url);
await mkdir(dir,{recursive:true});
for(const [i,d] of TRAINING_DEFINITIONS.entries()){
  const isBot=d.audience==='bot',metric=d.metric.slice(9).toLowerCase();
  const path=(isBot?bot:human)[metric];
  if(!path)throw Error(d.id);
  const [a,b]=palettes[({red:3,yellow:1,health:3,rail:2,mega:0})[metric]??i%palettes.length];
  const frame=isBot?'M48 4 86 26V70L48 92 10 70V26Z':'M48 5A43 43 0 1 1 47.99 5Z';
  const ticks=isBot?'M25 25 43 15M53 15 71 25M25 71 43 81M53 81 71 71':'M22 24A36 36 0 0 1 74 24M22 72A36 36 0 0 0 74 72';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
<defs><linearGradient id="t" x2=".3" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><radialGradient id="bg"><stop stop-color="${b}" stop-opacity=".24"/><stop offset="1" stop-color="#08101c" stop-opacity=".2"/></radialGradient></defs>
<path d="${frame}" fill="#101825" stroke="url(#t)" stroke-width="4" stroke-linejoin="round"/>
<path d="${frame}" fill="url(#bg)"/><path d="${ticks}" fill="none" stroke="${a}" stroke-width="2" opacity=".42"/>
<g transform="translate(18 18) scale(2.5)" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.15"><path transform="translate(0 1)" d="${path}" stroke="#080f19"/><path d="${path}" stroke="url(#t)"/></g></svg>\n`;
  await writeFile(new URL(d.id+'.svg',dir),svg);
}
