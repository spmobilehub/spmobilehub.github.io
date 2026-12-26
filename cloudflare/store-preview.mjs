// Preview uses the existing storefront/admin HTML and the new D1 API.
// The same D1 client supports both GitHub Pages frontend and Cloudflare-hosted pages.
export function installD1Client(){
 const ownerPage=['/admin','/admin.html','/d1-dashboard','/d1-dashboard.html','/cloudflare-admin.html'].includes(location.pathname);
 const apiBase=location.origin==='https://spmobilehub.github.io'?'https://spmobilehub-github-io.kingofgajula.workers.dev':location.origin;
 const previewOnly=new URLSearchParams(location.search).get('preview')==='1';
 let token=null;
 const browserId=()=>{try{let id=localStorage.getItem('sp_visitor_browser_v1');if(!/^[0-9a-f-]{36}$/i.test(id||'')){id=crypto.randomUUID();localStorage.setItem('sp_visitor_browser_v1',id)}return id}catch{return null}};
 async function call(path,method='POST',payload){
  try{
   const headers={'content-type':'application/json'};if(ownerPage&&token)headers.authorization='Bearer '+token;
   const response=await fetch(new URL(path,apiBase),{method,headers,credentials:'omit',cache:'no-store',...(payload===undefined?{}:{body:JSON.stringify(payload)})});
   const result=await response.json();if(!response.ok||result.error){if(response.status===401&&path!=='/api/admin/login')token=null;throw Error(result.error?.message||result.error||'Database request failed')}
   return result;
  }catch(e){return {data:null,error:{message:e.message||'Connection unavailable'}}}
 }
 const request=q=>{if(previewOnly&&!ownerPage&&((q.op==='insert'&&q.table==='store_events')||(q.op==='rpc'&&['sp_record_customer_visit_v1','sp_share_visitor_city_v1','sp_share_visitor_name_v1'].includes(q.name))))return Promise.resolve({data:true,error:null});return call('/api/d1-store','POST',{...q,owner:ownerPage,browserId:browserId()});};
 class Query{
  constructor(table){this.q={table,op:'select',filters:[]}}
  select(columns='*',options={}){this.q.columns=columns;this.q.count=options.count;return this}
  insert(values){this.q.op='insert';this.q.values=values;return this}
  update(values){this.q.op='update';this.q.values=values;return this}
  delete(){this.q.op='delete';return this}
  eq(key,value){this.q.filters.push({op:'eq',key,value});return this}
  is(key,value){this.q.filters.push({op:'is',key,value});return this}
  in(key,value){this.q.filters.push({op:'in',key,value});return this}
  or(value){this.q.or=value;return this}
  order(key,options){this.q.order={key,options};return this}
  limit(value){this.q.limit=value;return this}
  range(a,b){this.q.range=[a,b];return this}
  single(){this.q.single='one';return this}
  maybeSingle(){this.q.single='maybe';return this}
  then(resolve,reject){return request(this.q).then(resolve,reject)}
 }
 const auth={
  async signInWithPassword({password}){const r=await call('/api/admin/login','POST',{password});if(!r.error)token=r.token;return r},
  async getUser(){if(!token)return{data:{user:null},error:null};const r=await request({op:'session'});return{data:{user:r.data||null},error:r.error}},
  async signOut(){token=null;return{error:null}}
 };
 window.spD1={createClient:()=>({from:t=>new Query(t),rpc:(name,params)=>request({op:'rpc',name,params}),auth}),saveProduct:async p=>call('/api/admin/products','PUT',p),savePhoto:async p=>call('/api/admin/product-photo','PUT',p),browserId,request,photoUrl:p=>{const path=p.photo||('./product-images/'+encodeURIComponent(p.photo_path||'')+'.webp');return path.startsWith('/api/images/')?new URL(path,apiBase).href:path;}};
 window.STORE_CONFIG={url:apiBase,key:'d1',whatsapp:'919705508587'};
}
// Account registration is intentionally not faked. Guest may voluntarily provide a name/city.
export function guestVisitors(){
 const $=id=>document.getElementById(id),db=window.spD1.createClient(),account=$('spGoogleAccount'),open=$('spGoogleOpen');
 const browserId=window.spD1.browserId();
 let visitId;try{visitId=sessionStorage.getItem('sp_d1_visit_id');if(!/^[0-9a-f-]{36}$/i.test(visitId||'')){visitId=crypto.randomUUID();sessionStorage.setItem('sp_d1_visit_id',visitId)}}catch{visitId=crypto.randomUUID()}
 const own=()=>{try{return localStorage.getItem('sp_exclude_owner_browser_v1')==='1'}catch{return false}};
 let recorded=false;
 async function record(){if(own()||!browserId)return false;if(recorded)return true;const r=await db.rpc('sp_record_customer_visit_v1',{p_browser_id:browserId,p_visit_id:visitId});recorded=!r.error;return recorded}
 open.textContent='Guest profile';open.onclick=$('spGooglePrivacy').onclick=()=>account.showModal();$('spGoogleClose').onclick=()=>account.close();
 $('spGoogleLogin').hidden=true;$('spGoogleLogout').hidden=true;$('spGoogleStatus').textContent='Guest shopping. Name and city are optional.';
 const form=document.createElement('form'),name=document.createElement('input'),save=document.createElement('button'),status=document.createElement('p');
 name.placeholder='Your first name (optional)';name.maxLength=80;name.required=true;save.textContent='Share name';save.type='submit';status.setAttribute('role','status');form.append(name,save,status);account.append(form);
 form.onsubmit=async ev=>{ev.preventDefault();save.disabled=true;try{if(!await record())throw Error('Visit not recorded');const r=await db.rpc('sp_share_visitor_name_v1',{p_browser_id:browserId,p_visit_id:visitId,p_name:name.value.trim()});if(r.error||!r.data)throw Error(r.error?.message||'Name not saved');status.textContent='Name shared with the shop.'}catch(e){status.textContent=e.message}finally{save.disabled=false}};
 const city=$('spVisitCityOffer'),cityButton=$('spVisitCityOpen');cityButton.hidden=own();cityButton.onclick=()=>{city.hidden=false;city.scrollIntoView({behavior:'smooth'});$('spVisitCityInput').focus()};
 $('spVisitCitySkip').onclick=()=>{city.hidden=true;try{sessionStorage.setItem('sp_d1_city_choice','skip')}catch{}};
 $('spVisitCityForm').onsubmit=async ev=>{ev.preventDefault();const b=$('spVisitCitySave');b.disabled=true;try{if(!await record())throw Error('Visit not recorded');const r=await db.rpc('sp_share_visitor_city_v1',{p_browser_id:browserId,p_visit_id:visitId,p_city:$('spVisitCityInput').value.trim()});if(r.error||!r.data)throw Error(r.error?.message||'City not saved');$('spVisitCityStatus').textContent='City shared.';city.hidden=true;try{sessionStorage.setItem('sp_d1_city_choice','shared')}catch{}}catch(e){$('spVisitCityStatus').textContent=e.message}finally{b.disabled=false}};
 let choice;try{choice=sessionStorage.getItem('sp_d1_city_choice')}catch{}if(!own()&&!choice)city.hidden=false;
 void record();
}
// Existing shop design stays intact; only backend, reward markup and auth flow are replaced.
export function transformPage(html,admin,preview=true){
 if(html.includes('name="sp-backend" content="cloudflare-d1"'))return html;
 const replace=(pattern,value)=>{const out=html.replace(pattern,value);if(out===html)throw Error('Preview template no longer matches');html=out};
 replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2"><\/script><script>window\.STORE_CONFIG = \{[^<]*\};<\/script>/,()=>'<script>('+installD1Client.toString()+')();<'+ '/script>');
 html=html.replaceAll('window.supabase','window.spD1').replaceAll('href="./"',preview?'href="/d1-store"':'href="/"').replaceAll(/<link rel="stylesheet" href="\.\/loyalty\.css">/g,'');
 replace(/function spPhotoUrl\(p\)\{[^\n]*\}/,"function spPhotoUrl(p){return window.spD1.photoUrl(p);}");
 if(admin){
  replace(/<section id="rewardAdmin"[^>]*>[\s\S]*?<\/section>/,'');
  replace(/<button[^>]*data-sp-admin-tab="rewards"[^>]*>[\s\S]*?<\/button>/,'');
  replace(/<script src="\.\/loyalty-admin\.js[^"]*"><\/script>/,'');
  replace(/<label class="full">Email<input id="email"[^>]*><\/label>/,'');
  html=html.replace(/<p><a class="sp-reset-link"[^>]*>Forgot password\?<\/a><\/p>/,'<p>Use your Cloudflare admin password. Change it in Cloudflare Variables and Secrets.</p>').replace(/<a class="btn secondary sp-account-reset"[^>]*>Change password<\/a>/,'');
  replace("email:$('email').value.trim(),password:","password:");
  replace("say('Signed in securely as '+user.email)","say('Signed in securely to Cloudflare D1')");
  // Photo updates use existing authenticated D1 endpoint; no speculative object delete.
  replace(/async function spCompressPhoto\(file\)\{[\s\S]*?\n\}\n\nlet db,/,`async function spCompressPhoto(file){
    const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');const scale=Math.min(1,1100/Math.max(im.naturalWidth,im.naturalHeight));c.width=Math.max(1,Math.round(im.naturalWidth*scale));c.height=Math.max(1,Math.round(im.naturalHeight*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);for(const quality of [.85,.7,.55,.4]){const blob=await new Promise(r=>c.toBlob(r,'image/webp',quality));if(blob&&blob.type==='image/webp'&&blob.size<=260000){const buffer=new Uint8Array(await blob.arrayBuffer());let data='';for(let i=0;i<buffer.length;i+=8192)data+=String.fromCharCode(...buffer.subarray(i,i+8192));return btoa(data)}}throw Error('Image is too large; choose a smaller picture')}finally{URL.revokeObjectURL(url)}
  }
  let db,`);
  replace(/let key;let uploaded=false;[\s\S]*?finally\{done\+\+;/,`try{
   if(!owner)throw Error('Owner session ended');const image=await spCompressPhoto(file);
   const r=await window.spD1.savePhoto({id:product.id,previous:product.photo_path||null,image});
   if(r.error)throw r.error;success++;list.append(node('li','Saved: '+product.name));
  }catch(err){failures.push(product.name);list.append(node('li','Failed: '+product.name+' — '+err.message));}
  finally{done++;`);
  replace("const bucket=db.storage.from('product-photos');","");
  replace("if(p.photo_path)await db.storage.from('product-photos').remove([p.photo_path]);","");
  replace("$('price').value=editing.initialSellingPrice;","$('price').value=p.price;$('d1OfferPrice').value=p.sp_year_end_price??'';");
  // Insert explicit regular and campaign prices, instead of silently changing active deal price.
  html=html.replace('Selling price (₹)<input id="price"','Regular price (₹)<input id="price"');
  replace(/(<input id="price"[^>]*>)/,`$1</label><label>Year-end offer price (optional)<input id="d1OfferPrice" type="number" min="0" step=".01">`);
  replace(/\$\('productForm'\)\.onsubmit=async e=>\{[\s\S]*?\n\};\n\/\/ Flash sale owner tools/,`$('productForm').onsubmit=async e=>{
    e.preventDefault();if(!owner)return;$('save').disabled=true;
    try{const file=$('photo').files[0],image=file?await spCompressPhoto(file):null;
    const offer=$('d1OfferPrice').value;const r=await window.spD1.saveProduct({id:editing?.id||null,name:$('name').value.trim(),category:$('category').value.trim(),price:Number($('price').value),description:$('description').value.trim(),in_stock:$('stock').value==='true',sp_year_end_price:offer===''?null:Number(offer),image});if(r.error)throw r.error;clear();say('Product saved to Cloudflare D1.');await load()}catch(e){say(e.message||'Could not save product')}finally{$('save').disabled=false}
  };
  // Flash sale owner tools`);
  html=html.replaceAll('Run exclude_owner_visits.sql in Supabase and retry.','Check your Cloudflare connection and retry.').replaceAll('Google registered','Signed in').replaceAll('Google account','Customer account').replaceAll("Google sign-in","Customer sign-in");
  replace("if(!data.length)list.append(node('p','No customer reviews yet.','muted'));","if(!data.length)list.append(node('p','No product reviews yet.','muted'));");
  replace("}catch(e){list.replaceChildren(node('p','Reviews unavailable until database setup is complete.','muted'))}",`const feedback=await db.from('store_customer_feedback').select('*').order('created_at',{ascending:false}).limit(100);if(feedback.error)throw feedback.error;
  list.append(node('h3','Store feedback'));if(!feedback.data.length)list.append(node('p','No store feedback yet.','muted'));
  for(const r of feedback.data){const row=node('div','','line'),info=node('div','','grow');info.append(node('strong',r.display_name+' · '+r.rating+' / 5'),node('p',r.experience+' · '+r.body),node('p',r.approved?'Published':'Pending','muted'));const b=node('button',r.approved?'Hide':'Approve','secondary');b.onclick=async()=>{b.disabled=true;const result=await db.from('store_customer_feedback').update({approved:!r.approved}).eq('id',r.id);if(result.error){say(result.error.message);b.disabled=false}else await loadReviewsAdmin()};row.append(info,b);list.append(row)}
  }catch(e){list.replaceChildren(node('p','Reviews unavailable; check the database connection.','muted'))}`);
 }else{
  replace(/<a[^>]*href="#loyalty"[^>]*>[\s\S]*?<\/a>/,'');
  replace(/<section id="loyalty"[^>]*>[\s\S]*?<\/section>/,'');
  replace(/<script src="\.\/loyalty-customer\.js[^"]*"><\/script>/,'');
  replace(/<script>\s*\(\(\)=>\{\s*const \$id=id=>document\.getElementById\(id\);[\s\S]*?<\/script>/,()=>'<script>('+guestVisitors.toString()+')();<'+ '/script>');
  replace(/<p class="sp-account-privacy">[\s\S]*?<\/p>/,'<p class="sp-account-privacy">Shop as a guest. Sharing your name and city is optional. The shop owner can see your shared details and visit times; no GPS or street address is collected here.</p>');
  // Downscale payment screenshot for D1 limits. Screenshot remains unverified until owner checks bank credit.
  replace(/function spReadProof\(file\)\{[^\n]*\}/,`async function spReadProof(file){if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2097152)throw Error('Choose a PNG, JPG or WebP screenshot up to 2 MB.');const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');const ratio=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight));c.width=Math.max(1,Math.round(im.naturalWidth*ratio));c.height=Math.max(1,Math.round(im.naturalHeight*ratio));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);for(const q of [.95,.85,.72]){const result=c.toDataURL('image/jpeg',q);if(result.length<=850000)return result}throw Error('Screenshot is too large. Crop unnecessary space and retry.')}finally{URL.revokeObjectURL(url)}}`);
 }
 let label=admin?'Cloudflare D1 admin preview':'Cloudflare D1 store preview';
 html=html.replace('</head>','<meta name="sp-backend" content="cloudflare-d1"></head>');
 if(preview)html=html.replace('</body>',`<div style="position:fixed;bottom:4px;left:4px;z-index:3;background:#fff3cd;color:#614a00;padding:4px 7px;font:11px system-ui;border-radius:5px">${label}</div></body>`);
 return html;
}
export async function previewPage(req,e,admin){
 const path=admin?'/admin.html':'/index.html',url=new URL(req.url);url.pathname=path;url.search='';
 // Static asset canonical redirects may strip .html. Follow within the asset binding.
 let r=await e.ASSETS.fetch(new Request(url,{method:'GET'}));
 for(let i=0;i<3&&r.status>=300&&r.status<400;i++){const loc=r.headers.get('location');if(!loc)break;const next=new URL(loc,url);if(next.origin!==url.origin)break;r=await e.ASSETS.fetch(new Request(next,{method:'GET'}));}
 if(!r.ok)return new Response('Preview page unavailable',{status:503});
 try{return new Response(req.method==='HEAD'?null:transformPage(await r.text(),admin),{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}})}catch(e){console.error('Preview template mismatch',e.message);return new Response('Preview template unavailable. Original site unchanged.',{status:503})}
}
