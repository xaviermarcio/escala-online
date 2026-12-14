// ─────────────────────────────────────────────
//  La Rose Escala · Admin — camada de interface do celular
//  (barra inferior, painéis, ajuda, instalação). Não mexe nas regras
//  da escala: só chama as funções que o admin.js já expõe em `window`.
// ─────────────────────────────────────────────
const $  = id => document.getElementById(id);
const mq = window.matchMedia('(max-width: 900px)');

// ── Painéis (sheets) ──────────────────────────
const TITULOS = { mais: 'Mais opções', ajuda: 'Como usar este painel', alertas: 'Alertas da escala' };

window.mOpen = kind => {
  const sheet = $('m-sheet'), body = $('m-sheet-body');
  $('m-sheet-title').textContent = TITULOS[kind] || '';
  body.innerHTML = '';
  if (kind === 'mais' || kind === 'ajuda') {
    body.appendChild($(`tpl-${kind}`).content.cloneNode(true));
    body.querySelectorAll('.js-user-email').forEach(el => el.textContent = $('app-screen') ? (window.__userEmail || '') : '');
    if (kind === 'ajuda' && /iphone|ipad/i.test(navigator.userAgent) && !navigator.standalone) {
      const li = document.createElement('li');
      li.innerHTML = '<b>Instalar no iPhone:</b> toque em Compartilhar e depois em “Adicionar à Tela de Início”.';
      body.querySelector('.m-steps').appendChild(li);
    }
    if (kind === 'mais') {
      const pub = $('pub-block')?.classList.contains('pub-block--pub');
      const it = body.querySelector('#m-item-pub');
      it.textContent = pub ? 'Despublicar (esconder dos funcionários)' : 'Publicar para funcionários';
      it.nextElementSibling.textContent = pub ? 'Os funcionários deixam de ver a escala deste mês' : 'Libera a escala do mês para o celular da equipe';
      if (deferredInstall) body.querySelector('.m-item--install').hidden = false;
    }
  } else if (kind === 'alertas') {
    const src = $('clt-alerts');
    body.innerHTML = `<div class="clt-list">${src ? src.innerHTML : ''}</div>
      <p class="m-help-line" style="margin-top:12px">Toque em um alerta para ir ao dia. Regra 5x2 (a partir de 16/12/2026): 2 folgas por semana, em quaisquer dias.</p>`;
  }
  sheet.hidden = false;
  document.body.classList.add('sheet-open');
};
window.mClose = () => { $('m-sheet').hidden = true; document.body.classList.remove('sheet-open'); };

$('m-sheet-body').addEventListener('click', e => {
  if (e.target.closest('.clt-alert')) { mClose(); return; }
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'mOpen(\'ajuda\')') { mOpen('ajuda'); return; }
  mClose();
  setTimeout(() => {
    switch (act) {
      case 'publishToggle':      window.publishToggle(); break;
      case 'saveSchedule(false)': window.saveSchedule(false); break;
      case 'shareLink':          window.openShare(false); break;
      case 'openPublic':         window.open('index.html', '_blank'); break;
      case 'mInstall':           window.mInstall(); break;
      default: if (typeof window[act] === 'function') window[act]();
    }
  }, 60);
});

// ── Barra inferior ────────────────────────────
window.mNav = view => {
  mClose();
  if (typeof window.cancelPending === 'function') window.cancelPending();
  switch (view) {
    case 'escala':  window.scrollTo({ top: 0, behavior: 'smooth' }); break;
    case 'equipe':  window.openFuncManager(); break;
    case 'turnos':  window.openTurnoManager(); break;
    case 'arquivo': window.openArchiveModal(); break;
    case 'mais':    mOpen('mais'); break;
  }
};

// ── Bandeja (passo 1) recolhível ──────────────
function setTray(open) { document.body.classList.toggle('tray-open', open && mq.matches); }
const tip = document.querySelector('.drag-panel__tip');
if (tip) tip.addEventListener('click', () => setTray(!document.body.classList.contains('tray-open')));
setTray(true);
mq.addEventListener('change', () => setTray(true));

// ── Barra de contexto: espelha o que o admin.js já calcula ──
function sync() {
  const [mes, loja] = ($('editor-title')?.textContent || '').split(' · ');
  if ($('m-month')) $('m-month').textContent = mes || '—';
  if ($('m-store')) $('m-store').textContent = loja || '';

  const blk = $('pub-block');
  const st = blk?.classList.contains('pub-block--pub') ? 'pub' : blk?.classList.contains('pub-block--draft') ? 'draft' : 'empty';
  const pill = $('m-pill');
  if (pill) {
    pill.className = `m-pill m-pill--${st}`;
    pill.textContent = st === 'pub' ? '● Visível para os funcionários' : st === 'draft' ? '◐ Rascunho — funcionários ainda não veem' : '○ Mês vazio — monte a escala abaixo';
  }
  const pub = $('m-pub'), bp = $('btn-pub');
  if (pub) {
    pub.textContent = st === 'pub' ? 'Despublicar (esconder dos funcionários)' : 'Publicar para funcionários';
    pub.className = `btn m-pub ${st === 'pub' ? 'btn--ghost' : 'btn--success'}`;
    pub.disabled = !!bp?.disabled;
  }
  const n = document.querySelectorAll('#clt-alerts .clt-alert').length;
  const hasErr = !!document.querySelector('#clt-alerts .clt-alert--err');
  const al = $('m-alerts');
  if (al) {
    al.textContent = n ? `⚠ ${n} alerta${n > 1 ? 's' : ''}` : '✓ Sem alertas';
    al.className = 'm-alerts' + (n ? (hasErr ? ' has-err' : ' has-alerts') : '');
  }
}
const alvo = ['editor-title', 'pub-block', 'clt-alerts', 'btn-pub'].map($).filter(Boolean);
const mo = new MutationObserver(sync);
alvo.forEach(el => mo.observe(el, { childList: true, subtree: true, attributes: true, characterData: true }));
sync();

// ── Instalar como app (PWA) ───────────────────
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
window.mInstall = async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; };

// ── Ajuda na primeira entrada no celular ──────
const appScreen = $('app-screen');
function primeiraAjuda() {
  if (!mq.matches) return;
  // Sem consentimento de "preferências", lembra só durante esta sessão (não grava no aparelho)
  const store = (!window.lgpdAllows || window.lgpdAllows('pref')) ? localStorage : sessionStorage;
  let visto = false;
  try { visto = store.getItem('lr_admin_ajuda_v1') === '1' || sessionStorage.getItem('lr_admin_ajuda_v1') === '1'; } catch (e) {}
  if (visto) return;
  setTimeout(() => {
    mOpen('ajuda');
    try { store.setItem('lr_admin_ajuda_v1', '1'); } catch (e) {}
  }, 900);
}
// O guia só abre depois que a pessoa respondeu ao aviso de cookies (para um não cobrir o outro)
function quandoLiberado() {
  if (!window.lgpdDecided || window.lgpdDecided()) primeiraAjuda();
  else window.addEventListener('lgpd:change', () => primeiraAjuda(), { once: true });
}
if (appScreen) {
  const w = new MutationObserver(() => {
    if (appScreen.style.display !== 'none' && appScreen.style.display !== '') { w.disconnect(); quandoLiberado(); }
  });
  w.observe(appScreen, { attributes: true, attributeFilter: ['style'] });
  if (appScreen.style.display === 'block') { w.disconnect(); quandoLiberado(); }
}

// ── Service worker (abre mais rápido e permite instalar) ──
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
