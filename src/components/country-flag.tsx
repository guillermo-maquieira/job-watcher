import { COUNTRY_FLAGS, isCountry } from "@/lib/countries";

/** A country shown as its flag; the name is kept for screen readers and as a tooltip. */
export function CountryFlag({ country, className }: { country: string | null; className?: string }) {
  if (!country || !isCountry(country)) return null;
  return (
    <span role="img" aria-label={country} title={country} className={className}>
      {COUNTRY_FLAGS[country]}
    </span>
  );
}
