export async function newsletterAdmin(panel,api){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let active=null,running=false;
 panel.innerHTML='<h3>뉴스레터 발송</h3><p role="status">발송 설정과 구독자를 확인하는 중…</p>';
 try{
  const status=await api('/admin/newsletter/status'),response=await fetch('/data/stories.json',{cache:'no-cache'});if(!response.ok)throw Error('글 목록을 불러오지 못했습니다.');const stories=await response.json();if(!panel.isConnected)return;
  panel.innerHTML='<h3>Korea 101 이메일</h3><p>'+ (status.configured?'발송 서비스 연결됨':'발송 서비스 연결 필요 · Resend 발송 키와 인증된 발신 주소를 설정해주세요.')+'</p><p>구독 확정 '+(status.subscribers.confirmed||0)+'명 · 확인 대기 '+(status.subscribers.pending||0)+'명 · 발송 대기 등록 '+(status.subscribers.waitlist||0)+'명</p><label><input type="checkbox" data-confirm-waitlist> 기존 대기 등록자에게 구독 확인 메일을 보냅니다.</label><button class="sori-secondary" data-confirm-invite '+(!status.configured?'disabled':'')+'>대기 등록자에게 확인 메일</button><form data-campaign-draft><label>보낼 글<select name="storyId">'+stories.filter(s=>s.status==='published').map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+'</option>').join('')+'</select></label><label>메일 제목<input name="subject" maxlength="180" placeholder="비워두면 글 제목을 사용합니다"></label><button class="sori-secondary">발송 초안 만들기</button></form><section data-campaign-preview></section><p role="status" data-mail-status></p><h3>발송 기록</h3><div data-campaign-history>'+status.campaigns.map(c=>'<p><button class="text-button" data-campaign="'+esc(c.id)+'">'+esc(c.subject)+'</button> · '+esc(c.status)+' · 전송 접수 '+c.accepted+'/'+c.total+'</p>').join('')+'</div>';
  const note=text=>{if(panel.isConnected)panel.querySelector('[data-mail-status]').textContent=text;};
  function preview(c){active=c;const box=panel.querySelector('[data-campaign-preview]');box.innerHTML='<h3>'+esc(c.subject)+'</h3><p>구독 확정자 '+c.total+'명 · 전송 접수 '+c.accepted+'명 · 제외 '+c.skipped+'명</p><iframe title="뉴스레터 미리보기" sandbox style="width:100%;height:360px;border:1px solid #ddd"></iframe><button class="sori-secondary" data-test '+(!status.configured?'disabled':'')+'>내 이메일로 테스트</button><label><input type="checkbox" data-confirm> 이 내용과 수신 대상을 확인했습니다.</label><button class="sori-primary" data-send '+(!status.configured||c.status==='complete'?'disabled':'')+'>확인한 구독자에게 발송</button><button class="sori-secondary" data-stop hidden>처리 일시정지</button>';
   box.querySelector('iframe').srcdoc=c.html;
  }
  panel.querySelector('[data-campaign-draft]').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;try{const data=new FormData(e.target);preview(await api('/admin/newsletter/draft',{storyId:data.get('storyId'),subject:data.get('subject')}));note('초안을 만들었습니다. 테스트 메일을 확인한 뒤 발송하세요.');}catch(e){note(e.message);}finally{button.disabled=false;}};
  panel.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
   if(b.hasAttribute('data-confirm-invite')){if(!panel.querySelector('[data-confirm-waitlist]').checked){note('구독 확인 메일 발송을 확인해주세요.');return;}b.disabled=true;let cursor=null,total=0,res;do{res=await api('/admin/newsletter/confirm-waitlist',{confirm:true,cursor});total+=res.accepted;cursor=res.cursor;note('구독 확인 메일 전송 접수 '+total+'명');}while(res.resume&&panel.isConnected);b.disabled=false;return;}
   if(b.dataset.campaign){preview(await api('/admin/newsletter/'+b.dataset.campaign+'/preview'));return;}
   if(b.hasAttribute('data-test')){b.disabled=true;const r=await api('/admin/newsletter/'+active.id+'/test',{});note(r.message);b.disabled=false;return;}
   if(b.hasAttribute('data-stop')){running=false;note('현재 요청이 끝나면 일시정지합니다. 기록에서 이어서 발송할 수 있습니다.');return;}
   if(!b.hasAttribute('data-send'))return;
   if(!panel.querySelector('[data-confirm]').checked){note('메일 내용과 수신 대상을 먼저 확인해주세요.');return;}
   running=true;b.disabled=true;panel.querySelector('[data-stop]').hidden=false;
   while(running&&panel.isConnected){const r=await api('/admin/newsletter/'+active.id+'/send',{confirm:true});note('처리 '+r.processed+'/'+r.total+'명 · 전송 접수 '+r.accepted+'명 · 제외 '+r.skipped+'명');if(r.status==='complete'){running=false;note('발송 처리가 완료됐습니다. 전송 접수 '+r.accepted+'명, 제외 '+r.skipped+'명. 전송 접수는 최종 수신함 도착을 뜻하지 않습니다.');break;}}
   b.disabled=false;panel.querySelector('[data-stop]').hidden=true;
  }catch(error){running=false;note(error.message);b.disabled=false;}});
 }catch(error){if(panel.isConnected)panel.innerHTML='<h3>뉴스레터 발송</h3><p role="status">'+esc(error.message)+'</p>';}
}
