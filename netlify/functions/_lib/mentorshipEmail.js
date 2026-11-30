// Sender identity for every email the Mentorship module sends to mentors,
// mentees and parents/guardians (added 2026-11-30). Mentorship runs under
// Inspire Centre CIC; replies go to the CIC's own Zoho alias (on the
// info@inspireacademic.org mailbox) instead of bouncing off noreply@.
//
// The From address stays noreply@inspireacademic.org because Resend's plan
// only has inspireacademic.org verified as a sending domain — only the
// display name and the reply-to change.
const MENTORSHIP_FROM = 'Inspire Centre CIC <noreply@inspireacademic.org>';
const MENTORSHIP_REPLY_TO = 'inspirecenter_cic@inspireacademic.org';

module.exports = { MENTORSHIP_FROM, MENTORSHIP_REPLY_TO };
