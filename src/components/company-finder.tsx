import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { suggestCompanies } from "@/lib/companies.functions";
import { COUNTRIES } from "@/lib/countries";
import { normalizeJobUrl, normalizeText } from "@/lib/job-matching";
import type { Company } from "@/lib/queries";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companies: Company[];
  onAddByLink: () => void;
};

const urlKey = (url: string) => normalizeJobUrl(url).toLowerCase();

export function CompanyFinder({ open, onOpenChange, companies, onAddByLink }: Props) {
  const queryClient = useQueryClient();
  const suggest = useServerFn(suggestCompanies);
  const [country, setCountry] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const knownUrls = new Set(companies.flatMap((company) => (company.careers_url ? [urlKey(company.careers_url)] : [])));
  const knownNames = new Set(companies.map((company) => normalizeText(company.name)));

  const search = useMutation({
    mutationFn: (value: string) => suggest({ data: { country: value } }),
    onSuccess: (result) => {
      // Start with every company that isn't already on the list ticked.
      setSelected(
        new Set(
          result.suggestions
            .filter((item) => !knownUrls.has(urlKey(item.careersUrl)) && !knownNames.has(normalizeText(item.name)))
            .map((item) => item.careersUrl),
        ),
      );
    },
    onError: () => toast.error("Couldn't look for companies. Try again."),
  });

  const add = useMutation({
    mutationFn: async (rows: { name: string; careers_url: string }[]) => {
      const { error } = await supabase.from("companies").insert(rows);
      if (error) throw error;
      return rows.length;
    },
    onSuccess: async (count) => {
      toast.success(count === 1 ? "1 company added." : `${count} companies added.`);
      setSelected(new Set());
      onOpenChange(false);
      await queryClient.invalidateQueries({ queryKey: ["companies"] });
    },
    onError: () => toast.error("Couldn't add the companies. Try again."),
  });

  const result = search.data;
  const suggestions = result?.suggestions ?? [];
  const isKnown = (item: (typeof suggestions)[number]) => knownUrls.has(urlKey(item.careersUrl)) || knownNames.has(normalizeText(item.name));
  const chosen = suggestions.filter((item) => selected.has(item.careersUrl) && !isKnown(item));

  function toggle(url: string, checked: boolean) {
    const next = new Set(selected);
    if (checked) next.add(url);
    else next.delete(url);
    setSelected(next);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Find companies</DialogTitle>
          <DialogDescription>
            Pick a country. Job Watcher looks for companies hiring there and keeps only the ones whose job board it could read just now.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="finder-country">Country</Label>
            <Select value={country} onValueChange={setCountry} disabled={search.isPending}>
              <SelectTrigger id="finder-country" className="w-full">
                <SelectValue placeholder="Choose a country" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {COUNTRIES.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => search.mutate(country)} disabled={!country || search.isPending}>
            <Search /> {search.isPending ? "Looking…" : "Find companies"}
          </Button>
        </div>

        {search.isPending && (
          <div className="space-y-3" role="status">
            <p className="text-sm text-muted-foreground">Looking for companies hiring in {country} and reading their job boards. This takes about a minute.</p>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        )}

        {!search.isPending && result?.error && <p className="rounded-md border border-border bg-muted p-3 text-sm text-foreground">{result.error}</p>}

        {!search.isPending && result && !result.error && suggestions.length === 0 && (
          <p className="rounded-md border border-border bg-muted p-3 text-sm text-foreground">
            No company with a readable job board and openings in {result.country} turned up this time. Try again, or add one by link.
          </p>
        )}

        {!search.isPending && suggestions.length > 0 && result && (
          <div className="min-w-0 space-y-2">
            <p className="text-sm text-muted-foreground">
              {suggestions.length} companies with openings in {result.country} right now, out of {result.checked} job boards checked.
            </p>
            <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {suggestions.map((item) => {
                const known = isKnown(item);
                const id = `suggestion-${item.careersUrl}`;
                return (
                  <li key={item.careersUrl} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 p-3" data-testid="suggestion-row">
                    <Checkbox
                      id={id}
                      className="mt-1"
                      checked={known || selected.has(item.careersUrl)}
                      disabled={known}
                      onCheckedChange={(value) => toggle(item.careersUrl, value === true)}
                    />
                    <div className="min-w-0">
                      <label htmlFor={id} className="block truncate text-sm font-semibold text-foreground">
                        {item.name}
                      </label>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{item.source}</span> · {item.inCountry} {item.inCountry === 1 ? "opening" : "openings"} in {result.country}
                        {known && " · already on your list"}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.sampleTitles.join(" · ")}</p>
                    </div>
                    <a
                      href={item.careersUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${item.name} job board`}
                      className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs text-primary underline-offset-4 hover:underline"
                    >
                      Job board <ExternalLink className="size-3" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="ghost" onClick={onAddByLink}>
            Add one by link instead
          </Button>
          <Button
            type="button"
            disabled={chosen.length === 0 || add.isPending}
            onClick={() => add.mutate(chosen.map((item) => ({ name: item.name.slice(0, 120), careers_url: item.careersUrl })))}
          >
            {add.isPending ? "Adding…" : chosen.length > 0 ? `Add ${chosen.length} ${chosen.length === 1 ? "company" : "companies"}` : "Add companies"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
