import {latestEducation} from '../public/education.js';
import {exactAddressKey} from '../public/model.js';

const fields=['title','company','education','salary','employment','experience','expiresAt','location','address'];
const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
export function listingChanged(before,job){
  if(!before)return false;
  return fields.some(field=>clean(before[field])!==clean(job[field]))||
    before.regions.join(',')!==job.regions.join(',')||
    (!job.expiresAt&&clean(before.deadlineLabel)!==clean(job.deadlineLabel));
}

export function combineListing(job,detail={}){
  const result={...job,...detail,education:latestEducation(job,detail)};
  if(Date.parse(job.fetchedAt)>Date.parse(detail.checkedAt)){
    for(const field of ['title','company','experience','employment','salary']){
      if(job[field])result[field]=job[field];
    }
    if(job.expiresAt&&job.expiresAt.slice(0,10)!==detail.expiresAt?.slice(0,10))result.expiresAt=job.expiresAt;
    if(/채용시|상시|수시/.test(job.deadlineLabel)&&!job.expiresAt)result.expiresAt=null;
    const address=exactAddressKey(job.address);
    if(address&&address!==exactAddressKey(detail.address)){
      result.address=job.address;
      result.sites=(result.sites||[]).filter(site=>exactAddressKey(site.address)===address);
    }
  }
  return result;
}
