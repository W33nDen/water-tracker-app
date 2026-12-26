const config = require('../config');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/**
 * Sends a transactional email through the Brevo HTTP API (issue #30).
 * HTTP instead of SMTP because Render Free blocks outbound SMTP ports.
 *
 * Without BREVO_API_KEY / MAIL_FROM_EMAIL the email is not sent:
 *   - development: the message is printed to the console, so the flow can be tested locally;
 *   - test: silent;
 *   - production: a warning is logged.
 *
 * @param {{ to: string, subject: string, html: string, text: string }} message
 * @returns {Promise<boolean>} true if the email was handed to Brevo
 */
const sendEmail = async ({ to, subject, html, text }) => {
  const { brevoApiKey, fromEmail, fromName } = config.mail;

  if (!brevoApiKey || !fromEmail) {
    const env = process.env.NODE_ENV;
    if (env === 'production') {
      console.warn('[sendEmail] BREVO_API_KEY or MAIL_FROM_EMAIL is not set: email was not sent');
    } else if (env !== 'test') {
      console.log(`\n[sendEmail] (dev, not sent) To: ${to}\nSubject: ${subject}\n${text}\n`);
    }
    return false;
  }

  const response = await fetch(BREVO_URL, {
    method: 'POST',
    headers: {
      'api-key': brevoApiKey,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { email: fromEmail, name: fromName },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    throw new Error(`Brevo responded ${response.status}: ${details}`);
  }
  return true;
};

module.exports = sendEmail;
