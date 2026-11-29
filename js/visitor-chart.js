export async function visitorChart(root,api){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let range=30,generation=0;
 async function draw(){
  const own=++generation;
  root.innerHTML='<h3>일별 방문자</h3><p role="status">방문자 통계를 불러오는 중…</p>';
  try{
   const result=await api('/admin/analytics/daily?days='+range);if(!root.isConnected||own!==generation)return;
   const days=result.days,max=Math.max(1,...days.map(d=>d.visitors||0)),width=600,height=145,left=45,top=16,bottom=height+top,step=width/days.length;
   const today=days.at(-1)?.visitors,yesterday=days.at(-2)?.visitors,known=days.filter(d=>d.visitors!==null),peak=known.length?Math.max(...known.map(d=>d.visitors)):null;
   const count=v=>v===null||v===undefined?'수집 전':v.toLocaleString('ko-KR')+'명';
   const bars=days.map((d,i)=>{const x=left+i*step+step*.13,w=step*.74;if(d.visitors===null)return '<line x1="'+x+'" x2="'+(x+w)+'" y1="'+bottom+'" y2="'+bottom+'" stroke="#bdb6b1" stroke-dasharray="2 2"><title>'+esc(d.date)+': 수집 전</title></line>';const h=d.visitors/max*height;return '<rect x="'+x+'" y="'+(bottom-h)+'" width="'+w+'" height="'+Math.max(h,1)+'" fill="'+(d.date===result.today?'#ac3d2c':'#714c43')+'"><title>'+esc(d.date)+': '+d.visitors+'명</title></rect>';}).join('');
   const ticks=[0,Math.floor((days.length-1)/2),days.length-1].map(i=>'<text x="'+(left+i*step+step/2)+'" y="195" text-anchor="middle">'+esc(days[i].date.slice(5))+'</text>').join('');
   root.innerHTML='<header class="visitor-chart-heading"><h3>일별 방문자</h3><div role="group" aria-label="방문자 조회 기간">'+[7,30,90].map(n=>'<button class="text-button" data-visitor-range="'+n+'" aria-pressed="'+(n===range)+'">'+n+'일</button>').join('')+'</div></header><div class="admin-stats"><article><small>오늘 · 집계 중</small><strong>'+count(today)+'</strong></article><article><small>어제</small><strong>'+count(yesterday)+'</strong></article><article><small>기간 내 하루 최고</small><strong>'+count(peak)+'</strong></article></div><svg class="visitor-chart" viewBox="0 0 675 215" role="img" aria-label="최근 '+range+'일 일별 방문자 막대그래프. 아래 날짜별 수치에서 상세 내용을 확인할 수 있습니다."><line x1="45" x2="645" y1="'+bottom+'" y2="'+bottom+'" stroke="#c8c1bc"/><text x="34" y="23" text-anchor="end">'+max+'</text><text x="34" y="'+bottom+'" text-anchor="end">0</text>'+bars+ticks+'</svg><p class="admin-note">한국 시간 기준 · 로그인 여부와 관계없이 같은 브라우저는 하루 한 번 집계합니다. 기기·브라우저가 다르거나 저장 정보가 삭제되면 별도 방문자로 계산됩니다. 추적 차단 브라우저는 제외될 수 있습니다.</p><p class="admin-note">'+(result.startedAt?'집계 시작: '+new Date(result.startedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' · 수집 전 날짜는 미집계입니다.':'방문자 집계가 아직 시작되지 않았습니다. 첫 방문이 기록되면 그래프가 채워집니다.')+'</p><details><summary>날짜별 수치</summary><table class="visitor-table"><thead><tr><th>날짜</th><th>방문자</th></tr></thead><tbody>'+days.map(d=>'<tr><td>'+esc(d.date)+'</td><td>'+count(d.visitors)+'</td></tr>').join('')+'</tbody></table></details>';
   root.querySelectorAll('[data-visitor-range]').forEach(b=>b.onclick=()=>{range=Number(b.dataset.visitorRange);draw();});
  }catch(e){if(root.isConnected&&own===generation){root.innerHTML='<h3>일별 방문자</h3><p role="status">'+esc(e.message)+'</p><button class="sori-secondary">다시 시도</button>';root.querySelector('button').onclick=draw;}}
 }
 await draw();
}
