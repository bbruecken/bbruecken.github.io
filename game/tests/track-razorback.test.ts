import { razorback } from '../src/maps/places/razorback.ts';
import { trackSuite } from './map-suite.ts';

trackSuite('razorback', razorback, { length: [2000, 2800], rise: [10, 25], steep: 1.45 });
