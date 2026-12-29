// Brain Log theme: the smoke-grain background and pixel bolt cursor from the
// main site, plus its click and nav sounds, the spinning brain and the grey heading
// glitch (build.py copies grain.js, cursor.js, sfx.js, objects.js and textglitch.js in from ../src/scripts).
import { initGrain } from './grain.js?v=b4af3958';
import { initCursor } from './cursor.js?v=b4af3958';
import { initSfx } from './sfx.js?v=b4af3958';
import { initObjects } from './objects.js?v=b4af3958';
import { initTextGlitch } from './textglitch.js?v=b4af3958';

initGrain();
initCursor();
initSfx();
initTextGlitch();
initObjects();
