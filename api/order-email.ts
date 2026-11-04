import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./lib/env";

let cachedTransporter: Transporter | null = null;

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[char];
  });
}

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const user = env.smtpUser;
  const pass = env.smtpPass;

  if (!user || !pass) {
    console.warn("[order-email] SMTP credentials are missing.");
    return null;
  }

  cachedTransporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });

  return cachedTransporter;
}

type OrderEmailInput = {
  customerEmail: string;
  customerName: string;
  orderNumber: string;
  status: "confirmed" | "shipped";
  trackingNumber?: string | null;
};

export async function sendOrderStatusEmail(input: OrderEmailInput) {
  const transporter = getTransporter();

  if (!transporter) {
    throw new Error("Order email service is not configured.");
  }

  const isShipped = input.status === "shipped";

  const subject = isShipped
    ? `Your CroChic order ${input.orderNumber} is on its way!`
    : `Your CroChic order ${input.orderNumber} is confirmed!`;

  const heading = isShipped
    ? "Your order is on its way!"
    : "Your order is confirmed!";

  const message = isShipped
    ? "Your CroChic order has been shipped. We hope you love your new crochet pieces!"
    : "We've confirmed your order and are getting everything ready for you. Thank you for choosing CroChic!";

  const trackingHtml = input.trackingNumber
    ? `<p style="margin-top:20px"><strong>Tracking number:</strong> ${escapeHtml(input.trackingNumber)}</p>`
    : "";

  const trackingText = input.trackingNumber
    ? `\nTracking number: ${input.trackingNumber}`
    : "";

  const html = `
    <div style="font-family:Arial,sans-serif;background:#faf7f5;padding:35px 15px;color:#403532">
      <div style="max-width:560px;margin:auto;background:#ffffff;padding:35px;border-radius:12px">
        <h1 style="text-align:center;color:#b87983;font-size:30px">CroChic</h1>
        <h2 style="text-align:center">${heading}</h2>
        <p>Hello ${escapeHtml(input.customerName)},</p>
        <p>${message}</p>
        <div style="background:#faf7f5;padding:18px;border-radius:8px;margin-top:25px">
          <p><strong>Order number:</strong> ${input.orderNumber}</p>
          ${trackingHtml}
        </div>
        <p style="margin-top:30px">With love,<br><strong>The CroChic Team</strong></p>
      </div>
    </div>
  `;

  const text = `
Hello ${input.customerName},

${message}

Order number: ${input.orderNumber}${trackingText}

With love,
The CroChic Team
  `;

  await transporter.sendMail({
    from: `"CroChic" <${env.smtpUser}>`,
    to: input.customerEmail,
    subject,
    text,
    html,
  });

  console.log(
    `[order-email] ${input.status} email sent to ${input.customerEmail}`,
  );
}
