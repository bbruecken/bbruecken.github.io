import { copperPit } from '../src/maps/places/copper-pit.ts';
import { brokenSuite, jumpSuite, solidSuite } from './map-suite.ts';

jumpSuite('copper-pit', copperPit);
solidSuite('copper-pit', copperPit);
brokenSuite('copper-pit', copperPit);
