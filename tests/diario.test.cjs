const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const source = fs.readFileSync('src/Diario.Musical.md', 'utf8');

test('destaques usam a data válida mais recente e no máximo quatro notas válidas', async () => {
  const start = source.indexOf('const cataloguedRecent =');
  const end = source.indexOf('\nconst overview =', start);
  assert.ok(start >= 0 && end > start);
  const selectHighlights = new AsyncFunction('albuns', 'getCataloguedDate',
    `${source.slice(start, end)}\nreturn { cataloguedRecent, bestRated };`);
  const albums = [
    { title: 'Antigo', cataloguedAt: 'old', personalRating: 10 },
    { title: 'Recente', cataloguedAt: 'new', personalRating: 9.5 },
    { title: 'Sem data', cataloguedAt: '', personalRating: 11 },
    ...[8, 7, 6, 5, 4, 3].map((rating, index) => ({ title: `Nota ${index}`, cataloguedAt: '', personalRating: rating }))
  ];
  const dates = { old: 100, new: 200, '': 0 };
  const result = await selectHighlights(albums, value => ({ timestamp: dates[value] || 0 }));
  assert.equal(result.cataloguedRecent.title, 'Recente');
  assert.deepEqual(result.bestRated.map(album => album.personalRating), [10, 9.5, 8, 7]);
  assert.equal(albums.length, 9);
});

test('alternância lista/capas reaplica filtros e mantém grade responsiva', () => {
  assert.match(source, /listModeButton\.addEventListener\("click"[\s\S]*?applyListFilters\(\)/);
  assert.match(source, /gridModeButton\.addEventListener\("click"[\s\S]*?applyListFilters\(\)/);
  assert.match(source, /listContainer\.classList\.remove\("is-grid"\)/);
  assert.match(source, /listContainer\.classList\.add\("is-grid"\)/);
  assert.match(source, /\.music-diary-list\.is-grid \{display:grid/);
  assert.match(source, /\.music-diary-list\.is-grid \{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
