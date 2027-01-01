import { useEffect, useRef, useState } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { LoaderCircle, Pause, Play, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { trimVideo, trimWindow } from "@/lib/trim";

// temporary: the address was made for trimming only and is released afterwards; a stored asset keeps its own.
export type TrimSource = { temporary?: boolean; name: string; url: string; duration: number; load: () => Promise<Blob> };

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2).padStart(5, "0")}`;

// Opens by itself for a video that is too long; the user picks the part to keep and gets back a file that fits.
export function VideoTrimmer({ source, min, max, onCancel, onDone }: { source: TrimSource; min: number; max: number; onCancel: () => void; onDone: (file: File) => void }) {
  const { t, n, locale } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [cut, setCut] = useState<[number, number]>([0, Math.min(max, source.duration)]);
  const [playing, setPlaying] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const work = useRef<AbortController | null>(null);
  useEffect(() => () => work.current?.abort(), []);
  const seconds = (value: number) => value.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const busy = percent !== null;

  const drag = (values: number[]) => {
    const next = trimWindow(cut, [values[0] ?? cut[0], values[1] ?? cut[1]], min, max, source.duration);
    // Show the frame at the end being dragged.
    if (video.current) { video.current.pause(); video.current.currentTime = values[0] !== cut[0] ? next[0] : next[1]; }
    setCut(next);
  };
  const play = () => {
    const el = video.current;
    if (!el) return;
    if (playing) { el.pause(); return; }
    if (el.currentTime < cut[0] || el.currentTime >= cut[1] - 0.05) el.currentTime = cut[0];
    void el.play().catch(() => setPlaying(false));
  };
  const apply = async () => {
    const controller = new AbortController();
    work.current = controller;
    video.current?.pause();
    setFailed(false); setPercent(0);
    try {
      const file = await trimVideo(await source.load(), source.name, cut[0], cut[1], setPercent, controller.signal);
      if (!controller.signal.aborted) onDone(file);
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error("Trimming failed", error);
      setFailed(true); setPercent(null);
    }
  };
  const thumb = "flex h-11 w-6 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-disabled:opacity-60";
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent onInteractOutside={(e) => e.preventDefault()} className="max-h-[92dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogTitle className="flex items-center gap-2 pe-6"><Scissors className="h-4 w-4 shrink-0" aria-hidden="true" />{t("trim_video")}</DialogTitle>
        <DialogDescription>{t("trim_text", { total: seconds(source.duration), n: n(max) })}</DialogDescription>
        <video ref={video} src={source.url} playsInline preload="auto" aria-label={source.name} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => { if (!e.currentTarget.paused && e.currentTarget.currentTime >= cut[1]) e.currentTarget.pause(); }}
          className="max-h-[42dvh] w-full rounded-lg bg-background object-contain" />
        <div dir="ltr">
          <SliderPrimitive.Root dir="ltr" value={cut} min={0} max={source.duration} step={0.1} disabled={busy} onValueChange={drag} className="relative flex h-11 w-full touch-none select-none items-center">
            <SliderPrimitive.Track className="relative h-9 grow overflow-hidden rounded-md bg-secondary"><SliderPrimitive.Range className="absolute h-full bg-primary/30" /></SliderPrimitive.Track>
            {(["trim_start", "trim_end"] as const).map((key, index) => (
              <SliderPrimitive.Thumb key={key} aria-label={t(key)} aria-valuetext={clock(cut[index] ?? 0)} className={thumb}><span aria-hidden="true" className="h-4 w-0.5 rounded-full bg-primary-foreground/60" /></SliderPrimitive.Thumb>
            ))}
          </SliderPrimitive.Root>
          <div className="mt-2 grid grid-cols-3 items-center font-mono text-xs tabular-nums text-muted-foreground">
            <span>{clock(cut[0])}</span>
            <output data-testid="trim-length" className="text-center text-sm font-semibold text-foreground">{t("seconds", { n: seconds(cut[1] - cut[0]) })}</output>
            <span className="text-right">{clock(cut[1])}</span>
          </div>
        </div>
        {failed && <p role="alert" className="text-sm text-destructive">{t("trim_failed")}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="secondary" disabled={busy} onClick={play}>{playing ? <Pause /> : <Play />} {t(playing ? "trim_pause" : "trim_play")}</Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCancel}>{t("cancel")}</Button>
            <Button disabled={busy} onClick={() => void apply()}>{busy ? <><LoaderCircle className="animate-spin" /> {t("trim_busy", { n: n(percent) })}</> : t("trim_apply")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
