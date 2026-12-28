import { CircleAlert, CircleCheck, CircleDashed, Link2Off } from "lucide-react";

type Status = string | null;

const META: Record<string, { label: string; className: string; icon: typeof CircleCheck }> = {
  ok: { label: "Checked", className: "text-success", icon: CircleCheck },
  needs_manual: { label: "Needs a manual link", className: "text-warning", icon: Link2Off },
  error: { label: "Check failed", className: "text-destructive", icon: CircleAlert },
};

export function SourceStatus({ status }: { status: Status }) {
  const meta = status ? META[status] : undefined;
  if (!meta) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <CircleDashed className="size-3.5" /> Not checked yet
      </span>
    );
  }
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${meta.className}`}>
      <Icon className="size-3.5" /> {meta.label}
    </span>
  );
}
