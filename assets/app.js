/* Kanhaiya Jewellers and Bartan Dukan — Phase 1
   Demo/local mode until client-owned Supabase is connected (see README).
   Production data rules: scoped queries only (current period / one customer),
   select only needed columns, no polling, soft delete, audit log. */
(function(){
"use strict";
const CFG=window.KJ_CONFIG, SHOP=CFG.shop;
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const inr=n=>"₹"+Number(n||0).toLocaleString("en-IN",{maximumFractionDigits:2});
const today=()=>new Date().toISOString().slice(0,10);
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
const token=()=>[...crypto.getRandomValues(new Uint8Array(18))].map(b=>b.toString(16).padStart(2,"0")).join("");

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
 audit:[], offlineQueue:[], invoiceSeq:1002
};
const DEMO = CFG.demoMode || new URLSearchParams(location.search).get("demo")==="1";
const LIVE = !DEMO && window.KJ_API && window.KJ_API.enabled;
const emptyDb=()=>({rates:{k24:0,k22:0,k18:0,silver:0,updated:"—"},customers:[],stock:[],invoices:[],payments:[],girvi:[],schemes:[],karigar:[],orders:[],audit:[],offlineQueue:[],invoiceSeq:1001,khata:{},totals:null});
let db;
if(LIVE){db=emptyDb();try{db.offlineQueue=JSON.parse(localStorage.getItem("kj_offline_queue")||"[]")}catch(e){}}
else{try{db=JSON.parse(localStorage.getItem("kj_db_v1"))||structuredClone(seed)}catch(e){db=structuredClone(seed)}}
let session=LIVE?null:JSON.parse(sessionStorage.getItem("kj_session")||"null");
let adminLoaded=false, adminLoading=false;
let adminTab="dashboard", notice="", noticeKind="error";
let recoveryTokens=null, recoveryError="";
function save(){if(LIVE){localStorage.setItem("kj_offline_queue",JSON.stringify(db.offlineQueue));return}localStorage.setItem("kj_db_v1",JSON.stringify(db))}
function audit(action,entity,id,detail){if(LIVE){window.KJ_API.audit(action,entity,id,detail);return}db.audit.unshift({at:new Date().toISOString(),by:session?session.name:"public",action,entity,id,detail:detail||""});db.audit=db.audit.slice(0,300);save()}
function customerBalance(cid){
 if(LIVE&&db.khata[cid])return Math.max(0,db.khata[cid].totalPurchases-db.khata[cid].totalPaid);
 const inv=db.invoices.filter(i=>i.customerId===cid&&!i.deleted&&i.status==="issued").reduce((a,i)=>a+i.total,0);
 const pay=db.payments.filter(p=>p.customerId===cid).reduce((a,p)=>a+p.amount,0);
 return Math.max(0,inv-pay);
}
// ---- Live data loading: capped 50-row scoped queries only, on user action ----
const num=v=>Number(v||0);
// ---- Auto IBJA rate (official India rate) ----
// Priority: owner manual rate saved TODAY > IBJA auto rate > owner old rate
// > last cached IBJA rate. Fetch only on page load, localStorage 60 min.
let ownerRates=null, autoRates=null;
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
  const res=await fetch(CFG.rates.endpoint,{headers:{Accept:"application/json"}});
  if(!res.ok)throw new Error("rate fetch "+res.status);
  const j=await res.json();
  if(!j.ok||!j.rates||!(j.rates.k22>0))throw new Error("bad rate payload");
  const when=new Date(j.fetchedAt);
  const label=when.toLocaleDateString("en-IN",{day:"numeric",month:"short",timeZone:"Asia/Kolkata"})+" "+j.session+" rate";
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
 loadAutoRates().then(()=>{if(applyEffectiveRates()&&location.hash.startsWith('#/admin'))renderAdmin()});
 const [customers,stock,invoices,payments,girvi,schemes,karigar,orders,khata,totals,auditRows,settings]=await Promise.all([
  api.list("customers",{select:"id,name,phone,address,public_token,deleted_at",order:"created_at.desc",limit:L}),
  api.list("stock_items",{select:"id,sku,name,category,purity,huid,hsn,weight_grams,qty,rate,gst_percent,photo_thumb_url,deleted_at",order:"created_at.desc",limit:L}),
  api.list("invoices",{select:"id,invoice_no,customer_id,customer_name,customer_phone,customer_address,taxable_amount,cgst_amount,sgst_amount,round_off,grand_total,amount_paid,payment_mode,status,created_at,deleted_at",order:"created_at.desc",limit:L}),
  api.list("payments",{select:"id,customer_id,invoice_id,amount,mode,note,created_at,deleted_at",order:"created_at.desc",limit:L}),
  api.list("girvi",{select:"id,customer_id,customer_name,item_description,weight_grams,loan_amount,interest_percent_monthly,due_date,status,deleted_at",order:"created_at.desc",limit:L}),
  api.list("gold_schemes",{select:"id,customer_id,customer_name,monthly_amount,months_total,months_paid,next_due_date,status,deleted_at",order:"created_at.desc",limit:L}),
  api.list("karigar_jobs",{select:"id,karigar_name,work_description,weight_given_grams,weight_received_grams,making_amount,due_date,status,deleted_at",order:"created_at.desc",limit:L}),
  api.list("orders_repairs",{select:"id,customer_id,customer_name,phone,item_description,advance_amount,estimated_amount,due_date,status,deleted_at",order:"created_at.desc",limit:L}),
  api.list("customer_khata_summary",{select:"customer_id,total_purchases,total_paid",limit:L}),
  api.list("shop_totals",{select:"invoice_count,total_sales,gst_collected",limit:1}),
  api.list("audit_log",{select:"id,action,entity,entity_id,detail,created_at",order:"created_at.desc",limit:30}),
  api.list("shop_settings",{select:"rate_24k,rate_22k,rate_18k,rate_silver,rate_updated_at",id:"eq.1",limit:1})
 ]);
 const invIds=invoices.map(i=>i.id);
 const items=invIds.length?await api.list("invoice_items",{select:"invoice_id,stock_item_id,description,hsn,qty,rate,weight_grams,purity,gst_percent,amount",invoice_id:"in.("+invIds.join(",")+")",limit:L}):[];
 const itemsBy={};items.forEach(x=>{(itemsBy[x.invoice_id]=itemsBy[x.invoice_id]||[]).push({stockId:x.stock_item_id||"",description:x.description,hsn:x.hsn,qty:num(x.qty),rate:num(x.rate),gst:num(x.gst_percent),weight:x.weight_grams||"",purity:x.purity||"",amount:num(x.amount)})});
 const invNo={};invoices.forEach(i=>invNo[i.id]=i.invoice_no);
 db.customers=customers.map(c=>({id:c.id,name:c.name,phone:c.phone||"",address:c.address||"",token:c.public_token,deleted:!!c.deleted_at}));
 db.stock=stock.map(x=>({id:x.id,sku:x.sku||"",name:x.name,category:x.category,purity:x.purity||"",huid:x.huid||"",hsn:x.hsn,weight:num(x.weight_grams),qty:num(x.qty),rate:num(x.rate),gst:num(x.gst_percent),thumb:x.photo_thumb_url||"",deleted:!!x.deleted_at}));
 db.invoices=invoices.map(i=>({id:i.id,no:i.invoice_no,date:String(i.created_at).slice(0,10),customerId:i.customer_id,customerName:i.customer_name,phone:i.customer_phone||"",address:i.customer_address||"",items:itemsBy[i.id]||[],taxable:num(i.taxable_amount),cgst:num(i.cgst_amount),sgst:num(i.sgst_amount),round:num(i.round_off),total:num(i.grand_total),paid:num(i.amount_paid),paymentMode:i.payment_mode||"",status:i.status,deleted:!!i.deleted_at})).reverse();
 db.payments=payments.filter(x=>!x.deleted_at).map(x=>({id:x.id,customerId:x.customer_id,invoiceNo:invNo[x.invoice_id]||"Khata payment",amount:num(x.amount),mode:x.mode||"",date:String(x.created_at).slice(0,10),note:x.note||""})).reverse();
 db.girvi=girvi.map(g=>({id:g.id,customerId:g.customer_id,customerName:g.customer_name,item:g.item_description,weight:num(g.weight_grams),loan:num(g.loan_amount),interest:num(g.interest_percent_monthly),due:g.due_date||"",status:g.status,deleted:!!g.deleted_at}));
 db.schemes=schemes.map(x=>({id:x.id,customerId:x.customer_id,customerName:x.customer_name,monthly:num(x.monthly_amount),totalMonths:x.months_total,paidMonths:x.months_paid,nextDue:x.next_due_date||"",status:x.status,deleted:!!x.deleted_at}));
 db.karigar=karigar.map(x=>({id:x.id,name:x.karigar_name,work:x.work_description,weightGiven:num(x.weight_given_grams),weightReceived:num(x.weight_received_grams),amount:num(x.making_amount),due:x.due_date||"",status:x.status,deleted:!!x.deleted_at}));
 db.orders=orders.map(x=>({id:x.id,customerId:x.customer_id,customerName:x.customer_name,phone:x.phone||"",item:x.item_description,advance:num(x.advance_amount),estimate:num(x.estimated_amount),due:x.due_date||"",status:x.status,deleted:!!x.deleted_at}));
 db.khata={};khata.forEach(k=>db.khata[k.customer_id]={totalPurchases:num(k.total_purchases),totalPaid:num(k.total_paid)});
 db.totals=totals&&totals[0]?{count:num(totals[0].invoice_count),sales:num(totals[0].total_sales),gst:num(totals[0].gst_collected)}:null;
 db.audit=auditRows.map(a=>({at:a.created_at,by:"",action:a.action,entity:a.entity,id:a.entity_id||"",detail:(a.detail&&a.detail.note)||""}));
 const st=settings&&settings[0];
 if(st){ownerRates={k24:num(st.rate_24k),k22:num(st.rate_22k),k18:num(st.rate_18k),silver:num(st.rate_silver),updated:st.rate_updated_at?new Date(st.rate_updated_at).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}):"—"};applyEffectiveRates()}
 const seqs=invoices.map(i=>parseInt(String(i.invoice_no).replace(/\D/g,""),10)).filter(Boolean);
 db.invoiceSeq=seqs.length?Math.max.apply(null,seqs)+1:1001;
 adminLoaded=true;
}
async function refreshAdmin(msg){try{await loadAdminData()}catch(e){notice="Error: Could not load latest data ("+e.message+")."}if(msg)notice=msg;renderAdmin()}
function amountWords(n){
 n=Math.round(Number(n)||0); if(n===0)return "Zero Rupees Only";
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
function logo(){return `<img class="logo-mark" src="assets/logo-mark.png?v=20261230a" alt="Kanhaiya Jewellers logo">`}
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
function enhanceTables(root=document){$$("table",root).forEach(t=>{const heads=$$("th",t).map(th=>th.textContent.trim());if(!heads.length)return;t.classList.add("responsive");$$("tr",t).forEach(tr=>{$$("td",tr).forEach((td,i)=>{if(heads[i])td.dataset.l=heads[i]})})})}
function brandBlock(){return `<a class="brand" href="#/" aria-label="${esc(SHOP.name)} home"><img class="logo-full" src="assets/logo-full.png?v=20261230a" alt="${esc(SHOP.name)}, Ladniya Madhubani"></a>`}
function myAccountLink(cls){return `<a class="${cls}" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, please send my account link.")}">My Account</a>`}
function topbar(){return `<header class="topbar"><div class="topbar-inner">${brandBlock()}
<nav class="nav"><a href="#collections">Collections</a><a href="#rates">Today's Rate</a><a href="#scheme">Gold Scheme</a>${myAccountLink("")}<a href="#visit">Visit Us</a><a class="btn gold admin-login-btn" href="#/admin">Admin Login</a></nav><a class="profile-login" href="#/admin" aria-label="Shop owner login"><span class="profile-ic">${icon("customers")}</span><span class="profile-label">Login</span></a></div>
<div class="ticker"><div class="ticker-track"><div class="ticker-set">${tickerItems()}</div><div class="ticker-set" aria-hidden="true">${tickerItems()}</div></div></div></header>`}
function tickerItems(){const r=db.rates;return `<span>Gold 24K <b>${inr(r.k24)}/g</b></span><span>Gold 22K <b>${inr(r.k22)}/g</b></span><span>Gold 18K <b>${inr(r.k18)}/g</b></span><span>Silver <b>${inr(r.silver)}/g</b></span><span>Updated <b>${esc(r.updated)}</b></span>${r.source?`<span>Source <b>${esc(r.source)}</b></span>`:""}<span>BIS Hallmarked · HUID</span><span>Old gold exchange</span><span>WhatsApp <b>${SHOP.whatsapp}</b></span>`}
function footer(){return `<footer class="footer"><div class="footer-grid">
<div class="footer-brand"><img class="footer-logo" src="assets/logo-full.png?v=20261230a" alt="${esc(SHOP.name)}, Ladniya Madhubani">
<p>BIS hallmarked gold and silver jewellery, wedding and daily-use bartan, girvi and gold savings scheme with transparent billing at today's rate.</p></div>
<div class="footer-links"><h3>Collections</h3><a href="#collections">Bridal Gold</a><a href="#collections">Daily Gold</a><a href="#collections">Silver Collection</a><a href="#collections">Bartan Collection</a><a href="#scheme">Gold Scheme</a></div>
<div class="footer-contact"><h3>Contact</h3><p>${esc(SHOP.address)}<br>WhatsApp: <a href="https://wa.me/91${SHOP.whatsapp}" target="_blank" rel="noopener">${SHOP.whatsapp}</a><br>Mobile: <a href="tel:+91${SHOP.mobile2}">${SHOP.mobile2}</a></p>
<p class="footer-timing">${esc(SHOP.timing)}</p></div>
</div><div class="footer-bottom">© 2026 ${esc(SHOP.name)}. All rights reserved.</div></footer>`}

function renderHome(){
 const r=db.rates;
 const art=[["art-gold","KJ"],["art-gold2","22K"],["art-silver","Ag"],["art-bartan","Home"],["art-bartan","KJ"],["art-gold","22K"],["art-silver","Ag"],["art-gold2","Bartan"]];
 const products=[
  ["Bridal Necklace Set","gold","22K · 28.5 g",28.5,"k22"],["Festive Gold Bangles","gold","22K · 24 g",24,"k22"],
  ["Everyday Jhumka Earrings","gold","22K · 6.8 g",6.8,"k22"],["Gold Ring","gold","22K · 4.2 g",4.2,"k22"],
  ["Silver Payal Pair","silver","Silver · 45 g",45,"silver"],["Silver Pooja Thali","silver","Silver · 120 g",120,"silver"],
  ["Steel Dinner Set","bartan","51 pieces",0,null],["Brass Pooja Set","bartan","7 pieces",0,null]];
 const prodPrice=p=>p[4]&&r[p[4]]?inr(Math.round(p[3]*r[p[4]])):"Price on enquiry";
 $("#app").innerHTML=topbar()+`
 <main>
 <section class="hero"><div class="wrap">
 <div><p class="eyebrow">Gold · Silver · Bartan — Ladniya</p>
 <h1><span class="line"><span>Jewellery your</span></span><span class="line"><span>family will <em class="accent">trust</em></span></span><span class="line"><span><em class="accent">for generations</em></span></span></h1>
 <p class="lead">Hallmarked gold and silver jewellery, daily-use and wedding utensils, old-gold exchange guidance, girvi and gold savings scheme — all under one roof at Jaynagar Road.</p>
 <div class="hero-actions"><a class="btn gold hero-wa" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I want to enquire about jewellery at Kanhaiya Jewellers.")}">${waIcon()}WhatsApp Enquiry</a>
 <a class="btn hero-outline" href="#collections">View Collections</a>${myAccountLink("btn hero-outline")}</div>
 <div class="stats">${[["girvi","22K","Hallmarked Gold"],["shield","GST","Transparent Billing"],["utensils","Silver","&amp; Bartan"],["ledger","Khata","Private Link"]].map(s=>`<div class="stat">${icon(s[0])}<div><b>${s[1]}</b><span>${s[2]}</span></div></div>`).join("")}</div></div>
 <div class="arch-wrap"><div class="arch"><picture><source srcset="assets/hero-bridal.webp?v=20261230a" type="image/webp"><img src="assets/hero-bridal.jpg?v=20261230a" alt="Bridal gold necklace set with jhumka earrings, bangles and ring at Kanhaiya Jewellers" fetchpriority="high"></picture></div>
 <div class="float-card rate"><div class="fc-label">Today's Gold Rate · 22K</div><div class="fc-value">${inr(r.k22)}/g</div></div>
 <div class="float-card bis"><div class="fc-value">BIS Hallmark</div><div class="fc-label">HUID on every piece ✓</div></div></div>
 </div></section>

 <section class="section"><div class="wrap">
 <div class="collage">
  ${[["Bridal","Bridal Necklace Sets",0],["Festive","Festive Gold Bangles",1],["Everyday","Everyday Jhumka Earrings",4]].map(x=>`<figure><div class="ph ${art[x[2]][0]}">${art[x[2]][1]}</div><figcaption><span>${x[0]}</span>${x[1]}</figcaption></figure>`).join("")}
 </div></div></section>

 <section class="section" id="rates" style="padding-top:10px"><div class="wrap">
 <div class="section-head" data-reveal><p class="eyebrow">Transparent pricing</p><h2>Today's gold &amp; silver rate</h2><p>Indicative rates, updated ${esc(r.updated)}${r.source?" · Source: "+esc(r.source):""}. Rates are without GST and making charges. Collection prices below are calculated from this rate. Making charges and GST are shown clearly on the bill.</p></div>
 <div class="rate-grid">
  ${[["24K Gold",r.k24,0],["22K Gold",r.k22,1],["18K Gold",r.k18,0],["Silver",r.silver,0]].map(x=>`<div class="rate-card ${x[2]?"featured":""}"><div class="metal">${x[0]}${x[2]?' · Most billed':""}</div><div class="rate num">${x[1]?inr(x[1]):"Ask at shop"}</div><p>per gram</p></div>`).join("")}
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
 <ul class="checklist"><li>Start with a small monthly amount</li><li>Every instalment recorded in your khata</li><li>Private link to see paid months anytime</li><li>WhatsApp reminder on request before due date</li></ul>
 <a class="btn gold" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I want to join the gold savings scheme.")}">Join on WhatsApp</a></div>
 <div class="calc-box"><h3 style="margin-top:0">Scheme Calculator</h3>
 <div class="field"><label>Monthly Amount (₹)</label><input id="schemeAmt" type="number" value="5000" min="500" step="500"></div>
 <div class="field" style="margin-top:12px"><label>Months</label><input id="schemeMonths" type="number" value="12" min="6" max="36"></div>
 <p class="out" style="margin:16px 0 0">Total saved: <b id="schemeTotal">${inr(60000)}</b><br><span class="muted">At today's 22K rate, approx. <span id="schemeGrams">${r.k22? (60000/r.k22).toFixed(2):"—"}</span> g gold.</span></p></div>
 </div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap"><div class="link-band">
 <div><p class="eyebrow">New · Your private account link</p><h2>Your full account with us, <em class="accent">one private link</em></h2><p>No app to download, no password to remember. When we send your bill on WhatsApp, it carries your own private link.</p>
 <ol class="steps"><li>Bill at the shop — your private link is created with your first bill.</li><li>Link on WhatsApp — no app, no password, just tap your link.</li><li>See everything — balance, purchases, payments, girvi and scheme.</li></ol>
 <span class="url-pill">${esc(location.host)}/#/c/your-private-code</span>
 <a class="btn navy" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, please send my account link.")}">Get My Link on WhatsApp</a></div>
 <div class="phone"><div class="phone-bar"></div><div class="mini-acct"><div class="hi">Namaste,</div><h3>Your Account</h3>
 <div class="balance"><small>Your balance (udhaar)</small><div class="amt">On your link</div><p>Balance, due date and payments — always updated.</p></div>
 <div class="mini"><span>Purchases</span><strong>Bill-wise</strong></div>
 <div class="mini"><span>Payments</span><strong style="color:var(--green)">Recorded</strong></div>
 <div class="mini" style="border:0"><span>Gold Scheme · Girvi</span><strong>On link</strong></div></div></div>
 </div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap"><div class="reliability">
 <div class="sticky"><p class="eyebrow">Why families trust us</p><h2>Trust earned at <em class="accent">every visit</em></h2><p>At ${esc(SHOP.name)}, every family is served personally — honest weight, clear rate and a proper bill, whether you buy a small bartan or a full bridal set.</p><a class="btn navy" href="#visit">Visit the Showroom</a></div>
 <div>
 ${[["shield","BIS hallmarked purity","Eligible gold jewellery is sold with BIS hallmark and HUID guidance, so the purity you pay for is the purity you take home."],
    ["billing","Transparent billing at today's rate","Weight, rate, making charge and GST are shown clearly on every tax invoice. No hidden charges, nothing added quietly."],
    ["swap","Fair value for old gold","Bring your old gold for exchange — weight and rate are calculated in front of you before you decide."],
    ["scheme","Girvi and gold scheme you can trust","Keep your jewellery safe with girvi, or save month by month in the gold scheme — every entry is written and accounted for."],
    ["users","Jewellery and bartan under one roof","Wedding jewellery, daily-use gold and silver, and household bartan — one trusted shop for the whole family's needs, served personally by the owner."]]
   .map(x=>`<div class="rel-row"><div class="tile">${icon(x[0])}</div><div><h3>${x[1]}</h3><p>${x[2]}</p></div></div>`).join("")}
 </div></div></div></section>

 <section class="section" id="visit" style="padding-top:10px"><div class="wrap">
 <div class="section-head" data-reveal><p class="eyebrow">Visit the showroom</p><h2>Plan your <em class="accent">visit</em></h2><p>Walk-ins are welcome. Find us on Jaynagar Road, Ladniya — call or WhatsApp before you come and we will keep designs ready for you.</p></div>
 <div class="visit-grid">
 <div class="map-box"><iframe title="Map — ${esc(SHOP.name)}, Jaynagar Road, Ladniya" src="https://www.google.com/maps?q=${encodeURIComponent(SHOP.name+", Jaynagar Road, Ladniya, Madhubani, Bihar 847232")}&output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>
 <div class="card"><h3>Showroom</h3>
 <p class="muted" style="line-height:1.7;margin:8px 0"><strong style="color:var(--ink)">${esc(SHOP.name)}</strong><br>${esc(SHOP.address)} — 847232<br>Owner: ${esc(SHOP.owner)}<br>Timing: ${esc(SHOP.timing)}<br>WhatsApp: <strong style="color:var(--ink)">${SHOP.whatsapp}</strong> · Mobile: <strong style="color:var(--ink)">${SHOP.mobile2}</strong></p>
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
 const calcScheme=()=>{const a=Number($("#schemeAmt").value)||0,m=Number($("#schemeMonths").value)||0;
  $("#schemeTotal").textContent=inr(a*m);
  $("#schemeGrams").textContent=r.k22?(a*m/r.k22).toFixed(2):"—"};
 $("#schemeAmt").oninput=calcScheme;$("#schemeMonths").oninput=calcScheme;
}

function customerPage(c,balance,totalPurchases,totalPaid,inv,pays,girvi,schemes){
 const pct=totalPurchases?Math.min(100,Math.round(totalPaid/totalPurchases*100)):100;
 const tl=[...inv.map(i=>({d:i.date,t:"Purchase · "+i.no,sub:i.items,a:-i.total,cls:"buy",mark:"↓"})),
           ...pays.map(x=>({d:x.date,t:"Payment · "+(x.mode||"-"),sub:x.invoiceNo||"Khata payment",a:x.amount,cls:"pay",mark:"↑"}))]
          .sort((a,b)=>String(b.d).localeCompare(String(a.d))).slice(0,LIM.customerHistoryLimit);
 $("#app").innerHTML=`<div class="cust-screen"><div class="cust-top"><div class="cust-top-in"><span>Your private account link · No login needed</span><a class="btn gold small" href="#/">Shop Website</a></div></div>
 <main class="customer-wrap">
 <div class="cust-head">${brandBlock()}<h1>Namaste, ${esc(c.name)}</h1>
 <p>Your account with ${esc(SHOP.name)} — purchases, payments, girvi and scheme, always up to date.</p></div>
 <div class="cust-url"><span>${esc(location.host)}/#/c/…</span><button class="btn small" id="copyCustUrl">Copy Link</button></div>
 <div class="balance-card"><small>Your balance (udhaar)</small><div class="amt num">${inr(balance)}</div>
 <p>Paid ${inr(totalPaid)} of ${inr(totalPurchases)} total purchases.</p>
 <div class="progress"><i style="width:${pct}%"></i></div>
 <div class="bar-labels"><span>${pct}% paid</span><span>Balance ${inr(balance)}</span></div></div>
 <div class="card cust-sec"><h2>Purchases &amp; payments</h2>
 ${tl.map(x=>`<div class="tl-row"><div class="tl-dot ${x.cls}">${x.mark}</div><div class="grow"><b>${esc(x.t)}</b><span>${esc(x.d)} · ${esc(x.sub)}</span></div><div class="amt num" style="color:${x.a>0?"var(--green)":"var(--ink)"}">${x.a>0?"− ":""}${inr(Math.abs(x.a))}</div></div>`).join("")||'<p class="muted">No purchases or payments yet.</p>'}</div>
 <div class="cust-grid">
 <div class="card cust-sec"><h2>Girvi (gold loan)</h2>${girvi.length?girvi.map(g=>`<div class="tl-row"><div class="grow"><b>${esc(g.item)}</b><span>Due ${esc(g.due||"-")} · ${esc(g.status)}</span></div><div class="amt num">${inr(g.loan)}</div></div>`).join(""):'<p class="muted">No girvi loan.</p>'}</div>
 <div class="card cust-sec"><h2>Gold scheme</h2>${schemes.length?schemes.map(g=>`<div class="tl-row"><div class="grow"><b>${inr(g.monthly)}/month</b><span>${g.paidMonths}/${g.totalMonths} paid · Next ${esc(g.nextDue||"-")}</span></div><span class="badge ok">${esc(g.status)}</span></div>`).join(""):'<p class="muted">No gold scheme yet.</p>'}</div>
 </div>
 <div class="cust-actions"><a class="btn whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I am "+c.name+". I want to ask about my account balance.")}">WhatsApp the Shop</a>
 <a class="btn navy" href="tel:+91${SHOP.whatsapp}">Call the Shop</a></div>
 <p class="muted small" style="text-align:center;margin-top:16px">This private link is only for you — please do not share it with anyone. It works without any password, and the shop can reset it anytime if your phone is lost.</p>
 </main></div>`+footer();
 enhanceTables();
 const cp=$("#copyCustUrl");if(cp)cp.onclick=async()=>{await navigator.clipboard.writeText(location.href);toast("Account link copied")};
}
function renderCustomer(tokenValue){
 if(LIVE){renderCustomerLive(tokenValue);return}
 const c=db.customers.find(x=>x.token===tokenValue);
 if(!c){$("#app").innerHTML=topbar()+`<main class="customer-wrap"><div class="notice error">This account link is not valid. Please ask the shop for a new link.</div></main>`+footer();return}
 const invAll=db.invoices.filter(i=>i.customerId===c.id&&!i.deleted);
 const paysAll=db.payments.filter(x=>x.customerId===c.id);
 customerPage(c,customerBalance(c.id),invAll.reduce((a,i)=>a+i.total,0),paysAll.reduce((a,x)=>a+x.amount,0),
  [...invAll].reverse().slice(0,LIM.customerHistoryLimit).map(i=>({no:i.no,date:i.date,items:i.items.map(x=>x.description).join(", "),total:i.total})),
  [...paysAll].reverse().slice(0,LIM.customerHistoryLimit),
  db.girvi.filter(g=>g.customerId===c.id&&!g.deleted),
  db.schemes.filter(g=>g.customerId===c.id&&!g.deleted));
}
async function renderCustomerLive(tokenValue){
 $("#app").innerHTML=topbar()+`<main class="customer-wrap"><div class="notice">Loading your account…</div></main>`+footer();
 let data;
 try{data=await window.KJ_API.customerAccount(tokenValue)}
 catch(e){$("#app").innerHTML=topbar()+`<main class="customer-wrap"><div class="notice error">This account link is not valid. Please ask the shop for a new link.</div></main>`+footer();return}
 customerPage(data.customer,data.balance,data.totalPurchases,data.totalPaid,
  (data.invoices||[]).map(i=>({no:i.invoice_no,date:String(i.created_at).slice(0,10),items:(i.items||[]).map(x=>x.description).join(", "),total:i.grand_total})),
  (data.payments||[]).map(x=>({date:String(x.created_at).slice(0,10),mode:x.mode,amount:x.amount})),
  (data.girvi||[]).map(g=>({item:g.item_description,loan:g.loan_amount,due:g.due_date,status:g.status})),
  (data.schemes||[]).map(g=>({monthly:g.monthly_amount,paidMonths:g.months_paid,totalMonths:g.months_total,nextDue:g.next_due_date,status:g.status})));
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
   session={name:prof.full_name,role:prof.role};notice="Password updated successfully.";noticeKind="success";
   await loadAdminData();audit("login","admin",session.role);renderAdmin();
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
  const email=String(f.get("email")||"").trim();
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
 $("#app").innerHTML=`<main class="login-wrap"><form class="login" id="forgotForm">${loginHead("Forgot password","Enter the shop login email. We will send a link to set a new password.")}
 ${notice?`<div class="notice ${noticeKind}">${esc(notice)}</div>`:""}
 <div class="field"><label>Email</label><div class="input-wrap"><span class="input-ic">${icon("mail")}</span><input name="email" type="email" required autocomplete="email" value="${esc(prefill||"")}" placeholder="Enter shop email"></div></div>
 <div class="actions"><button class="btn gold login-btn">Send Reset Link</button></div><a class="login-back" href="#/admin" id="backLogin">← Back to Login</a><div class="hidden"></div></form></main>`;
 bindForgotForm();
}
const TABS=[["dashboard","Dashboard"],["billing","Billing"],["stock","Stock & Tags"],["customers","Customers / Khata"],["alerts","Alerts & WhatsApp"],["girvi","Girvi"],["scheme","Gold Scheme"],["karigar","Karigar"],["orders","Orders / Repair"],["reports","Reports"],["portfolio","Portfolio Manager"],["settings","Settings"]];
function renderAdmin(){
 if(LIVE&&!session&&window.KJ_API.session()&&!adminLoading){
  adminLoading=true;$("#app").innerHTML=`<main class="login-wrap"><div class="notice">Loading…</div></main>`;
  (async()=>{try{await window.KJ_API.refreshIfNeeded();const prof=await window.KJ_API.myProfile();
   if(!prof)throw new Error("This login has no shop profile. Ask the owner to add your role.");
   session={name:prof.full_name,role:prof.role};await loadAdminData()}
   catch(e){await window.KJ_API.signOut();notice=e.message;noticeKind="error"}
   adminLoading=false;renderAdmin()})();
  return;
 }
 if(!session){
  $("#app").innerHTML=`<main class="login-wrap"><form class="login" id="loginForm">${loginHead("Welcome back","Login to manage billing, stock, khata, girvi and your public store portfolio.")}
  ${notice?`<div class="notice ${noticeKind}">${esc(notice)}</div>`:""}
  <div class="field"><label>${LIVE?"Mobile / Email":"User ID"}</label><div class="input-wrap"><span class="input-ic">${icon("mail")}</span><input name="user" required autocomplete="username" placeholder="${LIVE?"Enter shop email":"Enter user ID"}" ${LIVE?'type="email"':""}></div></div>
  <div class="field"><label>Password</label><div class="input-wrap pass-wrap"><span class="input-ic">${icon("lock")}</span><input name="pass" type="password" required autocomplete="current-password" placeholder="Enter password">${eyeBtn()}</div></div>
  ${LIVE?`<div class="forgot-row"><a href="#/admin" id="forgotLink">Forgot password?</a></div>`:""}
  <div class="actions"><button class="btn gold login-btn">Login to Admin Panel</button></div>
  <a class="login-back" href="#/">← Back to Store Website</a>
  <p class="login-secure">${icon("shield")} Secure shop login · Only owner &amp; staff</p></form></main>`;
  bindEyes($("#loginForm"));const fl=$("#forgotLink");if(fl)fl.onclick=e=>{e.preventDefault();notice="";noticeKind="error";
   renderForgot(String(($("#loginForm [name=user]")||{}).value||"").trim())};
  $("#loginForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
   if(LIVE){try{await window.KJ_API.signIn(String(f.get("user")).trim(),f.get("pass"));
     const prof=await window.KJ_API.myProfile();
     if(!prof){await window.KJ_API.signOut();throw new Error("This login has no shop profile. Ask the owner to add your role.")}
     session={name:prof.full_name,role:prof.role};notice="";await loadAdminData();audit("login","admin",session.role);renderAdmin()}
    catch(err){notice=err.message||"Login failed.";noticeKind="error";renderAdmin()}return}
   if(f.get("pass")!=="demo123"||!["owner","staff"].includes(f.get("user"))){notice="Wrong user ID or password.";renderAdmin();return}
   session={name:f.get("user")==="owner"?SHOP.owner:"Shop Staff",role:f.get("user")};sessionStorage.setItem("kj_session",JSON.stringify(session));notice="";audit("login","admin",session.role);renderAdmin()};
  return;
 }
 const views={dashboard:viewDashboard,billing:viewBilling,stock:viewStock,customers:viewCustomers,girvi:()=>viewSimple("girvi"),scheme:()=>viewSimple("scheme"),karigar:()=>viewSimple("karigar"),orders:()=>viewSimple("orders"),alerts:viewAlerts,reports:viewReports,portfolio:viewPortfolio,settings:viewSettings};
 $("#app").innerHTML=`<div class="mobile-tabs">${TABS.map(t=>`<button data-tab="${t[0]}" class="${adminTab===t[0]?"active":""}">${t[1]}</button>`).join("")}<button id="logoutM">Logout</button></div>
 <div class="admin-shell"><aside class="sidebar">${brandBlock()}
 <nav>${TABS.map(t=>`<button data-tab="${t[0]}" class="${adminTab===t[0]?"active":""}"><span class="ic">${icon(t[0])}</span>${t[1]}</button>`).join("")}</nav>
 <div class="side-rate"><small>Today's Gold Rate · 22K</small>
 <div class="r num">${db.rates.k22?inr(db.rates.k22)+" / g":"Not set"}</div><p>Silver ${db.rates.silver?inr(db.rates.silver)+" / g":"—"} · ${esc(db.rates.updated)}</p>
 <button class="btn gold small" onclick="location.hash='#/'">View Store Website</button>
 <button class="btn small" id="logout">Logout</button>
 <div class="muted" style="font-size:12.5px;margin-top:8px;text-align:center">${esc(session.name)} · ${esc(session.role)}</div></div></aside>
 <main class="main">${notice?`<div class="notice ${notice.startsWith("Error")?"error":"success"}">${esc(notice)}</div>`:""}<div id="adminView"></div></main></div>`;
 $$("[data-tab]").forEach(b=>b.onclick=()=>{adminTab=b.dataset.tab;notice="";renderAdmin()});
 const mt=document.querySelector(".mobile-tabs");if(mt&&window.innerWidth<=860){const act=mt.querySelector("button.active");if(act)mt.scrollLeft=Math.max(0,act.offsetLeft-(mt.clientWidth-act.clientWidth)/2)}
 const doLogout=async()=>{if(LIVE)await window.KJ_API.signOut();session=null;adminLoaded=false;notice="";noticeKind="error";sessionStorage.removeItem("kj_session");renderAdmin()};
 $("#logout").onclick=doLogout;const lm=$("#logoutM");if(lm)lm.onclick=doLogout;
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
 const days=[...Array(7)].map((_,k)=>{const d=new Date();d.setDate(d.getDate()-(6-k));const key=d.toISOString().slice(0,10);
   return {label:d.toLocaleDateString("en-IN",{weekday:"short"}),amt:db.invoices.filter(i=>i.date===key&&!i.deleted).reduce((a,i)=>a+i.total,0),today:k===6}});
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
 <div class="rel-strip">${[["bolt","Offline billing","Bill continues without internet, syncs later. Queue: "+db.offlineQueue.length],["cloud","Backup download","Compressed backup anytime from Reports."],["check","Mistake check","Weight, HSN & payment verified before billing."],["phone","Phone + computer","Same shop data on every device."],["users","Easy for staff","New staff learns billing in ~10 minutes."]].map(x=>`<div class="item">${icon(x[0])}<b>${x[1]}</b><span>${x[2]}</span></div>`).join("")}</div>
 <div class="dash-cols"><div class="card"><h3 style="margin-top:0">Sales — last 7 days</h3><p class="muted small">Daily billed amount (latest ${LIM.pageSize} bills loaded)</p>
 <div class="bar-chart">${days.map(d=>`<div class="bar-col"><b class="num">${d.amt?inr(d.amt):""}</b><div class="bar ${d.today?"today":""}" style="height:${Math.max(4,Math.round(d.amt/maxAmt*110))}px"></div><span>${d.label}</span></div>`).join("")}</div></div>
 <div class="card"><h3 style="margin-top:0">Today's rates</h3>
 ${[["Gold 24K",db.rates.k24],["Gold 22K",db.rates.k22],["Gold 18K",db.rates.k18],["Silver",db.rates.silver]].map(x=>`<div class="rate-row"><span>${x[0]}</span><b class="num">${x[1]?inr(x[1])+" / g":"Not set"}</b></div>`).join("")}
 <div class="actions"><button class="btn gold" onclick="document.querySelector('[data-tab=settings]').click()">Update rates</button></div></div></div>
 <h3>Recent bills</h3>${invoiceTable(db.invoices.filter(i=>!i.deleted).slice(-8).reverse())}`;
 bindInvoiceActions();
}
function invoiceTable(list){
 return `<div class="table-wrap"><table><tr><th>Bill No</th><th>Date</th><th>Customer</th><th>Total</th><th>Paid</th><th>Balance</th><th>Action</th></tr>
 ${list.map(i=>`<tr><td>${esc(i.no)}</td><td>${esc(i.date)}</td><td>${esc(i.customerName)}</td><td>${inr(i.total)}</td><td>${inr(i.paid)}</td><td>${inr(Math.max(0,i.total-i.paid))}</td>
 <td><button class="btn small" data-print="${i.id}">Print A4</button> <button class="btn small whatsapp" data-wa="${i.id}">WhatsApp</button></td></tr>`).join("")||'<tr><td colspan="7">No bills yet.</td></tr>'}</table></div>`;
}
function bindInvoiceActions(root=document){
 $$("[data-print]",root).forEach(b=>b.onclick=()=>printInvoice(db.invoices.find(i=>i.id===b.dataset.print)));
 $$("[data-wa]",root).forEach(b=>b.onclick=()=>{const i=db.invoices.find(x=>x.id===b.dataset.wa);const c=db.customers.find(x=>x.id===i.customerId);
  const text=`Namaste ${i.customerName}, your bill ${i.no} at ${SHOP.name} is ${inr(i.total)}. Paid: ${inr(i.paid)}. Balance: ${inr(Math.max(0,i.total-i.paid))}.`+(c?`\nYour account link: ${customerLink(c)}`:"")+`\nThank you.`;
  window.open(waLink(i.phone||(c&&c.phone),text),"_blank")});
}
function printInvoice(i){
 if(!i)return;
 $("#print-area").innerHTML=`<div class="invoice"><div class="strip"></div><div class="invoice-body">
 <div class="invoice-head"><div style="display:flex;gap:14px;align-items:center">${logo()}<div><h1>${esc(SHOP.name)}</h1>
 <div class="muted">${esc(SHOP.address)}<br>GSTIN: ${SHOP.gstin} · Mob: ${SHOP.whatsapp}, ${SHOP.mobile2}</div></div></div>
 <div class="tax-badge">TAX INVOICE</div></div>
 <div class="bill-boxes"><div class="bill-box"><strong>Bill To</strong><br>${esc(i.customerName)}<br>${esc(i.address||"")}${i.phone?"<br>Mob: "+esc(i.phone):""}</div>
 <div class="bill-box"><strong>Invoice No:</strong> ${esc(i.no)}<br><strong>Date:</strong> ${esc(i.date)}<br><strong>Payment:</strong> ${esc(i.paymentMode||"")}</div></div>
 <table><tr><th>No.</th><th>Description of Goods</th><th>HSN Code</th><th>Qty</th><th>Rate</th><th>Amount</th></tr>
 ${i.items.map((x,idx)=>`<tr><td>${idx+1}</td><td>${esc(x.description)}${x.weight?`<br><small>Weight: ${x.weight} g ${esc(x.purity||"")}</small>`:""}${x.making?`<br><small>Making charges: ${inr(x.making)}</small>`:""}</td><td>${esc(x.hsn)}</td><td>${x.qty}</td><td>${inr(x.rate)}</td><td>${inr(x.amount)}</td></tr>`).join("")}
 </table>
 <div style="display:flex;justify-content:space-between;gap:30px;margin-top:16px;align-items:flex-start">
 <div style="flex:1"><div class="words"><strong>Amount in Words:</strong><br>${esc(amountWords(i.total))}</div>
 <p>Payment Mode: ${esc(i.paymentMode||"")}<br>Paid: ${inr(i.paid)} &nbsp; Balance: ${inr(Math.max(0,i.total-i.paid))}</p></div>
 <table class="totals"><tr><td>TOTAL</td><td>${inr(i.taxable)}</td></tr><tr><td>CGST</td><td>${inr(i.cgst)}</td></tr><tr><td>SGST</td><td>${inr(i.sgst)}</td></tr><tr><td>Round Off</td><td>${inr(i.round)}</td></tr><tr class="grand-row"><td>G. TOTAL</td><td>${inr(i.total)}</td></tr></table></div>
 <div style="display:flex;justify-content:space-between;gap:30px;margin-top:26px"><div class="muted" style="font-size:12.5px">Terms: Goods once sold will be exchanged as per shop policy.<br>Please check weight and purity at delivery.</div>
 <div class="sign" style="margin-top:0">Auth. Signature<br><br>For ${esc(SHOP.name)}</div></div>
 <div class="thank-you">Thank you for shopping with us</div>
 </div></div>`;
 window.print();
}

async function pushInvoice(payload){
 const api=window.KJ_API,inv=payload.invoice;let custId=inv.customerId;
 if(payload.newCustomer){
  const row=await api.insert("customers",{name:payload.newCustomer.name,phone:payload.newCustomer.phone||null,address:payload.newCustomer.address||null});
  custId=row.id;
 }
 const saved=await api.insert("invoices",{invoice_no:inv.no,customer_id:custId,customer_name:inv.customerName,
  customer_phone:inv.phone||null,customer_address:inv.address||null,taxable_amount:inv.taxable,cgst_amount:inv.cgst,
  sgst_amount:inv.sgst,round_off:inv.round,grand_total:inv.total,amount_paid:inv.paid,payment_mode:inv.paymentMode,
  status:"issued",client_offline_id:inv.offlineId,created_by:api.session()&&api.session().user?api.session().user.id:null});
 for(const r of inv.items){
  await api.insert("invoice_items",{invoice_id:saved.id,stock_item_id:r.stockId||null,description:r.description,
   hsn:r.hsn,qty:r.qty,rate:r.rate,weight_grams:r.weight?Number(r.weight):null,purity:r.purity||null,
   gst_percent:r.gst,amount:r.amount});
  if(r.stockId){const st=db.stock.find(x=>x.id===r.stockId);if(st)await api.update("stock_items",r.stockId,{qty:st.qty})}
 }
 if(inv.paid>0)await api.insert("payments",{customer_id:custId,invoice_id:saved.id,amount:inv.paid,mode:inv.paymentMode,
  note:"Paid at billing",created_by:api.session()&&api.session().user?api.session().user.id:null});
 return saved;
}
const newBillRow=()=>({stockId:"",stockPrice:0,category:"gold",description:"",hsn:"7113",qty:1,rate:db.rates.k22||0,gst:3,weight:"",purity:"22K",making:0});
let billRows=[newBillRow()];
function viewBilling(){
 const cust=db.customers.filter(c=>!c.deleted), stock=db.stock.filter(s=>!s.deleted&&s.qty>0);
 const rateFor=(cat,purity)=>cat==="silver"?(db.rates.silver||0):cat==="gold"?(purity==="18K"?db.rates.k18:purity==="24K"?db.rates.k24:db.rates.k22)||0:0;
 const isMetal=r=>r.category==="gold"||r.category==="silver";
 const productValue=r=>r.stockPrice>0?(Number(r.qty)||0)*r.stockPrice:isMetal(r)?(Number(r.qty)||0)*(Number(r.weight)||0)*(Number(r.rate)||0):(Number(r.qty)||0)*(Number(r.rate)||0);
 const itemAmount=r=>productValue(r)+(Number(r.making)||0);
 $("#adminView").innerHTML=head("New Jewellery Bill","Customer, product and payment in one clean flow — GST calculates automatically at today's live rate.","New Bill")+`
 <form id="billForm"><div class="billing-grid"><div class="bill-main">
 <section class="card bill-section"><div class="bill-sec-head"><span class="bill-step">1</span><div><h3>Customer details</h3><p>Select an existing customer, or enter name and mobile.</p></div></div>
 <div class="form bill-form">
 <div class="field span2"><label>Existing Customer</label><select id="billCustomer"><option value="">New / walk-in customer</option>${cust.map(c=>`<option value="${c.id}">${esc(c.name)} — ${esc(c.phone||"")}</option>`).join("")}</select></div>
 <div class="field"><label>Customer Name *</label><input id="billName" required placeholder="Customer name" autocomplete="name"></div>
 <div class="field"><label>Mobile Number</label><input id="billPhone" inputmode="tel" placeholder="Mobile number" autocomplete="tel"></div>
 </div>
 <details class="bill-expand"><summary>Address <span>Optional</span></summary><div class="field" style="margin:10px 0 2px"><label>Address</label><input id="billAddress" placeholder="Village / town"></div></details>
 </section>
 <section class="card bill-section"><div class="bill-sec-head"><span class="bill-step">2</span><div><h3>Add product</h3><p>Amount calculates from weight and today's live rate.</p></div></div>
 <div id="billRows"></div>
 <button type="button" class="btn bill-add-item" id="addRow">+ Add Item</button>
 <label class="bill-offline"><input type="checkbox" id="simulateOffline"> Simulate offline (test sync queue)</label>
 </section>
 <section class="card bill-section"><div class="bill-sec-head"><span class="bill-step">3</span><div><h3>Additional adjustments</h3><p>Open only when needed.</p></div></div>
 <details class="bill-expand" id="oldGoldBox"><summary>Old gold exchange <span>Optional</span><b id="oldGoldVal"></b></summary>
 <div class="form bill-form" style="margin-top:12px">
 <div class="field"><label>Old Gold Weight (g)</label><input id="oldWeight" type="number" min="0" step="0.001" value="0"></div>
 <div class="field"><label>Exchange Rate (₹/g)</label><input id="oldRate" type="number" min="0" step="0.01" value="${db.rates.k22||0}"></div></div>
 <p class="muted small" style="margin:0">Exchange appears as a separate line on the bill.</p></details>
 <details class="bill-expand" id="discountBox"><summary>Discount <span>Optional</span><b id="discountVal"></b></summary>
 <div class="form bill-form" style="margin-top:12px">
 <div class="field"><label>Discount Amount (₹)</label><input id="billDiscount" type="number" min="0" step="0.01" value="0"></div></div>
 <p class="muted small" style="margin:0">GST recalculates automatically after discount.</p></details>
 <div class="bill-gst-note"><span>GST calculation</span><b>Automatic</b></div>
 </section>
 </div><aside class="bill-side">
 <div class="invoice-preview bill-summary-card" id="billSummary"></div>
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
 <div class="actions bill-actions"><button class="btn gold bill-save">Save Bill</button>
 <div class="bill-actions-row"><button type="button" class="btn navy" id="previewBill">Preview Invoice</button>
 <button type="button" class="btn whatsapp" id="waBill">WhatsApp Bill</button></div></div>
 <div class="check-box bill-check" id="mistakeCheck"></div>
 <div class="bill-link-row"><span id="custLinkUrl">${esc(location.host)}/#/c/…</span><button type="button" class="btn small" id="copyCustLink">Copy Link</button></div>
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
  rowsEl.innerHTML=billRows.map((r,idx)=>`<div class="bill-item">
  <div class="bill-item-head"><strong>Item ${idx+1}</strong><span class="bill-item-amount" id="itemAmount${idx}">${inr(itemAmount(r))}</span>
  ${billRows.length>1?`<button type="button" class="btn small danger" data-delrow="${idx}">Remove</button>`:""}</div>
  <div class="field" style="margin-bottom:10px"><label>From Stock (optional)</label><select data-r="${idx}" data-k="stockId"><option value="">Manual item</option>${stock.map(s=>`<option value="${s.id}" ${r.stockId===s.id?"selected":""}>${esc(s.name)} (${s.qty} left)</option>`).join("")}</select></div>
  <div class="form bill-form bill-item-form">
  <div class="field"><label>Product Category</label><select data-r="${idx}" data-k="category">
   ${[["gold","Gold Jewellery"],["silver","Silver"],["bartan","Bartan"],["other","Other"]].map(c=>`<option value="${c[0]}" ${r.category===c[0]?"selected":""}>${c[1]}</option>`).join("")}</select></div>
  <div class="field span2"><label>Product Name *</label><input data-r="${idx}" data-k="description" value="${esc(r.description)}" required placeholder="e.g. Gold necklace"></div>
  <div class="field"><label>Quantity *</label><input data-r="${idx}" data-k="qty" type="number" step="0.001" min="0" value="${r.qty}"></div>
  ${isMetal(r)?`<div class="field"><label>Weight (grams) *</label><input data-r="${idx}" data-k="weight" type="number" step="0.001" min="0" value="${esc(r.weight)}" placeholder="0.000"></div>
  <div class="field"><label>Purity</label><select data-r="${idx}" data-k="purity">${purityOptions(r).map(p=>`<option ${r.purity===p?"selected":""}>${p}</option>`).join("")}</select></div>
  <div class="field"><label>${r.category==="gold"?"Gold":"Silver"} Rate / gram (₹) *</label><input data-r="${idx}" data-k="rate" type="number" step="0.01" min="0" value="${r.rate}"></div>`
  :`<div class="field"><label>Price / piece (₹) *</label><input data-r="${idx}" data-k="rate" type="number" step="0.01" min="0" value="${r.rate}"></div>`}
  <div class="field"><label>Making Charges (₹)</label><input data-r="${idx}" data-k="making" type="number" step="0.01" min="0" value="${r.making||0}"></div>
  </div>
  <div class="bill-item-foot">
  <label>HSN <input data-r="${idx}" data-k="hsn" value="${esc(r.hsn)}" required></label>
  <label>GST <select data-r="${idx}" data-k="gst">${[0,3,5,12,18,28].map(g=>`<option ${Number(r.gst)===g?"selected":""}>${g}</option>`).join("")}</select>%</label>
  <span id="itemBreak${idx}">${breakText(r)}</span></div>
  </div>`).join("");
  $$("[data-r]",rowsEl).forEach(inp=>inp.oninput=inp.onchange=()=>{
   const r=billRows[+inp.dataset.r],k=inp.dataset.k;
   if(k==="stockId"){
    r.stockId=inp.value;
    if(inp.value){const s=db.stock.find(x=>x.id===inp.value);
     const cat=s.category==="gold"?"gold":s.category==="silver"?"silver":s.category==="utensil"?"bartan":"other";
     Object.assign(r,{category:cat,description:s.name,hsn:s.hsn||"7113",gst:s.gst,weight:s.weight||"",purity:s.purity||(cat==="gold"?"22K":cat==="silver"?"925 Silver":""),rate:rateFor(cat,s.purity)||s.rate,stockPrice:Number(s.rate)||0,making:0});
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
   if(k==="purity"&&r.category==="gold"){r.rate=rateFor("gold",r.purity);drawRows();return}
   if(["weight","rate","making"].includes(k))r.stockPrice=0;
   const amtEl=$("#itemAmount"+inp.dataset.r),brEl=$("#itemBreak"+inp.dataset.r);
   if(amtEl)amtEl.textContent=inr(itemAmount(r));
   if(brEl)brEl.textContent=breakText(r);
   summary();
  });
  $$("[data-delrow]",rowsEl).forEach(b=>b.onclick=()=>{billRows.splice(+b.dataset.delrow,1);drawRows()});
  summary();
 }
 function breakText(r){
  const making=Number(r.making)||0;
  if(r.stockPrice>0)return `Stock price ${inr(productValue(r))}${making?` + making ${inr(making)}`:""}`;
  if(isMetal(r))return `${r.qty||0} × ${r.weight||0}g × ${inr(r.rate)} = ${inr(productValue(r))}${making?` + making ${inr(making)}`:""}`;
  return `${r.qty||0} × ${inr(r.rate)} = ${inr(productValue(r))}${making?` + making ${inr(making)}`:""}`;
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
  let productTotal=0,makingTotal=0,taxFull=0;
  const items=billRows.map(r=>{
   const product=productValue(r),making=Number(r.making)||0,amount=product+making;
   productTotal+=product;makingTotal+=making;taxFull+=amount*(Number(r.gst)||0)/100;
   return {stockId:r.stockId,category:r.category,description:r.description,hsn:r.hsn,qty:Number(r.qty),
    rate:Number(r.rate),gst:Number(r.gst),weight:isMetal(r)?Number(r.weight)||0:0,purity:r.purity||"",making,amount};
  });
  const subtotal=productTotal+makingTotal;
  const discount=Math.max(0,Number($("#billDiscount").value)||0);
  const taxFactor=subtotal>0?Math.max(0,subtotal-discount)/subtotal:0;
  const cgst=taxFull*taxFactor/2,sgst=taxFull*taxFactor/2;
  const ow=Number($("#oldWeight").value)||0,orate=Number($("#oldRate").value)||0,exchange=ow*orate;
  if(discount>0)items.push({stockId:"",category:"discount",description:"Discount",hsn:"7113",qty:1,rate:-discount,gst:0,weight:0,purity:"",making:0,amount:-discount});
  if(exchange>0)items.push({stockId:"",category:"exchange",description:"Old gold exchange",hsn:"7113",qty:ow,rate:-orate,gst:0,weight:ow,purity:"",making:0,amount:-exchange});
  const taxable=subtotal-discount-exchange;
  const raw=taxable+cgst+sgst,total=Math.round(raw);
  return {items,productTotal,makingTotal,subtotal,discount,exchange,taxable,cgst,sgst,gstTotal:cgst+sgst,round:total-raw,total};
 }
 function billErrors(c,paid){const errors=[];
  if(!$("#billName").value.trim())errors.push("Customer name is required.");
  const phone=$("#billPhone").value.trim().replace(/\D/g,"");
  if(phone&&!(phone.length>=10&&phone.length<=13))errors.push("Mobile number looks incomplete.");
  billRows.forEach((r,i)=>{
   if(!String(r.description).trim())errors.push(`Item ${i+1}: product name missing.`);
   if(!/^\d{4,8}$/.test(String(r.hsn)))errors.push(`Item ${i+1}: HSN must be 4-8 digits.`);
   if(!(Number(r.qty)>0))errors.push(`Item ${i+1}: quantity must be more than 0.`);
   if(!(Number(r.rate)>0)&&!(r.stockPrice>0))errors.push(`Item ${i+1}: rate must be more than 0.`);
   if(isMetal(r)&&!(Number(r.weight)>0))errors.push(`Item ${i+1}: weight (grams) is required for ${r.category}.`);
   if((Number(r.making)||0)<0)errors.push(`Item ${i+1}: making charges cannot be negative.`);
   if(r.stockId){const st=db.stock.find(x=>x.id===r.stockId);if(st&&Number(r.qty)>st.qty)errors.push(`Item ${i+1}: only ${st.qty} in stock.`)}
  });
  if(c.discount>c.subtotal)errors.push("Discount cannot be more than product + making total.");
  if(c.exchange>Math.max(0,c.subtotal-c.discount))errors.push("Old gold exchange cannot be more than the bill value.");
  if(paid<0||paid>c.total)errors.push("Paid amount cannot be more than total payable.");
  return errors}
 function summary(){const c=calc(),paid=paidNow();
  $("#billSummary").innerHTML=`<p class="eyebrow">${esc(SHOP.shortName)}</p><h3 style="margin:0 0 10px">Invoice summary</h3>
  <div class="tot-row"><span>Product total</span><b class="num">${inr(c.productTotal)}</b></div>
  <div class="tot-row"><span>Making charges</span><b class="num">${inr(c.makingTotal)}</b></div>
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
  $("#custLinkUrl").textContent=sel?customerLink(sel):location.host+"/#/c/… (created on save)";}
 function draftInvoice(){const c=calc(),paid=paidNow();
  return {no:"KJ-"+db.invoiceSeq,date:today(),customerName:$("#billName").value.trim()||"Customer",phone:$("#billPhone").value.trim(),
   address:$("#billAddress").value.trim(),items:c.items,taxable:c.taxable,cgst:c.cgst,sgst:c.sgst,round:c.round,total:c.total,paid,paymentMode:$("#billMode").value}}
 ["#payCash","#payUpi","#payCard","#billPaidInput","#oldWeight","#oldRate","#billDiscount","#billName","#billPhone"].forEach(sel=>$(sel).oninput=summary);
 $$("[data-paymode]").forEach(b=>b.onclick=()=>{payMode=b.dataset.paymode;
  $$("[data-paymode]").forEach(x=>x.classList.toggle("active",x===b));summary()});
 $("#billCustomer").onchange=e=>{const c=db.customers.find(x=>x.id===e.target.value);if(c){$("#billName").value=c.name;$("#billPhone").value=c.phone||"";$("#billAddress").value=c.address||""}summary()};
 $("#addRow").onclick=()=>{billRows.push(newBillRow());drawRows()};
 $("#previewBill").onclick=()=>printInvoice(draftInvoice());
 $("#waBill").onclick=()=>{const i=draftInvoice();window.open(waLink(i.phone,`Namaste ${i.customerName}, your bill at ${SHOP.name} is ${inr(i.total)}. Paid: ${inr(i.paid)}. Balance: ${inr(Math.max(0,i.total-i.paid))}. Thank you.`),"_blank")};
 $("#copyCustLink").onclick=async()=>{const sel=db.customers.find(x=>x.id===$("#billCustomer").value);
  if(!sel){toast("Select an existing customer, or save the bill first");return}
  await navigator.clipboard.writeText(customerLink(sel));toast("Customer link copied")};
 drawRows(); bindInvoiceActions();
 $("#billForm").onsubmit=e=>{e.preventDefault();const c=calc(),paid=paidNow();
  const errors=billErrors(c,paid);
  if(errors.length){notice="Error: "+errors.join(" ");renderAdmin();return}
  let custId=$("#billCustomer").value;
  const newCust=!custId?{id:uid("c"),name:$("#billName").value.trim(),phone:$("#billPhone").value.trim(),address:$("#billAddress").value.trim(),token:token(),deleted:false}:null;
  if(newCust){db.customers.push(newCust);custId=newCust.id}
  const inv={id:uid("inv"),no:"KJ-"+(db.invoiceSeq++),date:today(),customerId:custId,customerName:$("#billName").value.trim(),phone:$("#billPhone").value.trim(),address:$("#billAddress").value.trim(),
   items:c.items,taxable:c.taxable,cgst:c.cgst,sgst:c.sgst,round:c.round,total:c.total,paid,paymentMode:$("#billMode").value,status:"issued",deleted:false,offlineId:uid("off")};
  db.invoices.push(inv);
  if(paid>0)db.payments.push({id:uid("p"),customerId:custId,invoiceNo:inv.no,amount:paid,mode:inv.paymentMode,date:today(),note:"Paid at billing"});
  c.items.forEach(r=>{if(r.stockId){const s=db.stock.find(x=>x.id===r.stockId);if(s)s.qty=Math.max(0,s.qty-r.qty)}});
  const offline=$("#simulateOffline").checked||!navigator.onLine;
  billRows=[newBillRow()];
  if(LIVE){
   const payload={invoice:inv,newCustomer:newCust};
   if(offline){db.offlineQueue.push({type:"invoice",offlineId:inv.offlineId,payload,at:new Date().toISOString()});save();
    notice=`Bill ${inv.no} saved offline (${inr(inv.total)}). It will sync from Reports when internet returns.`;renderAdmin();return}
   notice="Saving bill…";renderAdmin();
   pushInvoice(payload).then(async()=>{audit("create","invoice",inv.no,"saved");
     await refreshAdmin(`Bill ${inv.no} saved (${inr(inv.total)}). Use Print A4 / WhatsApp from Recent Bills.`)})
    .catch(err=>{db.offlineQueue.push({type:"invoice",offlineId:inv.offlineId,payload,at:new Date().toISOString()});save();
     notice="Error: Bill could not reach the server ("+err.message+"). Saved in offline queue — sync from Reports.";renderAdmin()});
   return;
  }
  if(offline)db.offlineQueue.push({type:"invoice",id:inv.id,offlineId:inv.offlineId,at:new Date().toISOString()});
  audit("create","invoice",inv.no,offline?"saved offline, queued for sync":"saved");
  notice=`Bill ${inv.no} saved (${inr(inv.total)}). ${offline?"Offline: queued for sync.":""} Use Print A4 / WhatsApp from Recent Bills.`;save();renderAdmin()};
}
function viewStock(){
 const list=db.stock.slice(0,LIM.pageSize); // paginated in production; never full table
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
 <div class="field"><label>Rate (₹)</label><input name="rate" type="number" step="0.01" min="0" required></div>
 <div class="field"><label>GST %</label><input name="gst" type="number" step="0.01" value="3"></div></div>
 <div class="toolbar"><button class="btn gold">+ Add Item</button></div></form><p class="muted small">Showing latest ${LIM.pageSize} items.</p>
 <div class="toolbar"><input type="search" id="stockSearch" placeholder="Search stock..."></div>
 <div class="table-wrap"><table><tr><th>SKU</th><th>Item</th><th>Category</th><th>Purity / HUID</th><th>Weight</th><th>Qty</th><th>Rate</th><th>Status</th><th>Action</th></tr>
 ${list.map(s=>`<tr data-search="${esc((s.name+" "+s.sku+" "+s.category).toLowerCase())}"><td>${esc(s.sku||"-")}</td><td>${esc(s.name)}</td><td>${esc(s.category)}</td><td>${esc(s.purity||"-")} ${esc(s.huid||"")}</td><td>${s.weight||"-"}</td><td>${s.qty} ${s.qty<=2&&!s.deleted?'<span class="badge warn">Low</span>':""}</td><td>${inr(s.rate)}</td><td>${s.deleted?'<span class="badge bad">Deleted</span>':'<span class="badge ok">Active</span>'}</td>
 <td>${s.deleted?`<button class="btn small" data-restore="${s.id}">Restore</button>`:`<button class="btn small danger" data-softdel="${s.id}">Delete</button>`}</td></tr>`).join("")}</table></div>`;
 $("#stockForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  const item={id:uid("s"),...f,weight:Number(f.weight)||0,qty:Number(f.qty)||0,rate:Number(f.rate)||0,gst:Number(f.gst)||0,deleted:false};
  if(LIVE){try{await window.KJ_API.insert("stock_items",{sku:item.sku||null,name:item.name,category:item.category,purity:item.purity||null,huid:item.huid||null,hsn:item.hsn||"7113",weight_grams:item.weight||null,qty:item.qty,rate:item.rate,gst_percent:item.gst});
   audit("create","stock",item.name);await refreshAdmin("Stock item added.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  db.stock.push(item);audit("create","stock",item.name);notice="Stock item added.";save();renderAdmin()};
 $$("[data-softdel]").forEach(b=>b.onclick=async()=>{const s=db.stock.find(x=>x.id===b.dataset.softdel);
  if(LIVE){try{await window.KJ_API.softDelete("stock_items",s.id);audit("soft-delete","stock",s.name);await refreshAdmin("Item deleted. Restore is available.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  s.deleted=true;audit("soft-delete","stock",s.name);notice="Item deleted. Restore is available.";save();renderAdmin()});
 $$("[data-restore]").forEach(b=>b.onclick=async()=>{const s=db.stock.find(x=>x.id===b.dataset.restore);
  if(LIVE){try{await window.KJ_API.restore("stock_items",s.id);audit("restore","stock",s.name);await refreshAdmin("Item restored.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  s.deleted=false;audit("restore","stock",s.name);notice="Item restored.";save();renderAdmin()});
 $("#stockSearch").oninput=e=>{const q=e.target.value.toLowerCase();$$("[data-search]").forEach(r=>r.style.display=r.dataset.search.includes(q)?"":"none")};
}
function viewCustomers(){
 const list=db.customers.filter(c=>!c.deleted).slice(0,LIM.pageSize); // paginated in production
 $("#adminView").innerHTML=head("Customer Khata","Credit, part-payments and balance with due dates. Send a WhatsApp reminder in one tap.","Customers")+`
 <form id="custForm" class="card"><h3>Add Customer</h3><div class="form">
 <div class="field"><label>Name *</label><input name="name" required></div><div class="field"><label>WhatsApp Mobile</label><input name="phone"></div>
 <div class="field"><label>Address</label><input name="address"></div></div><div class="toolbar"><button class="btn">Add Customer</button></div></form>
 <div class="card" style="margin-top:18px"><p class="muted">Total pending <strong class="num">${inr(list.reduce((a,c)=>a+customerBalance(c.id),0))}</strong></p>
 ${list.map(c=>`<div class="cust"><div class="avatar">${esc(c.name.split(" ").map(w=>w[0]).slice(0,2).join("").toUpperCase())}</div>
 <div class="grow"><b>${esc(c.name)}</b><span>${esc(c.phone||"-")} · ${esc(c.address||"")}</span>
 <div class="toolbar" style="margin:8px 0 0"><button class="btn small" data-copy="${c.id}">Copy Link</button><a class="btn small gold" href="#/c/${c.token}">Open</a><button class="btn small whatsapp" data-sendlink="${c.id}">Send on WhatsApp</button></div></div>
 <div class="bal"><span>Udhaar balance</span><b class="num">${inr(customerBalance(c.id))}</b>
 <form data-pay="${c.id}" style="display:flex;gap:6px;margin-top:8px"><input name="amount" type="number" min="1" step="0.01" placeholder="₹" style="width:110px"><button class="btn small gold">Receive</button></form></div></div>`).join("")||'<p class="muted">No customers yet.</p>'}</div>`;
 $("#custForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  if(LIVE){try{await window.KJ_API.insert("customers",{name:f.name,phone:f.phone||null,address:f.address||null});
   audit("create","customer",f.name);await refreshAdmin("Customer added with private account link.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  const c={id:uid("c"),...f,token:token(),deleted:false};db.customers.push(c);audit("create","customer",c.name);notice="Customer added with private account link.";save();renderAdmin()};
 $$("[data-copy]").forEach(b=>b.onclick=async()=>{const c=db.customers.find(x=>x.id===b.dataset.copy);await navigator.clipboard.writeText(customerLink(c));toast("Customer link copied")});
 $$("[data-sendlink]").forEach(b=>b.onclick=()=>{const c=db.customers.find(x=>x.id===b.dataset.sendlink);
  window.open(waLink(c.phone,`Namaste ${c.name}, your account with ${SHOP.name}: balance ${inr(customerBalance(c.id))}. View details: ${customerLink(c)}`)," _blank".trim())});
 $$("[data-pay]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const amount=Number(new FormData(f).get("amount"));
  if(!(amount>0)){notice="Error: Enter a valid payment amount.";renderAdmin();return}
  if(LIVE){try{await window.KJ_API.insert("payments",{customer_id:f.dataset.pay,amount,mode:"cash/upi",note:"Khata received",
    created_by:window.KJ_API.session()&&window.KJ_API.session().user?window.KJ_API.session().user.id:null});
   audit("payment","customer",f.dataset.pay,inr(amount));await refreshAdmin("Payment received and khata updated.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  db.payments.push({id:uid("p"),customerId:f.dataset.pay,invoiceNo:"Khata payment",amount,mode:"cash/upi",date:today(),note:"Khata received"});
  audit("payment","customer",f.dataset.pay,inr(amount));notice="Payment received and khata updated.";save();renderAdmin()});
}
const SIMPLE={
 girvi:{title:"Girvi / Pledge Loans",eyebrow:"Gold Loan",sub:"Pledged items with loan amount and due date. Interest is calculated by the day.",key:"girvi",
  fields:[["customerName","Customer Name","text"],["item","Item Description","text"],["weight","Weight (g)","number"],["loan","Loan Amount (₹)","number"],["interest","Interest % / month","number"],["due","Due Date","date"]],
  cols:[["customerName","Customer"],["item","Item"],["weight","Weight"],["loan","Loan",inr],["interest","Interest %"],["due","Due"],["status","Status"]]},
 scheme:{title:"Gold Scheme / Kitty",eyebrow:"Gold Savings",sub:"Monthly schemes — instalments, missed months, maturity and redemption at billing.",key:"schemes",
  fields:[["customerName","Customer Name","text"],["monthly","Monthly Amount (₹)","number"],["totalMonths","Total Months","number"],["paidMonths","Paid Months","number"],["nextDue","Next Due","date"]],
  cols:[["customerName","Customer"],["monthly","Monthly",inr],["paidMonths","Paid Months"],["totalMonths","Total Months"],["nextDue","Next Due"],["status","Status"]]},
 karigar:{title:"Karigar Accounts",eyebrow:"Workshop",sub:"Gold given and received, wastage per job, labour due — see exactly who holds how much gold.",key:"karigar",
  fields:[["name","Karigar Name","text"],["work","Work Description","text"],["weightGiven","Weight Given (g)","number"],["weightReceived","Weight Received (g)","number"],["amount","Making Amount (₹)","number"],["due","Due Date","date"]],
  cols:[["name","Karigar"],["work","Work"],["weightGiven","Given (g)"],["weightReceived","Received (g)"],["amount","Amount",inr],["due","Due"],["status","Status"]]},
 orders:{title:"Orders / Repair Tracking",eyebrow:"Orders & Repairs",sub:"Custom orders with advance, repairs with delivery dates.",key:"orders",
  fields:[["customerName","Customer Name","text"],["phone","Mobile","text"],["item","Item / Repair","text"],["advance","Advance (₹)","number"],["estimate","Estimate (₹)","number"],["due","Due Date","date"]],
  cols:[["customerName","Customer"],["phone","Mobile"],["item","Item"],["advance","Advance",inr],["estimate","Estimate",inr],["due","Due"],["status","Status"]]}
};
function viewSimple(kind){
 const cfg=SIMPLE[kind],list=db[cfg.key].slice(0,LIM.pageSize); // paginated in production
 $("#adminView").innerHTML=head(cfg.title,cfg.sub,cfg.eyebrow||cfg.title)+`
 <form id="simpleForm" class="card"><h3>Add ${cfg.title}</h3><div class="form">
 ${cfg.fields.map(f=>`<div class="field"><label>${f[1]}</label><input name="${f[0]}" type="${f[2]}" ${f[2]==="number"?'step="0.01" min="0"':""}></div>`).join("")}
 <div class="field"><label>Status</label><select name="status">${kind==="orders"?'<option>received</option><option>in_progress</option><option>ready</option><option>delivered</option>':kind==="karigar"?'<option>given</option><option>in_progress</option><option>received</option><option>paid</option>':'<option>active</option><option>released</option><option>overdue</option>'}</select></div></div>
 <div class="toolbar"><button class="btn">Add</button></div></form>
 <div class="table-wrap" style="margin-top:18px"><table><tr>${cfg.cols.map(c=>`<th>${c[1]}</th>`).join("")}<th>Action</th></tr>
 ${list.map(r=>`<tr>${cfg.cols.map(c=>`<td>${c[2]?c[2](r[c[0]]):esc(r[c[0]]??"-")}</td>`).join("")}
 <td>${r.deleted?`<button class="btn small" data-r="${r.id}">Restore</button>`:`<button class="btn small danger" data-d="${r.id}">Delete</button>`}</td></tr>`).join("")||`<tr><td colspan="${cfg.cols.length+1}">No records yet.</td></tr>`}</table></div>
 ${kind==="girvi"?`<div class="card" style="margin-top:18px"><h3 style="margin-top:0">Interest calculator</h3><div class="form">
 <div class="field"><label>Loan Amount ₹</label><input id="giLoan" type="number" min="0" value="50000"></div>
 <div class="field"><label>Interest % / Month</label><input id="giRate" type="number" min="0" step="0.01" value="2"></div>
 <div class="field"><label>Days</label><input id="giDays" type="number" min="0" value="30"></div></div>
 <p>Interest (by day): <b id="giInterest">—</b><br>Release amount: <b id="giRelease">—</b></p></div>`:""}`;
 if(kind==="girvi"){const calcGi=()=>{const loan=Number($("#giLoan").value)||0,rate=Number($("#giRate").value)||0,days=Number($("#giDays").value)||0;
   const interest=loan*rate/100*days/30;$("#giInterest").textContent=inr(interest);$("#giRelease").textContent=inr(loan+interest)};
  ["#giLoan","#giRate","#giDays"].forEach(sel=>$(sel).oninput=calcGi);calcGi()}
 const LIVE_TABLE={girvi:"girvi",scheme:"gold_schemes",karigar:"karigar_jobs",orders:"orders_repairs"};
 const toRow=f=>kind==="girvi"?{customer_name:f.customerName,item_description:f.item,weight_grams:f.weight||null,loan_amount:f.loan,interest_percent_monthly:f.interest||null,due_date:f.due||null,status:f.status}
  :kind==="scheme"?{customer_name:f.customerName,monthly_amount:f.monthly,months_total:f.totalMonths,months_paid:f.paidMonths,next_due_date:f.nextDue||null,status:f.status}
  :kind==="karigar"?{karigar_name:f.name,work_description:f.work,weight_given_grams:f.weightGiven||null,weight_received_grams:f.weightReceived||null,making_amount:f.amount||null,due_date:f.due||null,status:f.status}
  :{customer_name:f.customerName,phone:f.phone||null,item_description:f.item,advance_amount:f.advance,estimated_amount:f.estimate||null,due_date:f.due||null,status:f.status};
 $("#simpleForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  cfg.fields.forEach(x=>{if(x[2]==="number")f[x[0]]=Number(f[x[0]])||0});
  if(LIVE){try{await window.KJ_API.insert(LIVE_TABLE[kind],toRow(f));audit("create",kind,"");await refreshAdmin(cfg.title+" record added.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  const rec={id:uid(kind),...f,deleted:false};db[cfg.key].push(rec);audit("create",kind,rec.id);notice=cfg.title+" record added.";save();renderAdmin()};
 $$("[data-d]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.d);
  if(LIVE){try{await window.KJ_API.softDelete(LIVE_TABLE[kind],r.id);audit("soft-delete",kind,r.id);await refreshAdmin("Record deleted. Restore is available.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  r.deleted=true;audit("soft-delete",kind,r.id);notice="Record deleted. Restore is available.";save();renderAdmin()});
 $$("[data-r]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.r);
  if(LIVE){try{await window.KJ_API.restore(LIVE_TABLE[kind],r.id);audit("restore",kind,r.id);await refreshAdmin("Record restored.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  r.deleted=false;audit("restore",kind,r.id);notice="Record restored.";save();renderAdmin()});
}
function viewAlerts(){
 const alerts=[];
 db.customers.filter(c=>!c.deleted&&customerBalance(c.id)>0).forEach(c=>alerts.push({scope:"customer",icon:"customers",tone:"amber",type:"Khata Due",who:c.name,phone:c.phone,msg:`Namaste ${c.name}, your balance at ${SHOP.name} is ${inr(customerBalance(c.id))}. Account link: ${customerLink(c)}`}));
 db.schemes.filter(s=>!s.deleted&&s.status==="active").forEach(s=>{const c=db.customers.find(x=>x.id===s.customerId);alerts.push({scope:"customer",icon:"scheme",tone:"gold",type:"Scheme Instalment",who:s.customerName,phone:c&&c.phone,msg:`Namaste ${s.customerName}, your gold scheme instalment of ${inr(s.monthly)} is due on ${s.nextDue}.`})});
 db.girvi.filter(g=>!g.deleted&&g.status==="active").forEach(g=>{const c=db.customers.find(x=>x.id===g.customerId);alerts.push({scope:"customer",icon:"girvi",tone:"red",type:"Girvi Interest / Due",who:g.customerName,phone:c&&c.phone,msg:`Namaste ${g.customerName}, reminder for girvi item (${g.item}), loan ${inr(g.loan)}, due ${g.due}.`})});
 db.orders.filter(o=>!o.deleted&&o.status==="ready").forEach(o=>alerts.push({scope:"customer",icon:"check",tone:"green",type:"Repair Ready",who:o.customerName,phone:o.phone,msg:`Namaste ${o.customerName}, your item (${o.item}) is ready at ${SHOP.name}.`}));
 db.stock.filter(s=>!s.deleted&&s.qty<=2).forEach(s=>alerts.push({scope:"shop",icon:"stock",tone:"amber",type:"Low Stock (Shop Only)",who:SHOP.owner,phone:SHOP.whatsapp,msg:`Low stock alert: ${s.name} only ${s.qty} left.`}));
 alerts.push({scope:"shop",icon:"reports",tone:"gold",type:"Daily Rate (Shop Only)",who:SHOP.owner,phone:SHOP.whatsapp,msg:`Today's rates — 24K ${inr(db.rates.k24)}/g, 22K ${inr(db.rates.k22)}/g, 18K ${inr(db.rates.k18)}/g, Silver ${inr(db.rates.silver)}/g.`});
 $("#adminView").innerHTML=head("Alerts & Reminders","Everything that needs attention today — khata dues, scheme instalments, girvi interest, ready orders, low stock and the daily rate. Tap an alert to preview the exact WhatsApp message, then send it free with one tap.","Alerts & WhatsApp",`<span class="badge ok">Click-to-chat: Free</span>`)+
 `<div class="chips" id="alertChips">${[["all","All alerts"],["customer","Send to customers"],["shop","Shop only"]].map((c,i)=>`<button class="chip ${i===0?"active":""}" data-scope="${c[0]}">${c[1]}</button>`).join("")}</div>
 <div class="billing-grid"><div>${alerts.map((a,i)=>`<div class="alert-card ${i===0?"selected":""}" data-alert="${i}" data-scope="${a.scope}">
 <div class="alert-ic ${a.tone}">${icon(a.icon)}</div><div class="grow"><b class="title">${esc(a.type)} · ${esc(a.who)}</b><p>${esc(a.msg)}</p></div>
 <div class="btns"><a class="btn small whatsapp" target="_blank" rel="noopener" href="${waLink(a.phone,a.msg)}">Send on WhatsApp</a></div></div>`).join("")}</div>
 <div><div class="wa-phone"><div class="wa-head"><div class="avatar">KJ</div><div><b>${esc(SHOP.shortName)}</b><span>online · WhatsApp preview</span></div></div>
 <div class="wa-chat"><div class="wa-bubble"><span id="waPreview">${esc(alerts[0]?alerts[0].msg:"No alerts right now.")}</span><span class="time">${new Date().toLocaleTimeString("en-IN",{hour:"numeric",minute:"2-digit"})}</span></div></div>
 <div class="wa-note">This is exactly what the customer receives. The message opens in your shop's WhatsApp — you just press send. No per-message charge.</div></div>
 <div class="card" style="margin-top:16px"><h3 style="margin-top:0">How sending works</h3>
 <p class="muted"><strong>Free (included):</strong> click-to-chat from the shop's own WhatsApp number — bill, khata reminder, scheme due, order ready, rate update.</p>
 <p class="muted" style="margin:0"><strong>Paid add-on (later):</strong> fully automatic sending via WhatsApp Business API — messages go by themselves, but WhatsApp charges per message. Enable only if the shop wants it.</p></div></div></div>`;
 $$("[data-alert]").forEach(c=>c.onclick=()=>{$$("[data-alert]").forEach(x=>x.classList.remove("selected"));c.classList.add("selected");
  const a=alerts[+c.dataset.alert];const pv=$("#waPreview");if(pv)pv.textContent=a.msg});
 $$("#alertChips .chip").forEach(ch=>ch.onclick=()=>{$$("#alertChips .chip").forEach(x=>x.classList.remove("active"));ch.classList.add("active");
  $$("[data-alert]").forEach(card=>card.style.display=(ch.dataset.scope==="all"||card.dataset.scope===ch.dataset.scope)?"":"none")});
}
function download(name,content,type){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function viewReports(){
 const inv=db.invoices.filter(i=>!i.deleted);
 const gst=inv.reduce((a,i)=>a+i.cgst+i.sgst,0);
 $("#adminView").innerHTML=head("Day Book, GST & Stock Value","CA-ready summaries from loaded bills — sales, GST, khata and stock value.","Reports")+`
 <div class="kpis"><div class="kpi"><small>Total Sales</small><div class="v num">${inr(LIVE&&db.totals?db.totals.sales:inv.reduce((a,i)=>a+i.total,0))}</div></div>
 <div class="kpi"><small>GST Collected</small><div class="v num">${inr(LIVE&&db.totals?db.totals.gst:gst)}</div></div>
 <div class="kpi"><small>Khata Outstanding</small><div class="v num">${inr(db.customers.reduce((a,c)=>a+customerBalance(c.id),0))}</div></div>
 <div class="kpi"><small>Stock Value (rate × qty)</small><div class="v num">${inr(db.stock.filter(s=>!s.deleted).reduce((a,s)=>a+s.rate*s.qty,0))}</div><p>${db.stock.filter(s=>!s.deleted).length} items</p></div>
 <div class="kpi"><small>Bills Loaded</small><div class="v num">${inv.length}</div><p>Latest ${LIM.pageSize} bills</p></div>
 <div class="kpi"><small>Offline Queue</small><div class="v num">${db.offlineQueue.length}</div><p>${navigator.onLine?"Online":"Offline"}</p></div></div>
 <div class="card"><h3>Backup & Restore</h3><p class="muted">Download a full compressed backup file now and keep it in the owner's Google Drive. Automatic daily Drive backup is not connected yet. Live restore is developer-assisted to protect shop data.</p>
 <div class="toolbar"><button class="btn" id="backupBtn">Download Backup (JSON)</button>
 <label class="btn">Restore Backup<input id="restoreFile" type="file" accept="application/json,.gz" hidden></label>
 <button class="btn" id="csvBtn">Export Bills CSV</button>
 <button class="btn" id="syncBtn">Sync Offline Queue (${db.offlineQueue.length})</button></div></div>
 <h3>Day book — latest bills</h3><p class="muted">Showing latest ${LIM.pageSize} bills. Older bills: use date-range report export (scoped query), never load full history.</p>${invoiceTable([...inv].reverse().slice(0,LIM.pageSize))}
 <h3>Audit Trail (latest)</h3><div class="table-wrap"><table><tr><th>Time</th><th>By</th><th>Action</th><th>Entity</th><th>Detail</th></tr>
 ${db.audit.slice(0,30).map(a=>`<tr><td>${esc(a.at)}</td><td>${esc(a.by)}</td><td>${esc(a.action)}</td><td>${esc(a.entity)} ${esc(a.id||"")}</td><td>${esc(a.detail||"")}</td></tr>`).join("")||'<tr><td colspan="5">No audit entries yet.</td></tr>'}</table></div>`;
 bindInvoiceActions();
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
  const raw=JSON.stringify(payload); // compact, never pretty-printed
  audit("backup","database","json-gzip");
  if(window.CompressionStream){try{const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip"));
   const blob=await new Response(stream).blob();
   const a=document.createElement("a");a.href=URL.createObjectURL(blob);
   a.download="kanhaiya-jewellers-backup-"+today()+".json.gz";a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),1000);return}catch(e){}}
  download("kanhaiya-jewellers-backup-"+today()+".json",raw,"application/json")};
 $("#csvBtn").onclick=()=>{const rows=[["Bill No","Date","Customer","Taxable","CGST","SGST","Total","Paid"],...inv.map(i=>[i.no,i.date,i.customerName,i.taxable,i.cgst,i.sgst,i.total,i.paid])];
  download("bills.csv",rows.map(r=>r.map(x=>`"${String(x).replaceAll('"','""')}"`).join(",")).join("\n"),"text/csv")};
 $("#syncBtn").onclick=async()=>{if(!navigator.onLine){notice="Error: Still offline. Queue is safe on this device.";renderAdmin();return}
  if(LIVE){let done=0;const remaining=[];
   for(const q of db.offlineQueue){try{await pushInvoice(q.payload);done++}catch(err){
     if(err.status===409){done++}else remaining.push(q)}}
   db.offlineQueue=remaining;save();audit("sync","offline-queue",String(done));
   await refreshAdmin(done?`Synced ${done} offline bill(s). Idempotency key prevents duplicates.`:"Offline queue is empty.");return}
  const n=db.offlineQueue.length;db.offlineQueue=[];audit("sync","offline-queue",String(n));notice=n?`Synced ${n} offline bill(s). Idempotency key prevents duplicates.`:"Offline queue is empty.";save();renderAdmin()};
 $("#restoreFile").onchange=async e=>{if(LIVE){notice="Error: Live restore is done by the developer to protect shop data. Backup download works normally.";renderAdmin();return}
  try{const file=e.target.files[0];let text;
  if(file.name.endsWith(".gz")&&window.DecompressionStream){
   text=await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }else text=await file.text();
  const restored=JSON.parse(text);
  if(!restored.customers||!restored.invoices)throw new Error("bad backup");db=restored;save();audit("restore","database","json");notice="Backup restored successfully."}catch(err){notice="Error: This backup file is not valid."}renderAdmin()};
}
function viewPortfolio(){
 const list=db.stock.filter(x=>!x.deleted).slice(0,LIM.pageSize);
 $("#adminView").innerHTML=head("Portfolio Manager","Control what customers see on your store website — rates, collections and products.","Public Website Control",
  `<button class="btn gold" onclick="location.hash='#/'">Preview Store Website</button>`)+`
 <div class="card"><h3 style="margin-top:0">Products on public site</h3>
 <p class="muted">Public collections currently show the shop's standard designs with prices calculated from today's rate. Stock items below are in the shop system; per-product show/hide needs a public flag in the database (not added yet, to avoid changing live data).</p>
 <div class="table-wrap"><table><tr><th>Item</th><th>Category</th><th>Purity</th><th>Qty</th><th>Rate</th><th>Status</th></tr>
 ${list.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.category)}</td><td>${esc(x.purity||"-")}</td><td>${x.qty}</td><td class="num">${inr(x.rate)}</td><td><span class="badge ${x.qty>0?"ok":"bad"}">${x.qty>0?"In stock":"Out of stock"}</span></td></tr>`).join("")||'<tr><td colspan="6">No stock items yet. Add them in Stock & Tags.</td></tr>'}</table></div></div>
 <div class="grid" style="margin-top:16px">
 <div class="card"><h3 style="margin-top:0">Enquiries</h3><p class="muted">Website enquiries arrive on the shop WhatsApp (${SHOP.whatsapp}) with the customer's name, mobile and what they want to see.</p>
 <a class="btn whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, website enquiry check.")}">Open Shop WhatsApp</a></div>
 <div class="card"><h3 style="margin-top:0">Website settings</h3><p class="muted">WhatsApp number (public): <strong>${SHOP.whatsapp}</strong><br>Today's 22K rate: <strong class="num">${db.rates.k22?inr(db.rates.k22)+" / g":"Not set"}</strong><br>Offer banner: not set.</p>
 <button class="btn gold" onclick="document.querySelector('[data-tab=settings]').click()">Update Rates in Settings</button></div></div>`;
}
function viewSettings(){
 const owner=session.role==="owner";
 $("#adminView").innerHTML=head("Shop Settings","Shop details printed on bills, daily rate for billing + public site, and staff roles.","Settings")+`
 <form id="rateForm" class="card"><h3>Daily Gold / Silver Rates (₹ per gram)</h3>
 <p class="muted">Auto rate is ON: official IBJA India rate (ibjarates.com, AM/PM) updates the showroom and billing automatically. If you save a manual rate here, your rate will run for today and auto IBJA will resume tomorrow. Current: <strong>${esc(rateLabel(db.rates)||"—")}</strong></p>
 <div class="toolbar"><button type="button" class="btn" id="ibjaFill">Fill IBJA Rate Now</button></div><div class="form">
 <div class="field"><label>24K Gold</label><input name="k24" type="number" step="0.01" value="${db.rates.k24}"></div>
 <div class="field"><label>22K Gold</label><input name="k22" type="number" step="0.01" value="${db.rates.k22}"></div>
 <div class="field"><label>18K Gold</label><input name="k18" type="number" step="0.01" value="${db.rates.k18}"></div>
 <div class="field"><label>Silver</label><input name="silver" type="number" step="0.01" value="${db.rates.silver}"></div></div>
 <div class="toolbar"><button class="btn gold" ${owner?"":"disabled"}>Save &amp; Publish Rates</button>${owner?"":'<span class="muted">Owner only</span>'}</div></form>
 <div class="grid" style="margin-top:18px">
 <div class="card"><h3>Shop Details</h3><p>${esc(SHOP.name)}<br>${esc(SHOP.address)}<br>Owner: ${esc(SHOP.owner)}<br>GSTIN: ${SHOP.gstin}<br>WhatsApp: ${SHOP.whatsapp} • ${SHOP.mobile2}</p></div>
 <div class="card"><h3>Users & Roles</h3><p><strong>Owner:</strong> rates, reports, delete/restore, backup, settings.<br><strong>Staff:</strong> billing, stock view, customer payment, orders.</p><p class="muted">Owner and staff get separate logins with role permissions.</p></div>
 <div class="card"><h3>Usage Guardrail (Monthly Check)</h3>
 <p>This software is built light: no auto-refresh polling, lists load ${LIM.pageSize} rows at a time,
 photos are compressed to about 100 KB with small thumbnails, and backup is compressed.</p>
 <p><strong>Owner check once a month:</strong> Supabase dashboard → Usage. Healthy for one shop:
 egress under 500 MB/month, database under 100 MB, storage under 200 MB.
 If any number crosses half the free limit (egress 2.5 GB), inform the developer before it grows.</p></div>
 <div class="card"><h3>Connection Status</h3><p>Mode: <strong>${LIVE?"Supabase connected (live)":"Demo / local mode"}</strong><br>Google Drive backup: <strong>${CFG.backup.googleDriveEnabled?"Connected":"Not connected — download backup from Reports"}</strong></p>
 </div></div>`;
 const ibjaBtn=$("#ibjaFill");if(ibjaBtn)ibjaBtn.onclick=async()=>{ibjaBtn.disabled=true;ibjaBtn.textContent="Fetching IBJA rate…";
  const r=await loadAutoRates(true);ibjaBtn.disabled=false;ibjaBtn.textContent="Fill IBJA Rate Now";
  if(!r){toast("IBJA rate could not be fetched. Check internet and try again.");return}
  const f=$("#rateForm");f.k24.value=r.rates.k24;f.k22.value=r.rates.k22;f.k18.value=r.rates.k18;f.silver.value=r.rates.silver;
  toast("IBJA "+r.session+" rate filled. Press Save & Publish to make it today's shop rate.")};
 $("#rateForm").onsubmit=async e=>{e.preventDefault();if(!owner)return;const f=Object.fromEntries(new FormData(e.target));
  const rates={k24:Number(f.k24),k22:Number(f.k22),k18:Number(f.k18),silver:Number(f.silver),updated:today()};
  if(LIVE){try{await window.KJ_API.update("shop_settings",1,{rate_24k:rates.k24,rate_22k:rates.k22,rate_18k:rates.k18,rate_silver:rates.silver,rate_updated_at:new Date().toISOString(),updated_at:new Date().toISOString()});
   ownerRates={...rates,updated:istToday()};applyEffectiveRates();audit("update","rates",today());notice="Your manual rate is live for today. Auto IBJA rate resumes tomorrow.";renderAdmin()}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  db.rates=rates;audit("update","rates",today());notice="Rates updated on showroom and ticker.";save();renderAdmin()};
}
function route(){
 notice="";noticeKind="error";
 if(captureRecovery()){renderRecovery();window.scrollTo(0,0);return}
 const h=location.hash||"#/";
 if(h.startsWith("#/c/"))renderCustomer(decodeURIComponent(h.slice(4)));
 else if(h.startsWith("#/admin")&&(recoveryTokens||recoveryError))renderRecovery();
 else if(h.startsWith("#/admin"))renderAdmin();
 else renderHome();
 enhanceTables();
 window.scrollTo(0,0);
}
window.addEventListener("hashchange",route);
window.addEventListener("online",()=>{if(db.offlineQueue.length&&session){notice="Internet is back. Sync offline bills from Reports.";if(location.hash.startsWith("#/admin"))renderAdmin()}});
save();route();
if(LIVE){Promise.allSettled([window.KJ_API.publicRates(),loadAutoRates()]).then(([pub])=>{
 const r=pub.status==="fulfilled"?pub.value:null;
 if(r)ownerRates={k24:num(r.rate_24k),k22:num(r.rate_22k),k18:num(r.rate_18k),silver:num(r.rate_silver),
  updated:r.rate_updated_at?new Date(r.rate_updated_at).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"}):"—"};
 applyEffectiveRates();
 if(!location.hash.startsWith("#/admin")&&!location.hash.startsWith("#/c/"))renderHome();
})}
})();
