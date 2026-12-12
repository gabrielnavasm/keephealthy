// Análise de foto do prato com a API do Claude, direto do navegador.
// A chave de API é do próprio usuário e fica só no aparelho (IndexedDB).
// O SDK oficial está vendorizado em /vendor (ver scripts/update-vendor.sh).

export const MODELS = {
  'claude-opus-5-5': 'Claude Opus 5.5 (mais preciso, padrão)',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5 (mais barato)',
  'claude-haiku-5-5': 'Claude Haiku 5.5 (o mais barato, menos preciso)',
};
export const DEFAULT_MODEL = 'claude-opus-5-5';

// Modelos com fallback no servidor em caso de recusa (Haiku não tem).
const SERVER_FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);

const SCHEMA = {
  type: 'object',
  properties: {
    is_food: { type: 'boolean', description: 'false se a foto não mostra comida ou bebida' },
    dish: { type: 'string', description: 'Nome curto do prato em português' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          grams: { type: 'number', description: 'Peso estimado da porção em gramas (ou ml para líquidos)' },
          kcal: { type: 'number' },
          protein_g: { type: 'number' },
          carbs_g: { type: 'number' },
          fat_g: { type: 'number' },
          is_drink: { type: 'boolean', description: 'true se o item é uma bebida (água, suco, refrigerante, café, leite, cerveja...)' },
          is_alcoholic: { type: 'boolean', description: 'true se a bebida tem álcool' },
        },
        required: ['name', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'is_drink', 'is_alcoholic'],
        additionalProperties: false,
      },
    },
    confidence: { type: 'string', enum: ['baixa', 'média', 'alta'] },
    notes: { type: 'string', description: 'Suposições feitas (ex.: óleo de preparo, tamanho do prato)' },
  },
  required: ['is_food', 'dish', 'items', 'confidence', 'notes'],
  additionalProperties: false,
};

const SYSTEM = `Você é um nutricionista que estima o conteúdo nutricional de refeições a partir de fotos ou de descrições em texto.
Para cada alimento visível, estime a porção em gramas usando referências da foto (tamanho do prato, talheres, mãos, embalagens) e calcule kcal, proteína, carboidrato e gordura com base em tabelas brasileiras (TACO/IBGE) para o alimento já preparado.
Considere óleo, manteiga, molhos e açúcar de preparo que provavelmente estão presentes, mesmo que pouco visíveis, e registre essas suposições em "notes".
Separe os itens (ex.: arroz, feijão, frango grelhado, salada) em vez de agrupar o prato inteiro. Use nomes curtos (até 4 palavras) e coloque detalhes em "notes".
Para bebidas, "grams" é o volume em ml e is_drink=true.
Se o usuário informar detalhes por texto, eles têm prioridade sobre o que você vê.
Se houver só texto, sem foto, use porções caseiras típicas brasileiras quando a quantidade não for dita, e registre essa suposição em "notes".
Responda em português. Se a imagem ou o texto não descrever comida ou bebida, use is_food=false e items vazio.`;

// Reduz a foto para no máximo 1568 px no maior lado (limite útil da API) e JPEG.
export async function prepareImage(file, maxSide = 1568, quality = 0.85) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  // Miniatura para o histórico.
  const t = 320 / Math.max(w, h);
  const thumb = document.createElement('canvas');
  thumb.width = Math.round(w * t);
  thumb.height = Math.round(h * t);
  thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return { base64: dataUrl.split(',')[1], thumb: thumb.toDataURL('image/jpeg', 0.7) };
}

let sdkPromise;
function loadSdk() {
  sdkPromise ??= import('../vendor/anthropic-sdk.js');
  return sdkPromise;
}

export async function analyzeMeal({ apiKey, model = DEFAULT_MODEL, imageBase64 = null, hint = '' }) {
  if (!apiKey) throw new Error('Configure sua chave de API em Ajustes para usar a análise.');
  if (!navigator.onLine) throw new Error('Sem internet. A análise precisa de conexão.');
  if (!imageBase64 && !hint.trim()) throw new Error('Escreva ou fale o que você vai comer.');
  const { Anthropic } = await loadSdk();
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });

  const content = [];
  if (imageBase64) {
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imageBase64 } });
    content.push({
      type: 'text',
      text: hint.trim()
        ? `Estime os nutrientes deste prato. Detalhes informados pelo usuário: ${hint.trim()}`
        : 'Estime os nutrientes deste prato.',
    });
  } else {
    content.push({ type: 'text', text: `Estime os nutrientes desta refeição, descrita pelo usuário: ${hint.trim()}` });
  }

  const params = {
    model,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content }],
  };
  if (SERVER_FALLBACK_MODELS.has(model)) {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }

  let response;
  try {
    response = await client.beta.messages.create(params);
  } catch (err) {
    throw new Error(friendlyError(err, Anthropic));
  }

  if (response.stop_reason === 'refusal') {
    throw new Error('O modelo recusou analisar esta imagem. Tente outra foto ou registre manualmente.');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new Error('A resposta veio incompleta. Tente novamente.');
  }
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Não consegui interpretar a resposta do modelo. Tente novamente.');
  }
  return normalize(data);
}

export function normalize(data) {
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
  return {
    isFood: data.is_food !== false,
    dish: String(data.dish || 'Refeição'),
    confidence: data.confidence || 'baixa',
    notes: String(data.notes || ''),
    items: (Array.isArray(data.items) ? data.items : []).map((i) => ({
      name: String(i.name || 'Item'),
      grams: num(i.grams),
      kcal: num(i.kcal),
      protein: num(i.protein_g),
      carbs: num(i.carbs_g),
      fat: num(i.fat_g),
      isDrink: i.is_drink === true,
      alcoholic: i.is_alcoholic === true,
    })),
  };
}

function friendlyError(err, Anthropic) {
  if (err instanceof Anthropic.AuthenticationError) return 'Chave de API inválida. Confira em Ajustes.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'Sua chave não tem permissão para este modelo.';
  if (err instanceof Anthropic.RateLimitError) return 'Limite de uso da API atingido. Aguarde um pouco ou confira seus créditos.';
  if (err instanceof Anthropic.BadRequestError) {
    const msg = err.error?.error?.message || err.message || '';
    if (/credit|balance/i.test(msg)) return 'Sem créditos na conta da API. Adicione créditos no Console da Anthropic.';
    return `Requisição recusada pela API: ${msg}`;
  }
  if (err instanceof Anthropic.APIConnectionError) return 'Falha de conexão com a API. Verifique a internet.';
  if (err instanceof Anthropic.APIError) return `Erro da API (${err.status ?? '?'}): ${err.message}`;
  return err?.message || 'Erro desconhecido.';
}
