function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents || '{}');
    const secret = PropertiesService.getScriptProperties().getProperty('MAIL_WEBHOOK_KEY');
    if (!secret || payload.key !== secret) return output({ ok: false });
    const to = String(payload.to || '').trim();
    const subject = String(payload.subject || '').trim().slice(0, 200);
    const body = String(payload.text || '').slice(0, 8000);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || !body) return output({ ok: false });
    MailApp.sendEmail({ to: to, subject: subject, body: body, name: 'Jules Nail Studio' });
    return output({ ok: true });
  } catch (err) {
    return output({ ok: false });
  }
}

function output(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
