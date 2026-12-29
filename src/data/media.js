// Written by daily jobs, so don't edit the json files by hand:
// films.json from Letterboxd (scripts/letterboxd.py), books.json from Hardcover (scripts/hardcover.py).
import films from './films.json';
import books from './books.json';

export const FILMS = films.map((f) => ({ ...f, by: f.year, art: f.slug, url: `https://letterboxd.com/film/${f.slug}/` }));
// covers shown as the real picture instead of ANSI art (432 x 624, made by hand; the daily job leaves them alone)
const CLEAR = { 'the-quran-632': '/media/books/the-quran-632.webp' };
export const BOOKS = books.map((b) => ({ ...b, clear: CLEAR[b.slug], art: `books/${b.slug}`, url: `https://hardcover.app/books/${b.slug}` }));

// films: the 3 latest without their dates, then every film under its main genre, biggest genre first
const genres = Map.groupBy(FILMS, (f) => f.genre ?? 'Other');
export const FILM_GROUPS = [
  { name: 'Recents', items: FILMS.slice(0, 3), undated: true },
  ...[...genres].map(([name, items]) => ({ name, items })).sort((a, b) => b.items.length - a.items.length),
];
// books: by status, in the order they arrive
export const BOOK_GROUPS = [...Map.groupBy(BOOKS, (b) => b.status)].map(([name, items]) => ({ name, items }));

export const when = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).toLowerCase();
