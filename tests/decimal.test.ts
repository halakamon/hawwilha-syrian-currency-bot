import { describe, expect, it } from "vitest";
import { formatAmount } from "../src/converter/formatAmount";
import { decimalFromNumber, multiplyDecimals, roundDecimal } from "../src/utils/number";

const fmt = (value: number): string => {
  const decimal = decimalFromNumber(value);
  if (!decimal) throw new Error("invalid number");
  return formatAmount(decimal);
};

describe("decimalFromNumber", () => {
  it("converts normal numbers", () => {
    expect(decimalFromNumber(154.75)).toEqual({ integer: "154", fraction: "75" });
    expect(decimalFromNumber(147)).toEqual({ integer: "147", fraction: "" });
    expect(decimalFromNumber(0.05)).toEqual({ integer: "0", fraction: "05" });
  });

  it("avoids exponent notation", () => {
    expect(decimalFromNumber(1e-7)).toEqual({ integer: "0", fraction: "0000001" });
  });

  it("rejects NaN, Infinity and negatives", () => {
    expect(decimalFromNumber(Number.NaN)).toBeNull();
    expect(decimalFromNumber(Number.POSITIVE_INFINITY)).toBeNull();
    expect(decimalFromNumber(-1)).toBeNull();
  });
});

describe("multiplyDecimals / roundDecimal", () => {
  it("multiplies exactly (no floating point errors)", () => {
    const a = decimalFromNumber(0.1);
    const b = decimalFromNumber(3);
    expect(a && b && formatAmount(multiplyDecimals(a, b))).toBe("0.3"); // 0.1 * 3 !== 0.3 in floating point
    const c = decimalFromNumber(100);
    const d = decimalFromNumber(147);
    expect(c && d && formatAmount(multiplyDecimals(c, d))).toBe("14,700");
  });

  it("handles very large amounts without losing precision", () => {
    const amount = { integer: "999999999999999", fraction: "99" };
    const rate = decimalFromNumber(147.25);
    expect(rate && formatAmount(multiplyDecimals(amount, rate))).toBe("147,249,999,999,999,998.5275");
  });

  it("rounds half up", () => {
    const value = (n: number) => {
      const d = decimalFromNumber(n);
      if (!d) throw new Error("bad");
      return d;
    };
    expect(formatAmount(roundDecimal(value(1.005), 2))).toBe("1.01");
    expect(formatAmount(roundDecimal(value(1.004), 2))).toBe("1");
    expect(formatAmount(roundDecimal(value(2.5), 0))).toBe("3");
    expect(formatAmount(roundDecimal(value(999.999), 2))).toBe("1,000");
  });

  it("formats rates without noise", () => {
    expect(fmt(40.123456)).toBe("40.123456");
    expect(fmt(135)).toBe("135");
  });
});