// Cutting a reference video to the length a tool accepts, inside the user's own browser: nothing is sent before it fits.

const round = (seconds: number) => Math.round(seconds * 100) / 100;

// Where the cut lands after one end was dragged: the other end follows, so the part stays between min and max seconds.
export function trimWindow(current: [number, number], dragged: [number, number], min: number, max: number, total: number): [number, number] {
  const least = Math.min(min, total);
  if (dragged[0] !== current[0]) {
    const start = Math.min(Math.max(dragged[0], 0), total - least);
    return [round(start), round(Math.min(Math.max(current[1], start + least), start + max, total))];
  }
  const end = Math.max(Math.min(dragged[1], total), least);
  return [round(Math.max(Math.min(current[0], end - least), end - max, 0)), round(end)];
}

// Sound is written in blocks of about 0.02 seconds, so it stops this much before the picture to never outlast it.
const SOUND_MARGIN = 0.07;

// Resolves with an MP4 of the chosen part, sound included; rejects when this browser cannot read or write the video.
export async function trimVideo(source: Blob, name: string, start: number, end: number, onProgress: (percent: number) => void, signal: AbortSignal): Promise<File> {
  // Loaded only when someone trims, because the video tools are large.
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } = await import("mediabunny");
  if (!(await canEncodeAudio("aac"))) (await import("@mediabunny/aac-encoder")).registerAacEncoder();
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(source) });
  try {
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat(), target });
    const conversion = await Conversion.init({
      input, output, tracks: "primary", trim: { start, end }, showWarnings: false,
      audio: { process: (sample) => (sample.timestamp + sample.duration <= end - start - SOUND_MARGIN ? sample : null) },
      ...((await canEncodeVideo("avc")) ? { video: { codec: "avc" as const } } : {}),
    });
    // A dropped track would mean a result without its picture or sound.
    if (!conversion.isValid || conversion.discardedTracks.some((item) => item.track.type !== "subtitle" && item.reason !== "discarded_by_user")) throw new Error("trim_unsupported");
    conversion.onProgress = (share) => onProgress(Math.min(Math.floor(share * 100), 99));
    const cancel = () => void conversion.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      if (signal.aborted) throw new Error("trim_aborted");
      await conversion.execute();
    } finally { signal.removeEventListener("abort", cancel); }
    if (!target.buffer) throw new Error("trim_failed");
    onProgress(100);
    return new File([target.buffer], `${name.replace(/\.[^.]+$/, "")}.mp4`, { type: "video/mp4" });
  } finally { input.dispose(); }
}
