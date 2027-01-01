import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { canStartJob, defaultVideoControls, fillVideoControls, GENJUTSU, MOTION_CONTROL, type GenJob, type GenRequest, type GalleryItem, type MediaKind, type UserAsset, requestCost, type VideoControls } from "@/lib/studio";
import { uploadFile, type UploadState } from "@/lib/upload";

export type StudioUser = { email: string };

type Store = {
  // Signed-in account; stays null until real sign-in is connected.
  user: StudioUser | null;
  signOut: () => void;
  gallery: GalleryItem[];
  // Every generation started in this browser, for the admin's Live generate page; cards the user removed stay here.
  generates: GenJob[];
  // Generations in progress. startJob returns false when the user already runs the maximum.
  jobs: GenJob[];
  startJob: (job: { name: string; request: GenRequest }) => boolean;
  removeJob: (id: string) => void;
  // The request handed from a result's "recreate" button to the tool page, which clears it once read.
  remake: GenRequest | null;
  setRemake: (request: GenRequest | null) => void;
  assets: UserAsset[];
  // Files still being sent, by asset id: percent done, or "failed". An asset without an entry is ready to use.
  uploads: Record<string, UploadState>;
  // Adds the files as assets right away and sends them in the background.
  uploadAssets: (files: { file: File; kind: MediaKind }[]) => UserAsset[];
  // Sends a failed file again, without the user picking it a second time.
  retryUpload: (id: string) => void;
  videoControls: VideoControls;
  genjutsuEnabled: boolean;
  genjutsuServers: Record<number, boolean>;
  setGenjutsuServerEnabled: (server: number, enabled: boolean) => void;
  motionEnabled: boolean;
  motionModels: Record<string, boolean>;
  setGenjutsuEnabled: (enabled: boolean) => void;
  setMotionEnabled: (enabled: boolean) => void;
  setMotionModelEnabled: (id: string, enabled: boolean) => void;
  toggleFavorite: (id: string) => void;
  removeGallery: (id: string) => void;
  removeAsset: (id: string) => void;
  setModelEnabled: (id: string, enabled: boolean) => void;
  setResolutionEnabled: (id: string, resolution: string, enabled: boolean) => void;
  setDurationEnabled: (id: string, resolution: string, duration: number, enabled: boolean) => void;
};

const Ctx = createContext<Store | null>(null);

export function StudioProvider({ children, initialUser = null, initialGallery = [] }: { children: ReactNode; initialUser?: StudioUser | null; initialGallery?: GalleryItem[] }) {
  const [user, setUser] = useState<StudioUser | null>(initialUser);
  const [gallery, setGallery] = useState<GalleryItem[]>(initialGallery);
  const [remake, setRemake] = useState<GenRequest | null>(null);
  const [generates, setGenerates] = useState<GenJob[]>([]);
  const [removedJobs, setRemovedJobs] = useState<string[]>([]);
  const jobs = generates.filter((job) => !removedJobs.includes(job.id));
  const [assets, setAssets] = useState<UserAsset[]>([]);
  const [uploads, setUploads] = useState<Record<string, UploadState>>({});
  const sending = useRef(new Map<string, AbortController>());
  // The picked files of uploads not yet stored, kept so a failed one can be sent again.
  const files = useRef(new Map<string, File>());
  const send = (id: string, file: File) => {
    const controller = new AbortController();
    sending.current.set(id, controller);
    const report = (percent: number) => setUploads((current) => typeof current[id] !== "number" || current[id] === percent ? current : { ...current, [id]: percent });
    uploadFile(file, report, controller.signal)
      .then((url) => {
        if (controller.signal.aborted) return;
        if (url) setAssets((current) => current.map((item) => (item.id === id ? { ...item, url } : item)));
        files.current.delete(id);
        endUpload(id);
      })
      .catch(() => { if (!controller.signal.aborted) setUploads((current) => (current[id] === undefined ? current : { ...current, [id]: "failed" })); })
      .finally(() => { if (sending.current.get(id) === controller) sending.current.delete(id); });
  };
  const endUpload = (id: string) => setUploads((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));
  const [videoControls, setVideoControls] = useState<VideoControls>(defaultVideoControls);
  const [genjutsuEnabled, setGenjutsuEnabled] = useState(true);
  const [genjutsuServers, setGenjutsuServers] = useState<Record<number, boolean>>(() => Object.fromEntries(GENJUTSU.servers.map((server) => [server, true])));
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [motionModels, setMotionModels] = useState<Record<string, boolean>>(() => Object.fromEntries(MOTION_CONTROL.models.map((model) => [model.id, true])));
  const value: Store = {
    user,
    signOut: () => setUser(null),
    gallery,
    generates,
    jobs,
    startJob: (job) => {
      const now = Date.now();
      if (!canStartJob(jobs, now)) return false;
      setGenerates((current) => [{ ...job, id: crypto.randomUUID(), startedAt: now, email: user?.email ?? null, credits: requestCost(job.request) }, ...current]);
      return true;
    },
    remake, setRemake,
    removeJob: (id) => setRemovedJobs((current) => [...current, id]),
    assets,
    uploads,
    uploadAssets: (picked) => {
      const created = picked.map(({ file, kind }): UserAsset => ({ id: crypto.randomUUID(), kind, name: file.name, url: URL.createObjectURL(file), size: file.size, createdAt: Date.now() }));
      setAssets((current) => [...created, ...current]);
      setUploads((current) => ({ ...current, ...Object.fromEntries(created.map((asset) => [asset.id, 0])) }));
      created.forEach((asset, index) => { const file = picked[index]!.file; files.current.set(asset.id, file); send(asset.id, file); });
      return created;
    },
    retryUpload: (id) => {
      const file = files.current.get(id);
      if (!file || sending.current.has(id) || uploads[id] !== "failed") return;
      setUploads((current) => (current[id] === "failed" ? { ...current, [id]: 0 } : current));
      send(id, file);
    },
    videoControls: fillVideoControls(videoControls),
    genjutsuEnabled, motionEnabled, motionModels, setGenjutsuEnabled, setMotionEnabled,
    genjutsuServers,
    setGenjutsuServerEnabled: (server, enabled) => setGenjutsuServers((current) => current[server] === undefined ? current : { ...current, [server]: enabled }),
    setMotionModelEnabled: (id, enabled) => setMotionModels((current) => current[id] === undefined ? current : { ...current, [id]: enabled }),
    toggleFavorite: (id) => setGallery((g) => g.map((i) => (i.id === id ? { ...i, favorite: !i.favorite } : i))),
    removeGallery: (id) => setGallery((g) => g.filter((i) => i.id !== id)),
    removeAsset: (id) => {
      sending.current.get(id)?.abort();
      files.current.delete(id);
      endUpload(id);
      setAssets((s) => s.filter((i) => i.id !== id));
    },
    setModelEnabled: (id, enabled) => setVideoControls((saved) => {
      const current = fillVideoControls(saved);
      const control = current[id];
      if (!control) return current;
      return { ...current, [id]: { ...control, enabled } };
    }),
    setResolutionEnabled: (id, resolution, enabled) => setVideoControls((saved) => {
      const current = fillVideoControls(saved);
      const control = current[id];
      if (!control) return current;
      return { ...current, [id]: { ...control, resolutions: { ...control.resolutions, [resolution]: enabled } } };
    }),
    setDurationEnabled: (id, resolution, duration, enabled) => setVideoControls((saved) => {
      const current = fillVideoControls(saved);
      const control = current[id];
      const durations = control?.durations[resolution];
      if (!control || !durations || durations[duration] === undefined) return current;
      return { ...current, [id]: { ...control, durations: { ...control.durations, [resolution]: { ...durations, [duration]: enabled } } } };
    }),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStudio() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStudio outside StudioProvider");
  return s;
}
