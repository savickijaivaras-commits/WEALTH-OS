"use client";

import { useId, type ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { Input, NativeSelect } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface Option {
  value: string;
  label: string;
}

export interface FieldProps {
  label: string;
  kind?: "text" | "decimal" | "date" | "select" | "checkbox" | "email" | "password";
  options?: readonly Option[];
  hint?: ReactNode;
  error?: string;
  autoComplete?: string;
  className?: string;
  registration: UseFormRegisterReturn;
}

export function Field({ label, kind = "text", options, hint, error, autoComplete, className, registration }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const common = { id, "aria-invalid": Boolean(error), "aria-describedby": describedBy, ...registration };

  const message = error ? (
    <p id={`${id}-error`} className="text-sm text-destructive">
      {error}
    </p>
  ) : hint ? (
    <p id={`${id}-hint`} className="text-xs text-muted-foreground">
      {hint}
    </p>
  ) : null;

  if (kind === "checkbox") {
    return (
      <div className={cn("space-y-1.5", className)}>
        <label htmlFor={id} className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" className="size-5 accent-primary" {...common} />
          {label}
        </label>
        {message}
      </div>
    );
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {kind === "select" ? (
        <NativeSelect {...common}>
          {options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      ) : (
        <Input
          type={kind === "decimal" ? "text" : kind}
          inputMode={kind === "decimal" ? "decimal" : undefined}
          autoComplete={autoComplete ?? "off"}
          {...common}
        />
      )}
      {message}
    </div>
  );
}
