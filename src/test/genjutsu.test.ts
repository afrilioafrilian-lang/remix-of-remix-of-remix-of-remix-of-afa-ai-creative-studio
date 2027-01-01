import { describe, expect, it } from "vitest";
import { GENJUTSU, genjutsuCost, genjutsuRules, genjutsuVideoIssue, nearestRatio, pickGenjutsuServer, ratioLabel, roomFor } from "@/lib/studio";
import { trimWindow } from "@/lib/trim";

describe("Genjutsu limits", () => {
  it("Server 1 takes a 3-15 second video and Server 2 a 3-30 second one", () => {
    const issue = (seconds: number, server: number) => genjutsuVideoIssue(seconds, genjutsuRules(server));
    expect([2.9, 3, 15, 15.01].map((s) => issue(s, 1))).toEqual(["short", null, null, "long"]);
    expect([2.9, 3, 30, 30.01].map((s) => issue(s, 2))).toEqual(["short", null, null, "long"]);
    expect(issue(Number.NaN, 1)).toBe("short");
  });
  it("Server 1 takes 10 reference images and Server 2 takes 5", () => {
    expect([1, 2, 3].map((s) => genjutsuRules(s).maxImages)).toEqual([10, 5, 10]);
    expect(roomFor(0, 11, genjutsuRules(1).maxImages)).toBe(10);
    expect(roomFor(4, 5, genjutsuRules(2).maxImages)).toBe(1);
  });
  it("allows prompts up to 10,000 characters", () => {
    expect(GENJUTSU.maxPromptChars).toBe(10000);
  });
  it("Server 1 and 2 offer only 1080p; Server 3 keeps 720p and 1080p", () => {
    expect([1, 2, 3].map((s) => genjutsuRules(s).resolutions.map((r) => r.id))).toEqual([["1080p"], ["1080p"], ["720p", "1080p"]]);
  });
  it("costs a flat 250 on Server 1, 500 on Server 2, and 400/500 on Server 3", () => {
    expect(genjutsuCost(1, "1080p")).toBe(250);
    expect(genjutsuCost(2, "1080p")).toBe(500);
    expect(genjutsuCost(3, "720p")).toBe(400);
    expect(genjutsuCost(3, "1080p")).toBe(500);
  });
  it("Server 1 and 2 offer six ratios, starting from the one closest to the video", () => {
    const ratios = ["21:9", "16:9", "9:16", "4:3", "3:4", "1:1"];
    expect(genjutsuRules(1).ratios).toEqual(ratios);
    expect(genjutsuRules(2).ratios).toEqual(ratios);
    expect(nearestRatio(1080, 1920, ratios)).toBe("9:16");
    expect(nearestRatio(1920, 1088, ratios)).toBe("16:9");
  });
  it("provides Server 1 to Server 3", () => {
    expect(GENJUTSU.servers).toEqual([1, 2, 3]);
  });
  it("never uses a server that is under maintenance", () => {
    expect(pickGenjutsuServer(2, true, { 1: true, 2: true, 3: true })).toBe(2);
    expect(pickGenjutsuServer(2, true, { 1: true, 2: false, 3: true })).toBe(1);
    expect(pickGenjutsuServer(1, true, { 1: false, 2: false, 3: false })).toBeNull();
    expect(pickGenjutsuServer(1, false, { 1: true, 2: true, 3: true })).toBeNull();
  });
  it("a cut never exceeds the limit or drops below the minimum, whichever end is dragged", () => {
    expect(trimWindow([0, 15], [0, 20], 3, 15, 40)).toEqual([5, 20]);
    expect(trimWindow([5, 20], [2, 20], 3, 15, 40)).toEqual([2, 17]);
    expect(trimWindow([5, 20], [19, 20], 3, 15, 40)).toEqual([19, 22]);
    expect(trimWindow([5, 20], [5, 6], 3, 15, 40)).toEqual([3, 6]);
    expect(trimWindow([25, 40], [39, 40], 3, 15, 40)).toEqual([37, 40]);
  });
  it("names the ratio of the reference video", () => {
    expect(ratioLabel(1280, 720)).toBe("16:9");
    expect(ratioLabel(1080, 1920)).toBe("9:16");
    expect(ratioLabel(0, 720)).toBeNull();
  });
});
