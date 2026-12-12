import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {pickSources,recoverable} from '../lib/refresh-policy.mjs';

const root=resolve(import.meta.dirname,'..'),dataDir=resolve(process.env.JOB_MAP_DATA_DIR||resolve(root,'data'));
const readStore=async()=>JSON.parse(await readFile(resolve(dataDir,'jobs-v7.json'),'utf8'));
const store=await readStore();
const requested=process.argv.find(value=>value.startsWith('--sources='))?.slice(10);
const automated=process.argv.includes('--workflow');
const scheduled=automated&&process.env.GITHUB_EVENT_NAME==='schedule';
const {sources,paused,allPaused}=pickSources(store.providers,{
  selection:requested??(automated&&process.env.SOURCE_CHOICE||'all'),scheduled,
  retryPaused:!scheduled&&(requested!==undefined||automated&&process.env.RETRY_PAUSED==='true')
});
const allowPaused=automated||process.argv.includes('--allow-paused');
const warning=process.env.GITHUB_ACTIONS==='true'?'::warning::':'';
function collect(ids){
  return new Promise((done,fail)=>{
    const child=spawn(process.execPath,['server.mjs','--collect-only','--sources='+ids.join(',')],{cwd:root,env:process.env,stdio:'inherit',windowsHide:true});
    child.once('error',fail);
    child.once('exit',code=>done(code??1));
  });
}
if(paused.length)console.error(warning+'접속 확인 대기 중인 사이트는 기존 자료를 유지합니다: '+paused.join(', '));
if(allPaused){
  console.error('선택한 모든 사이트가 접속 확인 대기 중입니다. 기존 자료를 유지합니다.');
  process.exitCode=1;
}else if(!sources.length){
  console.log('모든 사이트를 최근 6시간 안에 조회했습니다.');
}else{
  let code=await collect(sources);
  const first=await readStore();
  const retry=recoverable(first.providers,sources);
  if(automated&&retry.length){
    console.log('연결 시간 초과 등 일시 오류로 60초 후 한 번 더 확인합니다: '+retry.join(', '));
    await wait(60000);
    const retryCode=await collect(retry);
    const otherFailure=sources.some(id=>!retry.includes(id)&&first.providers[id].error);
    code=retryCode||Number(otherFailure);
  }
  process.exitCode=code||(paused.length&&!allowPaused?1:0);
}
