import { formatPeso, parseCentavos, pesosToCentavos } from "@whitebank/core";

/** Display an integer-centavo string as pesos: "15000000" → "₱150,000.00". No number arithmetic (ADR 0002). */
export function peso(centavos: string | null | undefined): string {
  if (centavos === null || centavos === undefined || centavos === "") return "—";
  return formatPeso(parseCentavos(centavos));
}

const PESO_INPUT = /^\d+(\.\d{1,2})?$/;

/**
 * Convert a peso entry ("150,000", "150000.5") to an integer-centavo string. Returns null for
 * anything that is not a positive amount with at most two decimals.
 */
export function toCentavos(input: string): string | null {
  const cleaned = input.trim().replace(/,/g, "").replace(/^₱/, "");
  if (!PESO_INPUT.test(cleaned)) return null;
  const centavos = pesosToCentavos(cleaned);
  return centavos > 0n ? centavos.toString() : null;
}

export function pct(value: string | null | undefined): string {
  return value === null || value === undefined ? "—" : `${value}%`;
}

/** A 4-place ratio string ("0.2054") as a percentage ("20.54%"), by string shifting only. */
export function ratioPct(ratio: string | null | undefined): string {
  if (!ratio) return "—";
  const m = /^(\d+)\.(\d{4})$/.exec(ratio);
  if (!m) return ratio;
  const whole = `${Number(m[1]) * 100 + Number(m[2].slice(0, 2))}`;
  return `${whole}.${m[2].slice(2)}%`;
}

const manila = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila", year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

export function dateTime(iso: string | null | undefined): string {
  return iso ? manila.format(new Date(iso)) : "—";
}

export function months(n: number): string {
  return `${n} month${n === 1 ? "" : "s"}`;
}
