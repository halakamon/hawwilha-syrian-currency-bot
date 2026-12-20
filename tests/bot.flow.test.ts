import { describe, expect, it } from "vitest";
import {
  callbackDataOf,
  createTestBot,
  findCall,
  textOf,
} from "./helpers/bot";

const CALC_PROMPT_USD_MARKET_SELL = "💱 حاسبة العملات\n💵 الدولار الأمريكي USD • سعر السوق • مبيع (Sell)\n\nأرسل المبلغ بـ USD.";

describe("main menu", () => {
  it("/start shows the main menu", async () => {
    const { send } = createTestBot();
    const calls = await send("/start");
    const reply = findCall(calls, "sendMessage");

    expect(textOf(reply)).toContain("مرحباً بك في");
    expect(callbackDataOf(reply)).toEqual(["m:conv", "m:rates", "m:calc", "m:alerts", "m:help"]);
  });

  it("menu buttons edit the current screen", async () => {
    const { press } = createTestBot();
    const calls = await press("m:rates");

    expect(findCall(calls, "answerCallbackQuery")).toBeDefined();
    const edit = findCall(calls, "editMessageText");
    expect(textOf(edit)).toContain("أسعار الصرف");
    expect(callbackDataOf(edit)).toContain("r:USD");
    expect(callbackDataOf(edit)).toContain("r:ALL");
  });

  it("unknown buttons are answered instead of hanging", async () => {
    const { press } = createTestBot();
    const calls = await press("zzz:1");
    expect(findCall(calls, "answerCallbackQuery")?.payload.text).toContain("ما عاد شغّال");
  });
});

describe("exchange rates screens", () => {
  it("shows official and market prices for a currency", async () => {
    const { press } = createTestBot();
    const edit = findCall(await press("r:USD"), "editMessageText");

    expect(textOf(edit)).toContain("السعر الرسمي");
    expect(textOf(edit)).toContain("سعر السوق");
    expect(textOf(edit)).toContain("مبيع: 147 ل.س");
  });

  it("calls the API once and then serves the cache", async () => {
    const { press, fetchMock } = createTestBot();
    await press("r:USD");
    await press("r:EUR");
    await press("r:ALL");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tells the user when rates cannot be fetched (no fake data)", async () => {
    const { press } = createTestBot(async () => new Response("down", { status: 503 }));
    const edit = findCall(await press("r:USD"), "editMessageText");

    expect(textOf(edit)).toContain("تعذر جلب أسعار الصرف");
    expect(textOf(edit)).not.toMatch(/\d{3}/); // no numbers at all
    expect(callbackDataOf(edit)).toContain("r:USD"); // retry button
  });
});

describe("currency calculator", () => {
  it("walks currency -> source -> price type -> amount prompt", async () => {
    const { press } = createTestBot();

    const source = findCall(await press("c:cur:USD"), "editMessageText");
    expect(callbackDataOf(source)).toContain("c:src:USD:M");

    const side = findCall(await press("c:src:USD:M"), "editMessageText");
    expect(callbackDataOf(side)).toContain("c:go:USD:M:S");
    expect(callbackDataOf(side)).toContain("c:go:USD:M:B");

    const prompt = findCall(await press("c:go:USD:M:S"), "sendMessage");
    expect(textOf(prompt)).toBe(CALC_PROMPT_USD_MARKET_SELL);
    expect(prompt?.payload.reply_markup).toMatchObject({ force_reply: true });
  });

  it("calculates from the reply to the prompt", async () => {
    const { send } = createTestBot();
    const reply = findCall(await send("100", CALC_PROMPT_USD_MARKET_SELL), "sendMessage");

    expect(textOf(reply)).toContain("نتيجة التحويل");
    expect(textOf(reply)).toContain("بالليرة الجديدة: <b>14,700</b>");
    expect(textOf(reply)).toContain("بالليرة القديمة: <b>1,470,000</b>");
    expect(callbackDataOf(reply)).toContain("c:go:USD:M:S"); // "new amount, same settings"
  });

  it("uses the buy price when the prompt says buy", async () => {
    const { send } = createTestBot();
    const prompt = CALC_PROMPT_USD_MARKET_SELL.replace("مبيع (Sell)", "شراء (Buy)");
    const reply = findCall(await send("100", prompt), "sendMessage");
    expect(textOf(reply)).toContain("بالليرة الجديدة: <b>14,650</b>");
  });

  it("rejects a bad amount politely", async () => {
    const { send } = createTestBot();
    const reply = findCall(await send("abc", CALC_PROMPT_USD_MARKET_SELL), "sendMessage");
    expect(textOf(reply)).toContain("ما فهمت المبلغ");
  });

  it("explains when an official rate does not exist for that currency", async () => {
    const { send } = createTestBot();
    const prompt = "💱 حاسبة العملات\n💶 اليورو EUR • السعر الرسمي • مبيع (Sell)\n\nأرسل المبلغ بـ EUR.";
    const reply = findCall(await send("100", prompt), "sendMessage");

    expect(textOf(reply)).toContain("غير متوفر");
    expect(textOf(reply)).toContain("ينشر سعر الدولار فقط");
  });

  it("does not treat a plain number (no reply to the prompt) as calculator input", async () => {
    const { send } = createTestBot();
    // Same text, but NOT a reply to the bot: falls through to the old/new converter.
    const reply = findCall(await send("100"), "sendMessage");
    expect(textOf(reply)).toContain("اختار اتجاه التحويل");
  });
});

describe("old/new Syrian pound converter (regression)", () => {
  it("converts a reply to the direction prompt", async () => {
    const { press, send } = createTestBot();
    const prompt = findCall(await press("dir:oldToNew"), "sendMessage");
    expect(textOf(prompt)).toBe("أرسل المبلغ بالليرة القديمة.");

    const reply = findCall(await send("20000", textOf(prompt)), "sendMessage");
    expect(textOf(reply)).toContain("<b>20,000</b> ليرة قديمة");
    expect(textOf(reply)).toContain("<b>200</b> ليرة جديدة");
  });

  it("asks for a direction when a bare number arrives, then converts", async () => {
    const { send, press } = createTestBot();
    const ask = findCall(await send("٢٠٠٠٠"), "sendMessage");
    expect(callbackDataOf(ask)).toEqual(["cv:oldToNew:20000", "cv:newToOld:20000"]);

    const result = findCall(await press("cv:newToOld:20000"), "sendMessage");
    expect(textOf(result)).toContain("<b>2,000,000</b> ليرة قديمة");
    expect(callbackDataOf(result)).toContain("cv:oldToNew:20000"); // reverse button
  });

  it("shows the direction chooser from the main menu", async () => {
    const { press } = createTestBot();
    const edit = findCall(await press("m:conv"), "editMessageText");
    expect(callbackDataOf(edit)).toEqual(["dir:oldToNew", "dir:newToOld", "m:home"]);
  });

  it("keeps rejecting invalid input", async () => {
    const { send } = createTestBot();
    const reply = findCall(await send("20.000"), "sendMessage");
    expect(textOf(reply)).toContain("المنازل العشرية");
  });
});