import "dotenv/config";

// قراءة متغير بيئة إجباري، وإيقاف البرنامج برسالة واضحة إذا ما كان موجود
function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Check that your .env file exists and contains ${name}=...`,
    );
  }

  return value;
}

// شكل توكن تلغرام: أرقام، نقطتين، ثم أحرف وأرقام و _ و -
const TOKEN_PATTERN = /^\d+:[A-Za-z0-9_-]+$/;

const botToken = requireEnv("BOT_TOKEN");

if (!TOKEN_PATTERN.test(botToken)) {
  // ما منطبع التوكن بالرسالة حتى ما ينكشف بالغلط
  throw new Error(
    "BOT_TOKEN has an invalid format. Make sure you pasted the real token from BotFather, with no quotes or extra spaces.",
  );
}

export const config = {
  botToken,
};