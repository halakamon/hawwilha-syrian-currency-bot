import type { Context, SessionFlavor } from "grammy";
import type { Direction } from "./converter/convert";

// البيانات اللي بنحفظها لكل محادثة (بالذاكرة فقط)
export interface SessionData {
  direction: Direction | null;
}

// نوع الـ ctx المستخدم بكل البوت: Context العادي + الجلسة
export type MyContext = Context & SessionFlavor<SessionData>;