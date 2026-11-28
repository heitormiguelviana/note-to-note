const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const source = fs.readFileSync('betas/Roleta-Beta.md', 'utf8');

test('filtro de nota da Roleta usa campos numéricos sem controles deslizantes', () => {
  assert.match(source, /makeRatingField\("Mínima", state\.ratingMin\)/);
  assert.match(source, /makeRatingField\("Máxima", state\.ratingMax\)/);
  assert.match(source, /type: "number"/);
  assert.match(source, /step: String\(CFG\.ratingStep\)/);
  assert.doesNotMatch(source, /type:\s*["']range["']|roleta-range(?:-track|-fill|-scale)?/);
  assert.match(source, /function matchesRatingFilter\(album\)[\s\S]*?rating >= state\.ratingMin && rating <= state\.ratingMax/);
});

test('limites numéricos respeitam escala 0,5, intervalo 1–10 e consistência do par', async () => {
  const start = source.indexOf('const normalizeRatingInput =');
  const end = source.indexOf('\n\n  function paintRating()', start);
  assert.ok(start >= 0 && end > start);
  const declaration = source.slice(start, end).replace(/^  /gm, '');
  const get = new AsyncFunction('input', 'fallback', 'otherBound', 'minInput', 'CFG',
    `${declaration}\nreturn normalizeRatingInput(input, fallback, otherBound);`);
  const minInput = {};
  const maxInput = {};
  const CFG = { ratingMin: 1, ratingMax: 10, ratingStep: 0.5 };
  const normalize = (value, field, fallback, other) => {
    const input = { value: String(value) };
    return get(input, fallback, other, field === 'min' ? input : minInput,
      CFG).then(result => ({ result, value: input.value }));
  };
  assert.deepEqual(await normalize(4.26, 'min', 1, 8), { result: 4.5, value: '4.5' });
  assert.deepEqual(await normalize(-10, 'min', 1, 8), { result: 1, value: '1' });
  assert.deepEqual(await normalize(14, 'max', 10, 5), { result: 10, value: '10' });
  assert.deepEqual(await normalize(3, 'min', 1, 5), { result: 3, value: '3' });
  assert.deepEqual(await normalize(9, 'min', 1, 5), { result: 5, value: '5' });
  assert.deepEqual(await normalize(3, 'max', 10, 5), { result: 5, value: '5' });
  assert.deepEqual(await normalize('NaN', 'max', 10, 5), { result: 10, value: '10' });
});
