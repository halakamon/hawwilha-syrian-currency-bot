import type { DecimalAmount } from "./convert";

// 20000 -> "20,000" ، و 15.005 -> "15.005"
export function formatAmount(amount: DecimalAmount): string {
  const grouped = amount.integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return amount.fraction === "" ? grouped : `${grouped}.${amount.fraction}`;
}