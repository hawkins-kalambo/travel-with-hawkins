import { placeByCode } from "@/lib/visitorPlaces";

// The places shown with a picture on the tours page. Each picture is our own
// drawing (public/scene/places/<code>.svg); names and towns come from the
// shared list of visitor places, so a request says the same as a listed trip.

const SHOWN: { code: string; short: string; about: string }[] = [
  { code: "cape-maclear", short: "Cape Maclear", about: "Clear water and small islands" },
  { code: "liwonde-np", short: "Liwonde", about: "Elephants and hippos on the Shire River" },
  { code: "mulanje-mountain", short: "Mulanje", about: "The highest mountain in Malawi" },
  { code: "nkhata-bay", short: "Nkhata Bay", about: "A green bay on the northern lake" },
  { code: "zomba-plateau", short: "Zomba Plateau", about: "Cool forest and wide views" },
  { code: "majete", short: "Majete", about: "Lions, elephants and rhinos" },
  { code: "nyika-np", short: "Nyika", about: "High grassland with zebra and antelope" },
  { code: "senga-bay", short: "Senga Bay", about: "A lake beach near Salima" },
];

export type TourPlace = { code: string; name: string; short: string; about: string; near: string; picture: string };

export const TOUR_PLACES: TourPlace[] = SHOWN.flatMap(({ code, short, about }) => {
  const place = placeByCode(code);
  return place ? [{ code, short, about, name: place.label.replace(/ \(.*\)$/, ""), near: place.nearTown ?? "", picture: `/scene/places/${code}.svg` }] : [];
});

/** The place a traveller means, when it is one we have a picture of. */
export function tourPlaceFor(destination: string): TourPlace | null {
  const wanted = destination.trim().toLowerCase();
  if (wanted.length < 4) return null;
  return TOUR_PLACES.find((place) => wanted.includes(place.short.toLowerCase()) || place.name.toLowerCase() === wanted) ?? null;
}
