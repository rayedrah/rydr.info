// Brain Log theme: the smoke-grain background and pixel bolt cursor from the
// main site, plus its click and nav sounds, the spinning brain and the grey heading
// glitch (build.py copies grain.js, cursor.js, sfx.js, objects.js and textglitch.js in from ../src/scripts).
import { initGrain } from './grain.js?v=9b4b4244';
import { initCursor } from './cursor.js?v=9b4b4244';
import { initSfx } from './sfx.js?v=9b4b4244';
import { initObjects } from './objects.js?v=9b4b4244';
import { initTextGlitch } from './textglitch.js?v=9b4b4244';

initGrain();
initCursor();
initSfx();
initTextGlitch();
initObjects();
