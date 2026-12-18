require('dotenv').config({ quiet: true });

const isProduction = process.env.NODE_ENV === 'production';
if (isProduction && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required in production');
}

module.exports = {
  port: process.env.PORT || 5000,
  jwtSecret: process.env.JWT_SECRET || 'default_secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '23h',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  cookieSameSite: process.env.COOKIE_SAME_SITE || 'lax',
  databaseUrl: process.env.DATABASE_URL || '',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  // Password reset emails (issue #30). Sent through the Brevo HTTP API, because
  // Render Free blocks outbound SMTP ports. Without BREVO_API_KEY nothing is sent
  // and, outside production/test, the reset link is printed to the server console.
  mail: {
    brevoApiKey: process.env.BREVO_API_KEY || '',
    fromEmail: process.env.MAIL_FROM_EMAIL || '',
    fromName: process.env.MAIL_FROM_NAME || 'Tracker of water',
  },
  resetPasswordTtlMinutes: Number(process.env.RESET_PASSWORD_TTL_MINUTES) || 60,
  prisma: require('./prisma'),
};
