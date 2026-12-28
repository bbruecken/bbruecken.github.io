import { lostTemple } from '../src/maps/places/lost-temple.ts';
import { brokenSuite, jumpSuite, solidSuite } from './map-suite.ts';

jumpSuite('lost-temple', lostTemple);
solidSuite('lost-temple', lostTemple);
brokenSuite('lost-temple', lostTemple);
