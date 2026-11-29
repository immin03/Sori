import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNewsletter} from '../src/newsletter.js';
import {createCommunity} from '../src/community.js';
function setup({configured=true,fail=false}={}){
 const data=new Map(),sent=[];let version=0,now=1000000;
 const bucket={async get(key){const row=data.get(key);return row?{etag:row.etag,json:async()=>structuredClone(row.data)}:null;},async put(key,value,options){const old=data.get(key);if(options?.onlyIf?.etagMatches&&old?.etag!==options.onlyIf.etagMatches)return null;if(options?.onlyIf?.etagDoesNotMatch==='*'&&old)return null;const etag=String(++version);data.set(key,{etag,data:JSON.parse(value)});return {etag};},async list({prefix}){return {objects:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false};}};
 const fetcher=async(url,init)=>{if(url.includes('stories.json'))return Response.json([{id:'hello',status:'published',title:'Hello <Korea>',excerpt:'Test',photo:'assets/test.jpg',paragraphs:['A real story.']}]);sent.push({body:JSON.parse(init.body),headers:init.headers});if(fail)return Response.json({error:'failed'},{status:503});return Response.json({id:'provider-'+sent.length});};
 const service=createNewsletter({bucket,fetcher,mailKey:configured?'test-key':'',mailFrom:configured?'Sori <mail@example.com>':'',clock:()=>now});
 return {data,bucket,sent,service,setNow:n=>now=n,fetcher};
}
const draft=h=>h.service({path:'/admin/newsletter/draft',method:'POST',body:{storyId:'hello'}});
const send=(h,id)=>h.service({path:'/admin/newsletter/'+id+'/send',method:'POST',body:{confirm:true}});
test('campaign snapshots confirmed subscribers only and escapes article text',async()=>{
 const h=setup();await h.bucket.put('sori/v1/subscribers/a',JSON.stringify({status:'confirmed',email:'a@example.com'}));await h.bucket.put('sori/v1/subscribers/b',JSON.stringify({status:'waitlist',email:'b@example.com'}));
 const r=await draft(h);assert.equal(r.data.total,1);assert.match(r.data.html,/Hello &lt;Korea&gt;/);assert.equal(h.sent.length,0);
 await h.bucket.put('sori/v1/subscribers/a',JSON.stringify({status:'unsubscribed'}));const done=await send(h,r.data.id);assert.equal(done.data.skipped,1);assert.equal(h.sent.length,0);
});
test('delivery is private, resumable, and repeated completion does not resend',async()=>{
 const h=setup();await h.bucket.put('sori/v1/subscribers/a',JSON.stringify({status:'confirmed',email:'a@example.com'}));const r=await draft(h);const done=await send(h,r.data.id);assert.equal(done.data.accepted,1);assert.equal(h.sent.length,1);assert.deepEqual(h.sent[0].body.to,['a@example.com']);assert.match(h.sent[0].body.html,/#unsubscribe=/);assert.ok(h.sent[0].headers['Idempotency-Key']);await send(h,r.data.id);assert.equal(h.sent.length,1);
 const s=h.data.get('sori/v1/subscribers/a').data;const community=createCommunity({bucket:h.bucket,storyIds:[],clock:()=>9999999999999});const removed=await community({path:'/newsletter/unsubscribe',method:'POST',body:{token:s.unsubscribeToken}});assert.equal(removed.data.status,'unsubscribed');
 const invalid=await community({path:'/newsletter/confirm',method:'POST',body:{token:s.unsubscribeToken}});assert.ok(invalid.status>=400);
});
test('missing configuration and missing send confirmation cannot send mail',async()=>{
 const h=setup({configured:false}),r=await draft(h);await assert.rejects(send(h,r.data.id),/Connect RESEND/);assert.equal(h.sent.length,0);
 const configured=setup(),d=await draft(configured);await assert.rejects(configured.service({path:'/admin/newsletter/'+d.data.id+'/send',method:'POST',body:{}}),/Confirm/);
});
test('provider failure pauses progress; retry uses the same idempotency key and stale attempts stop',async()=>{
 const h=setup({fail:true});await h.bucket.put('sori/v1/subscribers/a',JSON.stringify({status:'confirmed',email:'a@example.com'}));const r=await draft(h);await assert.rejects(send(h,r.data.id),/rejected/);await assert.rejects(send(h,r.data.id),/rejected/);assert.equal(h.sent[0].headers['Idempotency-Key'],h.sent[1].headers['Idempotency-Key']);assert.equal(h.data.get('sori/v1/newsletter-campaigns/'+r.data.id).data.status,'paused');h.setNow(1000000+24*3600000);await assert.rejects(send(h,r.data.id),/unknown outcome/);assert.equal(h.sent.length,2);
});
test('test delivery can only target the verified administrator',async()=>{
 const h=setup(),r=await draft(h);await h.service({path:'/admin/newsletter/'+r.data.id+'/test',method:'POST',adminEmail:'owner@example.com',body:{to:'other@example.com'}});assert.deepEqual(h.sent[0].body.to,['owner@example.com']);
});
