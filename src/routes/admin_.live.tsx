import { createFileRoute, notFound } from "@tanstack/react-router";
import { PageHeader } from "@/components/studio/app-shell";
import { LiveGenerate } from "@/components/studio/live-generate";
import { useStudio } from "@/components/studio/store";
import { isAdmin } from "@/lib/studio";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/admin_/live")({
  // Hidden exactly like /admin: no head(), and "not found" for everyone but the admin.
  beforeLoad: () => {
    if (import.meta.env.SSR) throw notFound();
  },
  component: LivePage,
});

function LivePage() {
  const { t } = useI18n();
  const { user } = useStudio();
  if (!isAdmin(user?.email)) throw notFound();
  return (
    <div>
      <PageHeader title={t("live_title")} subtitle={t("live_sub")} />
      <LiveGenerate />
    </div>
  );
}
