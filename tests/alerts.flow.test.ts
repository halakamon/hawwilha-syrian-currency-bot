import { describe, expect, it, vi } from "vitest";
import { MAX_ALERTS_PER_USER } from "../src/alerts/alerts.types";
import { callbackDataOf, createTestBot, findCall, textOf } from "./helpers/bot";
import { SAMPLE_API_RESPONSE, jsonResponse } from "./helpers/fixtures";

const PROMPT_USD_MARKET_SELL_GTE =
  "🔔 تنبيه جديد\n💵 الدولار الأمريكي USD • سعر السوق • مبيع (Sell)\nالشرط: السعر أكبر من أو يساوي\n\nاكتب القيمة المستهدفة بالليرة الجديدة (مثال: 150).";

async function createUsdAlert(harness: ReturnType<typeof createTestBot>, value = "150", userId = 1) {
  await harness.press(`a:ok:USD:M:S:G:${value}`, userId);
}

describe("creating an alert", () => {
  it("shows an empty list at first", async () => {
    const { press } = createTestBot();
    const edit = findCall(await press("m:alerts"), "editMessageText");

    expect(textOf(edit)).toContain("ما عندك تنبيهات");
    expect(callbackDataOf(edit)).toEqual(["a:new", "m:home"]);
  });

  it("walks currency -> source -> price type -> condition -> value", async () => {
    const { press } = createTestBot();

    expect(callbackDataOf(findCall(await press("a:new"), "editMessageText"))).toContain("a:c:USD");
    expect(callbackDataOf(findCall(await press("a:c:USD"), "editMessageText"))).toEqual([
      "a:s:USD:C",
      "a:s:USD:M",
      "a:new",
    ]);
    expect(callbackDataOf(findCall(await press("a:s:USD:M"), "editMessageText"))).toContain("a:t:USD:M:X");
    expect(callbackDataOf(findCall(await press("a:t:USD:M:S"), "editMessageText"))).toEqual([
      "a:k:USD:M:S:G",
      "a:k:USD:M:S:L",
      "a:s:USD:M",
    ]);

    const prompt = findCall(await press("a:k:USD:M:S:G"), "sendMessage");
    expect(textOf(prompt)).toBe(
      PROMPT_USD_MARKET_SELL_GTE.replace(
        "\n\nاكتب",
        "\n\nالسعر الحالي: 147 ل.س (14,700 قديمة)\nاكتب",
      ),
    );
    expect(prompt?.payload.reply_markup).toMatchObject({ force_reply: true });
  });

  it("asks for confirmation with a summary, then saves with the right owner", async () => {
    const { send, press, services } = createTestBot();
    const summary = findCall(await send("150", PROMPT_USD_MARKET_SELL_GTE, 7), "sendMessage");

    expect(textOf(summary)).toContain("تأكيد التنبيه");
    expect(textOf(summary)).toContain("أكبر من أو يساوي <b>150 ل.س (15,000 قديمة)</b>");
    expect(callbackDataOf(summary)).toEqual(["a:ok:USD:M:S:G:150", "m:alerts"]);

    const done = findCall(await press("a:ok:USD:M:S:G:150", 7), "editMessageText");
    expect(textOf(done)).toContain("تم إنشاء التنبيه #1");

    const saved = await services.alerts.list(7);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      telegramUserId: 7,
      chatId: 7,
      currency: "USD",
      source: "MARKET",
      rateType: "sell",
      condition: "gte",
      targetValue: 150,
      status: "active",
    });
  });

  it("does not create a duplicate when the confirm button is pressed twice", async () => {
    const harness = createTestBot();
    await createUsdAlert(harness);
    const second = findCall(await harness.press("a:ok:USD:M:S:G:150"), "editMessageText");

    expect(textOf(second)).toContain("عندك تنبيه مطابق");
    expect(await harness.services.alerts.list(1)).toHaveLength(1);
  });

  it("warns when the condition is already true", async () => {
    const { send } = createTestBot();
    const summary = findCall(await send("140", PROMPT_USD_MARKET_SELL_GTE), "sendMessage");
    expect(textOf(summary)).toContain("الشرط محقق حالياً");
  });

  it("catches a value typed in old pounds and offers the new-pound value", async () => {
    const { send } = createTestBot();
    const reply = findCall(await send("15000", PROMPT_USD_MARKET_SELL_GTE), "sendMessage");

    expect(textOf(reply)).toContain("بعيدة كتير");
    expect(textOf(reply)).toContain("150 ل.س (15,000 قديمة)");
    expect(callbackDataOf(reply)).toContain("a:ok:USD:M:S:G:150");
  });

  it("rejects a far-away value with no sensible suggestion", async () => {
    const { send } = createTestBot();
    const reply = findCall(await send("90000000", PROMPT_USD_MARKET_SELL_GTE), "sendMessage");
    expect(textOf(reply)).toContain("بعيدة كتير");
    expect(callbackDataOf(reply).some((data) => data.startsWith("a:ok:"))).toBe(false);
  });

  it.each(["abc", "-5", "0", "1e9999"])("rejects the value %s", async (value) => {
    const { send } = createTestBot();
    const reply = findCall(await send(value, PROMPT_USD_MARKET_SELL_GTE), "sendMessage");
    expect(textOf(reply)).toContain("ما فهمت القيمة");
  });

  it("refuses an official price the source does not publish", async () => {
    const { press } = createTestBot();
    const calls = await press("a:k:EUR:C:S:G");

    expect(findCall(calls, "sendMessage")).toBeUndefined();
    expect(textOf(findCall(calls, "editMessageText"))).toContain("غير متوفر");
  });

  it("still lets the user save an alert when rates cannot be loaded", async () => {
    const { send } = createTestBot(async () => new Response("down", { status: 503 }));
    const summary = findCall(await send("150", PROMPT_USD_MARKET_SELL_GTE), "sendMessage");

    expect(textOf(summary)).toContain("تأكيد التنبيه");
    expect(textOf(summary)).toContain("تعذر جلب أسعار الصرف");
    expect(callbackDataOf(summary)).toContain("a:ok:USD:M:S:G:150");
  });

  it("enforces the per-user limit", async () => {
    const harness = createTestBot();
    for (let i = 1; i <= MAX_ALERTS_PER_USER; i += 1) await createUsdAlert(harness, String(100 + i));

    const edit = findCall(await harness.press("a:ok:USD:M:S:G:999"), "editMessageText");
    expect(textOf(edit)).toContain(`${MAX_ALERTS_PER_USER}`);
    expect(await harness.services.alerts.list(1)).toHaveLength(MAX_ALERTS_PER_USER);
  });
});

describe("managing alerts", () => {
  it("lists, views, pauses, resumes and deletes", async () => {
    const harness = createTestBot();
    await createUsdAlert(harness);

    const list = findCall(await harness.press("m:alerts"), "editMessageText");
    expect(textOf(list)).toContain("#1");
    expect(callbackDataOf(list)).toContain("a:v:1");

    const view = findCall(await harness.press("a:v:1"), "editMessageText");
    expect(textOf(view)).toContain("🟢 نشط");
    expect(callbackDataOf(view)).toContain("a:p:1");

    const paused = findCall(await harness.press("a:p:1"), "editMessageText");
    expect(textOf(paused)).toContain("⏸ موقوف");
    expect(callbackDataOf(paused)).toContain("a:r:1");

    const resumed = findCall(await harness.press("a:r:1"), "editMessageText");
    expect(textOf(resumed)).toContain("🟢 نشط");

    const confirm = findCall(await harness.press("a:d:1"), "editMessageText");
    expect(callbackDataOf(confirm)).toEqual(["a:x:1", "a:v:1"]);
    expect(await harness.services.alerts.list(1)).toHaveLength(1); // not deleted yet

    const removed = findCall(await harness.press("a:x:1"), "editMessageText");
    expect(textOf(removed)).toContain("تم حذف التنبيه #1");
    expect(await harness.services.alerts.list(1)).toHaveLength(0);
  });

  it("shows a triggered alert and lets the user re-activate it", async () => {
    const harness = createTestBot();
    await createUsdAlert(harness, "140");
    await harness.services.alerts.claimTrigger(1, 147);

    const view = findCall(await harness.press("a:v:1"), "editMessageText");
    expect(textOf(view)).toContain("✅ تحقق");
    expect(textOf(view)).toContain("السعر وقتها: 147 ل.س");
    expect(callbackDataOf(view)).toContain("a:r:1");

    const resumed = findCall(await harness.press("a:r:1"), "editMessageText");
    expect(textOf(resumed)).toContain("🟢 نشط");
  });

  it("does not let another user see, pause, resume or delete someone else's alert", async () => {
    const harness = createTestBot();
    await createUsdAlert(harness, "150", 1);

    for (const data of ["a:v:1", "a:p:1", "a:r:1", "a:d:1", "a:x:1"]) {
      const edit = findCall(await harness.press(data, 2), "editMessageText");
      expect(textOf(edit)).not.toContain("تنبيه #1");
      expect(textOf(edit)).not.toContain("150");
    }

    const mine = await harness.services.alerts.list(1);
    expect(mine).toHaveLength(1);
    expect(mine[0]?.status).toBe("active");
    expect(await harness.services.alerts.list(2)).toEqual([]);
  });

  it("each user only sees their own alerts", async () => {
    const harness = createTestBot();
    await createUsdAlert(harness, "150", 1);
    await createUsdAlert(harness, "160", 2);

    const list = findCall(await harness.press("m:alerts", 2), "editMessageText");
    expect(textOf(list)).toContain("160");
    expect(textOf(list)).not.toContain("150");
  });

  it("answers unknown or broken alert buttons", async () => {
    const { press } = createTestBot();
    for (const data of ["a:zzz", "a:v:abc", "a:c:GBP", "a:ok:USD:M:S:G"]) {
      const calls = await press(data);
      expect(findCall(calls, "answerCallbackQuery")?.payload.text).toContain("ما عاد شغّال");
    }
  });

  it("tells the user when the database is temporarily unavailable", async () => {
    const harness = createTestBot();
    vi.spyOn(harness.services.alerts, "list").mockRejectedValue(new Error("D1 is down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const calls = await harness.press("m:alerts");
    expect(textOf(findCall(calls, "sendMessage"))).toContain("خطأ مؤقت");
  });

  it("works from the /alerts command", async () => {
    const harness = createTestBot();
    await createUsdAlert(harness);
    const reply = findCall(await harness.send("/alerts"), "sendMessage");
    expect(textOf(reply)).toContain("#1");
  });
});

describe("alerts do not break the other features", () => {
  it("keeps the rates, calculator and converter working", async () => {
    const harness = createTestBot(async () => jsonResponse(SAMPLE_API_RESPONSE));
    expect(textOf(findCall(await harness.press("r:USD"), "editMessageText"))).toContain("مبيع: 147 ل.س");
    const converted = findCall(await harness.send("20000", "أرسل المبلغ بالليرة القديمة."), "sendMessage");
    expect(textOf(converted)).toContain("<b>200</b> ليرة جديدة");
  });
});