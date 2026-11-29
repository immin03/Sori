// Private subscriber records and delivery receipts never leave the server.
export function createNewsletter({bucket,mailKey='',mailFrom='',fetcher=fetch,clock=Date.now,confirmSignup}) {
 const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
 const read=async key=>{const row=await bucket.get(key);return row?{etag:row.etag,data:await row.json()}:null;};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const prefix='sori/v1/newsletter-campaigns/';
 const configured=()=>!!(mailKey&&mailFrom);
 async function audience(){let cursor,ids=[],counts={confirmed:0,pending:0,waitlist:0,unsubscribed:0,email_failed:0};do{const page=await bucket.list({prefix:'sori/v1/subscribers/',limit:100,...(cursor?{cursor}:{})});for(const obj of page.objects){const row=await read(obj.key);if(!row)continue;const s=row.data;counts[s.status]=(counts[s.status]||0)+1;if(s.status==='confirmed'&&s.email)ids.push(obj.key.slice('sori/v1/subscribers/'.length));}cursor=page.truncated?page.cursor:null;if(Object.values(counts).reduce((a,b)=>a+b,0)>5000)fail(409,'Subscriber list exceeds this release’s 5,000-record limit.');}while(cursor);return {ids,counts};}
 const summary=c=>({id:c.id,subject:c.subject,storyId:c.storyId,status:c.status,created:c.created,total:c.recipients.length,processed:c.next,accepted:c.accepted,skipped:c.skipped,error:c.error||null});
 async function message(c,s,id){
  if(!s.unsubscribeToken){s.unsubscribeToken=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','').slice(0,11);const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s.unsubscribeToken)))].map(x=>x.toString(16).padStart(2,'0')).join('');await bucket.put('sori/v1/subscription-tokens/'+hash,JSON.stringify({id,expires:0,unsubscribeOnly:true}));const latest=await read('sori/v1/subscribers/'+id);if(!latest||latest.data.status!=='confirmed')return null;const saved=await bucket.put('sori/v1/subscribers/'+id,JSON.stringify({...latest.data,unsubscribeToken:s.unsubscribeToken}),{onlyIf:{etagMatches:latest.etag}});if(!saved)fail(409,'Subscription changed. Please retry.');}
  const leave='https://sorikorea.com/#unsubscribe='+s.unsubscribeToken;
  return {from:mailFrom,to:[s.email],subject:c.subject,headers:{'List-Unsubscribe':'<https://sori-shared-trips-api.flutedsloth32.chatgpt.site/newsletter/one-click?token='+s.unsubscribeToken+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click'},html:c.html+'<hr><p>You subscribed to Korea 101 by Sori. <a href="'+leave+'">Unsubscribe</a></p>',text:c.text+'\n\nUnsubscribe: '+leave};
 }
 return async({path,method,body={},adminEmail=''})=>{
  if(path==='/admin/newsletter/status'&&method==='GET'){const {counts}=await audience();const page=await bucket.list({prefix,limit:100});const campaigns=[];for(const o of page.objects){const row=await read(o.key);if(row)campaigns.push(summary(row.data));}return {status:200,data:{configured:configured(),missing:[...(!mailKey?['RESEND_API_KEY']:[]),...(!mailFrom?['SORI_MAIL_FROM']:[])],subscribers:counts,campaigns:campaigns.sort((a,b)=>b.created-a.created)}};}
  if(path==='/admin/newsletter/confirm-waitlist'&&method==='POST'){if(!configured()||!confirmSignup)fail(503,'Connect the email service first.');if(body.confirm!==true)fail(400,'Confirm sending subscription invitations.');const page=await bucket.list({prefix:'sori/v1/subscribers/',limit:100,...(body.cursor?{cursor:body.cursor}:{})});let accepted=0;for(const obj of page.objects){const row=await read(obj.key);if(row?.data.status==='waitlist'&&row.data.email){const result=await confirmSignup(row.data.email,obj.key);if(result.status>=300)fail(result.status,result.data.error||'Confirmation could not be sent.');accepted++;if(accepted>=5)return {status:200,data:{accepted,resume:true,cursor:body.cursor||null}};}}return {status:200,data:{accepted,resume:page.truncated,cursor:page.truncated?page.cursor:null}};}
  if(path==='/admin/newsletter/draft'&&method==='POST'){
   if(typeof body.storyId!=='string'||! /^[a-z0-9-]{1,80}$/.test(body.storyId))fail(400,'Choose a published story.');
   const response=await fetcher('https://sorikorea.com/data/stories.json',{signal:AbortSignal.timeout(8000)});if(!response.ok)fail(503,'Stories could not load.');const stories=await response.json(),s=stories.find(x=>x.id===body.storyId&&x.status==='published');if(!s)fail(404,'Published story not found.');
   const subject=String(body.subject||s.title).trim();if(!subject||subject.length>180||/[\r\n]/.test(subject))fail(400,'Enter a subject of up to 180 characters.');
   const url='https://sorikorea.com/stories/'+s.id+'/',parts=s.paragraphs||[];if(!parts.length)fail(409,'This story has no email body.');
   const photo=new URL(s.photo,'https://sorikorea.com/').href;
   const html='<div style="max-width:620px;margin:auto;font:17px/1.7 Arial,sans-serif;color:#292522"><p>Korea 101 by Sori</p><h1>'+esc(s.title)+'</h1><p>'+esc(s.excerpt)+'</p><img style="max-width:100%;height:auto" src="'+esc(photo)+'" alt="'+esc(s.photoAlt)+'">'+parts.map(p=>'<p>'+esc(p).replaceAll('\n','<br>')+'</p>').join('')+'<p><a href="'+url+'">Read and comment on Sori</a></p></div>';
   const {ids}=await audience(),id=crypto.randomUUID(),c={id,storyId:s.id,subject,html,text:s.title+'\n\n'+parts.join('\n\n')+'\n\n'+url,created:clock(),status:'draft',recipients:ids,next:0,accepted:0,skipped:0};await bucket.put(prefix+id,JSON.stringify(c));return {status:201,data:{...summary(c),html:c.html}};
  }
  const match=path.match(/^\/admin\/newsletter\/([a-f0-9-]{36})\/(preview|test|send)$/);if(!match)fail(404,'Not found.');
  const key=prefix+match[1],old=await read(key);if(!old)fail(404,'Campaign not found.');let c=old.data;
  if(match[2]==='preview'&&method==='GET')return {status:200,data:{...summary(c),html:c.html}};
  if(method!=='POST')fail(405,'Method not allowed.');if(!configured())fail(503,'Connect RESEND_API_KEY and a verified SORI_MAIL_FROM first.');
  if(match[2]==='test'){
   const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+mailKey,'Content-Type':'application/json'},body:JSON.stringify({from:mailFrom,to:[adminEmail],subject:'[Test] '+c.subject,html:c.html,text:c.text}),signal:AbortSignal.timeout(10000)});if(!r.ok)fail(503,'Test email was rejected. Check sender verification and service limits.');return {status:200,data:{accepted:true,message:'Test accepted by email provider. Check your inbox.'}};
  }
  if(body.confirm!==true)fail(400,'Confirm this campaign before sending.');
  if(c.status==='complete')return {status:200,data:summary(c)};
  if(c.lockUntil>clock())fail(409,'This campaign is already processing.');
  c.lockUntil=clock()+120000;c.status='sending';c.error=null;
  const lock=await bucket.put(key,JSON.stringify(c),{onlyIf:{etagMatches:old.etag}});if(!lock)fail(409,'This campaign is already processing.');
  try{
   for(let n=0;n<5&&c.next<c.recipients.length;n++){
    const id=c.recipients[c.next],receiptKey='sori/v1/newsletter-receipts/'+c.id+'/'+id,receipt=await read(receiptKey),sub=await read('sori/v1/subscribers/'+id);
    if(receipt?.data.accepted){c.accepted++;c.next++;continue;}
    if(!sub||sub.data.status!=='confirmed'||!sub.data.email){c.skipped++;c.next++;continue;}
    if(receipt&&clock()-receipt.data.attempted>23*3600000)fail(409,'An older delivery has an unknown outcome. Check provider logs before retrying.');
    const payload=await message(c,sub.data,id);if(!payload){c.skipped++;c.next++;continue;}
    if(!receipt)await bucket.put(receiptKey,JSON.stringify({attempted:clock(),accepted:false}));
    const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+mailKey,'Content-Type':'application/json','Idempotency-Key':'sori-'+c.id+'-'+id},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
    if(!r.ok)fail(503,'Email provider rejected a delivery. Progress is saved; check configuration or quota before resuming.');
    const result=await r.json();if(!result.id)fail(503,'Email provider returned no delivery ID.');
    await bucket.put(receiptKey,JSON.stringify({attempted:receipt?.data.attempted||clock(),accepted:true,providerId:result.id}));c.accepted++;c.next++;
    await bucket.put(key,JSON.stringify(c));
    if(c.next<c.recipients.length)await new Promise(resolve=>setTimeout(resolve,550));
   }
   c.status=c.next===c.recipients.length?'complete':'sending';
  }catch(e){c.status='paused';c.error=e.status?e.message:'Delivery interrupted. Progress is saved.';throw e;}
  finally{c.lockUntil=0;await bucket.put(key,JSON.stringify(c));}
  return {status:200,data:summary(c)};
 };
}
