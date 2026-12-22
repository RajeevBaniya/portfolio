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

  if (!response.ok) throw new Error(`EmailJS ${response.status}`);
}

const SITE_URL = "https://baniyarajeev.com.np";

export const sendQuestionAlert = ({ id, key, name, email, question }) =>
  sendEmail("EMAILJS_TEMPLATE_CONTACT", {
    from_name: name,
    from_email: "",
    message: [
      "A visitor asked Jeeva a question it could not answer.",
      `Answer here (sign in with Google). It shows in their chat if they are still there; if not, it is emailed to them:\n${SITE_URL}/reply/${id}#${key}`,
      `From: ${name} (${email})`,
      question,
    ].join("\n\n"),
  });

export const sendMoreQuestionAlert = ({ name, email, question }) =>
  sendEmail("EMAILJS_TEMPLATE_CONTACT", {
    from_name: name,
    from_email: "",
    message: [
      "The same visitor added another question to the one they sent earlier. Open the earlier link to see and answer both.",
      `From: ${name} (${email})`,
      question,
    ].join("\n\n"),
  });

export const sendReplyEmail = ({ name, email, question, more = [], reply }) =>
  sendEmail("EMAILJS_TEMPLATE_REPLY", {
    to_email: email,
    to_name: name,
    question: [question, ...more].join("\n\n"),
    reply,
  });

export const sendContactEmail = ({ name, email, message }) =>
  sendEmail("EMAILJS_TEMPLATE_CONTACT", { from_name: name, from_email: email, message });
