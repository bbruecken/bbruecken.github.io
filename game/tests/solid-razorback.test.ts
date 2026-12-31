import { razorback } from '../src/maps/places/razorback.ts';
import { brokenSuite, jumpSuite, solidSuite } from './map-suite.ts';

jumpSuite('razorback', razorback);
solidSuite('razorback', razorback);
brokenSuite('razorback', razorback);
