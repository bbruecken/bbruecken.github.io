import { missouri } from '../src/maps/places/missouri.ts';
import { trackSuite } from './map-suite.ts';

trackSuite('missouri', missouri, { length: [2000, 2800], rise: [10, 25], steep: 1.45 });
