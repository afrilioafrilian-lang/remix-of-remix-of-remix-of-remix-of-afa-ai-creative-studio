import { z } from "zod";
import { JOBS, jobFailed, type GenJob, type GenRequest } from "./studio";

export type LiveStatus = "running" | "done" | "failed";
// One generation as the admin sees it, whoever started it.
export type LiveGenerate = {
  id: string;
  email: string | null;
  request: GenRequest;
  credits: number;
  startedAt: number;
  finishedAt: number | null;
  status: LiveStatus;
  error: string | null;
  // Stopped by the time limit rather than by an error of its own.
  timedOut: boolean;
};

const address = z.string().refine((url) => /^https:\/\/[^/]/.test(url) || /^\/(?!\/)/.test(url));
const entry = z.object({
  id: z.string().min(1),
  email: z.string().nullish(),
  tool: z.enum(["video", "genjutsu", "motion"]),
  modelId: z.string(),
  prompt: z.string().nullish(),
  settings: z.object({ mode: z.enum(["text-to-video", "frame-to-video", "reference-to-video"]), ratio: z.string(), resolution: z.string(), duration: z.number(), server: z.number() }).partial().nullish(),
  refs: z.array(z.object({ kind: z.enum(["image", "video", "audio"]), name: z.string(), url: address })).nullish(),
  credits: z.number(),
  startedAt: z.number(),
  finishedAt: z.number().nullish(),
  status: z.enum(["running", "done", "failed"]),
  error: z.string().nullish(),
});

// Entries the server sent in a wrong shape are skipped, so one bad record never hides the others.
export function liveGenerates(data: unknown): LiveGenerate[] {
  const { items } = z.object({ items: z.array(z.unknown()) }).parse(data);
  return items.flatMap((item) => {
    const parsed = entry.safeParse(item);
    if (!parsed.success) return [];
    const e = parsed.data;
    const settings = Object.fromEntries(Object.entries(e.settings ?? {}).filter(([, value]) => value !== undefined)) as GenRequest["settings"];
    const refs = (e.refs ?? []).map((ref, index) => ({ ...ref, id: `${e.id}-${index}`, size: 0, createdAt: e.startedAt }));
    return [{
      id: e.id, email: e.email ?? null, credits: e.credits, startedAt: e.startedAt, finishedAt: e.finishedAt ?? null, status: e.status, error: e.error ?? null, timedOut: false,
      request: { tool: e.tool, modelId: e.modelId, prompt: e.prompt ?? "", refs, settings },
    }];
  }).sort((a, b) => b.startedAt - a.startedAt);
}

// Generations started in this browser; without a server they only run or reach the time limit.
export function liveFromJob(job: GenJob, now: number): LiveGenerate {
  const timedOut = jobFailed(job, now);
  return {
    id: job.id, email: job.email ?? null, request: job.request, credits: job.credits ?? 0, startedAt: job.startedAt,
    finishedAt: timedOut ? job.startedAt + JOBS.timeoutMinutes * 60_000 : null, status: timedOut ? "failed" : "running", error: null, timedOut,
  };
}

// How long it ran (or has been running), split for "4 menit 12 detik".
export function liveTime(item: Pick<LiveGenerate, "startedAt" | "finishedAt">, now: number): { m: number; s: number } {
  const seconds = Math.max(Math.floor(((item.finishedAt ?? now) - item.startedAt) / 1000), 0);
  return { m: Math.floor(seconds / 60), s: seconds % 60 };
}

export const LIVE_PERIODS = ["today", "week", "month"] as const;
export type LivePeriod = (typeof LIVE_PERIODS)[number];
export type LiveCount = { total: number; done: number; failed: number; running: number };
export type LiveTotals = Record<LivePeriod, LiveCount>;

// When today, this week (from Monday) or this month began, on the clock of whoever is looking.
export function periodStart(period: LivePeriod, now: number): number {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  if (period === "week") day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  if (period === "month") day.setDate(1);
  return day.getTime();
}

export function liveCount(items: Pick<LiveGenerate, "startedAt" | "status">[], since = -Infinity): LiveCount {
  const within = items.filter((item) => item.startedAt >= since);
  const of = (status: LiveStatus) => within.filter((item) => item.status === status).length;
  return { total: within.length, done: of("done"), failed: of("failed"), running: of("running") };
}

export function liveTotals(items: Pick<LiveGenerate, "startedAt" | "status">[], now: number): LiveTotals {
  return { today: liveCount(items, periodStart("today", now)), week: liveCount(items, periodStart("week", now)), month: liveCount(items, periodStart("month", now)) };
}

const count = z.object({ total: z.number(), done: z.number(), failed: z.number(), running: z.number().default(0) });
const totals = z.object({ today: count, week: count, month: count });

// Totals the server counted itself, for when it sends only the newest generations; null when it sent none.
export function serverTotals(data: unknown): LiveTotals | null {
  const parsed = z.object({ totals }).safeParse(data);
  return parsed.success ? parsed.data.totals : null;
}

// Public address only; the server answers it for the signed-in admin and nobody else.
export const liveEndpoint = (): string | undefined => import.meta.env["VITE_LIVE_GENERATE_ENDPOINT"] as string | undefined;

export async function fetchLiveGenerates(endpoint: string, signal: AbortSignal): Promise<{ items: LiveGenerate[]; totals: LiveTotals | null }> {
  const response = await fetch(endpoint, { credentials: "same-origin", signal });
  if (!response.ok) throw new Error("live_unavailable");
  const data: unknown = await response.json();
  return { items: liveGenerates(data), totals: serverTotals(data) };
}
