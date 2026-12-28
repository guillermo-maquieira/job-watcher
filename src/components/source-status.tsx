type Status = string | null;

const META: Record<string, { label: string; className: string; emoji: string }> = {
  ok: { label: "Checked", className: "text-success", emoji: "✅" },
  needs_manual: { label: "Needs a manual link", className: "text-warning", emoji: "🔗" },
  error: { label: "Check failed", className: "text-destructive", emoji: "⚠️" },
};

export function SourceStatus({ status }: { status: Status }) {
  const meta = status ? META[status] : undefined;
  if (!meta) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <span aria-hidden="true">⏳</span> Not checked yet
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${meta.className}`}>
      <span aria-hidden="true">{meta.emoji}</span> {meta.label}
    </span>
  );
}
