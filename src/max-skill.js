import {modeState} from '../public/match-modes.js';
import {botDifficulty} from '../public/rating.js';

export function playedAtMaxSkill(match, difficulty) {
  const training=match.modes?.training, state=modeState(training);
  // Legacy recordings without Training data count. A known activation at any
  // point disqualifies the match, even if the opening setting was not recorded.
  if(state==='on'||state==='variable'||training?.final===true)return false;
  const bot=match.participants.find(p=>p.isBot);
  if(!bot||bot.skillVariable)return false;
  const d=difficulty??botDifficulty(match);
  return d.known&&d.averageSkill===d.maximum&&!bot.skillTimeline?.some(s=>s.value!==d.maximum);
}
