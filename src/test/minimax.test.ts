import { describe, expect, it } from "vitest";
import { checkModeRefs, VIDEO_MODELS, videoCost } from "@/lib/studio";

const ids = VIDEO_MODELS.map((model) => model.id);
const cards = VIDEO_MODELS.filter((model) => (model.baseModelId ?? model.id) === "minimax");
const omni = VIDEO_MODELS.find((model) => model.id === "gemini-omni-1.2-flash")!;
const images = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `image-${index}`, kind: "image" as const, name: `${index}.png` }));

describe("Minimax", () => {
  it("sits right after Muse 2 with Server 2 and 3", () => {
    const at = ids.indexOf("muse-2-server-3");
    expect(ids.slice(at + 1, at + 4)).toEqual(["minimax", "minimax-server-2", "minimax-server-3"]);
  });

  it("offers the requested durations, resolutions and ratios on every server", () => {
    for (const card of cards) {
      expect(card.durations).toEqual([5, 10, 15]);
      expect(card.resolutions).toEqual(["720p", "1080p"]);
      expect(card.aspectRatios).toEqual(["9:16", "16:9", "4:3", "3:4", "1:1", "21:9"]);
    }
  });

  it("costs the same as Gemini Omni 1.2 Flash", () => {
    for (const card of cards) for (const duration of [5, 10, 15]) for (const resolution of ["720p", "1080p"]) {
      expect(videoCost(card, duration, resolution)).toBe(videoCost(omni, duration, resolution));
      expect(videoCost(card, duration, resolution)).toBe(200);
    }
  });

  it("takes Muse 2's prompt and reference limits", () => {
    for (const card of cards) {
      expect(card.maxPromptChars).toBe(12000);
      const reference = card.modes?.find((mode) => mode.id === "reference-to-video")!;
      expect(checkModeRefs(reference, images(20), {}, 5)).toBeNull();
      expect(checkModeRefs(reference, images(21), {}, 5)).toEqual({ key: "ref_max_images", n: 20 });
      const frame = card.modes?.find((mode) => mode.id === "frame-to-video")!;
      expect(checkModeRefs(frame, [], {}, 5)).toEqual({ key: "ref_min_images", n: 1 });
    }
  });
});
