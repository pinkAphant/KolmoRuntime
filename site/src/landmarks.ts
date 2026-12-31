import { randomStream, stopFor } from "./route.ts";
import { roadX, surfaceAt } from "./island.ts";
import { type Point } from "./wildy.ts";

export type Resource = { kind: "Pine" | "Boulder"; at: Point; scale: number };
export const cabins: Point[] = [[-16, -0.61, 12], [16, 0.48, 74], [-16, 1.12, 48]];
export const forest: Resource[] = [
    { at: surfaceAt(11, 14), kind: "Pine", scale: 1.05 },
    { at: surfaceAt(11, 11), kind: "Boulder", scale: 0.8 },
];
const random = randomStream(73, 41);
for (let n = 0; n < 540; n++) {
    const x = random() * 204 - 102, z = random() * 202 - 96;
    if (Math.abs(x - roadX(z)) < 9 || (Math.abs(x) < 13 && z > -25 && z < 72)) continue;
    if (cabins.some(([a, , b]) => Math.hypot(x - a, z - b) < 7)) continue;
    const at = surfaceAt(x, z);
    if (at[1] > -2.7) forest.push({ at, scale: 0.55 + random() * 0.96, kind: random() < 0.21 ? "Boulder" : "Pine" });
}

export function stopCabin(row: number): Point {
    const { x, y, z, side } = stopFor(row);
    return [x + side * 14, y + 0.12, z];
}
