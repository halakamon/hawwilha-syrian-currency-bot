import type { Bot } from "grammy";
import type { MyContext } from "./types";
import { convertAmount, type DecimalAmount, type Direction } from "./converter/convert";
import {
  MAX_DECIMAL_PLACES,
  MAX_INTEGER_DIGITS,
  parseAmount,
  type ParseError,
} from "./converter/parseAmount";
import { formatAmount } from "./converter/formatAmount";
import { amountToArabicWords } from "./converter/amountToWords";
import {
  amountDirectionKeyboard,
  parseConvertCallback,
  parseDirectionCallback,
  reverseKeyboard,
} from "./keyboards";

const STALE_BUTTON_TEXT = "هالزر ما عاد شغّال. اكتب /start من جديد.";

// البوت ما بيحفظ شي بين الرسائل. الاتجاه بنعرفه من نص الرسالة اللي المستخدم عم يرد عليها
const PROMPT_OLD_TO_NEW = "أرسل المبلغ بالليرة القديمة.";
const PROMPT_NEW_TO_OLD = "أرسل المبلغ بالليرة الجديدة.";

function promptFor(direction: Direction): string {
  return direction === "oldToNew" ? PROMPT_OLD_TO_NEW : PROMPT_NEW_TO_OLD;
}

function directionFromPrompt(text: string): Direction | null {
  if (text === PROMPT_OLD_TO_NEW) return "oldToNew";
  if (text === PROMPT_NEW_TO_OLD) return "newToOld";
  return null;
}

function errorMessage(error: ParseError): string {
  switch (error) {
    case "empty":
      return "ما وصلني مبلغ. أرسل رقماً مثل: 20000";
    case "not_a_number":
      return "هاد مو رقم. أرسل المبلغ بالأرقام بس، مثل: 20000 أو ٢٠٠٠٠";
    case "negative":
      return "المبلغ لازم يكون موجب. جرّب بدون إشارة الناقص.";
    case "invalid_format":
      return [
        "ما فهمت صيغة الرقم. أمثلة صحيحة: 20000 ، 20,000 ، 20 000 ، 1500.50",
        "الفاصلة أو المسافة للآلاف، والنقطة للكسور العشرية.",
      ].join("\n");
    case "too_many_decimals":
      return [
        `المنازل العشرية كتيرة. الحد الأقصى ${MAX_DECIMAL_PLACES} (مثل 1500.50).`,
        "إذا قصدك ألف، اكتبها بالفاصلة أو المسافة (20,000) مش بالنقطة.",
      ].join("\n");
    case "too_large":
      return `الرقم كبير كتير. الحد الأقصى ${MAX_INTEGER_DIGITS} خانة قبل الفاصلة العشرية.`;
  }
}

// سطر المبلغ بالأحرف (فاضي إذا الرقم أكبر من المدعوم)
function wordsLine(amount: DecimalAmount): string[] {
  const words = amountToArabicWords(amount);
  return words === null ? [] : [`<i>${words}</i>`];
}

function buildResultMessage(
  input: DecimalAmount,
  output: DecimalAmount,
  direction: Direction,
): string {
  const isOldToNew = direction === "oldToNew";
  const fromLabel = isOldToNew ? "ليرة قديمة" : "ليرة جديدة";
  const toLabel = isOldToNew ? "ليرة جديدة" : "ليرة قديمة";
  const rule = isOldToNew ? "القسمة على 100" : "الضرب في 100";

  return [
    `<b>${formatAmount(input)}</b> ${fromLabel}`,
    ...wordsLine(input),
    "=",
    `<b>${formatAmount(output)}</b> ${toLabel}`,
    ...wordsLine(output),
    "",
    `معامل التحويل: ${rule}.`,
    "",
    "أرسل أي مبلغ تاني لتحويله، أو اضغط «اعكس التحويل».",
  ].join("\n");
}

async function replyWithResult(
  ctx: MyContext,
  amount: DecimalAmount,
  direction: Direction,
): Promise<void> {
  const result = convertAmount(amount, direction);
  await ctx.reply(buildResultMessage(amount, result, direction), {
    parse_mode: "HTML",
    reply_markup: reverseKeyboard(direction, amount),
  });
}

export function registerHandlers(bot: Bot<MyContext>): void {
  // زر اختيار الاتجاه (من رسالة الترحيب): بنطلب المبلغ برسالة "رد إجباري"
  bot.callbackQuery(/^dir:/, async (ctx) => {
    const direction = parseDirectionCallback(ctx.callbackQuery.data);

    if (!direction) {
      await ctx.answerCallbackQuery({ text: STALE_BUTTON_TEXT });
      return;
    }

    await ctx.answerCallbackQuery(); // لازم نرد على الضغطة حتى يتوقف دوران الزر
    await ctx.reply(promptFor(direction), {
      reply_markup: { force_reply: true, input_field_placeholder: "مثال: 20000" },
    });
  });

  // زر تحويل مبلغ محدد (اختيار الاتجاه بعد المبلغ، أو زر اعكس التحويل)
  bot.callbackQuery(/^cv:/, async (ctx) => {
    const payload = parseConvertCallback(ctx.callbackQuery.data);
    const parsed = payload ? parseAmount(payload.amountText) : null;

    if (!payload || !parsed || !parsed.ok) {
      await ctx.answerCallbackQuery({ text: STALE_BUTTON_TEXT });
      return;
    }

    await ctx.answerCallbackQuery();
    await replyWithResult(ctx, parsed.value, payload.direction);
  });

  // أي زر تاني غير معروف
  bot.on("callback_query:data", async (ctx) => {
    await ctx.answerCallbackQuery({ text: STALE_BUTTON_TEXT });
  });

  // الرسائل النصية: المبالغ
  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text;

    if (text.startsWith("/")) {
      await ctx.reply("ما عرفت هالأمر. اكتب /help لتشوف الأوامر.");
      return;
    }

    const parsed = parseAmount(text);
    if (!parsed.ok) {
      await ctx.reply(errorMessage(parsed.error));
      return;
    }

    // هل هاي الرسالة رد على سؤال "أرسل المبلغ بالليرة ..." من البوت؟
    const replied = ctx.message.reply_to_message;
    const direction =
      replied?.from?.id === ctx.me.id && replied.text !== undefined
        ? directionFromPrompt(replied.text)
        : null;

    if (direction) {
      await replyWithResult(ctx, parsed.value, direction);
      return;
    }

    // مبلغ بدون اتجاه: منسأله شو بدو يعمل فيه
    await ctx.reply(
      [`اختار اتجاه التحويل للمبلغ <b>${formatAmount(parsed.value)}</b>:`, ...wordsLine(parsed.value)].join(
        "\n",
      ),
      { parse_mode: "HTML", reply_markup: amountDirectionKeyboard(parsed.value) },
    );
  });

  // أي نوع تاني من الرسائل (صور، ملصقات، ملفات...)
  bot.on("message", async (ctx) => {
    await ctx.reply("أرسل المبلغ كنص (أرقام) من فضلك. مثلاً: 20000");
  });
}