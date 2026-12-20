const DAMASCUS_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Damascus",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// "2026-12-19T11:05:00Z" -> "2026-12-19 14:05" (Damascus time), or null if the date is invalid.
export function formatDamascusTime(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  const parts: Record<string, string> = {};
  for (const part of DAMASCUS_FORMAT.formatToParts(date)) parts[part.type] = part.value;

  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

function arabicCount(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

// 5 -> "5 دقائق" , 90 minutes -> "ساعة"/"ساعتان"/... (approximate, for "updated N ago" hints)
export function formatAge(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 1) return "أقل من دقيقة";
  if (minutes < 60) return arabicCount(minutes, "دقيقة", "دقيقتان", "دقائق", "دقيقة");

  const hours = Math.floor(minutes / 60);
  if (hours < 48) return arabicCount(hours, "ساعة", "ساعتان", "ساعات", "ساعة");

  return arabicCount(Math.floor(hours / 24), "يوم", "يومان", "أيام", "يوماً");
}