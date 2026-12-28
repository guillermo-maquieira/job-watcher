import type { ErrorComponentProps } from "@tanstack/react-router";
import { useRouter } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";

export function PageError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="rounded-lg border border-border bg-card p-8 text-center">
      <h1 className="font-display text-2xl text-foreground">This page didn't load</h1>
      <p className="mt-2 text-sm text-muted-foreground">Something went wrong fetching your data.</p>
      <Button
        className="mt-4"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </div>
  );
}

export function PageNotFound() {
  return (
    <div className="rounded-lg border border-border bg-card p-8 text-center">
      <h1 className="font-display text-2xl text-foreground">Not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">That page doesn't exist.</p>
    </div>
  );
}

export function PageHeader({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-4xl text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}
