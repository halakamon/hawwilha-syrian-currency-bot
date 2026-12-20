import { GrammyError, type InlineKeyboard } from "grammy";
import type { MyContext } from "./types";

// Shows a "screen": edits the current message when the user pressed a button,
// otherwise sends a new message. Keeps the chat tidy while the user navigates menus.
export async function showScreen(
  ctx: MyContext,
  text: string,
  keyboard?: InlineKeyboard,
): Promise<void> {
  const options = {
    parse_mode: "HTML" as const,
    reply_markup: keyboard,
    link_preview_options: { is_disabled: true },
  };

  if (ctx.callbackQuery?.message) {
    try {
      await ctx.editMessageText(text, options);
      return;
    } catch (error) {
      // Pressing a button that leads to the same screen is not an error.
      if (error instanceof GrammyError && error.description.includes("message is not modified")) return;
      // Anything else (message too old, deleted...): fall back to a fresh message.
    }
  }

  await ctx.reply(text, options);
}