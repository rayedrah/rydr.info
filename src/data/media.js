// Films come from Letterboxd: scripts/letterboxd.py writes films.json, so don't edit that by hand.
// Books are added here. A cover is optional; without one the row has no picture.
//   { title: 'Title', by: 'Author', rating: 4.5, date: '2026-12-18' }
import films from './films.json';

export const FILMS = films.map((f) => ({ ...f, by: f.year, art: f.slug, url: `https://letterboxd.com/film/${f.slug}/` }));
export const BOOKS = [];

export const when = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).toLowerCase();
export const monthOf = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
