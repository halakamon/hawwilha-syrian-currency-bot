import type { DecimalAmount } from "./convert";

const UNITS = [
  "صفر", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة",
  "عشرة", "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر",
  "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر",
];

const TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];

const HUNDREDS = [
  "", "مئة", "مئتان", "ثلاثمئة", "أربعمئة", "خمسمئة", "ستمئة", "سبعمئة", "ثمانمئة", "تسعمئة",
];

// لكل مقياس: [مفرد, مثنى, جمع]
const SCALES: ReadonlyArray<readonly [string, string, string]> = [
  ["", "", ""],
  ["ألف", "ألفان", "آلاف"],
  ["مليون", "مليونان", "ملايين"],
  ["مليار", "ملياران", "مليارات"],
  ["تريليون", "تريليونان", "تريليونات"],
  ["كوادريليون", "كوادريليونان", "كوادريليونات"],
];

const MAX_GROUPS = SCALES.length; // أكبر رقم مدعوم: 18 خانة

// رقم من 0 إلى 999 بالكلمات
function groupToWords(value: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;

  if (hundreds > 0) parts.push(HUNDREDS[hundreds] ?? "");

  if (rest > 0) {
    if (rest < 20) {
      parts.push(UNITS[rest] ?? "");
    } else {
      const tens = Math.floor(rest / 10);
      const units = rest % 10;
      const tensWord = TENS[tens] ?? "";
      parts.push(units > 0 ? `${UNITS[units] ?? ""} و${tensWord}` : tensWord);
    }
  }

  return parts.join(" و");
}

// مجموعة (3 خانات) مع اسم المقياس: "ثلاثة آلاف"، "مليونان"، "مئتا ألف"...
function scaledGroupToWords(value: number, scaleIndex: number): string {
  const scale = SCALES[scaleIndex];
  if (!scale) return "";
  const [singular, dual, plural] = scale;

  if (value === 1) return singular;
  if (value === 2) return dual;
  if (value === 200) return `مئتا ${singular}`;
  if (value >= 3 && value <= 10) return `${groupToWords(value)} ${plural}`;
  return `${groupToWords(value)} ${singular}`;
}

function integerToWords(integer: string): string | null {
  if (/^0+$/.test(integer)) return UNITS[0] ?? "صفر";

  const padded = integer.padStart(Math.ceil(integer.length / 3) * 3, "0");
  const groupCount = padded.length / 3;
  if (groupCount > MAX_GROUPS) return null; // أكبر من المدعوم

  const parts: string[] = [];
  for (let i = 0; i < groupCount; i++) {
    const value = Number(padded.slice(i * 3, i * 3 + 3)); // 3 خانات فقط، آمن بالـ Number
    if (value === 0) continue;
    const scaleIndex = groupCount - 1 - i;
    parts.push(scaleIndex === 0 ? groupToWords(value) : scaledGroupToWords(value, scaleIndex));
  }

  return parts.join(" و");
}

// بعد الفاصلة: كل رقم لحاله ("15.005" -> "خمسة عشر فاصلة صفر صفر خمسة")
function fractionToWords(fraction: string): string {
  return Array.from(fraction)
    .map((digit) => UNITS[Number(digit)] ?? "")
    .join(" ");
}

// يرجّع null إذا الرقم أكبر من المدعوم (ما بنعرض كلمات بهالحالة)
export function amountToArabicWords(amount: DecimalAmount): string | null {
  const integerWords = integerToWords(amount.integer);
  if (integerWords === null) return null;
  if (amount.fraction === "") return integerWords;
  return `${integerWords} فاصلة ${fractionToWords(amount.fraction)}`;
}