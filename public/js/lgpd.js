// ─────────────────────────────────────────────
//  La Rose Escala · Aviso de privacidade e cookies (LGPD)
//  - Essencial (sempre ativo): login do gestor (Firebase Auth), segurança e funcionamento.
//  - Preferências (opcional): lembrar loja/setor escolhidos neste aparelho.
//  - Não há cookies de publicidade, estatística ou rastreamento de terceiros.
//  A escolha fica só no aparelho (localStorage "lr_lgpd") e pode ser mudada em "Cookies".
// ─────────────────────────────────────────────
(function () {
  var KEY = 'lr_lgpd', VERSAO = 1;

  function ler() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.v === VERSAO ? v : null; }
    catch (e) { return null; }
  }
  function gravar(pref) {
    try { localStorage.setItem(KEY, JSON.stringify({ v: VERSAO, pref: !!pref, ts: new Date().toISOString() })); } catch (e) {}
    if (!pref) limparPreferencias();
    window.dispatchEvent(new CustomEvent('lgpd:change', { detail: { pref: !!pref } }));
  }
  function limparPreferencias() {
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k === 'lr_loja' || k.indexOf('lr_setor_') === 0 || k.indexOf('lr_admin_ajuda') === 0) localStorage.removeItem(k);
      });
    } catch (e) {}
  }

  window.lgpdAllows = function (cat) {
    if (cat === 'essencial') return true;
    var c = ler(); return !!(c && c.pref);
  };

  window.lgpdDecided = function () { return !!ler(); };

  var el;
  function fechar() { if (el) { el.remove(); el = null; } }

  function abrir(detalhes) {
    fechar();
    var c = ler();
    el = document.createElement('div');
    el.className = 'lgpd';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Aviso de privacidade e cookies');
    el.innerHTML = detalhes
      ? '<div class="lgpd__box">' +
          '<h2 class="lgpd__t">Privacidade e cookies</h2>' +
          '<label class="lgpd__row"><span><b>Essenciais</b><small>Manter o gestor conectado e o sistema funcionando com segurança. Não dá para desligar.</small></span><input type="checkbox" checked disabled></label>' +
          '<label class="lgpd__row"><span><b>Preferências</b><small>Lembrar neste aparelho a loja e o setor que você escolheu, para não precisar escolher toda vez.</small></span><input type="checkbox" id="lgpd-pref"' + (c && c.pref ? ' checked' : '') + '></label>' +
          '<p class="lgpd__p">Não usamos cookies de publicidade nem de rastreamento. Veja a <a href="privacidade.html#privacidade">Política de Privacidade</a> e os <a href="privacidade.html#termos">Termos de Uso</a>.</p>' +
          '<div class="lgpd__btns"><button type="button" class="lgpd__btn lgpd__btn--ghost" data-a="cancelar">Voltar</button><button type="button" class="lgpd__btn" data-a="salvar">Salvar minha escolha</button></div>' +
        '</div>'
      : '<div class="lgpd__box">' +
          '<h2 class="lgpd__t">🍪 Cookies e privacidade</h2><p class="lgpd__p"> Usamos só o armazenamento necessário para o sistema funcionar e, se você permitir, para lembrar sua loja e seu setor neste aparelho. Sem publicidade e sem rastreamento. <a href="privacidade.html#privacidade">Saiba mais</a></p>' +
          '<div class="lgpd__btns"><button type="button" class="lgpd__btn" data-a="aceitar">Aceitar</button><button type="button" class="lgpd__btn lgpd__btn--ghost" data-a="essencial">Só o essencial</button><button type="button" class="lgpd__btn lgpd__btn--link" data-a="detalhes">Gerenciar</button></div>' +
        '</div>';
    el.addEventListener('click', function (e) {
      var a = e.target && e.target.getAttribute && e.target.getAttribute('data-a');
      if (!a) return;
      if (a === 'aceitar')   { gravar(true);  fechar(); }
      if (a === 'essencial') { gravar(false); fechar(); }
      if (a === 'detalhes')  { abrir(true); }
      if (a === 'cancelar')  { fechar(); if (!ler()) abrir(false); }
      if (a === 'salvar')    { gravar(document.getElementById('lgpd-pref').checked); fechar(); }
    });
    document.body.appendChild(el);
  }

  window.lgpdOpen = function () { abrir(true); };

  function iniciar() { if (!ler()) abrir(false); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
