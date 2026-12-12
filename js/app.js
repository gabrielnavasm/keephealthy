import * as db from './db.js';
import { ACTIVITY_LEVELS, GOALS, ageFromBirthDate, greeting, computeTargets, mergeOverrides, sumEntries, scaleItem, validateProfile } from './nutrition.js';
import { DRINKS, drinkEntry } from './drinks.js';
import { MODELS, DEFAULT_MODEL, prepareImage, analyzeMeal } from './vision.js';
import { parseWorkouts } from './workouts.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const MEALS = ['Café da manhã', 'Almoço', 'Lanche', 'Jantar', 'Ceia'];

const state = {
  date: todayKey(),
  profile: null,
  overrides: {},
  targets: null,
  review: null, // { thumb, base64, items, ... }
};

// ---------- utilidades ----------
function todayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function shiftDate(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return todayKey(new Date(y, m - 1, d + days));
}
function formatDate(key) {
  if (key === todayKey()) return 'Hoje';
  if (key === shiftDate(todayKey(), -1)) return 'Ontem';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
}
const fmt = (n, dec = 0) => (Number(n) || 0).toLocaleString('pt-BR', { maximumFractionDigits: dec, minimumFractionDigits: 0 });
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function defaultMeal(date = new Date()) {
  const h = date.getHours();
  if (h < 10) return MEALS[0];
  if (h < 15) return MEALS[1];
  if (h < 18) return MEALS[2];
  if (h < 22) return MEALS[3];
  return MEALS[4];
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2500);
}
function fillSelect(sel, options, value) {
  sel.innerHTML = options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
  if (value !== undefined) sel.value = value;
}
function newEntryBase() {
  const now = new Date();
  // Se o usuário está vendo outro dia, registra nesse dia (horário atual).
  return { id: uid(), date: state.date, time: now.toTimeString().slice(0, 5), createdAt: now.toISOString() };
}

// ---------- navegação ----------
function go(view) {
  $$('.view').forEach((v) => (v.hidden = v.dataset.view !== view));
  $$('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.goto === view));
  if (view === 'historico') renderHistory();
  window.scrollTo(0, 0);
}

// ---------- metas ----------
async function loadProfile() {
  const raw = (await db.getSetting('profile')) || null;
  // A idade sai da data de nascimento (perfis antigos guardavam só a idade).
  state.profile = raw && raw.birthDate ? { ...raw, age: ageFromBirthDate(raw.birthDate) } : raw;
  renderGreeting();
  state.overrides = (await db.getSetting('overrides')) || {};
  state.targets = state.profile ? mergeOverrides(computeTargets(state.profile).targets, state.overrides) : null;
}

function renderGreeting() {
  const name = state.profile?.name?.trim();
  $('#greeting').textContent = name ? `${greeting()}, ${name.split(/\s+/)[0]}` : `${greeting()}!`;
}

// ---------- HOJE ----------
function bar(label, value, target, unit) {
  const pct = target ? Math.min(100, (value / target) * 100) : 0;
  const over = target && value > target * 1.05;
  const right = target ? `${fmt(value)} / ${fmt(target)} ${unit}` : `${fmt(value)} ${unit}`;
  return `<div class="bar ${over ? 'over' : ''}">
    <div class="bar-head"><span>${label}</span><span>${right}</span></div>
    <progress max="100" value="${pct}" aria-label="${label}"></progress>
  </div>`;
}

// Anel que vai enchendo conforme o consumo (SVG, sem estilo inline por causa da CSP).
const RING_R = 42;
const RING_C = 2 * Math.PI * RING_R;
function ring(cls, label, value, target, unit) {
  const frac = target ? Math.min(1, value / target) : 0;
  const over = target && value > target * 1.05;
  const dash = `${(frac * RING_C).toFixed(1)} ${RING_C.toFixed(1)}`;
  const aria = target ? `${label}: ${fmt(value)} de ${fmt(target)} ${unit}` : `${label}: ${fmt(value)} ${unit}`;
  return `<div class="ring ${cls} ${over ? 'over' : ''}" role="img" aria-label="${aria}">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle class="ring-track" cx="50" cy="50" r="${RING_R}"></circle>
      ${frac > 0 ? `<circle class="ring-fill" cx="50" cy="50" r="${RING_R}" stroke-dasharray="${dash}" transform="rotate(-90 50 50)"></circle>` : ''}
      <text x="50" y="49" class="ring-value">${fmt(value)}</text>
      <text x="50" y="66" class="ring-target">${target ? '/ ' + fmt(target) : unit}</text>
    </svg>
    <div class="ring-label">${label}${target ? ` <span class="muted">${unit}</span>` : ''}</div>
  </div>`;
}

async function renderDay() {
  $('#date-title').textContent = formatDate(state.date);
  $('#date-input').value = state.date;
  $('#next-day').disabled = state.date >= todayKey();
  $('#no-profile').hidden = !!state.profile;

  const entries = (await db.entriesByDate(state.date)).sort((a, b) => (a.time + a.createdAt).localeCompare(b.time + b.createdAt));
  const tot = sumEntries(entries);
  const t = state.targets || {};
  const remaining = t.kcal ? t.kcal - tot.kcal : null;

  $('#progress-card').innerHTML = `
    <div class="rings">
      ${ring('r-kcal', 'Calorias', tot.kcal, t.kcal, 'kcal')}
      ${ring('r-prot', 'Proteína', tot.protein, t.protein, 'g')}
      ${ring('r-carb', 'Carbo', tot.carbs, t.carbs, 'g')}
      ${ring('r-fat', 'Gordura', tot.fat, t.fat, 'g')}
    </div>
    ${remaining !== null ? `<p class="remaining ${remaining < 0 ? 'neg' : ''}">${remaining < 0 ? `${fmt(-remaining)} kcal acima da meta` : `Restam ${fmt(remaining)} kcal`}</p>` : ''}
  `;
  $('#water-bar').innerHTML = bar('💧 Líquidos', tot.waterMl, t.waterMl, 'ml');
  renderBottle();

  renderEntries(entries);
  await renderWorkouts(entries.filter((e) => e.type === 'workout'));
}

// ---------- TREINOS (Apple Watch via Atalhos) ----------
async function renderWorkouts(list) {
  const setupDone = !!(await db.getSetting('workoutGuideDone'));
  const total = list.reduce((a, w) => a + (w.activeKcal || 0), 0);
  $('#workouts').innerHTML = list
    .map(
      (w) => `<div class="entry drink">
        <span class="thumb icon small">${w.icon || '💪'}</span>
        <div class="entry-body">
          <div class="entry-title">${esc(w.name)}</div>
          <div class="entry-meta">${esc(w.time)}${w.minutes ? ` · ${fmt(w.minutes)} min` : ''}</div>
        </div>
        <div class="entry-side">
          <div class="entry-kcal">${w.activeKcal != null ? fmt(w.activeKcal) : '–'}<small>kcal ativas</small></div>
          <button type="button" class="icon-btn del" data-del="${esc(w.id)}" aria-label="Apagar">✕</button>
        </div>
      </div>`,
    )
    .join('');
  $('#workouts-note').textContent = list.length
    ? `🔥 ${fmt(total)} kcal gastas em treino. Não entram na sua meta: o relógio costuma superestimar.`
    : setupDone
      ? 'Nenhum treino importado neste dia.'
      : 'Traga corrida e musculação do Apple Watch. Leva uns 5 minutos para configurar.';
  $('#import-workouts').textContent = setupDone ? '⌚ Importar treinos do Watch' : '⌚ Configurar Apple Watch (passo a passo)';
}

async function importWorkoutsText(text) {
  const found = parseWorkouts(text);
  if (!found.length) {
    toast('Nenhum treino no que foi copiado. Rode o atalho e tente de novo.');
    return false;
  }
  const existing = new Set((await db.allEntries()).filter((e) => e.type === 'workout').map((e) => e.id));
  let added = 0;
  for (const w of found) {
    if (existing.has(w.id)) continue;
    await db.addEntry(w);
    added++;
  }
  await db.setSetting('workoutGuideDone', true);
  toast(added ? `${added} ${added === 1 ? 'treino importado' : 'treinos importados'}` : 'Esses treinos já estavam importados');
  if ($('#dlg-workouts').open) $('#dlg-workouts').close();
  if (found.length === 1 || found.every((w) => w.date === found[0].date)) state.date = found[0].date;
  renderDay();
  return true;
}

async function importWorkoutsFromClipboard() {
  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch {
    if (!$('#dlg-workouts').open) $('#dlg-workouts').showModal();
    $('#dlg-workouts .paste-box').open = true;
    toast('Não consegui ler o que foi copiado. Cole no campo abaixo.');
    return;
  }
  await importWorkoutsText(text);
}

const pills = (e) =>
  `<span class="pill p">P ${fmt(e.protein)}</span><span class="pill c">C ${fmt(e.carbs)}</span><span class="pill g">G ${fmt(e.fat)}</span>`;

// Lista do dia: refeições agrupadas por tipo; bebidas iguais agrupadas (×N).
function renderEntries(entries) {
  const foods = entries.filter((e) => e.type !== 'drink' && e.type !== 'workout');
  const drinks = entries.filter((e) => e.type === 'drink');
  let html = '';

  const groups = new Map();
  for (const e of foods) {
    const k = MEALS.includes(e.meal) ? e.meal : 'Outros';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  for (const meal of [...MEALS, 'Outros']) {
    const list = groups.get(meal);
    if (!list) continue;
    const kcal = list.reduce((s, e) => s + (e.kcal || 0), 0);
    html += `<div class="group"><div class="group-head"><span>${esc(meal)}</span><span>${fmt(kcal)} kcal</span></div>`;
    for (const e of list) {
      const icon = e.thumb ? `<img src="${e.thumb}" alt="" class="thumb">` : `<span class="thumb icon">🍽️</span>`;
      const meta = [esc(e.time), e.estimated ? 'estimado' : '', e.ml && e.hydrates ? `💧 ${fmt(e.ml)} ml` : ''].filter(Boolean).join(' · ');
      const items = e.items?.length > 1
        ? `<details class="entry-items"><summary>${e.items.length} itens</summary><ul>${e.items
            .map((i) => `<li><span>${esc(i.name)}</span><span>${fmt(i.grams)} ${i.isDrink ? 'ml' : 'g'} · ${fmt(i.kcal)} kcal</span></li>`)
            .join('')}</ul></details>`
        : '';
      html += `<div class="entry">
        ${icon}
        <div class="entry-body">
          <div class="entry-title">${esc(e.name)}</div>
          <div class="entry-meta">${meta}</div>
          <div class="entry-pills">${pills(e)}</div>
          ${items}
        </div>
        <div class="entry-side">
          <div class="entry-kcal">${fmt(e.kcal)}<small>kcal</small></div>
          <button type="button" class="icon-btn del" data-del="${esc(e.id)}" aria-label="Apagar">✕</button>
        </div>
      </div>`;
    }
    html += '</div>';
  }

  if (drinks.length) {
    const byName = new Map();
    for (const e of drinks) {
      const k = (e.drinkId || '') + '|' + e.name;
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(e);
    }
    const totalMl = drinks.reduce((s, e) => s + (e.ml || 0), 0);
    html += `<div class="group"><div class="group-head"><span>Bebidas</span><span>${fmt(totalMl)} ml</span></div>`;
    for (const list of byName.values()) {
      const e = list[list.length - 1];
      const ml = list.reduce((s, x) => s + (x.ml || 0), 0);
      const kcal = list.reduce((s, x) => s + (x.kcal || 0), 0);
      const times = list.map((x) => x.time).join(', ');
      html += `<div class="entry drink">
        <span class="thumb icon small">${e.drinkId === 'agua' ? '💧' : '🥤'}</span>
        <div class="entry-body">
          <div class="entry-title">${esc(e.name)}${list.length > 1 ? ` <span class="count">×${list.length}</span>` : ''}</div>
          <div class="entry-meta">${esc(times)}${e.hydrates ? '' : ' · não conta nos líquidos'}</div>
        </div>
        <div class="entry-side">
          <div class="entry-kcal">${fmt(ml)}<small>ml${kcal >= 1 ? ` · ${fmt(kcal)} kcal` : ''}</small></div>
          <button type="button" class="icon-btn del" data-del="${esc(e.id)}" aria-label="${list.length > 1 ? 'Apagar o último' : 'Apagar'}">✕</button>
        </div>
      </div>`;
    }
    html += '</div>';
  }
  $('#entries').innerHTML = html;
  $('#entries-empty').hidden = foods.length + drinks.length > 0;
}

async function addWater(ml) {
  const water = DRINKS.find((d) => d.id === 'agua');
  await db.addEntry({ ...newEntryBase(), ...drinkEntry(water, ml) });
  toast(`+${ml} ml de água`);
  renderDay();
}

// ---------- minha garrafa ----------
// bottle = { name, ml, activeSince: ISO | null }
async function renderBottle() {
  const b = await db.getSetting('bottle');
  const box = $('#bottle-box');
  if (!b) {
    box.innerHTML = `<button type="button" class="btn secondary full" id="bottle-setup">🍶 Cadastrar minha garrafa</button>`;
    return;
  }
  const label = `${esc(b.name || 'Minha garrafa')} · ${fmt(b.ml)} ml`;
  box.innerHTML = b.activeSince
    ? `<div class="bottle active">
        <div><strong>🍶 Bebendo garrafa</strong><div class="muted small">${label} · desde ${new Date(b.activeSince).toTimeString().slice(0, 5)}</div></div>
        <button type="button" class="btn primary" id="bottle-finish">Finalizei</button>
      </div>`
    : `<div class="bottle">
        <div><strong>🍶 ${label}</strong></div>
        <button type="button" class="btn water" id="bottle-start">Começar</button>
      </div>`;
  box.insertAdjacentHTML('beforeend', `<button type="button" class="link small" id="bottle-edit">Editar garrafa</button>`);
}

async function openBottleDialog() {
  const b = await db.getSetting('bottle');
  const f = $('#bottle-form');
  f.name.value = b?.name || '';
  f.ml.value = b?.ml || '';
  $('#bottle-delete').hidden = !b;
  $('#dlg-bottle').showModal();
}

async function setBottleActive(active) {
  const b = await db.getSetting('bottle');
  await db.setSetting('bottle', { ...b, activeSince: active ? new Date().toISOString() : null });
}

let finishingBottle = false;
async function finishBottle() {
  // Protege contra toque duplo: só registra se a garrafa ainda está ativa.
  if (finishingBottle) return;
  finishingBottle = true;
  try {
    await finishBottleOnce();
  } finally {
    finishingBottle = false;
  }
}
async function finishBottleOnce() {
  const b = await db.getSetting('bottle');
  if (!b || !b.activeSince) return;
  await setBottleActive(false);
  const water = DRINKS.find((d) => d.id === 'agua');
  // A garrafa vai para hoje, mesmo se outro dia estiver aberto na tela.
  const now = new Date();
  await db.addEntry({
    ...newEntryBase(),
    date: todayKey(now),
    ...drinkEntry(water, b.ml),
    name: `${b.name || 'Garrafa'} (${fmt(b.ml)} ml)`,
    bottle: true,
  });
  $('#bottle-next-title').textContent = `+${fmt(b.ml)} ml registrados`;
  $('#dlg-bottle-next').showModal();
  renderDay();
}

// ---------- outra bebida ----------
function openDrinkDialog() {
  const f = $('#drink-form');
  fillSelect($('#drink-select'), DRINKS.map((d) => [d.id, d.name]), 'agua');
  f.ml.value = 200;
  updateDrinkPreview();
  $('#dlg-drink').showModal();
}
function updateDrinkPreview() {
  const f = $('#drink-form');
  const d = DRINKS.find((x) => x.id === f.drink.value);
  const e = drinkEntry(d, Number(f.ml.value) || 0);
  $('#drink-preview').textContent =
    `${fmt(e.kcal)} kcal · P ${fmt(e.protein, 1)}g · C ${fmt(e.carbs, 1)}g · G ${fmt(e.fat, 1)}g` +
    (d.hydrates ? ' · conta para a meta de líquidos' : ' · não conta para a meta de líquidos');
}

// ---------- comida manual ----------
function openFoodDialog() {
  const f = $('#food-form');
  f.reset();
  fillSelect($('#food-meal'), MEALS.map((m) => [m, m]), defaultMeal());
  $('#dlg-food').showModal();
}

// ---------- foto ----------
async function onPhoto(file) {
  if (!file) return;
  try {
    const img = await prepareImage(file);
    state.review = { ...img, items: [] };
  } catch {
    toast('Não consegui abrir essa imagem.');
    return;
  }
  openReview('photo');
}

// Abre o diálogo de análise: 'photo' (com imagem) ou 'text' (escrever/falar).
function openReview(mode) {
  if (mode === 'text') state.review = { items: [] };
  const isText = mode === 'text';
  $('#review-title').textContent = isText ? 'Descrever refeição' : 'Foto do prato';
  $('#review-img').hidden = isText;
  if (!isText) $('#review-img').src = 'data:image/jpeg;base64,' + state.review.base64;
  $('#review-hint-label').textContent = isText ? 'O que você vai comer?' : 'Detalhes (opcional)';
  $('#review-hint').rows = isText ? 4 : 2;
  $('#review-hint').placeholder = isText
    ? 'Ex.: 2 ovos mexidos, 1 pão francês com manteiga e café com leite'
    : 'Ex.: arroz integral, frango grelhado, sem óleo na salada';
  $('#mic-btn').hidden = !isText;
  $('#review-hint').value = '';
  $('#review-step-hint').hidden = false;
  $('#review-loading').hidden = true;
  $('#review-error').hidden = true;
  $('#review-result').hidden = true;
  $('#dlg-review').showModal();
}

// Ditado por voz: usa o reconhecimento de fala do navegador quando existe;
// senão, orienta a usar o microfone do teclado.
let recognition = null;
function startDictation() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const box = $('#review-hint');
  if (!SR) {
    box.focus();
    toast('Toque no 🎤 do teclado para ditar');
    return;
  }
  if (recognition) { recognition.stop(); return; }
  recognition = new SR();
  recognition.lang = 'pt-BR';
  recognition.interimResults = true;
  recognition.continuous = true;
  const base = box.value ? box.value.trim() + ' ' : '';
  recognition.onresult = (e) => {
    box.value = base + [...e.results].map((r) => r[0].transcript).join(' ');
  };
  recognition.onerror = () => toast('Não consegui ouvir. Tente o 🎤 do teclado.');
  recognition.onend = () => {
    recognition = null;
    $('#mic-btn').textContent = '🎤 Falar';
  };
  recognition.start();
  $('#mic-btn').textContent = '⏹ Parar';
}

async function runAnalysis() {
  const apiKey = await db.getSetting('apiKey');
  const model = (await db.getSetting('model')) || DEFAULT_MODEL;
  if (recognition) recognition.stop();
  $('#review-step-hint').hidden = true;
  $('#review-error').hidden = true;
  $('#review-loading').hidden = false;
  try {
    const r = await analyzeMeal({ apiKey, model, imageBase64: state.review.base64, hint: $('#review-hint').value });
    if (!r.isFood) throw new Error('Não identifiquei comida. ' + r.notes);
    state.review = { ...state.review, ...r };
    $('#review-dish').value = r.dish;
    $('#review-conf').textContent = `Confiança ${r.confidence}`;
    $('#review-conf').dataset.level = r.confidence;
    $('#review-meta').textContent = r.notes || 'Sem observações.';
    fillSelect($('#review-meal'), MEALS.map((m) => [m, m]), defaultMeal());
    renderReviewItems();
    $('#review-result').hidden = false;
  } catch (err) {
    $('#review-error').textContent = err.message;
    $('#review-error').hidden = false;
    $('#review-step-hint').hidden = false;
  } finally {
    $('#review-loading').hidden = true;
  }
}

const fmtIn = (n) => Math.round(n * 10) / 10;
const nameRows = (t) => Math.min(3, Math.max(1, Math.ceil(String(t).length / 28)));

function renderReviewItems() {
  $('#review-items').innerHTML = state.review.items
    .map((it, i) => {
      const unit = it.isDrink ? 'ml' : 'g';
      return `<div class="item${it.isDrink ? ' is-drink' : ''}" data-i="${i}">
      <div class="item-top">
        <textarea data-f="name" rows="${nameRows(it.name)}" aria-label="Nome do item">${esc(it.name)}</textarea>
        <button type="button" class="icon-btn del" data-remove="${i}" aria-label="Remover item">✕</button>
      </div>
      <div class="item-row">
        <div class="stepper">
          <button type="button" data-step="-1" aria-label="Diminuir">−</button>
          <input type="number" data-f="grams" inputmode="decimal" min="0" step="any" value="${Math.round(it.grams)}" aria-label="Quantidade">
          <span class="unit">${unit}</span>
          <button type="button" data-step="1" aria-label="Aumentar">+</button>
        </div>
        <div class="item-kcal"><strong data-out="kcal">${fmt(it.kcal)}</strong> kcal</div>
      </div>
      <div class="item-foot">
        <span class="pill p">P <b data-out="protein">${fmt(it.protein, 1)}</b></span>
        <span class="pill c">C <b data-out="carbs">${fmt(it.carbs, 1)}</b></span>
        <span class="pill g">G <b data-out="fat">${fmt(it.fat, 1)}</b></span>
        <label class="drink-toggle"><input type="checkbox" data-f="isDrink" ${it.isDrink ? 'checked' : ''}> 💧 bebida</label>
        <button type="button" class="link small" data-edit>editar</button>
      </div>
      <div class="item-edit" hidden>
        <label>kcal<input type="number" data-f="kcal" inputmode="decimal" min="0" step="any" value="${Math.round(it.kcal)}"></label>
        <label>Prot. (g)<input type="number" data-f="protein" inputmode="decimal" min="0" step="any" value="${fmtIn(it.protein)}"></label>
        <label>Carbo (g)<input type="number" data-f="carbs" inputmode="decimal" min="0" step="any" value="${fmtIn(it.carbs)}"></label>
        <label>Gord. (g)<input type="number" data-f="fat" inputmode="decimal" min="0" step="any" value="${fmtIn(it.fat)}"></label>
      </div>
    </div>`;
    })
    .join('');
  renderReviewTotal();
}

const drinkMl = (items) => items.filter((i) => i.isDrink && !i.alcoholic).reduce((s, i) => s + (i.grams || 0), 0);

function renderReviewTotal() {
  const t = sumEntries(state.review.items);
  const ml = drinkMl(state.review.items);
  $('#review-total').innerHTML = `
    <div class="summary-kcal"><strong>${fmt(t.kcal)}</strong> kcal</div>
    <div class="summary-pills">${pills(t)}${ml ? `<span class="pill w">💧 ${fmt(ml)} ml</span>` : ''}</div>`;
}

// Atualiza só os números de um item (sem redesenhar, para não perder o foco).
function refreshItemOutputs(card, it) {
  for (const k of ['kcal', 'protein', 'carbs', 'fat']) {
    const out = $(`[data-out="${k}"]`, card);
    if (out) out.textContent = k === 'kcal' ? fmt(it[k]) : fmt(it[k], 1);
    const input = $(`.item-edit [data-f="${k}"]`, card);
    if (input && document.activeElement !== input) input.value = k === 'kcal' ? Math.round(it[k]) : fmtIn(it[k]);
  }
}

function onReviewInput(e) {
  const input = e.target;
  const card = input.closest('.item');
  if (!card) return;
  const i = Number(card.dataset.i);
  const f = input.dataset.f;
  const it = state.review.items[i];
  if (f === 'name') {
    it.name = input.value;
    input.rows = nameRows(input.value);
    return;
  }
  if (f === 'isDrink') {
    it.isDrink = input.checked;
    card.classList.toggle('is-drink', it.isDrink);
    $('.unit', card).textContent = it.isDrink ? 'ml' : 'g';
    renderReviewTotal();
    return;
  }
  const v = Math.max(0, Number(input.value) || 0);
  if (f === 'grams') {
    // Mudar a porção escala kcal e macros proporcionalmente.
    state.review.items[i] = scaleItem(it, v);
  } else {
    it[f] = v;
  }
  refreshItemOutputs(card, state.review.items[i]);
  renderReviewTotal();
}

function onReviewClick(e) {
  const btn = e.target.closest('button');
  const card = btn?.closest('.item');
  if (!card) return;
  const i = Number(card.dataset.i);
  if (btn.dataset.step) {
    const it = state.review.items[i];
    const step = it.grams >= 100 ? 10 : 5;
    const v = Math.max(0, Math.round((it.grams + Number(btn.dataset.step) * step) / step) * step);
    state.review.items[i] = scaleItem(it, v);
    $('[data-f="grams"]', card).value = v;
    refreshItemOutputs(card, state.review.items[i]);
    renderReviewTotal();
  }
  if (btn.dataset.edit !== undefined) {
    const box = $('.item-edit', card);
    box.hidden = !box.hidden;
    btn.textContent = box.hidden ? 'editar' : 'fechar';
  }
}

async function saveMeal() {
  const items = state.review.items.filter((i) => i.name.trim());
  if (!items.length) {
    toast('Adicione pelo menos um item.');
    return;
  }
  const t = sumEntries(items);
  await db.addEntry({
    ...newEntryBase(),
    type: 'food',
    name: $('#review-dish').value.trim() || 'Refeição',
    meal: $('#review-meal').value,
    estimated: true,
    thumb: state.review.thumb,
    items: items.map(({ name, grams, kcal, protein, carbs, fat, isDrink = false, alcoholic = false }) => ({ name, grams, kcal, protein, carbs, fat, isDrink, alcoholic })),
    // Bebidas que vieram na refeição (ex.: guaraná) contam na meta de líquidos.
    ml: drinkMl(items),
    hydrates: drinkMl(items) > 0,
    kcal: t.kcal,
    protein: t.protein,
    carbs: t.carbs,
    fat: t.fat,
  });
  $('#dlg-review').close();
  state.review = null;
  toast('Refeição salva');
  renderDay();
}

// ---------- FICHA ----------
function renderProfileForm() {
  const f = $('#profile-form');
  fillSelect($('#activity-select'), [['', 'Selecione'], ...Object.entries(ACTIVITY_LEVELS).map(([k, v]) => [k, v.label])]);
  fillSelect($('#goal-select'), [['', 'Selecione'], ...Object.entries(GOALS).map(([k, v]) => [k, v.label])]);
  const p = state.profile;
  if (p) for (const k of ['name', 'birthDate', 'sex', 'weightKg', 'heightCm', 'activity', 'goal']) f[k].value = p[k] ?? '';
}

function renderFicha() {
  const box = $('#ficha');
  const of = $('#overrides-form');
  if (!state.profile) {
    box.hidden = of.hidden = true;
    return;
  }
  const p = state.profile;
  const { targets: auto, steps: s } = computeTargets(p);
  const final = state.targets;
  const pct = (x) => `${Math.round(x * 100)}%`;
  const adj = s.calorieAdjust === 0 ? 'sem ajuste' : `${s.calorieAdjust > 0 ? '+' : '−'}${pct(Math.abs(s.calorieAdjust))}`;
  const ov = (k) => (final[k] !== auto[k] ? ` <span class="badge">manual</span>` : '');

  box.innerHTML = `
    <h2>Minha ficha</h2>
    <div class="ficha-grid">
      <div><span class="muted">Calorias</span><strong>${fmt(final.kcal)} kcal</strong>${ov('kcal')}</div>
      <div><span class="muted">Proteína</span><strong>${fmt(final.protein)} g</strong>${ov('protein')}</div>
      <div><span class="muted">Carboidrato</span><strong>${fmt(final.carbs)} g</strong>${ov('carbs')}</div>
      <div><span class="muted">Gordura</span><strong>${fmt(final.fat)} g</strong>${ov('fat')}</div>
      <div><span class="muted">Líquidos</span><strong>${fmt(final.waterMl)} ml</strong>${ov('waterMl')}</div>
      <div><span class="muted">IMC</span><strong>${fmt(s.bmi, 1)}</strong></div>
    </div>
    <details class="formula" open>
      <summary>Como foi calculado</summary>
      <ol>
        <li><strong>Metabolismo basal (Mifflin-St Jeor)</strong><br>
          10 × ${fmt(p.weightKg, 1)} kg + 6,25 × ${fmt(p.heightCm)} cm − 5 × ${p.age} anos ${p.sex === 'feminino' ? '− 161' : '+ 5'} = <strong>${fmt(s.bmr)} kcal</strong></li>
        <li><strong>Gasto total</strong>: ${fmt(s.bmr)} × ${String(s.factor).replace('.', ',')} (atividade) = <strong>${fmt(s.tdee)} kcal</strong></li>
        <li><strong>Objetivo</strong> (${esc(GOALS[p.goal].label)}): ${adj} = <strong>${fmt(s.adjusted)} kcal</strong>${GOALS[p.goal].needsTraining && p.activity === 'sedentario' ? '<br><span class="error">Recomposição só funciona com treino de força (musculação) pelo menos 3x por semana. Sem treino, o resultado é só uma perda de peso mais lenta. Se for treinar, ajuste também o nível de atividade.</span>' : ''}${s.floorApplied ? `<br>Abaixo do piso de segurança; usado o mínimo de ${fmt(s.floor)} kcal.` : ''}</li>
        <li><strong>Proteína</strong>: ${String(s.proteinPerKg).replace('.', ',')} g/kg × ${fmt(s.proteinRefWeight, 1)} kg = ${fmt(auto.protein)} g${s.proteinUsesRefWeight ? '<br>Com IMC acima de 30, usa-se o peso de referência (IMC 25) em vez do peso atual.' : ''}</li>
        <li><strong>Gordura</strong>: ${pct(s.fatShare)} das calorias ÷ 9 = ${fmt(auto.fat)} g</li>
        <li><strong>Carboidrato</strong>: calorias restantes ÷ 4 = ${fmt(auto.carbs)} g</li>
        <li><strong>Líquidos</strong>: ${s.waterMlPerKg} ml × ${fmt(p.weightKg, 1)} kg ≈ ${fmt(auto.waterMl)} ml</li>
      </ol>
      <p class="muted small">Fórmulas populacionais: o erro típico é de ±10% para o gasto calórico. Acompanhe o peso por 2–3 semanas e ajuste as metas se necessário. Não substitui orientação profissional.</p>
    </details>`;
  box.hidden = false;

  for (const k of Object.keys(auto)) {
    of[k].placeholder = fmt(auto[k]).replace(/\./g, '');
    of[k].value = state.overrides[k] ?? '';
  }
  of.hidden = false;
}

async function onProfileSubmit(e) {
  e.preventDefault();
  const f = e.target;
  const p = {
    name: f.name.value.trim(),
    birthDate: f.birthDate.value,
    age: ageFromBirthDate(f.birthDate.value),
    sex: f.sex.value,
    weightKg: Number(String(f.weightKg.value).replace(',', '.')),
    heightCm: Number(f.heightCm.value),
    activity: f.activity.value,
    goal: f.goal.value,
  };
  const errors = validateProfile(p);
  const box = $('#profile-errors');
  if (errors.length) {
    box.innerHTML = errors.map(esc).join('<br>');
    box.hidden = false;
    return;
  }
  box.hidden = true;
  const { age, ...toSave } = p; // a idade é recalculada a cada abertura
  await db.setSetting('profile', { ...toSave, updatedAt: new Date().toISOString() });
  await loadProfile();
  renderFicha();
  renderDay();
  toast('Ficha atualizada');
  $('#ficha').scrollIntoView({ behavior: 'smooth' });
}

async function onOverridesSubmit(e) {
  e.preventDefault();
  const f = e.target;
  const o = {};
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'waterMl']) if (f[k].value) o[k] = Number(f[k].value);
  await db.setSetting('overrides', o);
  await loadProfile();
  renderFicha();
  renderDay();
  toast('Metas salvas');
}

// ---------- HISTÓRICO ----------
// Barra fina com um segmento por macro, largura proporcional aos gramas.
function macroBar(e) {
  const segs = [['p', 'Proteína', e.protein], ['c', 'Carbo', e.carbs], ['g', 'Gordura', e.fat]];
  const total = segs.reduce((s, [, , v]) => s + (v > 0 ? v : 0), 0);
  const bar = total > 0
    ? `<div class="macro-bar" role="img" aria-label="${segs.map(([, n, v]) => `${n} ${fmt(v || 0)} g`).join(', ')}">${segs
        .filter(([, , v]) => v > 0)
        .map(([k, , v]) => `<span class="seg ${k}" data-grow="${v}"></span>`)
        .join('')}</div>`
    : '';
  return `${bar}<div class="macro-legend">${segs
    .map(([k, n, v]) => `<span><i class="dot ${k}"></i>${n} <b>${fmt(v || 0)} g</b></span>`)
    .join('')}</div>`;
}

// O CSP proíbe style inline no HTML; definir pelo CSSOM é permitido.
function sizeBars(root) {
  for (const el of root.querySelectorAll('.seg[data-grow]')) el.style.flexGrow = el.dataset.grow;
}

async function renderHistory() {
  const all = await db.allEntries();
  const byDate = new Map();
  for (const e of all) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }
  const dates = [...byDate.keys()].sort().reverse().slice(0, 60);
  const t = state.targets || {};
  const root = $('#history');
  root.innerHTML = dates.length
    ? dates
        .map((d) => {
          const list = byDate.get(d);
          const s = sumEntries(list);
          const pct = t.kcal ? Math.round((s.kcal / t.kcal) * 100) : null;
          const meals = list
            .filter((e) => e.type !== 'drink' && e.type !== 'workout')
            .sort((a, b) => String(b.time).localeCompare(String(a.time)));
          const wk = list.filter((e) => e.type === 'workout');
          const wkLine = wk.length
            ? `<div class="muted small hist-sub">${wk.map((w) => `${w.icon || '💪'} ${esc(w.name)}${w.minutes ? ` ${fmt(w.minutes)} min` : ''}`).join(' · ')} · 🔥 ${fmt(wk.reduce((a, w) => a + (w.activeKcal || 0), 0))} kcal ativas</div>`
            : '';
          const cards = meals
            .map((e) => {
              const photo = e.thumb ? `<img src="${e.thumb}" alt="" class="meal-photo">` : `<span class="meal-photo icon">🍽️</span>`;
              const meal = MEALS.includes(e.meal) ? e.meal : '';
              return `<li class="meal-card">
            <div class="meal-top">
              ${photo}
              <div class="meal-info">
                <div class="meal-name">${esc(e.name)}</div>
                <div class="meal-when">${esc(e.time)}${meal ? ' · ' + esc(meal) : ''}</div>
              </div>
              <div class="meal-kcal">${fmt(e.kcal)}<small>kcal</small></div>
            </div>
            ${macroBar(e)}
          </li>`;
            })
            .join('');
          return `<li class="hist-day">
          <button type="button" class="hist-head" data-date="${d}">
            <strong>${esc(formatDate(d))}</strong>
            <span>${fmt(s.kcal)}${t.kcal ? ' / ' + fmt(t.kcal) : ''} kcal${pct !== null ? ` (${pct}%)` : ''} ›</span>
          </button>
          <div class="muted small hist-sub">💧 ${fmt(s.waterMl)} ml · ${meals.length} ${meals.length === 1 ? 'refeição' : 'refeições'}</div>
          ${wkLine}
          ${cards ? `<ul class="meal-list">${cards}</ul>` : ''}
        </li>`;
        })
        .join('')
    : '<li class="muted">Ainda não há registros.</li>';
  sizeBars(root);
}

// ---------- AJUSTES ----------
async function renderSettings() {
  fillSelect($('#model-select'), Object.entries(MODELS), (await db.getSetting('model')) || DEFAULT_MODEL);
  $('#api-key').value = (await db.getSetting('apiKey')) || '';
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- eventos ----------
function bind() {
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.goto) go(t.dataset.goto);
    if (t.dataset.water) addWater(Number(t.dataset.water));
    if (t.dataset.close !== undefined) t.closest('dialog').close();
    if (t.dataset.del) {
      if (confirm('Apagar este registro?')) {
        await db.deleteEntry(t.dataset.del);
        renderDay();
      }
    }
    if (t.dataset.date) {
      state.date = t.dataset.date;
      renderDay();
      go('hoje');
    }
    if (t.dataset.ml) {
      $('#drink-form').ml.value = t.dataset.ml;
      updateDrinkPreview();
    }
    if (t.dataset.remove !== undefined) {
      state.review.items.splice(Number(t.dataset.remove), 1);
      renderReviewItems();
    }
  });

  $('#prev-day').onclick = () => { state.date = shiftDate(state.date, -1); renderDay(); };
  $('#next-day').onclick = () => { state.date = shiftDate(state.date, 1); renderDay(); };
  $('#date-input').onchange = (e) => {
    if (e.target.value && e.target.value <= todayKey()) { state.date = e.target.value; renderDay(); }
  };

  $('#other-drink').onclick = openDrinkDialog;

  $('#bottle-box').addEventListener('click', async (e) => {
    const id = e.target.closest('button')?.id;
    if (id === 'bottle-setup' || id === 'bottle-edit') openBottleDialog();
    if (id === 'bottle-start') { await setBottleActive(true); renderBottle(); }
    if (id === 'bottle-finish') finishBottle();
  });
  $('#bottle-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const ml = Math.round(Number(f.ml.value));
    if (!(ml >= 50 && ml <= 5000)) { toast('Capacidade entre 50 e 5000 ml'); return; }
    const old = await db.getSetting('bottle');
    await db.setSetting('bottle', { name: f.name.value.trim(), ml, activeSince: old?.activeSince ?? null });
    $('#dlg-bottle').close();
    toast('Garrafa salva');
    renderBottle();
  };
  $('#bottle-delete').onclick = async () => {
    await db.setSetting('bottle', null);
    $('#dlg-bottle').close();
    renderBottle();
  };
  $('#bottle-next-yes').onclick = async () => {
    await setBottleActive(true);
    $('#dlg-bottle-next').close();
    renderBottle();
  };
  $('#bottle-next-no').onclick = () => $('#dlg-bottle-next').close();
  $('#drink-form').addEventListener('input', updateDrinkPreview);
  $('#drink-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const ml = Number(f.ml.value);
    if (!(ml > 0)) return;
    const d = DRINKS.find((x) => x.id === f.drink.value);
    await db.addEntry({ ...newEntryBase(), ...drinkEntry(d, ml) });
    $('#dlg-drink').close();
    toast(`${d.name}: ${ml} ml`);
    renderDay();
  };

  $('#food-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const n = (x) => Math.max(0, Number(x.value) || 0);
    if (!f.name.value.trim()) return;
    await db.addEntry({
      ...newEntryBase(),
      type: 'food',
      name: f.name.value.trim(),
      meal: f.meal.value,
      grams: n(f.grams),
      kcal: n(f.kcal),
      protein: n(f.protein),
      carbs: n(f.carbs),
      fat: n(f.fat),
    });
    $('#dlg-food').close();
    toast('Registrado');
    renderDay();
  };

  $('#add-btn').onclick = () => $('#dlg-add').showModal();
  $('#import-workouts').onclick = async () => {
    if (await db.getSetting('workoutGuideDone')) importWorkoutsFromClipboard();
    else $('#dlg-workouts').showModal();
  };
  $('#open-workout-guide').onclick = () => $('#dlg-workouts').showModal();
  $('#guide-import').onclick = () => importWorkoutsFromClipboard();
  $('#paste-import').onclick = () => importWorkoutsText($('#workouts-paste').value);
  $('#dlg-add').addEventListener('click', (e) => {
    const opt = e.target.closest('[data-add]')?.dataset.add;
    if (e.target === $('#dlg-add')) $('#dlg-add').close(); // toque fora fecha
    if (!opt) return;
    $('#dlg-add').close();
    if (opt === 'camera') $('#camera-input').click();
    if (opt === 'gallery') $('#gallery-input').click();
    if (opt === 'text') { openReview('text'); $('#review-hint').focus(); }
    if (opt === 'voice') { openReview('text'); startDictation(); }
    if (opt === 'manual') openFoodDialog();
  });
  $('#mic-btn').onclick = startDictation;
  $('#dlg-review').addEventListener('close', () => recognition && recognition.stop());
  for (const id of ['#camera-input', '#gallery-input']) {
    $(id).onchange = (e) => { onPhoto(e.target.files[0]); e.target.value = ''; };
  }
  $('#analyze-btn').onclick = runAnalysis;
  $('#review-items').addEventListener('input', onReviewInput);
  $('#review-items').addEventListener('change', onReviewInput);
  $('#review-items').addEventListener('click', onReviewClick);
  $('#add-item').onclick = () => {
    state.review.items.push({ name: 'Novo item', grams: 100, kcal: 0, protein: 0, carbs: 0, fat: 0 });
    renderReviewItems();
  };
  $('#save-meal').onclick = saveMeal;

  $('#profile-form').onsubmit = onProfileSubmit;
  $('#overrides-form').onsubmit = onOverridesSubmit;
  $('#reset-overrides').onclick = async () => {
    await db.setSetting('overrides', {});
    await loadProfile();
    renderFicha();
    renderDay();
    toast('Usando metas calculadas');
  };

  $('#show-key').onchange = (e) => ($('#api-key').type = e.target.checked ? 'text' : 'password');
  $('#api-form').onsubmit = async (e) => {
    e.preventDefault();
    const key = $('#api-key').value.trim();
    if (key && !key.startsWith('sk-ant-')) {
      toast('A chave deveria começar com sk-ant-');
      return;
    }
    await db.setSetting('apiKey', key || null);
    await db.setSetting('model', $('#model-select').value);
    toast('Ajustes salvos');
  };
  $('#remove-key').onclick = async () => {
    await db.setSetting('apiKey', null);
    $('#api-key').value = '';
    toast('Chave removida deste aparelho');
  };

  $('#export-btn').onclick = async () => {
    const data = await db.exportAll();
    download(`keephealthy-backup-${todayKey()}.json`, JSON.stringify(data, null, 2));
  };
  $('#import-btn').onclick = () => $('#import-input').click();
  $('#import-input').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const n = await db.importAll(JSON.parse(await file.text()));
      await loadProfile();
      renderProfileForm();
      renderFicha();
      renderDay();
      toast(`${n} registros importados`);
    } catch (err) {
      toast(err.message || 'Falha ao importar');
    }
  };
}

// O app instalado no iPhone volta do segundo plano sem recarregar, então
// procura versão nova ao abrir e recarrega sozinho quando ela assume.
function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {});
    });
  }).catch(() => {});
}

async function init() {
  bind();
  await loadProfile();
  renderProfileForm();
  renderFicha();
  await renderSettings();
  await renderDay();
  if (!state.profile) go('ficha');
  // Bloqueia o zoom por pinça no iOS (que ignora user-scalable=no em alguns casos).
  for (const ev of ['gesturestart', 'gesturechange']) {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  }
  setupServiceWorker();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderGreeting(); });
}

init();
