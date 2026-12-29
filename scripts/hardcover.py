#!/usr/bin/env python3
"""Copy the books marked Currently Reading or Read on Hardcover into the site.

Writes src/data/books.json (reading first, then the latest added) and one ANSI cover per book,
public/media/books/<slug>.bin. Run daily by .github/workflows/books.yml, or by hand:
HARDCOVER_TOKEN=... python3 scripts/hardcover.py   (needs Pillow and numpy)

The key comes from the Hardcover API page in the account settings, with the
read:me, read:library and read:catalog scopes. It expires, so renew it when this
job starts to fail. Private books are left out.
"""
import html, io, json, os, re, sys, urllib.request
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image

from letterboxd import ROOT, ansi, get, test_card

DATA = ROOT / 'src/data/books.json'
ART = ROOT / 'public/media/books'
API = 'https://api.hardcover.app/v1/graphql'
STATUS = {2: 'reading', 3: 'read'}      # Hardcover's status numbers
PUBLIC = 1
PAGE = 100
QUERY = '''query Books($offset: Int!) { me { user_books(
  where: {status_id: {_in: [2, 3]}, privacy_setting_id: {_eq: %d}}, order_by: {id: desc}, limit: %d, offset: $offset
) { rating status_id book { title slug image { url } contributions { author { name } } } } } }''' % (PUBLIC, PAGE)


def ask(token, offset):
    req = urllib.request.Request(API, json.dumps({'query': QUERY, 'variables': {'offset': offset}}).encode(),
                                 {'Content-Type': 'application/json', 'User-Agent': 'book-list-sync'})
    # not sent on if the server redirects
    req.add_unredirected_header('Authorization', 'Bearer ' + token.strip().removeprefix('Bearer ').strip())
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def rows_of(reply):
    if reply.get('errors') or not reply.get('data', {}).get('me'):
        sys.exit(f'Hardcover refused the request: {json.dumps(reply.get("errors"))[:300]}')
    me = reply['data']['me']
    return (me[0] if isinstance(me, list) else me)['user_books']


def read_books(rows):
    books = {}
    for row in rows:
        b = row['book']
        if not re.fullmatch(r'[a-z0-9-]+', b['slug'] or ''):
            continue
        by = next((c['author']['name'] for c in b['contributions'] if c.get('author')), '')
        books[b['slug']] = {'title': html.unescape(b['title']), 'by': '' if by == 'Anonymous' else html.unescape(by), 'rating': float(row['rating']) if row['rating'] else None,
                            'status': STATUS[row['status_id']], 'slug': b['slug'], 'cover': (b['image'] or {}).get('url') or ''}
    return books


def cover_art(url):
    u = urlparse(url)
    if u.scheme == 'https' and (u.hostname or '').endswith('.hardcover.app'):
        return ansi(Image.open(io.BytesIO(get(url, 10_000_000))))
    if url:
        print(f'Cover not used, unknown host: {u.hostname}')
    return test_card()


def main():
    if len(sys.argv) > 1:                                   # a saved reply, for testing
        rows = rows_of(json.loads(Path(sys.argv[1]).read_text()))
    else:
        token = os.environ.get('HARDCOVER_TOKEN')
        if not token:
            sys.exit('HARDCOVER_TOKEN is not set.')
        rows = []
        while True:
            page = rows_of(ask(token, len(rows)))
            rows += page
            if len(page) < PAGE:
                break
    books = read_books(rows)
    if not books:
        sys.exit('No books on the shelves, so nothing was changed.')     # an outage must not empty the page

    saved = {b['slug'] for b in json.loads(DATA.read_text())}
    ART.mkdir(parents=True, exist_ok=True)
    for slug, book in books.items():
        cover, path = book.pop('cover'), ART / f'{slug}.bin'
        if not path.exists():
            path.write_bytes(cover_art(cover))
    for gone in saved - set(books):
        (ART / f'{gone}.bin').unlink(missing_ok=True)
    rows = sorted(books.values(), key=lambda b: b['status'] != 'reading')
    DATA.write_text('[\n' + ',\n'.join('  ' + json.dumps(b, ensure_ascii=False) for b in rows) + '\n]\n')
    print(f'{len(books)} books, {len(set(books) - saved)} new, {len(saved - set(books))} removed')


if __name__ == '__main__':
    main()
