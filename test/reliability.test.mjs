import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {jobLink,parseWork24Detail} from '../lib/providers.mjs';
import {verifiedJobs} from '../lib/quality.mjs';
import {historyRows,archivedJobs,emptyHistory} from '../lib/history.mjs';

const root=resolve(import.meta.dirname,'..');
const key='work24:VALIDATION:KTEST001';
const old={...jobLink('https://www.work24.go.kr/wk/a/b/1500/empDetailAuthView.do?wantedAuthNo=KTESTOLD'),company:'기존 회사',title:'기존 공고',regions:['홍성군'],sites:[],expiresAt:null};
async function run(t,mode,{jobs=[old],details={},source='work24',args=['server.mjs','--collect-only','--sources=work24']}={}){
  const dir=await mkdtemp(resolve(root,'test-run-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const providers={work24:{collectionComplete:true,detailsVerified:1,detailsTotal:1},saramin:{pausedForAccess:mode==='paused'},jobkorea:{pausedForAccess:!source.includes('jobkorea')}};
  await writeFile(resolve(dir,'jobs-v7.json'),JSON.stringify({jobs,providers}));
  await writeFile(resolve(dir,'details-v7.json'),JSON.stringify(details));
  const child=spawn(process.execPath,args,{cwd:root,windowsHide:true,env:{...process.env,SOURCE_CHOICE:source,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_STEP_SUMMARY:resolve(dir,'summary.md'),GITHUB_OUTPUT:resolve(dir,'output'),JOB_MAP_DATA_DIR:dir,NODE_OPTIONS:'--import ./test/fixtures/reliability-fetch.mjs',FIXTURE:mode}});
  let err='';
  child.stdout.resume();
  child.stderr.on('data',c=>err+=c);
  const code=await new Promise((done,fail)=>{child.on('close',done);child.on('error',fail);});
  const read=name=>readFile(resolve(dir,name),'utf8');
  const stored=JSON.parse(await read('jobs-v7.json'));
  return {...stored,code,err,details:JSON.parse(await read('details-v7.json')),hits:await read('hits.txt'),read};
}
test('고용24가 마감을 알린 잡코리아 제휴 공고는 재확인 경고 없이 모집 중 목록에서 빠진다',async t=>{
  const {code,providers,details,jobs}=await run(t,'closedOrigin',{jobs:[],source:'jobkorea',args:['server.mjs','--collect-only','--sources=jobkorea']});
  assert.equal(code,0);
  assert.equal(jobs.length,1);
  const detail=details['jobkorea:WN:1234567'];
  assert.equal(detail.originId,key);
  assert.equal(detail.closed,true);
  assert.deepEqual(providers.jobkorea.affiliateFailures,[]);
  assert.equal(verifiedJobs(jobs,details).length,0);
});
test('고용24의 점검 알림과 정상 공고 안의 예시 문구는 마감으로 보지 않는다',()=>{
  const closed=html=>parseWork24Detail(html,['홍성군']).closed;
  assert.equal(closed("<script>var msgStr = '서비스 점검 중입니다.'; alert(msgStr);</script>"),false);
  assert.equal(closed("<dt>근무예정지</dt><dd><p>충남 홍성군</p></dd><script>function warn(){var msgStr = '마감된 채용정보입니다.'; alert(msgStr);}</script>"),false);
  assert.equal(closed("<script>var msgStr = '마감된 채용정보입니다.';</script>"),false);
});
test('접수시간 경과는 마감이며 비공개 원문은 별도 사유로 보관한다',()=>{
  const notice=message=>parseWork24Detail(`<script>var msgStr = '${message}'; alert(msgStr);</script>`,['홍성군']);
  assert.equal(notice('접수마감시간이 지난 채용공고입니다.').closed,true);
  const hidden=notice('비공개로 설정된 정보입니다.');
  assert.equal(hidden.closed,false);
  assert.equal(hidden.notPublic,true);
  const details={[old.id]:hidden};
  assert.equal(verifiedJobs([old],details).length,0);
  const rows=historyRows([old],details);
  assert.equal(rows[0].closure,'private');
  assert.equal(archivedJobs(emptyHistory(rows),[])[0].archiveReason,'원문 비공개 · 마감 여부 미확인');
  assert.equal(verifiedJobs([old],{[old.id]:{closed:false}}).length,1);
});
test('제휴 원문이 3번 연속 404여도 자체 상세와 뒤의 공고를 저장한다',async t=>{
  const {providers,code,hits,details}=await run(t,'three404');
  assert.equal((hits.match(/empDetailAuthView/g)||[]).length,4);
  assert.equal(code,0);
  assert.equal(details[key].address,'충남 홍성군 홍성읍 충서로 123');
  assert.match(details[key].affiliateError,/사람인.*404/);
  assert.equal(providers.work24.affiliateFailures.length,3);
  assert.equal(providers.work24.detailsVerified,4);
});
test('대기 사이트는 제휴 원문 요청에서도 제외한다',async t=>{
  const {providers,code,hits}=await run(t,'paused',{args:['scripts/refresh.mjs','--allow-paused']});
  assert.doesNotMatch(hits,/saramin/);
  assert.equal(providers.saramin.pausedForAccess,true);
  assert.equal(code,0);
});
test('제휴처가 접속 확인을 요구하면 실제 접속한 사이트만 대기한다',async t=>{
  const {providers,details}=await run(t,'challenge');
  assert.equal(providers.saramin.pausedForAccess,true);
  assert.equal(providers.work24.pausedForAccess,false);
  assert.ok(details[key].address);
});
test('점검 화면의 스크립트 문구가 기존 목록을 지우지 않는다',async t=>{
  const {code,jobs}=await run(t,'zero');
  assert.equal(code,1);
  assert.deepEqual(jobs,[old]);
});
test('상세 점검 화면은 기존 검증 시각과 좌표를 보존한다',async t=>{
  const saved={checkedAt:'2026-01-01T00:00:00Z',factsVersion:5,address:'충남 홍성군 홍성읍 충서로 123',sites:[{lat:36.58,lng:126.66,address:'충남 홍성군 홍성읍 충서로 123'}]};
  const {code,details}=await run(t,'empty',{details:{[key]:saved}});
  assert.equal(code,1);
  assert.equal(details[key].checkedAt,saved.checkedAt);
  assert.deepEqual(details[key].sites,saved.sites);
  assert.ok(details[key].verificationError);
});
test('목록 급감은 실제 이전 공고를 전부 보존하고 배포를 차단한다',async t=>{
  const previous=Array.from({length:30},(_,i)=>({...old,id:old.id+i}));
  const {jobs,code,providers}=await run(t,'valid',{jobs:previous});
  assert.equal(code,1);
  assert.equal(jobs.length,30);
  assert.equal(providers.work24.unsafeSnapshot,true);
});
test('고용24의 HTTP 200 점검 이미지를 목록으로 저장하지 않는다',async t=>{
  const {jobs,code,providers}=await run(t,'png');
  assert.equal(code,1);
  assert.deepEqual(jobs,[old]);
  assert.match(providers.work24.error,/점검/);
  assert.equal(providers.work24.pausedForAccess,false);
});
test('공고 하나의 404는 경고로 요약하고 다른 상세는 계속 수집한다',async t=>{
  const {providers,read,code}=await run(t,'partial',{args:['scripts/refresh.mjs','--workflow']});
  assert.equal(code,0);
  assert.equal(providers.work24.detailsVerified,3);
  assert.deepEqual(providers.work24.failedDetails,[key]);
  assert.match(await read('summary.md'),/경고[\s\S]*KTEST001[\s\S]*404/);
  assert.match(await read('output'),/publish=true/);
});
test('연속 실패 중단 시 이번 시도의 실패 3개와 미시도 1개를 기록한다',async t=>{
  const {providers,read,code}=await run(t,'stop',{args:['scripts/refresh.mjs','--workflow']});
  assert.equal(code,1);
  assert.equal(providers.work24.failedDetails.length,3);
  assert.equal(providers.work24.attempt.remaining,1);
  assert.equal(providers.work24.detailsVerified,0);
  assert.match(await read('summary.md'),/KTEST003/);
});
test('학력과 제목 변경은 24시간 전에도 다시 확인하고 같은 목록은 재사용한다',async t=>{
  const row={...old,id:key,title:'공고1',location:'충남 홍성군',address:'충남 홍성군',company:'검증 회사',deadlineLabel:'마감일 원문 확인'};
  const details={[key]:{checkedAt:new Date().toISOString(),factsVersion:5,education:'대졸'}};
  const changed=await run(t,'valid',{jobs:[{...row,education:'대졸',title:'이전 공고'}],details});
  assert.match(changed.hits,/empDetailAuthView/);
  assert.equal(changed.details[key].education,'고졸');
  const same=await run(t,'valid',{jobs:[row],details});
  assert.doesNotMatch(same.hits,/empDetailAuthView/);
});
test('동일 제휴처 404 시 기존 급여와 검증한 좌표의 시각을 유지한다',async t=>{
  const checkedAt='2026-01-01T01:00:00Z';
  const prior={originId:'saramin:59172001',checkedAt,factsVersion:5,salary:'월급 300만원',address:'충남 홍성군 홍성읍 충서로 123',sites:[{address:'충남 홍성군 홍성읍 충서로 123',lat:36.58,lng:126.66,confirmedAt:checkedAt}]};
  const {details}=await run(t,'one404',{details:{[key]:prior}});
  assert.equal(details[key].salary,prior.salary);
  assert.equal(details[key].checkedAt,prior.checkedAt);
  assert.deepEqual(details[key].sites,prior.sites);
  assert.equal(details[key].education,'고졸');
});
test('중단된 실행에서 아직 확인하지 못한 변경 공고를 다음 실행으로 넘긴다',async t=>{
  const jobs=Array.from({length:4},(_,i)=>({...old,id:'work24:VALIDATION:KTEST00'+(i+1),title:'변경 전'}));
  const details=Object.fromEntries(jobs.map(j=>[j.id,{factsVersion:5,checkedAt:new Date().toISOString()}]));
  const result=await run(t,'stop',{jobs,details});
  assert.ok(result.providers.work24.pendingChanges.includes(jobs[3].id));
});
test('새 제휴 접속 대기는 선택한 사이트의 상태와 별개로 요약하고 저장한다',async t=>{
  const {read,code}=await run(t,'challenge',{args:['scripts/refresh.mjs','--workflow']});
  assert.equal(code,1);
  assert.match(await read('summary.md'),/새 접속 확인 대기 · 사람인/);
  assert.match(await read('output'),/publish=true/);
});
test('급감과 제휴 접속 확인이 겹쳐도 기존 공고와 새 대기 정보만 남긴다',async t=>{
  const jobs=Array.from({length:30},(_,i)=>({...old,id:'jobkorea:'+i,portal:'jobkorea'}));
  const {providers,read,code,jobs:kept}=await run(t,'mixed',{jobs,source:'work24,jobkorea',args:['scripts/refresh.mjs','--workflow']});
  assert.equal(code,1);
  assert.deepEqual(kept,jobs);
  assert.equal(providers.saramin.pausedForAccess,true);
  assert.match(await read('output'),/publish=false\npauses_only=true/);
});
test('알바몬의 접속 확인은 잡코리아의 다음 수집을 막지 않는다',async t=>{
  const result=await run(t,'albamon',{source:'jobkorea',args:['scripts/refresh.mjs','--workflow']});
  assert.equal(result.providers.jobkorea.pausedForAccess,false);
  assert.equal(result.affiliateAccess.pausedForAccess,true);
  assert.match(await result.read('summary.md'),/새 접속 확인 대기 · 알바몬/);
});
test('새 제휴 링크가 실패해도 동일한 주소의 기존 좌표를 보존한다',async t=>{
  const address='충남 홍성군 홍성읍 충서로 123';
  const prior={address,sites:[{address,lat:36.58,lng:126.66}]};
  const {details}=await run(t,'one404',{details:{[key]:prior}});
  assert.deepEqual(details[key].sites,prior.sites);
  assert.equal(details[key].originId,'saramin:59172001');
});
test('제휴 오류가 발생해도 다른 지역으로 바뀐 주소에 과거 좌표를 붙이지 않는다',async t=>{
  const address='충남 홍성군 홍성읍 충서로 123';
  const prior={address,originId:'saramin:59172001',sites:[{address,lat:36.58,lng:126.66}]};
  const {details}=await run(t,'moved',{details:{[key]:prior}});
  assert.equal(details[key].address,'서울 강남구 테헤란로 1');
  assert.equal(details[key].sites.length,0);
});
test('캐시를 제외한 자체 상세 요청이 전부 실패하면 실패로 보고한다',async t=>{
  const cached={factsVersion:5,checkedAt:new Date().toISOString()};
  const details=Object.fromEntries([2,3,4].map(n=>['work24:VALIDATION:KTEST00'+n,cached]));
  const result=await run(t,'partial',{details});
  assert.equal(result.providers.work24.attempt.reused,3);
  assert.equal(result.code,1);
});
