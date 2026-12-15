// Sender identity + shared branded layout for every email the Mentorship
// module sends to mentors, mentees and parents/guardians (added 2026-11-30).
// Mentorship runs under Inspire Centre CIC; replies go to the CIC's own Zoho
// alias (on the info@inspireacademic.org mailbox) instead of noreply@.
//
// The From address stays noreply@inspireacademic.org because Resend's plan
// only has inspireacademic.org verified as a sending domain — only the
// display name and the reply-to change.
const MENTORSHIP_FROM = 'Inspire Centre CIC <noreply@inspireacademic.org>';
const MENTORSHIP_REPLY_TO = 'inspirecenter_cic@inspireacademic.org';

// Same logo and legal footer as the "Inspire Centre CIC" Zoho signature, so
// automated emails look like the ones Eric sends by hand. The logo is the
// Inspire Vision mark hosted on this site (no separate CIC logo yet).
const LOGO_URL = 'https://inspirevision.org/assets/images/Inspire_vision_Logo1.png';
const LEGAL_FOOTER = 'Inspire Centre is a trading name of Inspire Centre for Education and Innovation CIC, '
  + 'a community interest company registered in England and Wales, company number 17401026. '
  + 'Registered office: 128 City Road, London, EC1V 2NX.<br>Inspire Centre is part of Inspire Vision.';

const escapeHtml = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const firstName = fullName => escapeHtml((fullName || '').trim().split(/\s+/)[0] || 'there');

// cicEmailHtml({ preheader, bodyHtml, unit }) — a complete HTML email (unit, already-escaped HTML, is the line under "Inspire Centre CIC" in the signature; defaults to Mentorship & Formation): the
// message (already-escaped HTML), then the CIC signature block and footer.
// Table layout + inline styles because email clients ignore most CSS.
function cicEmailHtml({ preheader = '', bodyHtml, unit = 'Mentorship &amp; Formation' }) {
  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#ffffff">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:24px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto">
<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1a1a1a">
${bodyHtml}
</td></tr>
<tr><td style="padding-top:28px">
<table cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#1a1a1a;border-collapse:collapse"><tr>
<td style="padding:0 14px 0 0;vertical-align:middle"><a href="https://www.inspirevision.org" target="_blank"><img src="${LOGO_URL}" alt="Inspire Vision" width="150" style="display:block;border:0;width:150px;height:auto"></a></td>
<td style="padding:0 0 0 14px;vertical-align:middle;border-left:2px solid #B85C1A">
<div style="font-size:14px;font-weight:bold;color:#0A1628">Inspire Centre CIC</div>
<div style="color:#555555;padding:2px 0 6px">${unit}</div>
<div><a href="https://www.inspirevision.org" target="_blank" style="color:#B85C1A;text-decoration:none">www.inspirevision.org</a></div>
<div><a href="mailto:${MENTORSHIP_REPLY_TO}" style="color:#B85C1A;text-decoration:none">${MENTORSHIP_REPLY_TO}</a></div>
</td></tr></table>
</td></tr>
<tr><td style="padding-top:12px">
<div style="max-width:520px;padding-top:8px;border-top:1px solid #e2e2e2;font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.5;color:#888888">${LEGAL_FOOTER}</div>
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

// Plain paragraphs + a link line, the shape every mentor email uses.
const p = html => `<p style="margin:0 0 14px">${html}</p>`;
const link = (url, text) => `<a href="${url}" style="color:#B85C1A">${escapeHtml(text || url)}</a>`;

module.exports = { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO, LOGO_URL, LEGAL_FOOTER, cicEmailHtml, escapeHtml, firstName, p, link };
