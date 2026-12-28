// The only countries Job Watcher covers, and the place names a listing uses for each.
export const COUNTRIES = ["Argentina", "Spain"] as const;

export type Country = (typeof COUNTRIES)[number];

/** Countries are shown as their flag; the name stays available to screen readers. */
export const COUNTRY_FLAGS: Record<Country, string> = { Argentina: "🇦🇷", Spain: "🇪🇸" };

export function isCountry(value: string): value is Country {
  return (COUNTRIES as readonly string[]).includes(value);
}

type City = { city: string; names?: string[] };

// Cities shared with other countries (Córdoba, Valencia, Santa Fe, Guadalajara…) are left out on purpose.
export const COUNTRY_CITIES: Record<Country, City[]> = {
  Argentina: [
    { city: "Buenos Aires", names: ["Buenos Aires", "CABA"] },
    { city: "Rosario" },
    { city: "Mendoza" },
    { city: "La Plata" },
    { city: "Mar del Plata" },
    { city: "Tucumán" },
    { city: "Neuquén" },
    { city: "Bahía Blanca" },
    { city: "Bariloche" },
    { city: "Tandil" },
  ],
  Spain: [
    { city: "Madrid" },
    { city: "Barcelona" },
    { city: "Sevilla", names: ["Sevilla", "Seville"] },
    { city: "Málaga" },
    { city: "Bilbao" },
    { city: "Zaragoza" },
    { city: "Alicante" },
    { city: "Mallorca" },
    { city: "Vigo" },
    { city: "Gijón" },
    { city: "A Coruña" },
    { city: "Las Palmas" },
    { city: "Tenerife" },
    { city: "Murcia" },
    { city: "Valladolid" },
    { city: "Pamplona" },
    { city: "San Sebastián", names: ["San Sebastián", "Donostia"] },
  ],
};

/** Other names and regions that place a listing in the country without naming a city. */
const COUNTRY_REGIONS: Record<Country, string[]> = {
  Argentina: [],
  Spain: ["España", "Catalonia", "Cataluña", "Andalucía", "Canary Islands"],
};

const placesOf = (country: Country) => [country, ...COUNTRY_REGIONS[country], ...COUNTRY_CITIES[country].flatMap((entry) => entry.names ?? [entry.city])];

export const COUNTRY_PLACES: Record<Country, string[]> = { Argentina: placesOf("Argentina"), Spain: placesOf("Spain") };
