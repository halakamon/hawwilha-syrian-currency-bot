import { vi } from "vitest";
import { createBot } from "../../src/bot";
import { createServices } from "../../src/services";
import { SAMPLE_API_RESPONSE, jsonResponse } from "./fixtures";
import { createTestDb } from "./db";

export interface SentCall {
  method: string;
  payload: Record<string, unknown>;
}

const BOT_ID = 999;

// Builds the real bot with a mocked LiraScope API and a mocked Telegram API, then lets tests
// feed it updates exactly like Telegram would. Pass a userId to act as a different Telegram user
// (in a private chat the chat id equals the user id).
export function createTestBot(fetchFn?: typeof fetch) {
  const fetchMock = vi.fn<typeof fetch>(
    fetchFn ?? (async () => jsonResponse(SAMPLE_API_RESPONSE)),
  );
  const db = createTestDb();
  const services = createServices({ db, fetchFn: fetchMock });
  const bot = createBot("123456:TEST_TOKEN", services);

  bot.botInfo = {
    id: BOT_ID,
    is_bot: true,
    first_name: "Test",
    username: "test_bot",
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
    can_connect_to_business: false,
    has_main_web_app: false,
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
  } as never;

  const calls: SentCall[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    const result = method === "sendMessage" || method === "editMessageText"
      ? { message_id: 1, date: 0, chat: { id: 1, type: "private" } }
      : true;
    return { ok: true, result } as never;
  });

  let updateId = 1;
  const baseMessage = (userId: number) => ({
    message_id: updateId,
    date: 0,
    chat: { id: userId, type: "private" as const },
    from: { id: userId, is_bot: false, first_name: `U${userId}` },
  });

  async function send(text: string, replyToText?: string, userId = 1) {
    calls.length = 0;
    const message: Record<string, unknown> = { ...baseMessage(userId), text };
    if (text.startsWith("/")) {
      message.entities = [{ type: "bot_command", offset: 0, length: text.split(" ")[0]?.length ?? 0 }];
    }
    if (replyToText !== undefined) {
      message.reply_to_message = {
        ...baseMessage(userId),
        from: { id: BOT_ID, is_bot: true, first_name: "Test" },
        text: replyToText,
      };
    }
    await bot.handleUpdate({ update_id: updateId++, message } as never);
    return [...calls];
  }

  async function press(data: string, userId = 1) {
    calls.length = 0;
    await bot.handleUpdate({
      update_id: updateId++,
      callback_query: {
        id: "cb",
        from: { id: userId, is_bot: false, first_name: `U${userId}` },
        chat_instance: "x",
        data,
        message: { ...baseMessage(userId), text: "previous screen" },
      },
    } as never);
    return [...calls];
  }

  return { bot, db, services, fetchMock, send, press };
}

export function textOf(call: SentCall | undefined): string {
  return String(call?.payload.text ?? "");
}

export function callbackDataOf(call: SentCall | undefined): string[] {
  const markup = call?.payload.reply_markup as { inline_keyboard?: { callback_data?: string }[][] } | undefined;
  return (markup?.inline_keyboard ?? []).flat().map((button) => button.callback_data ?? "");
}

export function findCall(calls: SentCall[], method: string): SentCall | undefined {
  return calls.find((call) => call.method === method);
}