import { palmIsland } from '../src/maps/places/palm-island.ts';
import { trackSuite } from './map-suite.ts';

trackSuite('palm-island', palmIsland, { length: [2000, 2800], rise: [25, 45], steep: 1.45 });
