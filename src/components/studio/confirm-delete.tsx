import type { ReactNode } from "react";
import { Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

// The app's own "delete this?" window, in place of the browser's: children is the button that opens it.
export function ConfirmDelete({ title, name, onConfirm, children }: { title: string; name?: string; onConfirm: () => void; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-sm gap-0 rounded-3xl border-border bg-card p-6 text-center shadow-2xl sm:rounded-3xl">
        <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-destructive/30 bg-destructive/10 text-destructive"><Trash2 className="h-6 w-6" /></span>
        <AlertDialogTitle className="mt-4 text-lg">{title}</AlertDialogTitle>
        {name && <p dir="auto" className="mx-auto mt-2 max-w-full truncate rounded-full bg-secondary px-3 py-1 text-xs text-muted-foreground">{name}</p>}
        <AlertDialogDescription className="mt-2">{t("confirm_del_text")}</AlertDialogDescription>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <AlertDialogCancel className={buttonVariants({ variant: "secondary", size: "lg", className: "mt-0 rounded-full border-0" })}>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className={buttonVariants({ variant: "destructive", size: "lg", className: "rounded-full" })}>{t("delete")}</AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
