import {beats} from './ch8-beats.js'
import {makeRuinsWorld} from './ch8-world.js'
import {makeFab} from './ch8-fab.js'
// Глава 8 «Робот сам по себе». Сценарий — ch8-beats.js, мир руин — ch8-world.js, улица FabMap — ch8-fab.js
export {beats}
export const worlds={ruins:makeRuinsWorld,fabstreet:makeFab}
