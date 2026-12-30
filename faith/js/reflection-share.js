'use strict';
// Always share the public address, even from a preview copy of the page.
const shareUrl = document.querySelector('link[rel="canonical"]').href;
const shareTitle = "From Routine to Revelation | Inspire Vision";
const shareText = "From the faith we inherited to the faith we embrace. A New Year's Eve reflection by Pastor Eric Appiah.";
const status = document.getElementById('share-status');
const copyButtons = document.querySelectorAll('[data-copy]');
function report(msg) { status.textContent = msg; }
document.querySelectorAll('[data-whatsapp]').forEach(a => { a.href = 'https://wa.me/?text=' + encodeURIComponent(shareTitle + '\n' + shareText + '\n' + shareUrl); });
copyButtons.forEach(button => button.addEventListener('click', async () => {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(shareUrl);
    else {
      const field = document.createElement('textarea');
      field.value = shareUrl; field.style.position = 'fixed'; field.style.opacity = '0';
      document.body.appendChild(field); field.select();
      const copied = document.execCommand('copy'); field.remove();
      if (!copied) throw new Error('Clipboard unavailable');
    }
    copyButtons.forEach(b => b.textContent = 'Link copied');
    report('Link copied to clipboard.');
    window.setTimeout(() => copyButtons.forEach(b => b.textContent = 'Copy link'), 2500);
  } catch {
    window.prompt('Copy the reflection link:', shareUrl);
    report('Copy the link from the dialog.');
  }
}));
if (navigator.share) document.querySelectorAll('[data-share]').forEach(button => {
  button.hidden = false;
  button.addEventListener('click', async () => {
    try { await navigator.share({title: shareTitle, text: shareText, url: shareUrl}); }
    catch(e) { if(e.name !== 'AbortError') report('Please use Copy link or WhatsApp to share.'); }
  });
});
