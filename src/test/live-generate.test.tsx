import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi, afterEach } from "vitest";
import { LiveGenerate } from "@/components/studio/live-generate";
import { JobCard } from "@/components/studio/job-card";
import { StudioProvider, useStudio } from "@/components/studio/store";
import { liveGenerates, liveTotals, serverTotals } from "@/lib/live-generate";
import type { GenRequest } from "@/lib/studio";

const ADMIN = { email: "afatechsupport@gmail.com" };
const genjutsu: GenRequest = { tool: "genjutsu", modelId: "genjutsu", prompt: "Ganti jadi robot", refs: [], settings: { resolution: "1080p", ratio: "9:16", server: 1 } };
const wrap = (user: { email: string } | null, children: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StudioProvider initialUser={user}>{children}</StudioProvider></QueryClientProvider>);

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("live generate", () => {
  it.each([["a signed-in user", { email: "user@gmail.com" }], ["a visitor", null]] as const)("%s sees nothing", (_who, user) => {
    expect(wrap(user, <LiveGenerate />).container).toBeEmptyDOMElement();
  });

  it("the admin sees email, model, cost, minutes taken, and the prompt and failure reason on click", async () => {
    vi.stubEnv("VITE_LIVE_GENERATE_ENDPOINT", "/api/admin/generates");
    const base = { tool: "genjutsu", modelId: "genjutsu", prompt: "Ganti jadi robot", settings: { server: 2, resolution: "1080p" }, refs: [], credits: 500 };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ items: [
      { ...base, id: "ok", email: "budi@gmail.com", startedAt: 1_000_000, finishedAt: 1_252_000, status: "done" },
      { ...base, id: "bad", email: "siti@gmail.com", startedAt: 2_000_000, finishedAt: 2_030_000, status: "failed", error: "Wajah tidak terdeteksi" },
    ] }))));
    wrap(ADMIN, <LiveGenerate />);
    const done = await screen.findByRole("button", { name: /budi@gmail\.com/ });
    expect(done).toHaveTextContent("Genjutsu · Server 2");
    expect(done).toHaveTextContent("500 kredit");
    expect(done).toHaveTextContent("Selesai dalam 4 menit 12 detik");
    fireEvent.click(screen.getByRole("button", { name: /siti@gmail\.com/ }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Ganti jadi robot")).toBeInTheDocument();
    expect(dialog.getByRole("alert")).toHaveTextContent("Wajah tidak terdeteksi");
  });

  it("counts total, succeeded and failed for today, this week (from Monday) and this month", () => {
    const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).getTime();
    // Friday 15 January 2027: the week began on Monday the 11th.
    const items = [
      { startedAt: at(15, 9), status: "done" }, { startedAt: at(15, 10), status: "failed" }, { startedAt: at(15, 11), status: "running" },
      { startedAt: at(11, 0), status: "done" }, { startedAt: at(10, 23), status: "failed" }, { startedAt: at(1, 0), status: "done" },
      { startedAt: new Date(2026, 11, 31, 23).getTime(), status: "done" },
    ] as const;
    expect(liveTotals([...items], at(15, 12))).toEqual({
      today: { total: 3, done: 1, failed: 1, running: 1 },
      week: { total: 4, done: 2, failed: 1, running: 1 },
      month: { total: 6, done: 3, failed: 2, running: 1 },
    });
  });

  it("shows the server's own totals and filters the list to today", async () => {
    vi.stubEnv("VITE_LIVE_GENERATE_ENDPOINT", "/api/admin/generates");
    const base = { tool: "video", modelId: "muse-2", credits: 100 };
    const count = (total: number, done: number, failed: number) => ({ total, done, failed });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      totals: { today: count(40, 30, 8), week: count(300, 250, 45), month: count(1200, 1000, 190) },
      items: [{ ...base, id: "new", email: "baru@gmail.com", startedAt: Date.now() - 60_000, status: "running" }, { ...base, id: "old", email: "lama@gmail.com", startedAt: 1_000_000, finishedAt: 1_100_000, status: "done" }],
    }))));
    wrap(ADMIN, <LiveGenerate />);
    await screen.findByRole("button", { name: /lama@gmail\.com/ });
    expect(screen.getByTestId("live-stat-now")).toHaveTextContent("1");
    expect(screen.getByTestId("live-stat-week")).toHaveTextContent("300");
    expect(screen.getByTestId("live-stat-month")).toHaveTextContent("1.200");
    const today = screen.getByTestId("live-stat-today");
    expect(today).toHaveTextContent("Total hari ini");
    expect(today).toHaveTextContent("30 berhasil · 8 gagal");
    fireEvent.click(today);
    expect(screen.queryByRole("button", { name: /lama@gmail\.com/ })).toBeNull();
    expect(screen.getByRole("button", { name: /baru@gmail\.com/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gagal (8)" })).toBeInTheDocument();
  });

  it("ignores totals in a wrong shape", () => {
    expect(serverTotals({ items: [], totals: { today: { total: "banyak" } } })).toBeNull();
  });

  it("skips a malformed record and refuses unsafe reference addresses", () => {
    const good = { id: "a", tool: "video", modelId: "muse-2", credits: 1, startedAt: 1, status: "running" };
    expect(liveGenerates({ items: [good, { id: "b" }, { ...good, id: "c", refs: [{ kind: "image", name: "x", url: "javascript:alert(1)" }] }] }).map((item) => item.id)).toEqual(["a"]);
  });

  it("a started job records who made it and its price, and its card says what it is made with", () => {
    let start: (() => void) | undefined;
    function Probe() {
      const { startJob, jobs, generates, removeJob } = useStudio();
      start = () => startJob({ name: "x", request: genjutsu });
      return <>{jobs.map((job) => <div key={job.id}><JobCard job={job} /><button onClick={() => removeJob(job.id)}>buang</button></div>)}<output>{JSON.stringify(generates.map(({ email, credits }) => ({ email, credits })))}</output></>;
    }
    wrap({ email: "budi@gmail.com" }, <Probe />);
    act(() => start?.());
    expect(screen.getByText("Dibuat menggunakan Genjutsu · Server 1")).toBeInTheDocument();
    // Removing a card never removes the admin's report.
    fireEvent.click(screen.getByRole("button", { name: "buang" }));
    expect(screen.queryByText(/Dibuat menggunakan/)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent('[{"email":"budi@gmail.com","credits":250}]');
  });
});
