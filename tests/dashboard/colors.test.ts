import assert from "node:assert/strict";
import { test } from "node:test";
import { APP_COLORS } from "../../src/lib/dashboard/colors";
import { APPS } from "../../src/lib/marketing/schema";

type V = [number, number, number];
const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as V;
const mul = (m: V[], v: V) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as V;
/** How red-blind and green-blind people see it (Machado et al., 2009). */
const EYES: Record<string, V[]> = {
  "full colour": [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  "red-blind": [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  "green-blind": [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
};
const oklab = (v: V) => {
  const lms = mul([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], v.map((c) => Math.min(1, Math.max(0, c))) as V).map(Math.cbrt) as V;
  return mul([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], lms);
};

test("no two apps have colours that can be mistaken for each other, and all show on the dark cards", () => {
  const apps = Object.entries(APP_COLORS).filter(([slug]) => slug !== "wonderapps");
  assert.equal(apps.length, 6);
  for (const [eye, m] of Object.entries(EYES))
    for (const [a, x] of apps)
      for (const [b, y] of apps) {
        if (a >= b) continue;
        const [p, q] = [oklab(mul(m, linear(x))), oklab(mul(m, linear(y)))];
        const d = 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        assert.ok(d >= (eye === "full colour" ? 22 : 11.9), `${a} and ${b}, ${eye}: ${d.toFixed(1)}`);
      }
  const light = (hex: string) => mul([[0.2126, 0.7152, 0.0722], [0, 0, 0], [0, 0, 0]], linear(hex))[0] + 0.05;
  for (const [a, x] of apps) assert.ok(light(x) / light("#1a1a19") >= 3, a);
  const slug = (id: string) => (id === "wonderworks" ? "wonderjobs" : id);
  for (const a of APPS) assert.equal(a.color, APP_COLORS[slug(a.id)], a.name);
});
