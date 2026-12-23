"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import type { ActionResult } from "@/types/action";

export function DeleteButton({
  id,
  name,
  action,
}: {
  id: string;
  name: string;
  action: (id: string) => Promise<ActionResult>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const remove = () =>
    startTransition(async () => {
      const result = await action(id);
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
      setOpen(false);
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Ištrinti: ${name}`}>
          <Trash2 className="text-muted-foreground" />
        </Button>
      </DialogTrigger>
      <DialogContent title="Ištrinti įrašą?" description={`„${name}“ bus ištrinta negrįžtamai.`}>
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline">Atšaukti</Button>
          </DialogClose>
          <Button variant="destructive" onClick={remove} disabled={pending}>
            Ištrinti
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
