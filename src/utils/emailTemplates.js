const otpEmailTemplate = ({ otp, minutes, senderName }) => {
  const safeMinutes = minutes || 10;
  const subject = `${senderName} Login OTP`;
  const text = `Your OTP is ${otp}. It is valid for ${safeMinutes} minutes.`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #111;">
      <h2 style="margin-bottom: 8px;">${senderName} Login OTP</h2>
      <p style="margin-top: 0;">Use this code to login:</p>
      <div style="font-size: 24px; font-weight: bold; letter-spacing: 2px; margin: 12px 0;">${otp}</div>
      <p style="margin-top: 0;">This code will expire in <strong>${safeMinutes} minutes</strong>.</p>
      <p style="margin-top: 16px; font-size: 12px; color: #666;">If you did not request this, you can ignore this email.</p>
    </div>
  `;

  return { subject, text, html };
};

const galleryAccessEmailTemplate = ({ name, title, senderName, link }) => {
  const safeTitle = title || "Gallery";
  const subject = `${senderName} Gallery Access`;
  const greeting = name ? `Hi ${name},` : "Hello,";
  const text = `${greeting}\nYou now have access to: ${safeTitle}.\nOpen: ${link}\nPlease login with your email to view your gallery.`;
  const html = `
    <div style="font-family: Arial, sans-serif; color: #111;">
      <h2 style="margin-bottom: 8px;">Gallery Access Granted</h2>
      <p style="margin-top: 0;">${greeting}</p>
      <p style="margin-top: 0;">You now have access to: <strong>${safeTitle}</strong>.</p>
      <p style="margin-top: 12px;">Open your gallery:</p>
      <p style="margin-top: 4px;">
        <a href="${link}" style="color: #0b57d0;">${link}</a>
      </p>
      <p style="margin-top: 12px;">Please login with your email to view your gallery.</p>
      <p style="margin-top: 16px; font-size: 12px; color: #666;">If this was not expected, please contact us.</p>
    </div>
  `;

  return { subject, text, html };
};

module.exports = { otpEmailTemplate, galleryAccessEmailTemplate };