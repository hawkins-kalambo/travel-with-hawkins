/** What the ambassador is inviting people to. */
export type Theme = "any" | "home" | "campus";

export const THEMES: { value: Theme; label: string; poster: [string, string] }[] = [
  { value: "any", label: "Any trip", poster: ["Travelling?", "Book your bus here"] },
  { value: "home", label: "Going home", poster: ["Going home?", "Book your bus here"] },
  { value: "campus", label: "To campus", poster: ["Back to campus?", "Book your bus here"] },
];

const OPENING: Record<Theme, string> = {
  any: "Travelling by bus in Malawi?",
  home: "Going home from campus?",
  campus: "Going back to campus?",
};

export function messageFor(theme: Theme, link: string, code: string): string {
  return `${OPENING[theme]} See the trips and prices, and book your seat on your phone with Travel with Hawkins:\n${link}\n\nMy code is ${code}.`;
}

export function tripMessage(from: string, to: string, link: string, code: string): string {
  return `Travelling between ${from} and ${to}? See the price and book your seat on your phone with Travel with Hawkins:\n${link}\n\nMy code is ${code}.`;
}
