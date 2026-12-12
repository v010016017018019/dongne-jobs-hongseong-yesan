export function ageOfList(fetchedAt,now=Date.now()){
  const hours=Math.floor((now-Date.parse(fetchedAt))/3600000);
  if(!Number.isFinite(hours))return {level:'unknown',text:'목록 확인 전'};
  if(hours<12)return {level:'ok',text:hours<1?'1시간 이내 확인':hours+'시간 전 확인'};
  return {level:hours>=24?'stale':'late',text:hours+'시간째 갱신 지연'};
}
