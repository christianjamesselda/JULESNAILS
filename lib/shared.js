import { neon } from '@neondatabase/serverless';
import { appointmentMinutes, timeMinutes } from './time.js';

export function getSql(env) { return env.DATABASE_URL ? neon(env.DATABASE_URL) : null; }
export function json(data,status=200) { return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}}); }
export function methodNotAllowed(allow) { return new Response(JSON.stringify({error:'Method not allowed.'}),{status:405,headers:{Allow:allow,'Content-Type':'application/json; charset=utf-8'}}); }
export function requireAdmin(request,env) { const expected=env.ADMIN_PASSWORD||'', supplied=request.headers.get('x-admin-key')||'';return Boolean(expected&&supplied.length===expected.length&&timingSafeEqual(supplied,expected)); }
function timingSafeEqual(a,b){let diff=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0;}
export async function getSettings(sql) {
  const [row] = await sql`SELECT open_days,to_char(opening_time,'HH24:MI') AS opening_time,to_jsonb(jules_settings)->'time_blocks' AS time_blocks FROM jules_settings WHERE id=1`;
  const blocked = await sql`SELECT to_char(date,'YYYY-MM-DD') AS date,note FROM blocked_dates ORDER BY date`;
  return {
    openDays: row?.open_days ?? [2, 3, 4, 5, 6],
    openingTime: row?.opening_time ?? '10:00',
    blocked,
    timeBlocks: row?.time_blocks ?? [],
    timeBlocksEnabled: Array.isArray(row?.time_blocks),
  };
}

export function availableStarts(date, settings, duration = appointmentMinutes) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (!settings.openDays.includes(day) || settings.blocked.some(block => block.date === date)) return [];
  const blocks = settings.timeBlocks.filter(block => block.date === date);
  return slotsForDate(date, settings.openingTime, duration).filter(time => {
    const start = timeMinutes(time);
    return !blocks.some(block => start < timeMinutes(block.end) && start + duration > timeMinutes(block.start));
  });
}
function slotsForDate(date, openingTime, duration) {
  const slots = [];
  for (let minutes = timeMinutes(openingTime); minutes + duration <= 21 * 60; minutes += 60) {
    slots.push(`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
  }
  const now = new Date();
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  if (date !== today) return slots;
  const currentTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now);
  return slots.filter(time => timeMinutes(time) > timeMinutes(currentTime) + 30);
}
const mailerErrors = {
  missing_secret: 'Add MAIL_WEBHOOK_KEY in Apps Script Script Properties.',
  invalid_key: 'Check that the Cloudflare Production mailer key matches the Apps Script Script Property.',
  invalid_message: 'Check the customer email address on this booking.',
  quota_or_rate_limit: 'Google rejected the email because of a quota or rate limit.',
  permission_or_authorization: 'Run authorizeMailer as Jules in Apps Script and grant email permission.',
};

function emailFailure(code, message) {
  console.error(`Email service failed (${code}).`);
  return { emailSent: false, emailError: message };
}

export async function sendEmail(env, to, subject, text, html) {
  if (env.CF_EMAIL_API_TOKEN?.trim()) {
    return sendCloudflareEmail(env, to, subject, text, html);
  }
  return sendGoogleEmail(env, to, subject, text, html);
}

async function sendCloudflareEmail(env, to, subject, text, html) {
  const accountId = env.CF_EMAIL_ACCOUNT_ID?.trim();
  const token = env.CF_EMAIL_API_TOKEN?.trim();
  const from = env.CF_EMAIL_FROM?.trim();
  if (!/^[a-f0-9]{32}$/i.test(accountId || '') || !token || !from) {
    return emailFailure('cloudflare_configuration', 'Set CF_EMAIL_ACCOUNT_ID, CF_EMAIL_API_TOKEN, and CF_EMAIL_FROM in Cloudflare Pages Production.');
  }

  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text, html }),
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 401 || response.status === 403) {
      return emailFailure('cloudflare_permission', 'Check the account ID and that the API token has Email Sending: Edit permission. Sending to customers requires Workers Paid.');
    }
    if (response.status === 429) {
      return emailFailure('cloudflare_rate_limit', 'Cloudflare Email Sending rate limit reached. Try again later.');
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.success !== true) {
      return emailFailure(`cloudflare_http_${response.status}`, 'Cloudflare rejected the email. Check the Email Sending domain status and activity log.');
    }
    const result = payload.result;
    if (result?.permanent_bounces?.length || result?.suppressed_recipients?.length) {
      return emailFailure('cloudflare_recipient_rejected', 'Cloudflare could not deliver to this address. Check the recipient and the Email Sending activity log.');
    }
    if (result?.delivered?.length || result?.queued?.length) return { emailSent: true };
    return emailFailure('cloudflare_unknown_delivery', 'Cloudflare did not confirm delivery or queueing. Check the Email Sending activity log before retrying.');
  } catch {
    return emailFailure('cloudflare_connection_failed', 'The Cloudflare response was unavailable. Check the Email Sending activity log before retrying.');
  }
}

function googleMailerEndpoint(value) {
  if (!value?.trim()) return null;
  try {
    const endpoint = new URL(value.trim());
    if (endpoint.origin === 'https://script.google.com' && endpoint.pathname.endsWith('/exec')) {
      return endpoint;
    }
  } catch {
    // Another configured URL may still point to the deployed web app.
  }
  return null;
}

async function sendGoogleEmail(env, to, subject, text, html) {
  const mailerKey = env.GOOGLE_MAILER_KEY || env.MAIL_WEBHOOK_KEY;
  if (!(env.GOOGLE_MAILER_URL?.trim() || env.MAIL_WEBHOOK_URL?.trim()) || !mailerKey) {
    return emailFailure('missing_configuration', 'Set the mailer URL and key in Cloudflare Production, then redeploy Pages.');
  }
  const endpoint = googleMailerEndpoint(env.GOOGLE_MAILER_URL) || googleMailerEndpoint(env.MAIL_WEBHOOK_URL);
  if (!endpoint) {
    return emailFailure('invalid_url', 'Neither GOOGLE_MAILER_URL nor MAIL_WEBHOOK_URL in Cloudflare Pages Production contains a Google Apps Script web app URL ending in /exec. Update GOOGLE_MAILER_URL and redeploy Pages.');
  }
  try {
    const signal = AbortSignal.timeout(20000);
    let response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: mailerKey, to, subject, text, html }),
      redirect: 'manual',
      signal,
    });
    if ([301, 302, 303].includes(response.status)) {
      const location = response.headers.get('Location');
      const resultUrl = location && new URL(location, endpoint);
      if (resultUrl?.origin !== 'https://script.googleusercontent.com') {
        return emailFailure('unexpected_redirect', 'Check that the Apps Script web app allows access to Anyone.');
      }
      // ContentService returns its result at a one-time URL. Fetch it without resending the email.
      response = await fetch(resultUrl, { method: 'GET', redirect: 'manual', signal });
    }
    if (!response.ok) {
      return emailFailure(`http_${response.status}`, `Google returned HTTP ${response.status}. Check the Apps Script deployment URL and access settings.`);
    }
    const result = await response.json().catch(() => null);
    if (result?.ok === true) return { emailSent: true };
    const code = Object.hasOwn(mailerErrors, result?.code) ? result.code : 'invalid_response';
    return emailFailure(code, mailerErrors[code] || 'Check Apps Script Executions for the latest doPost error and verify the deployed version.');
  } catch {
    return emailFailure('connection_failed', 'The mailer response was unavailable. Check Apps Script Executions before resending.');
  }
}
