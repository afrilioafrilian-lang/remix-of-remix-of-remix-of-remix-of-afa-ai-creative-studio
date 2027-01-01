// Sends a user's file to storage and reports how much has been sent.
// Public endpoint only: storage keys stay on the server that answers it, never in VITE_*.

// Percent sent (0-100), or "failed" once the upload gave up.
export type UploadState = number | "failed";

export function uploadPercent(loaded: number, total: number): number {
  if (!(total > 0) || !(loaded > 0)) return 0;
  return Math.min(Math.floor((loaded / total) * 100), 100);
}

// What the endpoint answers: where to PUT the file, and the address the stored file is read from afterwards.
export type UploadTicket = { uploadUrl: string; url: string; headers: Record<string, string> };

const safeAddress = (value: unknown): value is string => typeof value === "string" && (/^\/(?!\/)/.test(value) || /^https:\/\/[^/]/.test(value));

export function uploadTicket(data: unknown): UploadTicket {
  if (!data || typeof data !== "object") throw new Error("upload_failed");
  const ticket = data as Record<string, unknown>;
  if (!safeAddress(ticket["uploadUrl"]) || !safeAddress(ticket["url"])) throw new Error("upload_failed");
  const headers = ticket["headers"] && typeof ticket["headers"] === "object" ? Object.entries(ticket["headers"]).filter((entry): entry is [string, string] => typeof entry[1] === "string") : [];
  return { uploadUrl: ticket["uploadUrl"], url: ticket["url"], headers: Object.fromEntries(headers) };
}

// How hard an upload tries before it is shown as failed. A stall is no byte sent for stallMs.
export const UPLOAD = { attempts: 3, stallMs: 60_000, retryDelayMs: 1500 };
export type UploadLimits = typeof UPLOAD;

// Trying again cannot help when the storage endpoint refused the file itself (too big, wrong type, signed out).
class Refused extends Error {}

// fetch cannot report how much of a body was sent, so the file itself goes through XMLHttpRequest.
function sendFile(ticket: UploadTicket, file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error("upload_aborted")); return; }
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", ticket.uploadUrl);
    for (const [name, value] of Object.entries(ticket.headers)) xhr.setRequestHeader(name, value);
    // 100 is shown only once storage confirmed the file.
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.min(uploadPercent(event.loaded, event.total), 99)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("upload_failed")));
    xhr.onerror = () => reject(new Error("upload_failed"));
    xhr.onabort = () => reject(new Error("upload_aborted"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

// One try: asks where to put the file, then sends it. Gives up when nothing moves for stallMs.
async function sendOnce(endpoint: string, file: File, onProgress: (percent: number) => void, signal: AbortSignal, stallMs: number): Promise<string> {
  const attempt = new AbortController();
  const stop = () => attempt.abort();
  signal.addEventListener("abort", stop, { once: true });
  let timer = setTimeout(stop, stallMs);
  const moved = (percent?: number) => { clearTimeout(timer); timer = setTimeout(stop, stallMs); if (percent !== undefined) onProgress(percent); };
  try {
    const response = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
      body: JSON.stringify({ name: file.name, type: file.type, size: file.size }), signal: attempt.signal,
    });
    if (!response.ok) throw response.status >= 500 || response.status === 408 || response.status === 429 ? new Error("upload_failed") : new Refused("upload_failed");
    const ticket = uploadTicket(await response.json());
    moved();
    await sendFile(ticket, file, moved, attempt.signal);
    return ticket.url;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const done = () => { clearTimeout(timer); signal.removeEventListener("abort", done); resolve(); };
  const timer = setTimeout(done, ms);
  signal.addEventListener("abort", done, { once: true });
});

// Without storage connected the file stays in this browser: reading it through confirms it is whole and usable.
async function readLocally(file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<void> {
  if (typeof file.stream !== "function") return;
  const reader = file.stream().getReader();
  let loaded = 0;
  for (;;) {
    if (signal.aborted) { await reader.cancel(); throw new Error("upload_aborted"); }
    const { done, value } = await reader.read();
    if (done) return;
    loaded += value.byteLength;
    onProgress(uploadPercent(loaded, file.size));
  }
}

// Resolves with the stored file's address, or null when no storage is connected and the file stays local.
// A failed or stalled try is repeated by itself; it rejects only once every try failed or the upload was cancelled.
export async function uploadFile(file: File, onProgress: (percent: number) => void, signal: AbortSignal, limits: UploadLimits = UPLOAD): Promise<string | null> {
  const endpoint = import.meta.env["VITE_UPLOAD_ENDPOINT"] as string | undefined;
  if (!endpoint) {
    await readLocally(file, onProgress, signal);
    onProgress(100);
    return null;
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const url = await sendOnce(endpoint, file, onProgress, signal, limits.stallMs);
      onProgress(100);
      return url;
    } catch (error) {
      if (signal.aborted) throw new Error("upload_aborted");
      if (attempt >= limits.attempts || error instanceof Refused) throw new Error("upload_failed");
      onProgress(0);
      await pause(limits.retryDelayMs, signal);
      if (signal.aborted) throw new Error("upload_aborted");
    }
  }
}
