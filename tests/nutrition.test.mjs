import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageFromBirthDate, greeting, bmrMifflin, computeTargets, mergeOverrides, scaleItem, sumEntries, validateProfile } from '../js/nutrition.js';
import { DRINKS, drinkEntry } from '../js/drinks.js';
import { normalize } from '../js/vision.js';

const homem = { age: 30, sex: 'masculino', weightKg: 80, heightCm: 180, activity: 'moderado', goal: 'manter' };

test('Mifflin-St Jeor', () => {
  assert.equal(bmrMifflin(homem), 10 * 80 + 6.25 * 180 - 5 * 30 + 5); // 1780
  assert.equal(bmrMifflin({ ...homem, sex: 'feminino' }), 1780 - 166);
});

test('metas de manutenção somam as calorias', () => {
  const { targets: t, steps } = computeTargets(homem);
  assert.equal(steps.tdee, Math.round(1780 * 1.55)); // 2759
  assert.equal(t.kcal, 2759);
  assert.equal(t.protein, 128); // 1,6 g/kg
  assert.equal(t.fat, Math.round((2759 * 0.25) / 9));
  const kcalFromMacros = t.protein * 4 + t.carbs * 4 + t.fat * 9;
  assert.ok(Math.abs(kcalFromMacros - t.kcal) < 15, `macros=${kcalFromMacros}`);
  assert.equal(t.waterMl, 2800);
});

test('perder peso: -20% e proteína maior', () => {
  const { targets: t } = computeTargets({ ...homem, goal: 'perder' });
  assert.equal(t.kcal, Math.round(1780 * 1.55 * 0.8));
  assert.equal(t.protein, 160);
});

test('piso de segurança de calorias', () => {
  const p = { age: 70, sex: 'feminino', weightKg: 45, heightCm: 150, activity: 'sedentario', goal: 'perder' };
  const { targets, steps } = computeTargets(p);
  assert.equal(targets.kcal, 1200);
  assert.ok(steps.floorApplied);
});

test('IMC > 30 usa peso de referência para proteína', () => {
  const { targets, steps } = computeTargets({ ...homem, weightKg: 130 });
  assert.ok(steps.proteinUsesRefWeight);
  assert.equal(targets.protein, Math.round(25 * 1.8 * 1.8 * 1.6));
});

test('sobrescritas manuais', () => {
  const t = { kcal: 2000, protein: 100, carbs: 250, fat: 60, waterMl: 2500 };
  assert.deepEqual(mergeOverrides(t, { kcal: 1800, protein: '', fat: null }), { ...t, kcal: 1800 });
});

test('validação do perfil', () => {
  assert.deepEqual(validateProfile(homem), []);
  assert.equal(validateProfile({ ...homem, age: 5, goal: 'x' }).length, 2);
});

test('mudar gramas escala os macros', () => {
  const it = { name: 'Arroz', grams: 100, kcal: 128, protein: 2.5, carbs: 28, fat: 0.2 };
  const s = scaleItem(it, 150);
  assert.equal(s.kcal, 192);
  assert.equal(s.carbs, 42);
});

test('água conta para líquidos, cerveja não', () => {
  const agua = drinkEntry(DRINKS.find((d) => d.id === 'agua'), 500);
  const cerveja = drinkEntry(DRINKS.find((d) => d.id === 'cerveja'), 350);
  const suco = drinkEntry(DRINKS.find((d) => d.id === 'suco_laranja'), 200);
  const t = sumEntries([agua, cerveja, suco]);
  assert.equal(t.waterMl, 700);
  assert.ok(Math.abs(t.kcal - (43 * 3.5 + 45 * 2)) < 1e-9);
});

test('normaliza a resposta do modelo', () => {
  const r = normalize({ is_food: true, dish: 'PF', confidence: 'média', notes: '', items: [{ name: 'Feijão', grams: 80, kcal: 61, protein_g: 4, carbs_g: 11, fat_g: -1 }] });
  assert.deepEqual(r.items[0], { name: 'Feijão', grams: 80, kcal: 61, protein: 4, carbs: 11, fat: 0, isDrink: false, alcoholic: false });
});

test('recomposição: déficit de 10% e 2,2 g/kg', () => {
  const { targets: t } = computeTargets({ ...homem, goal: 'recompor' });
  assert.equal(t.kcal, Math.round(1780 * 1.55 * 0.9));
  assert.equal(t.protein, 176);
});

test('idade pela data de nascimento', () => {
  const hoje = new Date(2026, 11, 12);
  assert.equal(ageFromBirthDate('1999-12-12', hoje), 27);
  assert.equal(ageFromBirthDate('1999-12-13', hoje), 26);
  assert.ok(Number.isNaN(ageFromBirthDate('', hoje)));
});

test('saudação pela hora', () => {
  const at = (h) => new Date(2026, 11, 12, h, 30);
  assert.equal(greeting(at(4)), 'Boa noite');
  assert.equal(greeting(at(5)), 'Bom dia');
  assert.equal(greeting(at(12)), 'Boa tarde');
  assert.equal(greeting(at(18)), 'Boa noite');
});
