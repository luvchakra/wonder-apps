import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Phones crop a site's icon to a circle on white. Any transparency at its edges shows there as white bars.
for (const [file, size] of [["icon.png", 512], ["apple-icon.png", 180]] as const) {
  test(`${file} is a full square with no transparency`, () => {
    const png = readFileSync(`src/app/${file}`);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
    assert.equal(png[25], 2, "expected plain RGB, without an alpha channel");
  });
}
