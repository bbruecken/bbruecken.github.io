import './same-math.ts';
import { startRide } from './app.ts';
import { linkAppFiles } from './install.ts';

linkAppFiles();
startRide(document.getElementById('app')!);
