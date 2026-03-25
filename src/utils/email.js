const { otpEmailTemplate, galleryAccessEmailTemplate } = require("./emailTemplates");

const sendBrevoEmail = async ({ to, subject, htmlContent, textContent }) => {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  const senderName = process.env.BREVO_SENDER_NAME || "Studio";

  if (!apiKey) {
    throw new Error("BREVO_API_KEY is missing");
  }
  if (!senderEmail) {
    throw new Error("BREVO_SENDER_EMAIL is missing");
  }

  const payload = {
    sender: { name: senderName, email: senderEmail },
    to: Array.isArray(to) ? to : [{ email: to }],
    subject,
    htmlContent,
    textContent,
  };

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Brevo API error (${response.status}): ${body}`);
  }

  return response.json().catch(() => ({}));
};

const sendOtpEmail = async ({ to, otp, minutes }) => {
  const senderName = process.env.BREVO_SENDER_NAME || "Studio";
  const { subject, html, text } = otpEmailTemplate({ otp, minutes, senderName });
  return sendBrevoEmail({ to, subject, htmlContent: html, textContent: text });
};

const buildGalleryLink = (mediaId) => {
  const baseUrl = process.env.FRONTEND_URL;
  if (!baseUrl) {
    throw new Error("FRONTEND_URL is missing");
  }

  const rawPath = process.env.FRONTEND_GALLERY_PATH || "/gallery";
  const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  const trimmedBase = baseUrl.replace(/\/+$/, "");

  return `${trimmedBase}${path}?mediaId=${mediaId}`;
};

const sendGalleryAccessEmail = async ({ to, name, media }) => {
  const senderName = process.env.BREVO_SENDER_NAME || "Studio";
  const link = buildGalleryLink(media._id.toString());
  const { subject, html, text } = galleryAccessEmailTemplate({
    name,
    title: media.title,
    senderName,
    link,
  });
  return sendBrevoEmail({ to, subject, htmlContent: html, textContent: text });
};

module.exports = { sendOtpEmail, sendGalleryAccessEmail };