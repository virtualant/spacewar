// ─── Main client ──────────────────────────────────────────────────────────────
(() => {
  const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;

  let myId        = null;
  let myColor     = null;
  let killsToWin  = 20;
  let gameState   = 'signin';
  let lastState   = null;
  let _drBase     = null;
  let _drTime     = 0;
  let _prevDead   = {};      // shipId → bool, tracks last known dead state
  let _particles  = [];      // client-side explosion particles
  let _arcs       = [];      // tesla arc visual events

  // ── particle helpers ─────────────────────────────────────────────────────────
  function _spawnExplosion(x, y, color) {
    // Debris shards
    for (let i = 0; i < 22; i++) {
      const a   = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 260;
      _particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.6 + Math.random() * 0.7,
        maxLife: 0,
        color,
        r: 1.5 + Math.random() * 3.5,
        type: 'shard',
      });
    }
    // Expanding ring
    _particles.push({ x, y, life: 0.55, maxLife: 0, color, r: 0, type: 'ring' });
    // Bright flash
    _particles.push({ x, y, life: 0.2,  maxLife: 0, color, r: 0, type: 'flash' });
    // Fix maxLife
    for (const p of _particles) if (p.maxLife === 0) p.maxLife = p.life;
  }

  function _spawnDetonate(x, y, r, color) {
    // Shockwave ring expanding to blast radius
    _particles.push({ x, y, life: 0.5, maxLife: 0.5, color, r, type: 'shockwave' });
    // Second inner ring
    _particles.push({ x, y, life: 0.35, maxLife: 0.35, color:'#fff', r: r*0.5, type: 'shockwave' });
    // Bright flash
    _particles.push({ x, y, life: 0.25, maxLife: 0.25, color, r: r*0.6, type: 'flash' });
    // Debris shards
    for (let i = 0; i < 32; i++) {
      const a   = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * (r * 1.8);
      _particles.push({ x, y, vx: Math.cos(a)*spd, vy: Math.sin(a)*spd,
        life: 0.5 + Math.random() * 0.8, maxLife: 0, color: i%3===0?'#fff':color,
        r: 2 + Math.random() * 4, type: 'shard' });
    }
    for (const p of _particles) if (p.maxLife === 0) p.maxLife = p.life;
  }

  function _engineParticle(x, y, ejectAngle, color, fuelPct) {
    const spread = (Math.random() - 0.5) * 0.55;
    const spd    = 60 + Math.random() * 90;
    const a      = ejectAngle + spread;
    const sz     = (1.5 + Math.random() * 2.5) * (0.3 + 0.7 * fuelPct);
    _particles.push({
      x, y,
      vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
      life: 0.18 + Math.random() * 0.18, maxLife: 0,
      color, r: sz, type: 'shard',
    });
    _particles[_particles.length-1].maxLife = _particles[_particles.length-1].life;
  }

  function _spawnEngineParticles(me, inp) {
    if (!me || me.dead) return;
    const ax = Math.cos(me.angle), ay = Math.sin(me.angle);
    const rx = -ay, ry = ax;
    const col = me.color;
    const fp  = me.fuel / me.maxFuel;

    const emit = (px, py, ejectAngle, n) => {
      for (let i = 0; i < n; i++) _engineParticle(px, py, ejectAngle, col, fp);
    };

    const B = 12, F = 15, S = 10;

    if (inp.w) {
      emit(me.x - ax*B, me.y - ay*B, me.angle + Math.PI, 3);
    }
    if (inp.s) {
      emit(me.x + ax*F, me.y + ay*F, me.angle, 2);
    }
    if (inp.q) {
      // Single side thruster on right side (mid-ship) ejects rightward
      emit(me.x + rx*S, me.y + ry*S, me.angle + Math.PI/2, 2);
    }
    if (inp.e) {
      // Single side thruster on left side (mid-ship) ejects leftward
      emit(me.x - rx*S, me.y - ry*S, me.angle - Math.PI/2, 2);
    }
  }

  function _updateParticles(dtMs) {
    const dt = dtMs / 1000;
    for (let i = _particles.length - 1; i >= 0; i--) {
      const p = _particles[i];
      p.life -= dt;
      if (p.life <= 0) { _particles.splice(i, 1); continue; }
      if (p.type === 'shard') { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; }
    }
  }

  // ── dead reckoning ───────────────────────────────────────────────────────────
  function extrapolate(state, dtMs) {
    if (!state) return state;
    const dt = Math.min(dtMs, 120) / 1000;
    return {
      ...state,
      ships:   state.ships.map(s   => s.dead ? s : { ...s, x:s.x+s.vx*dt, y:s.y+s.vy*dt }),
      bullets: state.bullets.map(b => ({ ...b, x:b.x+b.vx*dt, y:b.y+b.vy*dt })),
    };
  }

  // ── net handlers ─────────────────────────────────────────────────────────────
  Net.on('_close', () => UI.setConnStatus('Disconnected. Refresh to reconnect.'));
  Net.on('_error', () => UI.setConnStatus('Connection error.'));

  Net.on('welcome', msg => {
    myId       = msg.playerId;
    myColor    = msg.color;
    killsToWin = msg.killsToWin || 20;
    UI.setConnStatus('');
  });

  Net.on('selectShip', () => {
    gameState = 'selecting';
    UI.hideWinner();
    UI.showShipSelect(
      lastState ? 'PICK YOUR NEXT SHIP' : 'CHOOSE YOUR SHIP',
      myColor,
      type => {
        Net.send({ type:'pickShip', shipType:type });
        gameState = 'playing';
        Input.enable();
      }
    );
  });

  Net.on('spawned', () => {
    UI.hideShipSelect();
    gameState = 'playing';
    Input.enable();
  });

  Net.on('state', msg => {
    // Detect new deaths → spawn explosions
    if (msg.ships) {
      for (const s of msg.ships) {
        if (s.dead && !_prevDead[s.id]) {
          _spawnExplosion(s.x, s.y, s.color);
        }
        _prevDead[s.id] = s.dead;
      }
    }

    _drBase = msg;
    _drTime = performance.now();
    lastState = msg;
    if (msg.arena) Render.setArena(msg.arena);
  });

  Net.on('detonateEvent', msg => {
    _spawnDetonate(msg.x, msg.y, msg.r, msg.color);
  });

  Net.on('arcEvent', msg => {
    _arcs.push({ ...msg, life: 0.45 });
  });

  Net.on('killEvent', msg => {
    UI.showKill(msg.killerName, msg.killerColor, msg.victimName);
  });

  Net.on('matchEnd', msg => {
    UI.showWinner(msg.winnerName, msg.winnerColor, msg.countdown || 5);
    Input.disable();
    gameState = 'end';
  });

  // ── render loop ──────────────────────────────────────────────────────────────
  let _lastLoop = performance.now();
  function loop(ts) {
    requestAnimationFrame(loop);
    const dtMs = ts - _lastLoop;
    _lastLoop  = ts;

    if (gameState === 'playing' || gameState === 'selecting' || gameState === 'end') {
      _updateParticles(dtMs);
      const dt = dtMs / 1000;
      if (gameState === 'playing') {
        const inp = Input.getState();
        const me  = _drBase && _drBase.ships ? _drBase.ships.find(s=>s.id===myId&&!s.dead) : null;
        _spawnEngineParticles(me, inp);
      }
      for (let i = _arcs.length - 1; i >= 0; i--) {
        _arcs[i].life -= dt;
        if (_arcs[i].life <= 0) _arcs.splice(i, 1);
      }
      const sinceTick = performance.now() - _drTime;
      const view      = extrapolate(_drBase, sinceTick);
      Render.draw(view, myId, killsToWin, _particles, _arcs);
    }
  }
  requestAnimationFrame(loop);

  UI.init();

  // ── boot ─────────────────────────────────────────────────────────────────────
  UI.showSignIn(name => {
    UI.setConnStatus('Connecting…');
    Net.on('_open', () => {
      UI.setConnStatus('');
      Net.send({ type:'join', name });
    });
    Net.connect(WS_URL);
  });
})();
