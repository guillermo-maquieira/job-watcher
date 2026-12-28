import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { suggestCompaniesForCountry } from "./company-suggestions.server";
import { isCountry } from "./countries";

export const suggestCompanies = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ country: z.string().refine(isCountry, "Pick a country from the list.") }).parse(input))
  .handler(async ({ data }) => suggestCompaniesForCountry(data.country));
