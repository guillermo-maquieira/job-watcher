import { createFileRoute, redirect } from "@tanstack/react-router";

// Watches were replaced by the public offers page and its filters; old links land there.
export const Route = createFileRoute("/watches")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard", statusCode: 301 });
  },
});
