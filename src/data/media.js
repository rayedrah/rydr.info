// Written by daily jobs, so don't edit the json files by hand:
// films.json from Letterboxd (scripts/letterboxd.py), books.json from Hardcover (scripts/hardcover.py).
import films from './films.json';
import books from './books.json';

export const FILMS = films.map((f) => ({ ...f, by: f.year, art: f.slug, url: `https://letterboxd.com/film/${f.slug}/` }));
// covers shown as the real picture instead of ANSI art (432 x 624, made by hand; the daily job leaves them alone)
const CLEAR = { 'the-quran-632': '/media/books/the-quran-632.webp' };
export const BOOKS = books.map((b) => ({ ...b, clear: CLEAR[b.slug], art: `books/${b.slug}`, url: `https://hardcover.app/books/${b.slug}` }));

export const when = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).toLowerCase();
export const monthOf = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
