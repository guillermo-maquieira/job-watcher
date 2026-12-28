import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ExternalLink, Pencil, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { CompanyFinder } from "@/components/company-finder";
import { PageError, PageHeader, PageNotFound } from "@/components/page-states";
import { SourceStatus } from "@/components/source-status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { companiesQuery, type Company } from "@/lib/queries";

export const Route = createFileRoute("/_browse/companies")({
  head: () => ({
    meta: [
      { title: "Companies — Job Watcher" },
      { name: "description", content: "Companies hiring in Argentina and Spain, each with its public job board." },
      { property: "og:title", content: "Companies — Job Watcher" },
      { property: "og:description", content: "Companies hiring in Argentina and Spain, each with its public job board." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(companiesQuery),
  component: CompaniesPage,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

const optionalUrl = z
  .string()
  .trim()
  .max(500, "Links must be under 500 characters.")
  .refine((value) => value === "" || /^https?:\/\/\S+\.\S+/i.test(value), "Links must start with http:// or https://");

const companySchema = z.object({
  name: z.string().trim().min(1, "Give the company a name.").max(120, "Name must be under 120 characters."),
  linkedin_url: optionalUrl,
  careers_url: optionalUrl,
  notes: z.string().trim().max(1000, "Notes must be under 1000 characters."),
});

type FormState = { name: string; linkedin_url: string; careers_url: string; notes: string };
const EMPTY: FormState = { name: "", linkedin_url: "", careers_url: "", notes: "" };

function CompaniesPage() {
  const { data: companies } = useSuspenseQuery(companiesQuery);
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Company | "new" | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [deleting, setDeleting] = useState<Company | null>(null);
  const [finding, setFinding] = useState(false);

  function open(company: Company | "new") {
    setForm(
      company === "new"
        ? EMPTY
        : { name: company.name, linkedin_url: company.linkedin_url ?? "", careers_url: company.careers_url ?? "", notes: company.notes ?? "" },
    );
    setEditing(company);
  }

  const save = useMutation({
    mutationFn: async (input: { id: string | null; values: z.infer<typeof companySchema> }) => {
      const row = {
        name: input.values.name,
        linkedin_url: input.values.linkedin_url || null,
        careers_url: input.values.careers_url || null,
        notes: input.values.notes || null,
      };
      if (input.id) {
        const { error } = await supabase.from("companies").update(row).eq("id", input.id);
        if (error) throw error;
        // The database keeps the company name on its offers in step.
      } else {
        const { error } = await supabase.from("companies").insert(row);
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      setEditing(null);
      toast.success("Company saved.");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["companies"] }), queryClient.invalidateQueries({ queryKey: ["jobs"] })]);
    },
    onError: () => toast.error("Couldn't save the company. Try again."),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("companies").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => {
      setDeleting(null);
      toast.success("Company deleted.");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["companies"] }), queryClient.invalidateQueries({ queryKey: ["jobs"] })]);
    },
    onError: () => toast.error("Couldn't delete the company. Try again."),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = companySchema.safeParse(form);
    if (!parsed.success) return void toast.error(parsed.error.issues[0]?.message ?? "Check the form.");
    save.mutate({ id: editing && editing !== "new" ? editing.id : null, values: parsed.data });
  }

  return (
    <div>
      <PageHeader
        title="Companies"
        description="The shared list everyone sees, and the public page where each company lists its openings."
        action={
          user ? (
            <Button onClick={() => setFinding(true)}>
              <Search /> Find companies
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link to="/auth">Sign in to add companies</Link>
            </Button>
          )
        }
      />

      {companies.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center">
          <h2 className="font-display text-2xl text-foreground">No companies yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Pick Argentina or Spain and Job Watcher suggests companies hiring there, each one checked against its public job board.
          </p>
          {user ? (
            <Button className="mt-4" onClick={() => setFinding(true)}>
              <Search /> Find companies
            </Button>
          ) : (
            <Button asChild className="mt-4">
              <Link to="/auth">Sign in to add companies</Link>
            </Button>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {companies.map((company) => (
            <li key={company.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 p-4" data-testid="company-row">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 className="truncate text-base font-semibold text-foreground">{company.name}</h2>
                  <SourceStatus status={company.last_check_status} />
                  {company.last_check_source && company.last_check_status === "ok" && (
                    <span className="font-mono text-xs text-muted-foreground">{company.last_check_source}</span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {company.careers_url ? (
                    <a href={company.careers_url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 text-primary underline-offset-4 hover:underline">
                      <span className="truncate">Careers / job feed</span> <ExternalLink className="size-3 shrink-0" />
                    </a>
                  ) : (
                    <span className="text-warning">No careers link</span>
                  )}
                  {company.linkedin_url && (
                    <a href={company.linkedin_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                      LinkedIn <ExternalLink className="size-3 shrink-0" />
                    </a>
                  )}
                </div>
                {company.last_check_message && company.last_check_status !== "ok" && (
                  <p className="mt-1.5 text-sm text-muted-foreground">{company.last_check_message}</p>
                )}
                {company.notes && <p className="mt-1.5 whitespace-pre-line text-sm text-muted-foreground">{company.notes}</p>}
              </div>
              {/* Only the person who added a company can change or remove it. */}
              <div className={user?.id === company.user_id ? "flex shrink-0 gap-1" : "hidden"}>
                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${company.name}`} onClick={() => open(company)}>
                  <Pencil />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Delete ${company.name}`} onClick={() => setDeleting(company)}>
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <CompanyFinder
        open={finding}
        onOpenChange={setFinding}
        companies={companies}
        onAddByLink={() => {
          setFinding(false);
          open("new");
        }}
      />

      <Dialog open={editing !== null} onOpenChange={(isOpen) => !isOpen && setEditing(null)}>
        <DialogContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <DialogHeader>
              <DialogTitle>{editing === "new" ? "Add company" : "Edit company"}</DialogTitle>
              <DialogDescription>Job Watcher reads the careers link. LinkedIn is kept as a shortcut and is never fetched.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="company-name">Name</Label>
              <Input id="company-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={120} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-careers">Careers page or job feed link</Label>
              <Input
                id="company-careers"
                type="url"
                placeholder="https://boards.greenhouse.io/company"
                value={form.careers_url}
                onChange={(e) => setForm({ ...form, careers_url: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">Works best with Greenhouse, Lever, Ashby, Workday, SmartRecruiters, Workable, Recruitee or an RSS feed.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-linkedin">LinkedIn company link</Label>
              <Input
                id="company-linkedin"
                type="url"
                placeholder="https://www.linkedin.com/company/…"
                value={form.linkedin_url}
                onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="company-notes">Notes (optional, visible to everyone)</Label>
              <Textarea id="company-notes" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={1000} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save company"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(isOpen) => !isOpen && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This also removes every offer found for this company, for everyone. It can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove.mutate(deleting.id)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
