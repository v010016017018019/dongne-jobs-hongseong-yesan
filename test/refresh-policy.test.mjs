import test from 'node:test';
import assert from 'node:assert/strict';
import {ageOfList} from '../public/freshness.js';
import {pickSources,recoverable} from '../lib/refresh-policy.mjs';

const now=Date.parse('2026-12-12T10:00:00Z');
const at=hours=>new Date(now-hours*3600000).toISOString();
test('갱신 지연은 마지막 성공 후 12시간에 경고하고 24시간에 위험을 표시한다',()=>{
  assert.equal(ageOfList(at(11),now).level,'ok');
  assert.equal(ageOfList(at(12),now).level,'late');
  assert.equal(ageOfList(at(24),now).level,'stale');
  assert.equal(ageOfList(null,now).level,'unknown');
});
test('수동 선택, 정기 보완 실행과 접속 확인 대기 정책을 구분한다',()=>{
  const p={saramin:{pausedForAccess:true},jobkorea:{lastStartedAt:at(2)},work24:{lastStartedAt:at(7)}};
  assert.deepEqual(pickSources(p,{selection:'jobkorea'}).sources,['jobkorea']);
  assert.deepEqual(pickSources(p,{selection:'saramin'}).sources,[]);
  assert.deepEqual(pickSources(p,{selection:'saramin',retryPaused:true}).sources,['saramin']);
  assert.deepEqual(pickSources(p,{scheduled:true,now}).sources,['work24']);
  assert.throws(()=>pickSources(p,{selection:'other'}));
});
test('연결 오류만 한정적으로 재수집하고 이미 대기 중인 사이트는 건드리지 않는다',()=>{
  const providers={saramin:{networkFailure:true,pausedForAccess:true},jobkorea:{networkFailure:true},work24:{error:'HTTP 403'}};
  assert.deepEqual(recoverable(providers,Object.keys(providers)),['jobkorea']);
});
