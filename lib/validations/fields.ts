import { z } from "zod";
import { isIsoDate, todayIso } from "@/lib/dates";
import { Decimal, parseDecimalInput } from "@/lib/finance/decimal";
import { CURRENCIES } from "@/lib/labels";

interface DecimalRules {
  /** Leidžiami sveikosios dalies ir kablelio skaitmenys (atitinka NUMERIC stulpelį). */
  integer?: number;
  scale?: number;
  min?: "positive" | "nonnegative" | "any";
}

const money: Required<DecimalRules> = { integer: 16, scale: 8, min: "nonnegative" };

function checkDecimal(raw: string, ctx: z.RefinementCtx, rules: DecimalRules): string {
  const { integer, scale, min } = { ...money, ...rules };
  const value = parseDecimalInput(raw);
  const fail = (message: string) => {
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  };
  if (value === null) return fail("Įveskite skaičių");
  const number = new Decimal(value);
  if (number.decimalPlaces() > scale) return fail(`Ne daugiau kaip ${scale} skaitmenys po kablelio`);
  if (number.abs().gte(new Decimal(10).pow(integer))) return fail("Per didelis skaičius");
  if (min === "positive" && !number.gt(0)) return fail("Turi būti daugiau už 0");
  if (min === "nonnegative" && number.lt(0)) return fail("Negali būti neigiamas");
  return value;
}

export const decimal = (rules: DecimalRules = {}) =>
  z.string().transform((raw, ctx) => checkDecimal(raw, ctx, rules));

/** Tuščias laukas → null. */
export const optionalDecimal = (rules: DecimalRules = {}) =>
  z
    .string()
    .nullish()
    .transform((raw, ctx) => (raw == null || raw.trim() === "" ? null : checkDecimal(raw, ctx, rules)));

export const QUANTITY_RULES = { integer: 20, scale: 18 } satisfies DecimalRules;
export const FX_RULES = { integer: 12, scale: 12, min: "positive" } satisfies DecimalRules;

export const requiredText = (max: number) =>
  z.string().trim().min(1, "Užpildykite šį lauką").max(max, `Ne daugiau kaip ${max} simbolių`);

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Ne daugiau kaip ${max} simbolių`)
    .nullish()
    .transform((value) => value || null);

export const currency = z.enum(CURRENCIES, { error: "Pasirinkite valiutą" });

export const pastDate = z
  .string()
  .refine(isIsoDate, "Įveskite datą")
  .refine((value) => value <= todayIso(), "Data negali būti ateityje")
  .refine((value) => value >= "1970-01-01", "Data per sena");

/** Tuščias laukas → null. */
export const optionalPastDate = z
  .union([z.literal(""), pastDate])
  .nullish()
  .transform((value) => value || null);

export const requiredId = z.uuid("Pasirinkite iš sąrašo");
export const optionalId = z
  .union([z.uuid(), z.literal("")])
  .nullish()
  .transform((value) => value || null);
