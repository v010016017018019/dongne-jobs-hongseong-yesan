import {spawn} from 'node:child_process';
import {appendFile,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {refreshReport} from '../lib/refresh-report.mjs';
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
function collect(ids,resetAffiliates=false){
  return new Promise((done,fail)=>{
    const child=spawn(process.execPath,['server.mjs','--collect-only','--sources='+ids.join(','),...(resetAffiliates?['--retry-affiliates']:[])],{cwd:root,env:process.env,stdio:'inherit',windowsHide:true});
    child.once('error',fail);
    child.once('exit',code=>done(code??2));
  });
}
let retry=[];
if(paused.length)console.error(warning+'접속 확인 대기 중인 사이트는 기존 자료를 유지합니다: '+paused.join(', '));
if(allPaused){
  console.error('선택한 모든 사이트가 접속 확인 대기 중입니다. 기존 자료를 유지합니다.');
  process.exitCode=1;
}else if(!sources.length){
  console.log('모든 사이트를 최근 6시간 안에 조회했습니다.');
}else{
  let code=await collect(sources,automated&&!scheduled&&process.env.RETRY_PAUSED==='true');
  const first=await readStore();
  if(code>1||sources.some(id=>first.providers[id]?.lastStartedAt===store.providers[id]?.lastStartedAt||!first.providers[id]?.attempt?.finishedAt))throw new Error('수집 실행이 정상적으로 끝나지 않아 게시를 중단했습니다.');
  retry=recoverable(first.providers,sources);
  if(automated&&retry.length){
    console.log('연결 시간 초과 등 일시 오류로 60초 후 한 번 더 확인합니다: '+retry.join(', '));
    await wait(60000);
    const retryCode=await collect(retry);
    if(retryCode>1)throw new Error('재수집 실행 중 내부 오류가 발생했습니다.');
    const retryStore=await readStore();
    if(retry.some(id=>retryStore.providers[id].lastStartedAt===first.providers[id].lastStartedAt))throw new Error('재수집 실행 기록이 없습니다.');
    const otherFailure=sources.some(id=>!retry.includes(id)&&first.providers[id].error);
    code=retryCode||Number(otherFailure);
  }
  process.exitCode=code||(paused.length&&!allowPaused?1:0);
}

if(automated){
  const result=await readStore();
  const newPauses=Object.keys(result.providers).filter(id=>result.providers[id].pausedForAccess&&!store.providers[id]?.pausedForAccess);
  if(result.affiliateAccess?.pausedForAccess&&!store.affiliateAccess?.pausedForAccess)newPauses.push('albamon');
  if(newPauses.length)process.exitCode=1;
  const report=refreshReport(result,sources,paused,retry,newPauses);
  console.log(report);
  const unsafe=sources.some(id=>result.providers[id].unsafeSnapshot);
  const publish=!unsafe&&sources.length>0;
  const pausesOnly=unsafe&&newPauses.length>0;
  if(unsafe){
    process.exitCode=1;
    if(pausesOnly){
      for(const id of newPauses){
        if(id==='albamon')store.affiliateAccess=result.affiliateAccess;
        else store.providers[id]={...store.providers[id],pausedForAccess:true,collectionComplete:false,error:result.providers[id].error};
      }
      await writeFile(resolve(dataDir,'jobs-v7.json'),JSON.stringify(store,null,2));
    }
  }
  for(const id of sources){
    if(result.providers[id].warning)console.error(warning+result.providers[id].warning);
  }
  if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,report);
  if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,'publish='+publish+'\npauses_only='+pausesOnly+'\n');
}
