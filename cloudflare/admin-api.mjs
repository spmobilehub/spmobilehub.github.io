// D1 staging administration. Never put the password or signing secret in source.
const enc=new TextEncoder();
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const fail=(message,status=400)=>json({error:message},status);
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const ready=e=>typeof e.SP_ADMIN_PASSWORD==='string'&&e.SP_ADMIN_PASSWORD.length>=16&&typeof e.SP_SESSION_SECRET==='string'&&e.SP_SESSION_SECRET.length>=32;
const key=e=>crypto.subtle.importKey('raw',enc.encode(e.SP_SESSION_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
async function sign(e){const body=b64(enc.encode(JSON.stringify({aud:'sp-d1-admin',exp:Date.now()+60*60*1000,nonce:crypto.randomUUID()})));return body+'.'+b64(await crypto.subtle.sign('HMAC',await key(e),enc.encode(body)));}
export async function auth(req,e){if(!ready(e))return false;try{const t=(req.headers.get('authorization')||'').match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];if(!t)return false;const [body,signature]=t.split('.');if(!await crypto.subtle.verify('HMAC',await key(e),un64(signature),enc.encode(body)))return false;const m=JSON.parse(new TextDecoder().decode(un64(body)));return m.aud==='sp-d1-admin'&&m.exp>Date.now();}catch{return false;}}
async function digest(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));}
async function same(a,b){const [x,y]=await Promise.all([digest(a),digest(b)]);let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;}
const validId=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const SELECT="SELECT id,name,price,category,in_stock,photo_path,description,created_at,sp_year_end_price FROM sp_catalog_products ORDER BY name";
async function body(req,max=420000){const len=Number(req.headers.get('content-length')||0);if(len>max)throw Error('Request too large');const s=await req.text();if(s.length>max)throw Error('Request too large');return JSON.parse(s);}
const imgPath=p=>p&&/^d1-[0-9a-f-]{36}\.webp$/i.test(p)?'/api/images/'+p:'./product-images/'+encodeURIComponent(p||'')+'.webp';
export function publicProduct(p){return {...p,in_stock:!!p.in_stock,photo:imgPath(p.photo_path)}}
async function login(req,e){if(!ready(e))return fail('Admin secrets are not configured',503);let data;try{data=await body(req,2048);}catch{return fail('Invalid request');}if(typeof data.password!=='string'||data.password.length>512)return fail('Invalid password',401);
 const db=e.DB;await db.prepare("CREATE TABLE IF NOT EXISTS sp_d1_admin_attempts (attempt_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL)").run();
 const ip=req.headers.get('cf-connecting-ip')||'unknown',window=Math.floor(Date.now()/600000);
 const attemptKey=b64(await digest(e.SP_SESSION_SECRET+'|'+ip+'|'+window));
 const row=await db.prepare("INSERT INTO sp_d1_admin_attempts(attempt_key,attempts) VALUES(?,1) ON CONFLICT(attempt_key) DO UPDATE SET attempts=attempts+1 RETURNING attempts").bind(attemptKey).first();
 if(!row||row.attempts>10)return fail('Too many attempts. Try again in 10 minutes.',429);
 if(!await same(data.password,e.SP_ADMIN_PASSWORD))return fail('Incorrect password',401);
 return json({token:await sign(e),expiresIn:3600});}
async function saveProduct(req,e){let p;try{p=await body(req)}catch{return fail('Invalid or oversized request')}
 if(!p||typeof p.name!=='string'||!p.name.trim()||p.name.length>180||typeof p.category!=='string'||!p.category.trim()||p.category.length>100||typeof p.description!=='string'||p.description.length>12000||!Number.isFinite(p.price)||p.price<0||p.price>1000000||typeof p.in_stock!=='boolean'||(p.sp_year_end_price!==null&&(!Number.isFinite(p.sp_year_end_price)||p.sp_year_end_price<0||p.sp_year_end_price>p.price)))return fail('Check product details and prices');
 if(p.id!==null&&!validId(p.id))return fail('Invalid product ID');
 const db=e.DB,id=p.id||crypto.randomUUID();let current=null;if(p.id){current=await db.prepare('SELECT photo_path,created_at FROM sp_catalog_products WHERE id=?').bind(id).first();if(!current)return fail('Product not found',404);}
 let photo=current?.photo_path||null;const changes=[];
 if(p.image!==null&&p.image!==undefined){if(typeof p.image!=='string'||p.image.length>350000||! /^[A-Za-z0-9+/]+={0,2}$/.test(p.image))return fail('Invalid photo');
 let decoded;try{decoded=atob(p.image)}catch{return fail('Invalid photo')};if(decoded.length>260000||decoded.length<16||decoded.slice(0,4)!=='RIFF'||decoded.slice(8,12)!=='WEBP')return fail('Choose a WebP photo under 260KB');
 await db.prepare("CREATE TABLE IF NOT EXISTS sp_catalog_images (id TEXT PRIMARY KEY, image_base64 TEXT NOT NULL)").run();photo='d1-'+crypto.randomUUID()+'.webp';changes.push(db.prepare('INSERT INTO sp_catalog_images (id,image_base64) VALUES (?,?)').bind(photo,p.image));}
 if(!photo)return fail('A new product requires a photo');
 const created=current?.created_at||new Date().toISOString();changes.push(db.prepare('INSERT INTO sp_catalog_products (id,name,price,category,in_stock,photo_path,description,created_at,sp_year_end_price) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,price=excluded.price,category=excluded.category,in_stock=excluded.in_stock,photo_path=excluded.photo_path,description=excluded.description,sp_year_end_price=excluded.sp_year_end_price').bind(id,p.name.trim(),p.price,p.category.trim(),p.in_stock?1:0,photo,p.description,created,p.sp_year_end_price));
 await db.batch(changes);return json({ok:true,id});}
// Atomic photo-only compare-and-set: do not overwrite concurrent price or stock edits.
async function savePhoto(req,e){
 let p;try{p=await body(req)}catch{return fail('Invalid or oversized request')}
 if(!validId(p.id)||!(p.previous===null||typeof p.previous==='string')||typeof p.image!=='string'||p.image.length>350000||! /^[A-Za-z0-9+/]+={0,2}$/.test(p.image))return fail('Invalid photo');
 let decoded;try{decoded=atob(p.image)}catch{return fail('Invalid photo')};if(decoded.length>260000||decoded.length<16||decoded.slice(0,4)!=='RIFF'||decoded.slice(8,12)!=='WEBP')return fail('Choose a WebP photo under 260KB');
 const db=e.DB,photo='d1-'+crypto.randomUUID()+'.webp';
 await db.prepare("CREATE TABLE IF NOT EXISTS sp_catalog_images (id TEXT PRIMARY KEY, image_base64 TEXT NOT NULL)").run();
 const results=await db.batch([
  db.prepare('INSERT INTO sp_catalog_images (id,image_base64) SELECT ?,? WHERE EXISTS (SELECT id FROM sp_catalog_products WHERE id=? AND photo_path IS ?)').bind(photo,p.image,p.id,p.previous),
  db.prepare('UPDATE sp_catalog_products SET photo_path=? WHERE id=? AND photo_path IS ?').bind(photo,p.id,p.previous)
 ]);
 if(!results[1]?.meta?.changes)return fail('Product photo changed elsewhere; reload and try again',409);
 return json({ok:true,id:p.id});
}
const IMPORT_TABLES=['store_admins','products','store_flash_sale','store_promotions','store_events','store_reviews','store_customer_feedback','sp_customer_requests','sp_flash_sales','sp_reward_cards','sp_reward_ledger','sp_customer_visits_v1','sp_excluded_visitor_browsers_v1','sp_daily_deals','sp_reward_stamp_requests','sp_upi_payment_proofs'];
export async function handleAdmin(req,e,seedOnce){const path=new URL(req.url).pathname;try{
 if(path==='/api/admin/login'&&req.method==='POST')return await login(req,e);
 if(!await auth(req,e))return fail('Sign in to continue',401);
 if(path==='/api/admin/products'&&req.method==='GET'){await seedOnce(e.DB);const r=await e.DB.prepare(SELECT).all();return json({products:r.results.map(publicProduct)});}
 if(path==='/api/admin/product-photo'&&req.method==='PUT'){await seedOnce(e.DB);return await savePhoto(req,e);}
 if(path==='/api/admin/products'&&req.method==='PUT'){await seedOnce(e.DB);return await saveProduct(req,e);}
 if(path==='/api/admin/import-status'&&req.method==='GET'){const result={};for(const n of IMPORT_TABLES){try{const r=await e.DB.prepare('SELECT COUNT(*) AS n FROM sp_import_'+n).first();result[n]=r.n;}catch{result[n]=null;}}return json({tables:result});}
 return fail('Not found',404);
 }catch(err){console.error('D1 staging admin error',err?.message);return fail('Admin request failed',503);}}
export async function handleImage(req,e){if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405});const id=new URL(req.url).pathname.slice('/api/images/'.length);if(!/^d1-[0-9a-f-]{36}\.webp$/i.test(id))return new Response(null,{status:404});try{const r=await e.DB.prepare('SELECT image_base64 FROM sp_catalog_images WHERE id=?').bind(id).first();if(!r)return new Response(null,{status:404});return new Response(req.method==='HEAD'?null:Uint8Array.from(atob(r.image_base64),c=>c.charCodeAt(0)),{headers:{'content-type':'image/webp','cache-control':'public,max-age=31536000,immutable','x-content-type-options':'nosniff'}});}catch{return new Response(null,{status:404});}}
