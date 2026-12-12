import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkouts, parseDuration, parseStart, workoutKind } from '../js/workouts.js';
import { sumEntries } from '../js/nutrition.js';

test('duração em vários formatos', () => {
  assert.equal(parseDuration('35'), 35);
  assert.equal(parseDuration('35,5'), 35.5);
  assert.equal(parseDuration('1:05:00'), 65);
  assert.equal(parseDuration('42:30'), 42.5);
  assert.equal(parseDuration('1 h 5 min'), 65);
  assert.equal(parseDuration('48 min'), 48);
});

test('início em ISO ou dd/mm/aaaa', () => {
  assert.deepEqual(parseStart('12/12/2026 07:10'), { date: '2026-12-12', time: '07:10' });
  assert.deepEqual(parseStart('2026-12-12T18:45:00'), { date: '2026-12-12', time: '18:45' });
  assert.equal(parseStart('ontem'), null);
});

test('tipos do Watch viram corrida e musculação', () => {
  assert.equal(workoutKind('Corrida ao Ar Livre').id, 'corrida');
  assert.equal(workoutKind('Outdoor Run').id, 'corrida');
  assert.equal(workoutKind('Treino de Força Tradicional').id, 'musculacao');
  assert.equal(workoutKind('Traditional Strength Training').id, 'musculacao');
  assert.equal(workoutKind('Yoga').label, 'Yoga');
});

test('importa linhas KH, ignora lixo e não duplica', () => {
  const txt = [
    'texto qualquer',
    'KH;Corrida ao Ar Livre;12/12/2026 07:10;35 min;320 kcal',
    'KH | Treino de Força Tradicional | 2026-12-12T18:45:00 | 1:02:00 | 1.210',
    'KH;Corrida ao Ar Livre;12/12/2026 07:10;35 min;320 kcal',
    'KH;Corrida;sem data;10;100',
  ].join('\n');
  const w = parseWorkouts(txt);
  assert.equal(w.length, 2);
  assert.equal(w[0].id, 'w-2026-12-12-07:10-corrida');
  assert.equal(w[0].minutes, 35);
  assert.equal(w[0].activeKcal, 320);
  assert.equal(w[1].kind, 'musculacao');
  assert.equal(w[1].minutes, 62);
  assert.equal(w[1].activeKcal, 1210);
});

test('treino não soma nas calorias consumidas', () => {
  const [w] = parseWorkouts('KH;Corrida;12/12/2026 07:10;35;320');
  assert.equal(sumEntries([w]).kcal, 0);
});
