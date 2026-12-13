// All money is stored and computed as whole paise (integers) so totals never drift.

export function formatINR(paise: number): string {
  const hasPaise = Math.abs(paise) % 100 !== 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

/** Parses a rupee string like "1,250.50" into paise. Returns null if invalid. */
export function toPaise(input: string | number): number | null {
  const n =
    typeof input === "number"
      ? input
      : Number(String(input).replace(/[,₹\s]/g, ""));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function toRupeesString(paise: number): string {
  return (paise / 100).toFixed(paise % 100 === 0 ? 0 : 2);
}
