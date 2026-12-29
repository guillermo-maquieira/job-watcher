import { flagOf } from "@/lib/countries";

/** A country shown as its flag; the name is kept for screen readers and as a tooltip. */
export function CountryFlag({ country, className }: { country: string | null; className?: string }) {
  const flag = country ? flagOf(country) : null;
  if (!country || !flag) return null;
  return (
    <span role="img" aria-label={country} title={country} className={className}>
      {flag}
    </span>
  );
}
