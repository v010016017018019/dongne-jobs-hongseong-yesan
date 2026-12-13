import {exactAddressKey,kmBetween} from '../public/model.js';
import {isOpen,validCoordinate} from './jobs.mjs';
import {combineListing} from './listing.mjs';

const sources=new Set(['사람인 근무지','잡코리아 근무지','고용24 근무예정지','잡코리아 제휴 알바몬 근무지']);
function historicalSites(snapshots,details,now,index,lookup){
  for(const [id,job]of Object.entries(snapshots)){
    const detail=details[id];
    if(job.present||lookup.has(id)||detail?.verificationError||detail?.affiliateError||!detail?.sites?.length)continue;
    if(!/^https:\/\/(?:www\.)?(?:saramin\.co\.kr|work24\.go\.kr|jobkorea\.co\.kr|albamon\.com)\//.test(job.url))continue;
    for(const site of detail.sites){
      const key=exactAddressKey(site.address),age=now-Date.parse(site.confirmedAt);
      if(!key||!sources.has(site.source)||!validCoordinate(site.lat,site.lng)||!(age>=0&&age<=30*86400000))continue;
      if(!index.has(key))index.set(key,[]);
      index.get(key).push({job,site,historical:true});
    }
  }
}
export function verifiedJobs(raw,details={},overrides={},now=Date.now(),snapshots={}) {
  const jobs=raw.map(job=>structuredClone(combineListing(job,details[job.id])));
  const lookup=new Map(jobs.map(job=>[job.id,job]));
  for(const job of jobs){let current=job;const seen=new Set([job.id]);while(current.originId&&lookup.has(current.originId)&&!seen.has(current.originId)){seen.add(current.originId);current=lookup.get(current.originId);}job.canonicalId=current.originId&&!seen.has(current.originId)?current.originId:current.id;
    if(current!==job){
      if(!job.sites?.length&&current.sites?.length){
        const address=exactAddressKey(job.address);
        const matches=current.sites.filter(site=>!job.address||address&&exactAddressKey(site.address)===address);
        if(matches.length){job.sites=structuredClone(matches);job.locationNote='';}
      }
      if(!job.address)job.address=current.address;
      if(current.closed)job.closed=true;
      if(current.notPublic)job.notPublic=true;
    }
    if(overrides[job.id])job.sites=[overrides[job.id]];
    job.sites=(job.sites||[]).filter(site=>exactAddressKey(site.address)&&validCoordinate(Number(site.lat),Number(site.lng))).map(site=>({...site,lat:Number(site.lat),lng:Number(site.lng)}));
  }
  const manualByCanonical=new Map();
  for(const job of jobs)if(overrides[job.id]){const current=manualByCanonical.get(job.canonicalId),next=overrides[job.id];if(!current||Date.parse(next.confirmedAt||0)>=Date.parse(current.confirmedAt||0))manualByCanonical.set(job.canonicalId,next);}
  for(const job of jobs)if(manualByCanonical.has(job.canonicalId)){const site=manualByCanonical.get(job.canonicalId);job.sites=[structuredClone(site)];job.address=site.address;job.locationNote='직접 확인한 근무지를 같은 원문 공고에 적용했습니다.';}
  const active=jobs.filter(job=>isOpen(job,now)),index=new Map();
  for(const job of active)for(const site of job.sites){if(site.source==='직접 확인한 근무지')continue;const key=exactAddressKey(site.address);if(!index.has(key))index.set(key,[]);index.get(key).push({job,site});}
  historicalSites(snapshots,details,now,index,lookup);
  for(const job of active){
    job.multiArea=Boolean(job.multiArea||job.regions.length>1||/전국|전지역|(?:외|등)\s*\d*\s*(?:곳|개)?$/.test(job.location));
    if(!job.sites.length&&exactAddressKey(job.address)){
      const candidates=index.get(exactAddressKey(job.address))||[];
      const conflict=candidates.some(a=>candidates.some(b=>kmBetween(a.site,b.site)>.15));
      if(candidates.length&&!conflict){const donor=candidates.find(item=>!item.historical&&item.job.portal==='work24')||candidates[0];job.sites=[{...donor.site,address:job.address,source:donor.historical?'최근 30일 공개 근무지 대조':'동일 근무지 주소 대조',verification:'address-match',referenceJobId:donor.job.id,referenceUrl:donor.job.url,referenceAddress:donor.site.address}];job.locationNote='동일한 도로명·건물번호의 공개 근무지 좌표와 대조했습니다.';}
      else if(conflict){job.locationNote='같은 주소의 공개 좌표가 서로 달라 원문에서 위치 재확인이 필요합니다.';job.coordinateConflict=true;}
    }
    job.locationStatus=job.sites.length?'verified':job.address&&!/홍성군|예산군/.test(job.address)?'outside':'unknown';job.exactAddress=Boolean(exactAddressKey(job.address));
    if(!job.sites.length&&!job.coordinateConflict){
      if(job.locationStatus==='outside')job.locationNote='상세 주소가 홍성·예산 밖입니다. 지역별 실제 배치 장소를 원문에서 확인하세요.';
      else if(job.exactAddress)job.locationNote='정확한 주소는 있지만 대조할 공개 좌표가 없습니다. 네이버 지도에서 주소를 확인하세요.';
      else if(job.multiArea)job.locationNote='여러 지역을 대상으로 모집하며 이 지역의 상세 근무지가 확인되지 않았습니다.';
    }
  }
  return active;
}
export function qualitySummary(jobs) {
  return {rawJobs:jobs.length,uniqueJobs:new Set(jobs.map(job=>job.canonicalId)).size,directLocated:jobs.filter(job=>job.sites.some(site=>site.verification!=='address-match'&&site.source!=='직접 확인한 근무지')).length,addressMatched:jobs.filter(job=>job.sites.some(site=>site.verification==='address-match')).length,manualLocated:jobs.filter(job=>job.sites.some(site=>site.source==='직접 확인한 근무지')).length,located:jobs.filter(job=>job.sites.length).length,outside:jobs.filter(job=>job.locationStatus==='outside').length,unchecked:jobs.filter(job=>!job.checkedAt&&!job.manual).length,verificationErrors:jobs.filter(job=>job.verificationError).length,coordinateConflicts:jobs.filter(job=>job.coordinateConflict).length};
}
