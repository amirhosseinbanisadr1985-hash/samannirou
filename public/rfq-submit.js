// Optional server-side request capture enhancement.
// Falls back to existing WhatsApp workflow until Cloudflare D1 and Turnstile are configured.
document.addEventListener("DOMContentLoaded",async()=>{
 const form=document.querySelector("#rfqForm"),panel=document.querySelector("#rfqResult");
 if(!form||!panel)return;
 let state;
 try{
  const response=await fetch("/api/rfq/status",{headers:{"Accept":"application/json"},cache:"no-store"});
  if(!response.ok)return;
  state=await response.json();
 }catch{return}
 if(!state?.ready||!state.turnstileSiteKey)return;
 const consentLabel=document.createElement("label");
 consentLabel.className="rfq-consent";
 const consent=document.createElement("input");consent.type="checkbox";consent.id="rfqConsent";
 const consentText=document.createElement("span");
 consentText.textContent="با ارسال درخواست و نگهداری اطلاعات تماس برای پاسخ‌گویی موافقم. ";
 const policy=document.createElement("a");policy.href="privacy.html";policy.textContent="سیاست حریم خصوصی";
 consentLabel.append(consent,consentText,policy);
 form.append(consentLabel);
 const turnstileArea=document.createElement("div");
 turnstileArea.id="rfqTurnstile";
 form.append(turnstileArea);
 const send=document.createElement("button");send.type="button";send.className="btn primary";
 send.textContent="ثبت درخواست در سامانه و دریافت کد پیگیری";
 const status=document.createElement("p");status.className="muted";status.setAttribute("role","status");
 panel.append(send,status);
 let widgetId=null;
 const apiScript=document.createElement("script");apiScript.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";apiScript.async=true;apiScript.defer=true;
 apiScript.onload=()=>{widgetId=window.turnstile?.render("#rfqTurnstile",{sitekey:state.turnstileSiteKey,theme:"auto"})??null;};
 document.head.append(apiScript);
 send.addEventListener("click",async()=>{
  if(!form.reportValidity())return;
  if(!consent.checked){status.textContent="برای ثبت اطلاعات در سامانه ابتدا رضایت خود را تأیید کنید.";return}
  const token=widgetId!==null?window.turnstile?.getResponse(widgetId):null;
  if(!token){status.textContent="لطفاً تأیید امنیتی را انجام دهید.";return}
  const data=new FormData(form);
  const payload={
   requester:data.get("requester")||"",contact:data.get("contact")||"",
   item:data.get("item")||"",equipment:data.get("equipment")||"",
   partNumber:data.get("part")||"",quantity:Number(data.get("qty")),
   city:data.get("city")||"",details:data.get("details")||"",
   consent:true,turnstileToken:token,website:""
  };
  send.disabled=true;status.textContent="در حال ثبت درخواست...";
  try{
   const response=await fetch("/api/rfq",{method:"POST",
     headers:{"content-type":"application/json"},
     body:JSON.stringify(payload)});
   const result=await response.json();
   if(!response.ok||!result.ok){status.textContent=result.message||"ثبت انجام نشد. از واتساپ استفاده کنید.";return}
   status.textContent="درخواست شما ثبت شد. کد پیگیری: "+result.id;
   const code=document.createElement("strong");code.textContent="کد پیگیری: "+result.id;
   panel.prepend(code);
   send.remove(); // avoid duplicate submission
  }catch{status.textContent="اتصال به سامانه ممکن نبود؛ از واتساپ استفاده کنید.";}
  finally{send.disabled=false;if(widgetId!==null)window.turnstile?.reset(widgetId)}
 });
});
