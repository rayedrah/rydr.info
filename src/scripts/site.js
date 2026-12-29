// ~/rayed site scripts: grain background, square cursor, heading glitch,
// mobile nav, and the little terminal on the home page.

import { initGrain } from './grain.js';
import { initCursor } from './cursor.js';
import { initTextGlitch } from './textglitch.js';
import { initObjects } from './objects.js';
import { initSfx } from './sfx.js';
import { initIntro } from './intro.js';
import { initMedia } from './media.js';
import { LINKS } from '../data/site.js';

function initNav() {
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('siteNav');
  if (!toggle || !nav) return;
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'close' : 'menu';
  });
}

function initTerminal() {
  const form = document.getElementById('termForm');
  if (!form) return;
  const input = document.getElementById('termInput');
  const log = document.getElementById('termLog');

  const PAGES = {
    home: 'index.html',
    about: 'about.html',
    experience: 'experience.html',
    projects: 'projects.html',
    media: 'media.html',
    contact: 'contact.html',
    blog: 'blog/',
  };

  const print = (text) => {
    const div = document.createElement('div');
    div.className = 'out';
    div.textContent = text;
    log.appendChild(div);
  };
  const echo = (cmd) => {
    const div = document.createElement('div');
    const p = document.createElement('span');
    p.className = 'prompt';
    p.textContent = '~/rayed $ ';
    div.append(p, document.createTextNode(cmd));
    log.appendChild(div);
  };
  const go = (href, msg) => { print(msg); setTimeout(() => { window.location.href = href; }, 300); };

  const COMMANDS = {
    help() {
      print('whoami     who you are talking to');
      print('status     what i am up to right now');
      print('skills     top skills and tools');
      print('ls         list pages');
      print('cd <page>  go to a page');
      print('blog       open brain log');
      print('resume     open resume.pdf');
      print('contact    how to reach me');
      print('clear      clear the screen');
    },
    whoami() { print('rayed rahman, cybersecurity @ purdue honors college'); },
    status() {
      print('independent security research, roadmap.rydr.info');
      print('blue team @ blueteam@purdue (ccdc prep)');
      print('ctf @ b01lers (mitre ectf 2027)');
      print('student affiliate scholar @ tech justice lab');
    },
    skills() { print('pentesting, vapt, blue team, ctf, python, bash, linux, nmap, wireshark, burp, docker, tailscale'); },
    ls() { print('home  about  experience  projects  media  blog/  contact  resume.pdf'); },
    resume() { print('opening resume.pdf ...'); window.open(LINKS.resume, '_blank'); },
    contact() {
      print('email     contact@rydr.info');
      print('github    github.com/rayedrah');
      print('linkedin  linkedin.com/in/rayedrah');
    },
    blog() { go(PAGES.blog, 'tail -f ~/brain.log ...'); },
    clear() { log.innerHTML = ''; },
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = input.value.trim();
    input.value = '';
    if (!raw) return;
    echo(raw);
    const [cmdRaw, ...rest] = raw.split(/\s+/);
    const cmd = cmdRaw.toLowerCase();
    const arg = rest.join(' ');

    if (cmd === 'sudo') print('permission denied. you are not root. nice try.');
    else if (cmd === 'cd') {
      const key = arg.toLowerCase().replace(/^\/+|\/+$/g, '');
      if (!key) print('usage: cd <home|about|experience|projects|media|blog|contact>');
      else if (PAGES[key]) go(PAGES[key], `opening ${key} ...`);
      else print(`no such page: ${key}`);
    } else if (cmd === 'cat' && /brain\.?log/i.test(arg)) COMMANDS.blog();
    else if (COMMANDS[cmd]) COMMANDS[cmd]();
    else print(`command not found: ${cmd}. type "help"`);

    // the log grows with the page: keep the prompt in view
    input.scrollIntoView({ block: 'nearest' });
  });
}

function boot() {
  initGrain();
  initCursor();
  initTextGlitch();
  initObjects();
  initSfx();
  initIntro();
  initNav();
  initMedia();
  initTerminal();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
