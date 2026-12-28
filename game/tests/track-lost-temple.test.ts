import { lostTemple } from '../src/maps/places/lost-temple.ts';
import { trackSuite } from './map-suite.ts';

trackSuite('lost-temple', lostTemple, { length: [2000, 2800], rise: [30, 50], steep: 1.45 });
