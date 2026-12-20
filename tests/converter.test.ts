import { describe, expect, it } from "vitest";
import { amountToArabicWords } from "../src/converter/amountToWords";
import { convertAmount, type Direction } from "../src/converter/convert";
import { formatAmount } from "../src/converter/formatAmount";
import { parseAmount } from "../src/converter/parseAmount";

function convert(input: string, direction: Direction): string {
  const parsed = parseAmount(input);
  if (!parsed.ok) throw new Error(`cannot parse ${input}`);
  return formatAmount(convertAmount(parsed.value, direction));
}

describe("old <-> new Syrian pound conversion (regression)", () => {
  it.each([
    ["20000", "200"],
    ["1000", "10"],
    ["5", "0.05"],
    ["1500.50", "15.005"],
    ["999999999999999", "9,999,999,999,999.99"],
  ])("old %s = new %s", (input, expected) => {
    expect(convert(input, "oldToNew")).toBe(expected);
  });

  it.each([
    ["50", "5,000"],
    ["500", "50,000"],
    ["10", "1,000"],
    ["1.5", "150"],
    ["999999999999999", "99,999,999,999,999,900"],
  ])("new %s = old %s", (input, expected) => {
    expect(convert(input, "newToOld")).toBe(expected);
  });

  it("understands Arabic-Indic digits and separators", () => {
    expect(convert("٢٠٠٠٠", "oldToNew")).toBe("200");
    expect(convert("20 000", "oldToNew")).toBe("200");
    expect(convert("2,500,000", "oldToNew")).toBe("25,000");
  });

  it.each([
    ["abc", "not_a_number"],
    ["-5", "negative"],
    ["20,5", "invalid_format"],
    ["20.000", "too_many_decimals"],
    ["1000000000000000", "too_large"],
  ])("rejects %s", (input, error) => {
    expect(parseAmount(input)).toEqual({ ok: false, error });
  });

  it("writes amounts in Arabic words", () => {
    const parsed = parseAmount("1600000");
    expect(parsed.ok && amountToArabicWords(parsed.value)).toBe("مليون وستمئة ألف");
  });
});