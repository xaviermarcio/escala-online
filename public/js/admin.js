// ─────────────────────────────────────────────
//  La Rose Escala · Admin
// ─────────────────────────────────────────────
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getFirestore, doc, getDoc, setDoc, deleteDoc, collection, getDocs, addDoc, query, orderBy, limit }
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail }
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { FIREBASE_CONFIG, LOJAS, FUNCIONARIOS, TURNOS_PADRAO, FERIADOS_DF, CLT, AUSENCIAS }
  from './firebase-config.js';
import { SETORES_PADRAO, SETOR_SEM, setorDe, setorIcone } from './setores.js';
import { parseHorario, avisosDuracao, previa, fmtDur } from './horario.js';

// ── Init ─────────────────────────────────────
const app  = initializeApp(FIREBASE_CONFIG);
const db   = getFirestore(app);
const auth = getAuth(app);

const ML = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho',
            'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const MS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const WD = ['DOM','SEG','TER','QUA','QUI','SEX','SÁB'];
const now = new Date();

// ── State ─────────────────────────────────────
let vY = now.getFullYear(), vM = now.getMonth();
let turnosAtivos = [...TURNOS_PADRAO]; // mutable local copy, loaded from Firestore
let lojaId = LOJAS[0].id;
let funcs  = FUNCIONARIOS[lojaId];
let sched  = {}, schedSnap = {}, meta = {};
let pubM   = new Set(), draftM = new Set();
let dragType = null, dragData = null, pendingDrop = null;
let editorMode = 'drag';
let holEditDay = null;
let userEmail  = '';
let ferCache   = {};
let pendingFer = [];
let selCopyKey = null;
let patternState = {};
let setorAdmin = 'todos';                       // filtro de setor no editor
const setoresDaEquipe = () => [...new Set(funcs.map(setorDe))];
const funcsVis = () => setorAdmin==='todos' ? funcs : funcs.filter(f => setorDe(f)===setorAdmin);
const isMobileUI = () => window.matchMedia('(max-width: 900px)').matches;
const abrev = f => { const n = f.label.split(' ')[0]; return n.charAt(0).toUpperCase() + n.slice(1,4).toLowerCase(); };
const hojeHora = () => new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});

// ── Helpers ───────────────────────────────────
const mKey   = (y,m) => `${y}-${String(m+1).padStart(2,'0')}`;

// Parse hours from shift string "08:00–16:20" → minutes
function shiftMinutes(timeStr) {
  if (!timeStr) return 0;
  const parts = timeStr.split(/[–\-]/);
  if (parts.length < 2) return 0;
  const [sh,sm] = parts[0].trim().split(':').map(Number);
  const [eh,em] = parts[1].trim().split(':').map(Number);
  if (isNaN(sh)||isNaN(eh)) return 0;
  let mins = (eh*60+em) - (sh*60+sm);
  if (mins < 0) mins += 1440; // overnight
  return mins;
}
// Standard shift is 8h20 (500 min) — CLT base
const BASE_SHIFT_MINS = 500;

// ── Regime 5x2 (vigente a partir de 16/12/2026) ──
// Valores podem ser sobrescritos em firebase-config.js (CLT.inicio5x2, CLT.baseTurnoMin5x2...)
const R5X2_INICIO   = new Date(...(CLT.inicio5x2 || '2026-12-16').split('-').map((n,i)=>i===1?+n-1:+n));
const R5X2_BASE_MIN = CLT.baseTurnoMin5x2 ?? 480;   // 8h/dia — confirmar com contabilidade
const R5X2_FOLGAS   = CLT.folgasPorSemana5x2 ?? 2;  // folgas em QUAISQUER dias da semana
const R5X2_MAX_DIAS = 7 - R5X2_FOLGAS;              // máx. dias trabalhados por semana
const is5x2   = (y,m,d) => new Date(y,m,d) >= R5X2_INICIO;
const baseMin = (y,m,d) => is5x2(y,m,d) ? R5X2_BASE_MIN : BASE_SHIFT_MINS;
const col    = id => `escalas_${id}`;
const fByKey = k => funcs.find(x => x.key===k) || { bg:'#f1f5f9', text:'#475569', border:'#e2e8f0', label:k, key:k };
const lojaInfo = () => LOJAS.find(l => l.id===lojaId);

// ── Toast ─────────────────────────────────────
// toast(msg)               → informação
// toast(msg, 'ok'|'err'|'warn') → feedback colorido com ícone (erros ficam mais tempo)
window.toast = (msg, a, b) => {
  const type = typeof a === 'string' ? a : 'info';
  const dur  = typeof a === 'number' ? a : (b || (type==='err' ? 5200 : type==='warn' ? 4200 : 2800));
  const icon = { ok:'✓', err:'✕', warn:'⚠', info:'' }[type];
  const t = document.createElement('div');
  t.className = `toast toast--${type}`;
  t.setAttribute('role', type==='err' ? 'alert' : 'status');
  t.textContent = icon ? `${icon}  ${msg}` : msg;
  document.querySelectorAll('.toast').forEach(x => x.remove());   // um aviso por vez
  document.body.appendChild(t);
  setTimeout(() => {
    t.style.animation = 'toastOut .2s ease forwards';
    setTimeout(() => t.remove(), 220);
  }, dur);
};

// ── Compartilhar link da escala ───────────────
// Link direto para a loja (pula a tela de escolher loja no celular do funcionário)
const DOMINIO_PUBLICO = 'https://larose-escala.web.app/';
const linkPublico = () => {
  const base = /^(localhost|127\.)/.test(location.hostname) ? location.href : DOMINIO_PUBLICO;
  return new URL(`index.html?loja=${lojaId}`, base).href;
};
function msgCompartilhar() {
  return `📅 Escala de ${ML[vM]} ${vY} — ${lojaInfo().nome}\nJá está disponível para consulta:\n${linkPublico()}`;
}
window.openShare = fresh => {
  if (!meta.published) { toast('Publique a escala antes de compartilhar o link.', 'warn'); return; }
  document.getElementById('share-title').textContent = fresh ? '✓ Escala publicada!' : 'Compartilhar escala';
  document.getElementById('share-sub').textContent =
    `${ML[vM]} ${vY} · ${lojaInfo().nome}. Envie o link para a equipe — ele abre direto na escala desta loja.`;
  document.getElementById('share-link').value = linkPublico();
  document.getElementById('share-msg').value  = msgCompartilhar();
  document.getElementById('share-native').style.display = navigator.share ? '' : 'none';
  renderShareSetores();
  document.getElementById('share-modal').style.display = 'flex';
};
// links por setor: abrem a escala já no setor certo (o funcionário não precisa escolher)
function linkSetor(n) { return linkPublico() + '&setor=' + encodeURIComponent(n); }
function renderShareSetores() {
  const box = document.getElementById('share-setores'); if (!box) return;
  const nomes = [...new Set(funcs.map(setorDe))];
  if (nomes.length < 2) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="sec-label">Link por setor (abre direto na escala do setor)</div>' +
    nomes.map(n => `<div class="share-setor"><span>${setorIcone(n)} ${n}</span><button type="button" class="btn btn--ghost btn--sm" data-setor="${String(n).replace(/"/g,'&quot;')}">Copiar link</button><button type="button" class="btn btn--success btn--sm" data-wa="${String(n).replace(/"/g,'&quot;')}">WhatsApp</button></div>`).join('');
  box.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.setor) { const ok = await copiar(linkSetor(b.dataset.setor)); toast(ok ? `Link do setor ${b.dataset.setor} copiado!` : 'Não foi possível copiar.', ok ? 'ok' : 'err'); }
    if (b.dataset.wa) { const n = b.dataset.wa; window.open('https://wa.me/?text=' + encodeURIComponent(`📅 Escala de ${ML[vM]} ${vY} — setor ${n}\n${linkSetor(n)}`), '_blank', 'noopener'); }
  };
}
window.closeShare = () => { document.getElementById('share-modal').style.display = 'none'; };
async function copiar(txt) {
  try { await navigator.clipboard.writeText(txt); return true; }
  catch (e) {
    const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} t.remove(); return ok;
  }
}
window.shareCopyLink = async () => { const ok = await copiar(linkPublico()); toast(ok ? 'Link copiado!' : 'Não foi possível copiar. Selecione e copie manualmente.', ok ? 'ok' : 'err'); };
window.shareCopyMsg  = async () => { const ok = await copiar(document.getElementById('share-msg').value); toast(ok ? 'Mensagem copiada!' : 'Não foi possível copiar.', ok ? 'ok' : 'err'); };
window.shareWhats    = () => window.open('https://wa.me/?text=' + encodeURIComponent(document.getElementById('share-msg').value), '_blank', 'noopener');
window.shareNative   = () => navigator.share({ title: 'Escala La Rose', text: document.getElementById('share-msg').value }).catch(() => {});

// ── Auth ──────────────────────────────────────
onAuthStateChanged(auth, user => {
  if (user) {
    userEmail = user.email;
    window.__userEmail = user.email;
    document.querySelectorAll('.js-user-email').forEach(el => el.textContent = user.email);
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('app-screen').style.display   = 'block';
    buildLojaTabs(lojaId);
    loadTurnos();
    // Equipe salva no Firestore precisa estar pronta ANTES do 1º render
    loadFuncsFromDB(lojaId)
      .then(() => loadIdx())
      .then(() => loadMonth());
  } else {
    document.getElementById('login-screen').style.display = 'flex';
    document.getElementById('app-screen').style.display   = 'none';
  }
});

window.doLogin = async () => {
  const em  = document.getElementById('inp-email').value.trim();
  const pw  = document.getElementById('inp-pass').value;
  const btn = document.getElementById('btn-login');
  const err = document.getElementById('login-error');
  err.textContent = '';
  btn.innerHTML = '<div class="spinner" style="width:16px;height:16px;border-top-color:#fff;margin:0 auto"></div>';
  btn.disabled  = true;
  try { await signInWithEmailAndPassword(auth, em, pw); }
  catch(e) {
    const msgs = {
      'auth/invalid-credential':   'E-mail ou senha incorretos. Confira e tente de novo.',
      'auth/invalid-email':        'Digite um e-mail válido.',
      'auth/too-many-requests':    'Muitas tentativas. Aguarde alguns minutos ou use “Esqueci minha senha”.',
      'auth/network-request-failed':'Sem internet. Verifique a conexão e tente de novo.',
      'auth/user-disabled':        'Este acesso foi desativado. Fale com o responsável pelo sistema.',
    };
    err.textContent = msgs[e.code] || 'Não foi possível entrar. Tente novamente.';
    btn.innerHTML = 'Entrar'; btn.disabled = false;
  }
};
window.doLogout = () => { if (confirm('Sair do painel administrativo?')) signOut(auth); };
window.doReset = async () => {
  const em  = document.getElementById('inp-email').value.trim();
  const err = document.getElementById('login-error');
  err.className = 'login-error';
  if (!em) { err.textContent = 'Digite seu e-mail acima e toque em “Esqueci minha senha” de novo.'; return; }
  try {
    await sendPasswordResetEmail(auth, em);
    err.className = 'login-error login-error--ok';
    err.textContent = 'Se este e-mail tiver acesso, enviamos um link para criar uma nova senha.';
  } catch(e) { err.textContent = 'Não foi possível enviar. Confira o e-mail digitado.'; }
};
document.getElementById('inp-pass').addEventListener('keydown', e => { if(e.key==='Enter') doLogin(); });

// ── Loja tabs ─────────────────────────────────
function buildLojaTabs(id) {
  document.getElementById('loja-tabs').innerHTML = LOJAS.map(l =>
    `<button class="loja-tab ${l.id===id?'loja-tab--active':''}" onclick="switchLoja('${l.id}')">${l.nome}</button>`
  ).join('');
  lojaId = id; funcs = FUNCIONARIOS[id];
  document.body.classList.toggle('one-loja', LOJAS.length < 2);   // uma loja só: o nome vira só um rótulo, sem botão
  const loja = lojaInfo();
  const hdr  = document.getElementById('admin-header');
  hdr.style.background = loja.colorDark;
  document.documentElement.style.setProperty('--loja-color',  loja.color);
  document.documentElement.style.setProperty('--loja-dark',   loja.colorDark);
  document.documentElement.style.setProperty('--loja-light',  loja.colorLight);
  document.documentElement.style.setProperty('--loja-border', loja.colorBorder);
  buildDragPanel();
}
window.switchLoja = async id => {
  lojaId = id; funcs = FUNCIONARIOS[id];
  pubM   = new Set(); draftM = new Set();
  sched  = {}; meta  = {};
  buildLojaTabs(id);
  await loadFuncsFromDB(id);          // equipe salva da nova loja
  if (lojaId !== id) return;          // usuário trocou de loja de novo
  await loadIdx();
  loadMonth();
};

// ── Firestore ─────────────────────────────────
async function loadIdx() {
  try {
    const snap = await getDocs(collection(db, col(lojaId)));
    snap.docs.forEach(d => {
      const data = d.data();
      if (data.published) { pubM.add(d.id); draftM.delete(d.id); }
      else draftM.add(d.id);
    });
    renderMonthGrid();
  } catch(e) { console.error(e); }
}

async function loadMonth() {
  try {
    const snap = await getDoc(doc(db, col(lojaId), mKey(vY,vM)));
    if (snap.exists()) { const d=snap.data(); sched=d.days||{}; meta={published:d.published||false}; }
    else { sched={}; meta={}; }
  } catch(e) { sched={}; meta={}; }
  schedSnap = JSON.parse(JSON.stringify(sched));
  renderEditor(); renderSidebar(); runCltChecks(); loadFerBanner();
}

window.saveSchedule = async (pub) => {
  const key  = mKey(vY,vM);
  const stat = document.getElementById('save-status');
  stat.innerHTML = '<div class="spinner spinner--sm"></div>';
  const diff = buildDiff(schedSnap, sched);
  try {
    await setDoc(doc(db, col(lojaId), key), {
      days: sched, published: pub,
      updatedAt: new Date().toISOString(), year: vY, month: vM,
    });
    if (diff.length) {
      await addDoc(collection(db, `historico_${lojaId}`), {
        action: pub ? 'Publicar' : 'Rascunho',
        month: key, year: vY, monthIdx: vM,
        user: userEmail, ts: new Date().toISOString(), changes: diff,
      });
    }
    schedSnap = JSON.parse(JSON.stringify(sched));
    meta.published = pub;
    if (pub) { pubM.add(key); draftM.delete(key); }
    else     { draftM.add(key); pubM.delete(key); }
    renderMonthGrid(); renderSidebar();
    stat.textContent = pub ? '✓ Publicado' : '✓ Salvo';
    if (pub) openShare(true);
    else toast('Rascunho salvo (os funcionários não veem ainda).', 'ok');
    setTimeout(() => stat.textContent='', 3500);
  } catch(e) { stat.textContent = '✕ Erro'; toast('NÃO salvou. Verifique a internet e tente de novo.', 'err'); }
};

window.publishToggle = () => {
  if (meta.published) { if(confirm('Despublicar? Funcionários deixarão de ver.')) saveSchedule(false); }
  else if (confirm(`Publicar a escala de ${ML[vM]} ${vY} (${lojaInfo().nome})?\n\nOs funcionários passarão a ver esta escala no celular. Alterações feitas depois também ficam visíveis na hora.`)) saveSchedule(true);
};

window.clearSchedule = async () => {
  const soSetor = setorAdmin !== 'todos';
  const msg = soSetor
    ? `Apagar a escala do setor ${setorAdmin} em ${ML[vM]} ${vY}?\n\nOs outros setores NÃO serão alterados. Isso não pode ser desfeito.`
    : `Apagar TODA a escala de ${ML[vM]} ${vY} (${lojaInfo().nome}), de TODOS os setores?\n\nIsso não pode ser desfeito.`;
  if (!confirm(msg)) return;
  const key = mKey(vY,vM);
  try {
    if (soSetor) {
      const meu = k => setorDe(fByKey(k)) === setorAdmin;
      Object.keys(sched).forEach(d => {
        const x = sched[d]; if (!x) return;
        x.shifts = (x.shifts||[]).filter(t => !meu(t.key));
        x.folgam = (x.folgam||[]).filter(k => !meu(k));
        if (x.ausencias) x.ausencias = x.ausencias.filter(t => !meu(t.key));
        if (!x.type && !x.shifts.length && !x.folgam.length && !(x.ausencias||[]).length) delete sched[d];
      });
      autoSave(); renderEditor(); renderSidebar(); runCltChecks();
      toast(`Setor ${setorAdmin} limpo`, 'ok');
      return;
    }
    await deleteDoc(doc(db, col(lojaId), key));
    sched={}; meta={}; schedSnap={};
    pubM.delete(key); draftM.delete(key);
    renderMonthGrid(); renderEditor(); renderSidebar(); runCltChecks();
    toast('Mês limpo', 'ok');
  } catch(e) { toast('Não foi possível limpar o mês. Tente de novo.', 'err'); }
};

function setSaveStatus(txt, cls='') {
  const el = document.getElementById('save-status');
  if (el) { el.textContent = txt; el.className = 'save-status ' + cls; }
  const m = document.getElementById('m-save');
  if (m) { m.textContent = txt; m.className = 'm-save ' + cls; }
}
function autoSave() {
  const key = mKey(vY,vM);
  setSaveStatus('Salvando…', 'is-saving');
  setDoc(doc(db, col(lojaId), key), {
    days: sched, published: meta.published||false,
    updatedAt: new Date().toISOString(), year: vY, month: vM,
  }).then(() => {
    setSaveStatus(meta.published ? `✓ Salvo ${hojeHora()} · já visível aos funcionários` : `✓ Rascunho salvo ${hojeHora()}`, 'is-ok');
    if (!meta.published) { draftM.add(key); renderMonthGrid(); renderSidebar(); }
  }).catch(e => {
    console.error(e);
    setSaveStatus('✕ Não salvou', 'is-err');
    toast('NÃO salvou a última alteração. Verifique a internet e refaça.', 'err');
  });
}

// ── Diff ──────────────────────────────────────
function buildDiff(before, after) {
  const changes = [];
  const allDays = new Set([...Object.keys(before), ...Object.keys(after)].map(Number));
  allDays.forEach(d => {
    const b = before[d]||{}, a = after[d]||{};
    if (JSON.stringify(b) !== JSON.stringify(a)) changes.push({ day:d, before:b, after:a });
  });
  return changes;
}

function describeDay(d) {
  if (!d || !Object.keys(d).length) return 'Vazio';
  if (d.type==='holiday') return `Feriado: ${d.label||''}`;
  const s = (d.shifts||[]).map(x => `${fByKey(x.key).label.split(' ')[0]} ${x.time}`).join(', ');
  const f = (d.folgam||[]).map(k => fByKey(k).label.split(' ')[0]).join(', ');
  return [s && `Turnos: ${s}`, f && `Folgas: ${f}`].filter(Boolean).join(' · ') || 'Vazio';
}

// ── CLT ───────────────────────────────────────
function parseEndTime(str)   { const p=str.split(/[–\-]/); if(p.length<2)return null; const m=p[1].trim().match(/(\d{2}):(\d{2})/); return m?+m[1]*60+ +m[2]:null; }
function parseStartTime(str) { const m=str.match(/(\d{2}):(\d{2})/); return m?+m[1]*60+ +m[2]:null; }

// ── Validação de horários (tempo real) ────────
// Devolve avisos para UM turno. Não altera nada nem bloqueia: só explica o motivo.
// opts.rest=true inclui o descanso entre dias (usado ao digitar; a varredura do mês faz o seu próprio).
function avisosTurno(day, key, time, opts = {}) {
  const r = parseHorario(time);
  if (!r.ok) return [{ type:'err', msg:`horário “${time}” não é reconhecido (use 08:00–16:20)` }];
  const out = avisosDuracao(r.min, baseMin(vY,vM,day)).filter(a => a.type !== 'info');
  const lista = sched[day]?.shifts||[];
  const meu = opts.idx ?? lista.length - 1;   // sem índice: é o último inserido
  const outros = lista.filter((x,i) => x.key===key && i!==meu);
  outros.forEach(o => {
    const q = parseHorario(o.time); if (!q.ok) return;
    if (r.ini < q.ini + q.min && q.ini < r.ini + r.min)
      out.push({ type:'err', msg:`sobrepõe outro turno do mesmo dia (${o.time})` });
  });
  if (opts.rest) {
    const prev = (sched[day-1]?.shifts||[]).filter(x => x.key===key).map(x => parseHorario(x.time)).filter(x => x.ok);
    const next = (sched[day+1]?.shifts||[]).filter(x => x.key===key).map(x => parseHorario(x.time)).filter(x => x.ok);
    prev.forEach(q => { const d = r.ini + 1440 - ((q.ini + q.min) % 1440 || (q.ini+q.min)); const rest = r.ini + 1440 - (q.ini + q.min); if (rest < CLT.minDescansoEntreJornadas*60) out.push({ type:'err', msg:`só ${Math.max(0,Math.round(rest/60))}h de descanso após o dia ${day-1} (mín. ${CLT.minDescansoEntreJornadas}h)` }); });
    next.forEach(q => { const rest = q.ini + 1440 - (r.ini + r.min); if (rest < CLT.minDescansoEntreJornadas*60) out.push({ type:'err', msg:`só ${Math.max(0,Math.round(rest/60))}h de descanso até o dia ${day+1} (mín. ${CLT.minDescansoEntreJornadas}h)` }); });
  }
  return out;
}
// avisa (sem travar) logo depois de inserir um horário
function avisarTurno(day, key, time) {
  const av = avisosTurno(day, key, time, { rest:true });
  if (!av.length) return;
  const f = fByKey(key);
  toast(`${f.label.split(' ')[0]}, dia ${day}: ${av.map(a => a.msg).join('; ')}`, 'warn');
}
// marcas visuais nos chips (preenchidas por runCltChecks)
let marcas = {};
function aplicarMarcas() {
  document.querySelectorAll('.mw-c--warn,.mw-c--err').forEach(el => { el.classList.remove('mw-c--warn','mw-c--err'); el.removeAttribute('title'); });
  Object.entries(marcas).forEach(([k, lista]) => { const [d, key] = k.split('|'); const td = document.querySelector(`.mw-c[data-d="${d}"][data-k="${key}"]`); if (td) { td.classList.add(lista.some(x => x.type==='err') ? 'mw-c--err' : 'mw-c--warn'); td.title = lista.map(x => x.msg).join('\n'); } });
  document.querySelectorAll('.cal-chip--warn,.cal-chip--err').forEach(el => { el.classList.remove('cal-chip--warn','cal-chip--err'); el.removeAttribute('title'); el.querySelector('.cal-chip__flag')?.remove(); });
  Object.entries(marcas).forEach(([k, lista]) => {
    const [d, key] = k.split('|');
    document.querySelectorAll(`#day-${d} .cal-chip[data-k="${key}"]`).forEach(el => {
      const err = lista.some(a => a.type==='err');
      el.classList.add(err ? 'cal-chip--err' : 'cal-chip--warn');
      el.title = lista.map(a => a.msg).join('\n');
      const fl = document.createElement('span'); fl.className = 'cal-chip__flag'; fl.textContent = '⚠'; fl.setAttribute('aria-label','Atenção: ' + el.title);
      el.insertBefore(fl, el.firstChild);
    });
  });
}
// campo de horário com prévia ao vivo e normalização ao colar/sair
function ligarCampoHorario(inputId, prevId, getBase) {
  const inp = document.getElementById(inputId), pv = document.getElementById(prevId);
  if (!inp || !pv || inp.dataset.lig) return; inp.dataset.lig = '1';
  const atualiza = () => { const r = previa(inp.value, getBase()); pv.className = 'hora-prev' + (r.cls ? ' hora-prev--' + r.cls : ''); pv.textContent = r.texto; };
  inp.addEventListener('input', atualiza);
  inp.addEventListener('paste', () => setTimeout(() => { const r = parseHorario(inp.value); if (r.ok) inp.value = r.norm; atualiza(); }, 0));
  inp.addEventListener('blur', () => { const r = parseHorario(inp.value); if (r.ok) inp.value = r.norm; atualiza(); });
  inp.addEventListener('focus', atualiza);
  inp.__atualiza = atualiza;
}
const baseHoje = () => baseMin(vY, vM, 20);

// ═══ CELULAR: editor por SEMANA (pessoa × dia) ═══════════════════════
// Um toque na célula (ex.: Amanda · quarta) abre a folha com TUDO que dá para colocar ali.
// O calendário do mês continua disponível na aba "Mês".
let mwModo = 'semana';
try { mwModo = localStorage.getItem('lr_mw') || 'semana'; } catch (e) {}
let mwSem = null;
const mwOn = () => isMobileUI() && mwModo === 'semana';
const DOW3 = ['DOM','SEG','TER','QUA','QUI','SEX','SÁB'];
const mwEsc = t => String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const hhm = t => { const [h, m] = t.split(':'); return m === '00' ? `${+h}h` : `${+h}:${m}`; };
const parte = time => { const p = String(time).split(/[–-]/).map(x => x.trim()); return p.length === 2 && /^\d{1,2}:\d{2}$/.test(p[0]) && /^\d{1,2}:\d{2}$/.test(p[1]) ? [hhm(p[0]), hhm(p[1])] : null; };

function syncMWClass() {
  document.body.classList.toggle('mw-semana', mwOn());
  document.querySelectorAll('.mw-tab').forEach(b => b.classList.toggle('mw-tab--on', b.dataset.m === mwModo));
}
window.setMWModo = m => {
  mwModo = m; try { localStorage.setItem('lr_mw', m); } catch (e) {}
  syncMWClass(); renderMW(); if (m === 'mes') renderEditor();
};
window.mwGo = i => { mwSem = i; renderMW(); };

function renderMW() {
  syncMWClass();
  const box = document.getElementById('mw'); if (!box) return;
  if (!mwOn()) { box.innerHTML = ''; return; }
  const dim = new Date(vY, vM + 1, 0).getDate(), fw = new Date(vY, vM, 1).getDay(), total = Math.ceil((fw + dim) / 7);
  const hoje = new Date(), cur = hoje.getFullYear() === vY && hoje.getMonth() === vM;
  if (mwSem === null || mwSem >= total) mwSem = cur ? Math.floor((fw + hoje.getDate() - 1) / 7) : 0;
  mwSem = Math.max(0, mwSem);
  const ini = mwSem * 7 - fw + 1, ds = [...Array(7)].map((_, i) => ini + i);
  const pessoas = funcsVis();
  const a1 = Math.max(1, ini), b1 = Math.min(dim, ini + 6);
  const linhas = pessoas.map(f => {
    let fol = 0;
    const tds = ds.map(d => {
      if (d < 1 || d > dim) return '<td class="mw-c mw-c--fora"></td>';
      const dd = sched[d] || {};
      const sh = (dd.shifts || []).find(s => s.key === f.key);
      const isF = (dd.folgam || []).includes(f.key);
      const au = (dd.ausencias || []).find(x => x.key === f.key);
      let inner = '<span class="mw-plus">+</span>', cls = '';
      if (au) { const x = AUSENCIAS.find(z => z.key === au.tipo) || { icon:'📋', label:au.tipo }; inner = `<span class="mw-aus">${x.icon}<small>${mwEsc(x.label)}</small></span>`; cls = ' mw-c--aus'; fol++; }
      else if (isF) { inner = '<span class="mw-folga">FOLGA</span>'; cls = ' mw-c--folga'; fol++; }
      else if (sh) { const t = parte(sh.time); inner = t ? `<span class="mw-t"><b>${t[0]}</b><i>${t[1]}</i></span>` : `<span class="mw-t mw-t--raw">${mwEsc(sh.time)}</span>`; cls = ' mw-c--turno'; }
      return `<td class="mw-c${cls}" data-d="${d}" data-k="${f.key}" ${sh && !isF && !au ? `style="--c-bg:${f.bg};--c-tx:${f.text};--c-bd:${f.border}"` : ''}><button type="button" class="mw-cb" onclick="abrirCelula(${d},'${f.key}')" aria-label="${mwEsc(f.label)}, dia ${d}: tocar para alterar">${inner}</button></td>`;
    }).join('');
    const nm = f.label.split(' ')[0]; const nome = nm.charAt(0).toUpperCase() + nm.slice(1).toLowerCase();
    return `<tr><th scope="row" class="mw-n"><span class="mw-dot" style="background:${f.bg};border-color:${f.border}"></span>${mwEsc(nome)}</th>${tds}<td class="mw-f" title="Folgas e ausências na semana">${fol}</td></tr>`;
  }).join('');
  box.innerHTML = `
    <div class="mw-nav">
      <button type="button" class="mw-nav__b" onclick="mwGo(${mwSem - 1})" ${mwSem === 0 ? 'disabled' : ''} aria-label="Semana anterior">‹</button>
      <div class="mw-nav__t"><b>Semana ${mwSem + 1} de ${total}</b><span>${a1}${b1 !== a1 ? '–' + b1 : ''} de ${ML[vM].toLowerCase()}</span></div>
      <button type="button" class="mw-nav__b" onclick="mwGo(${mwSem + 1})" ${mwSem >= total - 1 ? 'disabled' : ''} aria-label="Próxima semana">›</button>
    </div>
    ${pessoas.length ? `<div class="mw-wrap"><table class="mw-tb">
      <thead><tr><th class="mw-n mw-n--h">Quem</th>
      ${ds.map((d, i) => `<th class="mw-h${d >= 1 && d <= dim && hoje.getDate() === d && cur ? ' mw-h--hoje' : ''}${d >= 1 && d <= dim && sched[d]?.type === 'holiday' ? ' mw-h--hol' : ''}">${d >= 1 && d <= dim ? `<button type="button" onclick="openHolModal(${d})" aria-label="Opções do dia ${d}">${DOW3[i]}<b>${d}</b></button>` : `${DOW3[i]}`}</th>`).join('')}
      <th class="mw-h mw-h--f">Folgas</th></tr></thead><tbody>${linhas}</tbody></table></div>
    <ol class="mw-how"><li><b>Toque</b> na célula da pessoa no dia (o <b>+</b>).</li><li><b>Escolha</b> turno, folga ou ausência.</li><li>Pronto — <b>salva sozinho</b>. Quando terminar, toque em <b>Publicar</b>.</li></ol>
    <p class="mw-dica">Toque no <b>dia</b> (SEG, TER…) para feriado, copiar o dia ou ver tudo dele.</p>` : '<p class="mw-dica">Nenhuma pessoa neste setor. Use a aba <b>Equipe</b> para adicionar.</p>'}`;
  aplicarMarcas();
}

let csCtx = null;
window.abrirCelula = (d, key) => {
  const f = fByKey(key), dd = sched[d] || {};
  const sh = (dd.shifts || []).find(s => s.key === key), isF = (dd.folgam || []).includes(key), au = (dd.ausencias || []).find(x => x.key === key);
  csCtx = { d, key };
  const dow = new Date(vY, vM, d).getDay();
  const atual = au ? `${(AUSENCIAS.find(z => z.key === au.tipo) || {}).label || au.tipo}` : isF ? 'Folga' : sh ? sh.time : 'Nada marcado';
  let el = document.getElementById('cs');
  if (!el) { el = document.createElement('div'); el.id = 'cs'; el.className = 'cs-ov'; el.onclick = e => { if (e.target === el) fecharCelula(); }; document.body.appendChild(el); }
  el.innerHTML = `<div class="cs" role="dialog" aria-modal="true" aria-label="Definir o dia de ${mwEsc(f.label)}">
    <div class="cs-grab"></div>
    <div class="cs-head"><div><b style="color:${f.text}">${mwEsc(f.label)}</b><span>${DOW3[dow]}, ${d}/${String(vM + 1).padStart(2, '0')} · agora: <em>${mwEsc(atual)}</em></span></div>
      <button type="button" class="cs-x" onclick="fecharCelula()" aria-label="Fechar">✕</button></div>
    <div class="cs-sec">1 · Turno</div>
    <div class="cs-grid">${turnosAtivos.map(t => `<button type="button" class="cs-b${sh && sh.time === t.value ? ' cs-b--on' : ''}" onclick="csTurno('${t.value}')"><b>${mwEsc(t.label)}</b><span>${t.value}</span></button>`).join('')}</div>
    <div class="cs-sec">ou outro horário</div>
    <div class="cs-custom"><input class="input" id="cs-time" maxlength="30" autocomplete="off" inputmode="text" placeholder="Ex.: 8h às 16h20" aria-describedby="cs-prev"><button type="button" class="btn btn--primary" onclick="csCustom()">Aplicar</button></div>
    <div class="hora-prev" id="cs-prev" role="status" aria-live="polite"></div>
    <div class="cs-sec">2 · Folga ou ausência</div>
    <div class="cs-grid cs-grid--aus"><button type="button" class="cs-b cs-b--folga${isF ? ' cs-b--on' : ''}" onclick="csFolga()"><b>Folga</b><span>dia de descanso</span></button>
    ${AUSENCIAS.map(x => `<button type="button" class="cs-b${au && au.tipo === x.key ? ' cs-b--on' : ''}" onclick="csAus('${x.key}')"><b>${x.icon} ${mwEsc(x.label)}</b></button>`).join('')}</div>
    ${sh || isF || au ? '<button type="button" class="cs-limpar" onclick="csLimpar()">🗑 Limpar este dia (deixar vazio)</button>' : ''}
  </div>`;
  el.style.display = 'flex'; document.body.classList.add('cs-aberto');
  ligarCampoHorario('cs-time', 'cs-prev', () => baseMin(vY, vM, d));
};
window.fecharCelula = () => { const el = document.getElementById('cs'); if (el) el.style.display = 'none'; document.body.classList.remove('cs-aberto'); csCtx = null; };
document.addEventListener('keydown', e => { if (e.key === 'Escape') window.fecharCelula(); });

function aplicarCelula(kind, val) {
  if (!csCtx) return; const { d, key } = csCtx;
  const dd = sched[d] || (sched[d] = { shifts: [], folgam: [] });
  dd.shifts = (dd.shifts || []).filter(s => s.key !== key);
  dd.folgam = (dd.folgam || []).filter(k => k !== key);
  dd.ausencias = (dd.ausencias || []).filter(x => x.key !== key);
  if (kind === 'turno') dd.shifts.push({ key, time: val });
  if (kind === 'folga') dd.folgam.push(key);
  if (kind === 'aus')   dd.ausencias.push({ key, tipo: val });
  fecharCelula();
  autoSave(); renderEditor(); renderSidebar(); runCltChecks();
  const nome = fByKey(key).label.split(' ')[0];
  const lbl = kind === 'turno' ? val : kind === 'folga' ? 'Folga' : kind === 'aus' ? ((AUSENCIAS.find(z => z.key === val) || {}).label || val) : 'dia limpo';
  if (kind === 'turno') {
    const av = avisosTurno(d, key, val, { rest: true });
    if (av.length) { toast(`${nome}, dia ${d}: ${av.map(x => x.msg).join('; ')}`, 'warn'); return; }
  }
  toast(`${nome} · dia ${d}: ${lbl}`, 'ok');
}
window.csTurno = t => aplicarCelula('turno', t);
window.csFolga = () => aplicarCelula('folga');
window.csAus = k => aplicarCelula('aus', k);
window.csLimpar = () => aplicarCelula('limpar');
window.csCustom = () => {
  const inp = document.getElementById('cs-time'), r = parseHorario(inp.value);
  if (!r.ok) { inp.classList.add('input--err'); inp.focus(); toast(r.erro, 'warn'); return; }
  aplicarCelula('turno', r.norm);
};
window.addEventListener('resize', () => { syncMWClass(); renderMW(); });

function runCltChecks() {
  let alerts = [];
  marcas = {};
  const dim    = new Date(vY,vM+1,0).getDate();
  const weeks  = [];
  let week = [];
  for (let d=1; d<=dim; d++) {
    const dow = new Date(vY,vM,d).getDay();
    week.push(d);
    if (dow===0 || d===dim) { weeks.push([...week]); week=[]; }
  }
  funcs.forEach(f => {
    const _ini = alerts.length;
    weeks.forEach((wk,wi) => {
      if (wk.length < 5) return;
      const worked   = wk.filter(d => (sched[d]?.shifts||[]).some(s => s.key===f.key)).length;
      const folgas   = wk.filter(d => (sched[d]?.folgam||[]).includes(f.key)
                                   || (sched[d]?.ausencias||[]).some(a => a.key===f.key)).length;
      if (!worked) return;
      const rotulo = `semana ${wi+1} (dias ${wk[0]}–${wk[wk.length-1]})`;
      // Semana inteira dentro do 5x2 → exige 2 folgas e máx. 5 dias trabalhados.
      // Semana de transição (começa antes de 16/12) segue a regra antiga (1 folga).
      if (is5x2(vY,vM,wk[0]) && wk.length === 7) {
        if (worked > R5X2_MAX_DIAS)
          alerts.push({ type:'warn', msg:`${f.label} — ${worked} dias trabalhados na ${rotulo} (5x2: máx. ${R5X2_MAX_DIAS})`, day:wk[0] });
        else if (folgas < R5X2_FOLGAS)
          alerts.push({ type:'warn', msg:`${f.label} — ${folgas} folga(s) na ${rotulo} (5x2: ${R5X2_FOLGAS} por semana)`, day:wk[0] });
      } else if (!folgas) {
        alerts.push({ type:'warn', msg:`${f.label} — sem folga na ${rotulo}`, day:wk[0] });
      }
    });
    for (let d=1; d<=dim; d++) {
      // 1) cada turno: formato, jornada, sobreposição
      (sched[d]?.shifts||[]).forEach((sh,ix) => {
        if (sh.key!==f.key) return;
        avisosTurno(d, f.key, sh.time, { idx:ix }).forEach(a => {
          alerts.push({ type:a.type==='err'?'err':'warn', msg:`${f.label} — dia ${d}: ${a.msg}`, day:d });
          (marcas[d+'|'+f.key] ||= []).push(a);
        });
      });
      // 2) descanso entre este dia e o seguinte
      if (d === dim) continue;
      const st = (sched[d]?.shifts||[]).filter(x=>x.key===f.key).map(x=>parseHorario(x.time)).filter(x=>x.ok);
      const sn = (sched[d+1]?.shifts||[]).filter(x=>x.key===f.key).map(x=>parseHorario(x.time)).filter(x=>x.ok);
      if (!st.length || !sn.length) continue;
      const end   = Math.max(...st.map(x=>x.ini+x.min));
      const start = Math.min(...sn.map(x=>x.ini));
      const rest  = (start+1440) - end;
      if (rest < CLT.minDescansoEntreJornadas*60) {
        const a = { type:'err', msg:`${Math.max(0,Math.round(rest/60))}h de descanso até o dia ${d+1} (mín. ${CLT.minDescansoEntreJornadas}h)` };
        alerts.push({ type:'err', msg:`${f.label} — ${a.msg.replace('até o dia', 'entre os dias '+d+' e')}`, day:d });
        (marcas[d+'|'+f.key] ||= []).push(a);
      }
    }
    let sunStreak = 0;
    for (let d=1; d<=dim; d++) {
      if (new Date(vY,vM,d).getDay() !== 0) continue;
      const worked = (sched[d]?.shifts||[]).some(s=>s.key===f.key);
      if (worked) { sunStreak++; if (sunStreak > CLT.maxDomingosSeguidos) alerts.push({ type:'warn', msg:`${f.label} — ${sunStreak}º domingo seguido (dia ${d})`, day:d }); }
      else sunStreak = 0;
    }
    for (let i = _ini; i < alerts.length; i++) alerts[i].setor = setorDe(f);
  });
  // avisos só do setor que está sendo montado (no modo "Todos", mostra tudo agrupado)
  if (setorAdmin !== 'todos') alerts = alerts.filter(a => a.setor === setorAdmin);
  const cont  = document.getElementById('clt-alerts');
  const badge = document.getElementById('clt-badge');
  if (!alerts.length) {
    cont.innerHTML = `<div class="no-alerts">✓ Sem alertas CLT${setorAdmin !== 'todos' ? ' — ' + setorAdmin : ''}</div>`;
    badge.className = 'badge badge--neutral'; badge.textContent = '✓ OK';
    aplicarMarcas();
    return;
  }
  const hasErr = alerts.some(a => a.type==='err');
  badge.className  = `badge ${hasErr ? 'badge--red' : 'badge--amber'}`;
  badge.textContent = `⚠ ${alerts.length}`;
  const item = a => `<div class="clt-alert clt-alert--${a.type}" onclick="scrollToDay(${a.day})">
      <span class="clt-alert__icon">${a.type==='err'?'●':'◐'}</span>
      <span>${a.msg}</span>
    </div>`;
  const nomes = [...new Set(alerts.map(a => a.setor))];
  // setor em edição primeiro
  nomes.sort((a,b) => (b===setorAdmin) - (a===setorAdmin) || String(a).localeCompare(String(b),'pt'));
  cont.innerHTML = nomes.length < 2 && setorAdmin === 'todos' && setoresDaEquipe().length < 2
    ? alerts.map(item).join('')
    : nomes.map(n => {
        const lista = alerts.filter(a => a.setor === n);
        const erro = lista.some(a => a.type==='err');
        return `<div class="clt-setor"><div class="clt-setor__h${erro?' clt-setor__h--err':''}"><span class="clt-setor__ic">${setorIcone ? setorIcone(n) : ''}</span><b>${n}</b><em>${lista.length}</em></div>${lista.map(item).join('')}</div>`;
      }).join('') + (setoresDaEquipe().filter(n => !nomes.includes(n)).length ? `<div class="clt-setor__ok">✓ Sem alertas: ${setoresDaEquipe().filter(n => !nomes.includes(n)).join(', ')}</div>` : '');
  aplicarMarcas();
}
window.scrollToDay = day => {
  document.getElementById(`day-${day}`)?.scrollIntoView({ behavior:'smooth', block:'center' });
};

// ── Feriados banner ───────────────────────────
async function loadFerBanner() {
  const banner = document.getElementById('fer-banner');
  banner.innerHTML = `<div class="feriados-banner"><div class="loading-state" style="padding:.5rem 0"><div class="spinner spinner--sm"></div> Verificando feriados…</div></div>`;
  let nacional = [];
  try {
    if (!ferCache[vY]) { const r=await fetch(`https://brasilapi.com.br/api/feriados/v1/${vY}`); if(r.ok) ferCache[vY]=await r.json(); }
    nacional = ferCache[vY] || [];
  } catch(e) {}
  const fromApi = nacional.filter(f => {
    const [fy,fm,fd] = f.date.split('-').map(Number);
    return fy===vY && fm===vM+1 && !(sched[fd]?.type==='holiday');
  });
  const fromDF = FERIADOS_DF.filter(f => f.month===vM+1 && !(sched[f.day]?.type==='holiday'))
    .map(f => ({ date:`${vY}-${String(vM+1).padStart(2,'0')}-${String(f.day).padStart(2,'0')}`, name:f.name, source:'DF' }));
  const all = [...fromApi, ...fromDF];
  if (!all.length) { banner.innerHTML=''; return; }
  pendingFer = all;
  const chips = all.map(f => {
    const fd = parseInt(f.date.split('-')[2]);
    const wd = WD[new Date(vY,vM,fd).getDay()];
    return `<div class="feriado-chip">
      <span class="feriado-chip__date">${fd}</span>
      <span class="feriado-chip__wd">${wd}</span>
      ${f.source==='DF'?'<span class="feriado-chip__tag">DF</span>':''}
      <span class="feriado-chip__name">${f.name}</span>
    </div>`;
  }).join('');
  banner.innerHTML = `<div class="feriados-banner">
    <div class="feriados-banner__header">
      <span class="feriados-banner__title">${all.length} feriado${all.length>1?'s':''} encontrado${all.length>1?'s':''} em ${ML[vM]}</span>
      <div class="feriados-banner__actions">
        <button class="btn btn--ghost" style="font-size:.75rem;padding:4px 10px" onclick="dismissFer()">Ignorar</button>
        <button class="btn btn--primary" style="font-size:.75rem;padding:4px 10px;background:var(--amber);border-color:var(--amber)" onclick="applyFer()">Aplicar</button>
      </div>
    </div>
    <div class="feriados-banner__chips">${chips}</div>
  </div>`;
}
window.applyFer = () => {
  pendingFer.forEach(f => { const fd=parseInt(f.date.split('-')[2]); sched[fd]={...(sched[fd]||{}),type:'holiday',label:f.name}; });
  pendingFer=[]; document.getElementById('fer-banner').innerHTML='';
  autoSave(); renderEditor(); renderSidebar(); runCltChecks(); toast('Feriados aplicados');
};
window.dismissFer = () => { pendingFer=[]; document.getElementById('fer-banner').innerHTML=''; };

// ── Navigation ────────────────────────────────
window.changeYear = d => { vY+=d; document.getElementById('year-label').textContent=vY; renderMonthGrid(); };
window.selectMonth = m => { vM=m; loadMonth(); };

// ── Render month grid ─────────────────────────
function renderMonthGrid() {
  const g = document.getElementById('month-grid'); g.innerHTML='';
  MS.forEach((lbl,i) => {
    const key  = mKey(vY,i);
    const isPub = pubM.has(key), isDraft = draftM.has(key), isSel = i===vM;
    const btn = document.createElement('button');
    const cls = ['month-btn'];
    if (isSel)   cls.push('month-btn--active');
    if (isPub)   cls.push('month-btn--pub');
    if (isDraft) cls.push('month-btn--draft');
    btn.className = cls.join(' ');
    btn.title     = isPub ? `${lbl}: Publicado ✓` : isDraft ? `${lbl}: Rascunho` : `${lbl}: Vazio`;
    btn.innerHTML = `<span>${lbl}</span><span class="month-btn__dot"></span>`;
    btn.onclick   = () => selectMonth(i);
    g.appendChild(btn);
  });
}

// ── Render sidebar ────────────────────────────
function renderSidebar() {
  const block = document.getElementById('pub-block');
  const icon  = document.getElementById('pub-icon');
  const title = document.getElementById('pub-title');
  const sub   = document.getElementById('pub-sub');
  const pb    = document.getElementById('btn-pub');
  const hasAny = Object.keys(sched).length > 0;

  if (!hasAny) {
    block.className='pub-block pub-block--empty'; icon.textContent='○'; title.textContent='Vazio'; sub.textContent='Nenhum dado neste mês';
    pb.className='btn btn--success'; pb.textContent='Publicar para funcionários'; pb.disabled=true;
  } else if (meta.published) {
    block.className='pub-block pub-block--pub'; icon.textContent='●'; title.textContent='Visível para funcionários'; sub.textContent=`Publicado · ${ML[vM]} ${vY}`;
    pb.className='btn btn--danger'; pb.style.background=''; pb.textContent='Retirar do ar'; pb.disabled=false;
  } else {
    block.className='pub-block pub-block--draft'; icon.textContent='◐'; title.textContent='Rascunho — não visível'; sub.textContent='Funcionários não veem ainda';
    pb.className='btn btn--success'; pb.textContent='Publicar para funcionários'; pb.disabled=false;
  }

  const cnt = {}; funcs.forEach(f => cnt[f.key]={s:0,f:0});
  Object.values(sched).forEach(d => {
    (d.shifts||[]).forEach(s => { if(cnt[s.key]) cnt[s.key].s++; });
    (d.folgam||[]).forEach(k => { if(cnt[k])     cnt[k].f++;    });
  });
  // Compute total minutes and extras per func
  const mins = {}, baseTot = {};
  funcs.forEach(f => { mins[f.key] = 0; baseTot[f.key] = 0; });
  Object.entries(sched).forEach(([day, d]) => {
    (d.shifts||[]).forEach(s => {
      if (mins[s.key] !== undefined) {
        mins[s.key]    += shiftMinutes(s.time);
        baseTot[s.key] += baseMin(vY, vM, +day);   // 8h20 antes de 16/12, 8h depois
      }
    });
  });

  document.getElementById('func-summary').innerHTML = funcs.map(f => {
    const ini = f.label.split(' ').map(w=>w[0]).slice(0,2).join('');
    const totalMin  = mins[f.key] || 0;
    const extraMin  = Math.max(0, totalMin - (baseTot[f.key] || 0));
    const extraH    = Math.floor(extraMin / 60);
    const extraM    = extraMin % 60;
    const extraStr  = extraMin > 0
      ? `${extraH}h${extraM>0?extraM+'m':''}`
      : '—';
    const extraColor = extraMin > 0 ? 'color:var(--green-d)' : 'color:var(--faint)';
    return `<div class="func-row">
      <div class="func-row__avatar" style="background:${f.bg};color:${f.text};border-color:${f.border}">${ini}</div>
      <div class="func-row__body">
        <div class="func-row__name">${f.label}</div>
        <div class="func-row__stats">
          <div class="func-row__stat">
            <span class="func-row__stat-v">${cnt[f.key].s}</span>
            <span class="func-row__stat-l">Turnos</span>
          </div>
          <div class="func-row__stat">
            <span class="func-row__stat-v" style="color:var(--orange)">${cnt[f.key].f}</span>
            <span class="func-row__stat-l">Folgas</span>
          </div>
          <div class="func-row__stat">
            <span class="func-row__stat-v" style="font-size:.75rem;${extraColor}">${extraStr}</span>
            <span class="func-row__stat-l">H. extra</span>
          </div>
        </div>
      </div>
    </div>`;
  }).join('');
}

// ── Render editor ─────────────────────────────
const _renderEditorBase = () => {
  const todayDay = now.getFullYear()===vY&&now.getMonth()===vM ? now.getDate() : -1;
  const dim = new Date(vY,vM+1,0).getDate();
  const fw  = new Date(vY,vM,1).getDay();
  document.getElementById('editor-title').textContent = `${ML[vM]} ${vY} · ${lojaInfo().nome}`;

  // Inject print header (shown only in @media print)
  let ph = document.getElementById('print-header-admin-el');
  if (!ph) {
    ph = document.createElement('div');
    ph.id = 'print-header-admin-el';
    ph.className = 'print-header-admin';
    document.querySelector('.editor').prepend(ph);
  }
  ph.innerHTML = `
    <div class="print-header-admin__title">La Rose · ${lojaInfo().label}</div>
    <div class="print-header-admin__sub">Escala de ${ML[vM]} ${vY} · Impresso em ${new Date().toLocaleDateString('pt-BR')}</div>`;

  // Build print legend
  let printLeg = document.getElementById('print-legend-admin');
  if (!printLeg) {
    printLeg = document.createElement('div');
    printLeg.id = 'print-legend-admin';
    printLeg.className = 'print-legend';
    document.querySelector('.editor')?.appendChild(printLeg);
  }
  printLeg.innerHTML = funcs.map(f =>
    `<span style="display:inline-flex;align-items:center;gap:5px;font-size:.75rem;font-weight:600;margin-right:8px">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${f.bg};border:1.5px solid ${f.border}"></span>
      ${f.label}
    </span>`
  ).join('') +
  `<span style="display:inline-flex;align-items:center;gap:5px;font-size:.75rem;font-weight:600;margin-right:8px">
    <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#ea580c"></span>Folga
  </span>` +
  AUSENCIAS.map(a =>
    `<span style="display:inline-flex;align-items:center;gap:5px;font-size:.75rem;font-weight:600;margin-right:8px">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${a.bg};border:1.5px solid ${a.border}"></span>
      ${a.icon} ${a.label}
    </span>`
  ).join('');
  const g = document.getElementById('cal-grid'); g.innerHTML='';
  WD.forEach((w,i) => {
    const h=document.createElement('div'); h.className='cal-wday'+(i===0||i===6?' cal-wday--we':''); h.textContent=w; g.appendChild(h);
  });
  for (let i=0;i<fw;i++) { const e=document.createElement('div'); e.className='cal-cell cal-cell--empty'; g.appendChild(e); }
  for (let d=1;d<=dim;d++) {
    const data=sched[d]||{}, isToday=d===todayDay;
    const cell=document.createElement('div');
    cell.id=`day-${d}`;
    cell.className='cal-cell'+(isToday?' cal-cell--today':'')+(data.type==='holiday'?' cal-cell--holiday':'');
    cell.style.position='relative';
    cell.addEventListener('dragover', e=>onDragOver(e,d));
    cell.addEventListener('dragleave', e=>onDragLeave(e,d));
    cell.addEventListener('drop', e=>onDrop(e,d));
    cell.addEventListener('click', () => {
      if (mobilePendingType) { handleMobileCellTap(d); return; }
      if (editorMode==='click' || isMobileUI()) openHolModal(d);   // no celular, tocar no dia abre o dia
    });
    let inner = `<div class="cal-cell__num">
      <span class="cal-cell__num-val">${d}${isToday?'&nbsp;<span class="today-dot">HOJE</span>':''}</span>
      <span style="display:flex;gap:2px">
        <button class="cal-cell__opts" onclick="event.stopPropagation();openCopyDayModal(${d})" title="Copiar dia" style="font-size:.75rem;opacity:.5">⎘</button>
        <button class="cal-cell__opts" onclick="event.stopPropagation();openHolModal(${d})" title="Opções">•••</button>
      </span>
    </div>`;
    // Holiday label — but STILL show shifts (store may open on holidays)
    if (data.type==='holiday') {
      inner += `<div class="hol-tag">🎉 ${data.label||'Feriado'}</div>`;
    }
    // Always render shifts and folgas (even on holiday days)
    const inSA = k => setorAdmin==='todos' || setorDe(fByKey(k))===setorAdmin;
    (data.shifts||[]).forEach((s,i) => {
      if (!inSA(s.key)) return;
      const f=fByKey(s.key);
      inner += `<div class="cal-chip${s.isSwap?' cal-chip--swap':''}" data-k="${s.key}" style="background:${f.bg};color:${f.text};border-color:${f.border}">
        <span class="cal-chip__name">${f.label.split(' ')[0]}${s.isSwap?' ⇄':''}</span><span class="cal-chip__ab">${abrev(f)}${s.isSwap?'⇄':''}</span>
        <span class="cal-chip__time">${s.time}</span>
        <button class="cal-chip__del" onclick="event.stopPropagation();removeShift(${d},${i})">✕</button>
      </div>`;
    });
    (data.folgam||[]).forEach((k,i) => {
      if (!inSA(k)) return;
      const f=fByKey(k);
      inner += `<div class="cal-off">
        <span class="cal-off__full">FOLGA: ${f.label.split(' ')[0]}</span><span class="cal-off__ab">F·${abrev(f)}</span>
        <button class="cal-chip__del" onclick="event.stopPropagation();removeFolga(${d},${i})">✕</button>
      </div>`;
    });
    (data.ausencias||[]).forEach((a,i) => {
      if (!inSA(a.key)) return;
      const f=fByKey(a.key);
      const aus=AUSENCIAS.find(x=>x.key===a.tipo)||{icon:'📋',bg:'#f1f5f9',text:'#475569',border:'#cbd5e1',label:a.tipo};
      inner += `<div class="cal-ausencia" style="background:${aus.bg};color:${aus.text};border-color:${aus.border}">
        <span class="cal-off__full">${aus.icon} ${f.label.split(' ')[0]}</span><span class="cal-off__ab">${aus.icon}${abrev(f)}</span>
        <button class="cal-chip__del" onclick="event.stopPropagation();removeAusencia(${d},${i})">✕</button>
      </div>`;
    });
    inner += `<div class="drop-hint">Soltar aqui</div>`;
    cell.innerHTML=inner; g.appendChild(cell);
  }
  g.dataset.rows = Math.ceil((fw+dim)/7);
  g.dataset.pmax = Math.max(0, ...[...g.querySelectorAll('.cal-cell')].map(c => c.querySelectorAll('.cal-chip,.cal-off,.cal-ausencia').length));
  renderSetorBar();
}
function renderEditor() { _renderEditorBase(); aplicarMarcas(); renderMW(); }

// ── Filtro de setor (admin) ───────────────────
function renderSetorBar() {
  const bar = document.getElementById('setor-bar'); if (!bar) return;
  const setores = setoresDaEquipe();
  if (setorAdmin!=='todos' && !setores.includes(setorAdmin)) setorAdmin = 'todos';
  if (setores.length < 2) { bar.innerHTML = ''; bar.style.display='none'; return; }
  bar.style.display = 'flex';
  const cont = n => funcs.filter(f=>setorDe(f)===n).length;
  bar.innerHTML = `<span class="setor-bar__lbl">Setor</span>
    <button class="setor-pill ${setorAdmin==='todos'?'setor-pill--on':''}" onclick="setSetorAdmin('todos')">Todos <small>${funcs.length}</small></button>` +
    setores.map(n => `<button class="setor-pill ${setorAdmin===n?'setor-pill--on':''}" onclick="setSetorAdmin(${JSON.stringify(n).replace(/"/g,'&quot;')})">${setorIcone(n)} ${n} <small>${cont(n)}</small></button>`).join('');
}
window.setSetorAdmin = v => { setorAdmin = v; buildDragPanel(); renderEditor(); runCltChecks(); };

// ── Drag panel ────────────────────────────────
function isTouchDevice() { return ('ontouchstart' in window) || navigator.maxTouchPoints > 0; }

function buildDragPanel() {
  const fc=document.getElementById('func-chips'); fc.innerHTML='';
  // Build ausencia chips
  const ac=document.getElementById('ausencia-chips');
  if(ac){ac.innerHTML=AUSENCIAS.map(a=>`
    <div class="ausencia-drag" draggable="true"
      ondragstart="onDragStartAusencia(event,'${a.key}')"
      onclick="mobileAusencia('${a.key}')"
      style="background:${a.bg};color:${a.text};border-color:${a.border}"
      title="${a.label}">
      <span>${a.icon}</span><span>${a.label}</span>
    </div>`).join('');}
  const multi = setorAdmin==='todos' && setoresDaEquipe().length > 1;
  const lista = multi ? [...funcs].sort((a,b)=>setorDe(a).localeCompare(setorDe(b),'pt')) : funcsVis();
  if (!lista.length) fc.innerHTML = '<div class="empty-hint">Nenhum funcionário ainda.<br>Toque em <b>Equipe</b> para adicionar.</div>';
  let lastSet = null;
  lista.forEach(f => {
    if (multi && setorDe(f) !== lastSet) {
      lastSet = setorDe(f);
      const h = document.createElement('div'); h.className='func-group'; h.innerHTML = `${setorIcone(lastSet)} `; h.append(lastSet); fc.appendChild(h);
    }
    const el=document.createElement('div'); el.className='func-drag'; el.draggable=true;
    el.style.cssText=`background:${f.bg};color:${f.text};border:1.5px solid ${f.border}`;
    el.innerHTML=`<div class="func-drag__dot" style="background:${f.text}60"></div><span style="flex:1">${f.label}</span><span class="func-drag__handle">⠿</span>`;
    el.addEventListener('dragstart', e=>onDragStartFunc(e,f.key));
    el.addEventListener('dragend',   ()=>el.classList.remove('func-drag--dragging'));
    el.addEventListener('click',     ()=>mobileSelectFunc(f.key));
    fc.appendChild(el);
  });
  const tc=document.getElementById('turno-chips'); tc.innerHTML='';
  turnosAtivos.forEach(t => {
    const el=document.createElement('div'); el.className='turno-drag'; el.draggable=true;
    el.innerHTML=`<span>${t.label}</span><span class="turno-drag__time">${t.value}</span>`;
    el.addEventListener('dragstart', e=>onDragStartTurno(e,t));
    el.addEventListener('dragend',   ()=>el.classList.remove('func-drag--dragging'));
    el.addEventListener('click',     ()=>mobileSelectTurno(t));
    tc.appendChild(el);
  });
}

// ── Drag handlers ─────────────────────────────
window.onDragStartFunc  = (e,key) => { dragType='func';  dragData={key}; e.dataTransfer.effectAllowed='copy'; e.currentTarget.classList.add('func-drag--dragging'); createGhost(e,fByKey(key)); };
window.onDragStartTurno = (e,t)   => { dragType='turno'; dragData=t;     e.dataTransfer.effectAllowed='copy'; e.currentTarget.classList.add('func-drag--dragging'); };
window.onDragStartFolga   = e => { dragType='folga';   dragData={};      e.dataTransfer.effectAllowed='copy'; };
window.onDragStartAusencia= (e,key) => { dragType='ausencia'; dragData={key}; e.dataTransfer.effectAllowed='copy'; };

function createGhost(e,f) {
  let g=document.getElementById('__ghost');
  if(!g){g=document.createElement('div');g.id='__ghost';g.style.cssText='position:fixed;pointer-events:none;z-index:9999;padding:5px 11px;border-radius:6px;font-size:12px;font-weight:600;box-shadow:0 4px 12px rgba(0,0,0,.15);transform:rotate(3deg) scale(1.05);opacity:.9;font-family:Inter,sans-serif';document.body.appendChild(g);}
  g.style.background=f.bg; g.style.color=f.text; g.style.border=`1px solid ${f.border}`;
  g.textContent=f.label; e.dataTransfer.setDragImage(g,40,20);
}

function onDragOver(e,day) { if(!dragType)return; e.preventDefault(); e.dataTransfer.dropEffect='copy'; document.querySelectorAll('.cal-cell--drag-over').forEach(c=>c.classList.remove('cal-cell--drag-over')); document.getElementById(`day-${day}`)?.classList.add('cal-cell--drag-over'); }
function onDragLeave(e,day) { document.getElementById(`day-${day}`)?.classList.remove('cal-cell--drag-over'); }
function onDrop(e,day) {
  e.preventDefault();
  const cell=document.getElementById(`day-${day}`);
  if(cell){cell.classList.remove('cal-cell--drag-over');cell.classList.add('cal-cell--drop-flash');}
  setTimeout(()=>cell?.classList.remove('cal-cell--drop-flash'),400);
  if(!sched[day]) sched[day]={shifts:[],folgam:[]};
  if(dragType==='folga')        showFolgaSel(day,e);
  else if(dragType==='ausencia')showAusenciaSel(day,dragData.key,e);
  else if(dragType==='turno')   showFuncSelForTurno(day,dragData,e);
  else if(dragType==='func')    showTurnoPopup(day,dragData.key,e.clientX,e.clientY);
  dragType=null; dragData=null;
}

// ── Popup position helper ─────────────────────
// Posiciona o popup evitando que saia da janela
function positionPopup(cx, cy, pw, ph) {
  let left = cx + 12, top = cy - 20;
  if (left + pw > window.innerWidth  - 12) left = cx - pw - 12;
  if (top  + ph > window.innerHeight - 12) top  = window.innerHeight - ph - 12;
  return { left, top };
}

// ── Turno popup ───────────────────────────────
function showTurnoPopup(day,funcKey,cx,cy) {
  pendingDrop={day,funcKey}; const f=fByKey(funcKey); const pop=document.getElementById('turno-popup');
  document.getElementById('popup-who').innerHTML=`<div class="turno-popup__who-dot" style="background:${f.bg};border:1px solid ${f.border}"></div><span style="color:${f.text}">${f.label}</span><span style="font-size:.75rem;color:var(--text-muted);margin-left:4px">→ Dia ${day}</span>`;
  document.getElementById('popup-grid').innerHTML=turnosAtivos.map(t=>`<button class="turno-popup__btn" onclick="confirmTurno('${t.value}')"><span class="turno-popup__btn-label">${t.label}</span><span class="turno-popup__btn-time">${t.value}</span></button>`).join('');
  document.getElementById('popup-time').value=''; document.getElementById('popup-time').classList.remove('input--err'); document.getElementById('popup-time').__atualiza?.(); document.querySelector('.turno-popup__custom')?.style.removeProperty('display');
  const {left,top}=positionPopup(cx,cy,248,270);
  pop.style.left=left+'px'; pop.style.top=top+'px'; pop.style.display='block';
  setTimeout(()=>document.getElementById('popup-time').focus(),50);
}
window.confirmTurno = time => {
  if(!pendingDrop)return; const{day,funcKey}=pendingDrop; time=(parseHorario(time).norm||time);
  const data=sched[day]||(sched[day]={shifts:[],folgam:[]});
  if(!data.shifts) data.shifts=[];
  if(!data.shifts.some(s=>s.key===funcKey)){data.shifts.push({key:funcKey,time}); autoSave(); renderEditor(); runCltChecks(); avisarTurno(day,funcKey,time);}
  else toast(`${fByKey(funcKey).label.split(' ')[0]} já tem horário no dia ${day}. Para trocar, remova o atual (✕) ou toque no número do dia.`,'warn');
  closePopup();
};
window.confirmCustomTime = () => {
  const inp = document.getElementById('popup-time'), r = parseHorario(inp.value);
  if (!r.ok) { inp.__atualiza?.(); inp.classList.add('input--err'); inp.focus(); toast(r.erro, 'warn'); return; }
  inp.classList.remove('input--err');
  confirmTurno(r.norm);
};
window.closePopup = () => { document.getElementById('turno-popup').style.display='none'; pendingDrop=null; };
ligarCampoHorario('popup-time','popup-prev',()=>baseMin(vY,vM,pendingDrop?.day||20));
document.getElementById('popup-time').addEventListener('keydown',e=>{if(e.key==='Enter')confirmCustomTime();if(e.key==='Escape')closePopup();});
document.addEventListener('click',e=>{const p=document.getElementById('turno-popup');if(p.style.display!=='none'&&!p.contains(e.target))closePopup();},{capture:true});

function showAusenciaSel(day,ausKey,e) {
  const aus = AUSENCIAS.find(a=>a.key===ausKey);
  if(!aus) return;
  pendingDrop={day,funcKey:null}; const pop=document.getElementById('turno-popup');
  document.getElementById('popup-who').innerHTML=`<span style="font-size:.875rem;font-weight:700">${aus.icon} ${aus.label} — Dia ${day} — Para quem?</span>`;
  document.getElementById('popup-grid').innerHTML=funcsVis().map(f=>`
    <button class="turno-popup__btn" onclick="confirmAusencia(${day},'${f.key}','${ausKey}')"
      style="background:${f.bg};color:${f.text};border-color:${f.border}">
      <span class="turno-popup__btn-l">${f.label.split(' ')[0]}</span>
    </button>`).join('');
  document.querySelector('.turno-popup__custom').style.display='none';
  const {left:al,top:at}=positionPopup(e.clientX,e.clientY,248,200);
  pop.style.left=al+'px'; pop.style.top=at+'px'; pop.style.display='block';
}

window.confirmAusencia=(day,funcKey,ausKey)=>{
  if(!sched[day]) sched[day]={shifts:[],folgam:[],ausencias:[]};
  if(!sched[day].ausencias) sched[day].ausencias=[];
  // Remove existing ausencia for this func on this day
  sched[day].ausencias=sched[day].ausencias.filter(a=>a.key!==funcKey);
  sched[day].ausencias.push({key:funcKey,tipo:ausKey});
  closePopup(); autoSave(); renderEditor(); renderSidebar();
  const aus=AUSENCIAS.find(a=>a.key===ausKey);
  toast(`${aus?.icon} ${fByKey(funcKey).label.split(' ')[0]} — ${aus?.label} registrado`);
};

function showFolgaSel(day,e) {
  const existing=(sched[day]?.folgam)||[], avail=funcsVis().filter(f=>!existing.includes(f.key));
  if(!avail.length){toast('Todos já têm folga neste dia');return;}
  pendingDrop={day,funcKey:null}; const pop=document.getElementById('turno-popup');
  document.getElementById('popup-who').innerHTML=`<span style="font-size:.8125rem;font-weight:600">Folga para quem? — Dia ${day}</span>`;
  document.getElementById('popup-grid').innerHTML=avail.map(f=>`<button class="turno-popup__btn" onclick="confirmFolga(${day},'${f.key}')" style="background:${f.bg};color:${f.text};border-color:${f.border}"><span class="turno-popup__btn-label">${f.label}</span></button>`).join('');
  document.querySelector('.turno-popup__custom').style.display='none';
  const {left:fl,top:ft}=positionPopup(e.clientX,e.clientY,248,180);
  pop.style.left=fl+'px'; pop.style.top=ft+'px'; pop.style.display='block';
}
window.confirmFolga=(day,funcKey)=>{
  const data=sched[day]||(sched[day]={shifts:[],folgam:[]});
  if(!data.folgam) data.folgam=[];
  if(!data.folgam.includes(funcKey)){data.folgam.push(funcKey);autoSave();renderEditor();runCltChecks();}
  document.querySelector('.turno-popup__custom')?.style.removeProperty('display'); closePopup();
};
function showFuncSelForTurno(day,turno,e) {
  pendingDrop={day,funcKey:null,turno}; const pop=document.getElementById('turno-popup');
  document.getElementById('popup-who').innerHTML=`<span style="font-size:.8125rem;font-weight:600">${turno.label} <span style="font-family:var(--font-mono);font-size:.6875rem;color:var(--text-muted)">${turno.value}</span> → Dia ${day}</span>`;
  document.getElementById('popup-grid').innerHTML=funcsVis().map(f=>`<button class="turno-popup__btn" onclick="confirmFuncForTurno('${f.key}')" style="background:${f.bg};color:${f.text};border-color:${f.border}"><span class="turno-popup__btn-label">${f.label}</span></button>`).join('');
  document.querySelector('.turno-popup__custom').style.display='none';
  const {left:sl,top:st}=positionPopup(e.clientX,e.clientY,248,180);
  pop.style.left=sl+'px'; pop.style.top=st+'px'; pop.style.display='block';
}
window.confirmFuncForTurno=funcKey=>{
  if(!pendingDrop)return;const{day,turno}=pendingDrop;
  const data=sched[day]||(sched[day]={shifts:[],folgam:[]});
  if(!data.shifts)data.shifts=[];
  if(!data.shifts.some(s=>s.key===funcKey)){data.shifts.push({key:funcKey,time:turno.value});autoSave();renderEditor();runCltChecks();avisarTurno(day,funcKey,turno.value);}
  else toast(`${fByKey(funcKey).label.split(' ')[0]} já tem horário no dia ${day}. Para trocar, remova o atual (✕) ou toque no número do dia.`,'warn');
  document.querySelector('.turno-popup__custom')?.style.removeProperty('display'); closePopup();
};

// ── Mode ──────────────────────────────────────
window.setMode = mode => {
  editorMode=mode;
  document.getElementById('mode-drag').classList.toggle('mode-sw__btn--on',mode==='drag');
  document.getElementById('mode-click').classList.toggle('mode-sw__btn--on',mode==='click');
  document.getElementById('drag-panel').style.display=mode==='drag'?'flex':'none';
  renderEditor();
};

// ── Remove ────────────────────────────────────
window.removeAusencia=(day,idx)=>{
  if(sched[day]?.ausencias){
    sched[day].ausencias.splice(idx,1);
    autoSave(); renderEditor(); renderSidebar();
  }
};
window.removeShift=(day,idx)=>{if(sched[day]?.shifts){sched[day].shifts.splice(idx,1);autoSave();renderEditor();renderSidebar();runCltChecks();}};
window.removeFolga=(day,idx)=>{if(sched[day]?.folgam){sched[day].folgam.splice(idx,1);autoSave();renderEditor();renderSidebar();runCltChecks();}};

// ── Day modal ─────────────────────────────────
// modalDay é local a esta seção — não precisa de estado global
let modalDay = {};
window.openHolModal = day => {
  holEditDay=day; const data=sched[day]||{};
  document.getElementById('hol-title').textContent=`Dia ${day} — ${WD[new Date(vY,vM,day).getDay()]}, ${ML[vM]}`;
  const isH=data.type==='holiday';
  document.getElementById('htog').checked=isH;
  document.getElementById('hnwrap').style.display=isH?'block':'none';
  document.getElementById('hname').value=data.label||'';
  document.getElementById('hol-shifts-sec').style.display=isH?'none':'block';
  document.getElementById('hol-folgas-sec').style.display=isH?'none':'block';
  modalDay={shifts:JSON.parse(JSON.stringify(data.shifts||[])),folgam:JSON.parse(JSON.stringify(data.folgam||[]))};
  document.getElementById('sfunc').innerHTML=funcs.map(f=>`<option value="${f.key}">${f.label}</option>`).join('');
  document.getElementById('spreset').innerHTML=turnosAtivos.map(t=>`<option value="${t.value}">${t.label} — ${t.value}</option>`).join('');
  document.getElementById('itime').value=TURNOS_PADRAO[0]?.value||''; ligarCampoHorario('itime','itime-prev',()=>baseMin(vY,vM,holEditDay||20)); document.getElementById('itime').classList.remove('input--err'); document.getElementById('itime').__atualiza?.();
  renderHolShifts(); renderHolFolgas();
  document.getElementById('hol-modal').style.display='flex';
};
window.closeHolModal=()=>{document.getElementById('hol-modal').style.display='none';holEditDay=null;};
window.closeHolOuter=e=>{if(e.target===document.getElementById('hol-modal'))closeHolModal();};
window.toggleHol=()=>{const on=document.getElementById('htog').checked;document.getElementById('hnwrap').style.display=on?'block':'none';document.getElementById('hol-shifts-sec').style.display=on?'none':'block';document.getElementById('hol-folgas-sec').style.display=on?'none':'block';};
window.applyPreset=()=>{const i=document.getElementById('itime');i.value=document.getElementById('spreset').value;i.__atualiza?.();};
window.addModalShift=()=>{
  const key=document.getElementById('sfunc').value, inp=document.getElementById('itime'), r=parseHorario(inp.value);
  if(!key)return;
  if(!r.ok){inp.classList.add('input--err');inp.focus();toast(r.erro,'warn');return;}
  inp.classList.remove('input--err');
  const av=modalAvisos(key,r.norm,-1);
  modalDay.shifts.push({key,time:r.norm}); inp.value=r.norm; inp.__atualiza?.(); renderHolShifts();
  if(av.length) toast(`${fByKey(key).label.split(' ')[0]}: ${av.map(a=>a.msg).join('; ')}`,'warn');
};
// avisos de um horário dentro do modal do dia (usa o rascunho do modal, não o salvo)
function modalAvisos(key,time,ignoreIdx){
  const r=parseHorario(time); if(!r.ok) return [{type:'err',msg:`horário “${time}” não reconhecido`}];
  const out=avisosDuracao(r.min,baseMin(vY,vM,holEditDay||20)).filter(a=>a.type!=='info');
  modalDay.shifts.forEach((o,i)=>{ if(i===ignoreIdx||o.key!==key) return; const q=parseHorario(o.time); if(q.ok&&r.ini<q.ini+q.min&&q.ini<r.ini+r.min) out.push({type:'err',msg:`sobrepõe outro horário do mesmo dia (${o.time})`}); });
  return out;
}
window.editHolShift=(i,val)=>{
  const r=parseHorario(val);
  if(!r.ok){toast(r.erro+' — o horário anterior foi mantido','warn');renderHolShifts();return;}
  modalDay.shifts[i].time=r.norm; renderHolShifts();
  const av=modalAvisos(modalDay.shifts[i].key,r.norm,i); if(av.length) toast(av.map(a=>a.msg).join('; '),'warn');
};
window.removeHolShift=i=>{modalDay.shifts.splice(i,1);renderHolShifts();};
window.toggleHolFolga=key=>{const idx=modalDay.folgam.indexOf(key);if(idx>=0)modalDay.folgam.splice(idx,1);else modalDay.folgam.push(key);renderHolFolgas();};
function renderHolShifts(){
  const l=document.getElementById('hol-shifts-list');
  if(!modalDay.shifts.length){l.innerHTML='<p style="font-size:.8125rem;color:var(--text-faint);padding:4px 0;font-style:italic">Nenhum turno</p>';return;}
  l.innerHTML=modalDay.shifts.map((s,i)=>{const f=fByKey(s.key);return`<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border)">
    <div style="width:7px;height:7px;border-radius:2px;background:${f.bg};border:1px solid ${f.border};flex-shrink:0"></div>
    <span style="flex:1;font-size:.8125rem;font-weight:500">${f.label}</span>
    ${(()=>{const av=modalAvisos(s.key,s.time,i);const pior=av.find(a=>a.type==='err')||av[0];const dur=parseHorario(s.time);return `<input class="input hol-time-edit${pior?' input--err':''}" value="${s.time}" maxlength="30" aria-label="Horário de ${f.label}" title="${pior?pior.msg:'Toque para editar o horário'}" onchange="editHolShift(${i},this.value)"><span class="hol-dur${pior?' hol-dur--warn':''}">${pior?'⚠ '+pior.msg:(dur.ok?fmtDur(dur.min):'')}</span>`;})()}
    <button class="btn btn--ghost btn--icon" onclick="removeHolShift(${i})" aria-label="Remover turno" style="width:30px;height:30px">✕</button>
  </div>`;}).join('');
}
function renderHolFolgas(){
  document.getElementById('hol-folga-grid').innerHTML=funcs.map(f=>{const on=modalDay.folgam.includes(f.key);return`<div style="display:flex;align-items:center;gap:7px;padding:8px 10px;border-radius:var(--radius);border:1.5px solid ${on?'var(--amber)':'var(--border)'};background:${on?'var(--amber-light)':'var(--surface)'};cursor:pointer;font-size:.8125rem;font-weight:500;transition:all .15s;user-select:none;color:${on?'#78350f':'var(--text)'}" onclick="toggleHolFolga('${f.key}')">
    <div style="width:7px;height:7px;border-radius:2px;background:${f.bg};border:1px solid ${f.border}"></div>
    ${f.label}${on?'<span style="margin-left:auto;font-size:.75rem">✓</span>':''}
  </div>`;}).join('');
}
window.saveDay=()=>{
  if(!holEditDay)return; const isH=document.getElementById('htog').checked;
  const atual=sched[holEditDay]||{};
  if(isH){sched[holEditDay]={...atual,type:'holiday',label:document.getElementById('hname').value.trim()||'Feriado',shifts:modalDay.shifts,folgam:modalDay.folgam};}
  else if(!modalDay.shifts.length&&!modalDay.folgam.length&&!(atual.ausencias||[]).length){delete sched[holEditDay];}
  else{const n={...atual,shifts:modalDay.shifts,folgam:modalDay.folgam}; delete n.type; delete n.label; sched[holEditDay]=n;}
  closeHolModal(); autoSave(); renderEditor(); renderSidebar(); runCltChecks();
};

// ── Swap modal ────────────────────────────────
window.openSwapModal=()=>{
  const opts=funcs.map(f=>`<option value="${f.key}">${f.label}</option>`).join('');
  ['sw-fa','sw-fb'].forEach(id=>document.getElementById(id).innerHTML=opts);
  ['sw-da','sw-da-new','sw-db','sw-db-new','sw-reason'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('swap-modal').style.display='flex';
};
window.closeSwapModal=()=>document.getElementById('swap-modal').style.display='none';
window.closeSwapOuter=e=>{if(e.target===document.getElementById('swap-modal'))closeSwapModal();};
window.confirmSwap=async()=>{
  const fA=document.getElementById('sw-fa').value,fB=document.getElementById('sw-fb').value;
  const dA=+document.getElementById('sw-da').value,dAnew=+document.getElementById('sw-da-new').value;
  const dB=+document.getElementById('sw-db').value,dBnew=+document.getElementById('sw-db-new').value;
  const reason=document.getElementById('sw-reason').value.trim();
  if(!fA||!fB||!dA||!dAnew||!dB||!dBnew){toast('Preencha todos os campos');return;}
  const move=(from,to,key)=>{
    if(!sched[from])return; const idx=sched[from].shifts?.findIndex(s=>s.key===key);
    if(idx===-1||idx===undefined)return;
    const shift={...sched[from].shifts[idx],isSwap:true};
    sched[from].shifts.splice(idx,1);
    if(!sched[to])sched[to]={shifts:[],folgam:[]};
    if(!sched[to].shifts)sched[to].shifts=[];
    sched[to].shifts.push(shift);
  };
  move(dA,dAnew,fA); move(dB,dBnew,fB);
  await addDoc(collection(db,`historico_${lojaId}`),{
    action:'Troca de turno',month:mKey(vY,vM),year:vY,monthIdx:vM,user:userEmail,
    ts:new Date().toISOString(),
    changes:[{type:'swap',funcA:fA,labelA:fByKey(fA).label,dayA:dA,dayAnew:dAnew,funcB:fB,labelB:fByKey(fB).label,dayB:dB,dayBnew:dBnew,reason}],
  });
  closeSwapModal(); autoSave(); renderEditor(); renderSidebar(); runCltChecks();
  toast(`Troca registrada: ${fByKey(fA).label.split(' ')[0]} ↔ ${fByKey(fB).label.split(' ')[0]}`);
};

// ── History modal ─────────────────────────────
window.openHistoryModal=async()=>{
  document.getElementById('history-modal').style.display='flex';
  const body=document.getElementById('hist-body');
  body.innerHTML='<div class="loading-state"><div class="spinner spinner--sm"></div> Carregando…</div>';
  try{
    const snap=await getDocs(query(collection(db,`historico_${lojaId}`),orderBy('ts','desc'),limit(50)));
    if(snap.empty){body.innerHTML='<div class="no-hist">Nenhuma alteração registrada ainda.</div>';return;}
    body.innerHTML=snap.docs.map(d=>{
      const h=d.data(); const dt=new Date(h.ts);
      const dtStr=`${dt.toLocaleDateString('pt-BR')} ${dt.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}`;
      const ch=(h.changes||[]).map(c=>{
        if(c.type==='swap')
          return `<div style="margin-top:3px">Troca: ${c.labelA?.split(' ')[0]} dia ${c.dayA}→${c.dayAnew} ↔ ${c.labelB?.split(' ')[0]} dia ${c.dayB}→${c.dayBnew}${c.reason?` (${c.reason})`:''}</div>`;
        return `<div style="margin-top:3px">Dia ${c.day}: <span class="diff-before">Antes: ${describeDay(c.before)}</span><span class="diff-after">Depois: ${describeDay(c.after)}</span></div>`;
      }).join('');
      return `<div class="hist-entry">
        <div class="hist-entry__time">${dtStr}</div>
        <div class="hist-entry__body">
          <div class="hist-action">${h.action} · ${ML[h.monthIdx]} ${h.year}</div>
          <div class="hist-user">por ${h.user}</div>
          <div class="hist-detail">${ch}</div>
        </div>
      </div>`;
    }).join('');
  }catch(e){body.innerHTML='<div class="no-hist">Erro ao carregar.</div>';}
};
window.closeHistModal=()=>document.getElementById('history-modal').style.display='none';
window.closeHistOuter=e=>{if(e.target===document.getElementById('history-modal'))closeHistModal();};

// ── Archive modal ─────────────────────────────
window.openArchiveModal=async()=>{
  document.getElementById('archive-modal').style.display='flex';
  document.getElementById('arch-title').textContent=`Escalas anteriores · ${lojaInfo().nome}`;
  const body=document.getElementById('arch-body');
  body.innerHTML='<div class="loading-state"><div class="spinner spinner--sm"></div></div>';
  try{
    const snap=await getDocs(collection(db,col(lojaId)));
    const nowKey=mKey(now.getFullYear(),now.getMonth());
    const months=snap.docs.map(d=>({key:d.id,data:d.data()})).filter(m=>m.key<nowKey).sort((a,b)=>b.key.localeCompare(a.key));
    if(!months.length){body.innerHTML='<div class="no-hist">Nenhuma escala anterior.</div>';return;}
    body.innerHTML='<div class="archive-list">'+months.map(m=>{
      const[y,mo]=m.key.split('-').map(Number);
      const total=Object.values(m.data.days||{}).reduce((a,d)=>a+(d.shifts||[]).length,0);
      const fo=Object.values(m.data.days||{}).reduce((a,d)=>a+(d.folgam||[]).length,0);
      const pubBadge=m.data.published?`<span class="badge badge--green">Publicado</span>`:`<span class="badge badge--neutral">Rascunho</span>`;
      return`<div class="archive-item" onclick="openArchiveMonth('${m.key}',${JSON.stringify(m.data.days||{}).replace(/'/g,'&#39;')})">
        <div><div class="archive-item__label">${ML[mo-1]} ${y}</div><div class="archive-item__meta">${total} turnos · ${fo} folgas</div></div>
        <div class="archive-item__right">${pubBadge}<span style="color:var(--text-faint)">›</span></div>
      </div>`;
    }).join('')+'</div>';
  }catch(e){body.innerHTML='<div class="no-hist">Erro ao carregar.</div>';}
};
window.openArchiveMonth=(key,days)=>{
  const[y,mo]=key.split('-').map(Number);
  const dim=new Date(y,mo,0).getDate(), fw=new Date(y,mo-1,1).getDay();
  let html=`<button class="arch-back" onclick="openArchiveModal()">‹ Voltar</button>
    <div style="font-size:1rem;font-weight:700;margin-bottom:.5rem">${ML[mo-1]} ${y}</div>
    <div class="arch-cal">
      ${WD.map(w=>`<div class="arch-wday">${w}</div>`).join('')}
      ${Array(fw).fill('<div class="arch-day arch-day--empty"></div>').join('')}`;
  for(let d=1;d<=dim;d++){
    const data=days[d]||{};
    html+=`<div class="arch-day"><div class="arch-day__num">${d}</div>`;
    if(data.type==='holiday'){html+=`<div class="arch-chip" style="background:var(--amber-light);color:#78350f;border-color:#fde68a">${data.label||'Feriado'}</div>`;}
    else{(data.shifts||[]).forEach(s=>{const f=fByKey(s.key);html+=`<div class="arch-chip" style="background:${f.bg};color:${f.text};border-color:${f.border}">${f.label.split(' ')[0]}</div>`;});(data.folgam||[]).forEach(k=>{const f=fByKey(k);html+=`<div class="arch-off">${f.label.split(' ')[0]}</div>`;});}
    html+=`</div>`;
  }
  html+='</div>';
  document.getElementById('arch-body').innerHTML=html;
};
window.closeArchiveModal=()=>document.getElementById('archive-modal').style.display='none';
window.closeArchiveOuter=e=>{if(e.target===document.getElementById('archive-modal'))closeArchiveModal();};

// ── Copy modal ────────────────────────────────
window.openCopyModal=async()=>{
  selCopyKey=null;
  document.getElementById('copy-target').textContent=`${ML[vM]} ${vY}`;
  document.getElementById('btn-confirm-copy').disabled=true;
  document.getElementById('btn-confirm-copy').style.opacity='.4';
  document.getElementById('copy-modal').style.display='flex';
  const list=document.getElementById('copy-list');
  list.innerHTML='<div class="loading-state"><div class="spinner spinner--sm"></div></div>';
  try{
    const snap=await getDocs(collection(db,col(lojaId)));
    const curKey=mKey(vY,vM);
    const months=snap.docs.map(d=>({key:d.id,data:d.data()})).filter(m=>m.key!==curKey).sort((a,b)=>b.key.localeCompare(a.key)).slice(0,12);
    if(!months.length){list.innerHTML='<div class="no-hist">Nenhum mês disponível.</div>';return;}
    list.innerHTML='<div class="copy-list">'+months.map(m=>{
      const[y,mo]=m.key.split('-').map(Number);
      const total=Object.values(m.data.days||{}).reduce((a,d)=>a+(d.shifts||[]).length,0);
      return`<div class="copy-item" id="ci-${m.key}" onclick="selectCopyMonth('${m.key}')">
        <div class="copy-item__label">${ML[mo-1]} ${y}</div>
        <div class="copy-item__count">${total} turnos</div>
      </div>`;
    }).join('')+'</div>';
  }catch(e){list.innerHTML='<div class="no-hist">Erro ao carregar.</div>';}
};
window.selectCopyMonth=key=>{
  selCopyKey=key;
  document.querySelectorAll('.copy-item').forEach(el=>el.classList.remove('copy-item--selected'));
  document.getElementById('ci-'+key)?.classList.add('copy-item--selected');
  const btn=document.getElementById('btn-confirm-copy'); btn.disabled=false; btn.style.opacity='1';
};
window.confirmCopy=async()=>{
  if(!selCopyKey)return;
  try{
    const snap=await getDoc(doc(db,col(lojaId),selCopyKey));
    if(!snap.exists()){toast('Mês não encontrado');return;}
    const src=snap.data().days||{};
    const soSetor=setorAdmin!=='todos', meu=k=>setorDe(fByKey(k))===setorAdmin;
    if(soSetor){ // mantém os outros setores como estão; troca só o setor selecionado
      Object.keys(sched).forEach(d=>{const x=sched[d]; if(!x)return; x.shifts=(x.shifts||[]).filter(t=>!meu(t.key)); x.folgam=(x.folgam||[]).filter(k=>!meu(k));});
    } else sched={};
    Object.entries(src).forEach(([d,data])=>{
      const sh=(data.shifts||[]).filter(t=>!soSetor||meu(t.key)).map(t=>({key:t.key,time:t.time}));
      const fo=(data.folgam||[]).filter(k=>!soSetor||meu(k));
      const x=sched[d]||(sched[d]={}); x.shifts=[...(x.shifts||[]),...sh]; x.folgam=[...(x.folgam||[]),...fo];
      if(data.type&&!x.type){x.type=data.type; x.label=data.label;}
    });
    Object.keys(sched).forEach(d=>{const x=sched[d]; if(!x.type&&!x.shifts?.length&&!x.folgam?.length&&!(x.ausencias||[]).length)delete sched[d];});
    closeCopyModal(); autoSave(); renderEditor(); renderSidebar(); runCltChecks(); loadFerBanner();
    toast('Escala copiada! Ajuste as exceções e publique.');
  }catch(e){toast('Erro ao copiar.');}
};
window.closeCopyModal=()=>{document.getElementById('copy-modal').style.display='none';selCopyKey=null;};
window.closeCopyOuter=e=>{if(e.target===document.getElementById('copy-modal'))closeCopyModal();};

// ── Pattern modal ─────────────────────────────
window.openPatternModal=()=>{
  patternState={};
  document.getElementById('pattern-turno').innerHTML=turnosAtivos.map(t=>`<option value="${t.value}">${t.label} — ${t.value}</option>`).join('');
  document.getElementById('pattern-rows').innerHTML=WD.map((w,i)=>`
    <div class="pattern-row">
      <span class="pattern-wday ${i===0||i===6?'pattern-wday--we':''}">${w}</span>
      <div class="pattern-funcs" id="pf-${i}">
        ${funcs.map(f=>`<div class="pattern-func" id="pfc-${i}-${f.key}" onclick="togglePatternFunc(${i},'${f.key}')">${f.label.split(' ')[0]}</div>`).join('')}
      </div>
    </div>`).join('');
  document.getElementById('pattern-modal').style.display='flex';
};
window.togglePatternFunc=(dow,key)=>{
  if(!patternState[dow])patternState[dow]=[];
  const idx=patternState[dow].indexOf(key); const chip=document.getElementById(`pfc-${dow}-${key}`); const f=fByKey(key);
  if(idx>=0){patternState[dow].splice(idx,1);chip.className='pattern-func';chip.style.background='var(--neutral-100)';chip.style.color='var(--text-muted)';chip.style.borderColor='var(--border)';}
  else{patternState[dow].push(key);chip.className='pattern-func pattern-func--on';chip.style.background=f.bg;chip.style.color=f.text;chip.style.borderColor=f.border;}
};
window.applyPattern=()=>{
  const turno=document.getElementById('pattern-turno').value;
  const dim=new Date(vY,vM+1,0).getDate(); let applied=0;
  for(let d=1;d<=dim;d++){
    const dow=new Date(vY,vM,d).getDay(); const fs=patternState[dow]||[];
    if(!fs.length||sched[d]?.type==='holiday')continue;
    if(!sched[d])sched[d]={shifts:[],folgam:[]};
    fs.forEach(key=>{if(!(sched[d].shifts||[]).some(s=>s.key===key)){if(!sched[d].shifts)sched[d].shifts=[];sched[d].shifts.push({key,time:turno});applied++;}});
  }
  closePatternModal(); autoSave(); renderEditor(); renderSidebar(); runCltChecks();
  toast(`Padrão aplicado — ${applied} turnos adicionados`);
};
window.closePatternModal=()=>document.getElementById('pattern-modal').style.display='none';
window.closePatternOuter=e=>{if(e.target===document.getElementById('pattern-modal'))closePatternModal();};


// ── PDF Export (admin) ────────────────────────
window.exportSchedulePDF = () => {
  const prev = document.title;
  document.title = `Escala-LaRose-${lojaInfo().nome.replace(/ /g,'-')}-${ML[vM]}-${vY}`;
  window.print();
  document.title = prev;
};


// ── Funcionários Manager ──────────────────────
// Colors palette for new employees
// Color palette: 12 distinct, high-contrast, professional colors
// Each has strong readable text, clear background, and visible border
// Avoids confusion with absence types (red, blue, purple, amber, soft-green)
const FUNC_COLORS = [
  // Warm spectrum
  { bg:'#fff0f6', text:'#9d174d', border:'#f9a8d4', label:'Rosa'     }, // hot-pink — vivid
  { bg:'#fff7ed', text:'#c2410c', border:'#fb923c', label:'Laranja'   }, // deep-orange
  { bg:'#fefce8', text:'#854d0e', border:'#fbbf24', label:'Dourado'   }, // golden-yellow
  // Cool spectrum
  { bg:'#ecfdf5', text:'#065f46', border:'#34d399', label:'Esmeralda' }, // emerald-green
  { bg:'#e0fdfa', text:'#164e63', border:'#22d3ee', label:'Cyan'      }, // cyan-teal
  { bg:'#eff6ff', text:'#1d4ed8', border:'#60a5fa', label:'Azul'      }, // royal-blue
  { bg:'#f5f3ff', text:'#5b21b6', border:'#a78bfa', label:'Violeta'   }, // violet
  // Neutral-warm
  { bg:'#fdf2ff', text:'#7e22ce', border:'#c084fc', label:'Púrpura'   }, // purple
  { bg:'#fef2f2', text:'#b91c1c', border:'#f87171', label:'Vermelho'  }, // red (kept for its uniqueness)
  { bg:'#f0fdf4', text:'#15803d', border:'#4ade80', label:'Verde'     }, // bright-green
  { bg:'#fff1f2', text:'#be123c', border:'#fb7185', label:'Rose'      }, // rose-coral
  { bg:'#fafafa', text:'#374151', border:'#9ca3af', label:'Cinza'     }, // slate-gray
];

let funcEditList = []; // working copy
let selectedColor = 0;

window.openFuncManager = async () => {
  if (!funcsLoaded[lojaId]) await loadFuncsFromDB(lojaId);
  // Clone current funcs
  funcEditList = JSON.parse(JSON.stringify(funcs));
  selectedColor = 0;

  document.getElementById('func-modal-title').textContent =
    `Equipe · ${lojaInfo().nome}`;

  renderFuncList();
  renderColorPicker();
  renderNewSetorSelect();

  // Clear add form
  document.getElementById('fnew-name').value = '';
  document.getElementById('fnew-key').value  = '';
  const _n = document.getElementById('fnew-setor-novo'); if (_n) { _n.value=''; _n.style.display='none'; }

  document.getElementById('func-modal').style.display = 'flex';
};

// opções de setor: padrão + os já usados na equipe em edição
function setorOptions(sel) {
  const usados = funcEditList.map(setorDe);
  const lista  = [...new Set([...SETORES_PADRAO, ...usados, ...(sel ? [sel] : [])])]
                   .filter(n => n !== SETOR_SEM || usados.includes(SETOR_SEM) || sel === SETOR_SEM);
  return lista.map(n => `<option value="${n.replace(/"/g,'&quot;')}" ${n===sel?'selected':''}>${n}</option>`).join('')
       + '<option value="__novo__">➕ Novo setor…</option>';
}
function renderNewSetorSelect(forcar) {
  const el = document.getElementById('fnew-setor');
  const box = document.getElementById('fnew-setor-chips');
  if (!el || !box) return;
  let sel = forcar || el.value;
  const usados = funcEditList.map(setorDe);
  const lista = [...new Set([...SETORES_PADRAO, ...usados, ...(sel && sel !== '__novo__' ? [sel] : [])])]
    .filter(n => n !== SETOR_SEM || usados.includes(SETOR_SEM));
  if (!sel) sel = lista[0] || SETORES_PADRAO[0];
  el.value = sel;
  const esc = t => String(t).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  box.innerHTML = lista.map(n => `<button type="button" role="radio" aria-checked="${n===sel}" class="setor-chip${n===sel?' on':''}" data-v="${esc(n)}">${setorIcone(n)} ${esc(n)}</button>`).join('')
    + `<button type="button" role="radio" aria-checked="${sel==='__novo__'}" class="setor-chip setor-chip--novo${sel==='__novo__'?' on':''}" data-v="__novo__">＋ Novo setor</button>`;
  box.querySelectorAll('.setor-chip').forEach(btn => btn.onclick = () => {
    el.value = btn.dataset.v; renderNewSetorSelect(); onNewSetorChange(el);
  });
}
function perguntarNovoSetor() {
  const n = (prompt('Nome do novo setor (ex: Açougue, Padaria, Caixa):') || '').trim().slice(0, 24);
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
}
window.setFuncSetor = (i, v) => {
  if (v === '__novo__') { v = perguntarNovoSetor(); if (!v) { renderFuncList(); return; } }
  funcEditList[i].setor = v;
  renderFuncList(); renderNewSetorSelect();
};
window.onNewSetorChange = el => {
  const inp = document.getElementById('fnew-setor-novo');
  const novo = el.value === '__novo__';
  if (inp) { inp.style.display = novo ? 'block' : 'none'; if (novo) inp.focus(); }
};

function renderFuncList() {
  const el = document.getElementById('func-list');
  if (!funcEditList.length) {
    el.innerHTML = '<p class="empty-hint">Nenhum funcionário nesta loja ainda. Use o formulário abaixo para adicionar o primeiro.</p>';
    return;
  }
  el.innerHTML = funcEditList.map((f, i) => `
    <div class="func-manager-item">
      <div class="fmi-swatch" style="background:${f.bg};color:${f.text};border-color:${f.border}">
        ${f.label.split(' ').map(w=>w[0]).slice(0,2).join('')}
      </div>
      <div class="fmi-body">
        <span class="fmi-name">${f.label}</span>
        <select class="fmi-setor" onchange="setFuncSetor(${i}, this.value)" aria-label="Setor de ${f.label}">${setorOptions(setorDe(f))}</select>
      </div>
      <button class="fmi-del" onclick="removeFuncLocal(${i})" title="Remover ${f.label}" aria-label="Remover ${f.label}">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
        </svg>
      </button>
    </div>`).join('');
}

function renderColorPicker() {
  const el = document.getElementById('func-colors');
  el.innerHTML = FUNC_COLORS.map((col, i) => `
    <div class="color-opt ${i===selectedColor?'color-opt--on':''}"
      style="background:${col.bg};border-color:${i===selectedColor?col.text:'rgba(0,0,0,.08)'}"
      onclick="selectColor(${i})" title="${col.label}">
      <span style="font-size:.5625rem;font-weight:700;color:${col.text};opacity:${i===selectedColor?1:.7}">${col.label}</span>
    </div>`).join('');
}

window.selectColor = i => { selectedColor = i; renderColorPicker(); };

window.removeFuncLocal = i => {
  const f = funcEditList[i];
  const usos = Object.values(sched).filter(d =>
    (d.shifts||[]).some(s=>s.key===f.key) || (d.folgam||[]).includes(f.key)).length;
  if (usos && !confirm(`${f.label} tem ${usos} dia(s) na escala deste mês. ` +
      `Remover mesmo assim? Os dias dele ficarão sem nome até serem ajustados.`)) return;
  funcEditList.splice(i, 1);
  renderFuncList();
  toast(`${f.label} removido — toque em “Salvar equipe” para confirmar`);
};

// Auto-generate key from name
document.addEventListener('input', e => {
  if (e.target.id !== 'fnew-name') return;
  const key = e.target.value
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]/g,'')
    .slice(0, 20);
  document.getElementById('fnew-key').value = key;
});

window.addFuncLocal = () => {
  const name = document.getElementById('fnew-name').value.trim().replace(/\s+/g,' ');
  let   key  = document.getElementById('fnew-key').value.trim().toLowerCase();
  const selS = document.getElementById('fnew-setor');
  let setor  = selS ? selS.value : SETORES_PADRAO[0];

  if (!name) { toast('Digite o nome do funcionário', 'warn'); document.getElementById('fnew-name').focus(); return; }
  if (setor === '__novo__') {
    const inp = document.getElementById('fnew-setor-novo');
    const n = ((inp && inp.value) || '').trim().slice(0, 24);
    if (!n) { toast('Digite o nome do novo setor', 'warn'); if (inp) inp.focus(); return; }
    setor = n.charAt(0).toUpperCase() + n.slice(1);
  }
  // chave interna automática e única (o usuário não precisa se preocupar com isso)
  if (!key) key = 'f' + Date.now().toString(36);
  const base = key; let n = 2;
  while (funcEditList.some(f => f.key === key)) key = base + n++;
  if (funcEditList.some(f => f.label.toLowerCase() === name.toLowerCase()) &&
      !confirm(`Já existe um funcionário chamado “${name}” nesta loja. Adicionar mesmo assim?`)) return;

  const col = FUNC_COLORS[selectedColor];
  funcEditList.push({ key, label: name, setor, bg: col.bg, text: col.text, border: col.border });
  document.getElementById('fnew-name').value = '';
  document.getElementById('fnew-key').value  = '';
  const inpN = document.getElementById('fnew-setor-novo'); if (inpN) { inpN.value=''; inpN.style.display='none'; }
  renderFuncList();
  renderNewSetorSelect(setor);
  // sugere a próxima cor livre para o próximo cadastro
  selectedColor = (selectedColor + 1) % FUNC_COLORS.length; renderColorPicker();
  toast(`${name} adicionado em ${setor}. Toque em “Salvar equipe” para confirmar.`, 'ok');
  const lst = document.getElementById('func-list'); if (lst) lst.scrollTop = lst.scrollHeight;
};

window.saveFuncs = async () => {
  funcEditList.forEach(f => { if (!f.setor) f.setor = SETOR_SEM; });
  delete funcEditList.__extra;
  // Save to Firestore under config collection
  const key = `config_${lojaId}`;
  try {
    await setDoc(doc(db, 'configuracoes', key), {
      funcionarios: funcEditList,
      updatedAt: new Date().toISOString(),
      updatedBy: userEmail,
    });
    // Update local state
    FUNCIONARIOS[lojaId] = funcEditList;
    funcs = FUNCIONARIOS[lojaId];
    funcsLoaded[lojaId] = true;
    buildDragPanel();
    renderEditor(); renderSidebar(); runCltChecks();
    closeFuncModal();
    toast('Equipe salva!', 'ok');
  } catch(e) {
    console.error(e);
    toast('NÃO foi possível salvar a equipe. Verifique a internet e se você está logado.', 'err');
  }
};

// Carrega equipe do Firestore. Guarda contra resposta atrasada de outra loja
// (race condition que fazia o funcionário "sumir" depois de salvo).
const funcsLoaded = {};
async function loadFuncsFromDB(id = lojaId) {
  try {
    const snap = await getDoc(doc(db, 'configuracoes', `config_${id}`));
    if (snap.exists() && Array.isArray(snap.data().funcionarios)) {
      FUNCIONARIOS[id] = snap.data().funcionarios;
      if (id === lojaId) {
        funcs = FUNCIONARIOS[id];
        buildDragPanel();
      }
    }
    funcsLoaded[id] = true;
  } catch(e) {
    console.error('loadFuncsFromDB', e);
    toast('Não foi possível carregar a equipe salva. Verifique a conexão.', 'err');
  }
}

window.closeFuncModal  = () => document.getElementById('func-modal').style.display='none';
window.closeFuncOuter  = e => { if(e.target===document.getElementById('func-modal')) closeFuncModal(); };



// ── Copy Day ─────────────────────────────────
let copyDaySource = null;

window.openCopyDayModal = (day) => {
  copyDaySource = day;
  document.getElementById('copy-from-label').textContent =
    `${day} de ${ML[vM]} (${WD[new Date(vY,vM,day).getDay()]})`;
  document.getElementById('copy-to-day').value = '';
  document.getElementById('copy-append').checked = false;
  document.getElementById('copy-day-modal').style.display = 'flex';
};
window.closeCopyDayModal = () => {
  document.getElementById('copy-day-modal').style.display = 'none';
  copyDaySource = null;
};
window.confirmCopyDay = () => {
  const toDay  = parseInt(document.getElementById('copy-to-day').value);
  const append = document.getElementById('copy-append').checked;
  const dim    = new Date(vY,vM+1,0).getDate();
  if (!toDay || toDay < 1 || toDay > dim) { toast('Dia inválido'); return; }
  if (toDay === copyDaySource)            { toast('Escolha um dia diferente'); return; }
  const src = sched[copyDaySource] || {};
  if (append) {
    const dest = sched[toDay] || {};
    sched[toDay] = {
      ...dest,
      shifts:    [...(dest.shifts||[]),    ...(src.shifts||[]).filter(s=>!(dest.shifts||[]).some(d=>d.key===s.key&&d.time===s.time))],
      folgam:    [...new Set([...(dest.folgam||[]),    ...(src.folgam||[])])],
      ausencias: [...(dest.ausencias||[]), ...(src.ausencias||[]).filter(a=>!(dest.ausencias||[]).some(d=>d.key===a.key&&d.tipo===a.tipo))],
    };
  } else {
    sched[toDay] = JSON.parse(JSON.stringify(src));
  }
  closeCopyDayModal();
  autoSave(); renderEditor(); renderSidebar(); runCltChecks();
  toast(`Dia ${copyDaySource} → Dia ${toDay} copiado`);
};


// ── Turno Manager ─────────────────────────────
async function loadTurnos() {
  try {
    const snap = await getDoc(doc(db, 'configuracoes', `turnos_${lojaId}`));
    if (snap.exists() && snap.data().turnos?.length) {
      turnosAtivos = snap.data().turnos;
      buildDragPanel();
    }
  } catch(e) { /* use defaults */ }
}

async function saveTurnos() {
  try {
    await setDoc(doc(db, 'configuracoes', `turnos_${lojaId}`), {
      turnos: turnosAtivos, updatedAt: new Date().toISOString()
    });
    toast('✓ Turnos salvos');
  } catch(e) { toast('Não salvou os turnos. Verifique a internet e tente de novo.', 'err'); }
}

window.openTurnoManager = () => {
  renderTurnoList(); ligarCampoHorario('new-turno-value','new-turno-prev',()=>R5X2_BASE_MIN);
  document.getElementById('turno-modal').style.display = 'flex';
};
window.closeTurnoModal = () => document.getElementById('turno-modal').style.display = 'none';
window.closeTurnoOuter = e => { if(e.target===document.getElementById('turno-modal')) closeTurnoModal(); };

function turnoHours(val) { const r = parseHorario(val); return r.ok ? fmtDur(r.min) : ''; }
const escAttr = t => String(t).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');

function renderTurnoList() {
  document.getElementById('turno-list').innerHTML = turnosAtivos.map((t,i) => {
    const r = parseHorario(t.value);
    const dup = turnosAtivos.some((o,j) => j!==i && o.label.trim().toLowerCase()===t.label.trim().toLowerCase());
    let badge = '', cor = 'var(--red)';
    if (!r.ok) badge = '✕ horário inválido';
    else {
      const av = avisosDuracao(r.min, R5X2_BASE_MIN).find(x => x.type!=='info');
      badge = (av ? '⚠ ' : '') + fmtDur(r.min) + (av ? ' — ' + av.msg.replace(/^jornada de [^—]+— /,'') : '');
      cor = av ? 'var(--amber-d)' : 'var(--green-d)';
    }
    return `
    <div class="turno-mgr-item" id="tmgr-${i}">
      <div class="turno-mgr-item__body">
        <input class="input turno-mgr-item__label${dup?' input--err':''}" value="${escAttr(t.label)}" maxlength="24" aria-label="Nome do turno"
          onchange="renameTurno(${i},this.value)" placeholder="Nome" style="height:36px;font-size:.8125rem;font-weight:700;width:96px">
        <input class="input turno-mgr-item__time${r.ok?'':' input--err'}" value="${escAttr(t.value)}" maxlength="30" aria-label="Horário do turno"
          onchange="updateTurnoTime(${i},this.value)" placeholder="08:00–16:20" title="Pode digitar 8:00-16:20, 0800 1620…"
          style="height:36px;font-size:.8125rem;font-family:var(--mono);width:120px">
        <span class="turno-mgr-badge" style="color:${cor}">${badge}${dup?' · nome repetido':''}</span>
      </div>
      <button class="btn btn--ghost btn--sm btn--icon" onclick="duplicateTurno(${i})" title="Duplicar" aria-label="Duplicar turno ${escAttr(t.label)}">⎘</button>
      <button class="btn btn--danger btn--sm btn--icon" onclick="deleteTurno(${i})" title="Excluir" aria-label="Excluir turno ${escAttr(t.label)}">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
      </button>
    </div>`;
  }).join('');
}

window.renameTurno = (i, v) => {
  v = v.trim();
  if (!v) { toast('O turno precisa de um nome', 'warn'); renderTurnoList(); return; }
  turnosAtivos[i].label = v; buildDragPanel(); renderTurnoList();
  if (turnosAtivos.some((o,j) => j!==i && o.label.trim().toLowerCase()===v.toLowerCase())) toast(`Já existe outro turno chamado “${v}”`, 'warn');
};

window.updateTurnoTime = (i, val) => {
  const r = parseHorario(val);
  if (!r.ok) { toast(r.erro + ' — mantive o horário anterior', 'warn'); renderTurnoList(); return; }
  turnosAtivos[i].value = r.norm;
  buildDragPanel(); renderTurnoList();
  const av = avisosDuracao(r.min, R5X2_BASE_MIN).filter(x => x.type!=='info');
  if (av.length) toast(av.map(a => a.msg).join('; '), 'warn');
};

window.deleteTurno = i => {
  if (turnosAtivos.length <= 1) { toast('Precisa ter ao menos 1 turno', 'warn'); return; }
  const t = turnosAtivos[i];
  if (!confirm(`Excluir o turno “${t.label}” (${t.value})?\n\nOs dias da escala que já usam esse horário NÃO mudam. Ele só deixa de aparecer nos botões.`)) return;
  turnosAtivos.splice(i, 1);
  buildDragPanel(); renderTurnoList();
  toast(`Turno “${t.label}” excluído. Toque em “Salvar turnos” para confirmar.`, 'ok');
};

window.addTurno = () => {
  const label = document.getElementById('new-turno-label').value.trim();
  const inp = document.getElementById('new-turno-value');
  if (!label) { toast('Dê um nome ao turno (ex.: Manhã C)', 'warn'); document.getElementById('new-turno-label').focus(); return; }
  const r = parseHorario(inp.value);
  if (!r.ok) { inp.classList.add('input--err'); inp.focus(); toast(r.erro, 'warn'); return; }
  inp.classList.remove('input--err');
  if (turnosAtivos.find(t=>t.label.toLowerCase()===label.toLowerCase())) { toast(`Já existe um turno chamado “${label}”`, 'warn'); return; }
  turnosAtivos.push({ label, value: r.norm });
  document.getElementById('new-turno-label').value = '';
  inp.value = ''; inp.__atualiza?.();
  buildDragPanel(); renderTurnoList();
  toast(`✓ Turno “${label}” criado. Toque em “Salvar turnos” para confirmar.`, 'ok');
  const av = avisosDuracao(r.min, R5X2_BASE_MIN).filter(x => x.type!=='info');
  if (av.length) toast(av.map(a => a.msg).join('; '), 'warn');
};

// Duplicar um turno (copia o horário; você muda o nome)
window.duplicateTurno = i => {
  const t = turnosAtivos[i];
  let nome = t.label + ' (cópia)', n = 2;
  while (turnosAtivos.some(o => o.label.toLowerCase()===nome.toLowerCase())) nome = `${t.label} (cópia ${n++})`;
  turnosAtivos.splice(i+1, 0, { label: nome, value: t.value });
  buildDragPanel(); renderTurnoList();
  toast('Turno duplicado. Ajuste o nome e o horário.', 'ok');
};

window.saveTurnosAndClose = async () => {
  const ruim = turnosAtivos.find(t => !parseHorario(t.value).ok);
  if (ruim) { toast(`O turno “${ruim.label}” está com horário inválido. Corrija antes de salvar.`, 'err'); return; }
  const nomes = turnosAtivos.map(t => t.label.trim().toLowerCase());
  if (new Set(nomes).size !== nomes.length) { toast('Há turnos com o mesmo nome. Renomeie antes de salvar.', 'err'); return; }
  await saveTurnos();
  closeTurnoModal();
};


// ── Mobile tap — chip selection without drag ──────────
let mobilePendingType = null;
let mobilePendingData = null;

function setPending(txt) {
  const b = document.getElementById('m-pending'); if (!b) return;
  if (txt) { b.querySelector('.m-pending__txt').textContent = txt; b.hidden = false; document.body.classList.add('has-pending'); }
  else     { b.hidden = true; document.body.classList.remove('has-pending'); }
}
window.cancelPending = () => {
  mobilePendingType = null; mobilePendingData = null;
  highlightCells(false); setPending('');
};

window.mobileSelectFunc = funcKey => {
  mobilePendingType = 'func';
  mobilePendingData = { key: funcKey };
  setPending(`Passo 2 de 2 · ${fByKey(funcKey).label.split(' ')[0]} escolhido(a). Toque no DIA do calendário.`);
  highlightCells(true);
};

window.mobileSelectTurno = turno => {
  mobilePendingType = 'turno';
  mobilePendingData = turno;
  setPending(`Passo 2 de 2 · Turno ${turno.label} (${turno.value}) escolhido. Toque no DIA do calendário.`);
  highlightCells(true);
};

window.mobileAusencia = key => {
  mobilePendingType = 'ausencia';
  mobilePendingData = { key };
  const aus = AUSENCIAS.find(a=>a.key===key);
  setPending(`Passo 2 de 2 · ${aus?.icon} ${aus?.label} escolhido. Toque no DIA do calendário.`);
  highlightCells(true);
};

// Folga: antes só funcionava arrastando — agora também por toque
window.mobileFolga = () => {
  mobilePendingType = 'folga';
  mobilePendingData = {};
  setPending('Passo 2 de 2 · Folga escolhida. Toque no DIA do calendário.');
  highlightCells(true);
};

function highlightCells(on) {
  document.querySelectorAll('.cal-cell:not(.cal-cell--empty)').forEach(el => el.classList.toggle('cal-cell--pick', on));
}

function handleMobileCellTap(day) {
  if (!mobilePendingType) return;
  highlightCells(false); setPending('');
  const e = { clientX: window.innerWidth/2, clientY: window.innerHeight/2 };
  if (!sched[day]) sched[day] = { shifts:[], folgam:[] };
  if (mobilePendingType === 'func')    { showTurnoPopup(day, mobilePendingData.key, e.clientX, e.clientY); }
  else if (mobilePendingType === 'turno')  { showFuncSelForTurno(day, mobilePendingData, e); }
  else if (mobilePendingType === 'ausencia') { showAusenciaSel(day, mobilePendingData.key, e); }
  else if (mobilePendingType === 'folga')    { showFolgaSel(day, e); }
  mobilePendingType = null;
  mobilePendingData = null;
}

// Navegação de mês por setas (usada na barra do celular)
window.shiftMonth = dir => {
  vM += dir;
  if (vM < 0)  { vM = 11; vY--; }
  if (vM > 11) { vM = 0;  vY++; }
  document.getElementById('year-label').textContent = vY;
  renderMonthGrid(); loadMonth();
};

// Copiar dia a partir do modal do dia (no celular os botões da célula ficam ocultos)
window.copyFromHolModal = () => { const d = holEditDay; closeHolModal(); if (d) openCopyDayModal(d); };

// ── Boot ──────────────────────────────────────
document.getElementById('year-label').textContent=vY;
renderMonthGrid();
