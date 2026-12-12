import {REFRESH_INTERVAL_MS} from './freshness.mjs';
import {PORTALS} from './providers.mjs';

export function pickSources(providers,{selection='all',retryPaused=false,scheduled=false,now=Date.now()}={}){
  const ids=selection==='all'?Object.keys(PORTALS):[...new Set(selection.split(','))];
  if(ids.some(id=>!Object.hasOwn(PORTALS,id)))throw new Error('지원하지 않는 사이트');
  const paused=ids.filter(id=>providers[id]?.pausedForAccess&&!retryPaused);
  const sources=ids.filter(id=>{
    if(paused.includes(id))return false;
    const started=Date.parse(providers[id]?.lastStartedAt);
    return !scheduled||!Number.isFinite(started)||now-started>=REFRESH_INTERVAL_MS;
  });
  return {sources,paused,allPaused:paused.length===ids.length};
}

export function recoverable(providers,sources){
  return sources.filter(id=>providers[id]?.networkFailure&&!providers[id].pausedForAccess);
}
