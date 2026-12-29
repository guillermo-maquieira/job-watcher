// The countries Job Watcher covers (Latin America and Spain) and the place names a listing uses for each.
export const LATAM_COUNTRIES = [
  "Argentina", "Bolivia", "Brazil", "Chile", "Colombia", "Costa Rica", "Cuba", "Dominican Republic", "Ecuador", "El Salvador",
  "Guatemala", "Honduras", "Mexico", "Nicaragua", "Panama", "Paraguay", "Peru", "Puerto Rico", "Uruguay", "Venezuela",
] as const;
export const COUNTRIES = [...LATAM_COUNTRIES, "Spain"] as const;

export type Country = (typeof COUNTRIES)[number];

/** Region pick; also stored on offers open to the whole region without naming a country ("Remote - LATAM"). */
export const LATAM = "LATAM";
/** Every stored place that belongs to the LATAM pick. */
export const LATAM_PLACES: string[] = [...LATAM_COUNTRIES, LATAM];

/** Countries are shown as their flag; the name stays available to screen readers. */
export const COUNTRY_FLAGS: Record<Country | typeof LATAM, string> = {
  LATAM: "🌎",
  Argentina: "🇦🇷",
  Bolivia: "🇧🇴",
  Brazil: "🇧🇷",
  Chile: "🇨🇱",
  Colombia: "🇨🇴",
  "Costa Rica": "🇨🇷",
  Cuba: "🇨🇺",
  "Dominican Republic": "🇩🇴",
  Ecuador: "🇪🇨",
  "El Salvador": "🇸🇻",
  Guatemala: "🇬🇹",
  Honduras: "🇭🇳",
  Mexico: "🇲🇽",
  Nicaragua: "🇳🇮",
  Panama: "🇵🇦",
  Paraguay: "🇵🇾",
  Peru: "🇵🇪",
  "Puerto Rico": "🇵🇷",
  Uruguay: "🇺🇾",
  Venezuela: "🇻🇪",
  Spain: "🇪🇸",
};

export function isCountry(value: string): value is Country {
  return (COUNTRIES as readonly string[]).includes(value);
}

/** The flag of a stored place, or null for one that is not covered. */
export function flagOf(place: string): string | null {
  return isCountry(place) || place === LATAM ? COUNTRY_FLAGS[place] : null;
}

/** Keep all places, but show the selected country's flag first without changing stored data. */
export function countriesForDisplay(countries: readonly string[], selectedCountry?: string): string[] {
  if (!selectedCountry || !countries.includes(selectedCountry)) return [...countries];
  return [selectedCountry, ...countries.filter((country) => country !== selectedCountry)];
}

/** Other spellings of a country's own name. */
export const COUNTRY_ALIASES: Partial<Record<Country, string[]>> = {
  Brazil: ["Brasil"],
  "Dominican Republic": ["República Dominicana"],
  Spain: ["España"],
};

/** Regions that place a listing in the country without naming a city. */
export const COUNTRY_REGIONS: Partial<Record<Country, string[]>> = {
  Mexico: ["Jalisco", "Nuevo León"],
  Spain: ["Catalonia", "Cataluña", "Andalucía", "Canary Islands"],
};

/** `shared`: the name also exists elsewhere, so it only counts when the listing names the country too. */
export type City = { city: string; names?: string[]; shared?: true };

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
    { city: "Córdoba", shared: true },
    { city: "Santa Fe", shared: true },
    { city: "Salta", shared: true },
  ],
  Bolivia: [{ city: "Cochabamba" }, { city: "La Paz", shared: true }, { city: "Santa Cruz", shared: true }],
  Brazil: [
    { city: "São Paulo" },
    { city: "Rio de Janeiro" },
    { city: "Belo Horizonte" },
    { city: "Curitiba" },
    { city: "Porto Alegre" },
    { city: "Florianópolis" },
    { city: "Brasília" },
    { city: "Recife" },
    { city: "Fortaleza" },
    { city: "Campinas" },
    { city: "Goiânia" },
    { city: "Barueri" },
    { city: "Osasco" },
    { city: "Joinville" },
    { city: "Manaus" },
    { city: "Ribeirão Preto" },
    { city: "Uberlândia" },
    { city: "Salvador", shared: true },
    { city: "Belém", shared: true },
    { city: "Vitória", shared: true },
    { city: "São Bernardo do Campo", shared: true },
    { city: "Blumenau", shared: true },
    { city: "Jundiaí", shared: true },
    { city: "Londrina", shared: true },
    { city: "Santos", shared: true },
    { city: "São Carlos", shared: true },
    { city: "Botucatu", shared: true },
    { city: "Rondonópolis", shared: true },
    { city: "Sorocaba", shared: true },
    { city: "Bebedouro", shared: true },
    { city: "Itumbiara", shared: true },
    { city: "São Caetano do Sul", shared: true },
    { city: "Passo Fundo", shared: true },
  ],
  Chile: [
    { city: "Santiago", names: ["Santiago", "Santiago de Chile", "Región Metropolitana"] },
    { city: "Viña del Mar" },
    { city: "Antofagasta" },
    { city: "Valparaíso", shared: true },
    { city: "Concepción", shared: true },
    { city: "Copiapó", shared: true },
    { city: "Rancagua", shared: true },
    { city: "Temuco", shared: true },
    { city: "Machalí", shared: true },
  ],
  Colombia: [
    { city: "Bogotá" },
    { city: "Medellín" },
    { city: "Barranquilla" },
    { city: "Bucaramanga" },
    { city: "Manizales" },
    { city: "Pereira", shared: true },
    { city: "Cali", shared: true },
    { city: "Cartagena", shared: true },
    { city: "Dosquebradas", shared: true },
    { city: "Palmira", shared: true },
  ],
  "Costa Rica": [{ city: "Heredia" }, { city: "Alajuela" }, { city: "Escazú" }, { city: "San José", shared: true }, { city: "Cartago", shared: true }, { city: "Grecia", shared: true }],
  Cuba: [{ city: "La Habana", names: ["La Habana", "Havana"], shared: true }],
  "Dominican Republic": [{ city: "Santo Domingo" }, { city: "Punta Cana" }, { city: "Santiago de los Caballeros", names: ["Santiago de los Caballeros", "Santiago"], shared: true }],
  Ecuador: [{ city: "Quito" }, { city: "Guayaquil" }, { city: "Cuenca", shared: true }],
  "El Salvador": [{ city: "San Salvador" }],
  Guatemala: [{ city: "Ciudad de Guatemala", names: ["Guatemala City", "Ciudad de Guatemala", "Guatemala, Guatemala"] }],
  Honduras: [{ city: "Tegucigalpa" }, { city: "San Pedro Sula" }],
  Mexico: [
    { city: "Ciudad de México", names: ["Mexico City", "Ciudad de México", "CDMX", "México DF", "México D.F.", "Distrito Federal, DIF"] },
    { city: "Guadalajara" },
    { city: "Monterrey" },
    { city: "Querétaro", names: ["Santiago de Querétaro", "Querétaro"] },
    { city: "Tijuana" },
    { city: "Cancún" },
    { city: "Ciudad Juárez", names: ["Ciudad Juárez", "Juárez, Chih"] },
    { city: "Hermosillo" },
    { city: "Mexicali" },
    { city: "San Luis Potosí" },
    { city: "Aguascalientes" },
    { city: "Saltillo" },
    { city: "Chihuahua" },
    { city: "Puebla" },
    { city: "Toluca" },
    { city: "León", shared: true },
    { city: "Mérida", shared: true },
    { city: "Reynosa", shared: true },
    { city: "Durango", shared: true },
    { city: "Celaya", shared: true },
    { city: "Naucalpan", shared: true },
    { city: "Morelia", shared: true },
    { city: "Nuevo Laredo", shared: true },
    { city: "Mazatlán", shared: true },
    { city: "Los Cabos", shared: true },
    { city: "Pachuca", shared: true },
  ],
  Nicaragua: [{ city: "Managua" }],
  Panama: [{ city: "Ciudad de Panamá", names: ["Panama City", "Ciudad de Panamá"] }],
  Paraguay: [{ city: "Asunción" }],
  Peru: [{ city: "Lima" }, { city: "Arequipa" }, { city: "Cusco" }, { city: "Callao" }, { city: "Trujillo", shared: true }],
  "Puerto Rico": [{ city: "Guaynabo" }, { city: "San Juan", shared: true }],
  Uruguay: [{ city: "Montevideo" }, { city: "Punta del Este" }],
  Venezuela: [{ city: "Caracas" }, { city: "Maracaibo" }, { city: "Valencia", shared: true }],
  Spain: [
    { city: "Madrid" },
    { city: "Barcelona" },
    { city: "Sevilla", names: ["Sevilla", "Seville"] },
    { city: "Málaga" },
    { city: "Bilbao" },
    { city: "Zaragoza" },
    { city: "Alicante" },
    { city: "Mallorca", names: ["Mallorca", "Palma, IB"] },
    { city: "Vigo" },
    { city: "Gijón" },
    { city: "A Coruña", names: ["A Coruña", "La Coruña"] },
    { city: "Las Palmas" },
    { city: "Tenerife" },
    { city: "Murcia" },
    { city: "Valladolid" },
    { city: "Pamplona" },
    { city: "San Sebastián", names: ["San Sebastián", "Donostia"] },
    { city: "Santiago de Compostela" },
    { city: "Valencia", shared: true },
    { city: "Córdoba", shared: true },
    { city: "Granada", shared: true },
    { city: "Tarragona", shared: true },
    { city: "Alcobendas", shared: true },
    { city: "Zamudio", shared: true },
  ],
};

/** Whether a city pick belongs to a country: an offer open in two countries lists the cities of both. */
export function cityIsIn(city: string, country: string): boolean {
  return isCountry(country) && COUNTRY_CITIES[country].some((entry) => entry.city === city);
}
