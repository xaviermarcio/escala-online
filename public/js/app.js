// ─────────────────────────────────────────────
//  La Rose · Painel Público
// ─────────────────────────────────────────────
import { initializeApp }        from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getFirestore, doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { FIREBASE_CONFIG, LOJAS, FUNCIONARIOS, AUSENCIAS } from './firebase-config.js';
import { setorDe, setorIcone } from './setores.js';

const app = initializeApp(FIREBASE_CONFIG);
const db  = getFirestore(app);

const MONTHS = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho',
                'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const WDAYS  = ['DOM','SEG','TER','QUA','QUI','SEX','SÁB'];
const now    = new Date();

// ── State ──────────────────────────────────
let lojaId   = null;
let lojaData = null;
let funcs    = [];
let filter   = 'todos';
let setor    = 'todos';          // setor escolhido pelo colaborador
let visao    = null;             // 'semana' | 'mes' | 'lista' (como o colaborador prefere ver)
let semana   = null;             // índice da semana mostrada na visão "Semana"
let diaCtx   = null;             // dados do mês para a folha de detalhes do dia
let setorOk  = false;            // o colaborador já escolheu (ou veio no link) o setor dele?
let cache    = {};

// Preferências (loja/setor lembrados) só são gravadas se o colaborador permitiu (LGPD)
const prefOk  = () => !window.lgpdAllows || window.lgpdAllows('pref');
const prefSet = (k, v) => { try { if (prefOk()) localStorage.setItem(k, v); } catch(e) {} };
const prefGet = k => { try { return prefOk() ? localStorage.getItem(k) : null; } catch(e) { return null; } };
// o setor vale ao menos durante a visita, mesmo sem permitir preferências (sessionStorage some ao fechar)
const setorSalvo = id => prefGet('lr_setor_'+id) || (() => { try { return sessionStorage.getItem('lr_setor_'+id); } catch(e) { return null; } })();
const setorGuardar = (id, v) => { prefSet('lr_setor_'+id, v); try { sessionStorage.setItem('lr_setor_'+id, v); } catch(e) {} };
const visaoPadrao = () => (window.matchMedia('(max-width: 700px)').matches ? 'semana' : 'mes');
const visaoSalva = () => { const v = prefGet('lr_visao') || (() => { try { return sessionStorage.getItem('lr_visao'); } catch(e) { return null; } })(); return ['semana','mes','lista'].includes(v) ? v : null; };
const paramSetor = new URLSearchParams(location.search).get('setor');
window.addEventListener('lgpd:change', () => {          // acabou de aceitar → grava a escolha atual
  if (lojaId) { prefSet('lr_loja', lojaId); prefSet('lr_setor_'+lojaId, setor); }
});

// ── Helpers ────────────────────────────────
const mKey  = (y,m) => `${y}-${String(m+1).padStart(2,'0')}`;
const colId = id  => `escalas_${id}`;
const fByKey= k   => funcs.find(f=>f.key===k) || { bg:'#f1f5f9',text:'#475569',border:'#e2e8f0',label:k,key:k };

// ── Store selector ──────────────────────────
function buildSelector() {
  document.getElementById('ss-list').innerHTML = LOJAS.map(l => `
    <button class="ss-item ${l.id}" onclick="selectStore('${l.id}')">
      <div class="ss-item__bar" style="background:${l.color}"></div>
      <div class="ss-item__text">
        <div class="ss-item__name" style="color:${l.color}">${l.nome}</div>
        <div class="ss-item__label">${l.label}</div>
      </div>
      <div class="ss-item__arrow">›</div>
    </button>`).join('');
}

window.selectStore = async id => {
  lojaData = LOJAS.find(l=>l.id===id);
  lojaId   = id;
  funcs    = FUNCIONARIOS[id] || []; // fallback to static config
  filter   = 'todos';
  setor    = 'todos'; setorOk = false;
  cache    = {};
  prefSet('lr_loja', id);
  applyTheme();
  document.getElementById('store-screen').style.display = 'none';
  document.getElementById('app-screen').style.display   = 'block';
  document.getElementById('hdr-store').textContent = lojaData.nome;
  // Load custom funcs from Firestore (added via admin)
  await loadFuncsForLoja(id);
  // setor: vem do link (?setor=Cozinha), ou do que o colaborador já escolheu neste aparelho
  const doLink = paramSetor && funcs.map(setorDe).find(n => n.toLowerCase() === paramSetor.toLowerCase());
  const salvo  = doLink || setorSalvo(id);
  if (salvo && funcs.some(f => setorDe(f) === salvo)) { setor = salvo; setorOk = true; }
  render();
};

// Load funcionários saved in Firestore — overrides static FUNCIONARIOS config
async function loadFuncsForLoja(id) {
  try {
    const snap = await getDoc(doc(db, 'configuracoes', `config_${id}`));
    if (snap.exists() && snap.data().funcionarios?.length) {
      funcs = snap.data().funcionarios;
    }
  } catch(e) { /* keep static fallback */ }
}

window.backToStores = () => {
  if (LOJAS.length === 1) return;   // só uma loja ativa
  // Reset state so next loja starts fresh
  filter   = 'todos';
  setor    = 'todos'; setorOk = false;
  cache    = {};
  funcs    = [];
  lojaId   = null;
  lojaData = null;
  document.getElementById('store-screen').style.display = 'flex';
  document.getElementById('app-screen').style.display   = 'none';
};

function applyTheme() {
  const r  = document.documentElement;
  const l1 = lojaId === 'loja1';
  r.style.setProperty('--loja-color',  l1 ? '#16a34a' : '#1d4ed8');
  r.style.setProperty('--loja-dark',   l1 ? '#14532d' : '#1e3a8a');
  r.style.setProperty('--loja-light',  l1 ? '#f0fdf4' : '#eff6ff');
  r.style.setProperty('--loja-border', l1 ? '#bbf7d0' : '#bfdbfe');
  document.getElementById('app-header').style.background = l1 ? '#14532d' : '#1e3a8a';
  document.getElementById('theme-meta').content = l1 ? '#16a34a' : '#1d4ed8';
}

// ── Firebase ────────────────────────────────
async function loadMonth() {
  const key = mKey(now.getFullYear(), now.getMonth());
  if (cache[key] !== undefined) return cache[key];
  try {
    const snap = await getDoc(doc(db, colId(lojaId), key));
    cache[key] = (snap.exists() && snap.data().published) ? snap.data() : null;
    return cache[key];
  } catch(e) { return null; }
}


// ── Name display helper ─────────────────────
const capFirst = s => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;

// ── Visões: Semana · Mês · Lista ───────────
const DIAS_EXT = ['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'];
const hh = t => { const [h, mi] = t.split(':'); return mi === '00' ? `${+h}h` : `${+h}:${mi}`; };
function tempos(time) {                       // "07:30–15:50" → ["7:30","15:50"]
  const p = String(time).split(/[–-]/);
  return p.length === 2 && /^\d{1,2}:\d{2}$/.test(p[0].trim()) && /^\d{1,2}:\d{2}$/.test(p[1].trim()) ? [hh(p[0].trim()), hh(p[1].trim())] : null;
}
const primeiro = f => capFirst(f.label.split(' ')[0]);
const ausInfo = tipo => AUSENCIAS.find(x => x.key === tipo) || { icon:'📋', bg:'#f1f5f9', text:'#475569', border:'#e2e8f0', label: tipo };
const esc = t => String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');

function abas(v) {
  const ic = {
    semana: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/></svg>',
    mes:    '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    lista:  '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>'
  };
  const it = [['mes','Mês'],['semana','Semana'],['lista','Lista']];
  return `<div class="vw-tabs" role="tablist" aria-label="Como ver a escala">
    <span class="vw-tabs__lbl">Ver por</span>
    ${it.map(([k,n]) => `<button role="tab" aria-selected="${v===k}" class="vw-tab${v===k?' vw-tab--on':''}" onclick="setVisao('${k}')">${ic[k]}<span>${n}</span></button>`).join('')}
  </div>`;
}

function celulaSemana(d, f, days, dim) {
  if (d < 1 || d > dim) return '<td class="sw-c sw-c--fora"></td>';
  const dd = days[d] || {};
  const sh = (dd.shifts || []).filter(x => x.key === f.key);
  const fo = (dd.folgam || []).includes(f.key);
  const au = (dd.ausencias || []).filter(x => x.key === f.key);
  let inner = '<span class="sw-vazio">–</span>', cls = '';
  if (au.length) { const a = ausInfo(au[0].tipo); inner = `<span class="sw-aus" title="${esc(a.label)}">${a.icon}<small>${esc(a.label)}</small></span>`; cls = ' sw-c--aus'; }
  else if (fo)   { inner = '<span class="sw-folga">FOLGA</span>'; cls = ' sw-c--folga'; }
  else if (sh.length) {
    inner = sh.map(x => { const t = tempos(x.time); return t ? `<span class="sw-t"><b>${t[0]}</b><i>${t[1]}</i></span>` : `<span class="sw-t sw-t--raw">${esc(x.time)}</span>`; }).join('');
    cls = ' sw-c--turno';
  }
  return `<td class="sw-c${cls}" ${cls.includes('turno') ? `style="--c-bg:${f.bg};--c-tx:${f.text};--c-bd:${f.border}"` : ''} onclick="abrirDia(${d})">${inner}</td>`;
}

function viewSemana(ctx) {
  const { days, dim, fw, today, pessoas, y, m } = ctx;
  const total = Math.ceil((fw + dim) / 7);
  if (semana === null) semana = today > 0 ? Math.floor((fw + today - 1) / 7) : 0;
  semana = Math.max(0, Math.min(total - 1, semana));
  const ini = semana * 7 - fw + 1, fimD = ini + 6;
  const ds = [...Array(7)].map((_, i) => ini + i);
  const mm = MONTHS[m].slice(0, 3).toLowerCase();
  const a = Math.max(1, ini), b = Math.min(dim, fimD);
  const nomes = pessoas.map(primeiro);
  const dup = n => nomes.filter(x => x === n).length > 1;
  const linhas = pessoas.map(f => {
    let folgasSem = 0;
    ds.forEach(d => { if (d >= 1 && d <= dim) { const dd = days[d] || {}; if ((dd.folgam || []).includes(f.key) || (dd.ausencias || []).some(x => x.key === f.key)) folgasSem++; } });
    const nm = dup(primeiro(f)) ? f.label.split(' ').slice(0, 2).map(capFirst).join(' ') : primeiro(f);
    return `<tr><th scope="row" class="sw-n"><span class="sw-dot" style="background:${f.bg};border-color:${f.border}"></span>${esc(nm)}</th>
      ${ds.map(d => celulaSemana(d, f, days, dim)).join('')}
      <td class="sw-f" title="Folgas nesta semana">${folgasSem}</td></tr>`;
  }).join('');
  return `<div class="vw vw-semana">
    <div class="sw-nav">
      <button class="sw-nav__b" onclick="setSemana(${semana-1})" ${semana===0?'disabled':''} aria-label="Semana anterior">‹</button>
      <div class="sw-nav__t"><b>Semana ${semana+1} de ${total}</b><span>${a}${b!==a?`–${b}`:''} de ${MONTHS[m].toLowerCase()}</span></div>
      <button class="sw-nav__b" onclick="setSemana(${semana+1})" ${semana===total-1?'disabled':''} aria-label="Próxima semana">›</button>
    </div>
    ${pessoas.length ? `<div class="sw-wrap"><table class="sw">
      <thead><tr><th class="sw-n sw-n--h">Funcionário</th>
        ${ds.map((d,i) => `<th class="sw-h${d===today?' sw-h--hoje':''}${(i===0||i===6)?' sw-h--we':''}${(d>=1&&d<=dim&&days[d]?.type==='holiday')?' sw-h--hol':''}">${WDAYS[i]}<b>${d>=1&&d<=dim?d:''}</b></th>`).join('')}
        <th class="sw-h sw-h--f" title="Folgas na semana">Folgas</th></tr></thead>
      <tbody>${linhas}</tbody></table></div>
      <p class="vw-dica">Toque em um dia para ver todos os detalhes.</p>` : '<p class="vw-dica">Ninguém neste setor nesta escala.</p>'}
  </div>`;
}

function viewLista(ctx) {
  const { days, dim, fw, today, y, m, inSetor, isF, filter } = ctx;
  let out = '';
  for (let d = 1; d <= dim; d++) {
    const dd = days[d] || {}, dow = (fw + d - 1) % 7;
    const sh = (dd.shifts || []).filter(s => isF ? s.key === filter : inSetor(s.key));
    const fo = (dd.folgam || []).filter(k => isF ? k === filter : inSetor(k));
    const au = (dd.ausencias || []).filter(x => isF ? x.key === filter : inSetor(x.key));
    const itens = sh.map(s => { const f = fByKey(s.key); return `<div class="ls-i" style="background:${f.bg};color:${f.text};border-color:${f.border}"><b>${esc(primeiro(f))}</b><span>${esc(s.time)}</span></div>`; })
      .concat(fo.map(k => `<div class="ls-i ls-i--folga"><b>${esc(primeiro(fByKey(k)))}</b><span>Folga</span></div>`))
      .concat(au.map(x => { const a = ausInfo(x.tipo); return `<div class="ls-i" style="background:${a.bg};color:${a.text};border-color:${a.border}"><b>${esc(primeiro(fByKey(x.key)))}</b><span>${a.icon} ${esc(a.label)}</span></div>`; }));
    out += `<button class="ls-d${d===today?' ls-d--hoje':''}${today>0&&d<today?' ls-d--passou':''}${dd.type==='holiday'?' ls-d--hol':''}" id="ls-${d}" onclick="abrirDia(${d})">
      <div class="ls-d__data"><b>${d}</b><span>${WDAYS[dow]}</span></div>
      <div class="ls-d__corpo">${dd.type==='holiday'?`<div class="ls-hol">🎉 ${esc(dd.label||'Feriado')}</div>`:''}${itens.length ? `<div class="ls-itens">${itens.join('')}</div>` : '<div class="ls-vazio">Sem ninguém escalado</div>'}</div>
    </button>`;
  }
  return `<div class="vw vw-lista">${out}</div><p class="vw-dica">Toque em um dia para ver todos os detalhes.</p>`;
}

// Folha de detalhes do dia (substitui a "expansão" que cortava informações no celular)
window.abrirDia = d => {
  if (!diaCtx) return;
  const { days, y, m, fw, inSetor, isF, filter, setor } = diaCtx;
  const dd = days[d] || {}, dow = new Date(y, m, d).getDay();
  const sh = (dd.shifts || []).filter(s => isF ? s.key === filter : inSetor(s.key));
  const fo = (dd.folgam || []).filter(k => isF ? k === filter : inSetor(k));
  const au = (dd.ausencias || []).filter(x => isF ? x.key === filter : inSetor(x.key));
  const dur = time => { const p = String(time).match(/(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/); if (!p) return ''; let mi = (+p[3]*60 + +p[4]) - (+p[1]*60 + +p[2]); if (mi <= 0) mi += 1440; return `${Math.floor(mi/60)}h${mi%60 ? String(mi%60).padStart(2,'0') : ''}`; };
  const linha = (f, dir, extra) => `<div class="ds-p"><span class="ds-dot" style="background:${f.bg};border-color:${f.border}"></span><div class="ds-p__n">${esc(f.label.split(' ').map(capFirst).join(' '))}<small>${esc(setorDe(f))}</small></div><div class="ds-p__t">${dir}${extra||''}</div></div>`;
  let body = '';
  if (dd.type === 'holiday') body += `<div class="ds-hol">🎉 ${esc(dd.label || 'Feriado')}</div>`;
  body += sh.length ? `<div class="ds-sec">Trabalham (${sh.length})</div>` + sh.map(s => linha(fByKey(s.key), `<b>${esc(s.time)}</b>`, dur(s.time) ? `<small>${dur(s.time)}</small>` : '')).join('') : '';
  body += fo.length ? `<div class="ds-folga-box"><div class="ds-folga-box__h">DE FOLGA <em>${fo.length}</em></div>` + fo.map(k => { const f = fByKey(k); return `<div class="ds-folga-row"><span class="ds-folga-row__n">${esc(f.label.split(' ').map(capFirst).join(' '))}<small>${esc(setorDe(f))}</small></span><span class="ds-folga-row__t">FOLGA</span></div>`; }).join('') + `</div>` : '';
  body += au.length ? `<div class="ds-sec">Ausências (${au.length})</div>` + au.map(x => { const a = ausInfo(x.tipo); return linha(fByKey(x.key), `<b>${a.icon} ${esc(a.label)}</b>`); }).join('') : '';
  if (!sh.length && !fo.length && !au.length) body += '<p class="ds-vazio">Ninguém escalado neste dia.</p>';
  let el = document.getElementById('dia-sheet');
  if (!el) { el = document.createElement('div'); el.id = 'dia-sheet'; el.className = 'ds-ov'; el.onclick = e => { if (e.target === el) fecharDia(); }; document.body.appendChild(el); }
  el.innerHTML = `<div class="ds" role="dialog" aria-modal="true" aria-label="Detalhes do dia ${d}">
    <div class="ds-grab"></div>
    <div class="ds-head"><div><b>${DIAS_EXT[dow][0].toUpperCase()+DIAS_EXT[dow].slice(1)}, ${d}</b><span>${MONTHS[m]} ${y}${!isF && setor !== 'todos' ? ' · setor ' + esc(setor) : ''}</span></div>
      <button class="ds-x" onclick="fecharDia()" aria-label="Fechar">✕</button></div>
    <div class="ds-body">${body}</div></div>`;
  el.style.display = 'flex'; document.body.classList.add('ds-aberto');
  // o dia "cresce" a partir da célula tocada
  const cel = [...document.querySelectorAll('.cal-day:not(.cal-day--empty)')].find(c => parseInt(c.querySelector('.cal-day__num')?.textContent, 10) === d)
           || document.getElementById('ls-' + d) || document.querySelector('.sw-c[onclick="abrirDia(' + d + ')"]');
  const card = el.querySelector('.ds');
  if (cel && card) { const r = cel.getBoundingClientRect(); card.style.setProperty('--ox', (r.left + r.width/2 - innerWidth/2) + 'px'); card.style.setProperty('--oy', (r.top + r.height/2 - innerHeight/2) + 'px'); }
};
window.fecharDia = () => { const el = document.getElementById('dia-sheet'); if (el) el.style.display = 'none'; document.body.classList.remove('ds-aberto'); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') window.fecharDia(); });

window.setVisao = v => { esconderDica(); visao = v; render(); };   // vale só nesta visita
window.setSemana = i => { semana = i; render(); };

// avisos: "vire o celular" e "há mais de uma visão"
function esconderDica() {   // lembrete de tela (não é dado pessoal): uma vez dispensado, não volta mais neste aparelho
  document.getElementById('dica-visoes')?.remove();
  try { localStorage.setItem('lr_dica_visoes','1'); sessionStorage.setItem('lr_dica_visoes','1'); } catch(e) {}
}
function dicaVisoes(main) {
  let jaVi = false; try { jaVi = !!localStorage.getItem('lr_dica_visoes') || !!sessionStorage.getItem('lr_dica_visoes'); } catch(e) {}
  if (jaVi || document.getElementById('dica-visoes')) return;
  const d = document.createElement('div'); d.id = 'dica-visoes'; d.className = 'dica'; d.setAttribute('role', 'note');
  d.innerHTML = '<span class="dica__i">💡</span><span><b>Novidade:</b> você pode ver a escala de 3 jeitos — <b>Semana</b>, <b>Mês</b> ou <b>Lista</b>. Toque nas abas acima para trocar.</span><button type="button" aria-label="Entendi">Entendi</button>';
  d.querySelector('button').onclick = () => esconderDica();
  const tabs = main.querySelector('.vw-tabs'); if (tabs) tabs.after(d);
}
(function dicaGirar() {
  const mq = window.matchMedia('(orientation: landscape) and (max-height: 520px)');
  const upd = () => {
    let el = document.getElementById('dica-girar');
    if (mq.matches && !sessionStorage.getItem('lr_girar_off')) {
      if (!el) { el = document.createElement('div'); el.id = 'dica-girar'; el.className = 'dica-girar'; el.setAttribute('role', 'status');
        el.innerHTML = '<span class="dica-girar__ic">⟳</span><span>Vire o celular para a <b>vertical</b> para ver melhor.</span><button type="button" aria-label="Fechar aviso">✕</button>';
        el.querySelector('button').onclick = () => { try { sessionStorage.setItem('lr_girar_off','1'); } catch(e) {} el.remove(); };
        document.body.appendChild(el); }
    } else if (el) el.remove();
  };
  (mq.addEventListener ? mq.addEventListener('change', upd) : mq.addListener(upd)); window.addEventListener('load', upd);
})();

// ── Render ──────────────────────────────────
async function render() {
  const y = now.getFullYear(), m = now.getMonth();
  const main = document.getElementById('main');
  main.innerHTML = '<div class="loading-state"><div class="spinner"></div> Carregando…</div>';

  const data = await loadMonth();
  const monthStr = `${MONTHS[m]} ${y}`;
  document.getElementById('hdr-month').textContent = monthStr;

  if (!data) {
    main.innerHTML = `<div class="no-sched">
      <div class="no-sched__icon">📅</div>
      <div class="no-sched__title">Escala de ${MONTHS[m]} não disponível</div>
      <div class="no-sched__desc">A escala ainda não foi publicada. Fale com o gestor.</div>
    </div>`;
    return;
  }

  const days    = data.days || {};
  const dim     = new Date(y,m+1,0).getDate();
  const fw      = new Date(y,m,1).getDay();
  const today   = now.getDate();
  const isF     = filter !== 'todos';
  const aFund   = isF ? fByKey(filter) : null;

  // Compute per-person stats
  const offDays = [];
  let tShifts=0, tOff=0, feriados=0;
  for (let d=1; d<=dim; d++) {
    const dd=days[d]||{};
    if (dd.type==='holiday') feriados++;
    const sh=(dd.shifts||[]).filter(s=>!isF||s.key===filter);
    const fo=(dd.folgam||[]).filter(k=>!isF||k===filter);
    tShifts+=sh.length; tOff+=fo.length;
    if (isF && fo.length) offDays.push(d);
  }

  const allVis = funcs.filter(f =>
    Object.values(days).some(d =>
      (d.shifts||[]).some(s=>s.key===f.key) || (d.folgam||[]).includes(f.key)
    )
  );
  // Setores presentes na escala; se o setor salvo não existe mais, volta para "todos"
  const setores = [...new Set(allVis.map(setorDe))].sort((a,b)=>a.localeCompare(b,'pt'));
  if (setor !== 'todos' && !setores.includes(setor)) setor = 'todos';
  // Sem opção "Todos": o colaborador sempre vê um setor (o primeiro, se ainda não escolheu)
  if (setores.length > 1 && setor === 'todos') setor = setores[0];
  if (setores.length > 1 && setor !== 'todos' && !setores.includes(setor)) setorOk = false;
  // Primeira vez: pergunta o setor antes de mostrar a escala (evita ver a escala de outro setor sem querer)
  if (setores.length > 1 && !setorOk) {
    const cnt = n => allVis.filter(f => setorDe(f) === n).length;
    main.innerHTML = `<div class="setor-ask" role="group" aria-label="Escolha seu setor">
      <div class="setor-ask__t">Qual é o seu setor?</div>
      <p class="setor-ask__p">Toque no seu setor para ver só a escala de quem trabalha com você.<br>Dá para trocar depois, quando quiser.</p>
      <div class="setor-ask__btns">${setores.map(n=>`<button class="setor-ask__btn" onclick="setSetor(${JSON.stringify(n).replace(/"/g,'&quot;')})">${setorIcone(n)}<span>${n}</span><small>${cnt(n)} ${cnt(n)===1?'pessoa':'pessoas'}</small></button>`).join('')}</div>
    </div>`;
    return;
  }
  const inSetor = k => setor === 'todos' || setorDe(funcs.find(f=>f.key===k)) === setor;
  const visFuncs = allVis.filter(f => setor === 'todos' || setorDe(f) === setor);

  if (!visao) visao = 'mes';   // sempre abre no calendário do mês; Semana/Lista só se o colaborador escolher
  let h = '';

  // Stats row
  h += `<div class="stats">
    <div class="stat">
      <div class="stat__label">Mês</div>
      <div class="stat__value stat__value--word">${MONTHS[m]}</div>
    </div>
    <div class="stat">
      <div class="stat__label">Dias</div>
      <div class="stat__value">${dim}</div>
    </div>
    <div class="stat">
      <div class="stat__label">Semanas</div>
      <div class="stat__value">${Math.ceil(dim/7)}</div>
    </div>
    <div class="stat">
      <div class="stat__label">Feriados</div>
      <div class="stat__value">${feriados}</div>
    </div>
  </div>`;

  // Setor: o colaborador escolhe o setor dele e só vê aquela escala
  if (setores.length > 1) {
    const cnt = n => allVis.filter(f => setorDe(f) === n).length;
    h += `<div class="setor-bar" role="group" aria-label="Escolha seu setor">
      <span class="setor-bar__lbl">Meu setor</span>
      <div class="setor-pills">
        ${setores.map(n=>`<button class="setor-pill ${setor===n?'setor-pill--on':''}" onclick="setSetor(${JSON.stringify(n).replace(/"/g,'&quot;')})">${setorIcone(n)} ${n} <small>${cnt(n)}</small></button>`).join('')}
      </div>
    </div>`;
  }

  // Filter pills
  h += `<div class="filter-bar">
    <span class="filter-bar__lbl">Ver</span>
    <div class="filter-pills">
      <button class="pill ${!isF?'pill--on':''}" onclick="setFilter('todos')">Todos</button>
      ${visFuncs.map(f=>`
        <button class="pill ${filter===f.key?'pill--on':''}" onclick="setFilter('${f.key}')">
          <span class="pill__dot" style="background:${f.bg};border-color:${f.border}"></span>
          ${f.label.split(' ').map(capFirst).join(' ')}
        </button>`).join('')}
    </div>
  </div>`;

  // Profile panel
  if (isF && aFund) {
    const ini = aFund.label.split(' ').map(w=>w[0]).slice(0,2).join('');
    const free = Math.max(0, dim - feriados - tShifts - tOff);
    h += `<div class="profile">
      <div class="profile__head">
        <div class="profile__who">
          <div class="profile__avatar" style="background:${aFund.bg};color:${aFund.text};border:2px solid ${aFund.border}">${ini}</div>
          <div>
            <div class="profile__name" style="color:${aFund.text}">${aFund.label.split(' ').map(capFirst).join(' ')}</div>
            <div class="profile__month">${monthStr}</div>
          </div>
        </div>
        <button class="profile__close" onclick="setFilter('todos')">✕</button>
      </div>
      <div class="profile__stats">
        <div class="profile__stat">
          <div class="profile__stat-v" style="color:${aFund.text}">${tShifts}</div>
          <div class="profile__stat-l">Turnos</div>
        </div>
        <div class="profile__stat profile__stat--off">
          <div class="profile__stat-v">${tOff}</div>
          <div class="profile__stat-l">Folgas</div>
        </div>
        <div class="profile__stat">
          <div class="profile__stat-v" style="color:var(--muted);font-size:1.5rem">${free}</div>
          <div class="profile__stat-l">Dias livres</div>
        </div>
      </div>
      ${offDays.length ? `
        <div class="profile__off-strip">
          <div class="profile__off-title">Dias de folga</div>
          <div class="profile__off-days">
            ${offDays.map(d=>{
              const wd=WDAYS[new Date(y,m,d).getDay()];
              return `<div class="off-day"><span>${d}</span><span class="off-day__wd">${wd}</span></div>`;
            }).join('')}
          </div>
        </div>` : ''}
    </div>`;
  }

  // Visões (Semana / Mês / Lista) — a do Mês continua no HTML sempre (é ela que a impressão usa)
  const pessoasVw = isF ? [aFund] : visFuncs;
  diaCtx = { days, y, m, fw, dim, inSetor, isF, filter, setor };
  h += abas(visao);
  if (visao === 'semana') h += viewSemana({ days, dim, fw, today, pessoas: pessoasVw, y, m });
  if (visao === 'lista')  h += viewLista({ days, dim, fw, today, y, m, inSetor, isF, filter });

  // Calendar
  h += `<div class="print-header">
    <div class="print-header__title">La Rose · ${lojaData.label}</div>
    <div class="print-header__sub">Escala de ${monthStr}</div>
  </div>
  <div class="calendar">
    ${WDAYS.map((w,i)=>`<div class="cal-wday ${i===0||i===6?'cal-wday--we':''}">${w}</div>`).join('')}
    ${Array(fw).fill('<div class="cal-day cal-day--empty"></div>').join('')}`;

  for (let d=1; d<=dim; d++) {
    const dd      = days[d]||{};
    const isToday = d===today;
    const isPast  = today>0 && d<today;
    const myShifts= (dd.shifts||[]).filter(s=>!isF||s.key===filter);
    const myOff   = (dd.folgam||[]).filter(k=>!isF||k===filter);
    const iAmOff  = isF && myOff.length>0;
    const iAmWork = isF && myShifts.length>0;

    let cls = 'cal-day';
    if (isToday)           cls += ' cal-day--today';
    else if (isPast)       cls += ' cal-day--past';
    if (dd.type==='holiday')cls += ' cal-day--hol';
    if (iAmOff)            cls += ' cal-day--off';
    else if (iAmWork)      cls += ' cal-day--work';

    h += `<div class="${cls}">
      <div class="cal-day__num">${d}${isToday?'<span class="today-pip">HOJE</span>':''}</div>`;

    // Feriado: mostra label MAS continua renderizando turnos e folgas normalmente
    if (dd.type==='holiday') {
      h += `<div class="hol-label">🎉 ${dd.label||'Feriado'}</div>`;
    }

    if (iAmOff) {
      h += `<div class="off-hero">
        <div class="off-hero__text">Folga</div>
        <div class="off-hero__name">${capFirst(aFund.label.split(' ')[0])}</div>
      </div>`;
    } else if (isF) {
      myShifts.forEach(s=>{
        const f=fByKey(s.key);
        h+=`<div class="chip chip--hero" style="background:${f.bg};color:${f.text};border-color:${f.border}">
          <span class="chip__n">${capFirst(f.label.split(' ')[0])}</span>
          <span class="chip__t">${s.time}</span>
        </div>`;
      });
      (dd.ausencias||[]).filter(a=>a.key===filter).forEach(a=>{
        const aus=AUSENCIAS.find(x=>x.key===a.tipo)||{icon:'📋',bg:'#f1f5f9',text:'#475569',label:a.tipo};
        h+=`<div class="ausencia-badge ausencia-badge--hero" style="background:${aus.bg};color:${aus.text};border-color:${aus.border}">
          <span style="font-size:.875rem">${aus.icon}</span>
          <span>${aus.label}</span>
        </div>`;
      });
    } else {
      (dd.shifts||[]).filter(s=>inSetor(s.key)).forEach(s=>{
        const f=fByKey(s.key);
        h+=`<div class="chip" style="background:${f.bg};color:${f.text};border-color:${f.border}">
          <span class="chip__n">${capFirst(f.label.split(' ')[0])}</span>
          <span class="chip__t">${s.time}</span>
        </div>`;
      });
      (dd.folgam||[]).filter(inSetor).forEach(k=>{
        const f=fByKey(k);
        h+=`<div class="off-badge" style="background:var(--green);border-color:var(--green)">FOLGA: ${capFirst(f.label.split(' ')[0])}</div>`;
      });
      (dd.ausencias||[]).filter(a=>(!isF||a.key===filter) && inSetor(a.key)).forEach(a=>{
        const f=fByKey(a.key);
        const aus=AUSENCIAS.find(x=>x.key===a.tipo)||{icon:'📋',bg:'#f1f5f9',text:'#475569',border:'#e2e8f0',label:a.tipo};
        h+=`<div class="ausencia-badge" style="background:${aus.bg};color:${aus.text};border-color:${aus.border}">${aus.icon} ${capFirst(f.label.split(' ')[0])}</div>`;
      });
      // resumo para celular em pé: números grandes e legíveis; toque abre o detalhe
      const nT=(dd.shifts||[]).filter(s=>inSetor(s.key)).length, nF=(dd.folgam||[]).filter(inSetor).length, nA=(dd.ausencias||[]).filter(a=>inSetor(a.key)).length;
      if (nT||nF||nA) h += `<div class="cal-sum">${nT?`<span class="cs-t"><i></i>${nT}</span>`:''}${nF?`<span class="cs-f"><i></i>${nF}</span>`:''}${nA?`<span class="cs-a"><i></i>${nA}</span>`:''}</div>`;
    }
    h += `</div>`;
  }

  h += `</div>
  <div class="legend">
    <span class="legend__lbl">Legenda</span>
    <div class="legend__items">
      ${visFuncs.map(f=>`
        <div class="legend__item">
          <div class="legend__sw" style="background:${f.bg};border-color:${f.text}"></div>
          ${f.label}
        </div>`).join('')}
      <div class="legend__off" style="background:var(--green);border-color:var(--green)">Folga</div>
      ${AUSENCIAS.map(a=>`
        <div class="legend__item legend__item--aus" style="background:${a.bg};color:${a.text};border-color:${a.border}">
          <span>${a.icon}</span>${a.label}
        </div>`).join('')}
    </div>
  </div>`;

  main.innerHTML = h;
  main.dataset.visao = visao;
  dicaVisoes(main);
  if (visao === 'lista' && today > 0 && !main._rolou) { main._rolou = true; setTimeout(() => document.getElementById('ls-' + today)?.scrollIntoView({ block: 'center' }), 60); }
  // quantidade máxima de itens em um dia: o CSS de impressão usa para caber tudo em 1 folha
  const calEl = main.querySelector('.calendar');
  if (calEl) calEl.dataset.rows = Math.ceil((fw + dim) / 7);
  if (calEl) calEl.dataset.pmax = Math.max(0, ...[...calEl.querySelectorAll('.cal-day')].map(c => c.querySelectorAll('.chip,.off-badge,.ausencia-badge,.off-hero').length));
}

// ── Controls ────────────────────────────────
window.setFilter = key => { filter=key; cache={}; render(); };
window.setSetor  = v => {
  setor = v; filter = 'todos'; setorOk = true;
  setorGuardar(lojaId, v);
  render();
};

window.exportPDF = () => {
  // Ensure print header has store + month info
  let ph = document.querySelector('.print-header');
  if (ph) {
    ph.querySelector('.print-header__title').textContent =
      `La Rose · ${lojaData ? lojaData.label : ''}`;
    ph.querySelector('.print-header__sub').textContent =
      `Escala de ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  }
  const prev = document.title;
  document.title = `Escala-LaRose-${MONTHS[now.getMonth()]}-${now.getFullYear()}`;
  window.print();
  document.title = prev;
};

// ── Day tap expand — 1 tap expands, 1 tap on same day collapses ──
// Uses native click event — browser handles tap vs scroll distinction
let _expandedDay = null;

function setupDayTap() {
  // Only register once, on document — survives render() replacing innerHTML
  if (document._dayTapReady) return;
  document._dayTapReady = true;

  document.addEventListener('click', e => {
    const cell = e.target.closest('.cal-day:not(.cal-day--empty)');
    if (cell && window.matchMedia('(max-width: 900px)').matches) {
      const n = parseInt(cell.querySelector('.cal-day__num')?.textContent, 10);
      if (n) { window.abrirDia(n); return; }
    }

    // Tapped outside calendar — collapse
    if (!cell) {
      if (_expandedDay) {
        _expandedDay.classList.remove('cal-day--expanded');
        _expandedDay = null;
      }
      return;
    }

    // Same day tapped — collapse
    if (_expandedDay === cell) {
      cell.classList.remove('cal-day--expanded');
      _expandedDay = null;
      return;
    }

    // Different day — collapse old, expand new
    if (_expandedDay) _expandedDay.classList.remove('cal-day--expanded');
    cell.classList.add('cal-day--expanded');
    _expandedDay = cell;
  });
}

// ── Boot ────────────────────────────────────
setupDayTap();
buildSelector();
// Link direto da loja (ex.: index.html?loja=loja2) — pula a tela de escolher loja
{
  const q = new URLSearchParams(location.search).get('loja');
  if (LOJAS.some(l => l.id === q)) selectStore(q);
  else if (LOJAS.length === 1) selectStore(LOJAS[0].id);      // só há uma loja ativa: não precisa escolher
  if (LOJAS.length === 1) document.querySelectorAll('.ha-btn--store').forEach(b => b.style.display = 'none');
}
// Always start at store selector — user must choose each visit


// Service worker: registrado em js/pwa.js (com aviso de versão nova)
