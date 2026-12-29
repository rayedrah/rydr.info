#!/usr/bin/env python3
"""Copy the Letterboxd diary into the site.

Reads the public feed, writes src/data/films.json (newest first) and one ANSI
poster per film, public/media/<slug>.bin. The feed only holds the latest diary
entries (10 in December 2026), so films that have left it stay on the site.
Run daily by .github/workflows/films.yml, or by hand:
python3 scripts/letterboxd.py   (needs Pillow and numpy)

A poster is 54 x 39 characters, 2 bytes each: block glyph, then
foreground << 4 | background in the 16 VGA colours. src/scripts/media.js draws it.
"""
import html, io, json, re, sys, time, urllib.request
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

USER = 'the3kuls'
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'src/data/films.json'
ART = ROOT / 'public/media'
C, R = 54, 39

VGA = np.array([[0, 0, 0], [0, 0, 170], [0, 170, 0], [0, 170, 170], [170, 0, 0], [170, 0, 170], [170, 85, 0], [170, 170, 170],
                [85, 85, 85], [85, 85, 255], [85, 255, 85], [85, 255, 255], [255, 85, 85], [255, 85, 255], [255, 255, 85], [255, 255, 255]], float)
# how much of each quarter (top left, top right, bottom left, bottom right) a glyph fills:
# space, light, medium, dark, full, top, bottom, left, right
GLYPHS = np.array([[0] * 4, [.25] * 4, [.5] * 4, [.75] * 4, [1] * 4, [1, 1, 0, 0], [0, 0, 1, 1], [1, 0, 1, 0], [0, 1, 0, 1]], float)


def get(url, limit):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; film-list-sync)'})
    with urllib.request.urlopen(req, timeout=30) as r:
        body = r.read(limit + 1)
    if len(body) > limit:
        raise ValueError(f'{url} is larger than expected')
    return body


def read_feed(xml):
    films = {}
    items = [i for i in re.findall(r'<item>(.*?)</item>', xml, re.S) if '<letterboxd:filmTitle>' in i]   # skips lists
    for item in items:
        def tag(name):
            m = re.search(rf'<{name}>(.*?)</{name}>', item, re.S)
            return html.unescape(m[1]).strip() if m else ''
        slug = re.search(r'/film/([a-z0-9-]+)/', tag('link'))
        date = tag('letterboxd:watchedDate')
        if not slug or not re.fullmatch(r'\d{4}-\d\d-\d\d', date):
            continue
        entry = re.search(r'<guid[^>]*>letterboxd-[a-z]+-(\d+)</guid>', item)
        rating, year = tag('letterboxd:memberRating'), tag('letterboxd:filmYear')
        poster = re.search(r'<img src="(https://[^"]+)"', html.unescape(item))
        film = {'title': tag('letterboxd:filmTitle'), 'year': int(year) if year.isdigit() else None,
                'rating': float(rating) if rating else None, 'date': date, 'slug': slug[1], 'entry': int(entry[1]) if entry else None}
        old = films.get(slug[1])
        if not old or date > old['date']:      # rewatched: keep the latest viewing
            films[slug[1]] = {**film, 'poster': poster[1] if poster else ''}
    return films


def main_genre(slug):
    """The first genre on the film's page: Letterboxd lists the main one first."""
    page = get(f'https://letterboxd.com/film/{slug}/', 5_000_000).decode()
    m = re.search(r'"genre":(\[[^\]]*\])', page)
    return (json.loads(m[1]) or [None])[0] if m else None


def add_genres(films):
    """Looked up once per film. If Letterboxd doesn't answer, the next run tries again."""
    for film in films.values():
        if film.get('genre'):
            continue
        try:
            film['genre'] = main_genre(film['slug'])
        except (OSError, ValueError) as e:
            print(f"No genre for {film['slug']} yet: {e}")
            return
        time.sleep(1)


def ansi(image):
    pairs = [(g, f, b) for f in range(16) for b in range(16) for g in range(9)
             if (f == b and g == 4) or (f != b and g in (5, 6, 7, 8))
             or (f != b and g in (1, 2, 3) and np.abs(VGA[f] - VGA[b]).sum() <= 430)]
    looks = np.array([GLYPHS[g][:, None] * VGA[f] + (1 - GLYPHS[g][:, None]) * VGA[b] for g, f, b in pairs])
    shade = np.array([900 if g in (1, 2, 3) else 0 for g, _, _ in pairs])     # prefer clean blocks over texture
    im = ImageOps.fit(image.convert('RGB'), (216, 312))
    im = ImageEnhance.Color(ImageOps.autocontrast(im, cutoff=1)).enhance(1.35)
    im = ImageEnhance.Contrast(im).enhance(1.15).resize((C * 2, R * 2), Image.LANCZOS)
    px = np.asarray(im.filter(ImageFilter.UnsharpMask(1.2, 90, 0))).astype(float)
    cells = np.stack([px[0::2, 0::2], px[0::2, 1::2], px[1::2, 0::2], px[1::2, 1::2]], 2).reshape(-1, 4, 3)
    out = bytearray()
    for row in cells:
        g, f, b = pairs[int((((row - looks) ** 2).sum((1, 2)) + shade).argmin())]
        out += bytes([g, f << 4 | b])
    return bytes(out)


def test_card():
    """Shown when a film has no poster."""
    out = bytearray()
    for y in range(R):
        for x in range(C):
            bar = x * 7 // C
            c = [7, 14, 11, 10, 13, 12, 9][bar] if y < 27 else [9, 0, 13, 0, 11, 0, 7][bar] if y < 30 else 0
            out += bytes([4, c << 4 | c])
    return bytes(out)


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else None      # a saved feed, for testing
    xml = Path(source).read_text() if source else get(f'https://letterboxd.com/{USER}/rss/', 5_000_000).decode()
    feed = read_feed(xml)
    if not feed:
        sys.exit('No films in the feed, so nothing was changed.')     # an outage must not empty the page

    saved = {f['slug']: f for f in json.loads(DATA.read_text())} if DATA.exists() else {}
    # A film missing from the feed is usually just older than what the feed shows, so it stays. Diary
    # entries are numbered in the order they were added: one that is newer than the oldest entry in
    # the feed, yet not in it, was deleted from the diary.
    oldest = min((f['entry'] for f in feed.values() if f['entry']), default=float('inf'))
    films = {slug: f for slug, f in saved.items() if slug in feed or (f.get('entry') or 0) <= oldest}
    ART.mkdir(parents=True, exist_ok=True)
    for slug, film in feed.items():
        poster = film.pop('poster')
        path = ART / f'{slug}.bin'
        if not path.exists():
            if poster and urlparse(poster).hostname == 'a.ltrbxd.com' and 'empty-poster' not in poster:
                path.write_bytes(ansi(Image.open(io.BytesIO(get(poster, 10_000_000)))))
            else:
                path.write_bytes(test_card())
        old = saved.get(slug)
        if old and (old.get('entry') or oldest) < oldest and old['date'] > film['date']:
            continue                          # the latest viewing has left the feed, an earlier one hasn't
        films[slug] = {**film, 'genre': old.get('genre') if old else None}
    add_genres(films)

    # newest first; films watched on the same day keep the feed's order
    order = {slug: i for i, slug in enumerate(feed)}
    rows = sorted(films.values(), key=lambda f: order.get(f['slug'], len(order)))
    rows.sort(key=lambda f: f['date'], reverse=True)
    for gone in set(saved) - set(films):
        (ART / f'{gone}.bin').unlink(missing_ok=True)
    DATA.write_text('[\n' + ',\n'.join('  ' + json.dumps(f, ensure_ascii=False) for f in rows) + '\n]\n')
    print(f'{len(rows)} films, {len(set(films) - set(saved))} new, {len(set(saved) - set(films))} removed')


if __name__ == '__main__':
    main()
