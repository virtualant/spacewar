// ─── Input capture & throttled send ──────────────────────────────────────────
const Input = (() => {
  const keys = {};
  let lmb = false;
  let rmb = false;
  let _enabled = false;

  window.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (_enabled && e.code !== 'F5') e.preventDefault();
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('mousedown', e => {
    if (e.button === 0) lmb = true;
    if (e.button === 2) rmb = true;
  });
  window.addEventListener('mouseup', e => {
    if (e.button === 0) lmb = false;
    if (e.button === 2) rmb = false;
  });
  window.addEventListener('contextmenu', e => e.preventDefault());

  function enable()  { _enabled = true;  }
  function disable() { _enabled = false; lmb = false; rmb = false; }

  function snapshot() {
    return {
      w: !!(keys['ArrowUp']    || keys['KeyW']),
      a: !!(keys['ArrowLeft']  || keys['KeyA']),
      s: !!(keys['ArrowDown']  || keys['KeyS']),
      d: !!(keys['ArrowRight'] || keys['KeyD']),
      q: !!keys['KeyQ'],
      e: !!keys['KeyE'],
      fire:    !!(lmb || keys['Space']),   // LMB or Space = basic attack
      special: !!(rmb),                    // RMB = special
      rmb,
    };
  }

  setInterval(() => {
    if (!_enabled) return;
    Net.send({ type:'input', input: snapshot() });
  }, 16);

  return { enable, disable, getState: snapshot };
})();
