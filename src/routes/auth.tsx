import { createFileRoute, redirect } from "@tanstack/react-router";

// Job Watcher has no sign-in any more; old links land on the public offers page.
export const Route = createFileRoute("/auth")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard", statusCode: 301 });
  },
});
