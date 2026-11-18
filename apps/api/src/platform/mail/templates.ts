import { formatNpr } from '@pikzu/contracts';
import type { MailMessage } from './mailer.js';

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/** Seller-written text in our emails: links removed (mail apps would make them clickable). */
const noLinks = (text: string) =>
  text
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '')
    .replace(/\b[a-z0-9-]+\.(?:com|net|org|np|io|co|xyz|info|link|me)\b\S*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 120);

const BRAND = {
  ink: '#141416',
  accent: '#FFC929',
  lilac: '#5B4BD6',
  muted: '#6b6878',
  line: '#ebe9f2',
  bg: '#f5f4f8',
};

/** Text with line breaks, escaped, as HTML paragraphs. */
const paragraphs = (text: string) =>
  text
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#2a2833">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`,
    )
    .join('');

interface LayoutInput {
  /** Inbox preview line. */
  preheader: string;
  heading: string;
  /** Pre-built, escaped HTML for the card body. */
  bodyHtml: string;
  action?: { label: string; url: string } | undefined;
  /** Small print under the card. */
  footnote?: string | undefined;
}

/**
 * The one email layout: a white card on a soft background, wordmark, heading, body, one clear
 * button, plain footer. Table-based and inline-styled so Gmail, Outlook and phones agree.
 */
function layout({ preheader, heading, bodyHtml, action, footnote }: LayoutInput): string {
  const button = action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px"><tr><td style="border-radius:999px;background:${BRAND.accent}">
<a href="${escapeHtml(action.url)}" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:${BRAND.ink};text-decoration:none;border-radius:999px">${escapeHtml(action.label)}</a></td></tr></table>
<p style="margin:8px 0 0;font-size:12px;color:${BRAND.muted}">Button not working? Copy this link:<br><span style="word-break:break-all;color:${BRAND.lilac}">${escapeHtml(action.url)}</span></p>`
    : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased">
<span style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 8px 18px;font-size:26px;font-weight:800;letter-spacing:-0.5px;color:${BRAND.ink}">pikzu</td></tr>
<tr><td style="background:#ffffff;border-radius:24px;padding:32px 28px;border:1px solid ${BRAND.line}">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:${BRAND.ink}">${escapeHtml(heading)}</h1>
${bodyHtml}${button}
</td></tr>
<tr><td style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:${BRAND.muted}">
${footnote ? `${escapeHtml(footnote)}<br>` : ''}Pikzu · Shop what you can see · Kathmandu, Nepal<br>Your money is held until your item arrives as shown.
</td></tr></table></td></tr></table></body></html>`;
}

function actionEmail(
  to: string,
  subject: string,
  heading: string,
  intro: string,
  action: string,
  url: string,
  footnote: string,
): MailMessage {
  return {
    to,
    subject,
    text: `${heading}\n\n${intro}\n\n${action}: ${url}\n\n${footnote}\n— Pikzu`,
    html: layout({
      preheader: intro,
      heading,
      bodyHtml: paragraphs(intro),
      action: { label: action, url },
      footnote,
    }),
  };
}

export const verifyEmailMessage = (to: string, name: string, url: string) =>
  actionEmail(
    to,
    'Verify your Pikzu email',
    `Namaste ${name}, welcome to Pikzu`,
    'Confirm your email to start buying and selling safely. It takes one tap.',
    'Verify email',
    url,
    "If you didn't create a Pikzu account, you can ignore this email.",
  );

export const resetPasswordMessage = (to: string, url: string) =>
  actionEmail(
    to,
    'Reset your Pikzu password',
    'Reset your password',
    'We received a request to reset your Pikzu password. The link works for 1 hour.',
    'Choose a new password',
    url,
    "If you didn't ask for this, ignore this email: your password stays the same.",
  );

const OTP_COPY: Record<string, { subject: string; heading: string; intro: string }> = {
  'email-verification': {
    subject: 'Your Pikzu verification code',
    heading: 'Verify your email',
    intro: 'Enter this code in Pikzu to verify your email and finish creating your account.',
  },
  'forget-password': {
    subject: 'Your Pikzu password reset code',
    heading: 'Reset your password',
    intro: 'Enter this code in Pikzu to choose a new password.',
  },
  'change-email': {
    subject: 'Confirm your new Pikzu email',
    heading: 'Confirm your new email',
    intro: 'Enter this code in Pikzu to confirm your new email address.',
  },
  'sign-in': { subject: 'Your Pikzu code', heading: 'Your code', intro: 'Enter this code in Pikzu.' },
};

/** A one-time code email: the code large and spaced, valid for 10 minutes, never a link. */
export function otpEmail(to: string, otp: string, type: string): MailMessage {
  const copy = OTP_COPY[type] ?? OTP_COPY['sign-in']!;
  const code = escapeHtml(otp);
  return {
    to,
    subject: copy.subject,
    text: `${copy.heading}

${copy.intro}

Your code: ${otp}

It expires in 10 minutes. Pikzu staff will never ask you for this code.
— Pikzu`,
    html: layout({
      preheader: `${otp} is your Pikzu code`,
      heading: copy.heading,
      bodyHtml:
        paragraphs(copy.intro) +
        `<div style="margin:22px 0;padding:18px;border-radius:16px;background:${BRAND.bg};text-align:center;font-size:34px;font-weight:800;letter-spacing:10px;color:${BRAND.ink};font-family:'SF Mono',Menlo,Consolas,monospace">${code}</div>` +
        paragraphs('The code expires in 10 minutes and works once.'),
      footnote: "Pikzu staff will never ask you for this code. If you didn't request it, ignore this email.",
    }),
  };
}

/** Help desk mail (to the customer or the support inbox). */
export function ticketEmail(input: {
  to: string;
  subject: string;
  heading: string;
  body: string;
  url: string;
  action: string;
}): MailMessage {
  return {
    to: input.to,
    subject: input.subject,
    text: `${input.heading}\n\n${input.body}\n\n${input.action}: ${input.url}\n— Pikzu Support`,
    html: layout({
      preheader: input.body.slice(0, 120),
      heading: input.heading,
      bodyHtml: paragraphs(input.body),
      action: { label: input.action, url: input.url },
      footnote: 'Reply in the app or on the web so the whole conversation stays in one place.',
    }),
  };
}

export interface OrderEmailInput {
  to: string;
  name: string;
  orderNumber: string;
  shop: string;
  items: { title: string; pricePaisa: number }[];
  itemPaisa: number;
  protectionFeePaisa: number;
  deliveryFeePaisa: number;
  discountPaisa: number;
  totalPaisa: number;
  paymentMethod: string;
  url: string;
}

const PAYMENT_LABELS: Record<string, string> = {
  esewa: 'eSewa',
  khalti: 'Khalti',
  connectips: 'ConnectIPS',
  cod: 'Cash on delivery (check, then pay)',
};

/** Items and the full price breakdown, as an email table (amounts in paisa). */
function breakdownHtml(o: OrderEmailInput): string {
  const row = (label: string, value: string, strong = false) =>
    `<tr><td style="padding:6px 0;font-size:14px;color:${strong ? BRAND.ink : BRAND.muted};${strong ? 'font-weight:700' : ''}">${escapeHtml(label)}</td>
<td align="right" style="padding:6px 0;font-size:${strong ? 16 : 14}px;color:${BRAND.ink};${strong ? 'font-weight:700;' : ''}white-space:nowrap">${escapeHtml(value)}</td></tr>`;
  const items = o.items
    .map(
      (
        i,
      ) => `<tr><td style="padding:10px 0;border-bottom:1px solid ${BRAND.line};font-size:14px;color:${BRAND.ink}">${escapeHtml(noLinks(i.title))}</td>
<td align="right" style="padding:10px 0;border-bottom:1px solid ${BRAND.line};font-size:14px;color:${BRAND.ink};white-space:nowrap">${escapeHtml(formatNpr(i.pricePaisa))}</td></tr>`,
    )
    .join('');
  return `<p style="margin:0 0 6px;font-size:13px;color:${BRAND.muted}">Order ${escapeHtml(o.orderNumber)} · from @${escapeHtml(o.shop)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 12px">${items}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${row('Items', formatNpr(o.itemPaisa))}
${row('Pikzu Protection', formatNpr(o.protectionFeePaisa))}
${row('Delivery', formatNpr(o.deliveryFeePaisa))}
${o.discountPaisa > 0 ? row('Pikzu discount', `-${formatNpr(o.discountPaisa)}`) : ''}
<tr><td colspan="2" style="border-top:1px solid ${BRAND.line};padding-top:4px"></td></tr>
${row('Total', formatNpr(o.totalPaisa), true)}
${row('Payment', PAYMENT_LABELS[o.paymentMethod] ?? o.paymentMethod)}
</table>`;
}

function breakdownText(o: OrderEmailInput): string {
  return [
    `Order ${o.orderNumber} from @${o.shop}`,
    ...o.items.map((i) => `  ${noLinks(i.title)} — ${formatNpr(i.pricePaisa)}`),
    `Items: ${formatNpr(o.itemPaisa)}`,
    `Pikzu Protection: ${formatNpr(o.protectionFeePaisa)}`,
    `Delivery: ${formatNpr(o.deliveryFeePaisa)}`,
    ...(o.discountPaisa > 0 ? [`Pikzu discount: -${formatNpr(o.discountPaisa)}`] : []),
    `Total: ${formatNpr(o.totalPaisa)}`,
    `Payment: ${PAYMENT_LABELS[o.paymentMethod] ?? o.paymentMethod}`,
  ].join('\n');
}

/** Sent when an order is placed: what was bought and exactly what it costs. */
export function orderPlacedEmail(o: OrderEmailInput): MailMessage {
  const intro =
    o.paymentMethod === 'cod'
      ? 'Your order is placed. The seller packs it next; you check the item at the door, then pay.'
      : 'Your order is placed and your payment is held safely by Pikzu until the item arrives as shown.';
  return {
    to: o.to,
    subject: `Order ${o.orderNumber} placed · ${formatNpr(o.totalPaisa)}`,
    text: `Thanks, ${o.name}!\n\n${intro}\n\n${breakdownText(o)}\n\nTrack your order: ${o.url}\n— Pikzu`,
    html: layout({
      preheader: `${o.items.length} item${o.items.length === 1 ? '' : 's'} · ${formatNpr(o.totalPaisa)}`,
      heading: `Thanks, ${o.name}! Your order is placed`,
      bodyHtml: paragraphs(intro) + breakdownHtml(o),
      action: { label: 'Track your order', url: o.url },
      footnote: 'Something wrong? Open your order in the app and tap Help within the claim window.',
    }),
  };
}

/** Sent on delivery: the receipt (a link to the printable invoice) and what happens next. */
export function orderDeliveredEmail(
  o: OrderEmailInput & { receiptUrl: string; claimHours: number },
): MailMessage {
  const intro = `Your order was delivered. Check the item now: you have ${o.claimHours} hours to report a problem before the seller is paid.`;
  return {
    to: o.to,
    subject: `Delivered · order ${o.orderNumber}`,
    text: `${intro}\n\n${breakdownText(o)}\n\nYour receipt: ${o.receiptUrl}\nOrder: ${o.url}\n— Pikzu`,
    html: layout({
      preheader: `Your receipt for order ${o.orderNumber}`,
      heading: 'Delivered. Enjoy it!',
      bodyHtml:
        paragraphs(intro) +
        breakdownHtml(o) +
        `<p style="margin:18px 0 0;font-size:14px"><a href="${escapeHtml(o.receiptUrl)}" style="color:${BRAND.lilac};font-weight:600">Download your receipt (tax invoice)</a></p>`,
      action: { label: 'View your order', url: o.url },
      footnote: 'Keep this email as your proof of purchase.',
    }),
  };
}
