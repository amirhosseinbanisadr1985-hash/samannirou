// Saman Nirou RFQ API. Secrets exist ONLY in Cloudflare Workers, never in the browser or GitHub.
// Requires env.DB D1 binding and env.RATE_LIMIT_SECRET. Telegram is optional.
const out=(data,status=200)=>new Response(JSON.stringify(data),{
 status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}
});
const clean=(value,max=160)=>typeof value==="string"?value.trim().replace(/[\u0000-\u001F\u007F]/g," ").slice(0,max):"";
const respond=(code,message)=>out({ok:false,code,message},code);
const lengthOK=(value)=>typeof value==="string"&&value.length<=5000;
async function shaVisitor(ip,secret){
 const data=new TextEncoder().encode(secret+":"+ip+":"+Math.floor(Date.now()/86400000));
 const hash=await crypto.subtle.digest("SHA-256",data);
 return Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,"0")).join("");
}
async function allowRate(env,request){
 const ip=request.headers.get("CF-Connecting-IP")||"unknown";
 const key=await shaVisitor(ip,env.RATE_LIMIT_SECRET);
 const now=Math.floor(Date.now()/1000);
 // Conditional update avoids accepting unlimited repeated submissions.
 await env.DB.prepare("INSERT OR IGNORE INTO rfq_rate_limit(visitor_hash,window_start,count) VALUES (?1,?2,0)").bind(key,now).run();
 await env.DB.prepare("UPDATE rfq_rate_limit SET window_start = CASE WHEN window_start<?2 THEN ?3 ELSE window_start END, count = CASE WHEN window_start<?2 THEN 1 ELSE MIN(count+1, 5) END WHERE visitor_hash=?1").bind(key,now-900,now).run();
 const row=await env.DB.prepare("SELECT count,window_start FROM rfq_rate_limit WHERE visitor_hash=?1").bind(key).first();
 return row && row.count<=4 && row.window_start>=now-900;
}
async function verifyTurnstile(token,ip,secret){
 const body=new URLSearchParams({secret,response:token,remoteip:ip||""});
 const res=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body});
 if(!res.ok)return false;
 const j=await res.json();
 return j.success===true;
}
async function sendTelegram(env,quote){
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID)return "not_configured";
 const val=s=>String(s||"—");
 const msg=["📩 استعلام جدید سامان نیرو","کد پیگیری: "+quote.id,
 "نام: "+val(quote.requester),"شماره تماس: "+val(quote.contact),
 "درخواست: "+val(quote.item),"مدل: "+val(quote.equipment),
 "پارت نامبر: "+val(quote.partNumber),"تعداد: "+quote.quantity,
 "شهر: "+val(quote.city),"شرح: "+val(quote.details)].join("\n").slice(0,3950);
 try{
 const ctl=new AbortController();const timeout=setTimeout(()=>ctl.abort(),8000);
 const res=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/sendMessage",{
 method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
 chat_id:env.TELEGRAM_CHAT_ID,text:msg,disable_web_page_preview:true}),signal:ctl.signal
 });clearTimeout(timeout);
 return res.ok?"sent":"failed";
 }catch{return "failed"}
}
async function submit(request,env,ctx){
 if(!env.DB||!env.RATE_LIMIT_SECRET)return respond(503,"سامانه ثبت درخواست هنوز فعال نشده است؛ لطفاً از واتساپ استفاده کنید.");
 const origin=request.headers.get("Origin");
 if(!origin||origin!==new URL(request.url).origin)return respond(403,"مبدأ درخواست معتبر نیست.");
 if(!request.headers.get("content-type")?.startsWith("application/json"))return respond(415,"فرمت درخواست پشتیبانی نمی‌شود.");
 if(Number(request.headers.get("content-length")||"0")>12000)return respond(413,"حجم درخواست بیش از حد است.");
 let body;try{body=await request.json();}catch{return respond(400,"اطلاعات درخواست نامعتبر است.");}
 if(!body||typeof body!=="object"||Array.isArray(body))return respond(400,"اطلاعات نامعتبر است.");
 if(body.website)return out({ok:true,message:"درخواست دریافت شد."},202); // anti-bot honeypot; do not persist
 const fields=["requester","contact","item","equipment","partNumber","city","details"];
 if(fields.some(k=>!lengthOK(body[k])))return respond(400,"طول یکی از فیلدها بیش از حد است.");
 const q={id:crypto.randomUUID(),requester:clean(body.requester,100),contact:clean(body.contact,30),
 item:clean(body.item,160),equipment:clean(body.equipment,160),partNumber:clean(body.partNumber,120),
 quantity:Number(body.quantity),city:clean(body.city,90),details:clean(body.details,1100)};
 if(q.item.length<3||!Number.isSafeInteger(q.quantity)||q.quantity<1||q.quantity>100000)
 return respond(400,"شرح کالا و تعداد معتبر لازم است.");
 if(!body.consent)return respond(400,"تأیید آگاهی از سیاست حریم خصوصی الزامی است.");
 if(!env.TURNSTILE_SECRET)return respond(503,"سامانه برای فعال‌سازی امن نیازمند تنظیم محافظت ضدربات است. از واتساپ استفاده کنید.");
 const verified=await verifyTurnstile(clean(body.turnstileToken,2048),request.headers.get("CF-Connecting-IP"),env.TURNSTILE_SECRET);
 if(!verified)return respond(403,"تأیید امنیتی انجام نشد. صفحه را تازه‌سازی و دوباره تلاش کنید.");
 const permitted=await allowRate(env,request);if(!permitted)return respond(429,"تعداد درخواست‌ها زیاد است. بعداً تلاش کنید.");
 await env.DB.prepare("INSERT INTO rfq_requests(id,requester,contact,item,equipment,part_number,quantity,city,details,status,notification_state,consent) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,'new','pending',1)")
 .bind(q.id,q.requester,q.contact,q.item,q.equipment,q.partNumber,q.quantity,q.city,q.details).run();
 ctx.waitUntil((async()=>{
 const state=await sendTelegram(env,q);
 await env.DB.prepare("UPDATE rfq_requests SET notification_state=?1 WHERE id=?2").bind(state,q.id).run();
 })().catch(e=>console.log("notification update failed")));
 return out({ok:true,id:q.id,message:"درخواست شما ثبت شد؛ کد پیگیری را نگه دارید."},201);
}


// TGJU publishes public free-market quotes in RIAL; prices shown to visitors are in TOMAN.
// Its JSON feed is undocumented. Fail closed if blocked or malformed; never invent FX.
async function tgjuFx(request){
 const responseBase={source:"TGJU",sourceUrl:"https://www.tgju.org/",unit:"تومان",fxAdjustmentPercent:5,markupPercent:10};
 try{
  const cache=await caches.open("tgju-fx-hourly-v1");
  const key=new Request("https://samannirou.internal/cache/tgju-fx-v1");
  const hit=await cache.match(key);
  if(hit)return out({...responseBase,...await hit.json(),cached:true});
  const ctl=new AbortController();
  const timeout=setTimeout(()=>ctl.abort(),8000);
  let response;
  try{response=await fetch("https://call1.tgju.org/ajax.json",{headers:{"Accept":"application/json"},signal:ctl.signal});}
  finally{clearTimeout(timeout);}
  if(!response.ok)return out({...responseBase,ready:false,reason:"TGJU temporarily unavailable"});
  const data=await response.json();
  const parseRate=(s)=>{
   const v=String(s??"").replaceAll(",","").trim();
   if(!/^\d{6,9}$/.test(v))return null;
   const n=Number(v);
   return n>=100000&&n<=1000000000?n/10:null;
  };
  const usd=parseRate(data?.current?.price_dollar_rl?.p);
  const eur=parseRate(data?.current?.price_eur?.p);
  if(!usd||!eur)return out({...responseBase,ready:false,reason:"TGJU data format invalid"});
  const payload={ready:true,USD:usd,EUR:eur,adjustedUSD:Math.round(usd*1.05),adjustedEUR:Math.round(eur*1.05),
   fetchedAt:new Date().toISOString(),feed:"call1.tgju.org/ajax.json"};
  await cache.put(key,new Response(JSON.stringify(payload),{headers:{"Cache-Control":"public,max-age=1800"}}));
  return out({...responseBase,...payload,cached:false});
 }catch{return out({...responseBase,ready:false,reason:"Unable to verify TGJU rates"});}
}

// Optional live-source integration for the generator catalog.
// No credentials, prices, or FX rates are invented: everything is sourced or configured.
const generatorQueries={
 gas:"gas generator Jenbacher Caterpillar",
 diesel:"industrial diesel generator",
 small:"portable gasoline inverter generator"
};
async function generatorCatalog(request,env){
 const type=new URL(request.url).searchParams.get("type")||"gas";
 if(!Object.prototype.hasOwnProperty.call(generatorQueries,type))return respond(400,"گروه ژنراتور نامعتبر است.");
 const tgjuResponse=await tgjuFx(request);
 const tgju=await tgjuResponse.json();
 const activeRates=tgju.ready?{USD:tgju.USD,EUR:tgju.EUR}:{};
 const state={ok:true,type,provider:"ebay",connected:false,priceReady:tgju.ready,fxSource:"TGJU",fxAdjustmentPercent:5,
  fxFetchedAt:tgju.fetchedAt||null,markupPercent:10,items:[],
  note:"قیمت‌ها فقط برآورد اولیه از آگهی‌های خارجی هستند؛ حمل، گمرک و تأیید تأمین جداگانه بررسی می‌شوند."};
 if(!env.EBAY_CLIENT_ID||!env.EBAY_CLIENT_SECRET)return out(state);
 try{
  const basic=btoa(env.EBAY_CLIENT_ID+":"+env.EBAY_CLIENT_SECRET);
  const auth=await fetch("https://api.ebay.com/identity/v1/oauth2/token",{
   method:"POST",headers:{"Authorization":"Basic "+basic,"Content-Type":"application/x-www-form-urlencoded"},
   body:"grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope"
  });
  if(!auth.ok)return out({...state,note:"دسترسی API منبع هنوز تأیید یا فعال نشده است."});
  const token=(await auth.json()).access_token;
  if(!token)return out(state);
  const url=new URL("https://api.ebay.com/buy/browse/v1/item_summary/search");
  url.searchParams.set("q",generatorQueries[type]);
  url.searchParams.set("limit","20");
  url.searchParams.set("filter","buyingOptions:{FIXED_PRICE}");
  const response=await fetch(url.toString(),{
   headers:{"Authorization":"Bearer "+token,"X-EBAY-C-MARKETPLACE-ID":"EBAY_US","Accept":"application/json"}
  });
  if(!response.ok)return out({...state,note:"منبع پاسخ قیمت معتبر نداد. استعلام فعال است."});
  const data=await response.json();
  const items=[];
  for(const item of data.itemSummaries||[]){
   const price=Number(item.price?.value),currency=item.price?.currency;
   const dest=String(item.itemWebUrl||"");
   if(!Number.isFinite(price)||price<=0||!["USD","EUR"].includes(currency)||!/^https:\/\/(www\.)?ebay\.com\//i.test(dest))continue;
   const fx=Number(activeRates[currency]);
   const estimatedToman=Number.isFinite(fx)&&fx>0?Math.round(price*fx*1.05*1.10):null;
   items.push({title:clean(item.title,160),source:"eBay",url:dest,image:/^https:\/\//.test(item.image?.imageUrl||"")?item.image.imageUrl:null,
    originalPrice:price,currency,estimatedToman});
   if(items.length>=6)break;
  }
  return out({...state,connected:true,items});
 }catch{return out({...state,note:"اتصال موقتاً در دسترس نیست؛ از استعلام استفاده کنید."});}
}

export default {
 async fetch(request,env,ctx){
  const u=new URL(request.url);
  if(u.pathname==="/api/fx"&&request.method==="GET")return tgjuFx(request);
  if(u.pathname==="/api/generators"&&request.method==="GET")return generatorCatalog(request,env);
  if(u.pathname==="/api/rfq/status"&&request.method==="GET"){
   return out({ready:Boolean(env.DB&&env.RATE_LIMIT_SECRET&&env.TURNSTILE_SECRET&&env.TURNSTILE_SITE_KEY),turnstileSiteKey:env.TURNSTILE_SITE_KEY||null});
  }
  if(u.pathname==="/api/rfq"&&request.method==="POST"){
   try{return await submit(request,env,ctx);}catch(e){console.error("RFQ write failed");return respond(500,"ثبت درخواست انجام نشد. از واتساپ استفاده کنید.");}
  }
  if(u.pathname.startsWith("/api/"))return respond(404,"مسیر یافت نشد.");
  return env.ASSETS.fetch(request);
 }
};
