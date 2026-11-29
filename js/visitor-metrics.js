// Anonymous daily browser counts. Do not collect on previews or when opted out.
(()=>{
 if(!['sorikorea.com','www.sorikorea.com'].includes(location.hostname)||navigator.globalPrivacyControl===true||navigator.doNotTrack==='1')return;
 let busy=false;
 async function record(){
  if(busy||document.hidden)return;
  try{
   const date=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
   if(localStorage.getItem('sori:visitor-day')===date)return;
   let visitor=localStorage.getItem('sori:visitor-id');
   if(!/^[A-Za-z0-9_-]{43}$/.test(visitor||'')){visitor=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');localStorage.setItem('sori:visitor-id',visitor);}
   busy=true;const response=await fetch(window.SoriConfig.tripsApiBase+'/analytics/visit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({visitor}),keepalive:true});
   if(response.ok){const result=await response.json();if(result.recorded)localStorage.setItem('sori:visitor-day',result.date);}
  }catch{}finally{busy=false;}
 }
 record();document.addEventListener('visibilitychange',record);
})();
