"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/types/action";
import { Field, type FieldProps } from "./field";

export type FormValues = Record<string, string | boolean>;

export type SetValue = (name: string, value: string) => void;

type Dynamic<T> = T | ((values: FormValues) => T);
const resolve = <T extends string | undefined>(value: Dynamic<T>, values: FormValues): T =>
  typeof value === "function" ? value(values) : value;

export interface FieldConfig extends Omit<FieldProps, "registration" | "error" | "label" | "hint"> {
  name: string;
  label: Dynamic<string>;
  hint?: Dynamic<string | undefined>;
  /** Laukas rodomas tik tada, kai sąlyga tenkinama. */
  when?: (values: FormValues) => boolean;
  /** Papildomas turinys po lauku, pvz., pasiūlymai pagal įvestą reikšmę. */
  after?: (values: FormValues, set: SetValue) => ReactNode;
}

interface RecordFormProps {
  schema: z.ZodType<unknown, unknown>;
  fields: readonly FieldConfig[];
  defaultValues: FormValues;
  submitLabel: string;
  action: (values: FormValues) => Promise<ActionResult<unknown>>;
  onSuccess?: () => void;
  /** true: sėkmės žinutė lieka vietoje formos (pvz., „patikrinkite el. paštą"). */
  replaceOnSuccess?: boolean;
  footer?: ReactNode;
  /** Leidžia nuo vieno lauko priklausantiems laukams parinkti reikšmes. */
  onFieldChange?: (name: string, value: string, set: SetValue) => void;
}

/** Bendra įrašo forma: React Hook Form + Zod naršyklėje, ta pati schema – serverio veiksme. */
export function RecordForm({
  schema,
  fields,
  defaultValues,
  submitLabel,
  action,
  onSuccess,
  replaceOnSuccess,
  footer,
  onFieldChange,
}: RecordFormProps) {
  const [done, setDone] = useState<string | null>(null);
  const form = useForm<FormValues>({
    defaultValues,
    // Schema transformuoja reikšmes; serveriui siunčiama neapdorota įvestis, kurią jis validuoja pats.
    resolver: zodResolver(schema as z.ZodType<FormValues, FormValues>, undefined, { raw: true }),
  });
  const { errors, isSubmitting } = form.formState;
  // eslint-disable-next-line react-hooks/incompatible-library -- RHF watch() sąmoningai perpiešia formą.
  const values = form.watch();

  const submit = form.handleSubmit(async (raw) => {
    const result = await action(raw);
    // Sėkmingai nukreipus (redirect) serverio veiksmas reikšmės negrąžina.
    if (!result) return;
    if (result.ok) {
      if (replaceOnSuccess) setDone(result.message);
      else toast.success(result.message);
      onSuccess?.();
      return;
    }
    for (const [name, message] of Object.entries(result.fieldErrors ?? {})) form.setError(name, { message });
    form.setError("root", { message: result.error });
  });

  if (done) return <p role="status" className="rounded-lg bg-muted p-4 text-sm">{done}</p>;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {fields
          .filter((f) => !f.when || f.when(values))
          .map((f) => (
            <Fragment key={f.name}>
              <Field
                kind={f.kind}
                options={f.options}
                autoComplete={f.autoComplete}
                label={resolve(f.label, values)}
                hint={resolve(f.hint, values)}
                className={f.className ?? "col-span-2"}
                error={errors[f.name]?.message as string | undefined}
                registration={form.register(f.name, {
                  onChange: (event) => onFieldChange?.(f.name, String(event.target.value), form.setValue),
                })}
              />
              {f.after?.(values, (name, value) => form.setValue(name, value, { shouldValidate: form.formState.isSubmitted }))}
            </Fragment>
          ))}
      </div>
      {errors.root && (
        <p role="alert" className="text-sm text-destructive">
          {errors.root.message}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={isSubmitting}>
        {isSubmitting && <LoaderCircle className="animate-spin" aria-hidden />}
        {submitLabel}
      </Button>
      {footer}
    </form>
  );
}
