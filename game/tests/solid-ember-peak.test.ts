import { emberPeak } from '../src/maps/places/ember-peak.ts';
import { brokenSuite, jumpSuite, solidSuite } from './map-suite.ts';

jumpSuite('ember-peak', emberPeak);
solidSuite('ember-peak', emberPeak);
brokenSuite('ember-peak', emberPeak);
