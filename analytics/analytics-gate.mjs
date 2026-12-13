import { dashboardPage, accessPage } from './analytics-views.mjs';

const origin = 'https://analytics.eliocheesecakes.com';
const name = '__Host-analytics';
const projects = [{"url":"https://dzxyhckkkrzqpwpavngn.supabase.co","key":"sb_publishable_oN1HBiOw-MW6nHfhsP562A_6Sqedhss"},{"url":"https://aulhqofjjckwwjmdvqgi.supabase.co","key":"sb_publishable_vjL-HhEamxrSwBDtfzAbvg_1arC_keR"}];
const cookie = (val,age)=>`${name}=${val}; Secure; HttpOnly; Path=/; SameSite=Strict; Max-Age=${age}`;
const expired = cookie('',0);
const headers = {
 'Cache-Control':'private, no-store, max-age=0',
 'CDN-Cache-Control':'no-store',
 'Cloudflare-CDN-Cache-Control':'no-store',
 'Referrer-Policy':'no-referrer',
 'Strict-Transport-Security':'max-age=31536000',
 'X-Content-Type-Options':'nosniff',
 'X-Frame-Options':'DENY',
 'X-Robots-Tag':'noindex, nofollow, noarchive, nosnippet',
 'Cross-Origin-Opener-Policy':'same-origin',
 'Cross-Origin-Resource-Policy':'same-origin',
 'Permissions-Policy':'geolocation=(), camera=(), microphone=(), payment=()',
 'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
};
function response(data,status=200,extra={}) {
 return new Response(data,{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8',...extra}});
}
function page(template,login,clear,data) {
 const nonce=crypto.randomUUID().replaceAll('-','');
 const connect=login?projects.map(p=>p.url).join(' '):'';
 const html=template.replaceAll('__NONCE__',nonce).replace('__INITIAL_REPORT__',()=>JSON.stringify(data||null).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026'));
 return response(html,200,{
  'Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':`default-src 'none'; connect-src 'self' ${connect}; font-src data:; img-src data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'`,
  ...(clear?{'Set-Cookie':expired}:{})
 });
}
function readCookie(req) {
 const parts=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(p=>p.startsWith(name+'='));
 if(parts.length!==1)return;
 const value=/^([01])\.([a-f0-9]{64})$/.exec(parts[0].slice(name.length+1));
 return value?{source:Number(value[1]),ticket:value[2]}:null;
}
function admitted(v){return Number.isSafeInteger(v?.until)&&v.until*1000>Date.now()}
async function verify(fetcher,access,op) {
 const project=projects[op==='combined'?1-access.source:access.source];
 const r=await fetcher(project.url+'/functions/v1/kitchen-owner-reports/'+op,{
  method:'POST',redirect:'manual',signal:AbortSignal.timeout(23000),
  headers:{apikey:project.key,'Content-Type':'application/json',Authorization:'Bearer '+access.ticket},body:'{}'
 });
 if(r.status===401||r.status===403)return null;
 if(!r.ok)throw new Error('Unavailable');
 const v=await r.json();
 if(op==='end')return v;
 if(!admitted(v))return null;
 if(op==='combined'&&(!Array.isArray(v.reports)||v.reports.length!==2||v.reports.some(b=>!Array.isArray(b?.daily?.sales)||!Array.isArray(b.products?.sales))))throw new Error('Incomplete report');
 return v;
}

export async function analytics(req,fetcher=fetch) {
 const url=new URL(req.url);
 if(url.protocol==='http:')return response(null,308,{Location:origin+'/'});
 if(url.origin!==origin)return response(null,404);
 const path=url.pathname,session=readCookie(req);
 const read=req.method==='GET',write=req.method==='POST';
 const ownsRequest=req.headers.get('origin')===origin&&req.headers.get('content-type')?.split(';')[0]==='application/json';
 if(path==='/robots.txt')return response('User-agent: *\nDisallow: /\n',200,{'Content-Type':'text/plain; charset=utf-8'});
 if(write&&!ownsRequest)return response(null,403);
 if(write&&path==='/owner-api/logout'){
  if(session)try{await verify(fetcher,session,'end')}catch{return response(null,503,{'Set-Cookie':expired})}
  return response(null,204,{'Set-Cookie':expired});
 }
 try{
  if(write&&path==='/owner-api/session'){
   if(Number(req.headers.get('content-length')||0)>400)return response(null,413);
   const body=await req.json().catch(()=>null);
   if(!body||![0,1].includes(body.source)||typeof body.ticket!=='string'||!/^[0-9a-f]{64}$/.test(body.ticket))return response(null,400);
   const grant=await verify(fetcher,body,'check');
   if(!grant)return response(null,403);
   const age=Math.min(1800,grant.until-Math.floor(Date.now()/1000));
   return response(null,204,{'Set-Cookie':cookie(body.source+'.'+body.ticket,age)});
  }
  const root=path==='/'||path==='/index.html'||path==='/index';
  // A PKCE return can only load the sign-in UI. A fresh server-side owner check
  // is still required before a dashboard cookie can be issued or data returned.
  if(read&&path==='/auth/callback')return page(accessPage,true,false);
  if(root&&read&&url.search==='?signed-out')return page(accessPage,true,true);
  if(root&&req.method==='HEAD')return response(null,200,{'Content-Type':'text/html'});
  const api=path==='/owner-api/data';
  if(!read||(!root&&!api))return response(null,404);
  if(api&&req.headers.get('x-owner-report')!=='1')return response(null,403);
  if(session) {
   const payload=await verify(fetcher,session,'combined');
   if(payload) return api?response(JSON.stringify(payload)):page(dashboardPage,false,false,payload);
  }
  if(api)return response(null,401,{'Set-Cookie':expired});
  return page(accessPage,true,true);
 }catch{
  if(read&&path==='/')return response('<!doctype html><html lang="en"><title>Owner analytics</title><main><h1>Reports are temporarily unavailable</h1><p>Both sources must respond before combined figures can be shown.</p><a href="/">Try again</a></main></html>',503,{'Content-Type':'text/html; charset=utf-8'});
  return response(null,503);
 }
}
