import assert from "node:assert/strict";
import test from "node:test";
import { decodeImageDataUrl, MAX_IMAGE_BYTES } from "./imageUpload.ts";
import { parseVehicleFeatures } from "./vehicleFeatures.ts";

const png = `data:image/png;base64,${Buffer.from("fake-png").toString("base64")}`;

test("decodeImageDataUrl accepts PNG/JPEG/WEBP only", () => {
  assert.equal(decodeImageDataUrl(png).ok, true);
  assert.equal(decodeImageDataUrl(`data:image/jpeg;base64,${Buffer.from("x").toString("base64")}`).ok, true);
  assert.equal(decodeImageDataUrl(`data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`).ok, false);
  assert.equal(decodeImageDataUrl(`data:application/pdf;base64,${Buffer.from("x").toString("base64")}`).ok, false);
  assert.equal(decodeImageDataUrl("not a data url").ok, false);
  assert.equal(decodeImageDataUrl(undefined).ok, false);
});

test("decodeImageDataUrl rejects images over 5MB", () => {
  const big = `data:image/png;base64,${Buffer.alloc(MAX_IMAGE_BYTES + 1).toString("base64")}`;
  assert.equal(decodeImageDataUrl(big).ok, false);
});

test("parseVehicleFeatures keeps known keys once, drops the rest", () => {
  assert.deepEqual(parseVehicleFeatures(["ac", "wifi", "ac", "jacuzzi", 5]), ["ac", "wifi"]);
  assert.deepEqual(parseVehicleFeatures([]), []);
  assert.equal(parseVehicleFeatures("ac"), null);
});
