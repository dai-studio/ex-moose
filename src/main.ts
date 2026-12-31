import { setUpBuiltWith } from './builtWith';
import { Game } from './game/game';
import { makeWoods } from './levels/woods';
import { makeMainStreet } from './levels/mainstreet';
import { makeGasStation } from './levels/gasstation';
import { makeRanch } from './levels/ranch';
import { makeRiver } from './levels/river';
import { makeDays } from './levels/days';

const game = new Game(document.getElementById('app')!, [makeWoods, makeMainStreet, makeGasStation, makeRanch, makeRiver, makeDays]);
setUpBuiltWith(document.querySelector<HTMLAnchorElement>('#built-with')!, (open) => game.setDialogOpen(open));
