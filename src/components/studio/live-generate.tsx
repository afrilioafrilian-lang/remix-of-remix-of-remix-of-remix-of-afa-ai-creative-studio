import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, CircleAlert, CircleCheck, LoaderCircle, Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { EmptyState, FilterChips } from "./app-shell";
import { UsedReferences } from "./gallery-card";
import { useStudio } from "./store";
import { useI18n } from "@/lib/i18n";
import { fetchLiveGenerates, LIVE_PERIODS, liveCount, liveEndpoint, liveFromJob, liveTime, liveTotals, periodStart, type LiveGenerate as Item, type LivePeriod, type LiveStatus } from "@/lib/live-generate";
import { isAdmin, JOBS, requestLabel } from "@/lib/studio";

const STATUS = {
  running: { icon: LoaderCircle, label: "live_running", time: "live_running_for", tone: "text-silver", spin: "animate-spin motion-reduce:animate-none" },
  done: { icon: CircleCheck, label: "live_done", time: "live_done_in", tone: "text-foreground", spin: "" },
  failed: { icon: CircleAlert, label: "live_failed", time: "live_failed_after", tone: "text-destructive", spin: "" },
} as const;

function useTexts(item: Item, now: number) {
  const { t, n, lang } = useI18n();
  const { m, s } = liveTime(item, now);
  return {
    model: requestLabel(item.request, lang) ?? item.request.modelId,
    time: t(STATUS[item.status].time, { time: t("live_min_sec", { m: n(m), s: n(s) }) }),
    reason: item.status !== "failed" ? null : item.error ?? (item.timedOut ? t("job_failed", { n: n(JOBS.timeoutMinutes) }) : t("live_no_reason")),
  };
}

function Row({ item, now }: { item: Item; now: number }) {
  const { t, n, locale } = useI18n();
  const { model, time, reason } = useTexts(item, now);
  const { icon: Icon, tone, spin, label } = STATUS[item.status];
  const date = (value: number) => new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "medium" });
  const { ratio, resolution, duration } = item.request.settings;
  const facts: [string, string][] = [
    [t("live_user"), item.email ?? t("live_guest")],
    [t("model"), model],
    [t("live_status"), `${t(label)} · ${time}`],
    [t("live_cost"), t("n_credits", { n: n(item.credits) })],
    ...(resolution ? [[t("resolution"), resolution] as [string, string]] : []),
    ...(ratio ? [[t("ratio"), ratio] as [string, string]] : []),
    ...(duration ? [[t("duration"), t("seconds", { n: n(duration) })] as [string, string]] : []),
    [t("live_started"), date(item.startedAt)],
    ...(item.finishedAt !== null ? [[t("live_finished"), date(item.finishedAt)] as [string, string]] : []),
    [t("live_id"), item.id],
  ];
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-2xl border border-border bg-card p-4 text-start transition-colors hover:border-silver focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone} ${spin}`} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block truncate font-medium">{model}</span>
            <span dir="ltr" className="block truncate text-sm text-muted-foreground rtl:text-right">{item.email ?? t("live_guest")}</span>
            <span className={`mt-1 block text-sm tabular-nums ${item.status === "failed" ? "text-destructive" : ""}`}>{time}</span>
            {reason && <span className="block truncate text-xs text-muted-foreground">{reason}</span>}
          </span>
          <span className="shrink-0 text-sm tabular-nums">{t("n_credits", { n: n(item.credits) })}</span>
        </button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-xl">
        <DialogTitle className="break-words pe-6">{model}</DialogTitle>
        {reason && (
          <div role="alert" className="rounded-xl border border-destructive/40 p-3">
            <p className="text-xs text-muted-foreground">{t("live_reason")}</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-destructive">{reason}</p>
          </div>
        )}
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {facts.map(([name, value]) => <div key={name} className="min-w-0"><dt className="text-xs text-muted-foreground">{name}</dt><dd className="break-words text-sm">{value}</dd></div>)}
        </dl>
        <section aria-label={t("live_prompt")} className="rounded-xl border border-border p-3">
          <h3 className="text-sm font-medium">{t("live_prompt")}</h3>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.request.prompt.trim() || t("live_no_prompt")}</p>
        </section>
        <UsedReferences refs={item.request.refs} />
      </DialogContent>
    </Dialog>
  );
}

// Every user's generations for the admin account; everyone else gets nothing at all.
export function LiveGenerate() {
  const { user } = useStudio();
  return isAdmin(user?.email) ? <LiveList /> : null;
}

function LiveList() {
  const { t, n, lang } = useI18n();
  const { generates } = useStudio();
  const endpoint = liveEndpoint();
  const [now, setNow] = useState(() => Date.now());
  const [status, setStatus] = useState<"all" | LiveStatus>("all");
  const [q, setQ] = useState("");
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const remote = useQuery({ queryKey: ["live-generate", endpoint], queryFn: ({ signal }) => fetchLiveGenerates(endpoint!, signal), enabled: endpoint !== undefined, refetchInterval: 5000 });
  const items = endpoint ? remote.data?.items ?? [] : generates.map((job) => liveFromJob(job, now));
  const [period, setPeriod] = useState<LivePeriod | null>(null);
  const totals = remote.data?.totals ?? liveTotals(items, now);
  const inPeriod = period === null ? items : items.filter((item) => item.startedAt >= periodStart(period, now));
  // The server's own totals win over counting the rows it sent, which may be only the newest.
  const counts = period === null ? liveCount(items) : remote.data?.totals?.[period] ?? liveCount(inPeriod);
  const query = q.trim().toLowerCase();
  const shown = inPeriod.filter((item) => (status === "all" || item.status === status) && (!query || `${item.email ?? ""} ${requestLabel(item.request, lang) ?? item.request.modelId}`.toLowerCase().includes(query)));
  const card = "min-w-0 rounded-2xl border bg-card p-4 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
  return (
    <div>
      {!endpoint && <p role="status" className="mb-4 rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">{t("live_local")}</p>}
      {remote.isError && <p role="alert" className="mb-4 rounded-xl border border-destructive/40 bg-card p-3 text-sm text-destructive">{t("live_error")}</p>}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button type="button" data-testid="live-stat-now" aria-pressed={status === "running"} onClick={() => setStatus(status === "running" ? "all" : "running")} className={`${card} ${status === "running" ? "border-foreground ring-2 ring-foreground ring-inset" : "border-border hover:border-silver"}`}>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary motion-safe:animate-pulse" />{t("live_now")}</span>
          <span className="mt-1 block text-2xl font-semibold tabular-nums">{n(liveCount(items).running)}</span>
          <span className="block text-xs text-muted-foreground">{t("live_now_text")}</span>
        </button>
        {LIVE_PERIODS.map((value) => (
          <button key={value} type="button" data-testid={`live-stat-${value}`} aria-pressed={period === value} onClick={() => setPeriod(period === value ? null : value)} className={`${card} ${period === value ? "border-foreground ring-2 ring-foreground ring-inset" : "border-border hover:border-silver"}`}>
            <span className="block text-xs text-muted-foreground">{t(`live_${value}`)}</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums">{n(totals[value].total)}</span>
            <span className="block text-xs text-muted-foreground">{t("live_ok_fail", { done: n(totals[value].done), failed: n(totals[value].failed) })}</span>
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <FilterChips value={status} onChange={setStatus} options={[{ value: "all", label: `${t("all")} (${n(counts.total)})` }, ...(["running", "done", "failed"] as const).map((value) => ({ value, label: `${t(STATUS[value].label)} (${n(counts[value])})` }))]} />
        <div className="relative"><Search className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" /><Input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("live_search")} placeholder={t("live_search")} className="ps-9" /></div>
      </div>
      {shown.length === 0
        ? <EmptyState icon={Activity} title={t("live_empty")} text={t("live_empty_text")} />
        : <div className="grid gap-3 lg:grid-cols-2">{shown.map((item) => <Row key={item.id} item={item} now={now} />)}</div>}
    </div>
  );
}
