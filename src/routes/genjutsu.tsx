import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Scissors } from "lucide-react";
import { PageHeader } from "@/components/studio/app-shell";
import { useGenerate, useRemake, useUploading, UploadNotice, PromptBox, References, Choice, MAX_BYTES, probeVideo } from "@/components/studio/generator";
import { Button } from "@/components/ui/button";
import { GENJUTSU, genjutsuCost, genjutsuRules, genjutsuVideoIssue, nearestRatio, pickGenjutsuServer, ratioLabel, type GenRequest, type UserAsset } from "@/lib/studio";
import { useI18n } from "@/lib/i18n";
import { useStudio } from "@/components/studio/store";
import { VideoTrimmer, type TrimSource } from "@/components/studio/video-trimmer";
import { MaintenanceNotice } from "@/components/studio/tool-controls";

export const Route = createFileRoute("/genjutsu")({
  head: () => ({ meta: [{ title: "Genjutsu — AFA Tech" }, { name: "description", content: "Ganti karakter di dalam video referensi dengan karakter pilihanmu." }, { property: "og:title", content: "Genjutsu — AFA Tech" }, { property: "og:description", content: "Ganti karakter di video referensi." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Genjutsu,
});

type RefVideo = { asset: UserAsset; duration: number; width: number; height: number };

// A video about to be trimmed may be far larger than one that is sent.
const SOURCE_MAX_BYTES = 1024 * 1024 * 1024;

function Genjutsu() {
  const { t, n, locale } = useI18n();
  const { genjutsuEnabled, genjutsuServers, uploadAssets } = useStudio();
  const generate = useGenerate();
  const draft = useRemake("genjutsu");
  const [chosenServer, setChosenServer] = useState<number>(draft?.settings.server ?? GENJUTSU.servers[0]);
  const server = pickGenjutsuServer(chosenServer, genjutsuEnabled, genjutsuServers);
  const rules = genjutsuRules(server ?? chosenServer);
  const serverName = server === null ? GENJUTSU.name : `${GENJUTSU.name} · ${t("server_number", { n: server })}`;
  const [prompt, setPrompt] = useState(draft?.prompt ?? "");
  const [video, setVideo] = useState<RefVideo | null>(null);
  const [trim, setTrim] = useState<TrimSource | null>(null);
  const [images, setImages] = useState<UserAsset[]>(() => draft?.refs.filter((ref) => ref.kind === "image").slice(0, rules.maxImages) ?? []);
  const [chosenRes, setChosenRes] = useState<string | undefined>(draft?.settings.resolution);
  const res = (rules.resolutions.find((r) => r.id === chosenRes) ?? rules.resolutions[0])?.id ?? "";
  const [chosenRatio, setChosenRatio] = useState<string | undefined>(draft?.settings.ratio);
  // Until the user picks a ratio, it is the one closest to the reference video.
  const ratioChoice = rules.ratios.length === 0 ? null
    : rules.ratios.find((r) => r === chosenRatio) ?? (video && nearestRatio(video.width, video.height, rules.ratios)) ?? "16:9";

  const close = () => setTrim((current) => { if (current?.temporary) URL.revokeObjectURL(current.url); return null; });
  const openTrim = (asset: UserAsset, duration: number) => setTrim({
    name: asset.name, url: asset.url, duration,
    load: async () => { const response = await fetch(asset.url); if (!response.ok) throw new Error("source_unavailable"); return response.blob(); },
  });

  // A new file is measured first: too long opens the trimmer, and only a video that fits is uploaded.
  const onFiles = async (files: File[]) => {
    const file = files[files.length - 1];
    if (!file) return;
    const url = URL.createObjectURL(file);
    let keep = false;
    try {
      const info = await probeVideo(url);
      const issue = genjutsuVideoIssue(info.duration, rules);
      if (issue === "short") toast.error(t("gj_video_short", { name: file.name, n: n(Math.max(rules.minVideoSeconds, 1)) }));
      else if (issue === "long") { keep = true; setTrim({ name: file.name, url, duration: info.duration, temporary: true, load: async () => file }); }
      else if (file.size > MAX_BYTES) toast.error(t("too_big", { name: file.name }));
      else { const [asset] = uploadAssets([{ file, kind: "video" }]); if (asset) setVideo({ asset, ...info }); }
    } catch {
      toast.error(t("gj_video_unreadable", { name: file.name }));
    } finally { if (!keep) URL.revokeObjectURL(url); }
  };

  // Only one reference video: a newly added one replaces the current one.
  const onVideo = async (list: UserAsset[]) => {
    const next = [...list].reverse().find((a) => a.id !== video?.asset.id);
    if (!next) { if (list.length === 0) setVideo(null); return; }
    try {
      const info = await probeVideo(next.url);
      const issue = genjutsuVideoIssue(info.duration, rules);
      if (issue === "short") toast.error(t("gj_video_short", { name: next.name, n: n(Math.max(rules.minVideoSeconds, 1)) }));
      else if (issue === "long") openTrim(next, info.duration);
      else setVideo({ asset: next, ...info });
    } catch {
      toast.error(t("gj_video_unreadable", { name: next.name }));
    }
  };

  // A recreated reference video is checked again, like a newly added one.
  useEffect(() => {
    const refVideo = draft?.refs.find((ref) => ref.kind === "video");
    if (refVideo) void onVideo([refVideo]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const uploading = useUploading([...(video ? [video.asset] : []), ...images]);
  const request: GenRequest = { tool: "genjutsu", modelId: "genjutsu", prompt, refs: [...(video ? [video.asset] : []), ...images], settings: { resolution: res, ...(ratioChoice ? { ratio: ratioChoice } : {}), ...(server !== null ? { server } : {}) } };

  // The limits differ per server, so references that fit one server can be too much for the next.
  const videoIssue = video && genjutsuVideoIssue(video.duration, rules);
  const tooManyImages = images.length > rules.maxImages;
  const lowRes = video !== null && rules.minVideoSide !== null && Math.min(video.width, video.height) < rules.minVideoSide;
  const chooseServer = (next: number) => {
    setChosenServer(next);
    if (video && genjutsuVideoIssue(video.duration, genjutsuRules(next)) === "long") openTrim(video.asset, video.duration);
  };

  const cost = genjutsuCost(server ?? chosenServer, res);
  const ratio = video ? ratioLabel(video.width, video.height) : null;
  return (
    <div>
      <PageHeader title={t("nav_genjutsu")} subtitle={t("genjutsu_sub")} />
      {server === null && <MaintenanceNotice />}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <p className="mb-2 text-xs text-muted-foreground">{t("server")}</p>
            <div className="grid auto-rows-fr gap-3 sm:grid-cols-3">
              {GENJUTSU.servers.map((s) => {
                const on = genjutsuEnabled && genjutsuServers[s] === true;
                const selected = s === server;
                return (
                  <button key={s} type="button" data-testid={`gj-server-${s}`} disabled={!on} aria-pressed={selected} onClick={() => chooseServer(s)}
                    className={`relative min-w-0 overflow-hidden rounded-xl border p-3 text-start transition-all duration-200 motion-safe:hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 ${selected ? "border-primary bg-primary/10 ring-2 ring-primary ring-inset shadow-md shadow-primary/10" : "border-border hover:border-silver"}`}>
                    {selected && <div aria-hidden="true" className="pointer-events-none absolute inset-0 animate-model-sheen" />}
                    <div className="relative flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">{t("server_number", { n: s })}</span>
                      {selected && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 py-1 text-[10px] font-semibold text-primary-foreground shadow-sm">
                          <Check className="h-3 w-3" aria-hidden="true" />{t("model_selected")}
                        </span>
                      )}
                    </div>
                    <p className="relative mt-2 text-xs text-muted-foreground">{t("gj_supports", { n: n(genjutsuRules(s).maxVideoSeconds) })}</p>
                    {!on && <p className="relative mt-2 flex items-center gap-1.5 text-xs text-destructive"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-destructive" />{t("maintenance")}</p>}
                  </button>
                );
              })}
            </div>
          </div>
          <References title={t("gj_video")} hint={rules.minVideoSeconds > 0 ? t("gj_video_range", { min: n(rules.minVideoSeconds), n: n(rules.maxVideoSeconds) }) : t("gj_video_hint", { n: rules.maxVideoSeconds })} refs={video ? [video.asset] : []} setRefs={onVideo} accept={["video"]} videoImportMaxSeconds={rules.maxVideoSeconds} takeFiles={(files) => void onFiles(files)} maxBytes={{ video: SOURCE_MAX_BYTES }}>
            {rules.minVideoSide !== null && <p className="mt-3 text-xs text-muted-foreground">{t("gj_min_res", { n: rules.minVideoSide })}</p>}
            {lowRes && video && rules.minVideoSide !== null && <p role="status" className="mt-1 text-xs text-destructive">{t("gj_low_res", { size: `${video.width}×${video.height}`, n: rules.minVideoSide })}</p>}
            {video && videoIssue && (
              <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-destructive">
                <span>{videoIssue === "long" ? t("gj_too_long_here", { n: n(rules.maxVideoSeconds) }) : t("gj_video_short", { name: video.asset.name, n: n(rules.minVideoSeconds) })}</span>
                {videoIssue === "long" && <Button size="sm" variant="secondary" onClick={() => openTrim(video.asset, video.duration)}><Scissors /> {t("trim_video")}</Button>}
              </div>
            )}
          </References>
          <References title={`${t("gj_images")} (${n(images.length)}/${n(rules.maxImages)})`} hint={t("gj_images_hint", { n: rules.maxImages })} refs={images} setRefs={setImages} accept={["image"]} max={rules.maxImages} previewable>
            {tooManyImages && <p role="alert" className="mt-3 text-sm text-destructive">{t("ref_max_images", { n: n(rules.maxImages) })}</p>}
          </References>
          <PromptBox prompt={prompt} setPrompt={setPrompt} max={GENJUTSU.maxPromptChars} />
        </div>
        <aside className="flex h-fit flex-col gap-5 rounded-2xl border border-border bg-card p-5">
          <Choice label={t("resolution")} value={res} options={rules.resolutions.map((r) => r.id)} onChange={setChosenRes} />
          {ratioChoice ? <Choice label={t("ratio")} value={ratioChoice} options={rules.ratios} onChange={setChosenRatio} /> : <div data-testid="gj-ratio">
            <p className="mb-2 text-xs text-muted-foreground">{t("ratio")}</p>
            <p className="text-sm">{video ? <span dir="ltr">{ratio ? `${ratio} · ` : ""}{video.width}×{video.height}</span> : <span className="text-muted-foreground">{t("gj_follows")}</span>}</p>
          </div>}
          <div data-testid="gj-duration">
            <p className="mb-2 text-xs text-muted-foreground">{t("duration")}</p>
            <p className="text-sm">{video ? t("seconds", { n: video.duration.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }) : <span className="text-muted-foreground">{t("gj_follows")}</span>}</p>
          </div>
          <div className="flex justify-between border-t border-border pt-4 text-sm"><span className="text-muted-foreground">{t("est_cost")}</span><span data-testid="gj-cost">{t("n_credits", { n: n(cost) })}</span></div>
          <UploadNotice refs={[...(video ? [video.asset] : []), ...images]} />
          <Button size="lg" disabled={uploading || server === null || !video || videoIssue !== null || tooManyImages || images.length === 0 || prompt.length > GENJUTSU.maxPromptChars} onClick={() => generate(serverName, request)}>{server === null ? t("maintenance") : t("generate")}</Button>
        </aside>
      </div>
      {trim && <VideoTrimmer key={trim.url} source={trim} min={rules.minVideoSeconds} max={rules.maxVideoSeconds} onCancel={close} onDone={(file) => { close(); void onFiles([file]); }} />}
    </div>
  );
}
