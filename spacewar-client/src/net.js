// ─── WebSocket connection & message dispatch ──────────────────────────────────
const Net = (() => {
  let _ws = null;
  const _handlers = {};

  function on(type, fn) { _handlers[type] = fn; }

  function connect(url) {
    _ws = new WebSocket(url);
    _ws.onopen    = () => { if (_handlers._open)  _handlers._open(); };
    _ws.onclose   = () => { if (_handlers._close) _handlers._close(); };
    _ws.onerror   = () => { if (_handlers._error) _handlers._error(); };
    _ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (_handlers[msg.type]) _handlers[msg.type](msg);
    };
  }

  function send(msg) {
    if (_ws && _ws.readyState === WebSocket.OPEN) _ws.send(JSON.stringify(msg));
  }

  return { connect, send, on };
})();
