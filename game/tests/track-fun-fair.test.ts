import { funFair } from '../src/maps/places/fun-fair.ts';
import { trackSuite } from './map-suite.ts';

trackSuite('fun-fair', funFair, { length: [2000, 2800], rise: [10, 25], steep: 1.45 });
