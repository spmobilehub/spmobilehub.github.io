// The public GitHub Pages address is the only cross-origin store frontend.
export const STORE_ORIGIN='https://spmobilehub.github.io';
export function isTrustedStoreOrigin(req) {
 const origin=req.headers.get('origin');
 return !origin || origin===new URL(req.url).origin || origin===STORE_ORIGIN;
}
export async function withStoreCors(req,handler) {
 const origin=req.headers.get('origin');
 if(!isTrustedStoreOrigin(req))return new Response(JSON.stringify({error:'Origin not allowed'}),{status:403,headers:{'content-type':'application/json','cache-control':'no-store','vary':'Origin'}});
 if(req.method==='OPTIONS') {
  const requested=req.headers.get('access-control-request-method')||'';
  if(!origin||!['GET','POST','PUT'].includes(requested))return new Response(null,{status:405,headers:{'vary':'Origin'}});
  return new Response(null,{status:204,headers:{'access-control-allow-origin':origin,'access-control-allow-methods':'GET, POST, PUT, OPTIONS','access-control-allow-headers':'Content-Type, Authorization','access-control-max-age':'600','vary':'Origin, Access-Control-Request-Method, Access-Control-Request-Headers','cache-control':'no-store'}});
 }
 const result=await handler();
 const headers=new Headers(result.headers);headers.append('Vary','Origin');
 if(origin)headers.set('Access-Control-Allow-Origin',origin);
 // No access-control-allow-credentials: authorization is a short-lived bearer
 // token, never a cookie. Private response still requires owner authentication.
 return new Response(result.body,{status:result.status,statusText:result.statusText,headers});
}
