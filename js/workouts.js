// Treinos vindos do Apple Watch via app Atalhos (texto copiado).
// Cada linha: KH;<tipo>;<início>;<duração>;<kcal ativas>
// Aceita ";" ou "|" como separador, datas ISO ou "dd/mm/aaaa hh:mm",
// duração em minutos, "h:mm:ss", "mm:ss" ou com unidade ("35 min", "1 h 5 min").

const KINDS = [
  { id: 'corrida', label: 'Corrida', icon: '🏃', match: /corrida|running|\brun\b|correr/i },
  { id: 'musculacao', label: 'Musculação', icon: '🏋️', match: /muscula|for[çc]a|strength|weight|peso|funcional|functional|core|cross/i },
  { id: 'caminhada', label: 'Caminhada', icon: '🚶', match: /caminhada|walk|trilha|hiking/i },
  { id: 'ciclismo', label: 'Ciclismo', icon: '🚴', match: /ciclismo|bike|cycling|bicicleta/i },
  { id: 'natacao', label: 'Natação', icon: '🏊', match: /nata[çc][ãa]o|swim/i },
  { id: 'hiit', label: 'HIIT', icon: '🔥', match: /hiit|intervalad/i },
];

export function workoutKind(name) {
  const k = KINDS.find((x) => x.match.test(name || ''));
  return k ? { id: k.id, label: k.label, icon: k.icon } : { id: 'outro', label: String(name || 'Treino').trim() || 'Treino', icon: '💪' };
}

const num = (s) => {
  const m = String(s ?? '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : NaN;
};

// Devolve minutos.
export function parseDuration(s) {
  const t = String(s ?? '').trim().toLowerCase();
  if (!t) return NaN;
  const clock = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] != null ? Number(clock[3]) : null];
    return c == null ? a + b / 60 : a * 60 + b + c / 60;
  }
  const h = t.match(/(\d+(?:[.,]\d+)?)\s*h/);
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*min/);
  const sec = t.match(/(\d+(?:[.,]\d+)?)\s*s(?:eg|ec)?\b/);
  if (h || m || sec) return (h ? num(h[1]) * 60 : 0) + (m ? num(m[1]) : 0) + (sec ? num(sec[1]) / 60 : 0);
  return num(t);
}

// Devolve { date: 'aaaa-mm-dd', time: 'hh:mm' } no horário local.
export function parseStart(s) {
  const t = String(s ?? '').trim();
  const br = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,T]*(\d{1,2}):(\d{2})/);
  if (br) {
    const p = (n) => String(n).padStart(2, '0');
    return { date: `${br[3]}-${p(br[2])}-${p(br[1])}`, time: `${p(br[4])}:${br[5]}` };
  }
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

export function parseWorkouts(text) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!/^KH\s*[;|]/i.test(line)) continue;
    const [, name, start, dur, kcal] = line.split(/\s*[;|]\s*/);
    const when = parseStart(start);
    if (!when) continue;
    const kind = workoutKind(name);
    const minutes = parseDuration(dur);
    const active = num(kcal);
    const id = `w-${when.date}-${when.time}-${kind.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      type: 'workout',
      date: when.date,
      time: when.time,
      createdAt: new Date().toISOString(),
      kind: kind.id,
      name: kind.label,
      icon: kind.icon,
      minutes: Number.isFinite(minutes) ? Math.round(minutes) : null,
      activeKcal: Number.isFinite(active) ? Math.round(active) : null,
      source: 'apple-watch',
    });
  }
  return out;
}
