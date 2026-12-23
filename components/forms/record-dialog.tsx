"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { RecordForm } from "./record-form";

type FormProps = Omit<React.ComponentProps<typeof RecordForm>, "onSuccess" | "submitLabel">;

export interface TriggerProps {
  /** Mygtuko tekstas. Redaguojant naudojamas kaip prieinamas pavadinimas. */
  trigger: string;
  variant?: "default" | "outline";
}

export function RecordDialog({
  title,
  description,
  trigger,
  variant = "default",
  editing = false,
  ...form
}: FormProps & TriggerProps & { title: string; description?: string; editing?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {editing ? (
          <Button variant="ghost" size="icon" aria-label={trigger}>
            <Pencil className="text-muted-foreground" />
          </Button>
        ) : (
          <Button variant={variant}>
            <Plus aria-hidden />
            {trigger}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={title} description={description}>
        <RecordForm {...form} submitLabel="Išsaugoti" onSuccess={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
