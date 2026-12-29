import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { COUNTRIES } from "@/lib/countries";

const bodySchema = z.object({ country: z.enum(COUNTRIES).optional() });

// Called by the daily schedule only, without a country: the next one in turn is searched: the caller is verified before anything is read or written.
export const Route = createFileRoute("/api/public/companies/discover")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;

        const body = bodySchema.safeParse(await request.json().catch(() => ({})));
        if (!body.success) return new Response("Invalid body", { status: 400 });

        const { discoverCompanies } = await import("@/lib/company-discovery.server");
        const { respondAndFinish } = await import("@/lib/background.server");
        return respondAndFinish(discoverCompanies(body.data.country));
      },
    },
  },
});
