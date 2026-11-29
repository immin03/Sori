import fs from 'node:fs/promises';
const read=p=>fs.readFile(p,'utf8');
const validation=(await read('src/validation.js')).replaceAll('export function','function');
const repository=(await read('src/object-trips.js')).replaceAll('export function','function');
const handler=(await read('src/handler.js')).replace(/^import .*;\n/,'').replaceAll('export function','function');
const geocoding=(await read('src/place-search.js')).replaceAll('export function','function');
const community=(await read('src/community.js')).replaceAll('export function','function');
const membersSource=(await read('src/members.js')).replaceAll('export function','function');
const newsletterSource=(await read('src/newsletter.js')).replaceAll('export function','function');
const stories=JSON.stringify(JSON.parse(await read('src/stories.json')).map(x=>x.id));
const catalog=JSON.stringify(JSON.parse(await read('src/catalog.json')));
const entry=`\nconst catalog=${catalog};
const storyIds=${stories};\nexport default {async fetch(request,env){
 if(new URL(request.url).pathname==='/')return Response.redirect('https://sorikorea.com',302);
 if(!env.BUCKET)return Response.json({error:'Trip storage is unavailable.'},{status:503});
 const communityService=createCommunity({bucket:env.BUCKET,storyIds,mailKey:env.RESEND_API_KEY||'',mailFrom:env.SORI_MAIL_FROM||''});
 const newsletter=createNewsletter({bucket:env.BUCKET,mailKey:env.RESEND_API_KEY||'',mailFrom:env.SORI_MAIL_FROM||'',confirmSignup:(email,peer)=>communityService({path:'/newsletter/signup',method:'POST',body:{email,consent:true},peer})});
 const members=createMembers({bucket:env.BUCKET,adminEmail:env.SORI_ADMIN_EMAIL||'',newsletter,publicKey:'AIzaSyBZsIN5q3wc_uglLODnzho-MSfqAACBlu4'});

 const rpc=createObjectTripRpc(env.BUCKET);
 const placeSearch=createPlaceSearch({bucket:env.BUCKET,...(env.SORI_GEOCODER_URL?{endpoint:env.SORI_GEOCODER_URL}:{})});
 const headers=new Headers(request.headers);headers.set('x-forwarded-for',request.headers.get('cf-connecting-ip')||'unknown-peer');
 const trusted=new Request(request,{headers});
 return createHandler({url:'https://internal.invalid',key:'server-binding',catalog,placeSearch,members,community:communityService,fetcher:async(_,init)=>Response.json(await rpc(JSON.parse(init.body)))})(trusted);
}};\n`;
await fs.mkdir('dist/server',{recursive:true});await fs.mkdir('dist/.openai',{recursive:true});
await fs.writeFile('dist/server/index.js',validation+'\n'+repository+'\n'+handler+'\n'+geocoding+'\n'+community+'\n'+membersSource+'\n'+newsletterSource+entry);
await fs.copyFile('.openai/hosting.json','dist/.openai/hosting.json');
console.log('Built Sori API Worker.');
