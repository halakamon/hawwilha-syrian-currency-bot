import { createBot } from "./bot";
import { config } from "./config";
import { createServices } from "./services";
import { applyMigrations, createLocalD1 } from "./storage/sqlite-adapter";

// Local development entry (long polling). On Cloudflare the entry point is worker.ts instead.
async function main(): Promise<void> {
  // A local SQLite file stands in for Cloudflare D1 while developing.
  const db = createLocalD1(".dev.sqlite");
  applyMigrations(db);

  const services = createServices({
    db,
    apiKey: process.env.LIRASCOPE_API_KEY,
    apiSecret: process.env.LIRASCOPE_API_SECRET,
  });
  const bot = createBot(config.botToken, services);

  // ظهور الأوامر بقائمة تلغرام
  await bot.api.setMyCommands([
    { command: "start", description: "القائمة الرئيسية" },
    { command: "rates", description: "أسعار الصرف" },
    { command: "calc", description: "حاسبة العملات" },
    { command: "help", description: "طريقة الاستخدام" },
    { command: "about", description: "عن البوت" },
  ]);

  // إيقاف نظيف عند Ctrl+C
  const stop = (): void => {
    void bot.stop();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  await bot.start({
    drop_pending_updates: true, // تجاهل الرسائل المتراكمة أثناء ما كان البوت مطفي
    onStart: (info) => {
      console.log(`Bot @${info.username} is running. Press Ctrl+C to stop.`);
    },
  });
}

main().catch((error: unknown) => {
  console.error("Fatal error:", error);
  process.exit(1);
});