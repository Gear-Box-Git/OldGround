/** A story half told, like the one in the design's picture of the Chronicle. The map screen is built against it, and so are tests. No player ever sees it. */
import type { Layer } from '../sim/types.ts';
import { CHRONICLE_VERSION, type Chronicle } from './types.ts';

const layer = (age: Layer['age'], ...kinds: Layer['buried'][number]['kind'][]): Layer => ({ age, buried: kinds.map(kind => ({ kind, broken: false, studied: false })) });

export function sampleChronicle(): Chronicle {
  return {
    version: CHRONICLE_VERSION, id: 'sample', begun: 0, played: 0, difficulty: 'fair',
    land: { seed: 7, map: 'two-rivers', places: ['oru', 'veyle', 'keth', 'tamsi', 'oru', 'veyle', 'keth', 'tamsi'] },
    nations: [
      { name: 'You', people: 'oru', stance: 'you', ideas: ['drill'] },
      { name: 'Hollin', people: 'oru', stance: 'ally', ideas: [] },
      { name: 'Vess', people: 'veyle', stance: 'rival', ideas: [] },
    ],
    towns: [
      { id: 1, nation: 0, capital: true, since: 1, name: 'Orumai', x: 855, z: 860, baseHeight: 8.5, age: 2, people: 70, layers: [layer(0, 'well', 'granary', 'shrine'), layer(1, 'barracks', 'kiln', 'market')], plots: ['house', 'house', 'granary', 'barracks'] },
      { id: 2, nation: 0, capital: false, since: 1, taken: { from: 2, match: 3 }, name: 'Tarn', x: 621, z: 860, baseHeight: 8.5, age: 1, people: 40, folk: 'veyle', layers: [layer(0, 'well', 'kiln')], plots: ['house', null, 'market'] },
      { id: 3, nation: 1, capital: true, since: 1, name: 'Hollin', x: 169, z: 164, baseHeight: 8.5, age: 1, people: 45, layers: [layer(0, 'granary')] },
      { id: 4, nation: 2, capital: true, since: 2, name: 'Vess', x: 403, z: 164, baseHeight: 8.5, age: 2, people: 60, layers: [layer(0, 'well', 'kiln'), layer(1, 'market')] },
    ],
    roads: [{ a: 2, b: 1, way: 'road', lanes: 2 }],
    ruins: [
      { id: 5, name: 'Sedgemoor', x: 391, z: 860, baseHeight: 8.5, layers: [layer(0, 'well', 'granary', 'kiln')], was: 0, fell: 2 },
      { id: 6, name: 'Luthen', x: 859, z: 523, baseHeight: 8.5, layers: [layer(0, 'shrine'), layer(1, 'barracks')], was: null, fell: null },
    ],
    veterans: [{ kind: 'spears', name: 'First Orumai Spears', rank: 3, record: { fights: 14, felled: 210, since: 0 }, gear: 2, since: 1 }],
    chapters: [1, 2, 3, 4].map(match => ({ match, title: ['The first town', 'War on the river', 'The road to Tarn', 'A quiet harvest'][match - 1], against: [2], won: match !== 2, how: 'conquest', ticks: 24000, age: 2, lines: [['You founded Orumai.', 'Sedgemoor fell and was left empty.', 'You took Tarn from Vess.', 'Hollin became your ally.'][match - 1]] })),
    marches: [
      { id: 'ruin', title: 'The ruin by the river', text: 'Two of your old gifts are still buried there.', x: 391, z: 860, against: [2] },
      { id: 'vess', title: 'The walls of Vess', text: 'Take it, and nobody is left to trouble your roads.', x: 403, z: 164, against: [2] },
    ],
    nextId: 7,
  };
}
