// Store D1 preview API. No client-supplied SQL, private tables never exposed to guests.
import { auth, publicProduct } from './admin-api.mjs';
import { isTrustedStoreOrigin } from './store-cors.mjs';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const bad=(message,status=400)=>Object.assign(new Error(message),{status});
const assert=(v,msg='Invalid request')=>{if(!v)throw bad(msg)};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const str=(v,max,min=1)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
const num=(v,min=0,max=1e10)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const bool=v=>typeof v==='boolean';
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const now=()=>new Date().toISOString();
const timestamp=c=>"julianday(CASE WHEN substr("+c+",-3)='+00' THEN substr("+c+",1,length("+c+")-3)||'Z' ELSE "+c+" END)";
const sql=(db,q,...args)=>db.prepare(q).bind(...args);
const all=async(db,q,...args)=>(await sql(db,q,...args).all()).results;
const first=(db,q,...args)=>sql(db,q,...args).first();
const run=(db,q,...args)=>sql(db,q,...args).run();
const toISO=v=>new Date(v).toISOString();
const success=(data=null,count)=>({data,error:null,...(count===undefined?{}:{count})});
const tableMap={products:'sp_catalog_products',sp_flash_sales:'sp_flash_sales',sp_daily_deals:'sp_daily_deals',store_flash_sale:'store_flash_sale',store_promotions:'store_promotions',store_reviews:'store_reviews',store_customer_feedback:'store_customer_feedback'};
const pk={products:'id',sp_flash_sales:'product_id',sp_daily_deals:'product_id',store_reviews:'id',store_customer_feedback:'id',store_promotions:'id'};
const normalize=(t,r)=>{if(t==='products')return publicProduct(r);const p={...r};for(const k of ['enabled','approved'])if(k in p)p[k]=!!p[k];if(t==='store_promotions'){for(const k of ['coupon','combo'])try{p[k]=JSON.parse(p[k])}catch{p[k]=k==='combo'?[]:{}}}return p};
function eq(q,k){return q.filters?.find(f=>f.op==='eq'&&f.key===k)?.value}
function shape(q,rows,count){if(q.single){if(rows.length!==1){if(q.single==='maybe'&&!rows.length)return success(null,count);throw bad('Expected one record',404)}return success(rows[0],count)}return success(rows,count)}
function publicTable(t){return ['products','sp_flash_sales','sp_daily_deals','store_flash_sale','store_promotions','store_reviews','store_customer_feedback'].includes(t)}
async function readTable(db,q,owner){
 const t=q.table;
 if(t==='store_admins'){if(!owner)throw bad('Owner access required',403);return shape(q,[{user_id:'cloudflare-owner'}])}
 if(t==='sp_upi_payment_proofs'){if(!owner)throw bad('Owner access required',403);assert(uuid(eq(q,'request_id')));return shape(q,await all(db,'SELECT screenshot FROM sp_upi_payment_proofs WHERE request_id=?',eq(q,'request_id')))}
 if(t==='sp_customer_requests'){
  if(!owner)throw bad('Owner access required',403);
  let where='1=1',args=[];
  if(q.columns?.includes('!inner'))where+=' AND p.request_id IS NOT NULL';
  else if(q.filters?.some(f=>f.op==='in'&&f.key==='status'))where+=" AND r.status IN ('new','confirmed')";
  else if(q.or){
   const m=q.or.match(/^and\(created_at\.gte\.([^,]+),created_at\.lt\.([^,]+)\),and\(paid_at\.gte\.([^,]+),paid_at\.lt\.([^,]+)\)$/);
   assert(m&&m.slice(1).every(iso),'Invalid month filter');where+=' AND (('+timestamp('r.created_at')+'>=julianday(?) AND '+timestamp('r.created_at')+'<julianday(?)) OR ('+timestamp('r.paid_at')+'>=julianday(?) AND '+timestamp('r.paid_at')+'<julianday(?)))';args.push(...m.slice(1));
  }
  const kind=eq(q,'kind');if(kind){assert(['order','repair'].includes(kind));where+=' AND r.kind=?';args.push(kind)}
  const join=' FROM sp_customer_requests r LEFT JOIN sp_upi_payment_proofs p ON r.id=p.request_id WHERE '+where;
  const count=(await first(db,'SELECT COUNT(*) n'+join,...args)).n;
  const skip=Number.isInteger(q.range?.[0])?Math.max(0,q.range[0]):0;
  const rows=await all(db,'SELECT r.*,p.claimed_amount AS proof_amount,p.utr AS proof_utr,p.submitted_at AS proof_submitted,p.verified_at AS proof_verified,p.verified_amount AS proof_received'+join+' ORDER BY '+timestamp('r.created_at')+' DESC LIMIT 20 OFFSET ?',...args,skip);
  return success(rows.map(({proof_amount,proof_utr,proof_submitted,proof_verified,proof_received,...r})=>({...r,sp_upi_payment_proofs:proof_amount==null?null:{claimed_amount:proof_amount,utr:proof_utr,submitted_at:proof_submitted,verified_at:proof_verified,verified_amount:proof_received}})),count);
 }
 assert(publicTable(t),'Unknown table');
 const name=tableMap[t];let where='1=1',args=[],order='',limit='';
 if(t==='products')order=' ORDER BY created_at DESC';
 if(['sp_flash_sales','sp_daily_deals','store_flash_sale'].includes(t)){order=' ORDER BY ends_at';if(!owner||eq(q,'enabled')===true)where+=' AND enabled=1'}
 if(t==='store_promotions')where+=' AND id=1';
 if(['store_reviews','store_customer_feedback'].includes(t)){
  if(!owner||eq(q,'approved')===true)where+=' AND approved=1';
  if(t==='store_reviews'&&eq(q,'product_id')!==undefined){assert(uuid(eq(q,'product_id')));where+=' AND product_id=?';args.push(eq(q,'product_id'))}
  if(!owner&&t==='store_reviews'&&eq(q,'product_id')===undefined)throw bad('Product required');
  order=' ORDER BY created_at DESC';limit=' LIMIT '+(owner?100:30);
 }
 const cols=!owner&&t==='store_reviews'?'product_id,display_name,rating,body,created_at':!owner&&t==='store_customer_feedback'?'display_name,rating,body,experience,created_at':'*';
 return shape(q,(await all(db,'SELECT '+cols+' FROM '+name+' WHERE '+where+order+limit,...args)).map(r=>normalize(t,r)));
}
async function publicLimit(db,req,e,action,limit){
 assert(typeof e.SP_SESSION_SECRET==='string'&&e.SP_SESSION_SECRET.length>=32,'Store unavailable');
 // Fixed window, hashed IP. Purge old counters to keep storage bounded.
 await run(db,'CREATE TABLE IF NOT EXISTS sp_d1_public_limits (k TEXT PRIMARY KEY, bucket INTEGER NOT NULL, n INTEGER NOT NULL)');
 const b=Math.floor(Date.now()/600000),ip=req.headers.get('cf-connecting-ip')||'unknown';
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(e.SP_SESSION_SECRET+'|'+ip+'|'+action+'|'+b));
 const k=Array.from(new Uint8Array(bytes),a=>a.toString(16).padStart(2,'0')).join('');
 const row=await first(db,'INSERT INTO sp_d1_public_limits(k,bucket,n) VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n',k,b);
 if(row.n>limit)throw bad('Too many requests. Try again in 10 minutes.',429);
 if(row.n===1)await run(db,'DELETE FROM sp_d1_public_limits WHERE bucket<?',b-6);
}
async function excluded(db,b){return uuid(b)&&!!(await first(db,'SELECT 1 AS yes FROM sp_excluded_visitor_browsers_v1 WHERE browser_id=?',b))}
const kinds=['order','repair'],states=['new','confirmed','completed','cancelled'];
function requestValues(v,manual){
 assert(uuid(v.id)&&kinds.includes(v.kind)&&str(v.customer_name,80)&&/^\d{10}$/.test(v.phone||'')&&str(v.details,12000),'Check your name, phone and request details');
 return [v.id,v.kind,v.customer_name.trim(),v.phone,v.details.trim(),manual?'manual':'website',manual&&iso(v.created_at)?toISO(v.created_at):now(),'new',0,null];
}
const requestInsert='INSERT INTO sp_customer_requests(id,kind,customer_name,phone,details,source,created_at,status,paid_amount,paid_at) VALUES(?,?,?,?,?,?,?,?,?,?)';
async function submitRequest(db,p,upi){
 const v={id:p.p_id,kind:upi?'order':p.p_kind,customer_name:p.p_customer_name,phone:p.p_phone,details:p.p_details};
 const vals=requestValues(v,false);
 const prev=await first(db,'SELECT kind,customer_name,phone,details FROM sp_customer_requests WHERE id=?',v.id);
 if(prev){assert(prev.kind===v.kind&&prev.customer_name===vals[2]&&prev.phone===vals[3]&&prev.details===vals[4],'Request ID already used');if(upi){const proof=await first(db,'SELECT claimed_amount,utr FROM sp_upi_payment_proofs WHERE request_id=?',v.id);assert(proof&&Number(proof.claimed_amount)===p.p_amount&&proof.utr===p.p_utr,'Payment proof differs; contact the shop')}return success(v.id)}
 if(!upi){await run(db,requestInsert,...vals);return success(v.id)}
 assert(num(p.p_amount,.01)&&/^[A-Z0-9]{6,40}$/.test(p.p_utr||'')&&typeof p.p_screenshot==='string'&&p.p_screenshot.length<=850000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.p_screenshot),'Check UPI amount, UTR and compressed screenshot');
 await db.batch([sql(db,requestInsert,...vals),sql(db,'INSERT INTO sp_upi_payment_proofs(request_id,claimed_amount,utr,screenshot,submitted_at) VALUES(?,?,?,?,?)',v.id,p.p_amount,p.p_utr,p.p_screenshot,now())]);return success(v.id)
}
async function mutateTable(db,q,owner,req,e){
 const t=q.table,v=q.values||{},op=q.op,id=eq(q,pk[t]||'id');
 if(!owner){
  if(op!=='insert')throw bad('Owner access required',403);
  if(t==='store_events'){
   if(await excluded(db,q.browserId))return success();
   assert(['visit','product_view','whatsapp_click'].includes(v.event_type)&&(v.product_id==null||uuid(v.product_id)));
   await publicLimit(db,req,e,'events',100);await run(db,'INSERT INTO store_events(event_type,product_id,created_at) VALUES(?,?,?)',v.event_type,v.product_id||null,now());return success();
  }
  if(['store_reviews','store_customer_feedback'].includes(t)){
   await publicLimit(db,req,e,'reviews',5);assert(str(v.display_name,50)&&str(v.body,500)&&Number.isInteger(v.rating)&&num(v.rating,1,5),'Check review fields');
   if(t==='store_reviews'){assert(uuid(v.product_id)&&await first(db,'SELECT id FROM sp_catalog_products WHERE id=?',v.product_id),'Product unavailable');await run(db,'INSERT INTO store_reviews(product_id,display_name,rating,body,approved,created_at) VALUES(?,?,?,?,0,?)',v.product_id,v.display_name.trim(),v.rating,v.body.trim(),now())}
   else{assert(['Shopping','Mobile repair','Delivery','Other'].includes(v.experience));await run(db,'INSERT INTO store_customer_feedback(display_name,rating,body,experience,approved,created_at) VALUES(?,?,?,?,0,?)',v.display_name.trim(),v.rating,v.body.trim(),v.experience,now())}
   return success();
  }
  throw bad('Owner access required',403);
 }
 if(t==='products'&&op==='delete'){assert(uuid(id));await run(db,'DELETE FROM sp_catalog_products WHERE id=?',id);return success()}
 if(['sp_flash_sales','sp_daily_deals'].includes(t)){
  assert(op==='insert'||uuid(id));const productId=op==='insert'?v.product_id:id;assert(uuid(productId));const name=tableMap[t];
  if(op==='delete'){const r=await first(db,'DELETE FROM '+name+' WHERE product_id=? RETURNING product_id',productId);return shape(q,r?[r]:[])}
  if(op==='update'&&Object.keys(v).length===1&&v.enabled===false){const r=await first(db,'UPDATE '+name+' SET enabled=0 WHERE product_id=? RETURNING product_id',productId);return shape(q,r?[r]:[])}
  assert(v.product_id===productId&&bool(v.enabled)&&iso(v.starts_at)&&iso(v.ends_at)&&Date.parse(v.ends_at)>Date.parse(v.starts_at),'Invalid offer dates');
  const product=await first(db,'SELECT price,in_stock FROM sp_catalog_products WHERE id=?',productId);assert(product&&product.in_stock,'Product unavailable');
  let cols=['enabled','starts_at','ends_at'],values=[Number(v.enabled),toISO(v.starts_at),toISO(v.ends_at)];
  if(t==='sp_flash_sales'){assert(Number.isInteger(v.percent_off)&&num(v.percent_off,1,99)&&(v.fixed_price===null||num(v.fixed_price,.01,product.price)));cols.push('percent_off','fixed_price');values.push(v.percent_off,v.fixed_price)}
  else{assert(num(v.offer_price,.01)&&v.offer_price<product.price);cols.push('offer_price');values.push(v.offer_price)}
  let r;if(op==='insert')r=await first(db,'INSERT INTO '+name+'(product_id,'+cols.join(',')+') VALUES('+Array(cols.length+1).fill('?').join(',')+') RETURNING product_id',productId,...values);
  else{assert(op==='update');r=await first(db,'UPDATE '+name+' SET '+cols.map(k=>k+'=?').join(',')+' WHERE product_id=? RETURNING product_id',...values,productId)}
  return shape(q,r?[r]:[]);
 }
 if(t==='store_promotions'&&op==='update'){
  assert(id===1);let field=Object.keys(v)[0];assert(Object.keys(v).length===1&&['coupon','combo'].includes(field));
  if(field==='coupon'){const c=v.coupon;assert(c&&bool(c.enabled)&&typeof c.code==='string'&&c.code.length<=24&&Number.isInteger(c.percent)&&num(c.percent,1,99)&&num(c.minimum));if(c.enabled)assert(/^[A-Z0-9_-]{2,24}$/.test(c.code))}
  else{assert(Array.isArray(v.combo)&&v.combo.length<=100);for(const c of v.combo){assert(c&&str(c.id,100)&&uuid(c.first)&&uuid(c.second)&&c.first!==c.second&&num(c.price,.01)&&bool(c.enabled))}}
  // Compare canonical serialized current list when supplied by the browser.
  const old=await first(db,'SELECT coupon,combo FROM store_promotions WHERE id=1');assert(old,'Promotions row missing');
  if(eq(q,'combo')!==undefined){let current;try{current=JSON.stringify(JSON.parse(old.combo))}catch{current='[]'}if(current!==eq(q,'combo'))return shape(q,[])}
  const r=await first(db,'UPDATE store_promotions SET '+field+'=? WHERE id=1 AND '+field+'=? RETURNING id',JSON.stringify(v[field]),old[field]);return shape(q,r?[r]:[]);
 }
 if(['store_reviews','store_customer_feedback'].includes(t)&&op==='update'){
  assert(Number.isSafeInteger(id)&&Object.keys(v).length===1&&bool(v.approved));await run(db,'UPDATE '+tableMap[t]+' SET approved=? WHERE id=?',Number(v.approved),id);return success();
 }
 if(t==='sp_customer_requests'){
  if(op==='insert'){await run(db,requestInsert,...requestValues(v,true));return success()}
  assert(op==='update'&&uuid(id)&&states.includes(v.status)&&num(v.paid_amount));
  assert(v.status==='completed'?(v.paid_amount===0?v.paid_at==null:iso(v.paid_at)&&Date.parse(v.paid_at)<=Date.now()+43200000):v.paid_amount===0&&v.paid_at===null);
  const r=await first(db,'UPDATE sp_customer_requests SET status=?,paid_amount=?,paid_at=? WHERE id=? RETURNING id',v.status,v.paid_amount,v.paid_at?toISO(v.paid_at):null,id);return shape(q,r?[r]:[]);
 }
 if(t==='sp_upi_payment_proofs'&&op==='update'){
  const reqid=eq(q,'request_id');assert(uuid(reqid)&&num(v.verified_amount,.01));
  const r=await first(db,'UPDATE sp_upi_payment_proofs SET verified_at=?,verified_amount=?,verified_by=? WHERE request_id=? AND verified_at IS NULL RETURNING request_id',now(),v.verified_amount,'cloudflare-owner',reqid);return shape(q,r?[r]:[]);
 }
 throw bad('Unsupported change');
}
async function rpc(db,q,owner,req,e){
 const p=q.params||{},name=q.name;
 if(name==='store_customer_feedback_summary')return success(await all(db,'SELECT COUNT(*) review_count,COALESCE(AVG(rating),0) average_rating FROM store_customer_feedback WHERE approved=1'));
 if(name==='sp_public_trending_products')return success(await all(db,"SELECT product_id,COUNT(*) event_count FROM store_events WHERE event_type='product_view' AND product_id IS NOT NULL GROUP BY product_id ORDER BY event_count DESC LIMIT 8"));
 if(name==='sp_public_visitor_count')return success((await first(db,'SELECT COUNT(*) n FROM sp_customer_visits_v1 v WHERE NOT EXISTS (SELECT 1 FROM sp_excluded_visitor_browsers_v1 x WHERE x.browser_id=v.browser_id)')).n);
 if(name==='sp_track_repair_status'){
  await publicLimit(db,req,e,'repair-status',15);
  assert(uuid(p.p_id)&&typeof p.p_phone==='string'&&/^\d{10}$/.test(p.p_phone),'Enter your full repair booking ID and 10-digit mobile number');
  const row=await first(db,"SELECT status FROM sp_customer_requests WHERE id=? AND phone=? AND kind='repair'",p.p_id.toLowerCase(),p.p_phone);
  return success(row&&states.includes(row.status)?{status:row.status}:null);
 }
 if(name==='sp_submit_customer_request'||name==='sp_submit_upi_order'){await publicLimit(db,req,e,'orders',12);return submitRequest(db,p,name==='sp_submit_upi_order')}
 if(name==='sp_record_customer_visit_v1'){
  assert(uuid(p.p_browser_id)&&uuid(p.p_visit_id));if(await excluded(db,p.p_browser_id))return success(true);await publicLimit(db,req,e,'visits',40);
  await run(db,'INSERT INTO sp_customer_visits_v1(visit_id,browser_id,visited_at) VALUES(?,?,?) ON CONFLICT(visit_id) DO NOTHING',p.p_visit_id,p.p_browser_id,now());return success(true);
 }
 if(name==='sp_share_visitor_city_v1'||name==='sp_share_visitor_name_v1'){
  assert(uuid(p.p_browser_id)&&uuid(p.p_visit_id));if(await excluded(db,p.p_browser_id))return success(false);await publicLimit(db,req,e,'profile',15);
  const city=name==='sp_share_visitor_city_v1',value=city?p.p_city:p.p_name;assert(str(value,80)&&/^[-\p{L}\p{M} .,()/]+$/u.test(value),'Enter only a name or city');
  const row=await first(db,'UPDATE sp_customer_visits_v1 SET '+(city?'visitor_city':'customer_name')+'=? WHERE visit_id=? AND browser_id=? RETURNING visit_id',value.trim(),p.p_visit_id,p.p_browser_id);return success(!!row);
 }
 if(!owner)throw bad('Owner access required',403);
 if(name==='store_event_summary')return success(await all(db,'SELECT event_type,product_id,COUNT(*) event_count FROM store_events GROUP BY event_type,product_id'));
 if(name==='sp_monthly_request_summary'){
  assert(/^\d{4}-\d{2}-01$/.test(p.p_month||'')&&iso(p.p_month));const [y,m]=p.p_month.split('-').map(Number);assert(m>=1&&m<=12);
  const lo=new Date(Date.UTC(y,m-1,1)-19800000).toISOString(),hi=new Date(Date.UTC(y,m,1)-19800000).toISOString(),created=timestamp('created_at'),paid=timestamp('paid_at');
  const r=await first(db,`SELECT COALESCE(SUM(kind='order' AND ${created}>=julianday(?) AND ${created}<julianday(?)),0) order_requests, COALESCE(SUM(kind='repair' AND ${created}>=julianday(?) AND ${created}<julianday(?)),0) repair_requests, COALESCE(SUM(CASE WHEN kind='order' AND status='completed' AND ${paid}>=julianday(?) AND ${paid}<julianday(?) THEN paid_amount ELSE 0 END),0) order_revenue, COALESCE(SUM(CASE WHEN kind='repair' AND status='completed' AND ${paid}>=julianday(?) AND ${paid}<julianday(?) THEN paid_amount ELSE 0 END),0) repair_revenue, COALESCE(SUM(status='new'),0) new_requests, COALESCE(SUM(status='confirmed'),0) confirmed_requests, COALESCE(SUM(status='completed' AND ${created}>=julianday(?) AND ${created}<julianday(?)),0) completed_requests, COALESCE(SUM(status='cancelled' AND ${created}>=julianday(?) AND ${created}<julianday(?)),0) cancelled_requests FROM sp_customer_requests`,...Array.from({length:6},()=>[lo,hi]).flat());return success([r])
 }
 if(name==='sp_admin_customer_visitors_v2'){
  const rows=await all(db,`WITH visits AS (SELECT * FROM sp_customer_visits_v1 v WHERE NOT EXISTS (SELECT 1 FROM sp_excluded_visitor_browsers_v1 x WHERE x.browser_id=v.browser_id)), ranked AS (SELECT *,ROW_NUMBER() OVER(PARTITION BY browser_id ORDER BY visited_at DESC) rn,COUNT(*) OVER(PARTITION BY browser_id) visit_count,MIN(visited_at) OVER(PARTITION BY browser_id) first_visit FROM visits), grouped AS (SELECT COALESCE(customer_name,'Guest · '||substr(browser_id,1,8)) customer_name,customer_email,first_visit,visited_at last_visit,visit_count,visitor_city latest_city,0 signed_in FROM ranked WHERE rn=1) SELECT *,COUNT(*) OVER() total_visitors,SUM(visit_count) OVER() total_visits,0 total_signed_in,SUM(latest_city IS NOT NULL) OVER() total_shared FROM grouped ORDER BY last_visit DESC LIMIT 1000`);return success(rows.map(r=>({...r,signed_in:false})));
 }
 if(name==='sp_admin_exclude_visitor_browser_v1'){assert(uuid(p.p_browser_id));await run(db,'INSERT INTO sp_excluded_visitor_browsers_v1(browser_id,excluded_at) VALUES(?,?) ON CONFLICT(browser_id) DO NOTHING',p.p_browser_id,now());return success(true)}
 throw bad('Unknown action',404);
}
export async function handleStore(req,e,seedOnce){
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(!isTrustedStoreOrigin(req))return json({error:'Cross-origin requests are not allowed'},403);
 try{
  const owner=await auth(req,e),length=Number(req.headers.get('content-length')||0);if(length>1000000)throw bad('Request too large',413);
  const raw=await req.text();if(raw.length>1000000)throw bad('Request too large',413);
  const q=JSON.parse(raw);assert(q&&typeof q==='object');if(q.owner&&!owner)throw bad('Sign in to continue',401);
  if(q.op==='session')return json(owner?success({id:'cloudflare-owner',email:'Cloudflare owner'}):{data:null,error:'Sign in to continue'},owner?200:401);
  if(q.table==='products')await seedOnce(e.DB);
  const out=q.op==='rpc'?await rpc(e.DB,q,owner,req,e):q.op==='select'?await readTable(e.DB,q,owner):await mutateTable(e.DB,q,owner,req,e);return json(out);
 }catch(err){if(err.status)return json({error:err.message},err.status);if(err instanceof SyntaxError)return json({error:'Invalid JSON'},400);console.error('D1 store operation failed');return json({error:'Could not complete database operation'},503)}
}
