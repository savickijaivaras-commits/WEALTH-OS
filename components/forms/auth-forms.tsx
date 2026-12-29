"use client";

import { login, register, requestPasswordReset, saveSettings, updatePassword } from "@/lib/actions/auth";
import { currencyOptions } from "@/lib/labels";
import { forgotPasswordSchema, loginSchema, registerSchema, updatePasswordSchema } from "@/lib/validations/auth";
import { settingsSchema } from "@/lib/validations/finance";
import { RecordForm, type FormValues } from "./record-form";

const email = { name: "email", label: "El. paštas", kind: "email", autoComplete: "email" } as const;
const newPassword = {
  name: "password",
  label: "Naujas slaptažodis",
  kind: "password",
  autoComplete: "new-password",
  hint: "Bent 10 simbolių",
} as const;

export const LoginForm = ({ email: knownEmail, submitLabel }: { email: string; submitLabel: string }) => (
  <RecordForm
    schema={loginSchema}
    action={login}
    submitLabel={submitLabel}
    defaultValues={{ email: knownEmail, password: "" }}
    fields={[email, { name: "password", label: "Slaptažodis", kind: "password", autoComplete: "current-password" }]}
  />
);

export const RegisterForm = () => (
  <RecordForm
    schema={registerSchema}
    action={register}
    replaceOnSuccess
    submitLabel="Sukurti paskyrą"
    defaultValues={{ fullName: "", email: "", password: "" }}
    fields={[{ name: "fullName", label: "Vardas", autoComplete: "name" }, email, { ...newPassword, label: "Slaptažodis" }]}
  />
);

export const ForgotPasswordForm = () => (
  <RecordForm
    schema={forgotPasswordSchema}
    action={requestPasswordReset}
    replaceOnSuccess
    submitLabel="Siųsti nuorodą"
    defaultValues={{ email: "" }}
    fields={[email]}
  />
);

export const UpdatePasswordForm = () => (
  <RecordForm
    schema={updatePasswordSchema}
    action={updatePassword}
    submitLabel="Pakeisti slaptažodį"
    defaultValues={{ password: "", confirmation: "" }}
    fields={[
      newPassword,
      { name: "confirmation", label: "Pakartokite slaptažodį", kind: "password", autoComplete: "new-password" },
    ]}
  />
);

export const SettingsForm = ({ defaultValues }: { defaultValues: FormValues }) => (
  <RecordForm
    schema={settingsSchema}
    action={saveSettings}
    submitLabel="Išsaugoti"
    defaultValues={defaultValues}
    fields={[
      { name: "fullName", label: "Vardas", autoComplete: "name" },
      { name: "workspaceName", label: "Portfelio pavadinimas" },
      {
        name: "baseCurrency",
        label: "Bazinė valiuta",
        kind: "select",
        options: currencyOptions,
        hint: "Įvedus pirmą operaciją, keisti nebegalima.",
      },
    ]}
  />
);
