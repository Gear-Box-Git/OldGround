/** How goods travel to the capital. `roads.ts` runs them all: a lane takes one cart, train or ship at a time. */
import type { RoadWay } from '../types.ts';
import { BALANCE } from './balance.ts';

export interface WayData {
  name: string;
  /** Goods in one cart, metres a second, and seconds between two on one lane. */
  load: number; speed: number; headway: number;
  maxLanes: number;
}

const R = BALANCE.roads;
export const WAYS: Record<RoadWay, WayData> = {
  road: { name: 'Road', load: R.cartLoad, speed: R.cartSpeed, headway: R.headway, maxLanes: R.maxLanes },
  /** Between two docks. It needs no lanes and no soldier on foot can cut it, but a blockade stops it dead. */
  sea: { name: 'Sea road', load: 50, speed: 7, headway: 12, maxLanes: 1 },
  /** From the Engine Age, laid over a road that is there already. */
  rail: { name: 'Railway', load: 80, speed: 14, headway: 12, maxLanes: 2 },
};
