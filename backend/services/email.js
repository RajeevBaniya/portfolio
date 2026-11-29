const EMAILJS_URL = "https://api.emailjs.com/api/v1.0/email/send";

async function sendEmail(templateName, templateParams) {
  const required = ["EMAILJS_SERVICE_ID", "EMAILJS_PUBLIC_KEY", "EMAILJS_PRIVATE_KEY", templateName];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(", ")}`);

  const response = await fetch(EMAILJS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      service_id: process.env.EMAILJS_SERVICE_ID,
      template_id: process.env[templateName],
      user_id: process.env.EMAILJS_PUBLIC_KEY,
      accessToken: process.env.EMAILJS_PRIVATE_KEY,
      template_params: templateParams,
    }),
    signal: AbortSignal.timeout(15_000),
  });

  // The reason (e.g. "Gmail_API: Invalid grant") goes to the server log only.
  if (!response.ok) throw new Error(`EmailJS ${response.status}: ${await response.text()}`);
}

const SITE_URL = "https://baniyarajeev.com.np";

// Uses the contact template. No from_email, so the email's Reply button does not address the visitor.
// The key follows "#", which browsers never send to a server. The link comes before the visitor's
// own text, so a link typed there is less easily mistaken for it.
export const sendQuestionAlert = ({ id, key, name, email, question }) =>
  sendEmail("EMAILJS_TEMPLATE_CONTACT", {
    from_name: name,
    from_email: "",
    message: [
      "A visitor asked Jeeva a question it could not answer.",
      `Answer here (sign in with Google). It shows in their chat if still open and is emailed to them:\n${SITE_URL}/reply/${id}#${key}`,
      `From: ${name} (${email})`,
      question,
    ].join("\n\n"),
  });

export const sendReplyEmail = ({ name, email, question, reply }) =>
  sendEmail("EMAILJS_TEMPLATE_REPLY", { to_email: email, to_name: name, question, reply });

export const sendContactEmail = ({ name, email, message }) =>
  sendEmail("EMAILJS_TEMPLATE_CONTACT", { from_name: name, from_email: email, message });
