// Owner-only Android Chrome Web Push. Keys and endpoints stay in private D1.
// RFC 8291 (aes128gcm) / RFC 8292 (VAPID), using Workers' Web Crypto.
const enc=new TextEncoder();
const bytes=s=>enc.encode(s);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const concat=(...arrays)=>{const out=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let offset=0;for(const a of arrays){out.set(a,offset);offset+=a.length}return out};
const stmt=(db,q,...args)=>db.prepare(q).bind(...args);
const invalid=message=>Object.assign(new Error(message),{status:400});
async function tables(db){
 await db.prepare('CREATE TABLE IF NOT EXISTS sp_push_config (id INTEGER PRIMARY KEY CHECK(id=1), private_jwk TEXT NOT NULL, public_key TEXT NOT NULL)').run();
 await db.prepare('CREATE TABLE IF NOT EXISTS sp_push_devices (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, updated_at TEXT NOT NULL)').run();
}
async function keys(db,create=false){
 await tables(db);
 let row=await db.prepare('SELECT private_jwk,public_key FROM sp_push_config WHERE id=1').first();
 if(!row&&create){
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',pair.privateKey);
  const pub=b64(await crypto.subtle.exportKey('raw',pair.publicKey));
  await stmt(db,'INSERT OR IGNORE INTO sp_push_config(id,private_jwk,public_key) VALUES(1,?,?)',JSON.stringify(jwk),pub).run();
  row=await db.prepare('SELECT private_jwk,public_key FROM sp_push_config WHERE id=1').first();
 }
 return row;
}
function endpoint(value){
 if(typeof value!=='string'||value.length>2048)throw invalid('Invalid push endpoint');
 let u;try{u=new URL(value)}catch{throw invalid('Invalid push endpoint')}
 if(u.origin!=='https://fcm.googleapis.com'||u.username||u.password||u.hash||!/^\/(fcm\/send|wp)\/[A-Za-z0-9_.:%-]+$/.test(u.pathname)||u.search)throw invalid('Use Android Chrome for notifications');
 return u.href;
}
function subscription(p){
 const url=endpoint(p?.endpoint),dh=p?.keys?.p256dh,auth=p?.keys?.auth;
 if(typeof dh!=='string'||typeof auth!=='string'||!/^[-_A-Za-z0-9]+$/.test(dh)||!/^[-_A-Za-z0-9]+$/.test(auth)||dh.length!==87||auth.length!==22||un64(dh).length!==65||un64(dh)[0]!==4||un64(auth).length!==16)throw invalid('Invalid push subscription');
 return {endpoint:url,p256dh:dh,auth};
}
async function hmac(key,data){const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',k,data))}
const expand=(prk,info,n)=>hmac(prk,concat(info,new Uint8Array([1]))).then(x=>x.slice(0,n));
export async function encryptPush(sub,payload){
 const receiver=un64(sub.p256dh),auth=un64(sub.auth);
 const peer=await crypto.subtle.importKey('raw',receiver,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const ephemeral=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const sender=new Uint8Array(await crypto.subtle.exportKey('raw',ephemeral.publicKey));
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:peer},ephemeral.privateKey,256));
 const ikm=await expand(await hmac(auth,shared),concat(bytes('WebPush: info\0'),receiver,sender),32);
 const salt=crypto.getRandomValues(new Uint8Array(16)),prk=await hmac(salt,ikm);
 const cek=await expand(prk,bytes('Content-Encoding: aes128gcm\0'),16),nonce=await expand(prk,bytes('Content-Encoding: nonce\0'),12);
 const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
 const clear=concat(bytes(JSON.stringify(payload)),new Uint8Array([2]));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},key,clear));
 return concat(salt,new Uint8Array([0,0,16,0,sender.length]),sender,cipher);
}
async function vapid(row,url){
 const head=b64(bytes(JSON.stringify({typ:'JWT',alg:'ES256'})));
 const body=b64(bytes(JSON.stringify({aud:new URL(url).origin,exp:Math.floor(Date.now()/1000)+3600,sub:'https://spmobilehub.github.io/'})));
 const key=await crypto.subtle.importKey('jwk',JSON.parse(row.private_jwk),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,bytes(head+'.'+body));
 return 'vapid t='+head+'.'+body+'.'+b64(sig)+', k='+row.public_key;
}
export async function sendPush(db,row,sub,payload,send=fetch){
 const url=endpoint(sub.endpoint),cipher=await encryptPush(sub,payload);
 const response=await send(url,{method:'POST',redirect:'error',headers:{Authorization:await vapid(row,url),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'3600',Urgency:'high'},body:cipher,signal:AbortSignal.timeout(8000)});
 if(response.status===404||response.status===410){await stmt(db,'DELETE FROM sp_push_devices WHERE endpoint=?',url).run();return false}
 return response.ok;
}
export async function pushRpc(db,name,p,send=fetch){
 if(name==='sp_push_key')return {publicKey:(await keys(db,true)).public_key};
 if(name==='sp_push_disable'){await tables(db);await stmt(db,'DELETE FROM sp_push_devices WHERE endpoint=?',endpoint(p.endpoint)).run();return true}
 if(name==='sp_push_enable'){
  const sub=subscription(p);await keys(db,true);
  // Reject invalid curve points before storing. Limit the owner to 10 devices.
  await crypto.subtle.importKey('raw',un64(sub.p256dh),{name:'ECDH',namedCurve:'P-256'},false,[]).catch(()=>{throw invalid('Invalid push key')});
  const exists=await stmt(db,'SELECT endpoint FROM sp_push_devices WHERE endpoint=?',sub.endpoint).first();
  const count=await db.prepare('SELECT COUNT(*) n FROM sp_push_devices').first();
  if(!exists&&count.n>=10)throw invalid('Device limit reached; disable an old device');
  await stmt(db,'INSERT INTO sp_push_devices(endpoint,p256dh,auth,updated_at) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth,updated_at=excluded.updated_at',sub.endpoint,sub.p256dh,sub.auth,new Date().toISOString()).run();
  return true;
 }
 if(name==='sp_push_test'){
  const row=await keys(db),sub=await stmt(db,'SELECT endpoint,p256dh,auth FROM sp_push_devices WHERE endpoint=?',endpoint(p.endpoint)).first();
  if(!row||!sub)throw invalid('Enable notifications first');
  return {accepted:await sendPush(db,row,sub,{kind:'test',id:crypto.randomUUID()},send)};
 }
 throw invalid('Unknown notification action');
}
export async function notifyNewRequest(env,kind,id,send=fetch){
 // Intentionally no customer name, mobile, address or payment data on lock screen.
 const payload={kind,id};
 const db=env.DB;
 try{
  const row=await keys(db);
  if(row){const devices=(await db.prepare('SELECT endpoint,p256dh,auth FROM sp_push_devices ORDER BY updated_at DESC LIMIT 10').all()).results;
   await Promise.allSettled(devices.map(sub=>sendPush(db,row,sub,payload,send)))}
 }catch{console.error('Owner web push unavailable')}
 // Optional, disabled until an owner supplies both encrypted Worker secrets.
 if(env.SP_TELEGRAM_BOT_TOKEN&&env.SP_TELEGRAM_CHAT_ID){
  try{
   if(!/^\d+:[A-Za-z0-9_-]+$/.test(env.SP_TELEGRAM_BOT_TOKEN)||!/^[-]?\d+$/.test(env.SP_TELEGRAM_CHAT_ID))return;
   const r=await send('https://api.telegram.org/bot'+env.SP_TELEGRAM_BOT_TOKEN+'/sendMessage',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:env.SP_TELEGRAM_CHAT_ID,text:(kind==='repair'?'New mobile repair booking':'New order received')+' — https://spmobilehub.github.io/admin.html'}),signal:AbortSignal.timeout(8000)});
   if(!r.ok)console.error('Telegram alert not accepted');
  }catch{console.error('Telegram alert unavailable')}
 }
}
