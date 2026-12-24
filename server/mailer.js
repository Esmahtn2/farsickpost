/**
 * E-posta gönderici (Resend HTTP API — ek paket gerektirmez).
 *
 * .env içinde RESEND_API_KEY tanımlıysa gerçek e-posta gönderir;
 * tanımlı değilse { sent: false, reason: 'not_configured' } döner.
 */

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isConfigured() {
  return Boolean((process.env.RESEND_API_KEY || '').trim());
}

function mailFrom() {
  // Resend test modunda kendi doğruladığın alan adın yoksa onboarding@resend.dev çalışır
  // (yalnızca Resend hesabının kendi e-posta adresine gönderim yapar).
  return (process.env.MAIL_FROM || '').trim() || 'Sent by Iris <onboarding@resend.dev>';
}

function wrapHtml({ heading, bodyHtml, ctaUrl, ctaLabel, footer }) {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4efe6;color:#1c2633;font-family:Georgia,'Times New Roman',serif;">
    <div style="max-width:540px;margin:0 auto;background:#faf6ee;border:1px solid rgba(28,38,51,0.14);border-radius:4px;overflow:hidden;">
      <div style="height:4px;background:linear-gradient(90deg,#c8635a,#dc9a5c,#e3cd7c,#93bd8e,#7fb0cf,#8a90c6,#ad88bd);"></div>
      <div style="padding:32px 28px;">
        <p style="margin:0 0 8px;color:#b5533c;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;">Sent by Iris</p>
        <h1 style="margin:0 0 18px;font-size:26px;font-weight:400;font-style:italic;line-height:1.2;">${heading}</h1>
        <div style="font-size:16px;line-height:1.6;color:#1c2633;">${bodyHtml}</div>
        ${
          ctaUrl && ctaLabel
            ? `<p style="margin:26px 0 0;"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#b5533c;color:#f4efe6;text-decoration:none;font-size:13px;letter-spacing:0.12em;text-transform:uppercase;">${escapeHtml(ctaLabel)}</a></p>`
            : ''
        }
        <p style="margin:28px 0 0;padding-top:16px;border-top:1px solid rgba(28,38,51,0.12);font-size:13px;color:rgba(28,38,51,0.65);">${footer}</p>
      </div>
    </div>
  </body>
</html>`;
}

async function sendEmail({ to, subject, html, text }) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return { sent: false, reason: 'not_configured' };
  }

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: mailFrom(),
        to: [to],
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error(`[mailer] Resend hatası (${response.status}): ${detail}`);
      return { sent: false, reason: 'provider_error', status: response.status };
    }

    return { sent: true };
  } catch (err) {
    console.error(`[mailer] E-posta gönderilemedi: ${err.message}`);
    return { sent: false, reason: 'network_error' };
  }
}

export function isMailConfigured() {
  return isConfigured();
}

export async function sendMagicLinkEmail({ to, magicLink, lang = 'tr' }) {
  const isEn = lang === 'en';
  const subject = isEn ? 'Your sign-in link — Sent by Iris' : 'Giriş bağlantın — Sent by Iris';
  const heading = isEn ? 'Step into the Writing Desk.' : 'Yazı Masasına hoş geldin.';
  const bodyHtml = isEn
    ? '<p>Click the button below to sign in to Sent by Iris. This link is single-use and expires in 15 minutes.</p>'
    : '<p>Sent by Iris’e giriş yapmak için aşağıdaki düğmeye tıkla. Bu bağlantı tek kullanımlıktır ve 15 dakika geçerlidir.</p>';
  const ctaLabel = isEn ? 'Sign in to Sent by Iris' : 'Sent by Iris’e giriş yap';
  const footer = isEn
    ? 'If you did not request this link, you can safely ignore this email.'
    : 'Bu isteği sen yapmadıysan bu e-postayı görmezden gelebilirsin.';

  const text = isEn
    ? `Sign in to Sent by Iris (valid for 15 minutes):\n${magicLink}`
    : `Sent by Iris giriş bağlantın (15 dakika geçerli):\n${magicLink}`;

  return sendEmail({
    to,
    subject,
    html: wrapHtml({ heading, bodyHtml, ctaUrl: magicLink, ctaLabel, footer }),
    text,
  });
}

/** Davet: bekleme listesinde onaylanan kişiye tek kullanımlık kayıt bağlantısı. */
export async function sendInviteEmail({ to, inviteLink, lang = 'tr' }) {
  if (!to || to.endsWith('.local') || to.endsWith('.invalid')) return { sent: false, reason: 'demo_address' };

  const isEn = lang === 'en';
  const subject = isEn ? 'Your invitation to Sent by Iris' : 'Sent by Iris davetin';
  const heading = isEn ? 'Your place is ready.' : 'Yerin hazır.';
  const bodyHtml = isEn
    ? '<p>You joined the waitlist, and it is your turn. Use the button below to create your account. The link works once, and only with this email address.</p><p>After that: add your address, open your first envelope, and write a card by hand to the member Iris picks for you.</p>'
    : '<p>Bekleme listesine yazılmıştın, sıra sana geldi. Hesabını açmak için aşağıdaki düğmeyi kullan. Bağlantı bir kez çalışır ve yalnızca bu e-posta adresiyle kayıt olunabilir.</p><p>Sonrası: adresini ekle, ilk zarfını aç ve Iris’in senin için seçtiği üyeye elle bir kart yaz.</p>';
  const ctaLabel = isEn ? 'Create my account' : 'Hesabımı aç';
  const footer = isEn
    ? 'If you did not join the Sent by Iris waitlist, you can ignore this email.'
    : 'Sent by Iris bekleme listesine sen yazılmadıysan bu e-postayı görmezden gelebilirsin.';
  const text = isEn
    ? `Your Sent by Iris invitation. Create your account here (works once, only with this email address):\n${inviteLink}`
    : `Sent by Iris davetin. Hesabını buradan aç (bir kez çalışır, yalnızca bu e-posta adresiyle):\n${inviteLink}`;

  return sendEmail({
    to,
    subject,
    html: wrapHtml({ heading, bodyHtml, ctaUrl: inviteLink, ctaLabel, footer }),
    text,
  });
}

/** Şifre sıfırlama bağlantısı: tek kullanımlık, 60 dakika geçerli. */
export async function sendPasswordResetEmail({ to, resetLink, lang = 'tr' }) {
  if (!to || to.endsWith('.local') || to.endsWith('.invalid')) return { sent: false, reason: 'demo_address' };

  const isEn = lang === 'en';
  const subject = isEn ? 'Reset your Sent by Iris password' : 'Sent by Iris şifreni yenile';
  const heading = isEn ? 'Choose a new password.' : 'Yeni bir şifre belirle.';
  const bodyHtml = isEn
    ? '<p>Use the button below to choose a new password for your Sent by Iris account. The link works once and expires in 60 minutes.</p>'
    : '<p>Sent by Iris hesabın için yeni bir şifre belirlemek üzere aşağıdaki düğmeyi kullan. Bağlantı bir kez çalışır ve 60 dakika geçerlidir.</p>';
  const ctaLabel = isEn ? 'Choose a new password' : 'Yeni şifre belirle';
  const footer = isEn
    ? 'If you did not ask for this, you can ignore this email. Your password stays the same.'
    : 'Bu isteği sen yapmadıysan bu e-postayı görmezden gelebilirsin. Şifren değişmez.';
  const text = isEn
    ? `Choose a new Sent by Iris password (valid for 60 minutes, works once):\n${resetLink}`
    : `Sent by Iris şifreni yenilemek için bağlantı (60 dakika geçerli, bir kez çalışır):\n${resetLink}`;

  return sendEmail({
    to,
    subject,
    html: wrapHtml({ heading, bodyHtml, ctaUrl: resetLink, ctaLabel, footer }),
    text,
  });
}

export async function sendStampedEmail({ to, senderName, recipientName, recipientCity, code, note, lang = 'tr' }) {
  // Demo hesaplara gerçek e-posta atma
  if (!to || to.endsWith('.local')) return { sent: false, reason: 'demo_address' };

  const isEn = lang === 'en';
  const subject = isEn
    ? `Your card ${code} has arrived!`
    : `Kartın (${code}) ulaştı!`;
  const heading = isEn ? 'Your card was postmarked.' : 'Kartın damgalandı.';
  const safeNote = note ? `<blockquote style="margin:16px 0;padding:10px 14px;border-left:2px solid #b5533c;font-style:italic;">“${escapeHtml(note)}”</blockquote>` : '';
  const bodyHtml = isEn
    ? `<p>Hello ${escapeHtml(senderName || '')},</p><p><strong>${escapeHtml(recipientName)}</strong> (${escapeHtml(recipientCity)}) has just postmarked your card <strong>${escapeHtml(code)}</strong>. Your sending slot is now free and your address has entered the pool for the next messenger.</p>${safeNote}`
    : `<p>Merhaba ${escapeHtml(senderName || '')},</p><p><strong>${escapeHtml(recipientName)}</strong> (${escapeHtml(recipientCity)}) gönderdiğin <strong>${escapeHtml(code)}</strong> kodlu kartı az önce damgaladı. Gönderim hakkın açıldı ve adresin sıradaki haberci için havuza girdi.</p>${safeNote}`;
  const footer = isEn ? 'The slow road, Sent by Iris.' : 'Yavaş yol, Sent by Iris.';
  const text = isEn
    ? `Your card ${code} arrived at ${recipientName} (${recipientCity}).${note ? `\nNote: "${note}"` : ''}`
    : `${code} kodlu kartın ${recipientName} (${recipientCity}) tarafından damgalandı.${note ? `\nNot: "${note}"` : ''}`;

  return sendEmail({
    to,
    subject,
    html: wrapHtml({ heading, bodyHtml, footer }),
    text,
  });
}
