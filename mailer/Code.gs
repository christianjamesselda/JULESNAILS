function doPost(e) {
  let stage = 'parse_request';
  try {
    const payload = JSON.parse(e.postData.contents || '{}');
    stage = 'authenticate';
    const secret = PropertiesService.getScriptProperties().getProperty('MAIL_WEBHOOK_KEY');
    if (!secret) {
      console.error('Mailer: webhook secret is not configured.');
      return output({ ok: false, code: 'missing_secret' });
    }
    if (payload.key !== secret) {
      console.error('Mailer: webhook authentication failed.');
      return output({ ok: false, code: 'invalid_key' });
    }
    stage = 'validate_message';
    const to = String(payload.to || '').trim();
    const subject = String(payload.subject || '').trim().slice(0, 200);
    const body = String(payload.text || '').slice(0, 8000);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || !body) {
      console.error('Mailer: message validation failed.');
      return output({ ok: false, code: 'invalid_message' });
    }
    stage = 'send_email';
    const message = { to: to, subject: subject, body: body, name: 'Jules Nail Studio' };
    if (typeof payload.html === 'string' && payload.html && payload.html.length <= 16000) {
      message.htmlBody = payload.html;
    }
    MailApp.sendEmail(message);
    return output({ ok: true });
  } catch (err) {
    // Error messages can include addresses or request data; log only a fixed category and stage.
    const message = String(err && err.message || '');
    const category = stage === 'parse_request' ? 'invalid_request' :
      /quota|too many|service invoked too many/i.test(message) ? 'quota_or_rate_limit' :
      /authoriz|permission|scope|access denied/i.test(message) ? 'permission_or_authorization' :
      'unexpected_error';
    console.error('Mailer: request failed. Stage: ' + stage + '; category: ' + category + '.');
    return output({ ok: false, code: category });
  }
}

function authorizeMailer() {
  console.log('Remaining daily email quota: ' + MailApp.getRemainingDailyQuota());
}

function output(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
