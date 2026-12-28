// Public, read-only D1 product mirror. No customer data or secrets are stored here.
import { products, snapshotAt } from './catalog-seed.mjs';
import { handleAdmin,handleImage,publicProduct } from './admin-api.mjs';
import { handleStore } from './store-api.mjs';
import { previewPage } from './store-preview.mjs';
import { withStoreCors } from './store-cors.mjs';
const CREATE="CREATE TABLE IF NOT EXISTS sp_catalog_products (id TEXT PRIMARY KEY, name TEXT NOT NULL, price REAL NOT NULL, category TEXT NOT NULL, in_stock INTEGER NOT NULL CHECK(in_stock IN(0,1)), photo_path TEXT, description TEXT, created_at TEXT, sp_year_end_price REAL)";
const META="CREATE TABLE IF NOT EXISTS sp_catalog_mirror_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL)";
const INSERT="INSERT OR IGNORE INTO sp_catalog_products (id,name,price,category,in_stock,photo_path,description,created_at,sp_year_end_price) VALUES (?,?,?,?,?,?,?,?,?)";
const SELECT="SELECT id,name,price,category,in_stock,photo_path,description,created_at,sp_year_end_price FROM sp_catalog_products ORDER BY price,name";
async function seedOnce(db){
 await db.prepare(CREATE).run();
 await db.prepare(META).run();
 const marker=await db.prepare("SELECT value FROM sp_catalog_mirror_meta WHERE key='seed-v1'").first();
 if(marker)return;
 await db.batch([...products.map(p=>db.prepare(INSERT).bind(p.id,p.name,p.price,p.category,p.in_stock?1:0,p.photo_path,p.description,p.created_at,p.sp_year_end_price)),db.prepare("INSERT OR IGNORE INTO sp_catalog_mirror_meta (key,value) VALUES ('seed-v1',?)").bind(snapshotAt)]);
}
function headers(){return {'content-type':'application/json; charset=utf-8','access-control-allow-origin':'*','cache-control':'no-store','x-content-type-options':'nosniff'};}
export default {async fetch(request,env,ctx){
 const u=new URL(request.url);
 if(u.pathname==='/api/d1-store')return withStoreCors(request,()=>handleStore(request,env,seedOnce,ctx));
 if(['/d1-store','/d1-dashboard'].includes(u.pathname)&&['GET','HEAD'].includes(request.method))return previewPage(request,env,u.pathname==='/d1-dashboard');
 if(u.pathname.startsWith('/api/admin/'))return withStoreCors(request,()=>handleAdmin(request,env,seedOnce));
 if(u.pathname.startsWith('/api/images/'))return handleImage(request,env);
 if(u.pathname!=='/api/catalog'){if(u.pathname.startsWith('/api/'))return new Response('Not found',{status:404});return env.ASSETS.fetch(request);}
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers(),'access-control-allow-methods':'GET, HEAD, OPTIONS'}});
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response(JSON.stringify({error:'Method not allowed'}),{status:405,headers:{...headers(),allow:'GET, HEAD, OPTIONS'}});
 try{
  let version;try{version=await env.DB.prepare("SELECT value FROM sp_catalog_mirror_meta WHERE key='seed-v1'").first();}catch(e){if(!String(e.message).includes('no such table'))throw e;}
  if(!version){await seedOnce(env.DB);}
  const result=await env.DB.prepare(SELECT).all();const meta=await env.DB.prepare("SELECT value FROM sp_catalog_mirror_meta WHERE key='seed-v1'").first();
  const body={source:'cloudflare-d1',snapshotAt:meta?.value||snapshotAt,products:result.results.map(publicProduct)};
  return new Response(request.method==='HEAD'?null:JSON.stringify(body),{headers:headers()});
 }catch(e){console.error('Catalog D1 read failed',e?.message);return new Response(JSON.stringify({error:'Catalog temporarily unavailable'}),{status:503,headers:headers()});}
}};
