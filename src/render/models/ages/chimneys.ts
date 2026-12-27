/** Where the chimneys of the later ages end, so that smoke rises from them. Keep it in step with engine.ts, flight.ts and signal.ts. */
import { plotPosition } from '../../../sim/geometry.ts';
import type { Age, BuildingKind, Town } from '../../../sim/types.ts';

/** Across, up and forward of the middle of the building, and how big the puffs are. */
type Mouth = readonly [number, number, number, number];

const HALL: Partial<Record<Age, readonly Mouth[]>> = { 4: [[-8.1, 20.8, -1.8, 1.15], [-8.1, 18.3, 1.4, 1.05]] };
const PLOT: Partial<Record<Age, Partial<Record<BuildingKind, readonly Mouth[]>>>> = {
  4: { kiln: [[-2.6, 10, -2.6, 0.8]], workshop: [[3, 10.5, -3, 0.75]], factory: [[-3, 14, -3.1, 0.95], [0.4, 12.5, -3.1, 0.9]] },
  5: { kiln: [[-3.4, 11.5, -1.8, 0.75], [-3.4, 10.1, 0.6, 0.7]], factory: [[-3.6, 13.5, -3.4, 0.9]] },
  6: { factory: [[3.4, 11.4, -3, 0.7]] },
};

/** Mouths of all chimneys of a town, from its middle and its ground: x, height, z and size. */
export function chimneys(t: Town): Mouth[] {
  const out: Mouth[] = [...(HALL[t.age] ?? [])], kinds = PLOT[t.age];
  if (kinds) t.plots.forEach((p, i) => {
    const mouths = p && p.progress >= 1 ? kinds[p.kind] : undefined;
    if (!mouths) return;
    const at = plotPosition(t, i), x = at.x - t.x, z = at.z - t.z, turn = Math.atan2(x, z) + Math.PI, s = Math.sin(turn), c = Math.cos(turn);
    for (const [mx, my, mz, size] of mouths) out.push([x + mx * c + mz * s, my, z - mx * s + mz * c, size]);
  });
  return out;
}
