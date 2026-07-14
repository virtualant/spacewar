// ─── Canvas rendering ─────────────────────────────────────────────────────────
const Render = (() => {
  const cvs = document.getElementById('cvs');
  const ctx  = cvs.getContext('2d');

  let _stars  = [];
  let _arena  = { cx:2000, cy:2000, radius:640 };
  let _camX   = 2000, _camY = 2000;

  function resize() { cvs.width = window.innerWidth; cvs.height = window.innerHeight; }
  window.addEventListener('resize', resize);
  resize();

  function _mkStars(radius) {
    _stars = [];
    for (let i = 0; i < 400; i++) {
      const a = Math.random()*Math.PI*2;
      const r = Math.random()*radius*1.1;
      _stars.push({ x:_arena.cx+Math.cos(a)*r, y:_arena.cy+Math.sin(a)*r, sz:Math.random()*1.6+0.3, b:Math.random() });
    }
  }

  function setArena(arena) {
    if (arena.radius !== _arena.radius || arena.cx !== _arena.cx) {
      _arena = arena;
      _mkStars(arena.radius);
    }
  }

  // ── hull shapes ───────────────────────────────────────────────────────────────
  function _hullSpider(cx) {
    cx.beginPath();
    cx.moveTo(18,0); cx.lineTo(-10,10); cx.lineTo(-6,0); cx.lineTo(-10,-10);
    cx.closePath(); cx.fill(); cx.stroke();
    cx.beginPath();
    cx.moveTo(0,7); cx.lineTo(-14,16); cx.moveTo(0,-7); cx.lineTo(-14,-16);
    cx.moveTo(-5,8); cx.lineTo(-18,13); cx.moveTo(-5,-8); cx.lineTo(-18,-13);
    cx.stroke();
  }
  function _hullTitan(cx) {
    cx.beginPath();
    cx.moveTo(18,0); cx.lineTo(-8,14); cx.lineTo(-14,8);
    cx.lineTo(-10,0); cx.lineTo(-14,-8); cx.lineTo(-8,-14);
    cx.closePath(); cx.fill(); cx.stroke();
    cx.beginPath(); cx.moveTo(14,5); cx.lineTo(22,5); cx.moveTo(14,-5); cx.lineTo(22,-5); cx.stroke();
  }
  function _hullTesla(cx) {
    cx.beginPath();
    cx.moveTo(18,0); cx.lineTo(4,-7); cx.lineTo(-2,-13); cx.lineTo(-10,-8);
    cx.lineTo(-8,0); cx.lineTo(-10,8); cx.lineTo(-2,13); cx.lineTo(4,7);
    cx.closePath(); cx.fill(); cx.stroke();
    cx.beginPath(); cx.arc(5,0,4,0,Math.PI*2);
    const pf=cx.fillStyle; cx.fillStyle=cx.strokeStyle+'55'; cx.fill(); cx.fillStyle=pf;
    if (Math.random()<0.3){cx.save();cx.strokeStyle='#ccf';cx.lineWidth=1;cx.beginPath();cx.moveTo(5,0);cx.lineTo(5+(Math.random()-0.5)*14,(Math.random()-0.5)*14);cx.stroke();cx.restore();}
  }
  function _hullHydra(cx) {
    cx.beginPath();
    cx.moveTo(16,0); cx.lineTo(8,-14); cx.lineTo(-12,-18); cx.lineTo(-18,-10);
    cx.lineTo(-14,0); cx.lineTo(-18,10); cx.lineTo(-12,18); cx.lineTo(8,14);
    cx.closePath(); cx.fill(); cx.stroke();
    cx.beginPath(); cx.moveTo(16,4); cx.lineTo(28,4); cx.moveTo(16,-4); cx.lineTo(28,-4); cx.stroke();
    cx.beginPath(); cx.rect(-2,-21,8,6); cx.rect(-2,15,8,6); cx.fill(); cx.stroke();
  }
  function _drawHull(cx, type) {
    if      (type==='spider') _hullSpider(cx);
    else if (type==='titan')  _hullTitan(cx);
    else if (type==='tesla')  _hullTesla(cx);
    else if (type==='hydra')  _hullHydra(cx);
    else                      _hullSpider(cx);
  }

  // ── ship ──────────────────────────────────────────────────────────────────────
  function _drawShip(ship, myId) {
    if (ship.dead) return;
    const col  = ship.color;
    const isMe = ship.id === myId;

    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);

    if (ship.charging && ship.chargeTime > 0) {
      const cl=ship.chargeTime/2, pulse=0.5+0.4*Math.sin(Date.now()/(80-cl*60));
      ctx.beginPath(); ctx.arc(0,0,14+8+cl*28,0,Math.PI*2);
      ctx.strokeStyle=`rgba(80,255,80,${pulse*cl})`; ctx.lineWidth=2+cl*4;
      ctx.shadowBlur=20; ctx.shadowColor='#4f4'; ctx.stroke();
    }
    if (ship.shieldActive) {
      const p=0.38+0.35*Math.sin(Date.now()/80);
      ctx.beginPath(); ctx.arc(0,0,26,0,Math.PI*2);
      ctx.strokeStyle=`rgba(0,200,255,${p})`; ctx.lineWidth=4;
      ctx.shadowBlur=24; ctx.shadowColor='#0cf'; ctx.stroke();
    }
    if (ship.invuln && !ship.shieldActive) {
      ctx.shadowBlur=22; ctx.shadowColor='#fff';
      ctx.globalAlpha=0.4+0.6*Math.abs(Math.sin(Date.now()/55));
    } else {
      ctx.shadowBlur=12; ctx.shadowColor=col;
    }

    ctx.strokeStyle=col; ctx.lineWidth=2; ctx.fillStyle='rgba(0,0,0,0.65)';
    _drawHull(ctx, ship.type);

    ctx.beginPath(); ctx.arc(6,0,2.5,0,Math.PI*2);
    ctx.fillStyle=col; ctx.shadowBlur=6; ctx.shadowColor=col; ctx.fill();

    if (!isMe) {
      ctx.globalAlpha=1; ctx.shadowBlur=0;
      ctx.rotate(-ship.angle);
      const bw=30,bh=4,pct=ship.hp/ship.maxHp;
      ctx.fillStyle='#300'; ctx.fillRect(-bw/2,-28,bw,bh);
      ctx.fillStyle=pct>0.5?'#0d0':pct>0.25?'#ff0':'#f00';
      ctx.fillRect(-bw/2,-28,bw*pct,bh);
      ctx.fillStyle=col; ctx.font='bold 10px Courier New'; ctx.textAlign='center';
      ctx.shadowBlur=6; ctx.shadowColor=col;
      ctx.fillText(ship.name, 0, -32);
    }
    ctx.restore();
  }

  // ── bullets ───────────────────────────────────────────────────────────────────
  function _drawBullet(b, shipMap) {
    ctx.save();
    const ownerColor=(shipMap[b.ownerId]||{}).color||'#f55';
    if (b.type==='missile') {
      ctx.shadowBlur=14; ctx.shadowColor=ownerColor; ctx.fillStyle=ownerColor;
      ctx.beginPath(); ctx.arc(b.x,b.y,5,0,Math.PI*2); ctx.fill();
      ctx.translate(b.x,b.y); ctx.rotate(b.angle);
      ctx.fillStyle='#ff0'; ctx.beginPath(); ctx.moveTo(9,0); ctx.lineTo(-4,4); ctx.lineTo(-4,-4); ctx.closePath(); ctx.fill();
    } else if (b.type==='chargedBomb') {
      const cl=b.chargeLevel||0, r=4+3+cl*10, pulse=0.7+0.3*Math.sin(Date.now()/120);
      ctx.shadowBlur=20+cl*20; ctx.shadowColor=ownerColor; ctx.fillStyle=ownerColor;
      ctx.globalAlpha=pulse; ctx.beginPath(); ctx.arc(b.x,b.y,r,0,Math.PI*2); ctx.fill();
      if (b.blastR){ctx.globalAlpha=0.12*cl;ctx.strokeStyle=ownerColor;ctx.lineWidth=1;ctx.beginPath();ctx.arc(b.x,b.y,b.blastR,0,Math.PI*2);ctx.stroke();}
    } else if (b.type==='electric') {
      ctx.shadowBlur=14; ctx.shadowColor='#96f'; ctx.fillStyle='#b6f';
      ctx.beginPath(); ctx.arc(b.x,b.y,4,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='#ddf'; ctx.lineWidth=1;
      for (let k=0;k<3;k++){const a=Math.random()*Math.PI*2;ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x+Math.cos(a)*9,b.y+Math.sin(a)*9);ctx.stroke();}
    } else if (b.type==='atomBall') {
      // Hydra basic attack — large pulsing atomic ball
      const pulse=0.75+0.25*Math.sin(Date.now()/90);
      ctx.shadowBlur=22; ctx.shadowColor=ownerColor;
      ctx.fillStyle=ownerColor; ctx.globalAlpha=pulse;
      ctx.beginPath(); ctx.arc(b.x,b.y,10,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha=0.3*pulse;
      ctx.beginPath(); ctx.arc(b.x,b.y,16,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha=1; ctx.strokeStyle=ownerColor+'88'; ctx.lineWidth=1;
      ctx.beginPath(); ctx.arc(b.x,b.y,10,0,Math.PI*2); ctx.stroke();
    } else if (b.type==='splitter') {
      ctx.shadowBlur=10; ctx.shadowColor='#4f4'; ctx.fillStyle='#4c4';
      ctx.beginPath(); ctx.arc(b.x,b.y,5,0,Math.PI*2); ctx.fill();
    } else if (b.type==='shrapnel') {
      ctx.shadowBlur=6; ctx.shadowColor='#4f4'; ctx.fillStyle='#8f8';
      ctx.beginPath(); ctx.arc(b.x,b.y,3,0,Math.PI*2); ctx.fill();
    } else {
      ctx.shadowBlur=8; ctx.shadowColor=ownerColor; ctx.fillStyle=ownerColor;
      ctx.beginPath(); ctx.arc(b.x,b.y,4,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }

  // ── pickups ───────────────────────────────────────────────────────────────────
  function _drawFuel(fp) {
    const pulse=0.6+0.4*Math.sin(Date.now()/400+(fp.seed||0)), spin=Date.now()/800+(fp.seed||0);
    ctx.save(); ctx.translate(fp.x,fp.y); ctx.rotate(spin);
    ctx.shadowBlur=14; ctx.shadowColor='#0f8';
    ctx.strokeStyle=`rgba(0,255,140,${pulse})`; ctx.fillStyle='rgba(0,40,20,0.8)'; ctx.lineWidth=2;
    ctx.beginPath();
    for (let i=0;i<6;i++){const a=(i/6)*Math.PI*2-Math.PI/6;i===0?ctx.moveTo(Math.cos(a)*(fp.r||14),Math.sin(a)*(fp.r||14)):ctx.lineTo(Math.cos(a)*(fp.r||14),Math.sin(a)*(fp.r||14));}
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.rotate(-spin); ctx.fillStyle=`rgba(0,255,140,${pulse})`; ctx.font='bold 13px sans-serif';
    ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('⚡',0,1);
    ctx.restore();
  }
  function _drawHealth(hp) {
    const pulse=0.6+0.4*Math.sin(Date.now()/380+(hp.seed||0));
    ctx.save(); ctx.translate(hp.x,hp.y);
    ctx.shadowBlur=14; ctx.shadowColor='#f44';
    ctx.strokeStyle=`rgba(255,80,80,${pulse})`; ctx.fillStyle='rgba(40,0,0,0.8)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(0,0,hp.r||13,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle=`rgba(255,80,80,${pulse})`; ctx.shadowBlur=8;
    const t=(hp.r||13)*0.45, w2=(hp.r||13)*0.22;
    ctx.fillRect(-w2,-t,w2*2,t*2); ctx.fillRect(-t,-w2,t*2,w2*2);
    ctx.restore();
  }

  // max cooldowns per ship type (mirrors server config/ships.js)
  const SP_MAX_CD = { spider:1, titan:7, tesla:5, hydra:2 };
  const SP_NAME   = { spider:'MISSILES', titan:'SHIELD', tesla:'ARC', hydra:'CHARGE' };

  // ── scoreboard ────────────────────────────────────────────────────────────────
  function _drawScoreboard(ships, killsToWin) {
    const sorted=[...ships].sort((a,b)=>b.kills-a.kills);
    const cW=210, cH=70, gap=6, pad=12;
    let y=pad;
    for (const s of sorted) {
      ctx.fillStyle='rgba(0,0,0,0.85)';
      ctx.fillRect(pad,y,cW,cH);
      ctx.strokeStyle=s.dead?s.color+'33':s.color+'99';
      ctx.lineWidth=1.5; ctx.shadowBlur=0;
      ctx.strokeRect(pad,y,cW,cH);
      ctx.fillStyle=s.color; ctx.globalAlpha=0.75;
      ctx.fillRect(pad,y,4,cH); ctx.globalAlpha=1;

      ctx.font='bold 14px Courier New'; ctx.textAlign='left';
      ctx.fillStyle=s.dead?'#555':s.color; ctx.shadowBlur=4; ctx.shadowColor=s.color;
      ctx.fillText(s.name.slice(0,15), pad+11, y+19);
      ctx.shadowBlur=0;
      ctx.font='10px Courier New'; ctx.fillStyle='#444';
      ctx.fillText(s.type.toUpperCase()+(s.isAI?' · BOT':''), pad+11, y+33);

      if (s.dead && s.respawnTimer>0) {
        ctx.fillStyle='#666'; ctx.font='12px Courier New';
        ctx.fillText(`RESPAWN  ${s.respawnTimer.toFixed(1)}s`, pad+11, y+56);
      } else {
        const bW=cW-22, bH=6, filled=Math.min(bW*(s.kills/(killsToWin||20)),bW);
        ctx.fillStyle='#0a0a18'; ctx.fillRect(pad+11,y+40,bW,bH);
        ctx.fillStyle=s.color; ctx.shadowBlur=4; ctx.shadowColor=s.color;
        ctx.fillRect(pad+11,y+40,filled,bH); ctx.shadowBlur=0;
        ctx.font='11px Courier New'; ctx.textAlign='left'; ctx.fillStyle='#ccc';
        ctx.fillText(`${s.kills} / ${killsToWin}`, pad+11, y+62);
        ctx.fillStyle='#555'; ctx.textAlign='right';
        ctx.fillText(`☠ ${s.deaths}`, pad+cW-8, y+62);
      }
      y+=cH+gap;
    }
  }

  // ── HUD ───────────────────────────────────────────────────────────────────────
  function _drawHUD(me) {
    const bW=260, bH=22, gap=7, pad=14;
    const x=cvs.width-bW-pad;
    let y=cvs.height-pad;

    // Controls hint
    ctx.fillStyle='#2a2a3a'; ctx.font='10px Courier New'; ctx.textAlign='left';
    ctx.fillText('WASD move · LMB fire · RMB special', x, y);
    y-=gap+2;

    // Special / cooldown
    const maxCd = SP_MAX_CD[me.type]||1;
    const spName = SP_NAME[me.type]||'SPECIAL';
    if (me.type==='hydra') {
      // Show charge progress for Hydra
      const cl = me.charging ? Math.min(me.chargeTime/2,1) : 0;
      ctx.fillStyle='#080816'; ctx.fillRect(x,y-bH,bW,bH);
      if (me.charging) {
        ctx.fillStyle='#2ecc71'; ctx.fillRect(x,y-bH,bW*cl,bH);
      } else {
        ctx.fillStyle='#1a3a1a'; ctx.fillRect(x,y-bH,bW,bH);
      }
      ctx.strokeStyle='#1a2a1a'; ctx.lineWidth=1; ctx.strokeRect(x,y-bH,bW,bH);
      ctx.fillStyle=me.charging?'#2ecc71':'#2a4a2a'; ctx.font='bold 12px Courier New';
      ctx.fillText(me.charging?`CHARGING  ${Math.round(cl*100)}%`:'HOLD RMB TO CHARGE', x+6, y-6);
    } else {
      const ready = (me.spCd||0) <= 0;
      const pct   = ready ? 1 : 1-((me.spCd||0)/maxCd);
      ctx.fillStyle='#080816'; ctx.fillRect(x,y-bH,bW,bH);
      const barCol = ready ? '#9b59b6' : '#3a1a4a';
      ctx.fillStyle=barCol; ctx.fillRect(x,y-bH,bW*pct,bH);
      ctx.strokeStyle='#2a1a3a'; ctx.lineWidth=1; ctx.strokeRect(x,y-bH,bW,bH);
      if (ready) {
        ctx.shadowBlur=8; ctx.shadowColor='#9b59b6';
      }
      ctx.fillStyle=ready?'#d0a0ff':'#6a3a8a'; ctx.font='bold 12px Courier New';
      ctx.fillText(ready?`${spName}  READY`:`${spName}  ${(me.spCd||0).toFixed(1)}s`, x+6, y-6);
      ctx.shadowBlur=0;
    }
    y-=bH+gap;

    // Fuel
    ctx.fillStyle='#080816'; ctx.fillRect(x,y-bH,bW,bH);
    ctx.fillStyle='#d35400'; ctx.fillRect(x,y-bH,bW*(me.fuel/me.maxFuel),bH);
    ctx.strokeStyle='#2a1800'; ctx.lineWidth=1; ctx.strokeRect(x,y-bH,bW,bH);
    ctx.fillStyle='#eee'; ctx.font='bold 12px Courier New';
    ctx.fillText(`FUEL  ${~~me.fuel} / ${me.maxFuel}`, x+6, y-6);
    y-=bH+gap;

    // HP
    const hpPct=me.hp/me.maxHp;
    ctx.fillStyle='#080816'; ctx.fillRect(x,y-bH,bW,bH);
    ctx.fillStyle=hpPct>0.5?'#c0392b':hpPct>0.25?'#e67e22':'#ff3333';
    ctx.fillRect(x,y-bH,bW*hpPct,bH);
    ctx.strokeStyle='#2a0808'; ctx.lineWidth=1; ctx.strokeRect(x,y-bH,bW,bH);
    ctx.fillStyle='#eee'; ctx.font='bold 12px Courier New';
    ctx.fillText(`HP  ${~~me.hp} / ${me.maxHp}`, x+6, y-6);
  }

  // ── explosion particles ───────────────────────────────────────────────────────
  function _drawParticles(particles) {
    for (const p of particles) {
      const t = p.life / p.maxLife;
      ctx.save();
      if (p.type === 'shard') {
        ctx.globalAlpha = t * 0.9;
        ctx.shadowBlur  = 8; ctx.shadowColor = p.color;
        ctx.fillStyle   = t > 0.5 ? '#fff' : p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * t, 0, Math.PI*2); ctx.fill();
      } else if (p.type === 'ring') {
        const radius = (1 - t) * 80;
        ctx.globalAlpha  = t * 0.7;
        ctx.strokeStyle  = p.color;
        ctx.shadowBlur   = 20; ctx.shadowColor = p.color;
        ctx.lineWidth    = 3 * t;
        ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI*2); ctx.stroke();
      } else if (p.type === 'flash') {
        const radius = (1 - t) * (p.r || 50);
        ctx.globalAlpha = t;
        ctx.fillStyle   = '#fff';
        ctx.shadowBlur  = 40; ctx.shadowColor = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI*2); ctx.fill();
      } else if (p.type === 'shockwave') {
        const radius = (1 - t) * p.r;
        ctx.globalAlpha  = t * 0.85;
        ctx.strokeStyle  = p.color;
        ctx.shadowBlur   = 30; ctx.shadowColor = p.color;
        ctx.lineWidth    = 4 * t;
        ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI*2); ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ── tesla arc visuals ─────────────────────────────────────────────────────────
  function _lightning(x1, y1, x2, y2, jaggedness) {
    const steps = 8;
    const pts = [[x1,y1]];
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const mx = x1 + (x2-x1)*t, my = y1 + (y2-y1)*t;
      const perp = { x: -(y2-y1), y: x2-x1 };
      const len = Math.sqrt(perp.x**2+perp.y**2) || 1;
      const off = (Math.random()-0.5) * jaggedness;
      pts.push([mx + perp.x/len*off, my + perp.y/len*off]);
    }
    pts.push([x2,y2]);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i=1;i<pts.length;i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }

  function _drawArcs(arcs) {
    for (const arc of arcs) {
      const t = arc.life / 0.45;
      ctx.save();
      ctx.globalAlpha = t;
      ctx.lineWidth = 1.5;
      if (arc.targets && arc.targets.length > 0) {
        // Hit targets — draw lightning bolts toward each
        for (const tgt of arc.targets) {
          ctx.shadowBlur = 18; ctx.shadowColor = arc.color||'#9af';
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 2;
          _lightning(arc.sx, arc.sy, tgt.x, tgt.y, 28);
          ctx.strokeStyle = arc.color||'#9af';
          ctx.lineWidth = 1;
          ctx.shadowBlur = 10;
          _lightning(arc.sx, arc.sy, tgt.x, tgt.y, 22);
        }
      } else {
        // No targets — spread electricity in 6 directions (wasted)
        ctx.shadowBlur = 12; ctx.shadowColor = arc.color||'#9af';
        const range = arc.range || 220;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.random() * 0.4;
          const ex = arc.sx + Math.cos(a) * range * (0.6 + Math.random() * 0.4);
          const ey = arc.sy + Math.sin(a) * range * (0.6 + Math.random() * 0.4);
          ctx.strokeStyle = arc.color||'#9af';
          ctx.lineWidth = 1;
          _lightning(arc.sx, arc.sy, ex, ey, 20);
          ctx.strokeStyle = '#ccf';
          ctx.lineWidth = 0.5;
          _lightning(arc.sx, arc.sy, ex, ey, 14);
        }
      }
      ctx.restore();
    }
  }

  // ── main draw ──────────────────────────────────────────────────────────────────
  function draw(state, myId, killsToWin, particles, arcs) {
    if (!state) return;

    if (state.arena) setArena(state.arena);
    const {cx:AX, cy:AY, radius:R} = _arena;

    const me = state.ships ? state.ships.find(s=>s.id===myId&&!s.dead) : null;
    if (me) {
      _camX += (me.x - _camX) * 0.08;
      _camY += (me.y - _camY) * 0.08;
    }

    const sw=cvs.width, sh=cvs.height;
    const offX=sw/2-_camX, offY=sh/2-_camY;

    // background
    ctx.fillStyle='#020208'; ctx.fillRect(0,0,sw,sh);

    ctx.save();
    ctx.translate(offX, offY);

    // Clip to circle
    ctx.save();
    ctx.beginPath(); ctx.arc(AX,AY,R,0,Math.PI*2); ctx.clip();

    // arena fill
    ctx.fillStyle='#03060f'; ctx.fillRect(AX-R,AY-R,R*2,R*2);

    // grid
    ctx.strokeStyle='rgba(0,80,120,0.09)'; ctx.lineWidth=1;
    const gs=80;
    for (let x=((AX-R)-(AX-R)%gs);x<AX+R;x+=gs){ctx.beginPath();ctx.moveTo(x,AY-R);ctx.lineTo(x,AY+R);ctx.stroke();}
    for (let y=((AY-R)-(AY-R)%gs);y<AY+R;y+=gs){ctx.beginPath();ctx.moveTo(AX-R,y);ctx.lineTo(AX+R,y);ctx.stroke();}

    // stars
    for (const s of _stars){
      ctx.fillStyle=`rgba(200,220,255,${0.25+s.b*0.65})`;
      ctx.beginPath(); ctx.arc(s.x,s.y,s.sz,0,Math.PI*2); ctx.fill();
    }

    ctx.restore(); // end clip

    // Arena border glow — turns red near the edge
    const _borderDist = me ? Math.sqrt((me.x-AX)**2+(me.y-AY)**2) : 0;
    const _dangerT    = me ? Math.max(0, Math.min(1, (_borderDist - (R-160)) / 160)) : 0;
    const _pulse      = 0.5 + 0.5*Math.sin(Date.now()/120);
    const _bCol       = _dangerT > 0
      ? `rgba(${~~(30+225*_dangerT)},${~~(80*(1-_dangerT))},${~~(160*(1-_dangerT))},${0.6+0.4*_dangerT*_pulse})`
      : 'rgba(30,80,160,0.6)';
    ctx.beginPath(); ctx.arc(AX,AY,R,0,Math.PI*2);
    const grad=ctx.createRadialGradient(AX,AY,R-20,AX,AY,R+6);
    grad.addColorStop(0, _bCol);
    grad.addColorStop(1,'rgba(10,20,60,0)');
    ctx.strokeStyle=grad; ctx.lineWidth=8+_dangerT*12;
    ctx.shadowBlur=20+_dangerT*30;
    ctx.shadowColor=_dangerT>0?`rgba(255,${~~(60*(1-_dangerT))},0,1)`:'#1a5090';
    ctx.stroke();
    ctx.shadowBlur=0;
    // Hard border line
    ctx.beginPath(); ctx.arc(AX,AY,R,0,Math.PI*2);
    ctx.strokeStyle=_dangerT>0?`rgba(255,${~~(80*(1-_dangerT))},0,${0.7+0.3*_pulse})`:'#1e60c0';
    ctx.lineWidth=2.5+_dangerT*3; ctx.stroke();

    // pickups
    if (state.fuelPickups)   for (const f of state.fuelPickups)   _drawFuel(f);
    if (state.healthPickups) for (const h of state.healthPickups)  _drawHealth(h);

    const shipMap={};
    if (state.ships) for (const s of state.ships) shipMap[s.id]=s;

    if (state.bullets) for (const b of state.bullets) _drawBullet(b, shipMap);
    if (state.ships)   for (const s of state.ships)   _drawShip(s, myId);
    if (particles && particles.length) _drawParticles(particles);
    if (arcs && arcs.length) _drawArcs(arcs);

    ctx.restore(); // end world transform

    // ── edge danger vignette (screen-space) ──
    if (me) {
      const dx=me.x-AX, dy=me.y-AY;
      const d=Math.sqrt(dx*dx+dy*dy);
      if (d > R-120) {
        const t=Math.min(1,(d-(R-120))/120);
        const p=t*(0.35+0.45*Math.sin(Date.now()/110));
        ctx.strokeStyle=`rgba(255,40,40,${p})`; ctx.lineWidth=10;
        ctx.strokeRect(0,0,sw,sh);
      }
    }

    // ── screen-space UI ──
    if (state.ships) _drawScoreboard(state.ships, killsToWin||20);
    if (me) _drawHUD(me);
  }

  // mini preview for ship select
  function drawPreview(canvas, type, color) {
    const cx2=canvas.getContext('2d');
    cx2.clearRect(0,0,canvas.width,canvas.height);
    cx2.save(); cx2.translate(canvas.width/2, canvas.height/2); cx2.rotate(-Math.PI/2);
    cx2.shadowBlur=18; cx2.shadowColor=color;
    cx2.strokeStyle=color; cx2.lineWidth=2; cx2.fillStyle='rgba(0,0,0,0.7)';
    _drawHull(cx2, type);
    cx2.beginPath(); cx2.arc(6,0,2.5,0,Math.PI*2); cx2.fillStyle=color; cx2.fill();
    cx2.restore();
  }

  return { draw, drawPreview, setArena };
})();
