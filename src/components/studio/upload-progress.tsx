import { CircleAlert } from "lucide-react";
import { useStudio } from "./store";
import { useI18n } from "@/lib/i18n";

// Covers a file's thumbnail while it uploads, or with a warning and a retry button once it failed; renders nothing once the file is ready. The parent must be positioned.
export function UploadProgress({ id }: { id: string }) {
  const { uploads, retryUpload } = useStudio();
  const { t, n } = useI18n();
  const state = uploads[id];
  if (state === undefined) return null;
  if (state === "failed") return (
    <div role="alert" className="absolute inset-0 bg-background/85">
      <button type="button" aria-label={`${t("upload_failed")}. ${t("retry")}`} onClick={() => retryUpload(id)} className="flex h-full w-full flex-col items-center justify-center gap-1 p-1 text-center text-[11px] font-medium leading-tight focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
        <CircleAlert className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
        <span className="underline underline-offset-2">{t("retry")}</span>
      </button>
    </div>
  );
  return (
    <div role="progressbar" aria-label={t("uploading")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={state} className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-background/75 px-2">
      <span dir="ltr" className="text-xs font-semibold tabular-nums">{n(state)}%</span>
      <span className="h-1 w-full max-w-24 overflow-hidden rounded-full bg-secondary"><span className="block h-full bg-primary transition-[width]" style={{ width: `${state}%` }} /></span>
    </div>
  );
}
