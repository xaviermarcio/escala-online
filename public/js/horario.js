// ─────────────────────────────────────────────
//  La Rose Escala · leitura e validação de horários
//  Aceita: 08:00-16:20 · 8:00–16:20 · 0800 1620 · 8h às 16h20 · 8 as 16 · texto colado
//  Sempre devolve o formato já usado no sistema: "HH:MM–HH:MM" (travessão), então
//  tudo o que já está salvo no Firestore continua compatível.
// ─────────────────────────────────────────────
const p2 = n => String(n).padStart(2, '0');
export const fmtMin = m => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
export const fmtDur = m => { const h = Math.floor(m / 60), r = m % 60; return h === 0 ? `${r}min` : r ? `${h}h${p2(r)}` : `${h}h`; };

/** @returns {{ok:boolean, norm?:string, ini?:number, fim?:number, min?:number, noturno?:boolean, erro?:string}} */
export function parseHorario(txt) {
  const s = String(txt ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) return { ok: false, erro: 'Digite o horário. Ex.: 08:00–16:20' };
  const tok = s.match(/\d{1,2}\s*[:h.]\s*\d{0,2}|\d{3,4}|\d{1,2}/g) || [];
  if (tok.length !== 2) return { ok: false, erro: 'Use início e fim. Ex.: 08:00–16:20' };
  const out = [];
  for (const t of tok) {
    let h, m;
    if (/^\d{3,4}$/.test(t)) { h = +t.slice(0, -2); m = +t.slice(-2); }
    else { const [a, b] = t.split(/\s*[:h.]\s*/); h = +a; m = b ? +b : 0; }
    if (!(h >= 0 && h <= 23) || !(m >= 0 && m <= 59)) return { ok: false, erro: `Horário inválido (“${t.trim()}”). Horas 00–23, minutos 00–59` };
    out.push(h * 60 + m);
  }
  const [ini, fim] = out;
  if (ini === fim) return { ok: false, erro: 'Início e fim estão iguais' };
  const noturno = fim < ini;
  const min = noturno ? fim + 1440 - ini : fim - ini;
  return { ok: true, norm: `${fmtMin(ini)}–${fmtMin(fim)}`, ini, fim, min, noturno };
}

/** Avisos sobre a duração (não bloqueiam). base = minutos da jornada normal do dia. */
export function avisosDuracao(min, base) {
  const a = [];
  if (min > 600) a.push({ type: 'err', msg: `jornada de ${fmtDur(min)} — acima de 10h (limite da CLT: 8h + 2h extras)` });
  else if (min > base) a.push({ type: 'info', msg: `${fmtDur(min - base)} de hora extra (jornada ${fmtDur(min)})` });
  if (min < 120) a.push({ type: 'warn', msg: `turno muito curto (${fmtDur(min)}) — confira o horário` });
  return a;
}

/** Texto de prévia para os campos: { cls:'ok'|'warn'|'err', texto, norm } */
export function previa(txt, base) {
  if (!String(txt || '').trim()) return { cls: '', texto: '', norm: null };
  const r = parseHorario(txt);
  if (!r.ok) return { cls: 'err', texto: '✕ ' + r.erro, norm: null };
  const av = avisosDuracao(r.min, base);
  const pior = av.find(x => x.type === 'err') || av.find(x => x.type === 'warn') || av[0];
  const base_ = `✓ ${r.norm} · ${fmtDur(r.min)}${r.noturno ? ' (vira a noite)' : ''}`;
  if (!pior) return { cls: 'ok', texto: base_, norm: r.norm };
  return { cls: pior.type === 'info' ? 'ok' : pior.type, texto: `${pior.type === 'info' ? '✓' : '⚠'} ${base_.slice(2)} — ${pior.msg}`, norm: r.norm };
}
