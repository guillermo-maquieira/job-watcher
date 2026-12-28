import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

const bodySchema = z.object({ batch: z.number().int().min(1).max(12).default(6) });

// Called by the hourly schedule only: the caller is verified before anything is read or written.
export const Route = createFileRoute("/api/public/jobs/refresh")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        const body = bodySchema.safeParse(await request.json().catch(() => ({})));
        if (!body.success) return new Response("Invalid body", { status: 400 });

        const { refreshOffers } = await import("@/lib/refresh-offers.server");
        const { respondAndFinish } = await import("@/lib/background.server");
        return respondAndFinish(refreshOffers(body.data.batch));
      },
    },
  },
});
