// أداة صغيرة لربط البوت مع تلغرام. الاستخدام:
//   npm run webhook:set      ربط تلغرام بالـ Worker + تسجيل الأوامر
//   npm run webhook:info     عرض حالة الربط
//   npm run webhook:delete   إلغاء الربط
const { BOT_TOKEN, WEBHOOK_SECRET, WORKER_URL } = process.env;
const action = process.argv[2];

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!BOT_TOKEN) fail("Missing BOT_TOKEN in .env");

async function callTelegram(method, body = {}) {
  let data;
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/${method}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    data = await response.json();
  } catch (error) {
    fail(
      `${method} failed: ${error instanceof Error ? error.message : "network error"}`,
    );
  }
  if (!data.ok) fail(`${method} failed: ${data.description}`);
  return data.result;
}

if (action === "set") {
  if (!WORKER_URL || !WORKER_URL.startsWith("https://")) {
    fail("Set WORKER_URL in .env (must start with https://)");
  }
  if (!WEBHOOK_SECRET || !/^[A-Za-z0-9_-]{16,256}$/.test(WEBHOOK_SECRET)) {
    fail("Set WEBHOOK_SECRET in .env (16-256 chars: letters, digits, _ or -)");
  }

  await callTelegram("setWebhook", {
    url: WORKER_URL,
    secret_token: WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true,
  });
  await callTelegram("setMyCommands", {
    commands: [
      { command: "start", description: "القائمة الرئيسية" },
      { command: "rates", description: "أسعار الصرف" },
      { command: "calc", description: "حاسبة العملات" },
      { command: "help", description: "طريقة الاستخدام" },
      { command: "about", description: "عن البوت" },
      { command: "alerts", description: "تنبيهات الأسعار" },
    ],
  });
  console.log("OK: webhook is set and commands are registered.");
} else if (action === "delete") {
  await callTelegram("deleteWebhook", { drop_pending_updates: true });
  console.log("OK: webhook deleted.");
} else if (action === "info") {
  const info = await callTelegram("getWebhookInfo");
  console.log({
    url: info.url || "(none)",
    pending_update_count: info.pending_update_count,
    last_error_date: info.last_error_date
      ? new Date(info.last_error_date * 1000).toISOString()
      : "(none)",
    last_error_message: info.last_error_message ?? "(none)",
  });
} else {
  fail("Usage: node scripts/webhook.mjs set | info | delete");
}
