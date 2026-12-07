export const MALAWI_DISTRICTS = [
  "Balaka",
  "Blantyre",
  "Chikwawa",
  "Chiradzulu",
  "Chitipa",
  "Dedza",
  "Dowa",
  "Karonga",
  "Kasungu",
  "Likoma",
  "Lilongwe",
  "Machinga",
  "Mangochi",
  "Mchinji",
  "Mulanje",
  "Mwanza",
  "Mzimba",
  "Neno",
  "Nkhata Bay",
  "Nkhotakota",
  "Nsanje",
  "Ntcheu",
  "Ntchisi",
  "Phalombe",
  "Rumphi",
  "Salima",
  "Thyolo",
  "Zomba",
] as const;

// Cities that aren't also a district name. Lilongwe, Blantyre and Zomba are
// both, so they're already above; Mzuzu City sits inside Mzimba district.
export const MALAWI_CITIES_NOT_DISTRICTS = ["Mzuzu City"] as const;

// Every town or city you can book from or to (everything but universities):
// the 28 districts plus Mzuzu City, in alphabetical order. Use this, not
// MALAWI_DISTRICTS, for booking pickers, route and pickup-point validation.
export const MALAWI_TOWNS: readonly string[] = [...MALAWI_DISTRICTS, ...MALAWI_CITIES_NOT_DISTRICTS].sort((a, b) => a.localeCompare(b));

export const MALAWI_PUBLIC_UNIVERSITIES = [
  "Kamuzu University of Health Sciences (KUHeS)",
  "Lilongwe University of Agriculture and Natural Resources (LUANAR)",
  "Malawi University of Business and Applied Sciences (MUBAS)",
  "Malawi University of Science and Technology (MUST)",
  "Mzuzu University (MZUNI)",
  "University of Malawi (UNIMA)",
] as const;
