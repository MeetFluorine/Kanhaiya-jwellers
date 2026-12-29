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
let adminTab="dashboard", notice="";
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
async function loadAdminData(){
 const api=window.KJ_API, L=LIM.pageSize;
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
 if(st)db.rates={k24:num(st.rate_24k),k22:num(st.rate_22k),k18:num(st.rate_18k),silver:num(st.rate_silver),updated:st.rate_updated_at?String(st.rate_updated_at).slice(0,10):"—"};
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
function logo(){return `<div class="logo" aria-label="KJ logo">KJ</div>`}
function topbar(){return `<header class="topbar"><div class="topbar-inner"><a class="brand" href="#/">${logo()}<span><h1>${esc(SHOP.shortName)}</h1><p>Ladniya · Madhubani</p></span></a>
<nav class="nav"><a href="#collections">Collections</a><a href="#rates">Today's Rate</a><a href="#scheme">Gold Scheme</a>${DEMO&&db.customers[0]?`<a href="#/c/${db.customers[0].token}">My Account</a>`:""}<a href="#visit">Visit Us</a><a class="btn gold small" href="#/admin">Admin Login</a></nav></div>
<div class="ticker"><div class="ticker-track">${tickerItems()}${tickerItems()}</div></div></header>`}
function tickerItems(){const r=db.rates;return `<span>Gold 24K <b>${inr(r.k24)}/g</b></span><span>Gold 22K <b>${inr(r.k22)}/g</b></span><span>Gold 18K <b>${inr(r.k18)}/g</b></span><span>Silver <b>${inr(r.silver)}/g</b></span><span>Updated <b>${esc(r.updated)}</b></span><span>BIS Hallmarked · HUID</span><span>Old gold exchange</span><span>WhatsApp <b>${SHOP.whatsapp}</b></span>`}
function footer(){return `<footer class="footer"><div class="footer-grid">
<div><a class="brand" href="#/">${logo()}<span><h1 style="font-size:21px;margin:0">${esc(SHOP.shortName)}</h1><p>Ladniya · Madhubani</p></span></a>
<p class="muted" style="margin-top:14px">Hallmarked gold and silver jewellery, wedding and daily-use bartan, girvi and gold savings scheme — trusted by families of Ladniya.</p></div>
<div><h4>Collections</h4><a href="#collections">Bridal Gold</a><a href="#collections">Daily Gold</a><a href="#collections">Silver Collection</a><a href="#collections">Bartan Collection</a><a href="#scheme">Gold Scheme</a></div>
<div><h4>Contact</h4><p class="muted" style="margin:0 0 8px">${esc(SHOP.address)}<br>Owner: ${esc(SHOP.owner)}<br>WhatsApp: ${SHOP.whatsapp}<br>Mobile: ${SHOP.mobile2}<br>${esc(SHOP.timing)}</p><a class="btn gold small" href="#/admin">Admin Login</a></div>
</div><div class="footer-bottom">© ${new Date().getFullYear()} ${esc(SHOP.name)} · GSTIN ${SHOP.gstin}</div></footer>`}

function renderHome(){
 const r=db.rates;
 const art=[["linear-gradient(160deg,#8a6a1d,#e6c65c)","KJ"],["linear-gradient(160deg,#b8912a,#f3d67b)","22K"],["linear-gradient(160deg,#68738c,#c9d2e0)","Ag"],["linear-gradient(160deg,#7c4a12,#d9a514)","Home"],["linear-gradient(160deg,#16294d,#b8912a)","KJ"],["linear-gradient(160deg,#a37c1e,#e6c65c)","22K"],["linear-gradient(160deg,#5b6a85,#dbe2ee)","Ag"],["linear-gradient(160deg,#8a5a1d,#e0aa4e)","Bartan"]];
 const products=[
  ["Bridal Necklace Set","gold","22K · 28.5 g",168500],["Festive Gold Bangles","gold","22K · 24 g",141200],
  ["Everyday Jhumka Earrings","gold","22K · 6.8 g",39800],["Gold Ring","gold","22K · 4.2 g",32400],
  ["Silver Payal Pair","silver","Silver · 45 g",5200],["Silver Pooja Thali","silver","Silver · 120 g",9800],
  ["Steel Dinner Set","bartan","51 pieces",2850],["Brass Pooja Set","bartan","7 pieces",1650]];
 $("#app").innerHTML=topbar()+`
 <main>
 <section class="hero"><div class="watermark">KJ</div><div class="wrap">
 <div><p class="eyebrow rise">Gold · Silver · Bartan — Ladniya</p>
 <h2 class="rise d1">Jewellery your<br>family will <em class="accent">trust</em><br><em class="accent">for generations</em></h2>
 <p class="lead rise d2">Hallmarked gold and silver jewellery, daily-use and wedding utensils, old-gold exchange guidance, girvi and gold savings scheme — all under one roof at Jaynagar Road.</p>
 <div class="hero-actions rise d3"><a class="btn whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I want to enquire about jewellery at Kanhaiya Jewellers.")}">WhatsApp Enquiry</a>
 <a class="btn navy" href="#visit">Book Appointment</a><a class="btn" href="#collections">View Collections</a>${DEMO&&db.customers[0]?`<a class="btn gold" href="#/c/${db.customers[0].token}">My Account</a>`:""}</div>
 <div class="stats rise d3"><div><b>100%</b><span>BIS hallmark guidance</span></div><div><b>22K</b><span>Hallmarked gold</span></div><div><b>GST</b><span>Transparent billing</span></div><div><b>4.9★</b><span>Customer trust</span></div></div></div>
 <div class="arch-wrap rise d2"><div class="arch"><div class="arch-fallback">KJ</div></div>
 <div class="float-card rate"><div class="fc-label">Today's Gold Rate · 22K</div><div class="fc-value">${inr(r.k22)}/g</div></div>
 <div class="float-card bis"><div class="fc-value">BIS Hallmark</div><div class="fc-label">HUID on every piece ✓</div></div></div>
 </div></section>

 <section class="section"><div class="wrap">
 <div class="collage">
  ${[["Bridal","Bridal Necklace Sets",0],["Festive","Festive Gold Bangles",1],["Everyday","Everyday Jhumka Earrings",4]].map(x=>`<figure><div class="ph" style="background:${art[x[2]][0]}">${art[x[2]][1]}</div><figcaption><span>${x[0]}</span>${x[1]}</figcaption></figure>`).join("")}
 </div></div></section>

 <section class="section" id="rates" style="padding-top:10px"><div class="wrap">
 <p class="eyebrow">Today's Rate</p><h2>Gold &amp; silver, <em class="accent">priced openly</em></h2>
 <p class="sub">Indicative rates, updated ${esc(r.updated)}. Making charges and GST are shown clearly on the bill. Please confirm the final rate at the shop before purchase.</p>
 <div class="rate-grid">
  ${[["24K Gold",r.k24,0],["22K Gold",r.k22,1],["18K Gold",r.k18,0],["Silver",r.silver,0]].map(x=>`<div class="rate-card ${x[2]?"featured":""}"><div class="metal">${x[0]}${x[2]?' · Most billed':""}</div><div class="rate">${inr(x[1])}</div><div class="${x[2]?"":"muted"}">per gram</div></div>`).join("")}
 </div></div></section>

 <section class="section" id="collections" style="padding-top:10px"><div class="wrap">
 <p class="eyebrow">Collections</p><h2>For wedding, festival <em class="accent">&amp; every day</em></h2>
 <p class="sub">Live indicative prices from today's rate. Visit the shop or ask on WhatsApp for exact weight and making charges.</p>
 <div class="chips" id="collChips">${[["all","All"],["gold","Gold"],["silver","Silver"],["bartan","Bartan"]].map((c,i)=>`<button class="chip ${i===0?"active":""}" data-cat="${c[0]}">${c[1]}</button>`).join("")}</div>
 <div class="product-grid" id="productGrid">
  ${products.map((p,i)=>`<article class="product" data-cat="${p[1]}"><div class="art" style="background:${art[i][0]}"><span class="bis-badge">BIS HALLMARK · HUID</span>${art[i][1]}</div>
  <div class="body"><span class="badge">${p[1]==="bartan"?"Bartan":p[1]==="silver"?"Silver":"Gold"}</span><h3>${p[0]}</h3><div class="muted">${p[2]}</div>
  <div class="price">${inr(p[3])} <small class="muted" style="font-weight:600">indicative</small></div>
  <a class="btn small whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, please share details of "+p[0]+".")}">Ask on WhatsApp</a></div></article>`).join("")}
 </div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap"><div class="grid">
  ${[["◆","BIS Hallmark & HUID","Every eligible gold piece carries hallmark guidance and HUID, so purity is never a guess."],["⇄","Old Gold Exchange","Bring old gold, get transparent weight and rate calculation in front of you."],["▦","Transparent GST Billing","HSN, CGST/SGST and amount in words on every tax invoice. No hidden charges."]].map(x=>`<div class="card"><div class="trust-icon">${x[0]}</div><h3 style="font-size:22px;margin:0 0 6px">${x[1]}</h3><p class="muted" style="margin:0">${x[2]}</p></div>`).join("")}
 </div></div></section>

 <section class="section" id="scheme" style="padding-top:10px"><div class="wrap"><div class="band">
 <div><p class="eyebrow">Gold Savings Scheme</p><h2 style="font-size:clamp(30px,4vw,44px)">Save monthly, <em class="accent">shine at the wedding</em></h2>
 <ul class="checklist"><li>Start with a small monthly amount</li><li>Every instalment recorded in your khata</li><li>Private link to see paid months anytime</li><li>WhatsApp reminder before every due date</li></ul>
 <a class="btn gold" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I want to join the gold savings scheme.")}">Join on WhatsApp</a></div>
 <div class="card" style="border-color:var(--gold-soft)"><h3 style="margin-top:0;font-size:22px">Scheme Calculator</h3>
 <div class="field"><label>Monthly Amount (₹)</label><input id="schemeAmt" type="number" value="5000" min="500" step="500"></div>
 <div class="field" style="margin-top:12px"><label>Months</label><input id="schemeMonths" type="number" value="12" min="6" max="36"></div>
 <p style="margin:16px 0 0">Total saved: <strong id="schemeTotal" style="color:var(--gold);font-size:20px">${inr(60000)}</strong><br><span class="muted">At today's 22K rate, approx. <span id="schemeGrams">${r.k22? (60000/r.k22).toFixed(2):"—"}</span> g gold.</span></p></div>
 </div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap"><div class="link-band">
 <div><p class="eyebrow">Your Private Account Link</p><h2 style="font-size:clamp(30px,4vw,44px)">Udhaar, payments &amp; scheme — <em class="accent">on your phone</em></h2>
 <div class="step"><div class="n">1</div><div><strong>Bill at the shop</strong><br><span class="muted">Your private link is created with your first bill.</span></div></div>
 <div class="step"><div class="n">2</div><div><strong>Link on WhatsApp</strong><br><span class="muted">No app, no password. Just tap your link.</span></div></div>
 <div class="step"><div class="n">3</div><div><strong>See everything</strong><br><span class="muted">Balance, purchases, payments, girvi and scheme.</span></div></div>
 <span class="url-pill">kanhaiyajewellers.in/c/your-private-code</span><br>
 ${DEMO&&db.customers[0]?`<a class="btn navy" href="#/c/${db.customers[0].token}">Open Demo Account</a>`:`<a class="btn navy" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, please send my account link.")}">Get My Link on WhatsApp</a>`}</div>
 <div class="phone"><div class="balance"><div style="font-size:12px;letter-spacing:.12em;font-weight:700;color:var(--gold2)">TOTAL UDHAAR BALANCE</div><div class="amt">${inr(64960)}</div>
 <div class="progress"><i style="width:35%"></i></div><div style="font-size:12.5px;margin-top:8px;color:#cdd9f2">Paid ${inr(34435)} of ${inr(99395)}</div></div>
 <div class="mini"><span>22K Gold Necklace</span><strong>${inr(99395)}</strong></div>
 <div class="mini"><span>Payment · UPI</span><strong style="color:var(--ok)">− ${inr(34435)}</strong></div>
 <div class="mini" style="border:0"><span>Gold Scheme</span><strong>8/12 months</strong></div></div>
 </div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap"><div class="reliability">
 <div class="sticky"><p class="eyebrow">Reliable Billing</p><h2>Beautiful outside, <em class="accent">never stops inside</em></h2>
 <p class="sub">Built for a busy shop counter — fast on phone and computer, safe even when internet goes.</p></div>
 <div>
 ${[["⚡","Bill never stuck","Offline bill is saved on the device and syncs when internet returns. No duplicate, ever."],
    ["☁","Daily backup","Backup copy goes to the owner's Google Drive after setup, with restore tested before handover."],
    ["✓","Mistake check","Wrong qty, rate, HSN or payment is stopped before the bill is made."],
    ["▣","Phone + computer","Same billing, khata and reports on the counter computer and the owner's phone."],
    ["☺","Simple for staff","Big buttons, clear shop words on every screen, training included at handover."]]
   .map(x=>`<div class="rel-row"><div class="tile">${x[0]}</div><div><h3>${x[1]}</h3><p class="muted" style="margin:0">${x[2]}</p></div></div>`).join("")}
 </div></div></div></section>

 <section class="section" style="padding-top:10px"><div class="wrap">
 <p class="eyebrow">Customer Words</p><h2>Families of Ladniya <em class="accent">trust us</em></h2>
 <div class="grid">
 ${[["\"Beti ki shaadi ka set yahin se liya. Rate aur weight sab saamne bataya, bill bhi saaf mila.\"","Sunita Devi · Ladniya"],
    ["\"Purana sona diya, naya bangle ban gaya. Hisab ekdum transparent tha.\"","Priya Sharma · Jaynagar"],
    ["\"Khata ka link WhatsApp par mil jata hai, kitna bacha hai ghar baithe dikh jata hai.\"","Ramesh Kumar · Madhubani"]]
   .map(x=>`<div class="card"><div class="stars">★★★★★</div><p style="margin:12px 0">${x[0]}</p><strong>${x[1]}</strong></div>`).join("")}
 </div></div></section>

 <section class="section" id="visit" style="padding-top:10px"><div class="wrap">
 <p class="eyebrow">Visit Us</p><h2>Come, <em class="accent">see it yourself</em></h2>
 <div class="visit-grid">
 <div class="map-box"><div class="map-pin"><div class="dot"></div><div class="label">${esc(SHOP.shortName)} · Jaynagar Road</div></div></div>
 <div class="card"><h3 style="margin-top:0;font-size:24px">${esc(SHOP.name)}</h3>
 <p class="muted">${esc(SHOP.address)}<br>Owner: ${esc(SHOP.owner)}<br>WhatsApp: ${SHOP.whatsapp} · Mobile: ${SHOP.mobile2}<br>Timing: ${esc(SHOP.timing)}</p>
 <form id="visitForm"><div class="form" style="grid-template-columns:1fr 1fr">
 <div class="field"><label>Your Name</label><input name="name" required></div>
 <div class="field"><label>Mobile</label><input name="phone" inputmode="tel"></div></div>
 <div class="field" style="margin-top:12px"><label>What do you want to see?</label><input name="want" placeholder="Bridal set, bangles, bartan..."></div>
 <div class="toolbar"><button class="btn gold">Book Appointment on WhatsApp</button></div></form></div>
 </div></div></section>
 </main>`+footer();
 $$("#collChips .chip").forEach(ch=>ch.onclick=()=>{
  $$("#collChips .chip").forEach(x=>x.classList.remove("active"));ch.classList.add("active");
  $$("#productGrid .product").forEach(p=>p.style.display=(ch.dataset.cat==="all"||p.dataset.cat===ch.dataset.cat)?"":"none")});
 const calcScheme=()=>{const a=Number($("#schemeAmt").value)||0,m=Number($("#schemeMonths").value)||0;
  $("#schemeTotal").textContent=inr(a*m);
  $("#schemeGrams").textContent=r.k22?(a*m/r.k22).toFixed(2):"—"};
 $("#schemeAmt").oninput=calcScheme;$("#schemeMonths").oninput=calcScheme;
 $("#visitForm").onsubmit=e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  window.open(waLink(SHOP.whatsapp,`Namaste, I am ${f.name} (${f.phone||""}). I want to book a visit to see: ${f.want||"jewellery"}.`)," _blank".trim())};
}

function renderCustomer(tokenValue){
 if(LIVE){renderCustomerLive(tokenValue);return}
 const c=db.customers.find(x=>x.token===tokenValue&&!x.deleted);
 if(!c){$("#app").innerHTML=topbar()+`<main class="customer-wrap"><div class="notice error">This account link is not valid. Please ask the shop for a new link.</div></main>`+footer();return}
 const invAll=db.invoices.filter(i=>i.customerId===c.id&&!i.deleted);
 const inv=[...invAll].reverse().slice(0,LIM.customerHistoryLimit); // latest only, light payload
 const paysAll=db.payments.filter(p=>p.customerId===c.id);
 const pays=[...paysAll].reverse().slice(0,LIM.customerHistoryLimit);
 const girvi=db.girvi.filter(g=>g.customerId===c.id&&!g.deleted);
 const schemes=db.schemes.filter(s=>s.customerId===c.id&&!s.deleted);
 $("#app").innerHTML=topbar()+`<main class="customer-wrap">
 <p class="eyebrow">My Account</p><h2 style="font-size:40px;margin:8px 0">Namaste, ${esc(c.name)}</h2>
 <p class="muted">Your private account with ${esc(SHOP.name)}. Do not share this link with anyone.</p>
 <span class="url-pill">Private account link · do not share</span><div class="balance-card"><div style="font-size:12px;letter-spacing:.12em;font-weight:700;color:var(--gold2)">TOTAL UDHAAR BALANCE</div><div class="amt">${inr(customerBalance(c.id))}</div><div class="progress"><i style="width:${invAll.reduce((a,i)=>a+i.total,0)?Math.min(100,Math.round(paysAll.reduce((a,p)=>a+p.amount,0)/invAll.reduce((a,i)=>a+i.total,0)*100)):100}%"></i></div></div><div class="kpis"><div class="kpi"><div class="muted">Balance</div><div class="v">${inr(customerBalance(c.id))}</div></div>
 <div class="kpi"><div class="muted">Total Purchases</div><div class="v">${inr(invAll.reduce((a,i)=>a+i.total,0))}</div></div>
 <div class="kpi"><div class="muted">Total Paid</div><div class="v">${inr(paysAll.reduce((a,p)=>a+p.amount,0))}</div></div></div>
 <h3>Purchases (latest ${LIM.customerHistoryLimit})</h3><div class="table-wrap"><table><tr><th>Bill</th><th>Date</th><th>Items</th><th>Total</th><th>Paid on Bill</th></tr>
 ${inv.map(i=>`<tr><td>${esc(i.no)}</td><td>${esc(i.date)}</td><td>${i.items.map(x=>esc(x.description)).join(", ")}</td><td>${inr(i.total)}</td><td>${inr(i.paid)}</td></tr>`).join("")||'<tr><td colspan="5">No purchases yet.</td></tr>'}</table></div>
 <h3>Payments (latest ${LIM.customerHistoryLimit})</h3><div class="table-wrap"><table><tr><th>Date</th><th>Bill</th><th>Mode</th><th>Amount</th></tr>
 ${pays.map(p=>`<tr><td>${esc(p.date)}</td><td>${esc(p.invoiceNo||"-")}</td><td>${esc(p.mode||"-")}</td><td>${inr(p.amount)}</td></tr>`).join("")||'<tr><td colspan="4">No payments yet.</td></tr>'}</table></div>
 ${girvi.length?`<h3>Girvi</h3><div class="table-wrap"><table><tr><th>Item</th><th>Loan</th><th>Due</th><th>Status</th></tr>${girvi.map(g=>`<tr><td>${esc(g.item)}</td><td>${inr(g.loan)}</td><td>${esc(g.due)}</td><td>${esc(g.status)}</td></tr>`).join("")}</table></div>`:""}
 ${schemes.length?`<h3>Gold Scheme</h3><div class="table-wrap"><table><tr><th>Monthly</th><th>Paid</th><th>Next Due</th><th>Status</th></tr>${schemes.map(s=>`<tr><td>${inr(s.monthly)}</td><td>${s.paidMonths}/${s.totalMonths}</td><td>${esc(s.nextDue)}</td><td>${esc(s.status)}</td></tr>`).join("")}</table></div>`:""}
 <div class="toolbar"><a class="btn whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I am "+c.name+". I want to ask about my account balance.")}">Ask Shop on WhatsApp</a></div>
 </main>`+footer();
}

async function renderCustomerLive(tokenValue){
 $("#app").innerHTML=topbar()+`<main class="customer-wrap"><div class="notice">Loading your account…</div></main>`+footer();
 let data;
 try{data=await window.KJ_API.customerAccount(tokenValue)}
 catch(e){$("#app").innerHTML=topbar()+`<main class="customer-wrap"><div class="notice error">This account link is not valid. Please ask the shop for a new link.</div></main>`+footer();return}
 const c=data.customer,inv=data.invoices||[],pays=data.payments||[],girvi=data.girvi||[],schemes=data.schemes||[];
 $("#app").innerHTML=topbar()+`<main class="customer-wrap">
 <p class="eyebrow">My Account</p><h2 style="font-size:40px;margin:8px 0">Namaste, ${esc(c.name)}</h2>
 <p class="muted">Your private account with ${esc(SHOP.name)}. Do not share this link with anyone.</p>
 <span class="url-pill">Private account link · do not share</span><div class="balance-card"><div style="font-size:12px;letter-spacing:.12em;font-weight:700;color:var(--gold2)">TOTAL UDHAAR BALANCE</div><div class="amt">${inr(data.balance)}</div><div class="progress"><i style="width:${data.totalPurchases?Math.min(100,Math.round(data.totalPaid/data.totalPurchases*100)):100}%"></i></div></div><div class="kpis"><div class="kpi"><div class="muted">Balance</div><div class="v">${inr(data.balance)}</div></div>
 <div class="kpi"><div class="muted">Total Purchases</div><div class="v">${inr(data.totalPurchases)}</div></div>
 <div class="kpi"><div class="muted">Total Paid</div><div class="v">${inr(data.totalPaid)}</div></div></div>
 <h3>Purchases (latest ${LIM.customerHistoryLimit})</h3><div class="table-wrap"><table><tr><th>Bill</th><th>Date</th><th>Items</th><th>Total</th><th>Paid on Bill</th></tr>
 ${inv.map(i=>`<tr><td>${esc(i.invoice_no)}</td><td>${esc(String(i.created_at).slice(0,10))}</td><td>${(i.items||[]).map(x=>esc(x.description)).join(", ")}</td><td>${inr(i.grand_total)}</td><td>${inr(i.amount_paid)}</td></tr>`).join("")||'<tr><td colspan="5">No purchases yet.</td></tr>'}</table></div>
 <h3>Payments (latest ${LIM.customerHistoryLimit})</h3><div class="table-wrap"><table><tr><th>Date</th><th>Mode</th><th>Amount</th></tr>
 ${pays.map(p=>`<tr><td>${esc(String(p.created_at).slice(0,10))}</td><td>${esc(p.mode||"-")}</td><td>${inr(p.amount)}</td></tr>`).join("")||'<tr><td colspan="3">No payments yet.</td></tr>'}</table></div>
 ${girvi.length?`<h3>Girvi</h3><div class="table-wrap"><table><tr><th>Item</th><th>Loan</th><th>Due</th><th>Status</th></tr>${girvi.map(g=>`<tr><td>${esc(g.item_description)}</td><td>${inr(g.loan_amount)}</td><td>${esc(g.due_date||"")}</td><td>${esc(g.status)}</td></tr>`).join("")}</table></div>`:""}
 ${schemes.length?`<h3>Gold Scheme</h3><div class="table-wrap"><table><tr><th>Monthly</th><th>Paid</th><th>Next Due</th><th>Status</th></tr>${schemes.map(s=>`<tr><td>${inr(s.monthly_amount)}</td><td>${s.months_paid}/${s.months_total}</td><td>${esc(s.next_due_date||"")}</td><td>${esc(s.status)}</td></tr>`).join("")}</table></div>`:""}
 <div class="toolbar"><a class="btn whatsapp" target="_blank" rel="noopener" href="${waLink(SHOP.whatsapp,"Namaste, I am "+c.name+". I want to ask about my account balance.")}">Ask Shop on WhatsApp</a></div>
 </main>`+footer();
}
const TABS=[["dashboard","Dashboard","▦"],["billing","Billing","▤"],["stock","Stock & Tags","▣"],["customers","Customers / Khata","☺"],["alerts","Alerts & WhatsApp","✉"],["girvi","Girvi / Gold Loan","◆"],["scheme","Gold Scheme","◉"],["karigar","Karigar","⚒"],["orders","Orders / Repair","✎"],["reports","Reports","▥"],["settings","Settings & Setup","⚙"]];
function renderAdmin(){
 if(LIVE&&!session&&window.KJ_API.session()&&!adminLoading){
  adminLoading=true;$("#app").innerHTML=`<main class="login-wrap"><div class="notice">Loading…</div></main>`;
  (async()=>{try{await window.KJ_API.refreshIfNeeded();const prof=await window.KJ_API.myProfile();
   if(!prof)throw new Error("This login has no shop profile. Ask the owner to add your role.");
   session={name:prof.full_name,role:prof.role};await loadAdminData()}
   catch(e){await window.KJ_API.signOut();notice=e.message}
   adminLoading=false;renderAdmin()})();
  return;
 }
 if(!session){
  $("#app").innerHTML=`<main class="login-wrap"><form class="login" id="loginForm">${logo()}<h2>Admin Login</h2>
  <p class="muted">${LIVE?"Owner / staff login for "+esc(SHOP.name)+".":"Demo mode."}</p>${LIVE?"":'<div class="demo-note">Demo login — Owner: <b>owner</b> / <b>demo123</b> · Staff: <b>staff</b> / <b>demo123</b></div>'}
  ${notice?`<div class="notice error">${esc(notice)}</div>`:""}
  <div class="form" style="grid-template-columns:1fr"><div class="field"><label>${LIVE?"Email":"User ID"}</label><input name="user" required autocomplete="username" ${LIVE?'type="email"':""}></div>
  <div class="field"><label>Password</label><input name="pass" type="password" required autocomplete="current-password"></div></div>
  <div class="toolbar"><button class="btn gold">Login</button><a class="btn secondary" href="#/">Back to Shop</a></div></form></main>`;
  $("#loginForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
   if(LIVE){try{await window.KJ_API.signIn(String(f.get("user")).trim(),f.get("pass"));
     const prof=await window.KJ_API.myProfile();
     if(!prof){await window.KJ_API.signOut();throw new Error("This login has no shop profile. Ask the owner to add your role.")}
     session={name:prof.full_name,role:prof.role};notice="";await loadAdminData();audit("login","admin",session.role);renderAdmin()}
    catch(err){notice=err.message||"Login failed.";renderAdmin()}return}
   if(f.get("pass")!=="demo123"||!["owner","staff"].includes(f.get("user"))){notice="Wrong user ID or password.";renderAdmin();return}
   session={name:f.get("user")==="owner"?SHOP.owner:"Shop Staff",role:f.get("user")};sessionStorage.setItem("kj_session",JSON.stringify(session));notice="";audit("login","admin",session.role);renderAdmin()};
  return;
 }
 const views={dashboard:viewDashboard,billing:viewBilling,stock:viewStock,customers:viewCustomers,girvi:()=>viewSimple("girvi"),scheme:()=>viewSimple("scheme"),karigar:()=>viewSimple("karigar"),orders:()=>viewSimple("orders"),alerts:viewAlerts,reports:viewReports,settings:viewSettings};
 $("#app").innerHTML=`<div class="mobile-tabs">${TABS.map(t=>`<button data-tab="${t[0]}" class="${adminTab===t[0]?"active":""}">${t[1]}</button>`).join("")}<button id="logoutM">Logout</button></div>
 <div class="admin-shell"><aside class="sidebar"><a class="brand" href="#/">${logo()}<span><h1 style="font-size:19px;margin:0">${esc(SHOP.shortName)}</h1><p>Ladniya · Madhubani</p></span></a>
 <nav>${TABS.map(t=>`<button data-tab="${t[0]}" class="${adminTab===t[0]?"active":""}"><span class="ic">${t[2]}</span>${t[1]}</button>`).join("")}</nav>
 <div class="side-rate"><div class="fc-label" style="font-size:10.5px;font-weight:800;letter-spacing:.14em;color:var(--muted)">TODAY'S RATE · 22K</div>
 <div class="r">${inr(db.rates.k22)}/g</div><div class="muted" style="font-size:12.5px">Silver ${inr(db.rates.silver)}/g · ${esc(db.rates.updated)}</div>
 <button class="btn gold small" onclick="location.hash='#/'">View Store</button>
 <button class="btn small" id="logout">Logout</button>
 <div class="muted" style="font-size:12.5px;margin-top:8px;text-align:center">${esc(session.name)} · ${esc(session.role)}</div></div></aside>
 <main class="main">${notice?`<div class="notice ${notice.startsWith("Error")?"error":"success"}">${esc(notice)}</div>`:""}<div id="adminView"></div></main></div>`;
 $$("[data-tab]").forEach(b=>b.onclick=()=>{adminTab=b.dataset.tab;notice="";renderAdmin()});
 const doLogout=async()=>{if(LIVE)await window.KJ_API.signOut();session=null;adminLoaded=false;sessionStorage.removeItem("kj_session");renderAdmin()};
 $("#logout").onclick=doLogout;const lm=$("#logoutM");if(lm)lm.onclick=doLogout;
 views[adminTab]();
}
function head(title,sub){return `<div class="page-head"><div><p class="eyebrow">${esc(SHOP.shortName)} · Admin</p><h2>${title}</h2><p class="muted" style="margin:0">${sub}</p></div></div>`}
function viewDashboard(){
 const todayInv=db.invoices.filter(i=>i.date===today()&&!i.deleted);
 const outstanding=db.customers.filter(c=>!c.deleted).reduce((a,c)=>a+customerBalance(c.id),0);
 const low=db.stock.filter(x=>!x.deleted&&x.qty<=2), ready=db.orders.filter(o=>!o.deleted&&o.status==="ready");
 $("#adminView").innerHTML=head("Dashboard","Today at a glance.")+
 ((low.length||ready.length)?`<div class="alert-banner">⚠ ${low.length?low.length+" item(s) low on stock. ":""}${ready.length?ready.length+" repair/order(s) ready for delivery.":""}</div>`:"")+`
 <div class="kpis">
 <div class="kpi"><div class="muted">Today's Sales</div><div class="v">${inr(todayInv.reduce((a,i)=>a+i.total,0))}</div><div class="muted">${todayInv.length} bill(s)</div></div>
 <div class="kpi"><div class="muted">Total Khata Outstanding</div><div class="v">${inr(outstanding)}</div></div>
 <div class="kpi"><div class="muted">Stock Items</div><div class="v">${db.stock.filter(s=>!s.deleted).length}</div><div class="muted">${db.stock.filter(s=>!s.deleted&&s.qty<=2).length} low stock</div></div>
 <div class="kpi"><div class="muted">Offline Queue</div><div class="v">${db.offlineQueue.length}</div><div class="muted">${navigator.onLine?"Online":"Offline — bills will sync later"}</div></div></div>
 <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${[["⚡","Offline billing",db.offlineQueue.length+" queued"],["☁","Backup","Reports → Download"],["✓","Mistake check","On every bill"],["▣","Phone + computer","Same live data"],["☺","Customer links","Private WhatsApp link"]].map(x=>`<div class="card" style="padding:16px"><div class="trust-icon" style="width:38px;height:38px;font-size:17px;margin-bottom:8px">${x[0]}</div><strong>${x[1]}</strong><div class="muted" style="font-size:13px">${x[2]}</div></div>`).join("")}</div>
 <div class="grid" style="margin-top:18px"><div class="card"><h3>Quick Actions</h3><div class="toolbar"><button class="btn" onclick="document.querySelector('[data-tab=billing]').click()">New Bill</button><button class="btn secondary" onclick="document.querySelector('[data-tab=alerts]').click()">Send Alerts</button><button class="btn secondary" onclick="document.querySelector('[data-tab=reports]').click()">Backup / Reports</button></div></div>
 <div class="card"><h3>Today's Rates</h3><p>24K ${inr(db.rates.k24)}/g • 22K ${inr(db.rates.k22)}/g<br>18K ${inr(db.rates.k18)}/g • Silver ${inr(db.rates.silver)}/g</p><p class="muted">Update in Settings & Setup.</p></div></div>
 <h3>Recent Bills</h3>${invoiceTable(db.invoices.filter(i=>!i.deleted).slice(-8).reverse())}`;
}
function invoiceTable(list){
 return `<div class="table-wrap"><table><tr><th>Bill No</th><th>Date</th><th>Customer</th><th>Total</th><th>Paid</th><th>Balance</th><th>Action</th></tr>
 ${list.map(i=>`<tr><td>${esc(i.no)}</td><td>${esc(i.date)}</td><td>${esc(i.customerName)}</td><td>${inr(i.total)}</td><td>${inr(i.paid)}</td><td>${inr(Math.max(0,i.total-i.paid))}</td>
 <td><button class="btn small secondary" data-print="${i.id}">Print A4</button> <button class="btn small whatsapp" data-wa="${i.id}">WhatsApp</button></td></tr>`).join("")||'<tr><td colspan="7">No bills yet.</td></tr>'}</table></div>`;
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
 <p><strong>Invoice No:</strong> ${esc(i.no)} &nbsp;&nbsp; <strong>Date:</strong> ${esc(i.date)}<br>
 <strong>Name:</strong> ${esc(i.customerName)}<br><strong>Address:</strong> ${esc(i.address||"")}</p>
 <table><tr><th>No.</th><th>Description of Goods</th><th>HSN Code</th><th>Qty</th><th>Rate</th><th>Amount</th></tr>
 ${i.items.map((x,idx)=>`<tr><td>${idx+1}</td><td>${esc(x.description)}${x.weight?`<br><small>Weight: ${x.weight} g ${esc(x.purity||"")}</small>`:""}</td><td>${esc(x.hsn)}</td><td>${x.qty}</td><td>${inr(x.rate)}</td><td>${inr(x.amount)}</td></tr>`).join("")}
 </table>
 <div style="display:flex;justify-content:space-between;gap:30px;margin-top:16px;align-items:flex-start">
 <div style="flex:1"><div class="words"><strong>Amount in Words:</strong><br>${esc(amountWords(i.total))}</div>
 <p>Payment Mode: ${esc(i.paymentMode||"")}<br>Paid: ${inr(i.paid)} &nbsp; Balance: ${inr(Math.max(0,i.total-i.paid))}</p></div>
 <table class="totals"><tr><td>TOTAL</td><td>${inr(i.taxable)}</td></tr><tr><td>CGST</td><td>${inr(i.cgst)}</td></tr><tr><td>SGST</td><td>${inr(i.sgst)}</td></tr><tr><td>Round Off</td><td>${inr(i.round)}</td></tr><tr class="grand-row"><td>G. TOTAL</td><td>${inr(i.total)}</td></tr></table></div>
 <div style="display:flex;justify-content:space-between;gap:30px;margin-top:26px"><div class="muted" style="font-size:12.5px">Terms: Goods once sold will be exchanged as per shop policy.<br>Please check weight and purity at delivery.</div>
 <div class="sign" style="margin-top:0">Auth. Signature<br><br>For ${esc(SHOP.name)}</div></div>
 <p style="text-align:center;color:var(--gold);font-weight:700;margin:22px 0 0">Thank you for shopping with us</p>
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
let billRows=[{stockId:"",description:"",hsn:"7113",qty:1,rate:0,gst:3,weight:"",purity:""}];
function viewBilling(){
 const cust=db.customers.filter(c=>!c.deleted), stock=db.stock.filter(s=>!s.deleted&&s.qty>0);
 $("#adminView").innerHTML=head("Billing","GST bill with HSN, CGST/SGST, amount in words, A4 print and WhatsApp bill.")+`
 <form id="billForm"><div class="form">
 <div class="field"><label>Existing Customer</label><select id="billCustomer"><option value="">New / walk-in customer</option>${cust.map(c=>`<option value="${c.id}">${esc(c.name)} — ${esc(c.phone||"")}</option>`).join("")}</select></div>
 <div class="field"><label>Customer Name *</label><input id="billName" required></div>
 <div class="field"><label>Mobile / WhatsApp</label><input id="billPhone" inputmode="tel"></div>
 <div class="field"><label>Address</label><input id="billAddress"></div>
 <div class="field"><label>Payment Mode</label><select id="billMode"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="credit">Credit / Khata</option><option value="mixed">Mixed</option></select></div>
 <div class="field"><label>Amount Paid Now (₹)</label><input id="billPaid" type="number" min="0" step="0.01" value="0"></div>
 </div>
 <h3>Items</h3><div id="billRows"></div>
 <div class="toolbar"><button type="button" class="btn secondary small" id="addRow">+ Add Item</button>
 <label><input type="checkbox" id="simulateOffline"> Simulate offline (test sync queue)</label></div>
 <div class="invoice-preview" id="billSummary"></div>
 <div class="toolbar"><button class="btn gold">Save Bill</button><span class="muted">Mistake-check runs before saving. Balance goes to khata automatically.</span></div></form>
 <h3>Recent Bills</h3>${invoiceTable(db.invoices.filter(i=>!i.deleted).slice(-10).reverse())}`;
 const rowsEl=$("#billRows");
 function drawRows(){
  rowsEl.innerHTML=billRows.map((r,idx)=>`<div class="card" style="margin-bottom:12px"><div class="form">
  <div class="field"><label>From Stock (optional)</label><select data-r="${idx}" data-k="stockId"><option value="">Manual item</option>${stock.map(s=>`<option value="${s.id}" ${r.stockId===s.id?"selected":""}>${esc(s.name)} (${s.qty} left)</option>`).join("")}</select></div>
  <div class="field"><label>Description *</label><input data-r="${idx}" data-k="description" value="${esc(r.description)}" required></div>
  <div class="field"><label>HSN Code *</label><input data-r="${idx}" data-k="hsn" value="${esc(r.hsn)}" required></div>
  <div class="field"><label>Qty *</label><input data-r="${idx}" data-k="qty" type="number" step="0.001" min="0" value="${r.qty}"></div>
  <div class="field"><label>Rate (₹) *</label><input data-r="${idx}" data-k="rate" type="number" step="0.01" min="0" value="${r.rate}"></div>
  <div class="field"><label>GST %</label><select data-r="${idx}" data-k="gst">${[0,3,5,12,18,28].map(g=>`<option ${Number(r.gst)===g?"selected":""}>${g}</option>`).join("")}</select></div>
  <div class="field"><label>Weight (g, jewellery)</label><input data-r="${idx}" data-k="weight" type="number" step="0.001" min="0" value="${esc(r.weight)}"></div>
  <div class="field"><label>Purity</label><input data-r="${idx}" data-k="purity" value="${esc(r.purity)}" placeholder="22K / 18K"></div>
  </div><div class="toolbar"><strong>Amount: ${inr((Number(r.qty)||0)*(Number(r.rate)||0))}</strong>${billRows.length>1?`<button type="button" class="btn small danger" data-delrow="${idx}">Remove</button>`:""}</div></div>`).join("");
  $$("[data-r]",rowsEl).forEach(inp=>inp.oninput=inp.onchange=()=>{const r=billRows[+inp.dataset.r];r[inp.dataset.k]=inp.value;
   if(inp.dataset.k==="stockId"&&inp.value){const s=db.stock.find(x=>x.id===inp.value);Object.assign(r,{description:s.name,hsn:s.hsn,rate:s.rate,gst:s.gst,weight:s.weight||"",purity:s.purity||""});drawRows()}
   summary()});
  $$("[data-delrow]",rowsEl).forEach(b=>b.onclick=()=>{billRows.splice(+b.dataset.delrow,1);drawRows();summary()});
  summary();
 }
 function calc(){
  let taxable=0,cgst=0,sgst=0;
  const items=billRows.map(r=>{const amount=(Number(r.qty)||0)*(Number(r.rate)||0);const tax=amount*(Number(r.gst)||0)/100;taxable+=amount;cgst+=tax/2;sgst+=tax/2;
   return {...r,qty:Number(r.qty),rate:Number(r.rate),gst:Number(r.gst),amount}});
  const raw=taxable+cgst+sgst,total=Math.round(raw);
  return {items,taxable,cgst,sgst,round:total-raw,total};
 }
 function summary(){const c=calc(),paid=Number($("#billPaid").value)||0;
  $("#billSummary").innerHTML=`<strong>Taxable:</strong> ${inr(c.taxable)} &nbsp; <strong>CGST:</strong> ${inr(c.cgst)} &nbsp; <strong>SGST:</strong> ${inr(c.sgst)} &nbsp; <strong>Round Off:</strong> ${inr(c.round)}<br>
  <div class="grand"><span>G. TOTAL</span><span>${inr(c.total)}</span></div><br>
  <span class="muted">${esc(amountWords(c.total))} • Balance after payment: ${inr(Math.max(0,c.total-paid))}</span>`}
 $("#billPaid").oninput=summary;
 $("#billCustomer").onchange=e=>{const c=db.customers.find(x=>x.id===e.target.value);if(c){$("#billName").value=c.name;$("#billPhone").value=c.phone||"";$("#billAddress").value=c.address||""}};
 $("#addRow").onclick=()=>{billRows.push({stockId:"",description:"",hsn:"7113",qty:1,rate:0,gst:3,weight:"",purity:""});drawRows()};
 drawRows(); bindInvoiceActions();
 $("#billForm").onsubmit=e=>{e.preventDefault();const c=calc(),paid=Number($("#billPaid").value)||0;
  const errors=[];
  if(!$("#billName").value.trim())errors.push("Customer name is required.");
  c.items.forEach((r,i)=>{if(!r.description.trim())errors.push(`Item ${i+1}: description missing.`);
   if(!/^\d{4,8}$/.test(String(r.hsn)))errors.push(`Item ${i+1}: HSN must be 4-8 digits.`);
   if(!(r.qty>0))errors.push(`Item ${i+1}: qty must be more than 0.`);
   if(!(r.rate>0))errors.push(`Item ${i+1}: rate must be more than 0.`);
   if(r.stockId){const s=db.stock.find(x=>x.id===r.stockId);if(s&&r.qty>s.qty)errors.push(`Item ${i+1}: only ${s.qty} in stock.`)}});
  if(paid<0||paid>c.total)errors.push("Amount paid cannot be more than bill total.");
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
  billRows=[{stockId:"",description:"",hsn:"7113",qty:1,rate:0,gst:3,weight:"",purity:""}];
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
 $("#adminView").innerHTML=head("Stock","Gold, silver, diamond and bartan stock. Deleted items can be restored.")+`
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
 <div class="toolbar"><button class="btn">Add Item</button></div></form>
 <div class="toolbar"><input type="search" id="stockSearch" placeholder="Search stock..."></div>
 <div class="table-wrap"><table><tr><th>SKU</th><th>Item</th><th>Category</th><th>Purity / HUID</th><th>Weight</th><th>Qty</th><th>Rate</th><th>Status</th><th>Action</th></tr>
 ${list.map(s=>`<tr data-search="${esc((s.name+" "+s.sku+" "+s.category).toLowerCase())}"><td>${esc(s.sku||"-")}</td><td>${esc(s.name)}</td><td>${esc(s.category)}</td><td>${esc(s.purity||"-")} ${esc(s.huid||"")}</td><td>${s.weight||"-"}</td><td>${s.qty} ${s.qty<=2&&!s.deleted?'<span class="badge warn">Low</span>':""}</td><td>${inr(s.rate)}</td><td>${s.deleted?'<span class="badge bad">Deleted</span>':'<span class="badge ok">Active</span>'}</td>
 <td>${s.deleted?`<button class="btn small secondary" data-restore="${s.id}">Restore</button>`:`<button class="btn small danger" data-softdel="${s.id}">Delete</button>`}</td></tr>`).join("")}</table></div>`;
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
 $("#adminView").innerHTML=head("Customers / Khata","Udhaar balance, payments and private account link for every customer.")+`
 <form id="custForm" class="card"><h3>Add Customer</h3><div class="form">
 <div class="field"><label>Name *</label><input name="name" required></div><div class="field"><label>WhatsApp Mobile</label><input name="phone"></div>
 <div class="field"><label>Address</label><input name="address"></div></div><div class="toolbar"><button class="btn">Add Customer</button></div></form>
 <div class="table-wrap" style="margin-top:18px"><table><tr><th>Customer</th><th>Mobile</th><th>Udhaar Balance</th><th>Private Link</th><th>Receive Payment</th></tr>
 ${list.map(c=>`<tr><td><strong>${esc(c.name)}</strong><br><span class="muted">${esc(c.address||"")}</span></td><td>${esc(c.phone||"-")}</td><td><strong>${inr(customerBalance(c.id))}</strong></td>
 <td><button class="btn small secondary" data-copy="${c.id}">Copy Link</button> <a class="btn small gold" href="#/c/${c.token}">Open</a><br><button class="btn small whatsapp" data-sendlink="${c.id}">Send on WhatsApp</button></td>
 <td><form data-pay="${c.id}" style="display:flex;gap:6px"><input name="amount" type="number" min="1" step="0.01" placeholder="₹" style="width:110px;padding:9px;border:1px solid #d0d5dd;border-radius:9px"><button class="btn small">Receive</button></form></td></tr>`).join("")}</table></div>`;
 $("#custForm").onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
  if(LIVE){try{await window.KJ_API.insert("customers",{name:f.name,phone:f.phone||null,address:f.address||null});
   audit("create","customer",f.name);await refreshAdmin("Customer added with private account link.")}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  const c={id:uid("c"),...f,token:token(),deleted:false};db.customers.push(c);audit("create","customer",c.name);notice="Customer added with private account link.";save();renderAdmin()};
 $$("[data-copy]").forEach(b=>b.onclick=async()=>{const c=db.customers.find(x=>x.id===b.dataset.copy);await navigator.clipboard.writeText(customerLink(c));notice="Customer link copied.";renderAdmin()});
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
 girvi:{title:"Girvi",sub:"Mortgage items, loan amount, interest and due date.",key:"girvi",
  fields:[["customerName","Customer Name","text"],["item","Item Description","text"],["weight","Weight (g)","number"],["loan","Loan Amount (₹)","number"],["interest","Interest % / month","number"],["due","Due Date","date"]],
  cols:[["customerName","Customer"],["item","Item"],["weight","Weight"],["loan","Loan",inr],["interest","Interest %"],["due","Due"],["status","Status"]]},
 scheme:{title:"Gold Scheme",sub:"Monthly gold savings scheme instalments.",key:"schemes",
  fields:[["customerName","Customer Name","text"],["monthly","Monthly Amount (₹)","number"],["totalMonths","Total Months","number"],["paidMonths","Paid Months","number"],["nextDue","Next Due","date"]],
  cols:[["customerName","Customer"],["monthly","Monthly",inr],["paidMonths","Paid Months"],["totalMonths","Total Months"],["nextDue","Next Due"],["status","Status"]]},
 karigar:{title:"Karigar",sub:"Gold given to karigar, weight received and making amount.",key:"karigar",
  fields:[["name","Karigar Name","text"],["work","Work Description","text"],["weightGiven","Weight Given (g)","number"],["weightReceived","Weight Received (g)","number"],["amount","Making Amount (₹)","number"],["due","Due Date","date"]],
  cols:[["name","Karigar"],["work","Work"],["weightGiven","Given (g)"],["weightReceived","Received (g)"],["amount","Amount",inr],["due","Due"],["status","Status"]]},
 orders:{title:"Orders / Repair",sub:"Customer orders, repair jobs, advance and ready status.",key:"orders",
  fields:[["customerName","Customer Name","text"],["phone","Mobile","text"],["item","Item / Repair","text"],["advance","Advance (₹)","number"],["estimate","Estimate (₹)","number"],["due","Due Date","date"]],
  cols:[["customerName","Customer"],["phone","Mobile"],["item","Item"],["advance","Advance",inr],["estimate","Estimate",inr],["due","Due"],["status","Status"]]}
};
function viewSimple(kind){
 const cfg=SIMPLE[kind],list=db[cfg.key].slice(0,LIM.pageSize); // paginated in production
 $("#adminView").innerHTML=head(cfg.title,cfg.sub)+`
 <form id="simpleForm" class="card"><h3>Add ${cfg.title}</h3><div class="form">
 ${cfg.fields.map(f=>`<div class="field"><label>${f[1]}</label><input name="${f[0]}" type="${f[2]}" ${f[2]==="number"?'step="0.01" min="0"':""}></div>`).join("")}
 <div class="field"><label>Status</label><select name="status">${kind==="orders"?'<option>received</option><option>in_progress</option><option>ready</option><option>delivered</option>':kind==="karigar"?'<option>given</option><option>in_progress</option><option>received</option><option>paid</option>':'<option>active</option><option>released</option><option>overdue</option>'}</select></div></div>
 <div class="toolbar"><button class="btn">Add</button></div></form>
 <div class="table-wrap" style="margin-top:18px"><table><tr>${cfg.cols.map(c=>`<th>${c[1]}</th>`).join("")}<th>Action</th></tr>
 ${list.map(r=>`<tr>${cfg.cols.map(c=>`<td>${c[2]?c[2](r[c[0]]):esc(r[c[0]]??"-")}</td>`).join("")}
 <td>${r.deleted?`<button class="btn small secondary" data-r="${r.id}">Restore</button>`:`<button class="btn small danger" data-d="${r.id}">Delete</button>`}</td></tr>`).join("")||`<tr><td colspan="${cfg.cols.length+1}">No records yet.</td></tr>`}</table></div>`;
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
 db.customers.filter(c=>!c.deleted&&customerBalance(c.id)>0).forEach(c=>alerts.push({type:"Khata Due",who:c.name,phone:c.phone,msg:`Namaste ${c.name}, your balance at ${SHOP.name} is ${inr(customerBalance(c.id))}. Account link: ${customerLink(c)}`}));
 db.schemes.filter(s=>!s.deleted&&s.status==="active").forEach(s=>{const c=db.customers.find(x=>x.id===s.customerId);alerts.push({type:"Scheme Instalment",who:s.customerName,phone:c&&c.phone,msg:`Namaste ${s.customerName}, your gold scheme instalment of ${inr(s.monthly)} is due on ${s.nextDue}.`})});
 db.girvi.filter(g=>!g.deleted&&g.status==="active").forEach(g=>{const c=db.customers.find(x=>x.id===g.customerId);alerts.push({type:"Girvi Interest / Due",who:g.customerName,phone:c&&c.phone,msg:`Namaste ${g.customerName}, reminder for girvi item (${g.item}), loan ${inr(g.loan)}, due ${g.due}.`})});
 db.orders.filter(o=>!o.deleted&&o.status==="ready").forEach(o=>alerts.push({type:"Repair Ready",who:o.customerName,phone:o.phone,msg:`Namaste ${o.customerName}, your item (${o.item}) is ready at ${SHOP.name}.`}));
 db.stock.filter(s=>!s.deleted&&s.qty<=2).forEach(s=>alerts.push({type:"Low Stock (Shop Only)",who:SHOP.owner,phone:SHOP.whatsapp,msg:`Low stock alert: ${s.name} only ${s.qty} left.`}));
 alerts.push({type:"Daily Rate (Shop Only)",who:SHOP.owner,phone:SHOP.whatsapp,msg:`Today's rates — 24K ${inr(db.rates.k24)}/g, 22K ${inr(db.rates.k22)}/g, 18K ${inr(db.rates.k18)}/g, Silver ${inr(db.rates.silver)}/g.`});
 $("#adminView").innerHTML=head("Alerts & WhatsApp","Free click-to-chat alerts. Automatic WhatsApp API is a paid add-on (per-message cost, approved number).")+
 `<div class="billing-grid"><div class="grid" style="grid-template-columns:1fr">${alerts.map((a,i)=>`<div class="card alert-card ${i===0?"selected":""}" data-alert="${i}"><span class="badge ${a.type.includes("Shop Only")?"warn":"ok"}">${esc(a.type)}</span><h3>${esc(a.who)}</h3><p class="muted" style="white-space:pre-wrap">${esc(a.msg)}</p>
 <a class="btn small whatsapp" target="_blank" rel="noopener" href="${waLink(a.phone,a.msg)}">Send on WhatsApp</a></div>`).join("")}</div>
 <div><div class="wa-phone"><div class="wa-head">${esc(SHOP.shortName)}</div><div class="wa-chat"><div class="wa-bubble" id="waPreview">${esc(alerts[0]?alerts[0].msg:"No alerts right now.")}</div></div></div>
 <div class="card" style="margin-top:16px"><h3 style="margin-top:0">How sending works</h3><p class="muted" style="margin:0">Tap an alert to preview. <strong>Send on WhatsApp</strong> opens WhatsApp with the message ready — free click-to-chat. Automatic WhatsApp API sending is a paid add-on.</p></div></div></div>`;
 $$("[data-alert]").forEach(c=>c.onclick=()=>{$$("[data-alert]").forEach(x=>x.classList.remove("selected"));c.classList.add("selected");
  const a=alerts[+c.dataset.alert];const pv=$("#waPreview");if(pv)pv.textContent=a.msg});
}
function download(name,content,type){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function viewReports(){
 const inv=db.invoices.filter(i=>!i.deleted);
 const gst=inv.reduce((a,i)=>a+i.cgst+i.sgst,0);
 $("#adminView").innerHTML=head("Reports","Sales, GST, khata, stock value, backup and restore.")+`
 <div class="kpis"><div class="kpi"><div class="muted">Total Sales</div><div class="v">${inr(LIVE&&db.totals?db.totals.sales:inv.reduce((a,i)=>a+i.total,0))}</div></div>
 <div class="kpi"><div class="muted">GST Collected</div><div class="v">${inr(LIVE&&db.totals?db.totals.gst:gst)}</div></div>
 <div class="kpi"><div class="muted">Khata Outstanding</div><div class="v">${inr(db.customers.reduce((a,c)=>a+customerBalance(c.id),0))}</div></div>
 <div class="kpi"><div class="muted">Stock Value (rate × qty)</div><div class="v">${inr(db.stock.filter(s=>!s.deleted).reduce((a,s)=>a+s.rate*s.qty,0))}</div></div></div>
 <div class="card"><h3>Backup & Restore</h3><p class="muted">Download a full backup file now. After handover, daily backup connects to the owner's Google Drive (30-day retention). Restore is tested before handover.</p>
 <div class="toolbar"><button class="btn" id="backupBtn">Download Backup (JSON)</button>
 <label class="btn secondary">Restore Backup<input id="restoreFile" type="file" accept="application/json,.gz" hidden></label>
 <button class="btn secondary" id="csvBtn">Export Bills CSV</button>
 <button class="btn secondary" id="syncBtn">Sync Offline Queue (${db.offlineQueue.length})</button></div></div>
 <h3>Latest Bills</h3><p class="muted">Showing latest ${LIM.pageSize} bills. Older bills: use date-range report export (scoped query), never load full history.</p>${invoiceTable([...inv].reverse().slice(0,LIM.pageSize))}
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
function viewSettings(){
 const owner=session.role==="owner";
 $("#adminView").innerHTML=head("Settings & Setup","Daily rates, shop setup, users, costs and production connection status.")+`
 <form id="rateForm" class="card"><h3>Daily Gold / Silver Rates (₹ per gram)</h3><div class="form">
 <div class="field"><label>24K Gold</label><input name="k24" type="number" step="0.01" value="${db.rates.k24}"></div>
 <div class="field"><label>22K Gold</label><input name="k22" type="number" step="0.01" value="${db.rates.k22}"></div>
 <div class="field"><label>18K Gold</label><input name="k18" type="number" step="0.01" value="${db.rates.k18}"></div>
 <div class="field"><label>Silver</label><input name="silver" type="number" step="0.01" value="${db.rates.silver}"></div></div>
 <div class="toolbar"><button class="btn" ${owner?"":"disabled"}>Update Rates</button>${owner?"":'<span class="muted">Owner only</span>'}</div></form>
 <div class="grid" style="margin-top:18px">
 <div class="card"><h3>Shop Details</h3><p>${esc(SHOP.name)}<br>${esc(SHOP.address)}<br>Owner: ${esc(SHOP.owner)}<br>GSTIN: ${SHOP.gstin}<br>WhatsApp: ${SHOP.whatsapp} • ${SHOP.mobile2}</p></div>
 <div class="card"><h3>Users & Roles</h3><p><strong>Owner:</strong> rates, reports, delete/restore, backup, settings.<br><strong>Staff:</strong> billing, stock view, customer payment, orders.</p><p class="muted">Production users are created in client-owned Supabase Auth. Demo passwords must be removed before go-live.</p></div>
 <div class="card"><h3>Setup & Costs</h3><p>Domain: in client's name (approx. ₹750-900/year for .in).<br>Hosting: Cloudflare free plan (client account).<br>Database: Supabase free plan (client account).<br>Code: developer's private GitHub repo.<br>WhatsApp click-to-chat: free. Automatic WhatsApp API: paid add-on.</p></div>
 <div class="card"><h3>Usage Guardrail (Monthly Check)</h3>
 <p>This software is built light: no auto-refresh polling, lists load ${LIM.pageSize} rows at a time,
 photos are compressed to about 100 KB with small thumbnails, and backup is compressed.</p>
 <p><strong>Owner check once a month:</strong> Supabase dashboard → Usage. Healthy for one shop:
 egress under 500 MB/month, database under 100 MB, storage under 200 MB.
 If any number crosses half the free limit (egress 2.5 GB), inform the developer before it grows.</p></div>
 <div class="card"><h3>Connection Status</h3><p>Mode: <strong>${LIVE?"Supabase connected (live)":"Demo / local mode"}</strong><br>Google Drive backup: <strong>${CFG.backup.googleDriveEnabled?"Connected":"To connect at handover"}</strong></p>
 <p class="muted">See README for client Gmail, Supabase, Cloudflare, domain and Drive setup steps.</p></div></div>`;
 $("#rateForm").onsubmit=async e=>{e.preventDefault();if(!owner)return;const f=Object.fromEntries(new FormData(e.target));
  const rates={k24:Number(f.k24),k22:Number(f.k22),k18:Number(f.k18),silver:Number(f.silver),updated:today()};
  if(LIVE){try{await window.KJ_API.update("shop_settings",1,{rate_24k:rates.k24,rate_22k:rates.k22,rate_18k:rates.k18,rate_silver:rates.silver,rate_updated_at:new Date().toISOString(),updated_at:new Date().toISOString()});
   db.rates=rates;audit("update","rates",today());notice="Rates updated on showroom and ticker.";renderAdmin()}catch(err){notice="Error: "+err.message;renderAdmin()}return}
  db.rates=rates;audit("update","rates",today());notice="Rates updated on showroom and ticker.";save();renderAdmin()};
}
function route(){
 notice="";
 const h=location.hash||"#/";
 if(h.startsWith("#/c/"))renderCustomer(decodeURIComponent(h.slice(4)));
 else if(h.startsWith("#/admin"))renderAdmin();
 else renderHome();
 window.scrollTo(0,0);
}
window.addEventListener("hashchange",route);
window.addEventListener("online",()=>{if(db.offlineQueue.length&&session){notice="Internet is back. Sync offline bills from Reports.";if(location.hash.startsWith("#/admin"))renderAdmin()}});
save();route();
if(LIVE){window.KJ_API.publicRates().then(r=>{if(!r)return;
 db.rates={k24:num(r.rate_24k),k22:num(r.rate_22k),k18:num(r.rate_18k),silver:num(r.rate_silver),
  updated:r.rate_updated_at?String(r.rate_updated_at).slice(0,10):"—"};
 if(!location.hash.startsWith("#/admin")&&!location.hash.startsWith("#/c/"))renderHome();
}).catch(()=>{/* rates stay blank until owner sets them; showroom still loads */})}
})();
