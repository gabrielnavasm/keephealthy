// Cálculo da "ficha": metas diárias a partir do perfil.
// Funções puras, sem DOM, para poderem ser testadas com `node --test`.

export const ACTIVITY_LEVELS = {
  sedentario: { label: 'Sedentário (pouco ou nenhum exercício)', factor: 1.2 },
  leve: { label: 'Leve (exercício 1–3x/semana)', factor: 1.375 },
  moderado: { label: 'Moderado (exercício 3–5x/semana)', factor: 1.55 },
  intenso: { label: 'Intenso (exercício 6–7x/semana)', factor: 1.725 },
  muito_intenso: { label: 'Muito intenso (treino 2x/dia ou trabalho braçal)', factor: 1.9 },
};

// Ajuste calórico e proteína (g/kg) por objetivo.
export const GOALS = {
  perder: { label: 'Perder peso', calorieAdjust: -0.2, proteinPerKg: 2.0 },
  manter: { label: 'Manter peso', calorieAdjust: 0, proteinPerKg: 1.6 },
  ganhar: { label: 'Ganhar massa', calorieAdjust: 0.1, proteinPerKg: 1.8 },
  // Perder gordura e ganhar músculo ao mesmo tempo: déficit pequeno e proteína alta.
  // Só funciona com treino de força; sem ele, vira só uma perda de peso lenta.
  recompor: { label: 'Perder gordura e ganhar massa (recomposição)', calorieAdjust: -0.1, proteinPerKg: 2.2, needsTraining: true },
};

export const FAT_SHARE = 0.25; // 25% das calorias vindas de gordura
export const WATER_ML_PER_KG = 35;
export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 };
// Pisos de segurança: nunca sugerir menos que isso sem acompanhamento profissional.
export const MIN_KCAL = { masculino: 1500, feminino: 1200 };

// Idade em anos completos a partir de 'AAAA-MM-DD'.
export function ageFromBirthDate(birthDate, today = new Date()) {
  const [y, m, d] = String(birthDate).split('-').map(Number);
  if (!y || !m || !d) return NaN;
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
}

// Saudação pela hora: 5h–11h59 bom dia, 12h–17h59 boa tarde, resto boa noite.
export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function bmi(weightKg, heightCm) {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

// Mifflin-St Jeor (1990).
export function bmrMifflin({ sex, weightKg, heightCm, age }) {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'feminino' ? base - 161 : base + 5;
}

// Para IMC > 30, proteína por kg do peso real superestima a necessidade.
// Usa-se o peso que daria IMC 25 na mesma altura (peso de referência).
export function proteinReferenceWeight(weightKg, heightCm) {
  if (bmi(weightKg, heightCm) <= 30) return weightKg;
  const m = heightCm / 100;
  return 25 * m * m;
}

export function validateProfile(p) {
  const errors = [];
  if (!(p.age >= 14 && p.age <= 100)) errors.push(p.birthDate !== undefined && !p.birthDate ? 'Informe a data de nascimento.' : 'Idade deve estar entre 14 e 100 anos.');
  if (!(p.weightKg >= 30 && p.weightKg <= 300)) errors.push('Peso deve estar entre 30 e 300 kg.');
  if (!(p.heightCm >= 120 && p.heightCm <= 230)) errors.push('Altura deve estar entre 120 e 230 cm.');
  if (!['masculino', 'feminino'].includes(p.sex)) errors.push('Selecione o sexo.');
  if (!ACTIVITY_LEVELS[p.activity]) errors.push('Selecione o nível de atividade.');
  if (!GOALS[p.goal]) errors.push('Selecione o objetivo.');
  return errors;
}

const r = (n) => Math.round(n);

// Retorna metas calculadas + os passos usados (para exibir a fórmula).
export function computeTargets(profile) {
  const { sex, weightKg, heightCm, age, activity, goal } = profile;
  const bmr = bmrMifflin({ sex, weightKg, heightCm, age });
  const factor = ACTIVITY_LEVELS[activity].factor;
  const tdee = bmr * factor;
  const g = GOALS[goal];
  const adjusted = tdee * (1 + g.calorieAdjust);
  const floor = MIN_KCAL[sex];
  const kcal = Math.max(adjusted, floor);

  const refWeight = proteinReferenceWeight(weightKg, heightCm);
  const protein = refWeight * g.proteinPerKg;
  const fat = (kcal * FAT_SHARE) / KCAL_PER_G.fat;
  const carbs = Math.max(0, (kcal - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat) / KCAL_PER_G.carbs);
  const water = weightKg * WATER_ML_PER_KG;

  return {
    targets: { kcal: r(kcal), protein: r(protein), carbs: r(carbs), fat: r(fat), waterMl: r(water / 50) * 50 },
    steps: {
      bmi: Math.round(bmi(weightKg, heightCm) * 10) / 10,
      bmr: r(bmr),
      factor,
      tdee: r(tdee),
      calorieAdjust: g.calorieAdjust,
      adjusted: r(adjusted),
      floorApplied: adjusted < floor,
      floor,
      proteinPerKg: g.proteinPerKg,
      proteinRefWeight: Math.round(refWeight * 10) / 10,
      proteinUsesRefWeight: refWeight !== weightKg,
      fatShare: FAT_SHARE,
      waterMlPerKg: WATER_ML_PER_KG,
    },
  };
}

// Aplica sobrescritas manuais (campos vazios/nulos = automático).
export function mergeOverrides(targets, overrides = {}) {
  const out = { ...targets };
  for (const k of Object.keys(targets)) {
    const v = overrides[k];
    if (v !== null && v !== undefined && v !== '' && Number(v) > 0) out[k] = Number(v);
  }
  return out;
}

// Escala os macros de um item quando o usuário muda a quantidade em gramas.
export function scaleItem(item, newGrams) {
  if (!(item.grams > 0)) return { ...item, grams: newGrams };
  const f = newGrams / item.grams;
  return {
    ...item,
    grams: newGrams,
    kcal: item.kcal * f,
    protein: item.protein * f,
    carbs: item.carbs * f,
    fat: item.fat * f,
  };
}

export function sumEntries(entries) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, waterMl: 0 };
  for (const e of entries) {
    t.kcal += e.kcal || 0;
    t.protein += e.protein || 0;
    t.carbs += e.carbs || 0;
    t.fat += e.fat || 0;
    if (e.hydrates) t.waterMl += e.ml || 0;
  }
  return t;
}
