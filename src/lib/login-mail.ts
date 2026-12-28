/**
 * The two mails with a sign-in link, exactly as the old sender made them
 * (tests/login-mail.test.ts compares every letter).
 */
export const LOGIN_MAIL_FROM = "Yas Rise <login@mail.yasrise.run>";

const COPY = {
  login: {
    preview: "Your YRC login link",
    heading: "Log in to YRC",
    text: "Tap below to log in — no password needed. This link expires shortly and works once.",
    button: "Log in",
  },
  signup: {
    preview: "Confirm your YRC account",
    heading: "Welcome to YRC",
    text: "One tap to confirm your account and join the runs, points and check-ins.",
    button: "Confirm account",
  },
} as const;

/** Keeps the rest of the mail out of the preview line of the inbox. */
const SPACE = "\u00a0\u200c\u200b\u200d\u200e\u200f\ufeff";

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Lines of at most 80 letters, as in the old plain text. */
function wrap(value: string): string {
  const lines = [""];
  for (const word of value.split(" ")) {
    const line = lines[lines.length - 1];
    if (line && line.length + 1 + word.length > 80) lines.push(word);
    else lines[lines.length - 1] = line ? `${line} ${word}` : word;
  }
  return lines.join("\n");
}

export function loginMail(kind: keyof typeof COPY, url: string): { subject: string; html: string; text: string } {
  const { preview, heading, text, button } = COPY[kind];
  const link = escape(url);
  const wrapped = wrap(text);
  const html =
    `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html dir="ltr" lang="en">` +
    `<head><meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/><meta name="x-apple-disable-message-reformatting"/><link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&amp;display=swap" rel="stylesheet"/></head>` +
    `<div style="display:none;overflow:hidden;line-height:1px;opacity:0;max-height:0;max-width:0">${preview}<div>${SPACE.repeat(150 - preview.length)}</div></div>` +
    `<body style="background-color:#ffffff;font-family:&#x27;Poppins&#x27;, &#x27;Helvetica Neue&#x27;, Arial, sans-serif;margin:0">` +
    `<table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" style="background-color:#0b0b0b;padding:20px 24px"><tbody><tr><td>` +
    `<p style="font-size:18px;line-height:24px;margin:0;color:#ffcc04;font-weight:700;letter-spacing:0.3em;text-transform:uppercase">Yas Rise</p></td></tr></tbody></table>` +
    `<table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" style="max-width:480px;padding:40px 24px"><tbody><tr style="width:100%"><td>` +
    `<h1 style="color:#0b0b0b;font-size:28px;font-weight:700;margin:0 0 12px">${heading}</h1>` +
    `<p style="font-size:15px;line-height:24px;margin:0 0 32px;color:#6b6b6b">${text}</p>` +
    `<a href="${link}" style="line-height:100%;text-decoration:none;display:inline-block;max-width:100%;background-color:#ffcc04;border-radius:10px;color:#0b0b0b;font-size:15px;font-weight:600;padding:14px 32px 14px 32px" target="_blank"><span><!--[if mso]><i style="mso-font-width:400%;mso-text-raise:21" hidden>&#8202;&#8202;&#8202;&#8202;</i><![endif]--></span><span style="max-width:100%;display:inline-block;line-height:120%;mso-padding-alt:0px;mso-text-raise:10.5px">${button}</span><span><!--[if mso]><i style="mso-font-width:400%" hidden>&#8202;&#8202;&#8202;&#8202;&#8203;</i><![endif]--></span></a>` +
    `<p style="font-size:12px;line-height:18px;margin:16px 0;color:#6b6b6b;margin-top:32px">If the button doesn&#x27;t work, paste this link into your browser:</p>` +
    `<p style="font-size:12px;line-height:24px;margin:4px 0 0;color:#6b6b6b;word-break:break-all">${link}</p></td></tr></tbody></table>` +
    `<table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" style="border-top:1px solid #e6e6e6;padding:20px 24px"><tbody><tr><td>` +
    `<p style="font-size:11px;line-height:24px;margin:0;color:#6b6b6b">Yas Rise Company · yasrise.run — you received this because a login was requested for this address. If it wasn&#x27;t you, ignore this email.</p></td></tr></tbody></table></body></html>`;
  return {
    subject: preview,
    html,
    text: `Yas Rise


${heading.toUpperCase()}

${wrapped}

${button} ${url}

If the button doesn't work, paste this link into your browser:

${url}

Yas Rise Company · yasrise.run — you received this because a login was requested
for this address. If it wasn't you, ignore this email.`,
  };
}
