import { Game } from './game/game';
import { makeWoods } from './levels/woods';
import { makeMainStreet } from './levels/mainstreet';
import { makeGasStation } from './levels/gasstation';
import { makeRanch } from './levels/ranch';
import { makeRiver } from './levels/river';
import { makeDays } from './levels/days';

new Game(document.getElementById('app')!, [makeWoods, makeMainStreet, makeGasStation, makeRanch, makeRiver, makeDays]);
