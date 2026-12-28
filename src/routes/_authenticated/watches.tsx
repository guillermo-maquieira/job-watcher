import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { formatDistanceToNow } from "date-fns";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { PageError, PageHeader, PageNotFound } from "@/components/page-states";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { companiesQuery, watchesQuery, type Watch } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/watches")({
  head: () => ({
    meta: [
      { title: "Watches — Job Watcher" },
      { name: "description", content: "Saved searches: the location, roles and companies you want checked." },
      { property: "og:title", content: "Watches — Job Watcher" },
      { property: "og:description", content: "Saved searches: the location, roles and companies you want checked." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(watchesQuery), context.queryClient.ensureQueryData(companiesQuery)]),
  component: WatchesPage,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

const watchSchema = z.object({
  name: z.string().trim().max(80, "Name must be under 80 characters."),
  location: z.string().trim().max(200, "Location must be under 200 characters."),
  include_remote: z.boolean(),
  keywords: z.string().trim().max(200, "Keywords must be under 200 characters."),
  company_ids: z.array(z.uuid()).max(200),
});

type FormState = { name: string; location: string; include_remote: boolean; keywords: string; allCompanies: boolean; company_ids: string[] };
const EMPTY: FormState = { name: "", location: "", include_remote: false, keywords: "", allCompanies: true, company_ids: [] };

function describeWatch(watch: Pick<Watch, "location" | "include_remote" | "keywords">): string {
  const where = watch.location ? (watch.include_remote ? `${watch.location} or remote` : watch.location) : watch.include_remote ? "Remote only" : "Any location";
  return watch.keywords ? `${where} · ${watch.keywords}` : `${where} · any role`;
}

function WatchesPage() {
  const { data: watches } = useSuspenseQuery(watchesQuery);
  const { data: companies } = useSuspenseQuery(companiesQuery);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Watch | "new" | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [deleting, setDeleting] = useState<Watch | null>(null);

  function open(watch: Watch | "new") {
    setForm(
      watch === "new"
        ? EMPTY
        : {
            name: watch.name,
            location: watch.location,
            include_remote: watch.include_remote,
            keywords: watch.keywords,
            allCompanies: watch.company_ids.length === 0,
            company_ids: watch.company_ids,
          },
    );
    setEditing(watch);
  }

  const save = useMutation({
    mutationFn: async (input: { id: string | null; values: z.infer<typeof watchSchema> }) => {
      const row = { ...input.values, name: input.values.name || describeWatch(input.values) };
      const { error } = input.id ? await supabase.from("watches").update(row).eq("id", input.id) : await supabase.from("watches").insert(row);
      if (error) throw error;
    },
    onSuccess: async () => {
      setEditing(null);
      toast.success("Watch saved.");
      await queryClient.invalidateQueries({ queryKey: ["watches"] });
    },
    onError: () => toast.error("Couldn't save the watch. Try again."),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("watches").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => {
      setDeleting(null);
      toast.success("Watch deleted.");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["watches"] }), queryClient.invalidateQueries({ queryKey: ["jobs"] })]);
    },
    onError: () => toast.error("Couldn't delete the watch. Try again."),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const known = new Set(companies.map((company) => company.id));
    const parsed = watchSchema.safeParse({
      name: form.name,
      location: form.location,
      include_remote: form.include_remote,
      keywords: form.keywords,
      company_ids: form.allCompanies ? [] : form.company_ids.filter((id) => known.has(id)),
    });
    if (!parsed.success) return void toast.error(parsed.error.issues[0]?.message ?? "Check the form.");
    if (!form.allCompanies && parsed.data.company_ids.length === 0) return void toast.error("Pick at least one company, or watch all of them.");
    save.mutate({ id: editing && editing !== "new" ? editing.id : null, values: parsed.data });
  }

  const companyNames = new Map(companies.map((company) => [company.id, company.name]));

  return (
    <div>
      <PageHeader
        title="Watches"
        description="A watch is a saved search: where, which roles, and which companies."
        action={
          <Button onClick={() => open("new")}>
            <Plus /> New watch
          </Button>
        }
      />

      {watches.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center">
          <h2 className="font-display text-2xl text-foreground">No watches yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Create a watch with a location and, if you like, the roles you're after.</p>
          <Button className="mt-4" onClick={() => open("new")}>
            <Plus /> New watch
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {watches.map((watch) => {
            const names = watch.company_ids.map((id) => companyNames.get(id)).filter((name): name is string => Boolean(name));
            return (
              <li key={watch.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 p-4" data-testid="watch-row">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-foreground">{watch.name}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{describeWatch(watch)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {watch.company_ids.length === 0 ? "All companies" : names.length > 0 ? names.join(", ") : "No companies left in this watch"}
                  </p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    {watch.last_checked_at ? `Checked ${formatDistanceToNow(new Date(watch.last_checked_at), { addSuffix: true })}` : "Never checked"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${watch.name}`} onClick={() => open(watch)}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${watch.name}`} onClick={() => setDeleting(watch)}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {watches.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Ready to look?{" "}
          <Link to="/dashboard" className="font-medium text-primary underline-offset-4 hover:underline">
            Go to the dashboard and find jobs
          </Link>
          .
        </p>
      )}

      <Dialog open={editing !== null} onOpenChange={(isOpen) => !isOpen && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <DialogHeader>
              <DialogTitle>{editing === "new" ? "New watch" : "Edit watch"}</DialogTitle>
              <DialogDescription>Only offers matching these settings are saved when you find jobs.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="watch-location">Location</Label>
              <Input
                id="watch-location"
                placeholder="Buenos Aires, Argentina"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                maxLength={200}
              />
              <p className="text-xs text-muted-foreground">A city or a country. Separate alternatives with commas; an offer in any of them matches. Leave empty for anywhere.</p>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="watch-remote" checked={form.include_remote} onCheckedChange={(value) => setForm({ ...form, include_remote: value === true })} />
              <Label htmlFor="watch-remote">Include remote roles</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="watch-keywords">Role or keywords (optional)</Label>
              <Input
                id="watch-keywords"
                placeholder="designer, product manager"
                value={form.keywords}
                onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                maxLength={200}
              />
              <p className="text-xs text-muted-foreground">Separate with commas. An offer matches when its title contains any of them.</p>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-foreground">Companies</legend>
              <div className="flex items-center gap-2">
                <Checkbox id="watch-all" checked={form.allCompanies} onCheckedChange={(value) => setForm({ ...form, allCompanies: value === true })} />
                <Label htmlFor="watch-all">Watch all my companies</Label>
              </div>
              {!form.allCompanies &&
                (companies.length === 0 ? (
                  <p className="text-sm text-muted-foreground">You haven't added any companies yet.</p>
                ) : (
                  <div className="max-h-44 space-y-2 overflow-y-auto rounded-md border border-border p-3">
                    {companies.map((company) => (
                      <div key={company.id} className="flex items-center gap-2">
                        <Checkbox
                          id={`watch-company-${company.id}`}
                          checked={form.company_ids.includes(company.id)}
                          onCheckedChange={(value) =>
                            setForm({
                              ...form,
                              company_ids: value === true ? [...form.company_ids, company.id] : form.company_ids.filter((id) => id !== company.id),
                            })
                          }
                        />
                        <Label htmlFor={`watch-company-${company.id}`} className="font-normal">
                          {company.name}
                        </Label>
                      </div>
                    ))}
                  </div>
                ))}
            </fieldset>
            <div className="space-y-2">
              <Label htmlFor="watch-name">Name (optional)</Label>
              <Input id="watch-name" placeholder="Design roles in Buenos Aires" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Save watch"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(isOpen) => !isOpen && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this watch?</AlertDialogTitle>
            <AlertDialogDescription>Jobs already found stay on your dashboard.</AlertDialogDescription>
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
