import assert from "node:assert/strict";
import test from "node:test";
import { operatorsLine, routeCardsFromRows, routePhoto } from "./routeCards.ts";

const mzuni = { name: "Mzuzu University (MZUNI)", short_code: "MZUNI", status: "active" };

test("routeCardsFromRows groups operators on the same towns and keeps the lowest fare", () => {
  const cards = routeCardsFromRows([
    { origin_district: "Lilongwe", destination_district: "Blantyre", direction: "general", fare: 18000, status: "active", operator: { display_name: "Sososo", status: "active" }, popular_order: 2 },
    { origin_district: "Lilongwe", destination_district: "Blantyre", direction: "general", fare: 15000, status: "active", operator: { display_name: "AXA", status: "active" }, popular_order: null },
    { origin_district: "Lilongwe", direction: "to_university", university: mzuni, fare: 70000, status: "active", operator: { display_name: "Travel With Hawkins", status: "active" }, popular_order: 1 },
  ]);
  assert.equal(cards.length, 2);
  assert.deepEqual(
    cards.map((card) => [card.fromLabel, card.toLabel]),
    [["Lilongwe", "MZUNI"], ["Lilongwe", "Blantyre"]],
    "sorted by popular order"
  );
  const llBt = cards[1];
  assert.equal(llBt.fare, 15000);
  assert.deepEqual(llBt.operators, ["Sososo", "AXA"]);
  assert.equal(cards[0].to, "Mzuzu University (MZUNI)", "keeps the full name for booking");
  assert.equal(cards[0].campus, true);
});

test("routeCardsFromRows skips inactive routes, paused operators and inactive universities", () => {
  const cards = routeCardsFromRows([
    { origin_district: "Zomba", destination_district: "Blantyre", direction: "general", fare: 5000, status: "inactive" },
    { origin_district: "Zomba", destination_district: "Mangochi", direction: "general", fare: 5000, status: "active", operator: { display_name: "X", status: "paused" } },
    { origin_district: "Zomba", direction: "to_university", university: { ...mzuni, status: "inactive" }, fare: 5000, status: "active" },
    { origin_district: "Zomba", direction: "from_university", university: mzuni, fare: 0, status: "active" },
  ]);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].fromLabel, "MZUNI", "going home starts at the university");
  assert.equal(cards[0].fare, null, "an unpriced route has no fare");
});

test("popularOnly keeps only routes marked popular", () => {
  const cards = routeCardsFromRows(
    [
      { origin_district: "Lilongwe", destination_district: "Salima", direction: "general", fare: 9000, status: "active", is_popular: true },
      { origin_district: "Lilongwe", destination_district: "Dedza", direction: "general", fare: 6000, status: "active", is_popular: false },
    ],
    { popularOnly: true }
  );
  assert.deepEqual(cards.map((card) => card.to), ["Salima"]);
});

test("operatorsLine and routePhoto", () => {
  assert.equal(operatorsLine([]), "Bookable online");
  assert.equal(operatorsLine(["A", "B"]), "A & B");
  assert.equal(operatorsLine(["A", "B", "C"]), "3 bus companies");
  assert.equal(routePhoto({ from: "Lilongwe", to: "Mzuzu University (MZUNI)" }), "/images/routes/mzuzu-lilongwe.jpg");
  assert.equal(routePhoto({ from: "Lilongwe", to: "Blantyre" }), null);
});
