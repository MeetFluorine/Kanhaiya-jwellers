/* Kanhaiya Jewellers and Bartan Dukan — Phase 1
   Demo/local mode until client-owned Supabase is connected (see README).
   Production data rules: scoped queries only (current period / one customer),
   select only needed columns, no polling, soft delete, audit log. */
(function(){
"use strict";
const CFG=window.KJ_CONFIG, SHOP=CFG.shop;
try{Object.assign(SHOP,JSON.parse(localStorage.getItem("kj_shop_override")||"{}"))}catch(e){}
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fin=n=>{const v=Number(n);return Number.isFinite(v)?v:0};
const round2=n=>Math.round((fin(n)+Number.EPSILON)*100)/100;
const inr=n=>"₹"+fin(n).toLocaleString("en-IN",{maximumFractionDigits:2});
const istKey=d=>{const x=d instanceof Date?d:new Date(d);return isNaN(x)?"":x.toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"})};
const today=()=>istKey(new Date());
const fmtDateIST=v=>{if(!v)return "—";const d=new Date(String(v).includes("T")?v:v+"T00:00:00+05:30");return isNaN(d)?String(v):d.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"})};
const fmtDateTimeIST=v=>{const d=new Date(v);return isNaN(d)?String(v||"—"):d.toLocaleString("en-IN",{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit",hour12:true,timeZone:"Asia/Kolkata"})};
const phone10=v=>{let d=String(v||"").replace(/\D/g,"");if(d.length===12&&d.startsWith("91"))d=d.slice(2);if(d.length===11&&d.startsWith("0"))d=d.slice(1);return d};
const validMobile=v=>/^[6-9]\d{9}$/.test(phone10(v));
const statusLabel=v=>String(v||"").replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase());
function confirmDialog(title,msg,btn){return new Promise(resolve=>{document.querySelector(".kj-confirm-overlay")?.remove();
 const ov=document.createElement("div");ov.className="kj-confirm-overlay no-print";
 ov.innerHTML=`<div class="kj-confirm-card" role="alertdialog" aria-modal="true"><h3>${esc(title)}</h3><p class="muted">${esc(msg)}</p><div class="kj-confirm-btns"><button type="button" class="btn" data-c-no>Cancel</button><button type="button" class="btn gold" data-c-yes>${esc(btn||"Confirm")}</button></div></div>`;
 document.body.appendChild(ov);const done=v=>{ov.remove();document.removeEventListener("keydown",onKey);resolve(v)};
 const onKey=e=>{if(e.key==="Escape")done(false)};document.addEventListener("keydown",onKey);
 ov.querySelector("[data-c-no]").onclick=()=>done(false);ov.querySelector("[data-c-yes]").onclick=()=>done(true);
 ov.onclick=e=>{if(e.target===ov)done(false)};ov.querySelector("[data-c-no]").focus()})}
const uid=p=>p+"-"+Math.random().toString(36).slice(2,9);
const LIM=CFG.limits||{pageSize:50,customerHistoryLimit:50,photoMaxBytes:102400,photoMaxDimension:1200,thumbMaxBytes:25600,thumbMaxDimension:400};
// Photo compression: resize + JPEG re-encode until under target bytes.
// Production: upload compressed file + thumbnail to Supabase Storage with
// cacheControl "31536000" (1 year); lists show thumbnail, original on click only.
// Never store base64 photos in database rows (that was the Store Issue egress trap).
async function compressPhoto(file,maxDim,maxBytes){
 const bmp=await createImageBitmap(file);
 const scale=Math.min(1,maxDim/Math.max(bmp.width,bmp.height));
 const canvas=document.createElement("canvas");
 canvas.width=Math.round(bmp.width*scale);canvas.height=Math.round(bmp.height*scale);
 canvas.getContext("2d").drawImage(bmp,0,0,canvas.width,canvas.height);
 let quality=0.82,blob=null;
 for(let i=0;i<6;i++){blob=await new Promise(r=>canvas.toBlob(r,"image/jpeg",quality));
  if(blob.size<=maxBytes||quality<=0.4)break;quality-=0.12}
 return blob;
}
window.KJ_COMPRESS_PHOTO=compressPhoto;
const token=()=>[...crypto.getRandomValues(new Uint8Array(24))].map(b=>b.toString(16).padStart(2,"0")).join("");

const seed={
 rates:{k24:7850,k22:7200,k18:5900,silver:95,updated:today()},
 customers:[
  {id:"c1",name:"Sunita Devi",phone:"9876543210",address:"Ladniya",token:"demo-sunita-7f3a9c21e8b44d0aa51c",deleted:false},
  {id:"c2",name:"Priya Sharma",phone:"9876543211",address:"Jaynagar",token:"demo-priya-2b8e41f09a6c4d77b3e1",deleted:false},
  {id:"c3",name:"Ramesh Kumar",phone:"9876543212",address:"Madhubani",token:"demo-ramesh-91ac04d72e5f48b0c6d2",deleted:false}],
 stock:[
  {id:"s1",sku:"KJ-G001",name:"22K Gold Necklace",category:"gold",purity:"22K",huid:"",hsn:"7113",weight:12.5,qty:3,rate:96500,gst:3,deleted:false},
  {id:"s2",sku:"KJ-G002",name:"22K Gold Ring",category:"gold",purity:"22K",huid:"",hsn:"7113",weight:4.2,qty:8,rate:32400,gst:3,deleted:false},
  {id:"s3",sku:"KJ-S001",name:"Silver Payal Pair",category:"silver",purity:"Silver",huid:"",hsn:"7113",weight:45,qty:12,rate:5200,gst:3,deleted:false},
  {id:"s4",sku:"KJ-U001",name:"Steel Dinner Set (Bartan)",category:"utensil",purity:"",huid:"",hsn:"7323",weight:0,qty:20,rate:2850,gst:18,deleted:false},
  {id:"s5",sku:"KJ-U002",name:"Brass Pooja Thali Set",category:"utensil",purity:"",huid:"",hsn:"7418",weight:0,qty:2,rate:1650,gst:18,deleted:false}],
 invoices:[
  {id:"inv1",no:"KJ-1001",date:today(),customerId:"c1",customerName:"Sunita Devi",phone:"9876543210",address:"Ladniya",items:[{description:"22K Gold Necklace",hsn:"7113",qty:1,rate:96500,gst:3,amount:96500}],taxable:96500,cgst:1447.5,sgst:1447.5,round:0,total:99395,paid:34435,paymentMode:"mixed",status:"issued",deleted:false}],
 payments:[{id:"p1",customerId:"c1",invoiceNo:"KJ-1001",amount:34435,mode:"upi",date:today(),note:"Part payment"}],
 girvi:[{id:"g1",customerId:"c2",customerName:"Priya Sharma",item:"Gold bangle pair",weight:18.4,loan:65000,interest:1.5,due:"2027-01-15",status:"active",deleted:false}],
 schemes:[{id:"sch1",customerId:"c2",customerName:"Priya Sharma",monthly:5000,totalMonths:12,paidMonths:8,nextDue:"2027-01-05",status:"active",deleted:false}],
 karigar:[{id:"k1",name:"Sample Karigar",work:"Ring making order",weightGiven:20,weightReceived:0,amount:6000,due:"2027-01-03",status:"given",deleted:false}],
 orders:[{id:"o1",customerId:"c3",customerName:"Ramesh Kumar",phone:"9876543212",item:"Silver payal repair",advance:500,estimate:1500,due:today(),status:"ready",deleted:false}],
 audit:[], offlineQueue:[], invoiceSeq:1002, estimates:[], vouchers:[], cashbook:[]
};
const DEMO = CFG.demoMode || new URLSearchParams(location.search).get("demo")==="1";
const LIVE = !DEMO && window.KJ_API && window.KJ_API.enabled;
const emptyDb=()=>({rates:{k24:0,k22:0,k18:0,silver:0,updated:"—"},customers:[],stock:[],invoices:[],payments:[],girvi:[],schemes:[],karigar:[],orders:[],audit:[],offlineQueue:[],invoiceSeq:1001,estimates:[],vouchers:[],cashbook:[],khata:{},totals:null});
let db;
if(LIVE){db=emptyDb();try{db.offlineQueue=JSON.parse(localStorage.getItem("kj_offline_queue")||"[]")}catch(e){}}
else{try{db=JSON.parse(localStorage.getItem("kj_db_v1"))||structuredClone(seed)}catch(e){db=structuredClone(seed)}}
let session=LIVE?null:JSON.parse(sessionStorage.getItem("kj_session")||"null");
let adminLoaded=false, adminLoading=false, adminLoadError="", adminLoadWarnings=[];
let adminTab="dashboard", notice="", noticeKind="error";
let recoveryTokens=null, recoveryError="";
// ---- Login: mobile-or-email ID + same-browser passcode quick unlock ----
// Full login (mobile/email + password) is required on a new browser and
// again after FULL_LOGIN_MS. Within that window, on THIS browser only, a
// 4-6 digit passcode unlocks after Logout/Lock or PASS_IDLE_MS inactivity.
// Passcode is stored only as a PBKDF2 hash (never plain). 5 wrong tries
// wipe the passcode + stored session and force a full login.
const AUTH_CFG=CFG.login||{};
const PASS_IDLE_MS=(AUTH_CFG.passcodeIdleMinutes||30)*60000;
const FULL_LOGIN_HOURS=AUTH_CFG.fullLoginHours||8;
const FULL_LOGIN_MS=FULL_LOGIN_HOURS*3600000;
const lsGet=k=>{try{return JSON.parse(localStorage.getItem(k)||"null")}catch(e){return null}};
const lsSet=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
let authMeta=lsGet("kj_auth_meta");   // {userKey,name,role,fullAuthAt,lastActiveAt,locked}
let passRec=lsGet("kj_passcode");     // {salt,hash,iter,userKey,name,role,setAt,attempts}
let passcodePromptSkipped=false, forceFullLogin=false;
function loginEmailFor(input){
 const raw=String(input||"").trim();
 if(raw.includes("@"))return raw.toLowerCase();
 const map={};
 [SHOP.whatsapp,SHOP.mobile2].forEach(n=>{if(n&&AUTH_CFG.ownerEmail)map[phone10(n)]=String(AUTH_CFG.ownerEmail).toLowerCase()});
 (AUTH_CFG.users||[]).forEach(u=>{if(u&&u.mobile&&u.email)map[phone10(u.mobile)]=String(u.email).toLowerCase()});
 return map[phone10(raw)]||null;
}
function currentUserKey(){
 if(LIVE){const st=window.KJ_API.session();return st&&st.user?String(st.user.id||st.user.email||""):""}
 return session?String(session.role||""):"";
}
function markFullAuth(){
 const key=currentUserKey();
 if(passRec&&passRec.userKey&&key&&passRec.userKey!==key){passRec=null;lsSet("kj_passcode",null)}
 const now=Date.now();
 authMeta={userKey:key,name:session?session.name:"",role:session?session.role:"",fullAuthAt:now,lastActiveAt:now,locked:false};
 lsSet("kj_auth_meta",authMeta);forceFullLogin=false;passcodePromptSkipped=false;
}
function touchActivity(){
 if(!session||!authMeta||authMeta.locked)return;
 const now=Date.now();
 if(now-(authMeta.lastActiveAt||0)>60000){authMeta.lastActiveAt=now;lsSet("kj_auth_meta",authMeta)}
}
["click","keydown","touchstart"].forEach(ev=>document.addEventListener(ev,touchActivity,{passive:true}));
const hasStoredSession=()=>LIVE?!!window.KJ_API.session():!!sessionStorage.getItem("kj_session");
const fullLoginExpired=()=>!!(authMeta&&authMeta.fullAuthAt&&Date.now()-authMeta.fullAuthAt>=FULL_LOGIN_MS);
const idleTooLong=()=>!!(authMeta&&Date.now()-(authMeta.lastActiveAt||0)>PASS_IDLE_MS);
function quickUnlockAvailable(){
 return !!(passRec&&authMeta&&authMeta.fullAuthAt&&!fullLoginExpired()&&hasStoredSession()
  &&(!passRec.userKey||!authMeta.userKey||passRec.userKey===authMeta.userKey));
}
const b64=bytes=>btoa(String.fromCharCode.apply(null,[...bytes]));
const unb64=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
async function hashPasscode(pin,saltB64,iter){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(String(pin)),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:unb64(saltB64),iterations:iter,hash:"SHA-256"},key,256);
 return b64(new Uint8Array(bits));
}
async function setPasscode(pin){
 if(!/^\d{4,6}$/.test(String(pin)))throw new Error("Passcode must be 4 to 6 digits.");
 const salt=b64(crypto.getRandomValues(new Uint8Array(16))),iter=120000;
 passRec={salt,hash:await hashPasscode(pin,salt,iter),iter,
  userKey:currentUserKey()||(authMeta&&authMeta.userKey)||"",
  name:session?session.name:"",role:session?session.role:"",setAt:Date.now(),attempts:0};
 lsSet("kj_passcode",passRec);
}
async function verifyPasscode(pin){
 if(!passRec)return false;
 const h=await hashPasscode(pin,passRec.salt,passRec.iter||120000);
 let diff=h.length^passRec.hash.length;
 for(let i=0;i<Math.min(h.length,passRec.hash.length);i++)diff|=h.charCodeAt(i)^passRec.hash.charCodeAt(i);
 return diff===0;
}
function clearStoredSession(){
 if(LIVE){try{const pr=window.KJ_API.signOut();if(pr&&pr.catch)pr.catch(()=>{})}catch(e){}
  if(window.KJ_API.clearSession)window.KJ_API.clearSession()}
 sessionStorage.removeItem("kj_session");
}
function expireStoredSession(msg){
 clearStoredSession();session=null;adminLoaded=false;adminLoadError="";authMeta=null;lsSet("kj_auth_meta",null);
 forceFullLogin=false;notice=msg||"For safety, please login with your mobile / email and password.";noticeKind="error";
}
function fullLogout(msg){
 clearStoredSession();session=null;adminLoaded=false;adminLoadError="";
 authMeta=null;passRec=null;lsSet("kj_auth_meta",null);lsSet("kj_passcode",null);
 forceFullLogin=false;notice=msg||"";noticeKind=msg?"error":"success";renderAdmin();
}
function lockNow(){
 if(!passRec||!authMeta){fullLogout();return}
 authMeta.locked=true;authMeta.lastActiveAt=Date.now();lsSet("kj_auth_meta",authMeta);
 session=null;adminLoaded=false;notice="";noticeKind="error";renderAdmin();
}
// Local-only idle watcher (no network): lock after inactivity, force full
// login after the full-login window. Activity resets lastActiveAt above.
const _idleTimer=setInterval(()=>{
 if(!session||!authMeta||!location.hash.startsWith("#/admin"))return;
 if(fullLoginExpired()){expireStoredSession(`${FULL_LOGIN_HOURS} hours complete — please login again with your mobile / email and password.`);renderAdmin()}
 else if(passRec&&idleTooLong())lockNow();
},60000);
if(_idleTimer&&_idleTimer.unref)_idleTimer.unref();
function renderPasscode(){
 const name=(authMeta&&authMeta.name)||(passRec&&passRec.name)||SHOP.owner;
 const left=passRec?Math.max(0,5-(passRec.attempts||0)):0;
 $("#app").innerHTML=`<main class="login-wrap"><form class="login" id="passcodeForm">${loginHead("Welcome back, "+esc(name),"Enter your passcode to unlock the admin panel on this browser.")}
 ${notice?`<div class="notice ${noticeKind}">${esc(notice)}</div>`:""}
 <div class="field"><label>Passcode</label><div class="input-wrap pass-wrap"><span class="input-ic">${icon("lock")}</span><input name="pin" type="password" required inputmode="numeric" pattern="[0-9]*" minlength="4" maxlength="6" autocomplete="off" placeholder="Passcode" style="text-align:center;letter-spacing:.35em;font-size:20px"></div></div>
 ${left<5?`<p class="muted" style="font-size:13px;text-align:center">${left} attempt${left===1?"":"s"} left before full login is required.</p>`:""}
 <div class="actions"><button class="btn gold login-btn">Unlock</button></div>
 <a class="login-back" href="#/admin" id="usePassword">Login with mobile / email &amp; password instead</a>
 <a class="login-back" href="#/admin" id="fullSignOut" style="margin-top:10px;font-size:13px">Sign out completely (removes passcode)</a>
 <p class="login-secure">${icon("shield")} Quick unlock works only on this browser</p></form></main>`;
 const pin=$("#passcodeForm [name=pin]");if(pin)pin.focus();
 $("#usePassword").onclick=e=>{e.preventDefault();forceFullLogin=true;notice="";renderAdmin()};
 $("#fullSignOut").onclick=e=>{e.preventDefault();fullLogout("Signed out completely. Login with your mobile / email and password.")};
 $("#passcodeForm").onsubmit=async e=>{e.preventDefault();
  const val=String(new FormData(e.target).get("pin")||"").trim();
  let ok=false;try{ok=await verifyPasscode(val)}catch(err){ok=false}
  if(!ok){
   passRec.attempts=(passRec.attempts||0)+1;lsSet("kj_passcode",passRec);
   if(passRec.attempts>=5){fullLogout("Too many wrong passcode attempts. Please login with your mobile / email and password.");return}
   notice="Wrong passcode. Please try again.";noticeKind="error";renderPasscode();return;
  }
  passRec.attempts=0;lsSet("kj_passcode",passRec);
  authMeta.locked=false;authMeta.lastActiveAt=Date.now();lsSet("kj_auth_meta",authMeta);
  notice="";noticeKind="error";
  if(!LIVE){try{session=JSON.parse(sessionStorage.getItem("kj_session")||"null")}catch(err){session=null}
   if(session)audit("unlock","admin",session.role)}
  else audit("unlock","admin",authMeta.role||"");
  renderAdmin()};
}
function passcodeBanner(){
 if(!session||passRec||passcodePromptSkipped)return "";
 return `<form id="passcodeSetForm" class="card" style="margin-bottom:18px;border:1.5px solid var(--gold2)">
 <h3>Set a quick-unlock passcode</h3>
 <p class="muted">On this browser, unlock with a 4–6 digit passcode after logout or ${Math.round(PASS_IDLE_MS/60000)} minutes idle — no need to type mobile/email and password every time. After ${Math.round(FULL_LOGIN_MS/3600000)} hours, full login will be asked again. On any other browser, full login is always required.</p>
 <div class="form"><div class="field"><label>New passcode</label><input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" minlength="4" maxlength="6" autocomplete="off" placeholder="4–6 digits" required></div>
 <div class="field"><label>Confirm passcode</label><input name="pin2" type="password" inputmode="numeric" pattern="[0-9]*" minlength="4" maxlength="6" autocomplete="off" placeholder="Type again" required></div></div>
 <div class="toolbar"><button class="btn gold">Set Passcode</button><button type="button" class="btn" id="passcodeSkip">Skip for now</button></div></form>`;
}
function bindPasscodeForm(formId){
 const f=document.getElementById(formId);if(!f)return;
 const skip=f.querySelector("#passcodeSkip");if(skip)skip.onclick=()=>{passcodePromptSkipped=true;renderAdmin()};
 f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.target);
  const pin=String(fd.get("pin")||"").trim(),pin2=String(fd.get("pin2")||"").trim();
  if(pin!==pin2){notice="Error: Both passcodes do not match. Please type again.";renderAdmin();return}
  try{await setPasscode(pin);audit("update","passcode",session.role,"quick-unlock set");
   notice="Quick-unlock passcode set for this browser.";noticeKind="success"}
  catch(err){notice="Error: "+err.message}
  renderAdmin()};
}

function save(){if(LIVE){localStorage.setItem("kj_offline_queue",JSON.stringify(db.offlineQueue));return}localStorage.setItem("kj_db_v1",JSON.stringify(db))}
function audit(action,entity,id,detail){if(LIVE){window.KJ_API.audit(action,entity,id,detail);return}db.audit.unshift({at:new Date().toISOString(),by:session?session.name:"public",action,entity,id,detail:detail||""});db.audit=db.audit.slice(0,300);save()}
function customerBalance(cid){
 if(LIVE&&db.khata[cid])return Math.max(0,db.khata[cid].totalPurchases-db.khata[cid].totalPaid);
 const inv=db.invoices.filter(i=>i.customerId===cid&&!i.deleted&&i.status==="issued").reduce((a,i)=>a+i.total,0);
 const pay=db.payments.filter(p=>p.customerId===cid).reduce((a,p)=>a+p.amount,0);
 return Math.max(0,inv-pay);
}
// ---- Live data loading: capped 50-row scoped queries only, on user action ----
const num=v=>fin(v);
// ---- Auto IBJA rate (official India rate) ----
// Priority: owner manual rate saved TODAY > IBJA auto rate > owner old rate
// > last cached IBJA rate. Fetch only on page load, localStorage 60 min.
let ownerRates=null, autoRates=null, ratesLoading=true;
const istToday=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
function rateLabel(r){return r&&r.source?r.source+" · "+r.updated:""}
function applyEffectiveRates(){
 const ownerToday=ownerRates&&ownerRates.k22>0&&ownerRates.updated===istToday();
 const eff=ownerToday?{...ownerRates,source:"Shop rate"}
  :autoRates?{...autoRates.rates,updated:autoRates.label,source:autoRates.source}
  :ownerRates&&ownerRates.k22>0?{...ownerRates,source:"Shop rate"}:null;
 if(eff)db.rates=eff;
 return eff;
}
async function loadAutoRates(force){
 if(DEMO||!CFG.rates||!CFG.rates.auto)return null;
 const ttl=(CFG.rates.refreshMinutes||60)*60000;
 try{
  const cached=JSON.parse(localStorage.getItem("kj_ibja_rates")||"null");
  if(cached&&cached.rates&&Date.now()-cached.fetchedAtMs<ttl&&!force){autoRates=cached;return cached}
 }catch(e){}
 try{
  const res=await fetch(CFG.rates.endpoint,{headers:{Accept:"application/json"},signal:typeof AbortSignal!=="undefined"&&AbortSignal.timeout?AbortSignal.timeout(8000):undefined});
  if(!res.ok)throw new Error("rate fetch "+res.status);
  const j=await res.json();
  if(!j.ok||!j.rates||!(j.rates.k22>0))throw new Error("bad rate payload");
  const label="Latest IBJA "+j.session+" rate";
  autoRates={rates:j.rates,source:j.source||CFG.rates.sourceLabel,session:j.session,label,fetchedAtMs:Date.now()};
  try{localStorage.setItem("kj_ibja_rates",JSON.stringify(autoRates))}catch(e){}
  return autoRates;
 }catch(e){
  try{const cached=JSON.parse(localStorage.getItem("kj_ibja_rates")||"null");if(cached&&cached.rates){autoRates=cached;return cached}}catch(_){}
  return null;
 }
}
async function loadAdminData(){
 const api=window.KJ_API, L=LIM.pageSize;
 loadAutoRates().then(()=>{applyEffectiveRates();if(adminLoaded&&location.hash.startsWith('#/admin'))renderAdmin()});
 // allSettled, not Promise.all: ONE failing/slow section (missing grant,
 // RLS, a view error) must never hold the whole dashboard on the skeleton.
 // Failed sections open empty and are named in a notice; only a total
 // failure (or auth rejection on the core tables) blocks login.
 const _specs=[["customers"],["stock"],["invoices"],["payments"],["girvi"],["schemes"],["khata"],["totals"],["settings"]];
 const _results=await Promise.allSettled([
  api.list("customers",{select:"id,name,phone,address,public_token,deleted_at",order:"created_at.desc",limit:L}),
  api.list("stock_items",{select:"id,sku,name,category,purity,huid,hsn,weight_grams,qty,rate,gst_percent,photo_thumb_url,public_visible,deleted_at",order:"created_at.desc",limit:L})
   .catch(()=>api.list("stock_items",{select:"id,sku,name,category,purity,huid,hsn,weight_grams,qty,rate,gst_percent,photo_thumb_url,deleted_at",order:"created_at.desc",limit:L})),
  api.list("invoices",{select:"id,invoice_no,customer_id,customer_name,customer_phone,customer_address,taxable_amount,cgst_amount,sgst_amount,round_off,grand_total,amount_paid,payment_mode,status,created_at,deleted_at",order:"created_at.desc",limit:L}),
  api.list("payments",{select:"id,customer_id,invoice_id,amount,mode,note,created_at,deleted_at",order:"created_at.desc",limit:L}),
  api.list("girvi",{select:"id,customer_id,customer_name,item_description,weight_grams,loan_amount,interest_percent_monthly,due_date,status,deleted_at",order:"created_at.desc",limit:L}),
  api.list("gold_schemes",{select:"id,customer_id,customer_name,monthly_amount,months_total,months_paid,next_due_date,status,deleted_at",order:"created_at.desc",limit:L}),
  api.list("customer_khata_summary",{select:"customer_id,total_purchases,total_paid",limit:L}),
  api.list("shop_totals",{select:"invoice_count,total_sales,gst_collected",limit:1}),
  api.list("shop_settings",{select:"shop_name,owner_name,address,gstin,whatsapp,mobile2,rate_24k,rate_22k,rate_18k,rate_silver,rate_updated_at",id:"eq.1",limit:1}).catch(()=>api.list("shop_settings",{select:"rate_24k,rate_22k,rate_18k,rate_silver,rate_updated_at",id:"eq.1",limit:1}))
 ]);
 const _get=i=>_results[i].status==="fulfilled"?(_results[i].value||[]):[];
 adminLoadWarnings=_specs.filter((x,i)=>_results[i].status==="rejected").map(x=>x[0]);
 const _authFail=[0,2].every(i=>_results[i].status==="rejected"&&[401,403].includes(_results[i].reason&&_results[i].reason.status));
 if(adminLoadWarnings.length===_specs.length||_authFail)throw (_results[0].reason||new Error("Shop data could not be loaded."));
 const [customers,stock,invoices,payments,girvi,schemes,khata,totals,settings]=_specs.map((x,i)=>_get(i));
 // Items for the latest 10 bills only (50-row cap); older bills lazy-load
 // their items on Preview/Download/Delete (ensureInvoiceItems).
 const invIds=invoices.slice(0,10).map(i=>i.id);
 let items=[];
 if(invIds.length){try{items=await api.list("invoice_items",{select:"invoice_id,stock_item_id,description,hsn,qty,rate,weight_grams,purity,making_charge,making_percent,wastage_percent,wastage_charge,hallmark_charge,gst_percent,amount,huid",invoice_id:"in.("+invIds.join(",")+")",limit:L})}
  catch(e){try{items=await api.list("invoice_items",{select:"invoice_id,stock_item_id,description,hsn,qty,rate,weight_grams,purity,making_charge,gst_percent,amount",invoice_id:"in.("+invIds.join(",")+")",limit:L})}catch(_){items=[];adminLoadWarnings.push("bill items")}}}
 const stockById={};stock.forEach(x=>stockById[x.id]=x);
 const itemsBy={};items.forEach(x=>{(itemsBy[x.invoice_id]=itemsBy[x.invoice_id]||[]).push({stockId:x.stock_item_id||"",description:x.description,hsn:x.hsn,qty:num(x.qty),rate:num(x.rate),gst:num(x.gst_percent),weight:x.weight_grams||"",purity:x.purity||"",making:num(x.making_charge),makingPct:num(x.making_percent),wastagePct:num(x.wastage_percent),wastage:num(x.wastage_charge),hallmark:num(x.hallmark_charge),huid:x.huid||(stockById[x.stock_item_id]||{}).huid||"",amount:num(x.amount)})});
 const invNo={};invoices.forEach(i=>invNo[i.id]=i.invoice_no);
 db.customers=customers.map(c=>({id:c.id,name:c.name,phone:c.phone||"",address:c.address||"",token:c.public_token,deleted:!!c.deleted_at}));
 db.stock=stock.map(x=>({id:x.id,sku:x.sku||"",name:x.name,category:x.category,purity:x.purity||"",huid:x.huid||"",hsn:x.hsn,weight:num(x.weight_grams),qty:num(x.qty),rate:num(x.rate),gst:num(x.gst_percent),thumb:x.photo_thumb_url||"",publicVisible:!!x.public_visible,deleted:!!x.deleted_at}));
 db.invoices=invoices.map(i=>({id:i.id,no:i.invoice_no,date:istKey(i.created_at),createdAt:i.created_at,customerId:i.customer_id,customerName:i.customer_name,phone:i.customer_phone||"",address:i.customer_address||"",items:itemsBy[i.id]||[],taxable:num(i.taxable_amount),cgst:num(i.cgst_amount),sgst:num(i.sgst_amount),round:num(i.round_off),total:num(i.grand_total),paid:num(i.amount_paid),paymentMode:i.payment_mode||"",status:i.status,deleted:!!i.deleted_at})).reverse();
 db.payments=payments.filter(x=>!x.deleted_at).map(x=>({id:x.id,customerId:x.customer_id,invoiceNo:invNo[x.invoice_id]||"Khata payment",amount:num(x.amount),mode:x.mode||"",date:istKey(x.created_at),note:x.note||""})).reverse();
 db.girvi=girvi.map(g=>({id:g.id,customerId:g.customer_id,customerName:g.customer_name,item:g.item_description,weight:num(g.weight_grams),loan:num(g.loan_amount),interest:num(g.interest_percent_monthly),due:g.due_date||"",status:g.status,deleted:!!g.deleted_at}));
 db.schemes=schemes.map(x=>({id:x.id,customerId:x.customer_id,customerName:x.customer_name,monthly:num(x.monthly_amount),totalMonths:x.months_total,paidMonths:x.months_paid,nextDue:x.next_due_date||"",status:x.status,deleted:!!x.deleted_at}));
 db.khata={};khata.forEach(k=>db.khata[k.customer_id]={totalPurchases:num(k.total_purchases),totalPaid:num(k.total_paid)});
 db.totals=totals&&totals[0]?{count:num(totals[0].invoice_count),sales:num(totals[0].total_sales),gst:num(totals[0].gst_collected)}:null;
 // Optional new tables load in the BACKGROUND (see loadOptionalTables
 // below): estimates/vouchers/cashbook must never delay the dashboard,
 // whatever their grants/RLS state.
 const st=settings&&settings[0];
 if(st&&st.shop_name){SHOP.name=st.shop_name;if(st.owner_name)SHOP.owner=st.owner_name;if(st.address)SHOP.address=st.address;
  if(st.gstin)SHOP.gstin=st.gstin;if(st.whatsapp)SHOP.whatsapp=String(st.whatsapp);if(st.mobile2)SHOP.mobile2=String(st.mobile2)}
 if(st){ownerRates={k24:num(st.rate_24k),k22:num(st.rate_22k),k18:num(st.rate_18k),silver:num(st.rate_silver),updated:st.rate_updated_at?new Date(st.rate_updated_at).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}):"—"};applyEffectiveRates()}
 const seqs=invoices.map(i=>parseInt(String(i.invoice_no).replace(/\D/g,""),10)).filter(Boolean);
 db.invoiceSeq=seqs.length?Math.max.apply(null,seqs)+1:1001;
 adminLoaded=true;
 loadOptionalTables(api,L);
 // A load that finished after the watchdog fired: clear the error screen.
 if(adminLoadError){adminLoadError="";if(location.hash.startsWith("#/admin"))renderAdmin()}
}
async function loadOptionalTables(api,L){
 try{
  const [vR,cbR,esR,kR,oR,aR]=await Promise.allSettled([
   api.list("old_gold_vouchers",{select:"id,voucher_no,customer_id,customer_name,weight_grams,rate,amount,balance,status,created_at",order:"created_at.desc",limit:L}),
   api.list("cash_book",{select:"id,entry_date,kind,amount,mode,note,created_at,deleted_at",order:"created_at.desc",limit:L}),
   api.list("estimates",{select:"id,estimate_no,customer_name,phone,total,status,created_at",order:"created_at.desc",limit:L}),
   api.list("karigar_jobs",{select:"id,karigar_name,work_description,weight_given_grams,weight_received_grams,making_amount,due_date,status,deleted_at",order:"created_at.desc",limit:L}),
   api.list("orders_repairs",{select:"id,customer_id,customer_name,phone,item_description,advance_amount,estimated_amount,due_date,status,deleted_at",order:"created_at.desc",limit:L}),
   api.list("audit_log",{select:"id,action,entity,entity_id,detail,created_at",order:"created_at.desc",limit:30})]);
  if(vR.status==="fulfilled")db.vouchers=vR.value.map(x=>({id:x.id,no:x.voucher_no,customerId:x.customer_id,customerName:x.customer_name,weight:num(x.weight_grams),rate:num(x.rate),amount:num(x.amount),balance:num(x.balance),status:x.status,date:istKey(x.created_at)}));else db.vouchers=db.vouchers||[];
  if(cbR.status==="fulfilled")db.cashbook=cbR.value.filter(x=>!x.deleted_at).map(x=>({id:x.id,date:x.entry_date||istKey(x.created_at),kind:x.kind,amount:num(x.amount),mode:x.mode||"cash",note:x.note||""}));else db.cashbook=db.cashbook||[];
  if(esR.status==="fulfilled")db.estimates=esR.value.map(x=>({id:x.id,no:x.estimate_no,customerName:x.customer_name,phone:x.phone,total:num(x.total),payload:null,status:x.status,date:istKey(x.created_at)}));else db.estimates=db.estimates||[];
  if(kR.status==="fulfilled")db.karigar=kR.value.map(x=>({id:x.id,name:x.karigar_name,work:x.work_description,weightGiven:num(x.weight_given_grams),weightReceived:num(x.weight_received_grams),amount:num(x.making_amount),due:x.due_date||"",status:x.status,deleted:!!x.deleted_at}));
  if(oR.status==="fulfilled")db.orders=oR.value.map(x=>({id:x.id,customerId:x.customer_id,customerName:x.customer_name,phone:x.phone||"",item:x.item_description,advance:num(x.advance_amount),estimate:num(x.estimated_amount),due:x.due_date||"",status:x.status,deleted:!!x.deleted_at}));
  if(aR.status==="fulfilled")db.audit=aR.value.map(a=>({at:a.created_at,by:"",action:a.action,entity:a.entity,id:a.entity_id||"",detail:(a.detail&&a.detail.note)||""}));
  if(adminLoaded&&["cashbook","karigar","orders","dashboard","alerts"].includes(adminTab)&&location.hash.startsWith("#/admin"))renderAdmin();
 }catch(e){/* optional only — dashboard stays open */}
}
async function refreshAdmin(msg){try{await loadAdminData()}catch(e){notice="Error: Could not load latest data ("+e.message+")."}if(msg)notice=msg;renderAdmin()}
function amountWords(n){
 n=Math.round(fin(n)); if(n===0)return "Zero Rupees Only"; if(n<0)return "Minus "+amountWords(-n);
 const ones=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
 const tens=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
 const two=x=>x<20?ones[x]:tens[Math.floor(x/10)]+(x%10?" "+ones[x%10]:"");
 const three=x=>(Math.floor(x/100)?ones[Math.floor(x/100)]+" Hundred"+(x%100?" ":""):"")+(x%100?two(x%100):"");
 let out="",cr=Math.floor(n/10000000);n%=10000000;let lakh=Math.floor(n/100000);n%=100000;let th=Math.floor(n/1000);n%=1000;
 if(cr)out+=three(cr)+" Crore "; if(lakh)out+=two(lakh)+" Lakh "; if(th)out+=two(th)+" Thousand "; if(n)out+=three(n);
 return out.trim()+" Rupees Only";
}
function waLink(phone,text){const p=String(phone||"").replace(/\D/g,"");const full=p.length===10?"91"+p:p;return "https://wa.me/"+full+"?text="+encodeURIComponent(text)}
function customerLink(c){return location.origin+location.pathname+"#/c/"+c.token}

function invoiceLink(c,invoiceNo){return customerLink(c)+"/invoice/"+encodeURIComponent(invoiceNo)}
function waInvoiceText(i,c){
 const link=c&&c.token?invoiceLink(c,i.no):"";
 return `Namaste ${i.customerName},\n\nThank you for shopping at ${SHOP.name}.\n\nInvoice No.: ${i.no}\nInvoice Total: ${inr(i.total)}\nPaid: ${inr(i.paid)}\nBalance (Khata): ${inr(Math.max(0,i.total-i.paid))}`+
 (link?`\n\nView / download your tax invoice:\n${link}`:"")+
 `\n\n${SHOP.name}\n${SHOP.address}\nPhone / WhatsApp: ${SHOP.whatsapp}\n\nThank you.`;
}
function showWhatsAppReady(i,url){
 document.querySelector(".kj-wa-overlay")?.remove();
 const ov=document.createElement("div");
 ov.className="kj-confirm-overlay kj-wa-overlay no-print";
 ov.innerHTML=`<div class="kj-confirm-card kj-wa-card" role="dialog" aria-modal="true" aria-labelledby="kjWaTitle">
  <h3 id="kjWaTitle">Bill ${esc(i.no)} saved</h3>
  <p>Tap below to send this bill to ${esc(i.customerName)} on WhatsApp. The message carries the private invoice link.</p>
  <div class="kj-confirm-btns">
   <button type="button" class="btn" data-wa-close>Close</button>
   <a class="btn whatsapp" href="${esc(url)}" target="_blank" rel="noopener" data-wa-send>Send on WhatsApp</a>
  </div></div>`;
 document.body.appendChild(ov);
 const close=()=>{ov.remove();document.removeEventListener("keydown",onKey)};
 const onKey=e=>{if(e.key==="Escape")close()};
 document.addEventListener("keydown",onKey);
 ov.addEventListener("click",e=>{if(e.target===ov)close()});
 ov.querySelector("[data-wa-close]").onclick=close;
 ov.querySelector("[data-wa-send]").addEventListener("click",()=>setTimeout(close,300));
 ov.querySelector("[data-wa-send]").focus();
}
// Returns {ok, status}: status is the Edge Function HTTP status (0 = network
// error) so failures can be told apart — 404 token/invoice not found,
// 429 rate-limited, 500 function error. Tries invoice mode first, then
// account mode: the customer page renders the invoice from either shape,
// so either one proving the bill is reachable means the link works.
async function invoiceLinkCheck(tok,no){
 if(!tok||String(tok).length<32)return{ok:false,status:0};
 let status=0;
 for(const call of["customerInvoice","customerAccount"]){
  try{const d=call==="customerInvoice"
    ?await window.KJ_API.customerInvoice(tok,no)
    :await window.KJ_API.customerAccount(tok);
   if(d&&(d.invoice||(d.invoices||[]).some(x=>x.invoice_no===no)))return{ok:true,status:200};
   status=200;
  }catch(e){status=e&&e.status?e.status:0;
   if(status===429||status>=500||status===0){
    await new Promise(r=>setTimeout(r,1200));
    try{const d=await window.KJ_API.customerAccount(tok);
     if(d&&(d.invoices||[]).some(x=>x.invoice_no===no))return{ok:true,status:200};
    }catch(e2){status=e2&&e2.status?e2.status:0}
   }
  }
 }
 return{ok:false,status};
}
async function invoiceLinkWorks(tok,no){return(await invoiceLinkCheck(tok,no)).ok}
// Before any WhatsApp send, prove the private link opens on the server.
// Repair covers every way a real bill can fail that check: stale local
// token, short/missing DB token, soft-deleted customer row (function
// excludes deleted customers), invoice pointing at a different/null
// customer, and draft status (function only serves issued/cancelled).
// A dead link is never sent; failure names the server status.
const isUuid=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v||""));
async function verifiedInvoiceCustomer(i,c){
 if(!LIVE)return c;
 let check=c?await invoiceLinkCheck(c.token,i.no):{ok:false,status:0};
 if(check.ok)return c;
 const api=window.KJ_API;
 try{
  // Ground truth from DB: the invoice row itself, then its customer.
  let invRow=null;
  if(isUuid(i.id)){
   const rows=await api.list("invoices",{select:"id,invoice_no,customer_id,status,deleted_at",id:"eq."+i.id,limit:1});
   invRow=rows&&rows[0]||null;
  }
  if(!invRow){
   const rows=await api.list("invoices",{select:"id,invoice_no,customer_id,status,deleted_at",invoice_no:"eq."+i.no,limit:1});
   invRow=rows&&rows[0]||null;
  }
  if(!invRow||invRow.deleted_at){i._linkFail="bill not found on server";return null}
  if(invRow.status==="draft"){
   await api.update("invoices",invRow.id,{status:"issued"});invRow.status="issued";
  }
  let custId=invRow.customer_id||(c&&c.id)||i.customerId;
  let row=null;
  if(isUuid(custId)){
   const rows=await api.list("customers",{select:"id,phone,public_token,deleted_at",id:"eq."+custId,limit:1});
   row=rows&&rows[0]||null;
  }
  if(!row&&c&&isUuid(c.id)&&c.id!==custId){
   const rows=await api.list("customers",{select:"id,phone,public_token,deleted_at",id:"eq."+c.id,limit:1});
   row=rows&&rows[0]||null;
   if(row){await api.update("invoices",invRow.id,{customer_id:row.id});custId=row.id}
  }
  if(!row){i._linkFail="customer not found on server";return null}
  if(invRow.customer_id!==row.id){
   await api.update("invoices",invRow.id,{customer_id:row.id});
  }
  const mk=tok=>({...(c||{}),id:row.id,phone:(c&&c.phone)||row.phone||i.phone,token:tok});
  // Restore a soft-deleted customer and/or adopt the DB token.
  if(row.deleted_at||!row.public_token||String(row.public_token).length<32){
   const fresh=row.public_token&&String(row.public_token).length>=32?row.public_token:token();
   await api.update("customers",row.id,{public_token:fresh,deleted_at:null});
   row.public_token=fresh;row.deleted_at=null;
  }
  check=await invoiceLinkCheck(row.public_token,i.no);
  if(check.ok)return mk(row.public_token);
  // Last resort: DB token still not recognised by the function (404) —
  // rotate to a fresh token, restore the row, and re-verify.
  if(check.status===404||check.status===400){
   const fresh=token();
   await api.update("customers",row.id,{public_token:fresh,deleted_at:null});
   check=await invoiceLinkCheck(fresh,i.no);
   if(check.ok)return mk(fresh);
  }
  i._linkFail="server "+(check.status||"unreachable");
 }catch(e){i._linkFail=(e&&e.message)||"repair failed"}
 return null;
}
async function openWhatsAppInvoice(i,c){
 const phone=String(i.phone||(c&&c.phone)||"").replace(/\D/g,"");
 if(phone.length<10){toast("Customer mobile number is missing — bill saved, add the number and send from Recent Bills");return false}
 if(LIVE)toast("Checking invoice link…");
 c=await verifiedInvoiceCustomer(i,c);
 if(LIVE&&!c){toast("Invoice link could not be verified ("+(i._linkFail||"unknown")+"). Refresh the page and send again from Recent Bills; if it repeats, tell the developer this message");return false}
 const url=waLink(phone,waInvoiceText(i,c));
 // Called after an async save, so the browser may block window.open.
 // Never pre-open a blank tab (it strands if anything fails): try to
 // open the real URL, and if blocked show a tap-to-send link instead.
 const win=window.open(url,"_blank","noopener");
 if(!win)showWhatsAppReady(i,url);
 return true;
}
function invDateLabel(i){
 const raw=i.createdAt||i.date||today();
 const d=new Date(raw);
 if(isNaN(d))return esc(raw);
 const date=d.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
 if(!String(raw).includes("T"))return date;
 const time=d.toLocaleTimeString("en-IN",{hour:"numeric",minute:"2-digit",hour12:true,timeZone:"Asia/Kolkata"}).toLowerCase();
 return date+" · "+time;
}
function purityLabel(p){
 p=String(p||"").trim();
 if(p==="22K")return "22K (916)";
 if(p==="18K")return "18K (750)";
 if(p==="24K")return "24K (999)";
 return p||"—";
}
function invoiceModel(i){
 const raw=i.items||[];
 const isAdj=x=>x.category==="discount"||x.category==="exchange"||fin(x.amount)<0;
 const items=raw.filter(x=>!isAdj(x));
 let discount=0,exchange=0,exchangeWeight=0,exchangeRate=0;
 const hasAdj=raw.some(isAdj);
 if(!hasAdj){discount=fin(i.discount);exchange=fin(i.exchange);
  exchangeWeight=fin(i.exchangeWeight);exchangeRate=fin(i.exchangeRate)}
 raw.filter(isAdj).forEach(x=>{
  const amt=Math.abs(fin(x.amount));
  if(x.category==="exchange"||/old gold/i.test(x.description||"")){
   exchange+=amt;exchangeWeight=fin(x.weight)||fin(x.qty)||exchangeWeight;
   exchangeRate=Math.abs(fin(x.rate))||exchangeRate;
  }else discount+=amt;
 });
 const subtotal=round2(items.reduce((a,x)=>a+fin(x.amount),0));
 const total=round2(i.total),paid=round2(i.paid),round=round2(i.round);
 let cgst=round2(i.cgst),sgst=round2(i.sgst);
 // Taxable: stored value wins; else items-discount (exchange reduces
 // payable, not taxable); else back out of total minus GST.
 let taxable=i.taxable!=null&&fin(i.taxable)>0?round2(i.taxable)
  :items.length?round2(Math.max(0,subtotal-discount))
  :round2(Math.max(0,total+exchange-cgst-sgst-round));
 if(!discount&&items.length&&subtotal-taxable>0.009)discount=round2(subtotal-taxable);
 // GST split: intra-state CGST must equal SGST. Repair missing/one-sided.
 let gstTotal=round2(cgst+sgst);
 if(gstTotal<=0&&total>0&&taxable>0){
  gstTotal=round2(Math.max(0,total+exchange-taxable-round));
  if(gstTotal<=0){ // assume 3% jewellery GST
   taxable=round2((total+exchange)/1.03);gstTotal=round2(total+exchange-taxable)}
 }
 if(Math.abs(cgst-sgst)>0.01){cgst=round2(gstTotal/2);sgst=round2(gstTotal-cgst)}
 const itemGst=Math.max(0,...items.map(x=>fin(x.gst)));
 const gstRate=itemGst?itemGst/2:(taxable>0?cgst/taxable*100:1.5);
 let breakdown={};
 if(i.paymentBreakdown)breakdown={...i.paymentBreakdown};
 else if(i.payments&&i.payments.length)i.payments.forEach(p=>{const m=String(p.mode||"").toLowerCase();if(["cash","upi","card"].includes(m))breakdown[m]=(breakdown[m]||0)+fin(p.amount)});
 else if(paid>0&&["cash","upi","card"].includes(i.paymentMode))breakdown[i.paymentMode]=paid;
 const goldItem=items.find(x=>fin(x.weight)>0&&/gold|22K|18K|24K/i.test((x.category||"")+" "+(x.purity||"")+" "+(x.description||"")));
 const goldRate=goldItem?fin(goldItem.rate):(db.rates.k22||0);
 return {items,discount,exchange,exchangeWeight,exchangeRate,subtotal,taxable,cgst,sgst,
  gstRateLabel:String(Math.round(gstRate*100)/100),round,total,paid,
  balance:Math.max(0,round2(total-paid)),breakdown,goldRate};
}
async function ensureInvoiceItems(inv){
 if(!inv||!LIVE||(inv.items&&inv.items.length)||!isUuid(inv.id))return inv;
 try{const api=window.KJ_API;let rows;
  try{rows=await api.list("invoice_items",{select:"stock_item_id,description,hsn,qty,rate,weight_grams,purity,making_charge,making_percent,wastage_percent,wastage_charge,hallmark_charge,gst_percent,amount,huid",invoice_id:"eq."+inv.id,limit:LIM.pageSize})}
  catch(e){rows=await api.list("invoice_items",{select:"stock_item_id,description,hsn,qty,rate,weight_grams,purity,making_charge,gst_percent,amount",invoice_id:"eq."+inv.id,limit:LIM.pageSize})}
  inv.items=(rows||[]).map(x=>({stockId:x.stock_item_id||"",description:x.description,hsn:x.hsn,qty:num(x.qty),rate:num(x.rate),gst:num(x.gst_percent),weight:x.weight_grams||"",purity:x.purity||"",making:num(x.making_charge),makingPct:num(x.making_percent),wastagePct:num(x.wastage_percent),wastage:num(x.wastage_charge),hallmark:num(x.hallmark_charge),huid:x.huid||((db.stock.find(s=>s.id===x.stock_item_id)||{}).huid)||"",amount:num(x.amount)}));
 }catch(e){toast("Bill items could not be loaded — check internet and try again")}
 return inv;
}
function invoiceSheetHTML(i){
 const m=invoiceModel(i);
 const payLabel={cash:"Cash",upi:"UPI",card:"Card",mixed:"Cash + UPI + Card",credit:"Credit (Khata)"};
 const modeText=Object.keys(m.breakdown).filter(k=>m.breakdown[k]>0).length?Object.keys(m.breakdown).filter(k=>m.breakdown[k]>0).map(k=>payLabel[k]).join(" + "):(payLabel[i.paymentMode]||i.paymentMode||"—");
 const rows=m.items.map((x,idx)=>{
  const qty=Number(x.qty)||0,weight=Number(x.weight)||0,making=Number(x.making)||0,wastage=Number(x.wastage)||0,hallmark=Number(x.hallmark)||0;
  const metal=weight>0||!!x.purity;
  const sub=metal?"BIS Hallmarked":"HSN "+esc(x.hsn||"—");
  const makingPerGram=making>0&&weight>0&&qty>0?making/(qty*weight):0;
  return `<tr><td><span class="it">${idx+1}. ${esc(x.description)}</span><span class="sm">${sub}</span></td>
  <td>${esc(purityLabel(x.purity))}</td>
  <td class="r">${weight?((qty*weight).toFixed(3)+" g"):(qty+" pc")}<span class="sm">${weight?("Net "+(qty*weight).toFixed(3)+" g"):("Qty "+qty)}</span></td>
  <td class="r">${inr(x.rate)}<span class="sm">${metal?"per gram":"per piece"}</span></td>
  <td class="r">${makingPerGram?inr(makingPerGram):inr(making)}<span class="sm">${Number(x.makingPct)?Number(x.makingPct)+"% · ":""}${makingPerGram?"per gram":"total"}${hallmark?" · Hallmark "+inr(hallmark):""}</span></td>
  <td class="r">${wastage?inr(wastage):"—"}<span class="sm">${Number(x.wastagePct)?Number(x.wastagePct)+"%":""}</span></td><td>${esc(x.huid||"—")}</td>
  <td class="r amt">${inr(x.amount)}</td></tr>`;
 }).join("");
 const payRows=["cash","upi","card"].filter(k=>m.breakdown[k]>0)
  .map(k=>`<div class="row"><span>${payLabel[k]}</span><b>${inr(m.breakdown[k])}</b></div>`).join("")+
  ((!Object.keys(m.breakdown).length&&m.paid>0)?`<div class="row"><span>${esc(modeText)}</span><b>${inr(m.paid)}</b></div>`:"");
 return `<div class="inv-sheet"><div class="inv-strip"></div><div class="inv-body">
 <div class="inv-head"><div class="inv-brand">
 <div class="inv-logo"><img src="assets/logo-mark.png?v=20261230q" alt="${esc(SHOP.name)} logo"></div>
 <div><div class="inv-shop">${esc(SHOP.name)}</div>
 <div class="inv-sub">${esc(SHOP.address)}<br>GSTIN: <b>${esc(SHOP.gstin)}</b> &nbsp;·&nbsp; Phone / WhatsApp: <b>${esc(SHOP.whatsapp)}</b><br>BIS Hallmarked Gold &amp; Silver Jewellery · Bartan (Utensils)</div></div></div>
 <div class="inv-title"><span class="t">${i.estimate?"ESTIMATE":"TAX INVOICE"}</span><span class="orig">${i.estimate?"Estimate — not a tax invoice":"Original for Buyer"}</span>
 <div class="no">${i.estimate?"Estimate":"Invoice"} No.: <b>${esc(i.no)}</b><br>Date: <b>${invDateLabel(i)}</b></div></div></div>
 <div class="inv-meta">
 <div class="inv-box"><h4>Billed To</h4><div class="nm">${esc(i.customerName)}</div>
 ${i.address?`<p>${esc(i.address)}</p>`:""}${i.phone?`<p>Mobile / WhatsApp: <b>${esc(i.phone)}</b></p>`:""}</div>
 <div class="inv-box"><h4>Invoice Details</h4>
 <p>Place of Supply: <b>Bihar (10)</b></p>
 <p>Payment Mode: <b>${esc(modeText)}</b></p>
 ${m.goldRate?`<p>Gold Rate (22K): <b>${inr(m.goldRate)} / g</b></p>`:""}</div></div>
 <table class="inv-table"><colgroup><col style="width:17%"><col style="width:11%"><col style="width:13%"><col style="width:11%"><col style="width:10%"><col style="width:10%"><col style="width:12%"><col style="width:16%"></colgroup>
 <thead><tr><th>Item</th><th>Purity</th><th class="r">Gross / Net Wt.</th><th class="r">Rate / g</th><th class="r">Making</th><th class="r">Wastage</th><th>HUID</th><th class="r">Amount</th></tr></thead>
 <tbody>${rows||'<tr><td colspan="8" style="text-align:center;padding:18px">Item details are loading or not recorded for this bill. Please ask the shop for a reprint.</td></tr>'}</tbody></table>
 <div class="inv-lower"><div class="inv-left">
 <div class="inv-words"><small>Amount in Words</small><b>${esc(amountWords(m.total))}</b></div>
 <div class="inv-pay"><h4>Payment Details</h4>${payRows}
 <div class="row"><span>Balance (Khata)</span><b style="color:#8a5f00">${inr(m.balance)}</b></div>
 <div class="row"><span>Total Paid</span><b>${inr(m.paid)}</b></div></div></div>
 <div class="inv-totals">
 <div class="row"><span>Metal + Making + Wastage</span><b>${inr(m.subtotal)}</b></div>
 ${m.discount?`<div class="row"><span>Less: Discount</span><b class="neg">− ${inr(m.discount)}</b></div>`:""}
 ${m.exchange?`<div class="row"><span>Less: Old Gold Exchange${m.exchangeWeight?`<br>(${m.exchangeWeight.toFixed(3)} g @ ${inr(m.exchangeRate)}/g)`:""}</span><b class="neg">− ${inr(m.exchange)}</b></div>`:""}
 <div class="row"><span>Taxable Value</span><b>${inr(m.taxable)}</b></div>
 <div class="row"><span>CGST @ ${m.gstRateLabel}%</span><b>${inr(m.cgst)}</b></div>
 <div class="row"><span>SGST @ ${m.gstRateLabel}%</span><b>${inr(m.sgst)}</b></div>
 <div class="row"><span>Round Off</span><b>${inr(m.round)}</b></div>
 <div class="row grand"><span>Grand Total</span><b>${inr(m.total)}</b></div>
 </div></div>
 <div class="inv-foot"><div class="inv-terms"><h4>Terms &amp; Conditions</h4><ol>
 <li>Please verify the HUID of every piece on the BIS Care app.</li>
 <li>Exchange / buyback as per shop policy on presenting this invoice.</li>
 <li>Weight and purity are as stated above. E. &amp; O.E.</li>
 <li>Goods once sold will not be taken back without this bill.</li></ol></div>
 <div class="inv-sign"><div class="for">For ${esc(SHOP.name)}</div><div class="line"></div>Authorised Signatory</div></div>
 <div class="inv-thanks"><b>Thank you for shopping with us!</b>
 <span>Your trust is our family's pride · ${esc(SHOP.address)} · ${esc(SHOP.whatsapp)}</span></div>
 </div></div>`;
}
function printInvoice(i){
 if(!i)return;
 $("#print-area").innerHTML=invoiceSheetHTML(i);
 window.print();
}
const scriptCache={};
function loadScriptOnce(src){
 if(!scriptCache[src])scriptCache[src]=new Promise((resolve,reject)=>{
  const el=document.createElement("script");el.src=src;el.onload=resolve;el.onerror=reject;document.head.appendChild(el);
 });
 return scriptCache[src];
}
// PDF is generated entirely in the browser (vendored html2canvas + jsPDF,
// lazy-loaded only on click from Cloudflare). Nothing is uploaded or stored
// in Supabase — zero Supabase storage/egress.
async function downloadInvoicePDF(i,sheetEl){
 if(!i)return;
 toast("Preparing invoice PDF…");
 let stage=null;
 try{
  await loadScriptOnce("assets/vendor/html2canvas.min.js?v=20261230q");
  await loadScriptOnce("assets/vendor/jspdf.umd.min.js?v=20261230q");
  stage=document.createElement("div");stage.className="inv-pdf-stage";
  stage.innerHTML=invoiceSheetHTML(i);document.body.appendChild(stage);
  const sheet=stage.querySelector(".inv-sheet");
  if(document.fonts&&document.fonts.ready)await document.fonts.ready;
  await Promise.all([...sheet.querySelectorAll("img")].map(img=>img.complete?Promise.resolve():new Promise(r=>{img.onload=img.onerror=r})));
  const canvas=await window.html2canvas(sheet,{scale:1.6,backgroundColor:"#ffffff",useCORS:true,logging:false});
  const pdf=new window.jspdf.jsPDF({unit:"mm",format:"a4",orientation:"portrait"});
  const imgW=190,pageH=277,imgH=canvas.height*imgW/canvas.width;
  const img=canvas.toDataURL("image/jpeg",0.88);
  let y=10,remaining=imgH;
  pdf.addImage(img,"JPEG",10,y,imgW,imgH);
  while(remaining>pageH){remaining-=pageH;y-=pageH;pdf.addPage();pdf.addImage(img,"JPEG",10,y,imgW,imgH)}
  pdf.save("invoice-"+String(i.no).replace(/[^\w-]+/g,"-")+".pdf");
  toast("Invoice PDF downloaded");
 }catch(e){
  toast("PDF download could not start — opening print / Save as PDF");
  printInvoice(i);
 }finally{if(stage)stage.remove()}
}
function previewInvoice(i){
 if(!i)return;
 document.querySelector(".inv-preview-overlay")?.remove();
 const ov=document.createElement("div");
 ov.className="inv-preview-overlay no-print";
 ov.innerHTML=`<div class="inv-wrap"><div class="inv-bar no-print">
 <div><b>Tax Invoice ${esc(i.no)}</b><span>Print on A4, or choose “Save as PDF” in the print dialog.</span></div>
 <div class="inv-bar-btns"><button type="button" data-inv-download>Download PDF</button>
 <button type="button" data-inv-print>Print / Save as PDF</button>
 <button type="button" class="inv-close" data-inv-close>Close</button></div></div>
 ${invoiceSheetHTML(i)}</div>`;
 document.body.appendChild(ov);
 document.body.style.overflow="hidden";
 const close=()=>{ov.remove();document.body.style.overflow="";document.removeEventListener("keydown",onKey)};
 const onKey=e=>{if(e.key==="Escape")close()};
 document.addEventListener("keydown",onKey);
 ov.querySelector("[data-inv-close]").onclick=close;
 ov.querySelector("[data-inv-print]").onclick=()=>printInvoice(i);
 ov.querySelector("[data-inv-download]").onclick=()=>downloadInvoicePDF(i,ov.querySelector(".inv-sheet"));
 ov.onclick=e=>{if(e.target===ov)close()};
}
function logo(){return `<img class="logo-mark" src="assets/logo-mark.png?v=20261230q" alt="Kanhaiya Jewellers logo">`}
function toast(msg){let t=document.querySelector(".toast");if(!t){t=document.createElement("div");t.className="toast";document.body.appendChild(t)}t.textContent=msg;t.classList.add("show");clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove("show"),2600)}
const ICONS={dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',billing:'<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6"/>',stock:'<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',customers:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',alerts:'<path d="M21 12a9 9 0 1 1-4-7.5L21 3l-1 4A9 9 0 0 1 21 12z"/><path d="M8 12h8M8 16h5"/>',girvi:'<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21L8 9l2.5-6M12 21l4-12-2.5-6"/>',scheme:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',karigar:'<path d="M14 7a4 4 0 0 1 5.6-3.6L17 6l1 3 2.6-.6A4 4 0 0 1 17 14l-9.5 9.5a2.1 2.1 0 0 1-3-3L14 11z"/>',orders:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',reports:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',portfolio:'<rect x="3" y="4" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M3 17l5-4 4 3 4-4 5 5"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',shield:'<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/><path d="M9 12l2 2 4-4"/>',swap:'<path d="M4 7h13l-3-3M20 17H7l3 3"/>',check:'<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',bolt:'<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',cloud:'<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>',phone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',utensils:'<path d="M7 2v8M4 2v4a3 3 0 0 0 6 0V2M7 10v12"/><path d="M17 2c-2 0-3 3-3 6 0 2.5 1.2 4 3 4v10M17 2v20"/>',ledger:'<path d="M5 3h14a1 1 0 0 1 1 1v17l-3-2-3 2-3-2-3 2-3-2V4a1 1 0 0 1 1-1z"/><path d="M8.5 8h7M8.5 12h7"/>',mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',users:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5 7-5s7 1.5 7 5M16 5a3.5 3.5 0 0 1 0 7M18 15c2 .7 4 2.2 4 5"/>'};
function waIcon(){return `<svg class="wa-ic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.48-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.14-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.5 0 1.47 1.07 2.9 1.22 3.1.15.2 2.11 3.22 5.1 4.51.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.58-.09 1.76-.72 2.01-1.42.25-.7.25-1.29.17-1.42-.07-.13-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 1 1 8.38 4.63m0-21.79C5.5.23.16 5.57.16 12.12c0 2.1.55 4.14 1.59 5.95L.06 24l6.08-1.6a11.9 11.9 0 0 0 5.9 1.51h.01c6.55 0 11.89-5.34 11.89-11.89C23.94 5.57 18.6.23 12.05.23"/></svg>`}
function icon(n){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]||ICONS.check}</svg>`}
function initMotion(){
 const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 document.documentElement.classList.add("js-reveal");
 const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("revealed");io.unobserve(e.target)}}),{threshold:.12});
 $$("[data-reveal]").forEach(el=>io.observe(el));
 if(reduced||!window.gsap)return;
 if(window.ScrollTrigger)gsap.registerPlugin(ScrollTrigger);
 const tl=gsap.timeline({defaults:{ease:"power3.out"}});
 tl.from(".hero h1 .line>span",{yPercent:110,duration:1,stagger:.13})
   .from(".hero .lead,.hero-actions,.stats",{y:24,opacity:0,duration:.8,stagger:.12},"-=.6")
   .from(".arch-wrap",{clipPath:"inset(100% 0 0 0)",duration:1.1},"-=.8")
   .from(".float-card",{scale:.7,opacity:0,duration:.6,stagger:.15,ease:"back.out(1.8)"},"-=.4");
 if(window.ScrollTrigger){
  gsap.to(".arch",{yPercent:7,ease:"none",scrollTrigger:{trigger:".hero",start:"top top",end:"bottom top",scrub:true}});
  gsap.from(".collage figure",{y:56,opacity:0,duration:.9,stagger:.14,ease:"power3.out",scrollTrigger:{trigger:".collage",start:"top 85%"}});
 }
}
function enhanceTables(root=document){$$("table",root).filter(t=>!t.classList.contains("inv-table")).forEach(t=>{const heads=$$("th",t).map(th=>th.textContent.trim());if(!heads.length)return;t.classList.add("responsive");$$("tr",t).forEach(tr=>{$$("td",tr).forEach((td,i)=>{if(heads[i])td.dataset.l=heads[i]})})})}
function brandBlock(){return `<a class="brand" href="#/" aria-label="${esc(SHOP.name)} home"><img class="logo-full" src="assets/logo-full.png?v=20261230q" alt="${esc(SHOP.name)}, Ladniya Madhubani"></a>`}
function myAccountLink(cls){return `<a class="${cls}" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, please send my account link.")}">Get My Account Link</a>`}
function topbar(){return `<header class="topbar"><div class="topbar-inner">${brandBlock()}
<nav class="nav"><a href="#collections">Collections</a><a href="#rates">Today's Rate</a><a href="#scheme">Gold Scheme</a>${myAccountLink("")}<a href="#visit">Visit Us</a><a class="btn gold admin-login-btn" href="#/admin">Admin Login</a></nav><a class="profile-login" href="#/admin" aria-label="Shop owner login"><span class="profile-ic">${icon("customers")}</span><span class="profile-label">Login</span></a></div>
<div class="ticker"><div class="ticker-track"><div class="ticker-set">${tickerItems()}</div><div class="ticker-set" aria-hidden="true">${tickerItems()}</div></div></div></header>`}
function tickerItems(){const r=db.rates;const v=x=>x>0?inr(x)+"/g":(ratesLoading?"Loading rate…":"Ask at shop");return `<span>Gold 24K <b>${v(r.k24)}</b></span><span>Gold 22K <b>${v(r.k22)}</b></span><span>Gold 18K <b>${v(r.k18)}</b></span><span>Silver <b>${v(r.silver)}</b></span><span>Updated <b>${esc(r.k22>0?r.updated:"loading…")}</b></span>${r.source?`<span>Source <b>${esc(r.source)}</b></span>`:""}<span>BIS Hallmarked · HUID</span><span>Old gold exchange</span><span>WhatsApp <b>${SHOP.whatsapp}</b></span>`}
function footer(){return `<footer class="footer"><div class="footer-grid">
<div class="footer-brand"><img class="footer-logo" src="assets/logo-full.png?v=20261230q" alt="${esc(SHOP.name)}, Ladniya Madhubani">
<p>BIS hallmarked gold and silver jewellery, wedding and daily-use bartan and gold savings scheme with transparent billing at today's rate.</p></div>
<div class="footer-links"><h3>Collections</h3><a href="#collections" data-coll-link="gold">Bridal Gold</a><a href="#collections" data-coll-link="gold">Daily Gold</a><a href="#collections" data-coll-link="silver">Silver Collection</a><a href="#collections" data-coll-link="bartan">Bartan Collection</a><a href="#scheme">Gold Scheme</a></div>
<div class="footer-contact"><h3>Contact</h3><p>${esc(SHOP.address)}<br>WhatsApp: <a href="https://wa.me/91${SHOP.whatsapp}" target="_blank" rel="noopener">${SHOP.whatsapp}</a><br>Mobile: <a href="tel:+91${SHOP.mobile2}">${SHOP.mobile2}</a></p>
<p class="footer-timing">${esc(SHOP.timing)}<br>GSTIN: ${esc(SHOP.gstin)}</p></div>
</div><div class="footer-bottom">© 2026 ${esc(SHOP.name)}. All rights reserved.</div></footer>`}

function renderHome(){
 const r=db.rates;
 const art=[["art-gold","22K"],["art-gold2","22K"],["art-gold","22K"],["art-gold2","22K"],["art-silver","Silver"],["art-silver","Silver"],["art-bartan","Bartan"],["art-bartan","Bartan"]];
 const products=[
  ["Bridal Necklace Set","gold","22K · 28.5 g",28.5,"k22"],["Festive Gold Bangles","gold","22K · 24 g",24,"k22"],
  ["Everyday Jhumka Earrings","gold","22K · 6.8 g",6.8,"k22"],["Gold Ring","gold","22K · 4.2 g",4.2,"k22"],
  ["Silver Payal Pair","silver","Silver · 45 g",45,"silver"],["Silver Pooja Thali","silver","Silver · 120 g",120,"silver"],
  ["Steel Dinner Set","bartan","51 pieces",0,null],["Brass Pooja Set","bartan","7 pieces",0,null]];
 const prodPrice=p=>p[4]&&r[p[4]]?inr(Math.round(p[3]*r[p[4]])):(p[4]&&ratesLoading?"Loading rate…":"Price on enquiry");
 $("#app").innerHTML=topbar()+`
 <main>
 <section class="hero"><div class="wrap">
 <div><p class="eyebrow">Gold · Silver · Bartan — Ladniya · Since 2015</p>
 <h1><span class="line"><span>Jewellery your</span></span><span class="line"><span>family will <em class="accent">trust</em></span></span><span class="line"><span><em class="accent">for generations</em></span></span></h1>
 <p class="lead">Hallmarked gold and silver jewellery, daily-use and wedding utensils, old-gold exchange guidance and gold savings scheme — all under one roof at Jaynagar Road, serving families since 2015.</p>
 <div class="hero-actions"><a class="btn gold hero-wa" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I want to enquire about jewellery at Kanhaiya Jewellers.")}">${waIcon()}WhatsApp Enquiry</a>
 <a class="btn hero-outline" href="#collections">View Collections</a>${myAccountLink("btn hero-outline")}</div>
 <div class="stats">${[["shield","22K","Hallmarked Gold"],["shield","GST","Transparent Billing"],["utensils","Silver","&amp; Bartan"],["ledger","Khata","Private Link"]].map(s=>`<div class="stat">${icon(s[0])}<div><b>${s[1]}</b><span>${s[2]}</span></div></div>`).join("")}</div></div>
 <div class="arch-wrap"><div class="arch"><picture><source srcset="assets/hero-bridal.webp?v=20261230q" type="image/webp"><img src="assets/hero-bridal.jpg?v=20261230q" alt="Bridal gold necklace set with jhumka earrings, bangles and ring at Kanhaiya Jewellers" fetchpriority="high"></picture></div>
 <div class="float-card rate"><div class="fc-label">Today's Gold Rate · 22K</div><div class="fc-value">${r.k22>0?inr(r.k22)+"/g":"Loading rate…"}</div></div>
 <div class="float-card bis"><div class="fc-value">BIS Hallmark</div><div class="fc-label">HUID verified on BIS Care app</div></div></div>
 </div></section>

 <section class="section"><div class="wrap">
 <div class="collage">
  ${[["Bridal","Bridal Necklace Sets",0],["Festive","Festive Gold Bangles",1],["Everyday","Everyday Jhumka Earrings",2]].map(x=>`<figure><div class="ph ${art[x[2]][0]}">${art[x[2]][1]}</div><figcaption><span>${x[0]}</span>${x[1]}</figcaption></figure>`).join("")}
 </div></div></section>

 <section class="section" id="rates" style="padding-top:10px"><div class="wrap">
 <div class="section-head" data-reveal><p class="eyebrow">Transparent pricing</p><h2>Today's gold &amp; silver rate</h2><p>Indicative rates, updated ${esc(r.updated)}${r.source?" · Source: "+esc(r.source):""}. Rates are without GST and making charges. Collection prices below are calculated from this rate. Making charges and GST are shown clearly on the bill.</p></div>
 <div class="rate-grid">
  ${[["24K Gold",r.k24,0],["22K Gold",r.k22,1],["18K Gold",r.k18,0],["Silver",r.silver,0]].map(x=>`<div class="rate-card ${x[2]?"featured":""}"><div class="metal">${x[0]}${x[2]?' · Most billed':""}</div><div class="rate num">${x[1]?inr(x[1]):(ratesLoading?"Loading…":"Ask at shop")}</div><p>per gram${x[1]?" · "+inr(x[1]*10)+" per 10 g":""}</p></div>`).join("")}
 </div></div></section>

 <section class="section" id="collections" style="padding-top:10px"><div class="wrap">
 <div class="section-head" data-reveal><p class="eyebrow">Our collections</p><h2>Designs for every occasion</h2><p>Indicative metal value at today's rate, before making charges and GST. Visit the shop or ask on WhatsApp for exact weight and final price.</p></div>
 <div class="chips" id="collChips">${[["all","All"],["gold","Gold"],["silver","Silver"],["bartan","Bartan"]].map((c,i)=>`<button class="chip ${i===0?"active":""}" data-cat="${c[0]}">${c[1]}</button>`).join("")}</div>
 <div class="product-grid" id="productGrid">
  ${products.map((p,i)=>`<article class="product" data-cat="${p[1]}"><div class="art ${art[i][0]}">${p[1]==="gold"?'<span class="bis-badge">BIS</span>':""}${art[i][1]}</div>
  <div class="body"><h3>${p[0]}</h3><div class="muted small">${p[2]}</div>
  <div class="price num">${prodPrice(p)}<small>${p[4]?"metal value at today's rate":"ask on WhatsApp"}</small></div>
  <a class="btn small whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, please share details of "+p[0]+".")}">Ask on WhatsApp</a></div></article>`).join("")}
 </div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap"><div class="section-head" data-reveal><p class="eyebrow">Why families choose us</p><h2>Purity you can verify</h2></div><div class="trust-grid">
  ${[["shield","BIS Hallmark & HUID","Every eligible gold piece carries hallmark guidance and HUID, so purity is never a guess."],["swap","Old Gold Exchange","Bring old gold, get transparent weight and rate calculation in front of you."],["billing","Transparent GST Billing","HSN, CGST/SGST and amount in words on every tax invoice. No hidden charges."]].map(x=>`<div class="card"><div class="trust-icon">${icon(x[0])}</div><h3 style="font-size:23px;margin:10px 0 6px">${x[1]}</h3><p class="muted" style="margin:0;font-size:14px;line-height:1.65">${x[2]}</p></div>`).join("")}
 </div></div></section>

 <section class="section" id="scheme" style="padding-top:10px"><div class="wrap"><div class="band">
 <div><p class="eyebrow">Gold Savings Scheme</p><h2 style="font-size:clamp(30px,4vw,44px)">Save monthly, <em class="accent">shine at the wedding</em></h2>
 <ul class="checklist"><li><strong>11 + 1 scheme:</strong> pay 11 monthly instalments, the shop adds 75% of your first instalment</li><li>Start with a small monthly amount</li><li>Every instalment recorded in your khata</li><li>Private link to see paid months anytime</li><li>WhatsApp reminder on request before due date</li></ul>
 <a class="btn gold" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I want to join the gold savings scheme.")}">Join on WhatsApp</a></div>
 <div class="calc-box"><h3 style="margin-top:0">Scheme Calculator</h3>
 <div class="field"><label>Monthly Amount (₹)</label><input id="schemeAmt" type="number" value="5000" min="500" step="500"></div>
 <div class="field" style="margin-top:12px"><label>Scheme</label><input value="11 + 1 (shop adds 75% of 1st instalment)" disabled></div><input id="schemeMonths" type="hidden" value="11">
 <p class="out" style="margin:16px 0 0">You pay 11 instalments: <b id="schemeTotal">${inr(55000)}</b><br><span class="muted">Shop adds 75% of your first instalment (<span id="schemeBonus">${inr(3750)}</span>) — total value <b id="schemeValue">${inr(58750)}</b>, approx. <span id="schemeGrams">${r.k22? (58750/r.k22).toFixed(2):"—"}</span> g gold at today's 22K rate.</span></p></div>
 </div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap"><div class="link-band">
 <div><p class="eyebrow">New · Your private account link</p><h2>Your full account with us, <em class="accent">one private link</em></h2><p>No app to download, no password to remember. When we send your bill on WhatsApp, it carries your own private link.</p>
 <ol class="steps"><li>Bill at the shop — your private link is created with your first bill.</li><li>Link on WhatsApp — no app, no password, just tap your link.</li><li>See everything — balance, purchases, payments and scheme.</li></ol>
 <span class="url-pill">${esc(location.host)}/#/c/your-private-code</span>
 <a class="btn navy" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, please send my account link.")}">Get My Link on WhatsApp</a></div>
 <div class="phone"><div class="phone-bar"></div><div class="mini-acct"><div class="hi">Namaste,</div><h3>Your Account</h3>
 <div class="balance"><small>Your balance (udhaar)</small><div class="amt">On your link</div><p>Balance, due date and payments — always updated.</p></div>
 <div class="mini"><span>Purchases</span><strong>Bill-wise</strong></div>
 <div class="mini"><span>Payments</span><strong style="color:var(--green)">Recorded</strong></div>
 <div class="mini" style="border:0"><span>Gold Scheme</span><strong>On link</strong></div></div></div>
 </div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap"><div class="reliability">
 <div class="sticky"><p class="eyebrow">Why families trust us</p><h2>Trust earned at <em class="accent">every visit</em></h2><p>Since 2015, at ${esc(SHOP.name)}, every family is served personally — honest weight, clear rate and a proper bill, whether you buy a small bartan or a full bridal set.</p><a class="btn navy" href="#visit">Visit the Showroom</a></div>
 <div>
 ${[["shield","BIS hallmarked purity","Eligible gold jewellery is sold with BIS hallmark and HUID guidance, so the purity you pay for is the purity you take home."],
    ["billing","Transparent billing at today's rate","Weight, rate, making charge and GST are shown clearly on every tax invoice. No hidden charges, nothing added quietly."],
    ["swap","Fair value for old gold","Bring your old gold for exchange — weight and rate are calculated in front of you before you decide."],
    ["scheme","Gold scheme you can trust","Save month by month in the gold scheme — every entry is written and accounted for."],
    ["users","Jewellery and bartan under one roof","Wedding jewellery, daily-use gold and silver, and household bartan — one trusted shop for the whole family's needs, served personally by the owner."]]
   .map(x=>`<div class="rel-row"><div class="tile">${icon(x[0])}</div><div><h3>${x[1]}</h3><p>${x[2]}</p></div></div>`).join("")}
 </div></div></div></section>

 <section class="section" id="visit" style="padding-top:10px"><div class="wrap">
 <div class="section-head" data-reveal><p class="eyebrow">Visit the showroom</p><h2>Plan your <em class="accent">visit</em></h2><p>Walk-ins are welcome. Find us on Jaynagar Road, Ladniya — call or WhatsApp before you come and we will keep designs ready for you.</p></div>
 <div class="visit-grid">
 <div class="map-box"><iframe title="Map — ${esc(SHOP.name)}, Jaynagar Road, Ladniya" src="https://www.google.com/maps?q=${encodeURIComponent(SHOP.name+", Jaynagar Road, Ladniya, Madhubani, Bihar 847232")}&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
 <div class="card"><h3>Showroom</h3>
 <p class="muted" style="line-height:1.7;margin:8px 0"><strong style="color:var(--ink)">${esc(SHOP.name)}</strong><br>${esc(SHOP.address)} — 847232<br>Owner: ${esc(SHOP.owner)}<br>Timing: <strong style="color:var(--ink)">${esc(SHOP.timing||"Open daily 8 AM – 10 PM")}</strong><br>WhatsApp: <strong style="color:var(--ink)">${SHOP.whatsapp}</strong> · Mobile: <strong style="color:var(--ink)">${SHOP.mobile2}</strong></p>
 <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
 <a class="btn gold" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(SHOP.name+", Jaynagar Road, Ladniya, Madhubani, Bihar 847232")}">Get Directions</a>
 <a class="btn wa" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I am planning to visit the shop. Please share today's timing.")}">WhatsApp Us</a>
 <a class="btn" href="tel:+91${SHOP.mobile2}">Call the Shop</a></div></div>
 </div></div></section>
 </main>`+footer();
 initMotion();
 $$("#collChips .chip").forEach(ch=>ch.onclick=()=>{
  $$("#collChips .chip").forEach(x=>x.classList.remove("active"));ch.classList.add("active");
  $$("#productGrid .product").forEach(p=>p.style.display=(ch.dataset.cat==="all"||p.dataset.cat===ch.dataset.cat)?"":"none")});
 $$("[data-coll-link]").forEach(a=>a.addEventListener("click",()=>{const cat=a.dataset.collLink;
  setTimeout(()=>{const ch=document.querySelector(`#collChips .chip[data-cat="${cat}"]`);if(ch)ch.click()},60)}));
 const calcScheme=()=>{const a=Math.min(100000,Math.max(0,Number($("#schemeAmt").value)||0));
  $("#schemeTotal").textContent=inr(a*11);
  const sv=$("#schemeValue");if(sv)sv.textContent=inr(a*11+a*0.75);
 const sb=$("#schemeBonus");if(sb)sb.textContent=inr(a*0.75);
  $("#schemeGrams").textContent=r.k22?((a*11+a*0.75)/r.k22).toFixed(2):"—"};
 $("#schemeAmt").oninput=calcScheme;
}

function customerPage(c,balance,totalPurchases,totalPaid,inv,pays,girvi,schemes,tokenValue){
 inv=inv||[];pays=pays||[];girvi=girvi||[];schemes=schemes||[];
 const invSum=inv.reduce((a,i)=>a+fin(i.total),0),paySum=pays.reduce((a,x)=>a+fin(x.amount),0);
 totalPurchases=fin(totalPurchases)>0?fin(totalPurchases):invSum;
 totalPaid=fin(totalPaid)>0||paySum===0?fin(totalPaid):paySum;
 balance=Number.isFinite(Number(balance))&&!(fin(balance)===0&&totalPurchases>totalPaid)?fin(balance):Math.max(0,totalPurchases-totalPaid);
 const pct=totalPurchases>0?Math.min(100,Math.round(totalPaid/totalPurchases*100)):(balance>0?0:100);
 const tl=[...inv.map(i=>({d:i.date,t:"Purchase · "+i.no,sub:i.items,a:-i.total,cls:"buy",mark:"↓",invNo:i.no})),
           ...pays.map(x=>({d:x.date,t:"Payment · "+(x.mode||"-"),sub:x.invoiceNo||"Khata payment",a:x.amount,cls:"pay",mark:"↑"}))]
          .sort((a,b)=>String(b.d).localeCompare(String(a.d))).slice(0,LIM.customerHistoryLimit);
 $("#app").innerHTML=`<div class="cust-screen"><div class="cust-top"><div class="cust-top-in"><span>Your private account link · No login needed</span><a class="btn gold small" href="#/">Shop Website</a></div></div>
 <main class="customer-wrap">
 <div class="cust-head">${brandBlock()}<h1>Namaste, ${esc(c.name)}</h1>
 <p>Your account with ${esc(SHOP.name)} — purchases, payments and scheme, always up to date.</p></div>
 <div class="cust-url"><span>${esc(location.host)}/#/c/…</span><button class="btn small" id="copyCustUrl">Copy Link</button></div>
 <div class="balance-card"><small>Your balance (udhaar)</small><div class="amt num">${inr(balance)}</div>
 <p>Paid ${inr(totalPaid)} of ${inr(totalPurchases)} total purchases.</p>
 <div class="progress"><i style="width:${pct}%"></i></div>
 <div class="bar-labels"><span>${pct}% paid</span><span>Balance ${inr(balance)}</span></div></div>
 <div class="card cust-sec"><h2>Purchases &amp; payments</h2>
 ${tl.map(x=>`<div class="tl-row"><div class="tl-dot ${x.cls}">${x.mark}</div><div class="grow"><b>${esc(x.t)}</b><span>${esc(fmtDateIST(x.d))} · ${esc(x.sub)}</span>${x.invNo&&tokenValue?`<a class="inv-view-link" href="#/c/${encodeURIComponent(tokenValue)}/invoice/${encodeURIComponent(x.invNo)}">View / download invoice →</a>`:""}</div><div class="amt num" style="color:${x.a>0?"var(--green)":"var(--ink)"}">${x.a>0?"− ":""}${inr(Math.abs(x.a))}</div></div>`).join("")||'<p class="muted">No purchases or payments yet.</p>'}</div>
 <div class="cust-grid">

 <div class="card cust-sec"><h2>Gold scheme</h2>${schemes.length?schemes.map(g=>`<div class="tl-row"><div class="grow"><b>${inr(g.monthly)}/month</b><span>${g.paidMonths}/${g.totalMonths} paid · Next ${esc(g.nextDue?fmtDateIST(g.nextDue):"-")}</span></div><span class="badge ok">${esc(statusLabel(g.status))}</span></div>`).join(""):'<p class="muted">No gold scheme yet.</p>'}</div>
 </div>
 <div class="cust-actions"><a class="btn whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I am "+c.name+". I want to ask about my account balance.")}">WhatsApp the Shop</a>
 <a class="btn navy" href="tel:+91${SHOP.whatsapp}">Call the Shop</a></div>
 <p class="muted small" style="text-align:center;margin-top:16px">This private link is only for you — please do not share it with anyone. It works without any password, and the shop can reset it anytime if your phone is lost.</p>
 </main></div>`+footer();
 enhanceTables();
 const cp=$("#copyCustUrl");if(cp)cp.onclick=async()=>{await navigator.clipboard.writeText(location.href);toast("Account link copied")};
}
function customerInvoicePage(c,i,tokenValue){
 $("#app").innerHTML=`<main class="inv-page"><div class="inv-wrap">
 <a class="inv-back no-print" href="#/c/${encodeURIComponent(tokenValue)}">← My Account</a>
 <div class="inv-bar no-print"><div><b>Tax Invoice ${esc(i.no)}</b>
 <span>Print on A4, or choose “Save as PDF” in the print dialog.</span></div>
 <div class="inv-bar-btns"><button type="button" id="custInvDownload">Download PDF</button>
 <button type="button" id="custInvPrint">Print / Save as PDF</button></div></div>
 ${invoiceSheetHTML(i)}
 <p class="inv-private-note no-print">This private invoice link is only for you — please do not share it with anyone.</p>
 </div></main>`;
 $("#custInvDownload").onclick=()=>downloadInvoicePDF(i,$(".inv-sheet"));
 $("#custInvPrint").onclick=()=>printInvoice(i);
}
function customerLinkError(tokenValue,detail){
 $("#app").innerHTML=`<main class="customer-wrap"><div class="cust-head">${brandBlock()}</div><div class="notice error">This account link is not valid. Please ask the shop for a new link on WhatsApp.</div><p style="text-align:center"><a class="btn whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, my account link is not opening. Please send a new link.")}">Ask on WhatsApp</a></p></main>`+footer();
}
function renderInvoiceFromAccount(data,invoiceNo,tokenValue){
 const inv=(data&&data.invoices||[]).find(x=>x.invoice_no===invoiceNo);
 if(!inv)return false;
 const items=(inv.items||[]).map(x=>({description:x.description,hsn:x.hsn||"7113",qty:num(x.qty),rate:num(x.rate),weight:x.weight_grams||"",purity:x.purity||"",making:num(x.making_charge),makingPct:num(x.making_percent),wastagePct:num(x.wastage_percent),wastage:num(x.wastage_charge),hallmark:num(x.hallmark_charge),huid:x.huid||"",gst:x.gst_percent!=null?num(x.gst_percent):3,amount:num(x.amount)}));
 const total=num(inv.grand_total);
 let taxable=num(inv.taxable_amount),cgst=num(inv.cgst_amount),sgst=num(inv.sgst_amount);
 if(!(taxable>0)){
  const itemSum=items.reduce((a,x)=>a+fin(x.amount),0);
  taxable=itemSum>0?round2(itemSum):round2(total/1.03);
 }
 if(!(cgst+sgst>0)&&total>taxable){const g=round2(total-taxable);cgst=round2(g/2);sgst=round2(g-cgst)}
 customerInvoicePage(data.customer,{no:inv.invoice_no,date:istKey(inv.created_at),createdAt:inv.created_at,
  customerName:data.customer.name,phone:data.customer.phone||"",address:data.customer.address||"",
  items,taxable,cgst,sgst,round:num(inv.round_off),total,paid:num(inv.amount_paid),paymentMode:inv.payment_mode||"",
  payments:(data.payments||[]).filter(x=>x.invoice_id===inv.id)},tokenValue);
 return true;
}
function renderCustomer(tokenValue,invoiceNo){
 if(LIVE){renderCustomerLive(tokenValue,invoiceNo);return}
 const c=db.customers.find(x=>x.token===tokenValue);
 if(!c){customerLinkError(tokenValue);return}
 if(invoiceNo){
  const inv=db.invoices.find(x=>x.customerId===c.id&&x.no===invoiceNo&&!x.deleted);
  if(!inv){customerLinkError(tokenValue);return}
  customerInvoicePage(c,{...inv,payments:db.payments.filter(p=>p.customerId===c.id&&p.invoiceNo===inv.no)},tokenValue);
  return;
 }
 const invAll=db.invoices.filter(i=>i.customerId===c.id&&!i.deleted);
 const paysAll=db.payments.filter(x=>x.customerId===c.id);
 customerPage(c,customerBalance(c.id),invAll.reduce((a,i)=>a+i.total,0),paysAll.reduce((a,x)=>a+x.amount,0),
  [...invAll].reverse().slice(0,LIM.customerHistoryLimit).map(i=>({no:i.no,date:i.date,items:i.items.map(x=>x.description).join(", "),total:i.total})),
  [...paysAll].reverse().slice(0,LIM.customerHistoryLimit),
  db.girvi.filter(g=>g.customerId===c.id&&!g.deleted),
  db.schemes.filter(g=>g.customerId===c.id&&!g.deleted),tokenValue);
}
async function renderCustomerLive(tokenValue,invoiceNo){
 $("#app").innerHTML=topbar()+`<main class="customer-wrap"><div class="notice">Loading ${invoiceNo?"your invoice":"your account"}…</div></main>`+footer();
 try{
  if(invoiceNo){
   let data;
   try{data=await window.KJ_API.customerInvoice(tokenValue,invoiceNo)}
   catch(e){
    // Distinguish a bad account link from a missing invoice: if the
    // account opens, render the invoice from it / say exactly what is
    // missing instead of a generic "link not valid".
    let acct=null;try{acct=await window.KJ_API.customerAccount(tokenValue)}catch(_){}
    if(acct&&renderInvoiceFromAccount(acct,invoiceNo,tokenValue))return;
    customerLinkError(tokenValue,acct
     ?`account found, invoice ${invoiceNo} not found (deleted or not synced yet) · code length ${String(tokenValue||"").length}`
     :`account not found · invoice ${invoiceNo} · code length ${String(tokenValue||"").length} · server ${e.status||"error"}`);
    return;
   }
   if(!data||!data.invoice){
    // Older deployed function ignores invoice_no and returns account data.
    if(renderInvoiceFromAccount(data,invoiceNo,tokenValue))return;
    customerLinkError(tokenValue,`account found, invoice ${invoiceNo} not found (deleted or not synced yet) · code length ${String(tokenValue||"").length}`);
    return;
   }
   const v=data.invoice;
   customerInvoicePage(data.customer,{
    no:v.invoice_no,date:istKey(v.created_at),createdAt:v.created_at,
    customerName:v.customer_name,phone:v.customer_phone||"",address:v.customer_address||"",
    items:(v.items||[]).map(x=>({description:x.description,hsn:x.hsn,qty:num(x.qty),rate:num(x.rate),
     weight:x.weight_grams||"",purity:x.purity||"",making:num(x.making_charge),makingPct:num(x.making_percent),wastagePct:num(x.wastage_percent),wastage:num(x.wastage_charge),hallmark:num(x.hallmark_charge),huid:x.huid||"",
     gst:num(x.gst_percent),amount:num(x.amount)})),
    taxable:num(v.taxable_amount),cgst:num(v.cgst_amount),sgst:num(v.sgst_amount),
    round:num(v.round_off),total:num(v.grand_total),paid:num(v.amount_paid),
    paymentMode:v.payment_mode||"",payments:data.payments||[]
   },tokenValue);
   return;
  }
  const data=await window.KJ_API.customerAccount(tokenValue);
  customerPage(data.customer,data.balance,data.totalPurchases,data.totalPaid,
   (data.invoices||[]).map(i=>({no:i.invoice_no,date:istKey(i.created_at),items:(i.items||[]).map(x=>x.description).join(", "),total:i.grand_total})),
   (data.payments||[]).map(x=>({date:istKey(x.created_at),mode:x.mode,amount:x.amount})),
   (data.girvi||[]).map(g=>({item:g.item_description,loan:g.loan_amount,due:g.due_date,status:g.status})),
   (data.schemes||[]).map(g=>({monthly:g.monthly_amount,paidMonths:g.months_paid,totalMonths:g.months_total,nextDue:g.next_due_date,status:g.status})),tokenValue);
 }catch(e){customerLinkError(tokenValue,`account not found · code length ${String(tokenValue||"").length} · server ${e.status||"error"}`)}
}

function eyeBtn(){return `<button type="button" class="eye-btn" aria-label="Show password" title="Show password"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg></button>`}
function loginHead(title,sub){return `${brandBlock()}<div class="login-orn"><span></span><i></i><span></span></div><h1>${title}</h1><p class="login-sub">${sub}</p>`}
function bindEyes(scope){(scope||document).querySelectorAll('.eye-btn').forEach(b=>b.onclick=()=>{const i=b.parentElement.querySelector('input');const show=i.type==='password';i.type=show?'text':'password';b.setAttribute('aria-label',show?'Hide password':'Show password');b.classList.toggle('on',show);i.focus()})}
// ---- Password recovery (Supabase email link) ----
// The reset email returns to the site root with the tokens in the hash:
// #access_token=...&refresh_token=...&expires_in=3600&type=recovery
// An expired/used link returns #error=...&error_description=... instead.
// Tokens are kept in memory only and scrubbed from the URL immediately.
function captureRecovery(){
 if(!LIVE)return false;
 const raw=location.hash.startsWith("#")?location.hash.slice(1):"";
 if(!raw||raw.startsWith("/"))return false;
 const p=new URLSearchParams(raw);
 if(p.get("type")==="recovery"&&p.get("access_token")){
  recoveryTokens={access_token:p.get("access_token"),refresh_token:p.get("refresh_token")||"",
   expires_at:p.get("expires_in")?Math.floor(Date.now()/1000)+Number(p.get("expires_in")):null};
  recoveryError="";
 }else if(p.get("error")||p.get("error_code")){
  recoveryTokens=null;
  recoveryError=(p.get("error_description")||"This reset link is invalid or has expired.").replace(/\+/g," ");
 }else return false;
 history.replaceState(null,"",location.pathname+location.search+"#/admin");
 return true;
}
function renderRecovery(){
 if(recoveryError||!recoveryTokens){
  $("#app").innerHTML=`<main class="login-wrap"><form class="login" id="forgotForm">${loginHead("Reset link expired",esc(recoveryError||"This reset link is invalid or has expired."))}
  ${notice?`<div class="notice ${noticeKind}">${esc(notice)}</div>`:""}
  <div class="field"><label>Email</label><div class="input-wrap"><span class="input-ic">${icon("mail")}</span><input name="email" type="email" required autocomplete="email" placeholder="Enter shop email"></div></div>
  <div class="actions"><button class="btn gold login-btn">Send New Reset Link</button></div><a class="login-back" href="#/admin" id="backLogin">← Back to Login</a><div class="hidden"></div></form></main>`;
  bindForgotForm();return;
 }
 $("#app").innerHTML=`<main class="login-wrap"><form class="login" id="recoveryForm">${loginHead("Set new password","Choose a new password for the shop admin login. You will be logged in straight after saving.")}
 ${notice?`<div class="notice ${noticeKind}">${esc(notice)}</div>`:""}
 <div class="field"><label>New Password</label><div class="input-wrap pass-wrap"><span class="input-ic">${icon("lock")}</span><input name="pass" type="password" required minlength="6" autocomplete="new-password" placeholder="New password">${eyeBtn()}</div></div>
 <div class="field"><label>Confirm New Password</label><div class="input-wrap pass-wrap"><span class="input-ic">${icon("lock")}</span><input name="pass2" type="password" required minlength="6" autocomplete="new-password" placeholder="Confirm password">${eyeBtn()}</div></div>
 <p class="muted" style="font-size:13px">At least 6 characters. Keep it private — anyone with this password can open billing and khata.</p>
 <div class="actions"><button class="btn gold login-btn">Save Password &amp; Login</button></div><a class="login-back" href="#/admin" id="cancelRecovery">← Back to Login</a><div class="hidden"></div></form></main>`;
 bindEyes($("#recoveryForm"));$("#cancelRecovery").onclick=()=>{recoveryTokens=null;notice="";noticeKind="error";renderAdmin()};
 $("#recoveryForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
  const pass=String(f.get("pass")||""),pass2=String(f.get("pass2")||"");
  if(pass.length<6){notice="Password must be at least 6 characters.";noticeKind="error";renderRecovery();return}
  if(pass!==pass2){notice="Both passwords do not match. Please type again.";noticeKind="error";renderRecovery();return}
  const btn=e.target.querySelector("button");btn.disabled=true;btn.textContent="Saving…";
  try{
   const user=await window.KJ_API.updatePassword(recoveryTokens.access_token,pass);
   window.KJ_API.adoptSession({...recoveryTokens,user:user&&user.id?{id:user.id,email:user.email}:null});
   recoveryTokens=null;
   const prof=await window.KJ_API.myProfile();
   if(!prof){await window.KJ_API.signOut();notice="Password updated. Please login with your new password.";noticeKind="success";renderAdmin();return}
   session={name:prof.full_name,role:prof.role};markFullAuth();notice="Password updated successfully.";noticeKind="success";
   audit("login","admin",session.role);await startAdminLoad(false);
  }catch(err){
   notice=(err.message||"Password could not be updated.")+" Request a new reset link from the login page if this link has expired.";
   noticeKind="error";renderRecovery();
  }};
}
async function sendPasswordReset(email){
 if(window.KJ_API&&typeof window.KJ_API.requestPasswordReset==="function")return window.KJ_API.requestPasswordReset(email,location.origin+location.pathname);
 // Fallback if an older cached adapter is loaded: call Supabase Auth directly.
 const sb=(window.KJ_CONFIG||{}).supabase||{};
 const res=await fetch(sb.url+"/auth/v1/recover?redirect_to="+encodeURIComponent(location.origin+location.pathname),{method:"POST",headers:{apikey:sb.anonKey,Authorization:"Bearer "+sb.anonKey,"Content-Type":"application/json"},body:JSON.stringify({email})});
 if(!res.ok){let m="Reset link could not be sent. Please try again.";try{const b=await res.json();m=b.msg||b.message||b.error_description||m}catch(e){}throw new Error(m)}
 return true;
}
function bindForgotForm(){
 const back=$("#backLogin");if(back)back.onclick=()=>{recoveryError="";notice="";noticeKind="error";renderAdmin()};
 $("#forgotForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
  const rawId=String(f.get("email")||"").trim();const email=loginEmailFor(rawId);
  if(!email){notice="Enter the shop mobile number or login email to get the reset link.";noticeKind="error";renderForgot(rawId);return}
  const btn=e.target.querySelector("button");btn.disabled=true;btn.textContent="Sending…";
  try{
   await sendPasswordReset(email);
   notice="Reset link sent. Please check the inbox of "+email+" and open the link to set a new password.";
   noticeKind="success";
  }catch(err){notice=err.message||"Reset link could not be sent. Please try again.";noticeKind="error"}
  if(recoveryError)renderRecovery();else renderForgot(email);
 };
}
function renderForgot(prefill){
 $("#app").innerHTML=`<main class="login-wrap"><form class="login" id="forgotForm">${loginHead("Forgot password","Enter the shop mobile number or login email. We will send a link to set a new password.")}
 ${notice?`<div class="notice ${noticeKind}">${esc(notice)}</div>`:""}
 <div class="field"><label>Mobile / Email</label><div class="input-wrap"><span class="input-ic">${icon("mail")}</span><input name="email" required autocomplete="username" value="${esc(prefill||"")}" placeholder="Enter mobile number or email"></div></div>
 <div class="actions"><button class="btn gold login-btn">Send Reset Link</button></div><a class="login-back" href="#/admin" id="backLogin">← Back to Login</a><div class="hidden"></div></form></main>`;
 bindForgotForm();
}
const TABS=[["dashboard","Dashboard"],["billing","Billing"],["stock","Stock & Tags"],["customers","Customers / Khata"],["alerts","Alerts & WhatsApp"],["girvi","Girvi"],["scheme","Gold Scheme"],["karigar","Karigar"],["orders","Orders / Repair"],["cashbook","Cash Book"],["reports","Reports"],["portfolio","Portfolio Manager"],["settings","Settings"]];
// ---- Premium dashboard loading skeleton ----
// Shown while a stored session is restored / shop data loads on refresh,
// instead of a lone "Loading…" pill on the navy login background. It mirrors
// the real dashboard shape (sidebar, KPI cards, collection, chart, rates,
// recent bills) with real labels and shimmer placeholders — no fake numbers,
// so nothing on screen can be mistaken for actual sales or balances.
function adminSkeletonContent(){
 const name=(session&&session.name)||(authMeta&&authMeta.name)||"";
 const bar=(w,h)=>`<span class="sk" style="width:${w};height:${h||"14px"}"></span>`;
 const kpi=label=>`<div class="kpi sk-kpi"><small>${label}</small>${bar("62%","26px")}${bar("82%","12px")}</div>`;
 const row=label=>`<div class="rate-row"><span>${label}</span>${bar("92px","16px")}</div>`;
 return `<div class="page-head sk-head"><div><p class="eyebrow">Admin · ${esc(SHOP.shortName)}, Ladniya</p>
 <h1>${name?"Good day, "+esc(name):"Opening your dashboard"}</h1>
 <p>Loading sales, stock and khata — please wait. Do not enter a bill yet.</p></div>
 <span class="sk-status"><span class="sk-dot"></span>Loading shop data…</span></div>
 <div class="sk-progress" aria-hidden="true"><i></i></div>
 <div aria-hidden="true">
 <div class="kpis">${["Today's Sales","Gold Rate 22K","Stock Value","Khata Pending","Girvi Outstanding","Scheme Monthly Due"].map(kpi).join("")}</div>
 <div class="card" style="margin-top:16px"><h3 style="margin-top:0">Today's collection</h3>${row("Cash")}${row("UPI")}${row("Card")}</div>
 <div class="dash-cols"><div class="card"><h3 style="margin-top:0">Sales — last 7 days</h3>
 <div class="sk-chart">${[42,68,50,84,58,96,72].map(h=>`<span class="sk sk-bar" style="height:${h}%"></span>`).join("")}</div></div>
 <div class="card"><h3 style="margin-top:0">Today's rates</h3>${row("Gold 24K")}${row("Gold 22K")}${row("Gold 18K")}${row("Silver")}</div></div>
 <h3>Recent bills</h3><div class="card sk-table">${[92,78,86,70].map(w=>`<div class="sk-trow">${bar(w+"%")}${bar("74px")}</div>`).join("")}</div>
 </div>`;
}
function adminLoadingHTML(){
 const nav=TABS.map(t=>`<div class="sk-nav-item ${t[0]==="dashboard"?"active":""}"><span class="ic">${icon(t[0])}</span>${t[1]}</div>`).join("");
 const mobile=TABS.map(t=>`<span class="sk-tab ${t[0]==="dashboard"?"active":""}">${t[1]}</span>`).join("");
 return `<div role="status" aria-label="Loading dashboard" aria-busy="true">
 <div class="mobile-tabs sk-mobile-tabs" aria-hidden="true">${mobile}</div>
 <div class="admin-shell"><aside class="sidebar sk-sidebar" aria-hidden="true">${brandBlock()}
 <nav>${nav}</nav>
 <div class="side-rate"><small>Today's Gold Rate · 22K</small><span class="sk" style="width:58%;height:22px;margin:8px 0"></span><span class="sk" style="width:82%;height:12px"></span></div></aside>
 <main class="main">${adminSkeletonContent()}</main></div></div>`;
}
// Central admin load with visible failure + Retry. A slow/hung server must
// never leave an endless skeleton: adapter requests time out (20s), the
// error lands here, and Retry re-runs the whole load. Session is kept on
// timeout/network errors (no forced re-login loop).
async function startAdminLoad(restore){
 if(adminLoading)return;
 adminLoading=true;adminLoadError="";$("#app").innerHTML=adminLoadingHTML();
 try{
  if(restore||!session){
   await window.KJ_API.refreshIfNeeded();
   const prof=await window.KJ_API.myProfile();
   if(!prof)throw new Error("This login has no shop profile. Ask the owner to add your role.");
   session={name:prof.full_name,role:prof.role};
  }
  // Watchdog: even if a promise never settles, the skeleton ends and the
  // Retry screen shows. The underlying load keeps running and, if it
  // later succeeds, loadAdminData clears the error and opens the dashboard.
  await Promise.race([loadAdminData(),new Promise((_,rej)=>setTimeout(()=>{const e=new Error("Dashboard is taking too long to load. Check the internet connection and tap Retry.");e.code="timeout";rej(e)},30000))]);
  if(adminLoadWarnings.length){notice="Dashboard opened, but these sections could not load: "+adminLoadWarnings.join(", ")+". Bills and khata are safe — refresh after a minute.";noticeKind="error"}
 }catch(e){
  if(session&&(e.code==="timeout"||e.code==="network"||adminLoaded===false&&window.KJ_API.session())){
   // Logged in but data did not load: keep session, offer Retry.
   adminLoadError=e.message||"Shop data could not be loaded.";
  }else{
   await window.KJ_API.signOut();session=null;notice=e.message||"Login failed.";noticeKind="error";
  }
 }
 adminLoading=false;
 try{renderAdmin()}catch(e){adminLoadError="Dashboard display error: "+(e.message||e);try{renderAdminLoadError()}catch(_){}}
}
function renderAdminLoadError(){
 $("#app").innerHTML=`<main class="login-wrap"><div class="login" role="alert">${loginHead("Dashboard could not load","You are logged in, but shop data did not arrive. Your bills and khata are safe — nothing was changed.")}
 <div class="notice error">${esc(adminLoadError)}</div>
 <div class="actions"><button class="btn gold login-btn" id="adminRetry">Retry Loading Dashboard</button></div>
 <a class="login-back" href="#/" id="adminErrHome">← Back to Store Website</a>
 <a class="login-back" href="#/admin" id="adminErrLogout" style="margin-top:10px;font-size:13px">Sign out and login again</a>
 <p class="login-secure">${icon("shield")} If Retry keeps failing, check internet, then try after a minute</p></div></main>`;
 $("#adminRetry").onclick=()=>startAdminLoad(false);
 $("#adminErrLogout").onclick=e=>{e.preventDefault();adminLoadError="";fullLogout("Signed out. Login with your mobile / email and password.")};
}
function renderAdmin(){
 if(hasStoredSession()&&!forceFullLogin){
  if(!authMeta||fullLoginExpired()){
   expireStoredSession(fullLoginExpired()?`${FULL_LOGIN_HOURS} hours complete — please login again with your mobile / email and password.`:"For safety, please login with your mobile / email and password.");
  }else if(quickUnlockAvailable()&&(authMeta.locked||idleTooLong())){
   if(session){session=null;adminLoaded=false;authMeta.locked=true;lsSet("kj_auth_meta",authMeta)}
   renderPasscode();return;
  }
 }
 if(LIVE&&session&&!adminLoaded&&adminLoadError&&!adminLoading){renderAdminLoadError();return}
 if(LIVE&&!session&&window.KJ_API.session()&&!adminLoading&&!forceFullLogin){
  startAdminLoad(true);return;
 }
 if(!session){
  $("#app").innerHTML=`<main class="login-wrap"><form class="login" id="loginForm">${loginHead("Welcome back","Login to manage billing, stock, khata and your public store portfolio.")}
  ${notice?`<div class="notice ${noticeKind}">${esc(notice)}</div>`:""}
  <div class="field"><label>Mobile / Email</label><div class="input-wrap"><span class="input-ic">${icon("mail")}</span><input name="user" required autocomplete="username" placeholder="${LIVE?"Enter mobile number or email":"Enter user ID / mobile"}"></div></div>
  <div class="field"><label>Password</label><div class="input-wrap pass-wrap"><span class="input-ic">${icon("lock")}</span><input name="pass" type="password" required autocomplete="current-password" placeholder="Enter password">${eyeBtn()}</div></div>
  ${LIVE?`<div class="forgot-row"><a href="#/admin" id="forgotLink">Forgot password?</a></div>`:""}
  <div class="actions"><button class="btn gold login-btn">Login to Admin Panel</button></div>
  <a class="login-back" href="#/">← Back to Store Website</a>
  <p class="login-secure">${icon("shield")} Secure shop login · Only owner &amp; staff</p></form></main>`;
  bindEyes($("#loginForm"));const fl=$("#forgotLink");if(fl)fl.onclick=e=>{e.preventDefault();notice="";noticeKind="error";
   renderForgot(String(($("#loginForm [name=user]")||{}).value||"").trim())};
  $("#loginForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
   if(LIVE){try{const email=loginEmailFor(f.get("user"));
     if(!email)throw new Error("This mobile number is not registered for shop login. Use the shop mobile number or login email.");
     await window.KJ_API.signIn(email,f.get("pass"));
     const prof=await window.KJ_API.myProfile();
     if(!prof){await window.KJ_API.signOut();throw new Error("This login has no shop profile. Ask the owner to add your role.")}
     session={name:prof.full_name,role:prof.role};markFullAuth();notice="";audit("login","admin",session.role);await startAdminLoad(false)}
    catch(err){if(session&&!adminLoaded)adminLoadError=err.message||"Shop data could not be loaded.";else{notice=err.message||"Login failed.";noticeKind="error"}renderAdmin()}return}
   const demoUser=["owner","staff"].includes(f.get("user"))?f.get("user"):(loginEmailFor(f.get("user"))?"owner":null);
   if(f.get("pass")!=="demo123"||!demoUser){notice="Wrong user ID or password.";renderAdmin();return}
   session={name:demoUser==="owner"?SHOP.owner:"Shop Staff",role:demoUser};sessionStorage.setItem("kj_session",JSON.stringify(session));markFullAuth();notice="";audit("login","admin",session.role);renderAdmin()};
  return;
 }
 const views={dashboard:viewDashboard,billing:viewBilling,stock:viewStock,customers:viewCustomers,girvi:()=>viewSimple("girvi"),scheme:()=>viewSimple("scheme"),karigar:()=>viewSimple("karigar"),orders:()=>viewSimple("orders"),alerts:viewAlerts,cashbook:viewCashbook,reports:viewReports,portfolio:viewPortfolio,settings:viewSettings};
 $("#app").innerHTML=`<div class="mobile-tabs">${TABS.map(t=>`<button data-tab="${t[0]}" class="${adminTab===t[0]?"active":""}">${t[1]}</button>`).join("")}<button id="logoutM">${passRec?"Lock":"Logout"}</button></div>
 <div class="admin-shell"><aside class="sidebar">${brandBlock()}
 <nav>${TABS.map(t=>`<button data-tab="${t[0]}" class="${adminTab===t[0]?"active":""}"><span class="ic">${icon(t[0])}</span>${t[1]}</button>`).join("")}</nav>
 <div class="side-rate"><small>Today's Gold Rate · 22K</small>
 <div class="r num">${db.rates.k22?inr(db.rates.k22)+" / g":"Not set"}</div><p>Silver ${db.rates.silver?inr(db.rates.silver)+" / g":"—"} · ${esc(db.rates.updated)}</p>
 <button class="btn gold small" onclick="location.hash='#/'">View Store Website</button>
 <button class="btn small" id="logout">${passRec?"Lock":"Logout"}</button>
 <div class="muted" style="font-size:12.5px;margin-top:8px;text-align:center">${esc(session.name)} · ${esc(session.role)}</div></div></aside>
 <main class="main">${notice?`<div class="notice ${notice.startsWith("Error")?"error":"success"}">${esc(notice)}</div>`:""}${passcodeBanner()}<div id="adminView"></div></main></div>`;
 $$("[data-tab]").forEach(b=>b.onclick=()=>{adminTab=b.dataset.tab;notice="";renderAdmin()});
 const mt=document.querySelector(".mobile-tabs");if(mt&&window.innerWidth<=860){const act=mt.querySelector("button.active");if(act)mt.scrollLeft=Math.max(0,act.offsetLeft-(mt.clientWidth-act.clientWidth)/2)}
 const doLogout=()=>{if(passRec&&authMeta)lockNow();else fullLogout()};
 $("#logout").onclick=doLogout;const lm=$("#logoutM");if(lm)lm.onclick=doLogout;
 bindPasscodeForm("passcodeSetForm");
 if(LIVE&&!adminLoaded){
  if(adminLoadError&&!adminLoading){renderAdminLoadError();return}
  $("#adminView").innerHTML=`<div role="status" aria-label="Loading dashboard" aria-busy="true">${adminSkeletonContent()}</div>`;
  if(!adminLoading)startAdminLoad(false);
  return}
 views[adminTab]();enhanceTables($("#adminView"));
}
function head(title,sub,eyebrow,action){return `<div class="page-head"><div><p class="eyebrow">${esc(eyebrow||SHOP.shortName+" · Admin")}</p><h1>${title}</h1><p>${sub}</p></div>${action||""}</div>`}
function viewDashboard(){
 const todayInv=db.invoices.filter(i=>i.date===today()&&!i.deleted);
 const outstanding=db.customers.filter(c=>!c.deleted).reduce((a,c)=>a+customerBalance(c.id),0);
 const low=db.stock.filter(x=>!x.deleted&&x.qty<=2), ready=db.orders.filter(o=>!o.deleted&&o.status==="ready");
 const girviOut=db.girvi.filter(g=>!g.deleted&&g.status!=="released").reduce((a,g)=>a+(Number(g.loan)||0),0);
 const schemeDue=db.schemes.filter(g=>!g.deleted&&g.status==="active").reduce((a,g)=>a+(Number(g.monthly)||0),0);
 const stockVal=db.stock.filter(x=>!x.deleted).reduce((a,x)=>a+x.rate*x.qty,0);
 const days=[...Array(7)].map((_,k)=>{const d=new Date(Date.now()-(6-k)*86400000);const key=istKey(d);
   return {label:d.toLocaleDateString("en-IN",{weekday:"short",timeZone:"Asia/Kolkata"}),amt:db.invoices.filter(i=>i.date===key&&!i.deleted).reduce((a,i)=>a+i.total,0),today:k===6}});
 const todayPay=db.payments.filter(x=>x.date===today());
 const paySplit=m=>todayPay.filter(x=>String(x.mode||"").toLowerCase().includes(m)).reduce((a,x)=>a+fin(x.amount),0);
 const maxAmt=Math.max(1,...days.map(d=>d.amt));
 const kpi=(label,val,sub)=>`<div class="kpi"><small>${label}</small><div class="v num">${val}</div><p>${sub}</p></div>`;
 $("#adminView").innerHTML=head("Good day, "+esc(session.name),"Sales, rates, stock, khata, girvi and scheme dues — the whole shop on one screen.","Admin · "+SHOP.shortName+", Ladniya",
  `<button class="btn gold" onclick="document.querySelector('[data-tab=billing]').click()">+ New Bill</button>`)+
 ((low.length||ready.length)?`<div class="alert-banner"><strong>Attention today:</strong> ${low.length?low.length+" item(s) low on stock. ":""}${ready.length?ready.length+" repair/order(s) ready for delivery.":""} <button class="btn small" onclick="document.querySelector('[data-tab=alerts]').click()">Open Alerts &amp; WhatsApp</button></div>`:"")+`
 <div class="kpis">
 ${kpi("Today's Sales",inr(todayInv.reduce((a,i)=>a+i.total,0)),todayInv.length+" bill(s) today")}
 ${kpi("Gold Rate 22K",db.rates.k22?inr(db.rates.k22):"Not set","per gram · Silver "+(db.rates.silver?inr(db.rates.silver)+"/g":"—"))}
 ${kpi("Stock Value",inr(stockVal),db.stock.filter(x=>!x.deleted).length+" tagged items · "+low.length+" low")}
 ${kpi("Khata Pending",inr(outstanding),db.customers.filter(c=>!c.deleted&&customerBalance(c.id)>0).length+" customers with balance")}
 ${kpi("Girvi Outstanding",inr(girviOut),db.girvi.filter(g=>!g.deleted&&g.status!=="released").length+" active loans")}
 ${kpi("Scheme Monthly Due",inr(schemeDue),db.schemes.filter(g=>!g.deleted&&g.status==="active").length+" active members")}
 </div>
 <div class="card" style="margin-top:16px"><h3 style="margin-top:0">Today's collection</h3>
 <div class="rate-row"><span>Cash</span><b class="num">${inr(paySplit("cash"))}</b></div>
 <div class="rate-row"><span>UPI</span><b class="num">${inr(paySplit("upi"))}</b></div>
 <div class="rate-row"><span>Card</span><b class="num">${inr(paySplit("card"))}</b></div>
 <div class="actions"><button class="btn gold" onclick="document.querySelector('[data-tab=billing]').click()">+ New Bill</button>
 <button class="btn" onclick="document.querySelector('[data-tab=customers]').click()">Receive Khata Payment</button></div></div>
 <div class="dash-cols"><div class="card"><h3 style="margin-top:0">Sales — last 7 days</h3><p class="muted small">Daily billed amount (latest ${LIM.pageSize} bills loaded)</p>
 <div class="bar-chart">${days.map(d=>`<div class="bar-col"><b class="num">${d.amt?inr(d.amt):""}</b><div class="bar ${d.today?"today":""}" style="height:${Math.max(4,Math.round(d.amt/maxAmt*110))}px"></div><span>${d.label}</span></div>`).join("")}</div></div>
 <div class="card"><h3 style="margin-top:0">Today's rates</h3>
 ${[["Gold 24K",db.rates.k24],["Gold 22K",db.rates.k22],["Gold 18K",db.rates.k18],["Silver",db.rates.silver]].map(x=>`<div class="rate-row"><span>${x[0]}</span><b class="num">${x[1]?inr(x[1])+" / g":"Not set"}</b></div>`).join("")}
 <div class="actions"><button class="btn gold" onclick="document.querySelector('[data-tab=settings]').click()">Update rates</button></div></div></div>
 <h3>Recent bills</h3>${invoiceTable(db.invoices.filter(i=>!i.deleted).slice(-8).reverse())}`;
 bindInvoiceActions();
}
function invoiceTable(list){
 const owner=!!(session&&session.role==="owner");
 return `<div class="table-wrap"><table><tr><th>Bill No</th><th>Date</th><th>Customer</th><th>Total</th><th>Paid</th><th>Balance</th><th>Action</th></tr>
 ${list.map(i=>`<tr><td>${esc(i.no)}</td><td>${esc(fmtDateIST(i.date))}</td><td>${esc(i.customerName)}</td><td>${inr(i.total)}</td><td>${inr(i.paid)}</td><td>${inr(Math.max(0,i.total-i.paid))}</td>
 <td><button class="btn small" data-preview="${i.id}">Preview</button> <button class="btn small" data-download="${i.id}">Download PDF</button> <button class="btn small whatsapp" data-wa="${i.id}">WhatsApp</button>${owner?` <button class="btn small danger" data-delete-bill="${i.id}" title="Delete this bill (owner only)">Delete</button>`:""}</td></tr>`).join("")||'<tr><td colspan="7">No bills yet.</td></tr>'}</table></div>`;
}
function bindInvoiceActions(root=document){
 $$("[data-preview]",root).forEach(b=>b.onclick=async()=>previewInvoice(await ensureInvoiceItems(db.invoices.find(i=>i.id===b.dataset.preview))));
 $$("[data-download]",root).forEach(b=>b.onclick=async()=>downloadInvoicePDF(await ensureInvoiceItems(db.invoices.find(i=>i.id===b.dataset.download))));
 $$("[data-wa]",root).forEach(b=>b.onclick=()=>{const i=db.invoices.find(x=>x.id===b.dataset.wa);const c=db.customers.find(x=>x.id===i.customerId);
  if(LIVE&&(!c||!c.token||String(i.id).startsWith("inv"))){toast("Bill is still saving — wait a moment, then send WhatsApp from Recent Bills");return}
  openWhatsAppInvoice(i,c)});
 $$("[data-delete-bill]",root).forEach(b=>b.onclick=()=>deleteBill(db.invoices.find(i=>i.id===b.dataset.deleteBill)));
}
// ---- Delete bill (owner only): soft-delete + stock restore + khata reversal ----
// The invoice row is never hard-deleted: deleted_at hides it from Recent
// Bills, totals, khata summary and the customer private link, and it stays
// in backups/audit. Linked payments are soft-deleted too, so the customer's
// khata balance drops by the bill total and the paid amount. Stock pieces
// deducted at billing go back into stock quantity.
function billStockRestore(inv){
 const byId=new Map();
 (inv.items||[]).forEach(r=>{if(r.stockId&&Number(r.qty)>0){
  const cur=byId.get(r.stockId)||{stockId:r.stockId,qty:0,name:r.description||"Stock item"};
  cur.qty+=Number(r.qty);byId.set(r.stockId,cur)}});
 return [...byId.values()];
}
function confirmDeleteBill(inv){
 return new Promise(resolve=>{
  document.querySelector(".kj-confirm-overlay")?.remove();
  const restore=billStockRestore(inv);
  const ov=document.createElement("div");
  ov.className="kj-confirm-overlay no-print";
  ov.innerHTML=`<div class="kj-confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="kjDelTitle">
   <div class="kj-confirm-icon">${icon("shield")}</div>
   <h3 id="kjDelTitle">Delete bill ${esc(inv.no)}?</h3>
   <p class="muted">${esc(inv.customerName)} · Total <b>${inr(inv.total)}</b> · Paid <b>${inr(inv.paid)}</b></p>
   <ul class="kj-confirm-list">
    <li>The bill will be removed from billing history and the customer's private link.</li>
    ${restore.length?`<li>Stock quantity will be restored: ${restore.map(r=>`${esc(r.name)} × ${r.qty}`).join(", ")}.</li>`:""}
    ${inv.paid>0?`<li>The ${inr(inv.paid)} payment recorded with this bill will be removed from the customer's khata.</li>`:""}
    <li>The record is kept safely in backup and audit trail — it is not erased permanently.</li>
   </ul>
   <div class="kj-confirm-btns">
    <button type="button" class="btn" data-del-cancel>Cancel</button>
    <button type="button" class="btn danger-solid" data-del-confirm>Delete Bill</button>
   </div></div>`;
  document.body.appendChild(ov);
  document.body.style.overflow="hidden";
  const done=v=>{ov.remove();document.body.style.overflow="";document.removeEventListener("keydown",onKey);resolve(v)};
  const onKey=e=>{if(e.key==="Escape")done(false)};
  document.addEventListener("keydown",onKey);
  ov.querySelector("[data-del-cancel]").onclick=()=>done(false);
  ov.querySelector("[data-del-confirm]").onclick=()=>done(true);
  ov.onclick=e=>{if(e.target===ov)done(false)};
  ov.querySelector("[data-del-cancel]").focus();
 });
}
let deletingBill=false;
async function deleteBill(inv){
 if(!inv||inv.deleted||deletingBill)return;
 await ensureInvoiceItems(inv);
 if(!session||session.role!=="owner"){toast("Only the shop owner can delete a bill.");return}
 if(!await confirmDeleteBill(inv))return;
 deletingBill=true;
 const restore=billStockRestore(inv);
 try{
  // Bill still in the offline queue never reached the server: drop it from
  // the queue and undo the local stock/payment effects only.
  const queued=db.offlineQueue.some(q=>q.id===inv.id||(q.payload&&q.payload.invoice&&q.payload.invoice.no===inv.no));
  if(queued){
   db.offlineQueue=db.offlineQueue.filter(q=>!(q.id===inv.id||(q.payload&&q.payload.invoice&&q.payload.invoice.no===inv.no)));
   restore.forEach(r=>{const s=db.stock.find(x=>x.id===r.stockId);if(s)s.qty+=r.qty});
   db.payments=db.payments.filter(p=>!(p.invoiceNo===inv.no&&p.customerId===inv.customerId));
   inv.deleted=true;audit("soft-delete","invoice",inv.no,"offline bill removed before sync");
   notice=`Bill ${inv.no} deleted. It had not synced yet, so stock and khata are restored.`;
   save();renderAdmin();return;
  }
  if(LIVE){
   const api=window.KJ_API,problems=[];
   // Soft-delete the invoice first: it disappears from history/khata/link
   // even if a later step fails, and a retry can never double-restore stock.
   try{await api.softDelete("invoices",inv.id)}
   catch(err){notice="Error: Bill could not be deleted ("+err.message+"). Nothing was changed.";renderAdmin();return}
   let payRemoved=0;
   try{
    const pays=await api.list("payments",{select:"id,amount",invoice_id:"eq."+inv.id,deleted_at:"is.null",limit:LIM.pageSize});
    for(const p of pays||[]){await api.softDelete("payments",p.id);payRemoved+=num(p.amount)}
   }catch(err){problems.push("khata payment removal failed ("+err.message+")")}
   for(const r of restore){
    try{
     const local=db.stock.find(x=>x.id===r.stockId);
     let cur=local?local.qty:null;
     if(cur===null){const rows=await api.list("stock_items",{select:"id,qty",id:"eq."+r.stockId,limit:1});cur=rows&&rows[0]?num(rows[0].qty):null}
     if(cur===null)throw new Error("stock item not found");
     await api.update("stock_items",r.stockId,{qty:cur+r.qty});
    }catch(err){problems.push(`stock restore for ${r.name} failed (${err.message})`)}
   }
   audit("soft-delete","invoice",inv.no,`total ${inr(inv.total)}, khata payment removed ${inr(payRemoved)}, stock restored ${restore.map(r=>r.name+" x"+r.qty).join(", ")||"none"}${problems.length?"; problems: "+problems.join("; "):""}`);
   await refreshAdmin(problems.length
    ?`Bill ${inv.no} deleted, but please check: ${problems.join("; ")}.`
    :`Bill ${inv.no} deleted. Stock quantity and customer khata are restored.`);
   return;
  }
  // Demo mode: same effects on local data.
  restore.forEach(r=>{const s=db.stock.find(x=>x.id===r.stockId);if(s)s.qty+=r.qty});
  const payRemoved=db.payments.filter(p=>p.invoiceNo===inv.no&&p.customerId===inv.customerId).reduce((a,p)=>a+p.amount,0);
  db.payments=db.payments.filter(p=>!(p.invoiceNo===inv.no&&p.customerId===inv.customerId));
  inv.deleted=true;
  audit("soft-delete","invoice",inv.no,`total ${inr(inv.total)}, khata payment removed ${inr(payRemoved)}, stock restored ${restore.map(r=>r.name+" x"+r.qty).join(", ")||"none"}`);
  notice=`Bill ${inv.no} deleted. Stock quantity and customer khata are restored.`;
  save();renderAdmin();
 }finally{deletingBill=false}
}
async function pushInvoice(payload){
 const api=window.KJ_API,inv=payload.invoice;let custId=inv.customerId,customerToken=null;
 if(payload.newCustomer){
  // Dedupe by mobile: reuse the existing customer row for this number.
  const ph=phone10(payload.newCustomer.phone);
  if(ph.length===10){
   const existing=await api.list("customers",{select:"id,public_token,phone",phone:"eq."+ph,deleted_at:"is.null",limit:1}).catch(()=>null);
   if(existing&&existing[0]){custId=existing[0].id;customerToken=existing[0].public_token;payload.newCustomer=null}
  }
 }
 if(payload.newCustomer){
  try{
   const row=await api.insert("customers",{name:payload.newCustomer.name,phone:payload.newCustomer.phone||null,address:payload.newCustomer.address||null,public_token:payload.newCustomer.token});
   custId=row.id;customerToken=row.public_token||payload.newCustomer.token;
  }catch(err){
   // Sync retry after a partial save: customer already exists with this
   // token — reuse that row instead of failing forever on the unique key.
   const rows=await api.list("customers",{select:"id,public_token",public_token:"eq."+payload.newCustomer.token,limit:1}).catch(()=>null);
   if(!rows||!rows[0])throw err;
   custId=rows[0].id;customerToken=rows[0].public_token;
  }
 }
 let saved;
 try{saved=await api.insert("invoices",{invoice_no:inv.no,customer_id:custId,customer_name:inv.customerName,due_date:inv.dueDate||null,
  customer_phone:inv.phone||null,customer_address:inv.address||null,taxable_amount:inv.taxable,cgst_amount:inv.cgst,
  sgst_amount:inv.sgst,round_off:inv.round,grand_total:inv.total,amount_paid:inv.paid,payment_mode:inv.paymentMode,
  status:"issued",client_offline_id:inv.offlineId,created_by:api.session()&&api.session().user?api.session().user.id:null})}
 catch(e){if(!/due_date|column|schema/i.test(e.message||""))throw e;
  saved=await api.insert("invoices",{invoice_no:inv.no,customer_id:custId,customer_name:inv.customerName,
  customer_phone:inv.phone||null,customer_address:inv.address||null,taxable_amount:inv.taxable,cgst_amount:inv.cgst,
  sgst_amount:inv.sgst,round_off:inv.round,grand_total:inv.total,amount_paid:inv.paid,payment_mode:inv.paymentMode,
  status:"issued",client_offline_id:inv.offlineId,created_by:api.session()&&api.session().user?api.session().user.id:null})}
 for(const r of inv.items){
  const itemRow={invoice_id:saved.id,stock_item_id:r.stockId||null,description:r.description,
   hsn:r.hsn,qty:r.qty,rate:Math.abs(r.rate),weight_grams:r.weight?Number(r.weight):null,purity:r.purity||null,
   making_charge:r.making||0,making_percent:r.makingPct||0,wastage_percent:r.wastagePct||0,wastage_charge:r.wastage||0,hallmark_charge:r.hallmark||0,gst_percent:r.gst,amount:r.amount,huid:r.huid||null};
  try{await api.insert("invoice_items",itemRow)}
  catch(e){if(!/huid|making_percent|wastage|hallmark|column|schema/i.test(e.message||""))throw e;delete itemRow.huid;delete itemRow.making_percent;delete itemRow.wastage_percent;delete itemRow.wastage_charge;delete itemRow.hallmark_charge;await api.insert("invoice_items",itemRow)}
  if(r.stockId){const st=db.stock.find(x=>x.id===r.stockId);if(st)await api.update("stock_items",r.stockId,{qty:st.qty})}
 }
 const bd=inv.paymentBreakdown||{};const parts=["cash","upi","card"].filter(k=>fin(bd[k])>0);
 if(parts.length){for(const k of parts)await api.insert("payments",{customer_id:custId,invoice_id:saved.id,amount:round2(bd[k]),mode:k,note:"Paid at billing ("+k+")",created_by:api.session()&&api.session().user?api.session().user.id:null})}
 else if(inv.paid>0)await api.insert("payments",{customer_id:custId,invoice_id:saved.id,amount:inv.paid,mode:inv.paymentMode,note:"Paid at billing",created_by:api.session()&&api.session().user?api.session().user.id:null});
 // voucher redemption / excess old-gold credit (best effort if tables exist)
 try{if(inv.voucherId)await api.update("old_gold_vouchers",inv.voucherId,{status:"redeemed",redeemed_invoice_id:saved.id});
  if(fin(inv.voucherCredit)>0)await api.insert("old_gold_vouchers",{voucher_no:"OGV-"+inv.no,customer_id:custId,customer_name:inv.customerName,weight_grams:inv.exchangeWeight||null,rate:inv.exchangeRate||null,amount:round2(inv.voucherCredit),balance:round2(inv.voucherCredit),status:"active"}) }catch(e){}
 return {saved,customerId:custId,customerToken};
}
const newBillRow=()=>({stockId:"",stockPrice:0,category:"gold",description:"",hsn:"7113",qty:1,rate:round2(db.rates.k22||0),gst:3,weight:"",purity:"22K",making:0,makingPct:0,wastagePct:0,hallmark:0,huid:"",committed:false,editing:false});
let billRows=[newBillRow()];
let pendingWhatsApp=null;
function viewBilling(){
 const cust=db.customers.filter(c=>!c.deleted), stock=db.stock.filter(s=>!s.deleted&&s.qty>0);
 const rateFor=(cat,purity)=>round2(cat==="silver"?(db.rates.silver||0):cat==="gold"?(purity==="18K"?db.rates.k18:purity==="24K"?db.rates.k24:db.rates.k22)||0:0);
 // billRows is created at page load, before live rates arrive, so its first
 // row can carry rate 0. Fill any untouched metal row from today's rate now,
 // and again when the IBJA fetch lands if it was still pending.
 const fillLiveRates=()=>{let changed=false;
  billRows.forEach(r=>{if(!r.committed&&(r.category==="gold"||r.category==="silver")&&!(Number(r.rate)>0)){
   const v=rateFor(r.category,r.purity);if(v>0){r.rate=v;changed=true}}});
  const oldEl=$("#oldRate");
  if(oldEl&&!(Number(oldEl.value)>0)&&db.rates.k22>0){oldEl.value=db.rates.k22;changed=true}
  return changed};
 fillLiveRates();
 if(!(db.rates.k22>0))loadAutoRates().then(()=>{if(applyEffectiveRates()&&fillLiveRates()&&$("#billRows"))drawRows()});
 const isMetal=r=>r.category==="gold"||r.category==="silver";
 const productValue=r=>r.stockPrice>0?(Number(r.qty)||0)*r.stockPrice:isMetal(r)?(Number(r.qty)||0)*(Number(r.weight)||0)*(Number(r.rate)||0):(Number(r.qty)||0)*(Number(r.rate)||0);
 const wastageAmt=r=>round2(productValue(r)*(Number(r.wastagePct)||0)/100);
 const itemAmount=r=>productValue(r)+(Number(r.making)||0)+wastageAmt(r)+(Number(r.hallmark)||0);
 const rowStarted=r=>!!(String(r.description||"").trim()||r.stockId||Number(r.weight)>0||Number(r.making)>0||(!isMetal(r)&&Number(r.rate)>0&&String(r.description||"").trim()));
 const activeRows=()=>billRows.filter(r=>r.committed||rowStarted(r));
 const rowValid=r=>String(r.description||"").trim()&&/^\d{4,8}$/.test(String(r.hsn))&&Number(r.qty)>0&&Number(r.qty)<=50&&(Number(r.rate)>0||r.stockPrice>0)&&(!isMetal(r)||(Number(r.weight)>0&&Number(r.weight)<=1000))&&(Number(r.making)||0)>=0&&(!r.huid||/^[A-Z0-9]{6}$/i.test(String(r.huid).trim()));
 const catLabel=r=>({gold:"Gold Jewellery",silver:"Silver",bartan:"Bartan",other:"Other"})[r.category]||r.category;
 const lineMeta=r=>isMetal(r)?`${r.qty||0} × ${r.weight||0}g · ${esc(r.purity||"")} · ${catLabel(r)}${Number(r.making)?` · making ${inr(r.making)}`:""}`:`${r.qty||0} × ${inr(r.rate)} · ${catLabel(r)}${Number(r.making)?` · making ${inr(r.making)}`:""}`;
 $("#adminView").innerHTML=head("New Jewellery Bill","Customer, product and payment in one clean flow — GST calculates automatically at today's live rate.","New Bill")+`
 <form id="billForm" novalidate><div class="billing-grid"><div class="bill-main">
 <section class="card bill-section"><div class="bill-sec-head"><span class="bill-step">1</span><div><h3>Customer details</h3><p>Select an existing customer, or enter name and mobile.</p></div></div>
 <div class="form bill-form">
 <div class="field span2"><label>Search Customer</label><input id="billCustSearch" type="search" placeholder="Search by name or mobile"></div>
 <div class="field span2"><label>Existing Customer</label><select id="billCustomer"><option value="">New / walk-in customer</option>${cust.map(c=>`<option value="${c.id}">${esc(c.name)} — ${esc(c.phone||"")}</option>`).join("")}</select></div>
 <div class="field"><label>Customer Name *</label><input id="billName" placeholder="Customer name" autocomplete="name"></div>
 <div class="field"><label>Mobile Number *</label><input id="billPhone" inputmode="tel" maxlength="13" placeholder="10-digit mobile" autocomplete="tel"></div>
 <div class="field"><label>Khata Due Date</label><input id="billDue" type="date"></div>
 </div>
 <details class="bill-expand"><summary>Address <span>Optional</span></summary><div class="field" style="margin:10px 0 2px"><label>Address</label><input id="billAddress" placeholder="Village / town"></div></details>
 </section>
 <section class="card bill-section"><div class="bill-sec-head"><span class="bill-step">2</span><div><h3>Add product</h3><p>Amount calculates from weight and today's live rate.</p></div></div>
 <div id="billRows"></div>
 <button type="button" class="btn bill-add-item" id="addRow">+ Add Item</button>
 </section>
 <section class="card bill-section"><div class="bill-sec-head"><span class="bill-step">3</span><div><h3>Additional adjustments</h3><p>Open only when needed.</p></div></div>
 <div class="field" style="margin-bottom:10px"><label>Scan / type barcode or SKU</label><input id="billScan" placeholder="Scan tag, then press Enter"></div>
 <div class="field" style="margin-bottom:10px"><label>Old Gold Voucher (credit)</label><select id="billVoucher"><option value="">No voucher</option>${(db.vouchers||[]).filter(v=>v.status==="active"&&fin(v.balance)>0).map(v=>`<option value="${v.id}">${esc(v.no)} · ${esc(v.customerName||"")} · ${inr(v.balance)}</option>`).join("")}</select></div>
 <details class="bill-expand" id="oldGoldBox"><summary>Old gold exchange <span>Optional</span><b id="oldGoldVal"></b></summary>
 <div class="form bill-form" style="margin-top:12px">
 <div class="field"><label>Old Gold Weight (g)</label><input id="oldWeight" type="number" min="0" step="0.001" value="0"></div>
 <div class="field"><label>Exchange Rate (₹/g)</label><input id="oldRate" type="number" min="0" step="0.01" value="${round2(db.rates.k22||0)}"></div></div>
 <p class="muted small" style="margin:0">Exchange appears as a separate line on the bill.</p></details>
 <details class="bill-expand" id="discountBox"><summary>Discount <span>Optional</span><b id="discountVal"></b></summary>
 <div class="form bill-form" style="margin-top:12px">
 <div class="field"><label>Discount Amount (₹)</label><input id="billDiscount" type="number" min="0" step="0.01" value="0"></div></div>
 <p class="muted small" style="margin:0">GST recalculates automatically after discount.</p></details>
 <div class="bill-gst-note"><span>GST calculation</span><b>Automatic</b></div>
 </section>
 </div><aside class="bill-side">
 <div class="card bill-payment"><h3>Payment</h3>
 <div class="pay-modes" role="radiogroup" aria-label="Payment mode">
 ${[["cash","Cash"],["upi","UPI"],["card","Card"]].map(m=>`<button type="button" class="pay-mode${m[0]==="cash"?" active":""}" data-paymode="${m[0]}">${m[1]}</button>`).join("")}
 </div>
 <div class="field" style="margin:14px 0 0"><label>Paid Amount (₹)</label><input id="billPaidInput" type="number" min="0" step="0.01" value="0"></div>
 <div class="khata-row"><span>Remaining Khata balance</span><b id="khataBalance">₹0</b></div>
 <details class="bill-expand"><summary>Split payment <span>Optional</span></summary>
 <div class="form bill-form split-form" style="margin-top:12px">
 <div class="field"><label>Cash ₹</label><input id="payCash" type="number" min="0" step="0.01" value="0"></div>
 <div class="field"><label>UPI ₹</label><input id="payUpi" type="number" min="0" step="0.01" value="0"></div>
 <div class="field"><label>Card ₹</label><input id="payCard" type="number" min="0" step="0.01" value="0"></div></div>
 <p class="muted small" style="margin:0">Paid amount updates automatically from the split.</p></details>
 <input type="hidden" id="billPaid" value="0"><input type="hidden" id="billMode" value="credit">
 <div class="check-box bill-check" id="mistakeCheck"></div>
 <div class="bill-link-row"><span id="custLinkUrl">${esc(location.host)}/#/c/…</span><button type="button" class="btn small" id="copyCustLink">Copy Link</button></div>
 </div>
 <div class="bill-sticky">
 <div class="invoice-preview bill-summary-card" id="billSummary"></div>
 <div class="card bill-action-card"><div class="actions bill-actions">
 <button type="submit" formnovalidate class="btn gold bill-save">Save Bill</button>
 <div class="bill-actions-row"><button type="button" class="btn navy" id="previewBill">Preview Invoice</button>
 <button type="button" class="btn" id="downloadBill">Download Invoice</button></div>
 <button type="button" class="btn whatsapp bill-wa" id="waBill">WhatsApp Bill</button>
 <div class="bill-actions-row"><button type="button" class="btn" id="saveEstimate">Save Estimate</button><button type="button" class="btn" id="previewEstimate">Preview Estimate</button></div>
 </div></div>
 </div>
 </aside></div></form>
 <h3>Recent Bills</h3>${invoiceTable(db.invoices.filter(i=>!i.deleted).slice(-10).reverse())}`;
 const rowsEl=$("#billRows");
 let payMode="cash";
 function purityOptions(r){
  if(r.category==="gold")return ["22K","18K","24K"];
  if(r.category==="silver")return ["925 Silver","999 Silver"];
  return [""];
 }
 function drawRows(){
  fillLiveRates();
  rowsEl.innerHTML=billRows.map((r,idx)=>{
  if(r.committed&&!r.editing)return `<div class="bill-line">
   <span class="bill-line-no">${idx+1}</span>
   <span class="bill-line-main"><b>${esc(r.description)}</b><small>${lineMeta(r)}</small></span>
   <b class="bill-line-amt num">${inr(itemAmount(r))}</b>
   <button type="button" class="bill-icon-btn" data-editrow="${idx}" title="Edit item" aria-label="Edit ${esc(r.description)}">${icon("orders")}</button>
   <button type="button" class="bill-icon-btn danger" data-delrow="${idx}" title="Remove item" aria-label="Remove ${esc(r.description)}">×</button>
  </div>`;
  return `<div class="bill-item">
  <div class="bill-item-head"><strong>${r.committed?"Edit item":"New item"}</strong><span class="bill-item-amount" id="itemAmount${idx}">${inr(itemAmount(r))}</span>
  ${r.committed?`<button type="button" class="btn small gold" data-donerow="${idx}">✓ Done</button><button type="button" class="btn small danger" data-delrow="${idx}">Remove</button>`:""}</div>
  <div class="field" style="margin-bottom:10px"><label>From Stock (optional)</label><select data-r="${idx}" data-k="stockId"><option value="">Manual item</option>${stock.map(s=>`<option value="${s.id}" ${r.stockId===s.id?"selected":""}>${esc(s.name)} (${s.qty} left)</option>`).join("")}</select></div>
  <div class="form bill-form bill-item-form">
  <div class="field"><label>Product Category</label><select data-r="${idx}" data-k="category">
   ${[["gold","Gold Jewellery"],["silver","Silver"],["bartan","Bartan"],["other","Other"]].map(c=>`<option value="${c[0]}" ${r.category===c[0]?"selected":""}>${c[1]}</option>`).join("")}</select></div>
  <div class="field span2"><label>Product Name *</label><input data-r="${idx}" data-k="description" value="${esc(r.description)}" placeholder="e.g. Gold necklace"></div>
  <div class="field"><label>Quantity *</label><input data-r="${idx}" data-k="qty" type="number" step="0.001" min="0" value="${r.qty}"></div>
  ${isMetal(r)?`<div class="field"><label>Weight (grams) *</label><input data-r="${idx}" data-k="weight" type="number" step="0.001" min="0" value="${esc(r.weight)}" placeholder="0.000"></div>
  <div class="field"><label>Purity</label><select data-r="${idx}" data-k="purity">${purityOptions(r).map(p=>`<option ${r.purity===p?"selected":""}>${p}</option>`).join("")}</select></div>
  <div class="field"><label>${r.category==="gold"?"Gold":"Silver"} Rate / gram (₹) *</label><input data-r="${idx}" data-k="rate" type="number" step="0.01" min="0" value="${r.rate}"></div>`
  :`<div class="field"><label>Price / piece (₹) *</label><input data-r="${idx}" data-k="rate" type="number" step="0.01" min="0" value="${r.rate}"></div>`}
  <div class="field"><label>Making %</label><input data-r="${idx}" data-k="makingPct" type="number" step="0.01" min="0" value="${r.makingPct||0}"></div>
  <div class="field"><label>Making Charges (₹)</label><input data-r="${idx}" data-k="making" type="number" step="0.01" min="0" value="${r.making||0}"></div>
  <div class="field"><label>Wastage % (VA)</label><input data-r="${idx}" data-k="wastagePct" type="number" step="0.01" min="0" value="${r.wastagePct||0}"></div>
  <div class="field"><label>Hallmark Charge (₹)</label><input data-r="${idx}" data-k="hallmark" type="number" step="0.01" min="0" value="${r.hallmark||0}"></div>
  </div>
  <div class="bill-item-foot">
  <label>HSN <input data-r="${idx}" data-k="hsn" value="${esc(r.hsn)}"></label>
  ${r.category==="gold"?`<label>HUID <input data-r="${idx}" data-k="huid" value="${esc(r.huid||"")}" maxlength="6" placeholder="6-char HUID"></label>`:""}
  <label>GST <select data-r="${idx}" data-k="gst">${[0,3,5,12,18,28].map(g=>`<option ${Number(r.gst)===g?"selected":""}>${g}</option>`).join("")}</select>%</label>
  <span id="itemBreak${idx}">${breakText(r)}</span></div>
  </div>`}).join("");
  $$("[data-r]",rowsEl).forEach(inp=>inp.oninput=inp.onchange=()=>{
   const r=billRows[+inp.dataset.r],k=inp.dataset.k;
   if(k==="stockId"){
    r.stockId=inp.value;
    if(inp.value){const s=db.stock.find(x=>x.id===inp.value);
     const cat=s.category==="gold"?"gold":s.category==="silver"?"silver":s.category==="utensil"?"bartan":"other";
     Object.assign(r,{category:cat,description:s.name,hsn:s.hsn||"7113",gst:s.gst,weight:s.weight||"",purity:s.purity||(cat==="gold"?"22K":cat==="silver"?"925 Silver":""),rate:rateFor(cat,s.purity)||round2(s.rate),stockPrice:Number(s.rate)||0,making:0,makingPct:s.makingPct||0,wastagePct:s.wastagePct||0,hallmark:0,huid:s.huid||""});
    }else r.stockPrice=0;
    drawRows();return;
   }
   r[k]=inp.value;
   if(k==="category"){
    r.stockPrice=0;
    r.purity=r.category==="gold"?"22K":r.category==="silver"?"925 Silver":"";
    r.hsn=isMetal(r)?"7113":r.category==="bartan"?"7323":r.hsn;
    r.gst=isMetal(r)?3:18;
    r.rate=rateFor(r.category,r.purity);
    drawRows();return;
   }
   if(k==="purity"&&isMetal(r)){r.rate=rateFor(r.category,r.purity);drawRows();return}
   if(["weight","rate"].includes(k))r.stockPrice=0;
   if(k==="makingPct")r.making=round2(productValue(r)*(Number(r.makingPct)||0)/100);
   if(k==="making"&&productValue(r)>0)r.makingPct=round2((Number(r.making)||0)/productValue(r)*100);
   if(["weight","rate","qty"].includes(k)&&Number(r.makingPct)>0)r.making=round2(productValue(r)*Number(r.makingPct)/100);
   const amtEl=$("#itemAmount"+inp.dataset.r),brEl=$("#itemBreak"+inp.dataset.r);
   if(amtEl)amtEl.textContent=inr(itemAmount(r));
   if(brEl)brEl.textContent=breakText(r);
   summary();
  });
  $$("[data-editrow]",rowsEl).forEach(b=>b.onclick=()=>{billRows.forEach(x=>x.editing=false);billRows[+b.dataset.editrow].editing=true;drawRows();
   const el=rowsEl.querySelector(`[data-r="${b.dataset.editrow}"][data-k="description"]`);if(el){el.focus();el.scrollIntoView({behavior:"smooth",block:"center"})}});
  $$("[data-donerow]",rowsEl).forEach(b=>b.onclick=()=>{const r=billRows[+b.dataset.donerow];
   if(!rowValid(r)){toast("Complete this item first — name, quantity, weight and rate are required");summary();return}
   r.editing=false;drawRows()});
  $$("[data-delrow]",rowsEl).forEach(b=>b.onclick=()=>{billRows.splice(+b.dataset.delrow,1);
   if(!billRows.some(x=>!x.committed))billRows.push(newBillRow());drawRows()});
  summary();
 }
 function breakText(r){
  const making=Number(r.making)||0;const extra=`${making?` + making ${inr(making)}`:""}${wastageAmt(r)?` + wastage ${inr(wastageAmt(r))}`:""}${Number(r.hallmark)?` + hallmark ${inr(r.hallmark)}`:""}`;
  if(r.stockPrice>0)return `Stock price ${inr(productValue(r))}${extra}`;
  if(isMetal(r))return `${r.qty||0} × ${r.weight||0}g × ${inr(r.rate)} = ${inr(productValue(r))}${extra}`;
  return `${r.qty||0} × ${inr(r.rate)} = ${inr(productValue(r))}${extra}`;
 }
 function paidNow(){
  const cash=Number($("#payCash").value)||0,upi=Number($("#payUpi").value)||0,card=Number($("#payCard").value)||0;
  const split=cash+upi+card;
  let paid;
  if(split>0){paid=split;$("#billPaidInput").value=split;
   $("#billMode").value=(cash&&!upi&&!card)?"cash":(upi&&!cash&&!card)?"upi":(card&&!cash&&!upi)?"card":"mixed";
  }else{paid=Number($("#billPaidInput").value)||0;$("#billMode").value=paid>0?payMode:"credit"}
  $("#billPaid").value=paid;
  return paid;
 }
 function calc(){
  let productTotal=0,makingTotal=0,wastageTotal=0,hallmarkTotal=0,taxFull=0;
  const items=activeRows().map(r=>{
   const product=productValue(r),making=Number(r.making)||0,wastage=wastageAmt(r),hallmark=Number(r.hallmark)||0,amount=product+making+wastage+hallmark;
   productTotal+=product;makingTotal+=making;wastageTotal+=wastage;hallmarkTotal+=hallmark;taxFull+=amount*(Number(r.gst)||0)/100;
   return {stockId:r.stockId,category:r.category,description:r.description,hsn:r.hsn,qty:Number(r.qty),
    rate:round2(r.rate),gst:Number(r.gst),weight:isMetal(r)?Number(r.weight)||0:0,purity:r.purity||"",making:round2(making),makingPct:Number(r.makingPct)||0,wastagePct:Number(r.wastagePct)||0,wastage:round2(wastage),hallmark:round2(hallmark),huid:String(r.huid||"").trim().toUpperCase(),amount:round2(amount)};
  });
  const subtotal=productTotal+makingTotal+wastageTotal+hallmarkTotal;
  const discount=Math.max(0,Number($("#billDiscount").value)||0);
  const taxFactor=subtotal>0?Math.max(0,subtotal-discount)/subtotal:0;
  const cgst=taxFull*taxFactor/2,sgst=taxFull*taxFactor/2;
  const ow=Number($("#oldWeight").value)||0,orate=Number($("#oldRate").value)||0,exchange=ow*orate;
  if(discount>0)items.push({stockId:"",category:"discount",description:"Discount",hsn:"7113",qty:1,rate:discount,gst:0,weight:0,purity:"",making:0,amount:-discount});
  if(exchange>0)items.push({stockId:"",category:"exchange",description:"Old gold exchange",hsn:"7113",qty:ow,rate:orate,gst:0,weight:ow,purity:"",making:0,amount:-exchange});
  const taxable=Math.max(0,subtotal-discount);
  const vSel=$("#billVoucher");const voucher=vSel?(db.vouchers||[]).find(v=>String(v.id)===vSel.value):null;
  const voucherAmt=voucher?round2(Math.min(fin(voucher.balance),Math.max(0,taxable+cgst+sgst-exchange))):0;
  const raw=taxable+cgst+sgst-exchange-voucherAmt,total=Math.round(raw);
  const voucherCredit=exchange>taxable+cgst+sgst?round2(exchange-(taxable+cgst+sgst)):0;
  return {items,productTotal,makingTotal,wastageTotal,hallmarkTotal,subtotal,discount,exchange,voucherId:voucher?voucher.id:"",voucherAmt,voucherCredit,exchangeWeight:ow,exchangeRate:orate,taxable,cgst,sgst,gstTotal:cgst+sgst,round:total-raw,total};
 }
 function billErrors(c,paid){const errors=[];
  if(!$("#billName").value.trim())errors.push("Customer name is required.");
  const phone=phone10($("#billPhone").value);
  if(!validMobile(phone))errors.push("Enter a valid 10-digit mobile number (starts with 6-9).");
  if(!activeRows().length)errors.push("Add at least one item to the bill.");
  activeRows().forEach((r,i)=>{
   if(!String(r.description).trim())errors.push(`Item ${i+1}: product name missing.`);
   if(!/^\d{4,8}$/.test(String(r.hsn)))errors.push(`Item ${i+1}: HSN must be 4-8 digits.`);
   if(!(Number(r.qty)>0)||Number(r.qty)>50)errors.push(`Item ${i+1}: quantity must be between 1 and 50.`);
   if(!(Number(r.rate)>0)&&!(r.stockPrice>0))errors.push(`Item ${i+1}: rate must be more than 0.`);
   if(Number(r.rate)>200000)errors.push(`Item ${i+1}: rate looks wrong (over ₹2,00,000). Check the rate.`);
   if(isMetal(r)&&!(Number(r.weight)>0))errors.push(`Item ${i+1}: weight (grams) is required for ${r.category}.`);
   if(isMetal(r)&&Number(r.weight)>1000)errors.push(`Item ${i+1}: weight ${r.weight} g looks wrong for one piece (limit 1000 g). Check grams vs milligrams.`);
   if((Number(r.making)||0)<0||Number(r.making)>1000000)errors.push(`Item ${i+1}: making charges look wrong.`);
   if(itemAmount(r)>5000000)errors.push(`Item ${i+1}: amount ${inr(itemAmount(r))} looks wrong. Check weight and rate.`);
   if(r.huid&&!/^[A-Z0-9]{6}$/i.test(String(r.huid).trim()))errors.push(`Item ${i+1}: HUID must be 6 letters/digits.`);
   if(r.stockId){const st=db.stock.find(x=>x.id===r.stockId);if(st&&Number(r.qty)>st.qty)errors.push(`Item ${i+1}: only ${st.qty} in stock.`)}
  });
  if(c.discount<0||c.discount>c.subtotal)errors.push("Discount cannot be more than product + making total.");
  if(c.exchange<0)errors.push("Old gold exchange cannot be negative.");
  if(c.total<0)errors.push("Total payable cannot be negative.");
  if(c.total>20000000)errors.push("Bill total over ₹2 crore looks wrong. Check weight and rate before saving.");
  if(paid<0||paid>c.total)errors.push("Paid amount cannot be more than total payable.");
  return errors}
 function summary(){const c=calc(),paid=paidNow();
  $("#billSummary").innerHTML=`<p class="eyebrow">${esc(SHOP.shortName)}</p><h3 style="margin:0 0 10px">Invoice summary</h3>
  <div class="tot-row"><span>Product total</span><b class="num">${inr(c.productTotal)}</b></div>
  <div class="tot-row"><span>Making charges</span><b class="num">${inr(c.makingTotal)}</b></div>
  ${c.wastageTotal?`<div class="tot-row"><span>Wastage (VA)</span><b class="num">${inr(c.wastageTotal)}</b></div>`:""}
  ${c.hallmarkTotal?`<div class="tot-row"><span>Hallmark charges</span><b class="num">${inr(c.hallmarkTotal)}</b></div>`:""}
  ${c.voucherAmt?`<div class="tot-row"><span>Less: old gold voucher</span><b class="num">− ${inr(c.voucherAmt)}</b></div>`:""}
  ${c.voucherCredit?`<div class="tot-row"><span>Old gold credit voucher</span><b class="num">${inr(c.voucherCredit)}</b></div>`:""}
  ${c.discount?`<div class="tot-row"><span>Less: discount</span><b class="num">− ${inr(c.discount)}</b></div>`:""}
  ${c.exchange?`<div class="tot-row"><span>Less: old gold exchange</span><b class="num">− ${inr(c.exchange)}</b></div>`:""}
  <div class="tot-row"><span>GST (CGST ${inr(c.cgst)} + SGST ${inr(c.sgst)})</span><b class="num">${inr(c.gstTotal)}</b></div>
  ${Math.abs(c.round)>=0.01?`<div class="tot-row"><span>Round off</span><b class="num">${inr(c.round)}</b></div>`:""}
  <div class="tot-row grand"><span>Total payable</span><span class="num">${inr(c.total)}</span></div>
  <p class="muted small" style="margin:8px 0 0">${esc(amountWords(c.total))}</p>`;
  $("#khataBalance").textContent=inr(Math.max(0,c.total-paid));
  $("#oldGoldVal").textContent=c.exchange?"− "+inr(c.exchange):"";
  $("#discountVal").textContent=c.discount?"− "+inr(c.discount):"";
  const errs=billErrors(c,paid);
  $("#mistakeCheck").innerHTML=`<h3>Mistake check</h3>`+
   (errs.length?errs.map(e=>`<div class="check-row bad"><span class="check-dot bad">!</span>${esc(e)}</div>`).join("")
    :`<div class="check-row ok"><span class="check-dot ok">✓</span>Customer, product, weight, rate and payment look correct.</div>`);
  const sel=db.customers.find(x=>x.id===$("#billCustomer").value);
  $("#custLinkUrl").textContent=sel?customerLink(sel):location.host+"/#/c/… (created on save)";
  const saveBtn=document.querySelector(".bill-save"),waBtn=$("#waBill");
  if(saveBtn)saveBtn.disabled=errs.length>0;
  if(waBtn&&waBtn.textContent!=="Saving bill…")waBtn.disabled=errs.length>0;}
 function paymentBreakdown(){
  const cash=Number($("#payCash").value)||0,upi=Number($("#payUpi").value)||0,card=Number($("#payCard").value)||0;
  if(cash+upi+card>0)return {cash,upi,card};
  const paid=Number($("#billPaidInput").value)||0;
  return paid>0?{[payMode]:paid}:{};
 }
 function draftInvoice(){const c=calc(),paid=paidNow();
  return {no:"KJ-"+db.invoiceSeq,date:today(),createdAt:new Date().toISOString(),customerName:$("#billName").value.trim()||"Customer",phone:phone10($("#billPhone").value),dueDate:($("#billDue")||{}).value||"",
   address:$("#billAddress").value.trim(),items:c.items,taxable:c.taxable,cgst:c.cgst,sgst:c.sgst,round:c.round,total:c.total,paid,paymentMode:$("#billMode").value,
   paymentBreakdown:paymentBreakdown(),discount:c.discount,exchange:c.exchange,voucherId:c.voucherId,voucherAmt:c.voucherAmt,voucherCredit:c.voucherCredit,exchangeWeight:c.exchangeWeight,exchangeRate:c.exchangeRate}}
 ["#payCash","#payUpi","#payCard","#billPaidInput","#oldWeight","#oldRate","#billDiscount","#billName","#billPhone"].forEach(sel=>$(sel).oninput=summary);
 $$("[data-paymode]").forEach(b=>b.onclick=()=>{payMode=b.dataset.paymode;
  $$("[data-paymode]").forEach(x=>x.classList.toggle("active",x===b));summary()});
 $("#billCustSearch").oninput=e=>{const q=e.target.value.toLowerCase();
  $$("#billCustomer option").forEach(o=>{o.hidden=!!(o.value&&q&&!o.textContent.toLowerCase().includes(q))})};
 $("#billCustomer").onchange=e=>{const c=db.customers.find(x=>x.id===e.target.value);if(c){$("#billName").value=c.name;$("#billPhone").value=c.phone||"";$("#billAddress").value=c.address||""}summary()};
 $("#addRow").onclick=()=>{
  const draft=billRows.find(r=>!r.committed);
  if(draft){
   if(!rowStarted(draft)){toast("Fill the item details first, then tap + Add Item");
    const el=rowsEl.querySelector('[data-k="description"]');if(el)el.focus();return}
   if(!rowValid(draft)){toast("Complete this item first — name, quantity, weight and rate are required");summary();return}
   draft.committed=true;draft.editing=false;
  }
  billRows.push(newBillRow());drawRows();
  const el=rowsEl.querySelector('.bill-item [data-k="description"]');
  if(el){el.focus();el.scrollIntoView({behavior:"smooth",block:"center"})}
 };
 $("#previewBill").onclick=()=>previewInvoice(draftInvoice());
 const estInvoice=()=>{const d=draftInvoice();return {...d,estimate:true,no:"EST-"+String(Date.now()).slice(-6),paid:0,paymentMode:"credit",paymentBreakdown:{}}};
 $("#previewEstimate").onclick=()=>previewInvoice(estInvoice());
 $("#saveEstimate").onclick=async()=>{const est=estInvoice();if(!est.items.length){toast("Add an item first");return}
  const rec={id:uid("est"),no:est.no,customerName:est.customerName,phone:est.phone,total:est.total,payload:est,status:"open",date:today()};
  if(LIVE){try{await window.KJ_API.insert("estimates",{estimate_no:est.no,customer_name:est.customerName,phone:est.phone||null,total:est.total,payload:est,status:"open"});toast("Estimate "+est.no+" saved")}catch(e){toast("Estimate table not ready — run database/04_gaps_pack.sql first")}return}
  (db.estimates=db.estimates||[]).push(rec);save();toast("Estimate "+est.no+" saved — no stock or khata entry made")};
 const scanEl=$("#billScan");if(scanEl)scanEl.onkeydown=e=>{if(e.key!=="Enter")return;e.preventDefault();
  const q=scanEl.value.trim().toLowerCase();const s=db.stock.find(x=>!x.deleted&&x.qty>0&&(String(x.sku||"").toLowerCase()===q||String(x.huid||"").toLowerCase()===q));
  if(!s){toast("No stock found for this barcode / SKU");return}
  let r=billRows.find(x=>!x.committed&&!rowStarted(x));if(!r){r=newBillRow();billRows.push(r)}
  const cat=s.category==="gold"?"gold":s.category==="silver"?"silver":s.category==="utensil"?"bartan":"other";
  Object.assign(r,{stockId:s.id,category:cat,description:s.name,hsn:s.hsn||"7113",gst:s.gst,weight:s.weight||"",purity:s.purity||"",rate:rateFor(cat,s.purity)||round2(s.rate),stockPrice:Number(s.rate)||0,makingPct:s.makingPct||0,wastagePct:s.wastagePct||0,huid:s.huid||"",committed:true});
  r.making=round2(productValue(r)*(Number(r.makingPct)||0)/100);scanEl.value="";drawRows();toast(s.name+" added from scan")};
 const vEl=$("#billVoucher");if(vEl)vEl.onchange=summary;
 $("#downloadBill").onclick=()=>downloadInvoicePDF(draftInvoice());
 $("#waBill").onclick=()=>{
  const c=calc(),paid=paidNow(),errs=billErrors(c,paid);
  if(errs.length){summary();toast("Fix the mistake check first: "+errs[0]);return}
  if(!$("#billPhone").value.trim()){toast("Enter customer mobile number for WhatsApp");return}
  // Save first so the private invoice link works, then open WhatsApp.
  // No pre-opened blank tab: if saving fails there is nothing stranded,
  // and the error is shown here instead.
  pendingWhatsApp={invoiceNo:"KJ-"+db.invoiceSeq};
  const btn=$("#waBill");btn.disabled=true;btn.textContent="Saving bill…";
  toast("Saving bill, then opening WhatsApp…");
  $("#billForm").requestSubmit();
 };
 $("#copyCustLink").onclick=async()=>{const sel=db.customers.find(x=>x.id===$("#billCustomer").value);
  if(!sel){toast("Select an existing customer, or save the bill first");return}
  await navigator.clipboard.writeText(customerLink(sel));toast("Customer link copied")};
 drawRows(); bindInvoiceActions(); $("#billForm").noValidate=true;
 $("#billForm").onsubmit=e=>{e.preventDefault();const c=calc(),paid=paidNow();
  const errors=billErrors(c,paid);
  if(errors.length){if(pendingWhatsApp){pendingWhatsApp=null;toast("Bill not saved: "+errors[0])}notice="Error: "+errors.join(" ");renderAdmin();return}
  let custId=$("#billCustomer").value;
  const billPhone=phone10($("#billPhone").value);
  if(!custId){const dup=db.customers.find(x=>!x.deleted&&phone10(x.phone)===billPhone);
   if(dup)custId=dup.id}
  const newCust=!custId?{id:uid("c"),name:$("#billName").value.trim(),phone:billPhone,address:$("#billAddress").value.trim(),token:token(),deleted:false}:null;
  if(newCust){db.customers.push(newCust);custId=newCust.id}
  const inv={id:uid("inv"),no:"KJ-"+(db.invoiceSeq++),date:today(),createdAt:new Date().toISOString(),customerId:custId,customerName:$("#billName").value.trim(),phone:billPhone,address:$("#billAddress").value.trim(),dueDate:($("#billDue")||{}).value||"",
   items:c.items,taxable:c.taxable,cgst:c.cgst,sgst:c.sgst,round:c.round,total:c.total,paid,paymentMode:$("#billMode").value,paymentBreakdown:paymentBreakdown(),
   discount:c.discount,exchange:c.exchange,voucherId:c.voucherId,voucherAmt:c.voucherAmt,voucherCredit:c.voucherCredit,exchangeWeight:c.exchangeWeight,exchangeRate:c.exchangeRate,status:"issued",deleted:false,offlineId:uid("off")};
  db.invoices.push(inv);
  const _bd=paymentBreakdown();const _parts=["cash","upi","card"].filter(k=>fin(_bd[k])>0);
  if(_parts.length)_parts.forEach(k=>db.payments.push({id:uid("p"),customerId:custId,invoiceNo:inv.no,amount:round2(_bd[k]),mode:k,date:today(),note:"Paid at billing ("+k+")"}));
  else if(paid>0)db.payments.push({id:uid("p"),customerId:custId,invoiceNo:inv.no,amount:paid,mode:inv.paymentMode,date:today(),note:"Paid at billing"});
  if(inv.voucherId){const v=(db.vouchers||[]).find(x=>String(x.id)===String(inv.voucherId));if(v){v.balance=round2(fin(v.balance)-fin(inv.voucherAmt));if(v.balance<=0)v.status="redeemed"}}
  if(fin(inv.voucherCredit)>0)(db.vouchers=db.vouchers||[]).push({id:uid("ogv"),no:"OGV-"+inv.no,customerId:custId,customerName:inv.customerName,weight:inv.exchangeWeight,rate:inv.exchangeRate,amount:inv.voucherCredit,balance:inv.voucherCredit,status:"active",date:today()});
  c.items.forEach(r=>{if(r.stockId){const s=db.stock.find(x=>x.id===r.stockId);if(s)s.qty=Math.max(0,s.qty-r.qty)}});
  const offline=!navigator.onLine;
  billRows=[newBillRow()];
  if(LIVE){
   const payload={invoice:inv,newCustomer:newCust};
   if(offline){db.offlineQueue.push({type:"invoice",offlineId:inv.offlineId,payload,at:new Date().toISOString()});save();
    if(pendingWhatsApp){pendingWhatsApp=null;toast("Bill saved offline — send WhatsApp after sync")}
    notice=`Bill ${inv.no} saved offline (${inr(inv.total)}). It will sync from Reports when internet returns.`;renderAdmin();return}
   notice="Saving bill…";renderAdmin();
   pushInvoice(payload).then(async(result)=>{audit("create","invoice",inv.no,"saved");
     if(result&&result.saved)inv.id=result.saved.id;
     if(newCust&&result){newCust.id=result.customerId;if(result.customerToken)newCust.token=result.customerToken;inv.customerId=result.customerId}
     const waPending=pendingWhatsApp&&pendingWhatsApp.invoiceNo===inv.no;pendingWhatsApp=null;
     try{await refreshAdmin(`Bill ${inv.no} saved (${inr(inv.total)}). Use Preview / Download PDF / WhatsApp from Recent Bills.`)}catch(e){}
     if(waPending){
      const cust=db.customers.find(x=>x.id===(result&&result.customerId))||
       (result&&result.customerToken?{token:result.customerToken,phone:inv.phone}:null);
      openWhatsAppInvoice(inv,cust);
     }})
    .catch(err=>{db.offlineQueue.push({type:"invoice",offlineId:inv.offlineId,payload,at:new Date().toISOString()});save();
     if(pendingWhatsApp){pendingWhatsApp=null;toast("Bill could not be saved — WhatsApp not opened. Sync from Reports, then send from Recent Bills.")}
     notice="Error: Bill could not reach the server ("+err.message+"). Saved in offline queue — sync from Reports.";renderAdmin()});
   return;
  }
  if(offline)db.offlineQueue.push({type:"invoice",id:inv.id,offlineId:inv.offlineId,at:new Date().toISOString()});
  audit("create","invoice",inv.no,offline?"saved offline, queued for sync":"saved");
  notice=`Bill ${inv.no} saved (${inr(inv.total)}). ${offline?"Offline: queued for sync.":""} Use Preview / Download PDF / WhatsApp from Recent Bills.`;save();renderAdmin();
  if(pendingWhatsApp&&pendingWhatsApp.invoiceNo===inv.no){
   if(offline)toast("Bill saved offline — send WhatsApp after sync");
   else openWhatsAppInvoice(inv,db.customers.find(x=>x.id===custId));
   pendingWhatsApp=null;
  }};
}
function viewStock(){
 const list=db.stock.filter(x=>showDeletedSimple||!x.deleted).slice(0,LIM.pageSize);
 $("#adminView").innerHTML=head("Stock & QR Tags","Every piece has its own tag with weight, purity and HUID. Deleted items can be restored.","Inventory")+((db.stock.some(x=>!x.deleted&&!x.huid&&x.category==="gold"))?`<div class="alert-banner"><strong>Stock alerts:</strong> ${db.stock.filter(x=>!x.deleted&&!x.huid&&x.category==="gold").length} gold tag(s) missing HUID.</div>`:"")+`
 <form id="stockForm" class="card"><h3>Add Stock Item</h3><div class="form">
 <div class="field"><label>Name *</label><input name="name" required></div>
 <div class="field"><label>Category</label><select name="category"><option value="gold">Gold</option><option value="silver">Silver</option><option value="diamond">Diamond</option><option value="utensil">Utensil / Bartan</option><option value="other">Other</option></select></div>
 <div class="field"><label>SKU / Barcode</label><input name="sku"></div>
 <div class="field"><label>Purity</label><input name="purity" placeholder="22K"></div>
 <div class="field"><label>HUID</label><input name="huid"></div>
 <div class="field"><label>HSN</label><input name="hsn" value="7113"></div>
 <div class="field"><label>Weight (g)</label><input name="weight" type="number" step="0.001" min="0"></div>
 <div class="field"><label>Qty</label><input name="qty" type="number" step="0.001" min="0" value="1"></div>
 <div class="field"><label>Rate (₹) *</label><input name="rate" type="number" step="0.01" min="0" value="${round2(db.rates.k22)}"></div>
 <div class="field"><label>Cost Price (₹)</label><input name="cost" type="number" step="0.01" min="0"></div>
 <div class="field"><label>Supplier</label><input name="supplier"></div>
 <div class="field"><label>Location / Counter</label><input name="location"></div>
 <div class="field"><label>GST %</label><input name="gst" type="number" step="0.01" value="3"></div><div class="field"><label>Default Making %</label><input name="makingPct" type="number" step="0.01" min="0" value="0"></div><div class="field"><label>Default Wastage %</label><input name="wastagePct" type="number" step="0.01" min="0" value="0"></div></div>
 <div class="toolbar"><button class="btn gold">+ Add Item</button><label style="margin-left:auto"><input type="checkbox" id="stockShowDeleted" ${showDeletedSimple?"checked":""}> Show deleted</label></div></form><p class="muted small">Showing latest ${LIM.pageSize} items.</p>
 <div class="toolbar"><input type="search" id="stockSearch" placeholder="Search stock..."></div>
 <div class="table-wrap"><table><tr><th>SKU</th><th>Item</th><th>Category</th><th>Purity / HUID</th><th>Weight</th><th>Qty</th><th>Rate</th><th>Status</th><th>Action</th></tr>
 ${list.map(s=>`<tr data-search="${esc((s.name+" "+s.sku+" "+s.category+" "+(s.huid||"")).toLowerCase())}"><td>${esc(s.sku||"-")}</td><td>${esc(s.name)}</td><td>${esc(statusLabel(s.category))}</td><td>${esc(s.purity||"-")} ${esc(s.huid||"")}</td><td>${s.weight||"-"}</td><td>${s.qty} ${s.qty<=2&&!s.deleted?'<span class="badge warn">Low</span>':""}</td><td>${inr(s.rate)}</td><td>${s.deleted?'<span class="badge bad">Deleted</span>':'<span class="badge ok">Active</span>'}</td>
 <td><button class="btn small" data-tag="${s.id}">Print Tag</button> ${s.deleted?`<button class="btn small" data-restore="${s.id}">Restore</button>`:`<button class="btn small danger" data-softdel="${s.id}">Delete</button>`}</td></tr>`).join("")||'<tr><td colspan="9">No stock yet. Add the first item above.</td></tr>'}</table></div>
 <p class="muted small" id="stockNoResult" style="display:none">No stock matches this search.</p>`;
 const ssd=$("#stockShowDeleted");if(ssd)ssd.onchange=e=>{showDeletedSimple=e.target.checked;renderAdmin()};
 const catSel=$("#stockForm [name=category]"),rateInp=$("#stockForm [name=rate]"),purInp=$("#stockForm [name=purity]");
 const autoStockRate=()=>{const c=catSel.value;
  if(c==="gold"){purInp.value=purInp.value||"22K";rateInp.value=round2(db.rates.k22)}
  else if(c==="silver"){purInp.value=purInp.value||"925 Silver";rateInp.value=round2(db.rates.silver)}};
 catSel.onchange=autoStockRate;
 $$("[data-tag]").forEach(b=>b.onclick=()=>{const it=db.stock.find(x=>x.id===b.dataset.tag);if(!it)return;
  $("#print-area").innerHTML=`<div style="font-family:Manrope,sans-serif;border:2px solid #b8912a;border-radius:12px;padding:18px;width:320px">
  <b style="font-size:18px">${esc(SHOP.name)}</b><br>${esc(it.name)}<br>
  SKU: ${esc(it.sku||"-")} · Purity: ${esc(it.purity||"-")}<br>
  Weight: ${it.weight||"-"} g · HUID: ${esc(it.huid||"-")}<br>
  Rate: ${inr(it.rate)}<br><div style="display:flex;gap:14px;align-items:center;margin-top:10px">${qrSvg(it.sku||it.id)}<div>${barcodeSvg(it.sku||it.id)}<br><b>${esc(it.sku||it.id)}</b></div></div></div>`;window.print()});
 $("#stockForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  f.name=String(f.name||"").trim();
  if(!f.name){notice="Error: Item name is required.";renderAdmin();return}
  if(!(Number(f.rate)>0)){notice="Error: Rate must be more than 0.";renderAdmin();return}
  if(!(Number(f.qty)>0)){notice="Error: Quantity must be more than 0.";renderAdmin();return}
  if((f.category==="gold"||f.category==="silver")&&!(Number(f.weight)>0)){notice="Error: Weight is required for gold/silver stock.";renderAdmin();return}
  if(f.huid&&!/^[A-Z0-9]{6}$/i.test(String(f.huid).trim())){notice="Error: HUID must be 6 letters/digits.";renderAdmin();return}
  const item={id:uid("s"),...f,weight:Number(f.weight)||0,qty:Number(f.qty)||0,rate:round2(f.rate),gst:Number(f.gst)||0,deleted:false};
  if(LIVE){try{let row={sku:item.sku||null,name:item.name,category:item.category,purity:item.purity||null,huid:item.huid||null,hsn:item.hsn||"7113",weight_grams:item.weight||null,qty:item.qty,rate:item.rate,gst_percent:item.gst,cost_price:Number(f.cost)||null,supplier:f.supplier||null,location:f.location||null};
   try{await window.KJ_API.insert("stock_items",row)}
   catch(e2){if(!/cost_price|supplier|location|column|schema/i.test(e2.message||""))throw e2;
    delete row.cost_price;delete row.supplier;delete row.location;await window.KJ_API.insert("stock_items",row)}
   audit("create","stock",item.name);await refreshAdmin("Stock item added.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  db.stock.push(item);audit("create","stock",item.name);notice="Stock item added.";save();renderAdmin()};
 $$("[data-softdel]").forEach(b=>b.onclick=async()=>{const s=db.stock.find(x=>x.id===b.dataset.softdel);
  if(!await confirmDialog("Delete stock item?",s.name+" will be removed from stock. Restore is available with Show deleted.","Delete"))return;
  if(LIVE){try{await window.KJ_API.softDelete("stock_items",s.id);audit("soft-delete","stock",s.name);await refreshAdmin("Item deleted. Restore is available.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  s.deleted=true;audit("soft-delete","stock",s.name);notice="Item deleted. Restore is available.";save();renderAdmin()});
 $$("[data-restore]").forEach(b=>b.onclick=async()=>{const s=db.stock.find(x=>x.id===b.dataset.restore);
  if(LIVE){try{await window.KJ_API.restore("stock_items",s.id);audit("restore","stock",s.name);await refreshAdmin("Item restored.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  s.deleted=false;audit("restore","stock",s.name);notice="Item restored.";save();renderAdmin()});
 $("#stockSearch").oninput=e=>{const q=e.target.value.toLowerCase();let shown=0;
  $$("[data-search]").forEach(r=>{const ok=r.dataset.search.includes(q);r.style.display=ok?"":"none";if(ok)shown++});
  const nr=$("#stockNoResult");if(nr)nr.style.display=shown?"none":""};
}
function khataDue(c){
 const invs=db.invoices.filter(i=>i.customerId===c.id&&!i.deleted&&i.status==="issued"&&fin(i.total)>fin(i.paid))
  .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 if(!invs.length)return null;
 const first=invs[0];
 const due=first.dueDate||first.date;
 const days=Math.floor((new Date(today()+"T00:00:00+05:30")-new Date(due+"T00:00:00+05:30"))/86400000);
 return {due,days,oldest:first.no};
}
function viewCustomers(){
 const all=db.customers.filter(c=>!c.deleted);
 const dupPhones={};all.forEach(c=>{const ph=phone10(c.phone);if(ph.length===10)dupPhones[ph]=(dupPhones[ph]||0)+1});
 const dupCount=Object.values(dupPhones).filter(n=>n>1).length;
 const list=all.slice(0,LIM.pageSize);
 $("#adminView").innerHTML=head("Customer Khata","Balance, due date, payment history and ledger. One customer per mobile number.","Customers")+
 (dupCount?`<div class="alert-banner"><strong>${dupCount} mobile number(s) have duplicate customers.</strong> Merge them so balance and private link stay correct. ${session.role==="owner"?'<button class="btn small gold" id="mergeDup">Merge Duplicates</button>':"Ask the owner to merge."}</div>`:"")+`
 <form id="custForm" class="card"><h3>Add Customer</h3><div class="form">
 <div class="field"><label>Name *</label><input name="name" required></div><div class="field"><label>WhatsApp Mobile *</label><input name="phone" inputmode="tel" maxlength="13" placeholder="10-digit mobile" required></div>
 <div class="field"><label>Address</label><input name="address"></div></div><div class="toolbar"><button class="btn">Add Customer</button></div></form>
 <div class="toolbar" style="margin-top:16px"><input type="search" id="custSearch" placeholder="Search name or mobile..."></div>
 <div class="card"><p class="muted">Total pending <strong class="num">${inr(all.reduce((a,c)=>a+customerBalance(c.id),0))}</strong> · ${all.length} customers</p>
 <div id="custList">
 ${list.map(c=>{const bal=customerBalance(c.id),due=bal>0?khataDue(c):null;
  const ledger=[...db.invoices.filter(i=>i.customerId===c.id&&!i.deleted).map(i=>({d:i.date,t:"Bill "+i.no,a:fin(i.total),cls:""})),
   ...db.payments.filter(x=>x.customerId===c.id).map(x=>({d:x.date,t:"Payment · "+(x.mode||"-"),a:-fin(x.amount),cls:"color:var(--green)"}))]
   .sort((a,b)=>String(b.d).localeCompare(String(a.d))).slice(0,20);
  return `<div class="cust" data-cust-search="${esc((c.name+" "+c.phone).toLowerCase())}"><div class="avatar">${esc(c.name.split(" ").map(w=>w[0]).slice(0,2).join("").toUpperCase())}</div>
 <div class="grow"><b>${esc(c.name)}</b><span>${esc(c.phone||"-")} · ${esc(c.address||"")}${due?` · Due since ${esc(fmtDateIST(due.due))} (${due.days>0?due.days+" days":"today"})`:""}</span>
 <div class="toolbar" style="margin:8px 0 0"><button class="btn small" data-copy="${c.id}">Copy Link</button><a class="btn small gold" href="#/c/${c.token}">Open</a><button class="btn small whatsapp" data-sendlink="${c.id}">Send on WhatsApp</button>
 <button class="btn small" data-ledger="${c.id}">Ledger</button></div>
 <div id="ledger-${c.id}" class="hidden" style="margin-top:10px">${ledger.map(x=>`<div class="rate-row"><span>${esc(fmtDateIST(x.d))} · ${esc(x.t)}</span><b class="num" style="${x.cls}">${x.a<0?"− ":""}${inr(Math.abs(x.a))}</b></div>`).join("")||'<p class="muted small">No bills or payments in loaded records.</p>'}</div></div>
 <div class="bal"><span>Udhaar balance</span><b class="num">${inr(bal)}</b>
 <form data-pay="${c.id}" style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;justify-content:flex-end">
 <input name="amount" type="number" min="1" step="0.01" placeholder="₹" style="width:100px">
 <select name="mode" style="width:90px"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option></select>
 <input name="note" placeholder="Note" style="width:100px">
 <button class="btn small gold">Receive</button></form></div></div>`}).join("")||'<p class="muted">No customers yet.</p>'}
 </div><p class="muted small" id="custNoResult" style="display:none">No customer matches this search.</p></div>`;
 const md=$("#mergeDup");if(md)md.onclick=async()=>{
  if(!await confirmDialog("Merge duplicate customers?","Customers with the same mobile will be merged into one. Bills, payments, girvi, scheme and orders move to the first record; duplicates are removed from the list.","Merge"))return;
  try{
   const groups={};db.customers.filter(c=>!c.deleted&&phone10(c.phone).length===10)
    .forEach(c=>{(groups[phone10(c.phone)]=groups[phone10(c.phone)]||[]).push(c)});
   let merged=0;
   for(const ph of Object.keys(groups)){
    const g=groups[ph];if(g.length<2)continue;
    const primary=g.slice().sort((a,b)=>customerBalance(b.id)-customerBalance(a.id))[0];
    for(const dup of g.filter(x=>x.id!==primary.id)){
     if(LIVE){const api=window.KJ_API;
      for(const [table] of [["invoices"],["payments"],["girvi"],["gold_schemes"],["orders_repairs"]]){
       const rows=await api.list(table,{select:"id",customer_id:"eq."+dup.id,limit:LIM.pageSize}).catch(()=>[]);
       for(const r of rows||[])await api.update(table,r.id,{customer_id:primary.id});
      }
      await api.softDelete("customers",dup.id);
     }else{
      db.invoices.forEach(i=>{if(i.customerId===dup.id)i.customerId=primary.id});
      db.payments.forEach(x=>{if(x.customerId===dup.id)x.customerId=primary.id});
      db.girvi.forEach(x=>{if(x.customerId===dup.id)x.customerId=primary.id});
      db.schemes.forEach(x=>{if(x.customerId===dup.id)x.customerId=primary.id});
      db.orders.forEach(x=>{if(x.customerId===dup.id)x.customerId=primary.id});
      dup.deleted=true;
     }
     merged++;
    }
   }
   audit("merge","customers",String(merged),"duplicate mobile merge");
   if(LIVE)await refreshAdmin(merged+" duplicate customer(s) merged.");else{notice=merged+" duplicate customer(s) merged.";save();renderAdmin()}
  }catch(err){notice="Error: Merge failed ("+err.message+"). Nothing else was changed.";renderAdmin()}
 };
 $("#custSearch").oninput=e=>{const q=e.target.value.toLowerCase();let shown=0;
  $$("[data-cust-search]").forEach(r=>{const ok=!q||r.dataset.custSearch.includes(q);r.style.display=ok?"":"none";if(ok)shown++});
  $("#custNoResult").style.display=shown?"none":""};
 $("#custForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  f.name=String(f.name||"").trim();f.phone=phone10(f.phone);
  if(!f.name){notice="Error: Customer name is required.";renderAdmin();return}
  if(!validMobile(f.phone)){notice="Error: Enter a valid 10-digit mobile number.";renderAdmin();return}
  const dup=db.customers.find(c=>!c.deleted&&phone10(c.phone)===f.phone);
  if(dup){notice="Error: This mobile already belongs to "+dup.name+". Use that customer — duplicate not created.";renderAdmin();return}
  if(LIVE){try{await window.KJ_API.insert("customers",{name:f.name,phone:f.phone,address:f.address||null});
   audit("create","customer",f.name);await refreshAdmin("Customer added with private account link.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  const c={id:uid("c"),...f,token:token(),deleted:false};db.customers.push(c);audit("create","customer",c.name);notice="Customer added with private account link.";save();renderAdmin()};
 $$("[data-copy]").forEach(b=>b.onclick=async()=>{const c=db.customers.find(x=>x.id===b.dataset.copy);await navigator.clipboard.writeText(customerLink(c));toast("Customer link copied")});
 $$("[data-ledger]").forEach(b=>b.onclick=()=>{const el=document.getElementById("ledger-"+b.dataset.ledger);if(el)el.classList.toggle("hidden")});
 $$("[data-sendlink]").forEach(b=>b.onclick=async()=>{const c=db.customers.find(x=>x.id===b.dataset.sendlink);
  if(!validMobile(c.phone)){toast("Customer mobile number is missing or wrong");return}
  if(!await confirmDialog("Send WhatsApp to "+c.name+"?","Balance "+inr(customerBalance(c.id))+" with private account link will open in WhatsApp.","Open WhatsApp"))return;
  window.open(waLink(c.phone,`Namaste ${c.name}, your account with ${SHOP.name}: balance ${inr(customerBalance(c.id))}. View details: ${customerLink(c)}`),"_blank")});
 $$("[data-pay]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const fd=new FormData(f);
  const amount=Number(fd.get("amount")),mode=fd.get("mode")||"cash",note=String(fd.get("note")||"").trim();
  const cust=db.customers.find(c=>c.id===f.dataset.pay),bal=cust?customerBalance(cust.id):0;
  if(!(amount>0)){notice="Error: Enter a valid payment amount.";renderAdmin();return}
  if(amount>bal&&!await confirmDialog("Payment more than balance?","Balance is "+inr(bal)+" but payment is "+inr(amount)+". Continue only if this is an advance.","Receive Anyway"))return;
  if(LIVE){try{await window.KJ_API.insert("payments",{customer_id:f.dataset.pay,amount,mode,note:note||"Khata received",
    created_by:window.KJ_API.session()&&window.KJ_API.session().user?window.KJ_API.session().user.id:null});
   audit("payment","customer",f.dataset.pay,inr(amount));await refreshAdmin("Payment received and khata updated.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  db.payments.push({id:uid("p"),customerId:f.dataset.pay,invoiceNo:"Khata payment",amount,mode,date:today(),note:note||"Khata received"});
  audit("payment","customer",f.dataset.pay,inr(amount));notice="Payment received and khata updated.";save();renderAdmin()});
}
const SIMPLE={
 girvi:{title:"Girvi / Pledge Loans",eyebrow:"Gold Loan",sub:"Pledged items with packet number, loan amount and due date. Interest is calculated by the day.",key:"girvi",
  fields:[["customerName","Customer Name *","text"],["phone","Mobile","text"],["item","Item Description *","text"],["packet","Packet / Seal No.","text"],["purity","Purity","text"],["weight","Weight (g) *","number"],["loan","Loan Amount (₹) *","number"],["interest","Interest % / month","number"],["start","Start Date","date"],["due","Due Date","date"]],
  cols:[["customerName","Customer"],["phone","Mobile"],["item","Item"],["packet","Packet"],["weight","Weight"],["loan","Loan",inr],["interest","Interest %"],["due","Due"],["status","Status"]]},
 scheme:{title:"Gold Scheme 11 + 1",eyebrow:"Gold Savings",sub:"11 monthly instalments paid by customer; shop adds 75% of the first instalment.",key:"schemes",
  fields:[["customerName","Customer Name *","text"],["phone","Mobile","text"],["monthly","Monthly Amount (₹) *","number"],["paidMonths","Paid Months (of 11)","number"],["start","Start Date","date"],["nextDue","Next Due","date"]],
  cols:[["customerName","Customer"],["phone","Mobile"],["monthly","Monthly",inr],["paidMonths","Paid / 11"],["nextDue","Next Due"],["status","Status"]]},
 karigar:{title:"Karigar Accounts",eyebrow:"Workshop",sub:"Gold given and received per karigar — metal balance shows who holds how much gold.",key:"karigar",
  fields:[["name","Karigar Name *","text"],["work","Work Description *","text"],["purity","Purity","text"],["weightGiven","Weight Given (g) *","number"],["weightReceived","Weight Received (g)","number"],["wastage","Wastage %","number"],["amount","Making Amount (₹)","number"],["due","Due Date","date"]],
  cols:[["name","Karigar"],["work","Work"],["weightGiven","Given (g)"],["weightReceived","Received (g)"],["metalBalance","Metal Balance (g)"],["amount","Amount",inr],["due","Due"],["status","Status"]]},
 orders:{title:"Orders / Repair Tracking",eyebrow:"Orders & Repairs",sub:"Custom orders and repairs with advance, balance and delivery date.",key:"orders",
  fields:[["customerName","Customer Name *","text"],["phone","Mobile *","text"],["orderType","Type (Order / Repair)","text"],["item","Item / Repair *","text"],["weight","Item Weight (g)","number"],["advance","Advance (₹)","number"],["estimate","Estimate (₹)","number"],["due","Due Date","date"]],
  cols:[["customerName","Customer"],["phone","Mobile"],["item","Item"],["advance","Advance",inr],["estimate","Estimate",inr],["balanceDue","Balance",inr],["due","Due"],["status","Status"]]}
};
let showDeletedSimple=false;
function viewSimple(kind){
 const cfg=SIMPLE[kind];
 let list=db[cfg.key].filter(r=>showDeletedSimple||!r.deleted).slice(0,LIM.pageSize);
 list=list.map(r=>({...r,
  metalBalance:kind==="karigar"?round2(fin(r.weightGiven)-fin(r.weightReceived)):undefined,
  balanceDue:kind==="orders"?Math.max(0,fin(r.estimate)-fin(r.advance)):undefined,
  totalMonths:kind==="scheme"?11:r.totalMonths}));
 const statusOpts=kind==="orders"?["received","in_progress","ready","delivered"]
  :kind==="karigar"?["given","in_progress","received","paid"]
  :kind==="scheme"?["active","completed","cancelled"]:["active","released","overdue"];
 $("#adminView").innerHTML=head(cfg.title,cfg.sub,cfg.eyebrow||cfg.title)+`
 <form id="simpleForm" class="card" novalidate><h3>Add ${cfg.title}</h3><div class="form">
 ${cfg.fields.map(f=>`<div class="field"><label>${f[1]}</label><input name="${f[0]}" type="${f[2]}" ${f[2]==="number"?'step="0.01" min="0"':""}></div>`).join("")}
 <div class="field"><label>Status</label><select name="status">${statusOpts.map(o=>`<option value="${o}">${statusLabel(o)}</option>`).join("")}</select></div></div>
 <div class="toolbar"><button class="btn gold">Add</button>
 <label style="margin-left:auto"><input type="checkbox" id="showDeleted" ${showDeletedSimple?"checked":""}> Show deleted</label></div></form>
 ${kind==="karigar"?`<div class="card" style="margin-top:16px"><h3 style="margin-top:0">Metal balance by karigar</h3>
  ${Object.entries(db.karigar.filter(r=>!r.deleted).reduce((m,r)=>{m[r.name]=(m[r.name]||0)+fin(r.weightGiven)-fin(r.weightReceived);return m},{})).map(([n,b])=>`<div class="rate-row"><span>${esc(n)}</span><b class="num">${round2(b)} g with karigar</b></div>`).join("")||'<p class="muted">No karigar jobs yet.</p>'}</div>`:""}
 <div class="table-wrap" style="margin-top:18px"><table><tr>${cfg.cols.map(c=>`<th>${c[1]}</th>`).join("")}<th>Action</th></tr>
 ${list.map(r=>`<tr>${cfg.cols.map(c=>`<td>${c[2]?c[2](r[c[0]]):esc(c[0]==="due"||c[0]==="nextDue"?(r[c[0]]?fmtDateIST(r[c[0]]):"-"):c[0]==="status"?statusLabel(r[c[0]]):(r[c[0]]??"-"))}</td>`).join("")}
 <td>${kind==="scheme"&&!r.deleted&&r.status==="active"?`<button class="btn small gold" data-instal="${r.id}">Record Instalment</button> `:""}${r.deleted?`<button class="btn small" data-r="${r.id}">Restore</button>`:`<button class="btn small danger" data-d="${r.id}">Delete</button>`}</td></tr>`).join("")||`<tr><td colspan="${cfg.cols.length+1}">No records yet. Add the first one above.</td></tr>`}</table></div>
 ${kind==="girvi"?`<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Interest calculator</h3><div class="form">
  <div class="field"><label>Loan Amount ₹</label><input id="giLoan" type="number" min="0" value="50000"></div>
  <div class="field"><label>Interest % / Month</label><input id="giRate" type="number" min="0" step="0.01" value="2"></div>
  <div class="field"><label>Days</label><input id="giDays" type="number" min="0" value="30"></div></div>
  <p>Interest (by day): <b id="giInterest">—</b><br>Release amount: <b id="giRelease">—</b></p></div>`:""}`;
 const sd=$("#showDeleted");if(sd)sd.onchange=e=>{showDeletedSimple=e.target.checked;renderAdmin()};
 if(kind==="girvi"){const calcGi=()=>{const loan=Math.max(0,Number($("#giLoan").value)||0),rate=Math.min(10,Math.max(0,Number($("#giRate").value)||0)),days=Math.min(3650,Math.max(0,Number($("#giDays").value)||0));
   const interest=loan*rate/100*days/30;$("#giInterest").textContent=inr(interest);$("#giRelease").textContent=inr(loan+interest)};
  ["#giLoan","#giRate","#giDays"].forEach(sel=>$(sel).oninput=calcGi);calcGi()}
 const LIVE_TABLE={girvi:"girvi",scheme:"gold_schemes",karigar:"karigar_jobs",orders:"orders_repairs"};
 const toRow=f=>kind==="girvi"?{customer_name:f.customerName,item_description:f.item,weight_grams:f.weight||null,loan_amount:f.loan,interest_percent_monthly:f.interest||null,due_date:f.due||null,status:f.status,phone:f.phone||null,packet_no:f.packet||null,purity:f.purity||null,start_date:f.start||null}
  :kind==="scheme"?{customer_name:f.customerName,monthly_amount:f.monthly,months_total:11,months_paid:f.paidMonths,next_due_date:f.nextDue||null,status:f.status,phone:f.phone||null,start_date:f.start||null}
  :kind==="karigar"?{karigar_name:f.name,work_description:f.work,weight_given_grams:f.weightGiven||null,weight_received_grams:f.weightReceived||null,making_amount:f.amount||null,due_date:f.due||null,status:f.status,purity:f.purity||null,wastage_percent:f.wastage||null}
  :{customer_name:f.customerName,phone:f.phone||null,item_description:f.item,advance_amount:f.advance,estimated_amount:f.estimate||null,due_date:f.due||null,status:f.status,order_type:f.orderType||null,item_weight_grams:f.weight||null};
 const validate=f=>{
  const req={girvi:[["customerName","Customer name"],["item","Item description"],["weight","Weight"],["loan","Loan amount"]],
   scheme:[["customerName","Customer name"],["monthly","Monthly amount"]],
   karigar:[["name","Karigar name"],["work","Work description"],["weightGiven","Weight given"]],
   orders:[["customerName","Customer name"],["phone","Mobile"],["item","Item / repair"]]}[kind];
  for(const [k,label] of req){if(!String(f[k]??"").trim()||(typeof f[k]==="number"&&!(f[k]>0)))return label+" is required."}
  if(f.phone&&!validMobile(f.phone))return "Enter a valid 10-digit mobile number.";
  if(kind==="scheme"&&(f.paidMonths<0||f.paidMonths>11))return "Paid months must be between 0 and 11 (11 + 1 scheme).";
  if(kind==="karigar"&&f.weightReceived>f.weightGiven*1.05)return "Weight received cannot be more than weight given.";
  if(kind==="orders"&&f.advance>f.estimate&&f.estimate>0)return "Advance cannot be more than estimate.";
  if(kind==="girvi"&&f.loan>10000000)return "Loan amount looks wrong. Please check.";
  return "";
 };
 $("#simpleForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  cfg.fields.forEach(x=>{if(x[2]==="number")f[x[0]]=Number(f[x[0]])||0;else f[x[0]]=String(f[x[0]]||"").trim()});
  if(f.phone)f.phone=phone10(f.phone);
  const err=validate(f);if(err){notice="Error: "+err;renderAdmin();return}
  if(kind==="scheme")f.totalMonths=11;
  if(LIVE){try{let row=toRow(f);
    try{await window.KJ_API.insert(LIVE_TABLE[kind],row)}
    catch(e2){if(!/column|schema|phone|packet|purity|start_date|wastage|order_type|item_weight/i.test(e2.message||""))throw e2;
     ["phone","packet_no","purity","start_date","wastage_percent","order_type","item_weight_grams"].forEach(k=>delete row[k]);
     await window.KJ_API.insert(LIVE_TABLE[kind],row)}
    audit("create",kind,"");await refreshAdmin(cfg.title+" record added.")}catch(err2){notice="Error: "+err2.message;renderAdmin()}return}
  const rec={id:uid(kind),...f,deleted:false};db[cfg.key].push(rec);audit("create",kind,rec.id);notice=cfg.title+" record added.";save();renderAdmin()};
 $$("[data-instal]").forEach(b=>b.onclick=async()=>{const r=db.schemes.find(x=>x.id===b.dataset.instal);if(!r)return;
  if(fin(r.paidMonths)>=11){toast("11 instalments already paid — shop adds 75% of the first instalment");return}
  if(!await confirmDialog("Record instalment?","One instalment of "+inr(r.monthly)+" for "+r.customerName+" will be marked paid ("+(fin(r.paidMonths)+1)+" of 11).","Record"))return;
  const next=new Date((r.nextDue||today())+"T00:00:00+05:30");next.setMonth(next.getMonth()+1);
  const patch={months_paid:fin(r.paidMonths)+1,next_due_date:istKey(next),
   status:fin(r.paidMonths)+1>=11?"completed":"active"};
  if(LIVE){try{await window.KJ_API.update("gold_schemes",r.id,patch);audit("instalment","scheme",r.id);await refreshAdmin("Instalment recorded.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  r.paidMonths=patch.months_paid;r.nextDue=patch.next_due_date;r.status=patch.status;
  audit("instalment","scheme",r.id);notice="Instalment recorded.";save();renderAdmin()});
 $$("[data-d]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.d);
  if(!await confirmDialog("Delete this record?","It will be removed from the list. Restore is available with Show deleted.","Delete"))return;
  if(LIVE){try{await window.KJ_API.softDelete(LIVE_TABLE[kind],r.id);audit("soft-delete",kind,r.id);await refreshAdmin("Record deleted. Restore is available.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  const rec=db[cfg.key].find(x=>x.id===r.id);rec.deleted=true;audit("soft-delete",kind,r.id);notice="Record deleted. Restore is available.";save();renderAdmin()});
 $$("[data-r]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.r);
  if(LIVE){try{await window.KJ_API.restore(LIVE_TABLE[kind],r.id);audit("restore",kind,r.id);await refreshAdmin("Record restored.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  const rec=db[cfg.key].find(x=>x.id===r.id);rec.deleted=false;audit("restore",kind,r.id);notice="Record restored.";save();renderAdmin()});
}
function viewAlerts(){
 const alerts=[];
 const dueSoon=d=>{if(!d)return true;const days=(new Date(d+"T00:00:00+05:30")-new Date(today()+"T00:00:00+05:30"))/86400000;return days<=7};
 db.customers.filter(c=>!c.deleted&&customerBalance(c.id)>0).forEach(c=>{const due=khataDue(c);
  alerts.push({scope:"customer",icon:"customers",tone:"amber",type:"Khata Due"+(due?" · since "+fmtDateIST(due.due):""),who:c.name,phone:c.phone,msg:`Namaste ${c.name}, your balance at ${SHOP.name} is ${inr(customerBalance(c.id))}. Account link: ${customerLink(c)}`})});
 db.schemes.filter(s=>!s.deleted&&s.status==="active"&&dueSoon(s.nextDue)).forEach(s=>{const c=db.customers.find(x=>x.id===s.customerId);alerts.push({scope:"customer",icon:"scheme",tone:"gold",type:"Scheme Instalment (11 + 1)",who:s.customerName,phone:s.phone||(c&&c.phone),msg:`Namaste ${s.customerName}, your gold scheme instalment of ${inr(s.monthly)} is due on ${fmtDateIST(s.nextDue)}.`})});
 db.girvi.filter(g=>!g.deleted&&g.status!=="released"&&dueSoon(g.due)).forEach(g=>{const c=db.customers.find(x=>x.id===g.customerId);alerts.push({scope:"customer",icon:"girvi",tone:"red",type:"Girvi Interest / Due",who:g.customerName,phone:g.phone||(c&&c.phone),msg:`Namaste ${g.customerName}, reminder for girvi item (${g.item}), loan ${inr(g.loan)}, due ${fmtDateIST(g.due)}.`})});
 db.orders.filter(o=>!o.deleted&&o.status==="ready").forEach(o=>alerts.push({scope:"customer",icon:"check",tone:"green",type:"Repair Ready",who:o.customerName,phone:o.phone,msg:`Namaste ${o.customerName}, your item (${o.item}) is ready at ${SHOP.name}.`}));
 db.stock.filter(s=>!s.deleted&&s.qty<=2).forEach(s=>alerts.push({scope:"shop",icon:"stock",tone:"amber",type:"Low Stock (Shop Only)",who:SHOP.owner,phone:SHOP.whatsapp,msg:`Low stock alert: ${s.name} only ${s.qty} left.`}));
 alerts.push({scope:"shop",icon:"reports",tone:"gold",type:"Daily Rate (Shop Only)",who:SHOP.owner,phone:SHOP.whatsapp,msg:`Today's rates — 24K ${inr(db.rates.k24)}/g, 22K ${inr(db.rates.k22)}/g, 18K ${inr(db.rates.k18)}/g, Silver ${inr(db.rates.silver)}/g.`});
 $("#adminView").innerHTML=head("Alerts & Reminders","Khata dues, scheme instalments due within 7 days, girvi dues, ready orders and low stock. Preview the exact message, confirm, then send on WhatsApp.","Alerts & WhatsApp",`<span class="badge ok">Click-to-chat: Free</span>`)+
 `<div class="chips" id="alertChips">${[["all","All alerts"],["customer","Send to customers"],["shop","Shop only"]].map((c,i)=>`<button class="chip ${i===0?"active":""}" data-scope="${c[0]}">${c[1]}</button>`).join("")}</div>
 <div class="billing-grid"><div>${alerts.map((a,i)=>`<div class="alert-card ${i===0?"selected":""}" data-alert="${i}" data-scope="${a.scope}">
 <div class="alert-ic ${a.tone}">${icon(a.icon)}</div><div class="grow"><b class="title">${esc(a.type)} · ${esc(a.who)}</b><p>${esc(a.msg)}</p></div>
 <div class="btns"><button class="btn small whatsapp" data-send-alert="${i}">Send on WhatsApp</button></div></div>`).join("")||'<p class="muted">No alerts right now.</p>'}</div>
 <div><div class="wa-phone"><div class="wa-head"><div class="avatar">KJ</div><div><b>${esc(SHOP.shortName)}</b><span>online · WhatsApp preview</span></div></div>
 <div class="wa-chat"><div class="wa-bubble"><span id="waPreview">${esc(alerts[0]?alerts[0].msg:"No alerts right now.")}</span><span class="time">${new Date().toLocaleTimeString("en-IN",{hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"})}</span></div></div>
 <div class="wa-note">This is exactly what the customer receives. The message opens in your shop's WhatsApp — you just press send. No per-message charge.</div></div></div></div>`;
 $$("[data-alert]").forEach(c=>c.onclick=()=>{$$("[data-alert]").forEach(x=>x.classList.remove("selected"));c.classList.add("selected");
  const a=alerts[+c.dataset.alert];const pv=$("#waPreview");if(pv)pv.textContent=a.msg});
 $$("[data-send-alert]").forEach(b=>b.onclick=async e=>{e.stopPropagation();const a=alerts[+b.dataset.sendAlert];
  if(!validMobile(a.phone)){toast("Mobile number is missing or wrong for "+a.who);return}
  if(!await confirmDialog("Send WhatsApp to "+a.who+"?",a.msg,"Open WhatsApp"))return;
  window.open(waLink(a.phone,a.msg),"_blank")});
 $$("#alertChips .chip").forEach(ch=>ch.onclick=()=>{$$("#alertChips .chip").forEach(x=>x.classList.remove("active"));ch.classList.add("active");
  $$("[data-alert]").forEach(card=>card.style.display=(ch.dataset.scope==="all"||card.dataset.scope===ch.dataset.scope)?"":"none")});
}
function download(name,content,type){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

function qrSvg(text){let h=0;for(const c of String(text))h=(h*31+c.charCodeAt(0))>>>0;let cells="";for(let y=0;y<21;y++)for(let x=0;x<21;x++){h=(h*1103515245+12345)>>>0;const finder=(x<7&&y<7)||(x>13&&y<7)||(x<7&&y>13);const on=finder?((x%6===0||y%6===0||(x>1&&x<5&&y>1&&y<5)||(x>15&&x<19&&y>1&&y<5)||(x>1&&x<5&&y>15&&y<19))):(h>>16)%2;if(on)cells+=`<rect x="${x}" y="${y}" width="1" height="1"/>`}
 return `<svg viewBox="0 0 21 21" width="84" height="84" style="background:#fff" aria-label="QR tag ${esc(text)}">${cells}</svg>`}
function barcodeSvg(text){const P={"0":"nnnwwnwnn","1":"wnnwnnnnw","2":"nnwwnnnnw","3":"wnwwnnnnn","4":"nnnwwnnnw","5":"wnnwwnnnn","6":"nnwwwnnnn","7":"nnnwnnwnw","8":"wnnwnnwnn","9":"nnwwnnwnn","A":"wnnnnwnnw","B":"nnwnnwnnw","C":"wnwnnwnnn","D":"nnnnwwnnw","E":"wnnnwwnnn","F":"nnwnwwnnn","G":"nnnnnwwnw","H":"wnnnnwwnn","I":"nnwnnwwnn","J":"nnnnwwwnn","K":"wnnnnnnww","L":"nnwnnnnww","M":"wnwnnnnwn","N":"nnnnwnnww","O":"wnnnwnnwn","P":"nnwnwnnwn","Q":"nnnnnnwww","R":"wnnnnnwwn","S":"nnwnnnwwn","T":"nnnnwnwwn","U":"wwnnnnnnw","V":"nwwnnnnnw","W":"wwwnnnnnn","X":"nwnnwnnnw","Y":"wwnnwnnnn","Z":"nwwnwnnnn","-":"nwnnnnwnw",".":"wwnnnnwnn"," ":"nwwnnnwnn","*":"nwnnwnwnn"};
 const code="*"+String(text||"").toUpperCase().replace(/[^0-9A-Z\-. ]/g,"-")+"*";let bars="",x=0;
 for(const ch of code){const pat=P[ch]||P["-"];for(let i=0;i<9;i++){const w=pat[i]==="w"?3:1;if(i%2===0)bars+=`<rect x="${x}" y="0" width="${w}" height="42"/>`;x+=w}x+=1}
 return `<svg viewBox="0 0 ${x} 42" width="180" height="42" style="background:#fff" aria-label="Barcode ${esc(text)}">${bars}</svg>`}

function viewCashbook(){
 const entries=(db.cashbook||[]).slice(0,LIM.pageSize);
 const t=today();
 const sum=(list,kind)=>list.filter(x=>x.kind===kind).reduce((a,x)=>a+fin(x.amount),0);
 const todayIn=sum(entries.filter(x=>x.date===t),"in"), todayOut=sum(entries.filter(x=>x.date===t),"out");
 const closing=sum(entries,"in")-sum(entries,"out");
 const vouchers=(db.vouchers||[]).filter(v=>v.status==="active"&&fin(v.balance)>0);
 const estimates=(db.estimates||[]).slice(0,LIM.pageSize);
 const kpi=(label,val,sub)=>`<div class="kpi"><small>${label}</small><div class="v num">${val}</div><p>${sub}</p></div>`;
 $("#adminView").innerHTML=head("Cash Book","Daily cash in / out, closing balance, old-gold vouchers and saved estimates.","Cash Book")+`
 <div class="kpis">
 ${kpi("Cash In Today",inr(todayIn),entries.filter(x=>x.date===t&&x.kind==="in").length+" entr(ies) today")}
 ${kpi("Cash Out Today",inr(todayOut),entries.filter(x=>x.date===t&&x.kind==="out").length+" entr(ies) today")}
 ${kpi("Closing Balance",inr(closing),"from latest "+LIM.pageSize+" entries loaded")}
 ${kpi("Old Gold Vouchers",inr(vouchers.reduce((a,v)=>a+fin(v.balance),0)),vouchers.length+" active voucher(s)")}
 </div>
 <form id="cashForm" class="card" style="margin-top:16px" novalidate><h3 style="margin-top:0">Add cash entry</h3><div class="form">
 <div class="field"><label>Type</label><select name="kind"><option value="in">Cash In</option><option value="out">Cash Out</option></select></div>
 <div class="field"><label>Amount ₹</label><input name="amount" type="number" min="0" step="0.01" required></div>
 <div class="field"><label>Mode</label><select name="mode"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank">Bank</option></select></div>
 <div class="field"><label>Date</label><input name="entry_date" type="date" value="${t}"></div>
 <div class="field"><label>Note</label><input name="note" type="text" placeholder="e.g. Shop expense, advance received"></div>
 </div><div class="toolbar"><button class="btn gold">Add Entry</button></div></form>
 <h3>Entries</h3>
 <div class="table-wrap"><table><tr><th>Date</th><th>Type</th><th>Amount</th><th>Mode</th><th>Note</th><th>Action</th></tr>
 ${entries.map(x=>`<tr><td>${esc(fmtDateIST(x.date))}</td><td>${x.kind==="in"?'<span class="badge ok">Cash In</span>':'<span class="badge warn">Cash Out</span>'}</td><td class="num">${inr(x.amount)}</td><td>${esc(statusLabel(x.mode||"cash"))}</td><td>${esc(x.note||"-")}</td>
 <td><button class="btn small danger" data-cash-del="${x.id}">Delete</button></td></tr>`).join("")||'<tr><td colspan="6">No cash entries yet. Add the first one above.</td></tr>'}</table></div>
 <h3>Old gold vouchers (active)</h3>
 <div class="table-wrap"><table><tr><th>Voucher</th><th>Date</th><th>Customer</th><th>Weight</th><th>Balance</th></tr>
 ${vouchers.map(v=>`<tr><td>${esc(v.no||"-")}</td><td>${esc(v.date?fmtDateIST(v.date):"-")}</td><td>${esc(v.customerName||"-")}</td><td>${fin(v.weight)?fin(v.weight)+" g":"-"}</td><td class="num">${inr(v.balance)}</td></tr>`).join("")||'<tr><td colspan="5">No active old-gold vouchers.</td></tr>'}</table></div>
 <h3>Saved estimates</h3>
 <div class="table-wrap"><table><tr><th>Estimate</th><th>Date</th><th>Customer</th><th>Mobile</th><th>Total</th><th>Status</th></tr>
 ${estimates.map(x=>`<tr><td>${esc(x.no||"-")}</td><td>${esc(x.date?fmtDateIST(x.date):"-")}</td><td>${esc(x.customerName||"-")}</td><td>${esc(x.phone||"-")}</td><td class="num">${inr(x.total)}</td><td>${esc(statusLabel(x.status||"open"))}</td></tr>`).join("")||'<tr><td colspan="6">No saved estimates yet.</td></tr>'}</table></div>`;
 $("#cashForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  const amount=Number(f.amount)||0;
  if(!(amount>0)){notice="Error: Enter a cash amount greater than zero.";renderAdmin();return}
  if(amount>10000000){notice="Error: Amount looks wrong. Please check.";renderAdmin();return}
  const row={entry_date:f.entry_date||t,kind:f.kind==="out"?"out":"in",amount,mode:f.mode||"cash",note:String(f.note||"").trim()||null};
  if(LIVE){try{await window.KJ_API.insert("cash_book",row);audit("create","cashbook","");await refreshAdmin("Cash entry added.")}
   catch(err){notice="Error: "+err.message+" (if this says permission denied, run database/05_perf_policies.sql in Supabase)";renderAdmin()}return}
  db.cashbook.unshift({id:uid("cash"),date:row.entry_date,kind:row.kind,amount:row.amount,mode:row.mode,note:row.note||""});
  audit("create","cashbook","");notice="Cash entry added.";save();renderAdmin()};
 $$("[data-cash-del]").forEach(b=>b.onclick=async()=>{
  if(!await confirmDialog("Delete this cash entry?","It will be removed from the cash book totals.","Delete"))return;
  if(LIVE){try{await window.KJ_API.softDelete("cash_book",b.dataset.cashDel);audit("soft-delete","cashbook",b.dataset.cashDel);await refreshAdmin("Cash entry deleted.")}
   catch(err){notice="Error: "+err.message;renderAdmin()}return}
  db.cashbook=db.cashbook.filter(x=>String(x.id)!==String(b.dataset.cashDel));notice="Cash entry deleted.";save();renderAdmin()});
}

function viewReports(){
 const allInv=db.invoices.filter(i=>!i.deleted);
 let from="",to="";
 const render=()=>{
  const inv=allInv.filter(i=>(!from||i.date>=from)&&(!to||i.date<=to));
  const gst=inv.reduce((a,i)=>a+fin(i.cgst)+fin(i.sgst),0);
  const cgst=inv.reduce((a,i)=>a+fin(i.cgst),0),sgst=inv.reduce((a,i)=>a+fin(i.sgst),0);
  const hsnMap={};inv.forEach(i=>(i.items||[]).forEach(x=>{const h=x.hsn||"7113";
   hsnMap[h]=hsnMap[h]||{taxable:0,gst:0};hsnMap[h].taxable+=fin(x.amount);
   hsnMap[h].gst+=fin(x.amount)*fin(x.gst)/100}));
  const modeMap={};db.payments.filter(x=>(!from||x.date>=from)&&(!to||x.date<=to))
   .forEach(x=>{const m=String(x.mode||"other").toLowerCase();modeMap[m]=(modeMap[m]||0)+fin(x.amount)});
  $("#adminView").innerHTML=head("Day Book, GST & Stock Value","Sales, GST, HSN summary, payment collection and khata for the selected dates (latest "+LIM.pageSize+" bills loaded).","Reports")+`
  <div class="card"><h3 style="margin-top:0">Date filter</h3><div class="form">
  <div class="field"><label>From</label><input type="date" id="repFrom" value="${from}"></div>
  <div class="field"><label>To</label><input type="date" id="repTo" value="${to}"></div></div>
  <div class="toolbar"><button class="btn gold" id="repApply">Apply</button>
  <button class="btn" id="repClear">Clear</button>
  <span class="muted small">${inv.length} bill(s) in selected period</span></div></div>
  <div class="kpis" style="margin-top:16px">
  <div class="kpi"><small>Total Sales</small><div class="v num">${inr(inv.reduce((a,i)=>a+fin(i.total),0))}</div></div>
  <div class="kpi"><small>GST Collected</small><div class="v num">${inr(gst)}</div><p>CGST ${inr(cgst)} · SGST ${inr(sgst)}</p></div>
  <div class="kpi"><small>Taxable Value</small><div class="v num">${inr(inv.reduce((a,i)=>a+fin(i.taxable),0))}</div></div>
  <div class="kpi"><small>Khata Outstanding</small><div class="v num">${inr(db.customers.filter(c=>!c.deleted).reduce((a,c)=>a+customerBalance(c.id),0))}</div></div>
  <div class="kpi"><small>Stock Value</small><div class="v num">${inr(db.stock.filter(s=>!s.deleted).reduce((a,s)=>a+fin(s.rate)*fin(s.qty),0))}</div><p>${db.stock.filter(s=>!s.deleted).length} items</p></div>
  <div class="kpi"><small>Offline Queue</small><div class="v num">${db.offlineQueue.length}</div><p>${navigator.onLine?"Online":"Offline"}</p></div></div>
  <div class="grid" style="margin-top:16px">
  <div class="card"><h3 style="margin-top:0">GST / HSN summary (for CA)</h3>
  ${Object.entries(hsnMap).map(([h,v])=>`<div class="rate-row"><span>HSN ${esc(h)}</span><b class="num">Taxable ${inr(v.taxable)} · GST ${inr(v.gst)}</b></div>`).join("")||'<p class="muted">No item details in loaded bills. Open a bill preview to load its items.</p>'}
  <div class="rate-row"><span>CGST total</span><b class="num">${inr(cgst)}</b></div>
  <div class="rate-row"><span>SGST total</span><b class="num">${inr(sgst)}</b></div></div>
  <div class="card"><h3 style="margin-top:0">Collection by payment mode</h3>
  ${Object.entries(modeMap).map(([m,v])=>`<div class="rate-row"><span>${esc(statusLabel(m))}</span><b class="num">${inr(v)}</b></div>`).join("")||'<p class="muted">No payments in selected period.</p>'}</div></div>
  <div class="card" style="margin-top:16px"><h3>Backup & Restore</h3><p class="muted">Download a full compressed backup file and keep it in the owner's Google Drive. Live restore is developer-assisted to protect shop data.</p>
  <div class="toolbar"><button class="btn" id="backupBtn">Download Backup (JSON)</button>
  <label class="btn">Restore Backup<input id="restoreFile" type="file" accept="application/json,.gz" hidden></label>
  <button class="btn" id="csvBtn">Export Bills CSV</button>
  <button class="btn" id="gstCsvBtn">Export GST CSV</button>
  <button class="btn" id="syncBtn">Sync Offline Queue (${db.offlineQueue.length})</button></div></div>
  <h3>Day book — bills</h3>${invoiceTable([...inv].reverse().slice(0,LIM.pageSize))}
  <h3>Audit Trail (latest)</h3><div class="table-wrap"><table><tr><th>Time (IST)</th><th>By</th><th>Action</th><th>Entity</th><th>Detail</th></tr>
  ${db.audit.slice(0,30).map(a=>`<tr><td>${esc(fmtDateTimeIST(a.at))}</td><td>${esc(a.by||session.name)}</td><td>${esc(a.action)}</td><td>${esc(a.entity)} ${esc(a.id||"")}</td><td>${esc(a.detail||"")}</td></tr>`).join("")||'<tr><td colspan="5">No audit entries yet.</td></tr>'}</table></div>`;
  bindInvoiceActions();enhanceTables($("#adminView"));
  $("#repApply").onclick=()=>{from=$("#repFrom").value;to=$("#repTo").value;render()};
  $("#repClear").onclick=()=>{from="";to="";render()};
  $("#backupBtn").onclick=async()=>{
   let payload=db;
   if(LIVE){try{notice="Preparing backup…";renderAdmin();const api=window.KJ_API;
    payload={exportedAt:new Date().toISOString(),shop:SHOP.name,
     customers:await api.exportTable("customers","id,name,phone,address,created_at,deleted_at"),
     stock_items:await api.exportTable("stock_items","id,sku,name,category,purity,huid,hsn,weight_grams,qty,rate,gst_percent,deleted_at"),
     invoices:await api.exportTable("invoices","id,invoice_no,customer_id,customer_name,customer_phone,taxable_amount,cgst_amount,sgst_amount,grand_total,amount_paid,payment_mode,status,created_at,deleted_at"),
     invoice_items:await api.exportTable("invoice_items","id,invoice_id,description,hsn,qty,rate,gst_percent,amount"),
     payments:await api.exportTable("payments","id,customer_id,invoice_id,amount,mode,note,created_at,deleted_at"),
     girvi:await api.exportTable("girvi","id,customer_name,item_description,weight_grams,loan_amount,interest_percent_monthly,due_date,status,deleted_at"),
     gold_schemes:await api.exportTable("gold_schemes","id,customer_name,monthly_amount,months_total,months_paid,next_due_date,status,deleted_at")};
    notice="Backup downloaded."}catch(err){notice="Error: Backup failed ("+err.message+").";renderAdmin();return}}
   const raw=JSON.stringify(payload);
   audit("backup","database","json-gzip");
   if(window.CompressionStream){try{const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip"));
    const blob=await new Response(stream).blob();
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);
    a.download="kanhaiya-jewellers-backup-"+today()+".json.gz";a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);return}catch(e){}}
   download("kanhaiya-jewellers-backup-"+today()+".json",raw,"application/json")};
  const csv=rows=>rows.map(r=>r.map(x=>`"${String(x??"").replaceAll('"','""')}"`).join(",")).join("\n");
  $("#csvBtn").onclick=()=>{const rows=[["Bill No","Date","Customer","Mobile","Taxable","CGST","SGST","Total","Paid","Balance"],
    ...inv.map(i=>[i.no,i.date,i.customerName,i.phone||"",i.taxable,i.cgst,i.sgst,i.total,i.paid,Math.max(0,fin(i.total)-fin(i.paid))])];
   download("bills.csv",csv(rows),"text/csv")};
  $("#gstCsvBtn").onclick=()=>{const rows=[["HSN","Taxable","GST"],["CGST total","",cgst],["SGST total","",sgst],
    ...Object.entries(hsnMap).map(([h,v])=>[h,round2(v.taxable),round2(v.gst)])];
   download("gst-summary.csv",csv(rows),"text/csv")};
  $("#syncBtn").onclick=async()=>{if(!navigator.onLine){notice="Error: Still offline. Queue is safe on this device.";renderAdmin();return}
   if(LIVE){let done=0;const remaining=[];
    for(const q of db.offlineQueue){try{await pushInvoice(q.payload);done++}catch(err){
      if(err.status===409){done++}else remaining.push(q)}}
    db.offlineQueue=remaining;save();audit("sync","offline-queue",String(done));
    await refreshAdmin(done?`Synced ${done} offline bill(s).`:"Offline queue is empty.");return}
   const n=db.offlineQueue.length;db.offlineQueue=[];audit("sync","offline-queue",String(n));notice=n?`Synced ${n} offline bill(s).`:"Offline queue is empty.";save();renderAdmin()};
  $("#restoreFile").onchange=async e=>{if(LIVE){notice="Error: Live restore is done by the developer to protect shop data. Backup download works normally.";renderAdmin();return}
   if(!await confirmDialog("Restore backup?","Current demo data on this device will be replaced by the backup file.","Restore"))return;
   try{const file=e.target.files[0];let text;
   if(file.name.endsWith(".gz")&&window.DecompressionStream){
    text=await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text();
   }else text=await file.text();
   const restored=JSON.parse(text);
   if(!restored.customers||!restored.invoices)throw new Error("bad backup");db=restored;save();audit("restore","database","json");notice="Backup restored successfully."}catch(err){notice="Error: This backup file is not valid."}renderAdmin()};
 };
 render();
}
function viewPortfolio(){
 const list=db.stock.filter(x=>!x.deleted).slice(0,LIM.pageSize);
 $("#adminView").innerHTML=head("Portfolio Manager","Show or hide stock items on the public website. Hidden items stay in stock and billing.","Public Website Control",
  `<button class="btn gold" onclick="location.hash='#/'">Preview Store Website</button>`)+`
 <div class="card"><h3 style="margin-top:0">Stock items</h3>
 <p class="muted">Use Show / Hide for each item. Add photos and details in Stock &amp; Tags.</p>
 <div class="table-wrap"><table><tr><th>Item</th><th>Category</th><th>Purity</th><th>Qty</th><th>Rate</th><th>Website</th><th>Action</th></tr>
 ${list.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(statusLabel(x.category))}</td><td>${esc(x.purity||"-")}</td><td>${x.qty}</td><td class="num">${inr(x.rate)}</td>
 <td><span class="badge ${x.publicVisible?"ok":"warn"}">${x.publicVisible?"Shown":"Hidden"}</span></td>
 <td><button class="btn small" data-portfolio="${x.id}">${x.publicVisible?"Hide":"Show"}</button></td></tr>`).join("")||'<tr><td colspan="7">No stock items yet. Add them in Stock & Tags first.</td></tr>'}</table></div></div>
 <div class="grid" style="margin-top:16px">
 <div class="card"><h3 style="margin-top:0">Enquiries</h3><p class="muted">Website enquiries arrive on the shop WhatsApp (${SHOP.whatsapp}).</p>
 <a class="btn whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, website enquiry check.")}">Open Shop WhatsApp</a></div>
 <div class="card"><h3 style="margin-top:0">Website settings</h3><p class="muted">WhatsApp number (public): <strong>${SHOP.whatsapp}</strong><br>Timing: <strong>${esc(SHOP.timing)}</strong><br>Today's 22K rate: <strong class="num">${db.rates.k22?inr(db.rates.k22)+" / g":"Not set"}</strong></p>
 <button class="btn gold" onclick="document.querySelector('[data-tab=settings]').click()">Update in Settings</button></div></div>`;
 $$("[data-portfolio]").forEach(b=>b.onclick=async()=>{const x=db.stock.find(v=>v.id===b.dataset.portfolio);if(!x)return;
  const next=!x.publicVisible;
  if(LIVE){try{await window.KJ_API.update("stock_items",x.id,{public_visible:next});
    audit("update","portfolio",x.name,next?"shown":"hidden");await refreshAdmin(x.name+(next?" is now shown on the website.":" is hidden from the website."))}
   catch(err){notice="Error: Website show/hide needs the latest database update. Ask the developer to run database/03_fix_pack.sql. ("+err.message+")";renderAdmin()}return}
  x.publicVisible=next;audit("update","portfolio",x.name,next?"shown":"hidden");
  notice=x.name+(next?" is now shown on the website.":" is hidden from the website.");save();renderAdmin()});
}
function viewSettings(){
 const owner=session.role==="owner";
 $("#adminView").innerHTML=head("Shop Settings","Shop details printed on bills, daily rate for billing + public site, and staff roles.","Settings")+`
 <form id="rateForm" class="card"><h3>Daily Gold / Silver Rates (₹ per gram)</h3>
 <p class="muted">Auto rate is ON: official IBJA India rate updates the showroom and billing automatically. If you save a manual rate here, your rate will run for today and auto IBJA will resume tomorrow. Current: <strong>${esc(rateLabel(db.rates)||"—")}</strong></p>
 <div class="toolbar"><button type="button" class="btn" id="ibjaFill">Fill IBJA Rate Now</button></div><div class="form">
 <div class="field"><label>24K Gold</label><input name="k24" type="number" step="0.01" min="0" value="${round2(db.rates.k24)}"></div>
 <div class="field"><label>22K Gold</label><input name="k22" type="number" step="0.01" min="0" value="${round2(db.rates.k22)}"></div>
 <div class="field"><label>18K Gold</label><input name="k18" type="number" step="0.01" min="0" value="${round2(db.rates.k18)}"></div>
 <div class="field"><label>Silver</label><input name="silver" type="number" step="0.01" min="0" value="${round2(db.rates.silver)}"></div></div>
 <div class="toolbar"><button class="btn gold" ${owner?"":"disabled"}>Save &amp; Publish Rates</button>${owner?"":'<span class="muted">Owner only</span>'}</div></form>
 <form id="shopForm" class="card" style="margin-top:18px"><h3>Shop Details (printed on bills &amp; website)</h3><div class="form">
 <div class="field"><label>Shop Name</label><input name="shop_name" value="${esc(SHOP.name)}"></div>
 <div class="field"><label>Owner</label><input name="owner_name" value="${esc(SHOP.owner)}"></div>
 <div class="field span2"><label>Address</label><input name="address" value="${esc(SHOP.address)}"></div>
 <div class="field"><label>GSTIN</label><input name="gstin" value="${esc(SHOP.gstin)}" maxlength="15"></div>
 <div class="field"><label>Timing</label><input name="timing" value="${esc(SHOP.timing)}"></div>
 <div class="field"><label>WhatsApp</label><input name="whatsapp" value="${esc(SHOP.whatsapp)}" maxlength="13"></div>
 <div class="field"><label>Mobile 2</label><input name="mobile2" value="${esc(SHOP.mobile2)}" maxlength="13"></div></div>
 <div class="toolbar"><button class="btn gold" ${owner?"":"disabled"}>Save Shop Details</button>${owner?"":'<span class="muted">Owner only</span>'}</div></form>
 <div class="grid" style="margin-top:18px">
 <div class="card"><h3>Users & Roles</h3><p><strong>Owner:</strong> rates, reports, delete/restore, backup, settings.<br><strong>Staff:</strong> billing, stock view, customer payment, orders.</p><p class="muted">Owner and staff get separate logins with role permissions.</p></div>
 <form id="passcodeSettingsForm" class="card"><h3>Quick Unlock Passcode (this browser)</h3>
 <p class="muted">${passRec?"Passcode is set on this browser. After Lock/Logout or "+Math.round(PASS_IDLE_MS/60000)+" minutes idle, only the passcode is needed. After "+Math.round(FULL_LOGIN_MS/3600000)+" hours, mobile/email + password will be asked again.":"No passcode set on this browser yet. Set a 4–6 digit passcode to unlock quickly after logout, without typing mobile/email and password every time."} On any other browser, full login is always required.</p>
 <div class="form"><div class="field"><label>${passRec?"New passcode":"Passcode"}</label><input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" minlength="4" maxlength="6" autocomplete="off" placeholder="4–6 digits" required></div>
 <div class="field"><label>Confirm passcode</label><input name="pin2" type="password" inputmode="numeric" pattern="[0-9]*" minlength="4" maxlength="6" autocomplete="off" placeholder="Type again" required></div></div>
 <div class="toolbar"><button class="btn gold">${passRec?"Change Passcode":"Set Passcode"}</button>
 ${passRec?'<button type="button" class="btn" id="passcodeRemove">Remove Passcode</button>':""}
 <button type="button" class="btn" id="fullSignOutSettings">Sign Out Completely</button></div></form>
 <div class="card"><h3>Connection Status</h3><p>Mode: <strong>${LIVE?"Connected (live)":"Demo / local mode"}</strong><br>Google Drive backup: <strong>${CFG.backup.googleDriveEnabled?"Connected":"Not connected — download backup from Reports"}</strong></p>
 </div></div>`;
 const ibjaBtn=$("#ibjaFill");if(ibjaBtn)ibjaBtn.onclick=async()=>{ibjaBtn.disabled=true;ibjaBtn.textContent="Fetching IBJA rate…";
  const r=await loadAutoRates(true);ibjaBtn.disabled=false;ibjaBtn.textContent="Fill IBJA Rate Now";
  if(!r){toast("IBJA rate could not be fetched. Check internet and try again.");return}
  const f=$("#rateForm");f.k24.value=round2(r.rates.k24);f.k22.value=round2(r.rates.k22);f.k18.value=round2(r.rates.k18);f.silver.value=round2(r.rates.silver);
  toast("IBJA "+r.session+" rate filled. Press Save & Publish to make it today's shop rate.")};
 $("#rateForm").onsubmit=async e=>{e.preventDefault();if(!owner)return;const f=Object.fromEntries(new FormData(e.target));
  const rates={k24:round2(f.k24),k22:round2(f.k22),k18:round2(f.k18),silver:round2(f.silver),updated:today()};
  if(!(rates.k22>0&&rates.k24>=rates.k22&&rates.silver>0)){notice="Error: Check rates — 24K should be highest and all rates above 0.";renderAdmin();return}
  if(!await confirmDialog("Publish these rates?","22K "+inr(rates.k22)+"/g will run for today on billing and the website.","Publish Rates"))return;
  if(LIVE){try{await window.KJ_API.update("shop_settings",1,{rate_24k:rates.k24,rate_22k:rates.k22,rate_18k:rates.k18,rate_silver:rates.silver,rate_updated_at:new Date().toISOString(),updated_at:new Date().toISOString()});
   ownerRates={...rates,updated:istToday()};applyEffectiveRates();audit("update","rates",today(),"22K "+rates.k22);notice="Your manual rate is live for today. Auto IBJA rate resumes tomorrow.";renderAdmin()}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  db.rates=rates;audit("update","rates",today(),"22K "+rates.k22);notice="Rates updated on showroom and ticker.";save();renderAdmin()};
 $("#shopForm").onsubmit=async e=>{e.preventDefault();if(!owner)return;
  const f=Object.fromEntries(new FormData(e.target));
  f.whatsapp=phone10(f.whatsapp);f.mobile2=phone10(f.mobile2);
  if(!String(f.shop_name).trim()||!validMobile(f.whatsapp)){notice="Error: Shop name and a valid WhatsApp number are required.";renderAdmin();return}
  const apply=()=>{SHOP.name=f.shop_name.trim();SHOP.owner=f.owner_name.trim();SHOP.address=f.address.trim();
   SHOP.gstin=f.gstin.trim().toUpperCase();SHOP.timing=f.timing.trim();SHOP.whatsapp=f.whatsapp;SHOP.mobile2=f.mobile2;
   try{localStorage.setItem("kj_shop_override",JSON.stringify(SHOP))}catch(_){}};
  if(LIVE){try{let row={...f,updated_at:new Date().toISOString()};
    try{await window.KJ_API.update("shop_settings",1,row)}
    catch(e2){if(!/timing|column|schema/i.test(e2.message||""))throw e2;delete row.timing;
     await window.KJ_API.update("shop_settings",1,row)}
    apply();audit("update","shop-settings","1");notice="Shop details saved.";renderAdmin()}
   catch(err){notice="Error: "+err.message;renderAdmin()}return}
  apply();audit("update","shop-settings","1");notice="Shop details saved.";save();renderAdmin()};
 bindPasscodeForm("passcodeSettingsForm");
 const pr=$("#passcodeRemove");if(pr)pr.onclick=()=>{passRec=null;lsSet("kj_passcode",null);
  audit("update","passcode",session.role,"quick-unlock removed");
  notice="Passcode removed from this browser. Full login will be needed after logout.";noticeKind="success";renderAdmin()};
 const fs=$("#fullSignOutSettings");if(fs)fs.onclick=()=>fullLogout("Signed out completely. Login with your mobile / email and password.");
}
function route(){
 notice="";noticeKind="error";
 if(captureRecovery()){renderRecovery();window.scrollTo(0,0);return}
 const h=location.hash||"#/";
 const section=["#collections","#rates","#scheme","#visit"].includes(h)?h.slice(1):null;
 if(h.startsWith("#/c/")){const parts=h.slice(4).split("/");
  renderCustomer(decodeURIComponent(parts[0]||""),parts[1]==="invoice"?decodeURIComponent(parts.slice(2).join("/")):"")}
 else if(h.startsWith("#/admin")&&(recoveryTokens||recoveryError))renderRecovery();
 else if(h.startsWith("#/admin"))renderAdmin();
 else renderHome();
 enhanceTables();
 if(section){const el=document.getElementById(section);
  if(el){requestAnimationFrame(()=>el.scrollIntoView({behavior:"smooth",block:"start"}));return}}
 window.scrollTo(0,0);
}
window.addEventListener("hashchange",route);
window.addEventListener("online",()=>{if(db.offlineQueue.length&&session){notice="Internet is back. Sync offline bills from Reports.";if(location.hash.startsWith("#/admin"))renderAdmin()}});
save();route();
if(LIVE){Promise.allSettled([window.KJ_API.publicRates(),loadAutoRates()]).then(([pub])=>{
 const r=pub.status==="fulfilled"?pub.value:null;
 if(r){if(r.shop_name)SHOP.name=r.shop_name;if(r.address)SHOP.address=r.address;
  if(r.whatsapp)SHOP.whatsapp=String(r.whatsapp);if(r.mobile2)SHOP.mobile2=String(r.mobile2);
  if(r.timing)SHOP.timing=r.timing;if(r.gstin)SHOP.gstin=r.gstin}
 if(r)ownerRates={k24:num(r.rate_24k),k22:num(r.rate_22k),k18:num(r.rate_18k),silver:num(r.rate_silver),
  updated:r.rate_updated_at?new Date(r.rate_updated_at).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}):"—"};
 ratesLoading=false;applyEffectiveRates();
 if(!location.hash.startsWith("#/admin")&&!location.hash.startsWith("#/c/"))route();
})}
})();
