import {appendFileSync} from "node:fs";
const mode=process.env.FIXTURE;
const row=(n)=>'<tr><td><input id="chkboxWantedAuthNo'+n+'" value="KTEST00'+n+'|VALIDATION|검증 회사|공고'+n+'"><a class="cp_name">검증 회사</a><a href="/wk/a/b/1500/empDetailAuthView.do?wantedAuthNo=KTEST00'+n+'">공고</a></td><td><ul class="emp_info_dtl"><li class="site">충남 홍성군</li></ul></td></tr>';
const n=["three404","partial","stop"].includes(mode)?4:1;
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url);
 appendFileSync(process.env.JOB_MAP_DATA_DIR+'/hits.txt',u.hostname+' '+u.pathname+' '+u.search+'\n');
 if(u.hostname==='www.jobkorea.co.kr'){
    if(mode==='closedOrigin'&&u.pathname.endsWith('/Ext'))return new Response('<iframe src="https://www.work24.go.kr/wk/a/b/1500/empDetailAuthView.do?wantedAuthNo=KTEST001"></iframe>');
    if(mode==='mixed'||u.searchParams.get('local')!=='O150')return new Response('<p>검색 결과가 없습니다</p>');
    if(mode==='closedOrigin')return new Response('<div class="tplList"><table><tr class="devloopArea"><td class="tplCo"><a>기업</a></td><td class="tplTit"><strong><a href="/Recruit/GI_Read/1234567/Ext?siteCode=WN">공고</a></strong><span class="etc"><span class="cell">충남 홍성군</span></span></td></tr></table></div>');
    return new Response('<div class="tplList"><table><tr class="devloopArea"><td class="tplCo"><a>기업</a></td><td class="tplTit"><strong><a href="https://www.albamon.com/jobs/detail/11223344">공고</a></strong><span class="etc"><span class="cell">충남 홍성군</span></span></td></tr></table></div>');
 }
 if(u.hostname==='www.albamon.com')return new Response('<body>보안문자를 입력해 주세요.</body>');
 if(u.hostname==="m.saramin.co.kr"){
    if(mode==="challenge"||mode==="mixed")return new Response("<body>보안문자를 입력해 주시기 바랍니다.</body>");
    if(mode==="three404"||mode==="one404"||mode==="moved")return new Response("missing",{status:404});
    return new Response('<div class="wrap_view"><div class="wrap_map_corp"><span class="txt_address">충남 홍성군 홍성읍 충서로 123</span></div></div>');
 }
 if(u.hostname!=="www.work24.go.kr")throw Error("unexpected hostname");
 if(u.pathname.includes('empDetailAuthView')){
    if(mode==='closedOrigin')return new Response(`<html><body></body></html><script>
      //<![CDATA[
      var msgStr = '마감된 채용정보입니다.';
      alert(msgStr);
      history.back(-1);
    </script>`);
    const id=Number(u.searchParams.get("wantedAuthNo").slice(-1));
    if(mode==='moved')return new Response('<dt>근무예정지</dt><dd><p>서울 강남구 테헤란로 1</p></dd><iframe src="https://www.saramin.co.kr/api/jobs/job/content?rec_idx=59172001"></iframe>');
    const valid='<dt>학력</dt><dd>고졸</dd><dt>근무예정지</dt><dd><p>충남 홍성군 홍성읍 충서로 123</p></dd>';
    if(mode==="empty")return new Response("<html><body>서비스 점검 중</body></html>");
    if(mode==='stop'||mode==='partial'&&id===1)return new Response('Missing',{status:404});
    if(id===4||mode==="valid"||mode==="partial")return new Response(valid);
    return new Response(valid+'<iframe src="https://www.saramin.co.kr/api/jobs/job/content?rec_idx=5917200'+id+'"></iframe>');
 }
 if(mode==="png")return new Response(new Uint8Array([137,80,78,71]),{headers:{'content-type':'image/png'}});
 if(mode==="zero")return new Response('<body><h2>서비스 점검 중</h2><script>const noResults="검색 결과가 없습니다"</script></body>');
 const hong=new URLSearchParams(opt.body).get("region")==="44800";
 return new Response(hong?'<table>'+Array.from({length:n},(_,i)=>row(i+1)).join('')+'</table>':'<p>검색 결과가 없습니다</p>');
};
