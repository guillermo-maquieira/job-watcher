// The only countries Job Watcher covers, and the place names a listing uses for each.
export const COUNTRIES = ["Argentina", "Spain"] as const;

export type Country = (typeof COUNTRIES)[number];

export function isCountry(value: string): value is Country {
  return (COUNTRIES as readonly string[]).includes(value);
}

// Cities shared with other countries (Córdoba, Valencia, Santa Fe, Guadalajara…) are left out on purpose.
export const COUNTRY_PLACES: Record<Country, string[]> = {
  Argentina: ["Argentina", "Buenos Aires", "CABA", "Rosario", "Mendoza", "La Plata", "Mar del Plata", "Tucumán", "Neuquén", "Bahía Blanca", "Bariloche", "Tandil"],
  Spain: [
    "Spain", "España", "Madrid", "Barcelona", "Sevilla", "Seville", "Málaga", "Bilbao", "Zaragoza", "Alicante", "Mallorca", "Vigo", "Gijón",
    "A Coruña", "Las Palmas", "Tenerife", "Murcia", "Valladolid", "Pamplona", "Donostia", "San Sebastián", "Catalonia", "Cataluña", "Andalucía", "Canary Islands",
  ],
};
