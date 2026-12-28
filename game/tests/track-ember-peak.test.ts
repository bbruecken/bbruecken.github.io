import { emberPeak } from '../src/maps/places/ember-peak.ts';
import { trackSuite } from './map-suite.ts';

trackSuite('ember-peak', emberPeak, { length: [2000, 2800], rise: [90, 120], steep: 1.45 });
