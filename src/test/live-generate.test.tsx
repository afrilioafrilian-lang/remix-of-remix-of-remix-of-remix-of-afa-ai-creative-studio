import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi, afterEach } from "vitest";
import { LiveGenerate } from "@/components/studio/live-generate";
import { JobCard } from "@/components/studio/job-card";
import { StudioProvider, useStudio } from "@/components/studio/store";
import { liveGenerates } from "@/lib/live-generate";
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
