import { neon } from '@neondatabase/serverless';

export function getSql(env) { return env.DATABASE_URL ? neon(env.DATABASE_URL) : null; }
export function json(data,status=200) { return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}}); }
export function methodNotAllowed(allow) { return new Response(JSON.stringify({error:'Method not allowed.'}),{status:405,headers:{Allow:allow,'Content-Type':'application/json; charset=utf-8'}}); }
export function requireAdmin(request,env) { const expected=env.ADMIN_PASSWORD||'', supplied=request.headers.get('x-admin-key')||'';return Boolean(expected&&supplied.length===expected.length&&timingSafeEqual(supplied,expected)); }
function timingSafeEqual(a,b){let diff=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0;}
export async function getSettings(sql){const rows=await sql`SELECT open_days,to_char(opening_time,'HH24:MI') AS opening_time FROM jules_settings WHERE id=1`;const blocked=await sql`SELECT to_char(date,'YYYY-MM-DD') AS date,note FROM blocked_dates ORDER BY date`;const row=rows[0]||{open_days:[2,3,4,5,6],opening_time:'10:00'};return{openDays:row.open_days,openingTime:row.opening_time,blocked};}
export function slotsForDate(date,openingTime){const start=Number(openingTime.slice(0,2))*60+Number(openingTime.slice(3,5)),slots=[];for(let n=start;n+240<=21*60;n+=60)slots.push(`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`);if(date===new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())){const f=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Manila',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()),now=Number(f.slice(0,2))*60+Number(f.slice(3,5));return slots.filter(t=>{const[h,m]=t.split(':').map(Number);return h*60+m>now+30;});}return slots;}
export async function sendEmail(env,to,subject,text){
  if(!env.GOOGLE_MAILER_URL||!env.GOOGLE_MAILER_KEY){console.error('Email service is not configured: GOOGLE_MAILER_URL or GOOGLE_MAILER_KEY is missing.');return false;}
  try{
    const r=await fetch(env.GOOGLE_MAILER_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:env.GOOGLE_MAILER_KEY,to,subject,text})});
    if(!r.ok){console.error(`Email service returned HTTP ${r.status}.`);return false;}
    const result=await r.json().catch(()=>null);
    if(result?.ok!==true){console.error('Email service rejected the message or returned an invalid response.');return false;}
    return true;
  }catch(error){console.error('Email service request failed.',error);return false;}
}
