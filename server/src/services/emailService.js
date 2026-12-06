const ALLOWED_EMAIL_CATEGORIES = Object.freeze({
  OTP: 'OTP',
  INVOICE: 'INVOICE',
  PROMOTION: 'PROMOTION',
  MAINTENANCE_REMINDER: 'MAINTENANCE_REMINDER',
});

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

function getBrevoApiKey() {
  return process.env.BREVO_API_KEY || '';
}

function getSenderConfig() {
  const email = process.env.BREVO_SENDER_EMAIL || process.env.EMAIL_FROM || '';
  const name = process.env.BREVO_SENDER_NAME || 'ApexAuto Service Centre';
  return { name, email };
}

function formatBrevoAttachments(attachments = []) {
  return attachments
    .filter((attachment) => attachment && attachment.content)
    .map((attachment) => {
      const base64Content = Buffer.isBuffer(attachment.content)
        ? attachment.content.toString('base64')
        : typeof attachment.content === 'string'
          ? Buffer.from(attachment.content).toString('base64')
          : Buffer.from(attachment.content).toString('base64');

      return {
        name: attachment.filename,
        content: base64Content,
      };
    });
}

function wrapHtmlLayout(title, bodyHtml, footerNote) {
  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif;
      background:#0f172a; padding:24px; color:#e2e8f0;">

      <div style="max-width:600px; margin:0 auto;
        background:#1e293b; border:1px solid #334155;
        border-radius:10px; overflow:hidden;">

        <div style="background:#0f172a; padding:20px 24px;
          border-bottom:2px solid #f59e0b;">

          <h1 style="margin:0; font-size:20px; color:#ffffff;">
            ApexAuto Service Centre
          </h1>

          <p style="margin:4px 0 0; font-size:13px; color:#94a3b8;">
            ${title}
          </p>
        </div>

        <div style="padding:24px; line-height:1.6;
          color:#e2e8f0; font-size:14px;">

          ${bodyHtml}

        </div>

        <div style="background:#0f172a; padding:14px 24px;
          font-size:12px; color:#94a3b8;
          border-top:1px solid #334155;">

          ${footerNote}

        </div>
      </div>
    </div>
  `;
}

/**
 * Central email delivery function.
 *
 * Only four email categories are permitted:
 * OTP, INVOICE, PROMOTION, MAINTENANCE_REMINDER.
 *
 * Uses Brevo HTTPS API over port 443.
 */
async function sendPolicyEmail({
  category,
  to,
  subject,
  html,
  text,
  attachments = [],
}) {
  if (!Object.values(ALLOWED_EMAIL_CATEGORIES).includes(category)) {
    throw new Error(
      `Email policy violation: category "${category}" is strictly forbidden.`
    );
  }

  const apiKey = getBrevoApiKey();
  const sender = getSenderConfig();

  if (!apiKey || !sender.email) {
    console.error('Brevo API key or sender email is not configured.');

    return {
      sent: false,
      skipped: true,
      reason: 'BREVO_API_KEY or BREVO_SENDER_EMAIL is not configured',
    };
  }

  const recipients = (Array.isArray(to) ? to : [to])
    .filter(Boolean)
    .map((entry) =>
      typeof entry === 'string'
        ? { email: entry }
        : { email: entry.email, name: entry.name }
    );

  const payload = {
    sender,
    to: recipients,
    subject,
    htmlContent: html,
    textContent: text,
  };

  const formattedAttachments = formatBrevoAttachments(attachments);
  if (formattedAttachments.length > 0) {
    payload.attachment = formattedAttachments;
  }

  try {
    const response = await fetch(BREVO_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify(payload),
    });

    const rawText = await response.text();
    let parsedData = {};
    try {
      parsedData = rawText ? JSON.parse(rawText) : {};
    } catch {
      parsedData = { raw: rawText };
    }

    if (!response.ok) {
      const errorMessage =
        parsedData.message || rawText || `HTTP ${response.status}`;
      console.error(
        `Brevo email error (${category} to ${to}):`,
        errorMessage
      );

      return {
        sent: false,
        skipped: false,
        reason: errorMessage,
      };
    }

    const messageId = parsedData.messageId || null;
    console.log(
      `Email sent successfully (${category} to ${to}). Brevo ID: ${messageId}`
    );

    return {
      sent: true,
      skipped: false,
      messageId,
    };
  } catch (error) {
    console.error(
      `Email send error (${category} to ${to}):`,
      error.message
    );

    return {
      sent: false,
      skipped: false,
      reason: error.message,
    };
  }
}

// ==========================================
// 1. OTP EMAIL
// Registration and password reset
// ==========================================

async function sendOtpEmail({
  to,
  name,
  otp,
  expiresInMinutes = 10,
  purpose = 'verification',
}) {
  const isPasswordReset = purpose === 'password-reset';

  const subject = isPasswordReset
    ? 'Your ApexAuto Password Reset OTP'
    : 'Your ApexAuto Verification OTP';

  const headerTitle = isPasswordReset
    ? 'Password Reset'
    : 'Account Verification';

  const actionLine = isPasswordReset
    ? 'Use the one-time password (OTP) below to reset your ApexAuto password:'
    : 'Use the one-time password (OTP) below to verify your ApexAuto account:';

  const text = `Hello ${name},

Your ${isPasswordReset ? 'password reset' : 'verification'} OTP is: ${otp}

This code expires in ${expiresInMinutes} minutes.

If you did not request this code, please ignore this email.`;

  const html = wrapHtmlLayout(
    headerTitle,

    `<p>Hello <strong>${name}</strong>,</p>

     <p>${actionLine}</p>

     <div style="margin:20px 0; padding:16px;
       background:#0f172a; border:1px dashed #f59e0b;
       border-radius:8px; text-align:center;">

       <span style="font-size:28px; font-weight:700;
         letter-spacing:6px; color:#f59e0b;">
         ${otp}
       </span>

     </div>

     <p>This OTP is valid for
       <strong>${expiresInMinutes} minutes</strong>.
       Never share it with anyone.
     </p>`,

    'This is an automated authentication email from ApexAuto Service Centre.'
  );

  return sendPolicyEmail({
    category: ALLOWED_EMAIL_CATEGORIES.OTP,
    to,
    subject,
    html,
    text,
  });
}

// ==========================================
// 2. INVOICE EMAIL
// Invoice with optional PDF attachment
// ==========================================

async function sendInvoiceEmail({
  to,
  customerName,
  invoice,
  vehicle,
  pdfBuffer,
}) {
  const reg = vehicle?.registrationNumber || 'Vehicle';

  const subject =
    `Invoice ${invoice.invoiceNumber} — ApexAuto Service Centre`;

  const itemsText = invoice.items
    .map(
      (item) =>
        `- ${item.title} (x${item.quantity}): Rs. ${item.lineTotal.toFixed(2)}`
    )
    .join('\n');

  const text = `Hello ${customerName},

Thank you for servicing your ${reg} with ApexAuto Service Centre.

Invoice Number: ${invoice.invoiceNumber}
Subtotal: Rs. ${invoice.subtotal.toFixed(2)}
Discount: Rs. ${invoice.discountTotal.toFixed(2)}
Tax (${invoice.taxRate}%): Rs. ${invoice.taxAmount.toFixed(2)}
Grand Total: Rs. ${invoice.grandTotal.toFixed(2)}
Amount Paid: Rs. ${invoice.amountPaid.toFixed(2)}
Balance Due: Rs. ${invoice.balanceDue.toFixed(2)}
Status: ${invoice.paymentStatus}

Items:
${itemsText}`;

  const itemsRows = invoice.items
    .map(
      (item) =>
        `<tr>
          <td style="padding:8px; border-bottom:1px solid #334155;">
            ${item.title}
          </td>

          <td style="padding:8px; border-bottom:1px solid #334155;
            text-align:center;">
            ${item.quantity}
          </td>

          <td style="padding:8px; border-bottom:1px solid #334155;
            text-align:right;">
            &#8377;${item.lineTotal.toFixed(2)}
          </td>
        </tr>`
    )
    .join('');

  const html = wrapHtmlLayout(
    `Invoice ${invoice.invoiceNumber}`,

    `<p>Hello <strong>${customerName}</strong>,</p>

     <p>Your service invoice for
       <strong>${reg}</strong> has been issued.
       Summary below:
     </p>

     <table style="width:100%; border-collapse:collapse;
       margin:16px 0; font-size:13px;">

       <thead>
         <tr style="background:#0f172a; color:#94a3b8;">
           <th style="padding:8px; text-align:left;">Item</th>
           <th style="padding:8px; text-align:center;">Qty</th>
           <th style="padding:8px; text-align:right;">Amount</th>
         </tr>
       </thead>

       <tbody>
         ${itemsRows}
       </tbody>

     </table>

     <div style="background:#0f172a; padding:14px;
       border-radius:8px;">

       <p style="margin:4px 0;">
         Subtotal:
         <strong>&#8377;${invoice.subtotal.toFixed(2)}</strong>
       </p>

       <p style="margin:4px 0;">
         Discount:
         <strong>-&#8377;${invoice.discountTotal.toFixed(2)}</strong>
       </p>

       <p style="margin:4px 0;">
         GST (${invoice.taxRate}%):
         <strong>&#8377;${invoice.taxAmount.toFixed(2)}</strong>
       </p>

       <p style="margin:8px 0 4px; font-size:16px; color:#f59e0b;">
         Grand Total:
         <strong>&#8377;${invoice.grandTotal.toFixed(2)}</strong>
       </p>

       <p style="margin:4px 0;">
         Paid: &#8377;${invoice.amountPaid.toFixed(2)}
         | Balance Due:
         <strong>&#8377;${invoice.balanceDue.toFixed(2)}</strong>
         (${invoice.paymentStatus})
       </p>

     </div>`,

    'You can also view and pay your invoice anytime from your ApexAuto Customer Portal.'
  );

  const attachments = pdfBuffer
    ? [
      {
        filename: `${invoice.invoiceNumber}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ]
    : [];

  return sendPolicyEmail({
    category: ALLOWED_EMAIL_CATEGORIES.INVOICE,
    to,
    subject,
    html,
    text,
    attachments,
  });
}

// ==========================================
// 3. PROMOTIONAL EMAIL
// Offers and coupon codes
// ==========================================

async function sendPromotionalEmail({
  to,
  customerName,
  offer,
}) {
  const discountLabel =
    offer.discountType === 'percentage'
      ? `${offer.discountValue}% OFF`
      : `Rs. ${offer.discountValue} OFF`;

  const expiryStr = new Date(offer.expiryDate).toLocaleDateString('en-IN');

  const subject =
    `${offer.name} (${discountLabel}) — ApexAuto Special Offer`;

  const text = `Hello ${customerName},

${offer.name}
${offer.description}

Use Coupon Code: ${offer.code}
Discount: ${discountLabel}
Valid Until: ${expiryStr}`;

  const html = wrapHtmlLayout(
    'Exclusive Service Offer',

    `<p>Hello <strong>${customerName}</strong>,</p>

     <h2 style="margin:0 0 8px; color:#f59e0b;">
       ${offer.name}
     </h2>

     <p>${offer.description}</p>

     <div style="margin:18px 0; padding:16px;
       background:#0f172a; border:1px solid #f59e0b;
       border-radius:8px; text-align:center;">

       <div style="font-size:12px; color:#94a3b8;">
         USE COUPON CODE
       </div>

       <div style="font-size:24px; font-weight:700;
         color:#ffffff; margin:6px 0;">
         ${offer.code}
       </div>

       <div style="font-size:14px; color:#f59e0b;
         font-weight:600;">
         ${discountLabel} • Valid until ${expiryStr}
       </div>

     </div>`,

    'You received this offer because marketing emails are enabled in your ApexAuto profile. You can opt out anytime in Profile Settings.'
  );

  return sendPolicyEmail({
    category: ALLOWED_EMAIL_CATEGORIES.PROMOTION,
    to,
    subject,
    html,
    text,
  });
}

// ==========================================
// 4. MAINTENANCE REMINDER EMAIL
// Scheduled vehicle reminders
// ==========================================

async function sendMaintenanceReminderEmail({
  to,
  customerName,
  vehicle,
  reminder,
}) {
  const vehicleName =
    `${vehicle.make} ${vehicle.model} (${vehicle.registrationNumber})`;

  const subject =
    `Maintenance Reminder for ${vehicle.registrationNumber} — ApexAuto`;

  const text = `Hello ${customerName},

This is a scheduled maintenance reminder for your ${vehicleName}.

${reminder.message}

Current Odometer: ${vehicle.odometerReading} km.

Book your next service at ApexAuto Service Centre to keep your warranty and maintenance passport up to date.`;

  const html = wrapHtmlLayout(
    'Scheduled Maintenance Reminder',

    `<p>Hello <strong>${customerName}</strong>,</p>

     <p>Your vehicle <strong>${vehicleName}</strong>
       has an upcoming or due maintenance check:
     </p>

     <div style="margin:16px 0; padding:14px;
       background:#0f172a; border-left:4px solid #f59e0b;
       border-radius:6px;">

       <p style="margin:0; font-weight:600; color:#ffffff;">
         ${reminder.message}
       </p>

       <p style="margin:6px 0 0; font-size:13px;
         color:#94a3b8;">
         Recorded Odometer:
         ${vehicle.odometerReading.toLocaleString('en-IN')} km
       </p>

     </div>

     <p>Log in to your ApexAuto Customer Dashboard
       to schedule a convenient service slot.
     </p>`,

    'You can manage maintenance reminder email preferences anytime in your ApexAuto profile.'
  );

  return sendPolicyEmail({
    category: ALLOWED_EMAIL_CATEGORIES.MAINTENANCE_REMINDER,
    to,
    subject,
    html,
    text,
  });
}

// ==========================================
// EXPORTS
// Keep existing function names unchanged.
// ==========================================

module.exports = {
  ALLOWED_EMAIL_CATEGORIES,
  sendPolicyEmail,
  sendOtpEmail,
  sendInvoiceEmail,
  sendPromotionalEmail,
  sendMaintenanceReminderEmail,
};