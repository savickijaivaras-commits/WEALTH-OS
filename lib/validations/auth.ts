import { z } from "zod";
import { requiredText } from "./fields";

const email = z.email("Įveskite teisingą el. pašto adresą").max(254);
const newPassword = z
  .string()
  .min(10, "Bent 10 simbolių")
  // bcrypt naudoja tik pirmus 72 baitus.
  .refine((value) => new TextEncoder().encode(value).length <= 72, "Slaptažodis per ilgas");

export const loginSchema = z.object({ email, password: z.string().min(1, "Įveskite slaptažodį") });
export const registerSchema = z.object({ fullName: requiredText(120), email, password: newPassword });
export const forgotPasswordSchema = z.object({ email });
export const updatePasswordSchema = z
  .object({ password: newPassword, confirmation: z.string() })
  .refine((v) => v.password === v.confirmation, {
    path: ["confirmation"],
    message: "Slaptažodžiai nesutampa",
  });
