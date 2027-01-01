import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n";
import { GENJUTSU, MOTION_CONTROL, videoModelLabel } from "@/lib/studio";
import { useStudio } from "./store";

export function MaintenanceNotice() {
  const { t } = useI18n();
  return <p role="status" className="mb-5 flex items-center gap-2 rounded-xl border border-destructive/40 bg-card p-4 text-sm text-destructive"><span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-destructive" />{t("maintenance")}</p>;
}

function Control({ name, enabled, onChange }: { name: string; enabled: boolean; onChange: (enabled: boolean) => void }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-4">
      <span className="min-w-0 text-sm font-medium">{name}</span>
      <div className="flex shrink-0 items-center gap-2">
        <span className={`text-xs ${enabled ? "text-muted-foreground" : "text-destructive"}`}>{enabled ? t("control_on") : t("maintenance")}</span>
        <Switch aria-label={t("toggle_model", { name })} checked={enabled} onCheckedChange={onChange} />
      </div>
    </div>
  );
}

// match: the admin's filter; a group with no matching row is left out.
export function ToolMaintenanceControls({ match = () => true }: { match?: (name: string, enabled: boolean) => boolean }) {
  const { t, lang } = useI18n();
  const { genjutsuEnabled, genjutsuServers, motionEnabled, motionModels, setGenjutsuEnabled, setGenjutsuServerEnabled, setMotionEnabled, setMotionModelEnabled } = useStudio();
  const groups = [
    { label: t("server"), tool: { name: t("nav_genjutsu"), enabled: genjutsuEnabled, onChange: setGenjutsuEnabled },
      rows: GENJUTSU.servers.map((server) => ({ name: `${GENJUTSU.name} · ${t("server_number", { n: server })}`, enabled: genjutsuServers[server] === true, onChange: (enabled: boolean) => setGenjutsuServerEnabled(server, enabled) })) },
    { label: t("model"), tool: { name: t("nav_motion"), enabled: motionEnabled, onChange: setMotionEnabled },
      rows: MOTION_CONTROL.models.map((model) => ({ name: videoModelLabel(model, lang), enabled: motionModels[model.id] === true, onChange: (enabled: boolean) => setMotionModelEnabled(model.id, enabled) })) },
  ];
  return (
    <>
      {groups.map(({ label, tool, rows }) => {
        const shown = rows.filter((row) => match(row.name, row.enabled));
        const toolShown = match(tool.name, tool.enabled);
        if (!toolShown && shown.length === 0) return null;
        return (
          <div key={tool.name} className="h-fit space-y-3 rounded-2xl border border-border bg-card p-4">
            {toolShown && <Control {...tool} />}
            {shown.length > 0 && <p className="text-xs text-muted-foreground">{label}</p>}
            {shown.map((row) => <Control key={row.name} {...row} />)}
          </div>
        );
      })}
    </>
  );
}
