import {PORTALS} from './providers.mjs';

const safe=value=>String(value).replace(/[<>|\r\n`]/g,' ').slice(0,240);
export function refreshReport({providers},sources,paused,retry=[],newPauses=[]){
  const lines=['## 홍성·예산 공고 수집','',
    '|사이트|결과|목록|신규|상세 확인|재사용|실패|미시도|제휴 오류|',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|'];
  const issues=[];
  for(const id of sources){
    const p=providers[id],a=p.attempt;
    if(!a?.finishedAt)throw new Error(PORTALS[id]+' 수집 종료 기록 없음');
    const state=p.error?'실패':p.warning?'경고':'완료';
    const cells=[PORTALS[id],state,a.listComplete?p.detailsTotal:'이전 유지',a.listComplete?p.lastChanges.added:'-',a.checked,a.reused,p.failedDetails.length+(a.affiliateOnlyFailed||0),a.remaining,p.affiliateFailures.length];
    lines.push('|'+cells.join('|')+'|');
    if(p.error||p.warning)issues.push([PORTALS[id],a.phase,p.error,p.warning].filter(Boolean).join(' · '));
    for(const issue of a.issues)issues.push([PORTALS[id],issue.id,issue.error].join(' · '));
    for(const issue of p.affiliateFailures)issues.push([PORTALS[id],issue.id,PORTALS[issue.target]||'알바몬',issue.originId,issue.error].join(' · '));
  }
  if(sources.some(id=>providers[id].unsafeSnapshot))lines.push('','게시 중단 · 목록 급감 감지. 기존 공고는 유지하고 새 접속 확인 대기만 반영합니다.');
  if(!sources.length)lines.push('','이번 실행에서 조회할 사이트가 없습니다.');
  if(paused.length)lines.push('','접속 확인 대기 · '+paused.map(id=>PORTALS[id]).join(', '));
  if(newPauses.length)lines.push('','새 접속 확인 대기 · '+newPauses.map(id=>PORTALS[id]||'알바몬').join(', '));
  if(retry.length)lines.push('','연결 오류 후 재시도 · '+retry.map(id=>PORTALS[id]).join(', '));
  if(issues.length)lines.push('','### 재확인',...issues.slice(0,40).map(issue=>'- '+safe(issue)));
  if(issues.length>40)lines.push('나머지 '+(issues.length-40)+'건은 수집 기록에서 확인하세요.');
  return lines.join('\n')+'\n';
}
