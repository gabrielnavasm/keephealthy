// Bebidas pré-cadastradas. Valores por 100 ml, aproximados (TACO / rótulos comuns).
// `hydrates`: conta para a meta de líquidos. Bebidas alcoólicas não contam.
export const DRINKS = [
  { id: 'agua', name: 'Água', kcal: 0, protein: 0, carbs: 0, fat: 0, hydrates: true },
  { id: 'cafe', name: 'Café sem açúcar', kcal: 2, protein: 0.3, carbs: 0, fat: 0, hydrates: true },
  { id: 'cafe_acucar', name: 'Café com açúcar', kcal: 22, protein: 0.3, carbs: 5, fat: 0, hydrates: true },
  { id: 'cafe_leite', name: 'Café com leite (sem açúcar)', kcal: 32, protein: 1.7, carbs: 2.5, fat: 1.7, hydrates: true },
  { id: 'cha', name: 'Chá sem açúcar', kcal: 1, protein: 0, carbs: 0.2, fat: 0, hydrates: true },
  { id: 'leite_integral', name: 'Leite integral', kcal: 61, protein: 3.2, carbs: 4.7, fat: 3.3, hydrates: true },
  { id: 'leite_desnatado', name: 'Leite desnatado', kcal: 35, protein: 3.4, carbs: 5, fat: 0.1, hydrates: true },
  { id: 'suco_laranja', name: 'Suco de laranja natural', kcal: 45, protein: 0.7, carbs: 10.4, fat: 0.1, hydrates: true },
  { id: 'suco_caixa', name: 'Suco de caixinha', kcal: 50, protein: 0.2, carbs: 12, fat: 0, hydrates: true },
  { id: 'refrigerante', name: 'Refrigerante', kcal: 42, protein: 0, carbs: 10.6, fat: 0, hydrates: true },
  { id: 'refrigerante_zero', name: 'Refrigerante zero', kcal: 0, protein: 0, carbs: 0, fat: 0, hydrates: true },
  { id: 'agua_coco', name: 'Água de coco', kcal: 19, protein: 0.2, carbs: 4.5, fat: 0.1, hydrates: true },
  { id: 'isotonico', name: 'Isotônico', kcal: 24, protein: 0, carbs: 6, fat: 0, hydrates: true },
  { id: 'whey', name: 'Whey com água (30 g em 250 ml)', kcal: 48, protein: 9.6, carbs: 1.2, fat: 0.6, hydrates: true },
  { id: 'cerveja', name: 'Cerveja', kcal: 43, protein: 0.5, carbs: 3.6, fat: 0, hydrates: false },
  { id: 'vinho', name: 'Vinho tinto', kcal: 85, protein: 0.1, carbs: 2.6, fat: 0, hydrates: false },
];

export function drinkEntry(drink, ml) {
  const f = ml / 100;
  return {
    type: 'drink',
    drinkId: drink.id,
    name: drink.name,
    ml,
    hydrates: drink.hydrates,
    kcal: drink.kcal * f,
    protein: drink.protein * f,
    carbs: drink.carbs * f,
    fat: drink.fat * f,
  };
}
