// ─── UI overlays ──────────────────────────────────────────────────────────────
const UI = (() => {

  const GREY  = '#444';
  const TYPES = ['spider','titan','tesla','hydra'];
  let   _playerColor = GREY;
  let   _onPick      = null;

  function show(id) { document.getElementById(id).classList.remove('hidden'); }
  function hide(id) { document.getElementById(id).classList.add('hidden');    }

  function _drawPreview(type, color) {
    const canvas = document.getElementById('pv-' + type);
    if (canvas) Render.drawPreview(canvas, type, color);
  }

  function _setCardColor(type, color) {
    const card = document.getElementById('card-' + type);
    if (!card) return;
    card.style.color       = color;
    card.style.borderColor = color === GREY ? '#333' : color;
    card.querySelectorAll('.sfill').forEach(el => el.style.background = color);
    _drawPreview(type, color);
  }

  // Wire up hover + click on the static card elements — called once
  function _bindCards() {
    for (const type of TYPES) {
      const card = document.getElementById('card-' + type);
      if (!card) continue;

      card.addEventListener('mouseenter', () => {
        _setCardColor(type, _playerColor);
      });
      card.addEventListener('mouseleave', () => {
        _setCardColor(type, GREY);
      });
      card.addEventListener('click', () => {
        if (_onPick) { hide('ov-select'); _onPick(type); }
      });
    }
  }

  function init() {
    _bindCards();
    // Grey previews drawn on first frame so DOM is ready
    requestAnimationFrame(() => {
      for (const type of TYPES) _setCardColor(type, GREY);
    });
  }

  function showSignIn(onJoin) {
    show('ov-signin');
    const btn = document.getElementById('btn-join');
    const inp = document.getElementById('inp-name');
    const go  = () => { const name = inp.value.trim() || 'Guest'; hide('ov-signin'); onJoin(name); };
    btn.onclick = go;
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    inp.focus();
  }

  function setConnStatus(msg) {
    const el = document.getElementById('conn-status');
    if (el) el.textContent = msg;
  }

  function showShipSelect(title, playerColor, onPick) {
    _playerColor = playerColor || GREY;
    _onPick      = onPick;
    document.getElementById('sel-title').textContent = title || 'CHOOSE YOUR SHIP';
    show('ov-select');
    // Overlay is now visible — draw previews on next frame
    requestAnimationFrame(() => {
      for (const type of TYPES) _setCardColor(type, GREY);
    });
  }

  function hideShipSelect() { hide('ov-select'); }

  // ── Kill feed ──────────────────────────────────────────────────────────────
  const killfeed = document.getElementById('killfeed');
  function showKill(killerName, killerColor, victimName) {
    const div = document.createElement('div');
    div.className = 'kf-entry';
    div.innerHTML = `<span style="color:${killerColor};font-weight:bold">${killerName}</span> <span style="color:#444">✦</span> ${victimName}`;
    killfeed.appendChild(div);
    setTimeout(() => div.remove(), 3200);
  }

  // ── Win banner ─────────────────────────────────────────────────────────────
  let _countTimer = null;
  function showWinner(name, color, countdown) {
    document.getElementById('wb-name').textContent  = name;
    document.getElementById('wb-name').style.color  = color;
    document.getElementById('wb-count').textContent = countdown;
    document.getElementById('win-banner').classList.remove('hidden');
    let n = countdown;
    if (_countTimer) clearInterval(_countTimer);
    _countTimer = setInterval(() => {
      n--;
      document.getElementById('wb-count').textContent = n;
      if (n <= 0) { clearInterval(_countTimer); _countTimer = null; }
    }, 1000);
  }
  function hideWinner() {
    document.getElementById('win-banner').classList.add('hidden');
    if (_countTimer) { clearInterval(_countTimer); _countTimer = null; }
  }

  return { init, showSignIn, setConnStatus, showShipSelect, hideShipSelect, showKill, showWinner, hideWinner };
})();
