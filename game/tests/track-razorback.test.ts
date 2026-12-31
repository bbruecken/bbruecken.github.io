import { razorback } from '../src/maps/places/razorback.ts';
import { trackSuite } from './map-suite.ts';

trackSuite('razorback', razorback, { length: [1500, 2000], rise: [150, 190], steep: 1.45 });
