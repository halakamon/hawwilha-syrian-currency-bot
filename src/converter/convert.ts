// اتجاه التحويل
export type Direction = "oldToNew" | "newToOld";

// رقم عشري مخزّن كنصوص (بدون Number) حتى ما تضيع الدقة
export interface DecimalAmount {
  integer: string; // الجزء الصحيح، بدون أصفار بالبداية (أو "0")
  fraction: string; // الجزء العشري، بدون أصفار بالنهاية (أو "")
}

// 100 = 10^2، يعني التحويل هو إزاحة الفاصلة العشرية مكانين
const SHIFT_PLACES = 2;

export function oppositeDirection(direction: Direction): Direction {
  return direction === "oldToNew" ? "newToOld" : "oldToNew";
}

export function normalizeDecimal(integer: string, fraction: string): DecimalAmount {
  const cleanInteger = integer.replace(/^0+(?=\d)/, "");
  const cleanFraction = fraction.replace(/0+$/, "");
  return {
    integer: cleanInteger === "" ? "0" : cleanInteger,
    fraction: cleanFraction,
  };
}

// places موجب = ضرب بـ 10^places ، سالب = قسمة
function shiftDecimalPoint(amount: DecimalAmount, places: number): DecimalAmount {
  let digits = amount.integer + amount.fraction;
  let pointIndex = amount.integer.length + places;

  if (pointIndex < 0) {
    digits = "0".repeat(-pointIndex) + digits;
    pointIndex = 0;
  } else if (pointIndex > digits.length) {
    digits = digits + "0".repeat(pointIndex - digits.length);
  }

  return normalizeDecimal(digits.slice(0, pointIndex), digits.slice(pointIndex));
}

export function convertAmount(amount: DecimalAmount, direction: Direction): DecimalAmount {
  return shiftDecimalPoint(amount, direction === "oldToNew" ? -SHIFT_PLACES : SHIFT_PLACES);
}