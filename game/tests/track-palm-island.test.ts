import { palmIsland } from '../src/maps/places/palm-island.ts';
import { trackSuite } from './map-suite.ts';

// The steepest is the cliff below the lighthouse, 45 m from the lane.
trackSuite('palm-island', palmIsland, { length: [2000, 2800], rise: [25, 45], steep: 1.6 });
