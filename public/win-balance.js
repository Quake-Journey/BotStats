export function winBalance(summary,lang='ru',maximum=false){
  const ru=lang==='ru',count=n=>Number.isFinite(n)&&n>=0?n:0;
  const humans=count(maximum?summary.maxHumanWins:summary.humanWins),bots=count(maximum?summary.maxBotWins:summary.botWins),total=humans+bots;
  const share=total?humans/total*100:0,rounded=Math.round(share*10)/10;
  const percent=n=>new Intl.NumberFormat(ru?'ru-RU':'en-US',{maximumFractionDigits:1}).format(n)+'%';
  const humanPercent=total?percent(rounded):'—',botPercent=total?percent(100-rounded):'—';
  const humanLabel=ru?'Люди':'Humans',botLabel=ru?'Боты':'Bots';
  const note=total?(ru?'100% — сумма побед людей и ботов, включая технические. Для выбранных фильтров.':'100% is the sum of human and bot wins, including forfeits. For the selected filters.'):(ru?'Побед пока нет.':'No wins yet.');
  const title=maximum?(ru?'На макс. скилле':'At max skill'):(ru?'Соотношение побед':'Win ratio');
  const scope=maximum?(ru?'Постоянный скилл 100 у Human-X, 250 у God-X и 200 у остальных. Без Training. Старые игры без данных о Training учтены.':'Fixed skill 100 for Human-X, 250 for God-X and 200 for other bots. No Training. Legacy games without Training data count.'):'';
  const detail=[title,scope,note].filter(Boolean).join(' ');
  const accessible=`${title}. ${humanLabel}: ${humanPercent}. ${botLabel}: ${botPercent}. ${scope} ${note}`;
  return `<div class="win-balance" data-balance="${maximum?'maximum':'all'}" role="img" aria-label="${accessible}" title="${detail}">
    <span class="win-balance-title" aria-hidden="true">${title}</span>
    <div class="win-balance-labels" aria-hidden="true"><span class="win-balance-human">${humanLabel} <b>${humanPercent}</b></span><span class="win-balance-bot">${botLabel} <b>${botPercent}</b></span></div>
    <svg class="win-balance-bar" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true" focusable="false">${total?`<rect class="win-balance-bot-fill" width="100" height="8"/><rect class="win-balance-human-fill" width="${share}" height="8"/>`:''}</svg>
  </div>`;
}
