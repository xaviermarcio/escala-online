// La Rose Escala · PWA: registra o service worker e avisa quando há versão nova.
// Nunca recarrega sozinho (o gestor pode estar no meio de uma edição): mostra um aviso e deixa a pessoa escolher.
(function () {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  var recarregando = false;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (recarregando) return; recarregando = true; location.reload();
  });

  function aviso(worker) {
    if (document.getElementById('update-bar')) return;
    var b = document.createElement('div');
    b.id = 'update-bar'; b.className = 'update-bar'; b.setAttribute('role', 'status');
    b.innerHTML = '<span><b>Nova versão disponível.</b> Atualize para usar as melhorias.</span>' +
      '<button type="button" class="update-bar__go">Atualizar agora</button>' +
      '<button type="button" class="update-bar__later" aria-label="Depois">Depois</button>';
    b.querySelector('.update-bar__go').onclick = function () { worker.postMessage('SKIP_WAITING'); b.querySelector('.update-bar__go').textContent = 'Atualizando…'; };
    b.querySelector('.update-bar__later').onclick = function () { b.remove(); };
    document.body.appendChild(b);
  }

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
      if (reg.waiting && navigator.serviceWorker.controller) aviso(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller) aviso(w);
        });
      });
      var checar = function () { reg.update().catch(function () {}); };
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checar(); });
      setInterval(checar, 30 * 60 * 1000);
    }).catch(function () {});
  });
})();
