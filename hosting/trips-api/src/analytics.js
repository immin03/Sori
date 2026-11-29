// Daily browser counts: no email, raw IP, or cross-day visitor identifier is stored.
export function createAnalytics({bucket,clock=Date.now}) {
 const day=t=>new Date(t+9*3600000).toISOString().slice(0,10);
 const digest=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
 const read=async key=>{const r=await bucket.get(key);return r?{etag:r.etag,data:await r.json()}:null;};
 async function edit(key,fn){for(let n=0;n<12;n++){const old=await read(key),result=fn(old?.data);if(!result.write)return result.value;const saved=await bucket.put(key,JSON.stringify(result.write),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}});if(saved)return result.value;}fail(409,'Please try again.');}
 return async({path,method,body={},peer='',request})=>{
  if(path==='/analytics/visit'&&method==='POST'){
   if(!/^[A-Za-z0-9_-]{43}$/.test(body.visitor||''))fail(400,'Invalid visit.');
   const date=day(clock()),key='sori/v1/analytics/days/'+date,id=await digest(date+':'+body.visitor),existing=await read(key);
   if(existing?.data.visitors[id])return {status:200,data:{recorded:true,date}};
   const rateKey='sori/v1/analytics/budget/'+Math.floor(clock()/3600000)+'/'+await digest(day(clock())+':'+(peer||'unknown'));
   await edit(rateKey,old=>{const count=(old?.count||0)+1;if(count>2000)fail(429,'Please try again later.');return {write:{count},value:true};});
   await edit(key,old=>{const row=old||{visitors:{},count:0};if(row.visitors[id])return {value:true};if(row.count>=20000)fail(429,'Daily measurement limit reached.');row.visitors[id]=true;row.count++;return {write:row,value:true};});
   await bucket.put('sori/v1/analytics/start',JSON.stringify({startedAt:clock(),date}),{onlyIf:{etagDoesNotMatch:'*'}});
   return {status:200,data:{recorded:true,date}};
  }
  if(path==='/admin/analytics/daily'&&method==='GET'){
   const range=Number(new URL(request.url).searchParams.get('days')||30);if(![7,30,90].includes(range))fail(400,'Choose 7, 30 or 90 days.');
   const start=await read('sori/v1/analytics/start'),dates=Array.from({length:range},(_,i)=>day(clock()-(range-i-1)*86400000));
   const rows=await Promise.all(dates.map(async date=>{if(!start||date<start.data.date)return {date,visitors:null};const row=await read('sori/v1/analytics/days/'+date);return {date,visitors:row?.data.count||0};}));
   return {status:200,data:{timezone:'Asia/Seoul',metric:'daily_unique_browsers',startedAt:start?.data.startedAt||null,today:day(clock()),days:rows}};
  }
  fail(404,'Not found.');
 };
}
