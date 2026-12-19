import { createBot } from "./bot";
import { config } from "./config";

async function main(): Promise<void> {
  const bot = createBot(config.botToken);

  // ظهور الأوامر بقائمة تلغرام
  await bot.api.setMyCommands([
    { command: "start", description: "ابدأ واختار اتجاه التحويل" },
    { command: "help", description: "طريقة الاستخدام" },
    { command: "about", description: "عن البوت ومعامل التحويل" },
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