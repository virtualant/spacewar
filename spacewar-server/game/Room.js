// ─── Room — authoritative game state + loop ───────────────────────────────────
const SHIPS   = require('../config/ships');
const B       = require('../config/balance');
const { updateAI } = require('./AI');

const SHIP_TYPES    = ['spider','titan','tesla','hydra'];
const PLAYER_COLORS = ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6',
                       '#1abc9c','#e67e22','#e91e8c','#00bcd4','#cddc39'];
const AI_COLOR      = '#888888';

let _bId = 0;
function bid() { return 'b' + (_bId++); }

// Arena is a circle. Base radius 640 for 2 ships, scales with sqrt of count.
function calcRadius(shipCount) {
  const n = Math.max(2, shipCount);
  return Math.round(640 * Math.sqrt(n / 2));
}

// Safe spawn inside circle
function safeSpawn(ships, cx, cy, radius) {
  const inner = radius - 120;
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 80 + Math.random() * (inner - 80);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (ships.every(s => s.dead || (x-s.x)**2+(y-s.y)**2 > 200**2)) return {x, y};
  }
  return { x: cx, y: cy };
}

function mkShip(id, type, isAI, name, color) {
  const d = SHIPS[type];
  return {
    id, type, d, isAI, name, color,
    x:0, y:0, vx:0, vy:0, angle: Math.random()*Math.PI*2,
    hp:d.health, maxHp:d.health, fuel:d.maxFuel,
    kills:0, deaths:0,
    dead:false, respawnTimer:0,
    invuln:B.spawnInvulnTime,
    shieldActive:false, shieldTimer:0,
    spCd:0, slugged:0,
    fireTimer:0, charging:false, chargeTime:0,
    lastHitBy:null, lastHitTimer:0,
    _aiTimer:0, _strafeDir:1, _state:'approach', _target:null, _spaceWasHeld:false,
  };
}

// World center (fixed large canvas space)
const CX = 2000, CY = 2000;

class Room {
  constructor(cfg) {
    this.name        = cfg.name;
    this.maxPlayers  = cfg.maxPlayers;
    this.killsToWin  = cfg.killsToWin;
    this.cfgAiCount  = cfg.aiCount;

    this._players    = new Map();
    this._aiShips    = [];
    this._bullets    = [];
    this._fuelPickups    = [];
    this._healthPickups  = [];
    this._fuelTimer      = B.fuelPickupMinTime;
    this._healthTimer    = B.healthPickupMinTime;
    this._usedColors     = new Set();
    this._matchOver      = false;
    this._winCountdown   = 0;
    this._tick           = 0;
    this._radius         = calcRadius(1);

    for (let i = 0; i < cfg.aiCount; i++) this._addAI();
    this._startLoop();
  }

  get allShips() {
    const s = [];
    for (const [,p] of this._players) if (p.ship) s.push(p.ship);
    return s.concat(this._aiShips);
  }

  addPlayer(id, ws, name) {
    const color = this._assignColor();
    this._players.set(id, { ws, name, color, ship:null, input:this._emptyInput() });
    if (this._aiShips.length > 0) this._aiShips.pop();
    this._send(ws, { type:'welcome', playerId:id, color, killsToWin:this.killsToWin });
    this._send(ws, { type:'selectShip' });
  }

  removePlayer(id) {
    const p = this._players.get(id);
    if (!p) return;
    this._usedColors.delete(p.color);
    this._bullets = this._bullets.filter(b => b.ownerId !== id);
    this._players.delete(id);
    if (this._players.size > 0 && this._aiShips.length < this.cfgAiCount) this._addAI();
    if (this._players.size === 0) this._resetMatch();
  }

  handlePickShip(id, rawType) {
    const p = this._players.get(id);
    if (!p) return;
    const type = SHIPS[rawType] ? rawType : 'spider';
    if (!p.ship) {
      p.ship = mkShip(id, type, false, p.name, p.color);
    } else {
      p.ship.type = type; p.ship.d = SHIPS[type]; p.ship.maxHp = SHIPS[type].health;
    }
    this._respawn(p.ship);
    this._send(p.ws, { type:'spawned' });
  }

  handleInput(id, input) {
    const p = this._players.get(id);
    if (p) p.input = input;
  }

  _startLoop() {
    const dt = 1 / B.tickRate;
    setInterval(() => this._step(dt), 1000 / B.tickRate);
  }

  _step(dt) {
    this._tick++;
    const all = this.allShips;

    // Dynamic radius based on living ship count
    const living = all.filter(s => !s.dead).length;
    this._radius = calcRadius(living);

    if (this._matchOver) {
      this._winCountdown -= dt;
      this._broadcastState();
      if (this._winCountdown <= 0) this._resetMatch();
      return;
    }

    // timers
    for (const s of all) {
      if (s.dead) {
        s.respawnTimer -= dt;
        if (s.respawnTimer <= 0) {
          if (s.isAI) {
            s.type = SHIP_TYPES[Math.floor(Math.random()*SHIP_TYPES.length)];
            s.d = SHIPS[s.type]; s.maxHp = s.d.health;
            this._respawn(s);
          } else {
            const p = this._players.get(s.id);
            if (p) { s.respawnTimer = 9999; this._send(p.ws, { type:'selectShip' }); }
          }
        }
        continue;
      }
      if (s.fireTimer   > 0) s.fireTimer   = Math.max(0, s.fireTimer   - dt);
      if (s.invuln      > 0) s.invuln      = Math.max(0, s.invuln      - dt);
      if (s.slugged      > 0) s.slugged      = Math.max(0, s.slugged      - dt);
      if (s.spCd        > 0) s.spCd        = Math.max(0, s.spCd        - dt);
      if (s.lastHitTimer> 0) s.lastHitTimer= Math.max(0, s.lastHitTimer- dt);
      if (s.shieldActive) { s.shieldTimer -= dt; if (s.shieldTimer<=0){s.shieldActive=false;s.invuln=0;} }
    }

    // player inputs
    for (const [,p] of this._players) {
      if (p.ship && !p.ship.dead) this._applyInput(p.ship, p.input, dt, false);
    }
    // AI inputs
    for (const ai of this._aiShips) {
      if (!ai.dead) {
        const inp = updateAI(ai, all, this._bullets, this._healthPickups, this._fuelPickups, dt);
        this._applyInput(ai, inp, dt, true);
        this._applyAIHydra(ai, inp, dt);
      }
    }

    // movement + circular border kill
    const R = this._radius;
    for (const s of all) {
      if (s.dead) continue;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const dx = s.x - CX, dy = s.y - CY;
      if (dx*dx + dy*dy > R*R) {
        this._kill(s, s.lastHitTimer > 0 ? s.lastHitBy : null);
      }
    }

    this._stepBullets(dt, all);
    this._stepPickups(dt, all);
    this._broadcastState();
  }

  _applyInput(ship, inp, dt, isAI) {
    const d = ship.d;
    if (inp.a) ship.angle -= d.rot * dt;
    if (inp.d) ship.angle += d.rot * dt;

    const scale     = isAI ? B.enemySpdScale : 1;
    const slugScale = ship.slugged > 0 ? 1/3 : 1;
    const fuelR     = Math.max(0.25, ship.fuel / d.maxFuel);
    const effMax    = d.maxSpd * scale * fuelR;

    if (inp.w&&ship.fuel>0){ ship.vx+=Math.cos(ship.angle)*d.thrust*scale*slugScale*dt; ship.vy+=Math.sin(ship.angle)*d.thrust*scale*slugScale*dt; }
    if (inp.s&&ship.fuel>0){ ship.vx-=Math.cos(ship.angle)*d.thrust*0.5*slugScale*dt;  ship.vy-=Math.sin(ship.angle)*d.thrust*0.5*slugScale*dt; }
    if (inp.q&&ship.fuel>0){ const a=ship.angle-Math.PI/2; ship.vx+=Math.cos(a)*d.thrust*0.7*slugScale*dt; ship.vy+=Math.sin(a)*d.thrust*0.7*slugScale*dt; }
    if (inp.e&&ship.fuel>0){ const a=ship.angle+Math.PI/2; ship.vx+=Math.cos(a)*d.thrust*0.7*slugScale*dt; ship.vy+=Math.sin(a)*d.thrust*0.7*slugScale*dt; }

    if (inp.w||inp.s||inp.q||inp.e) ship.fuel = Math.max(0, ship.fuel - d.fuelBurn*dt);
    ship.fuel = Math.min(d.maxFuel, ship.fuel + d.fuelRegen*dt);

    const spd = Math.sqrt(ship.vx**2+ship.vy**2);
    if (spd > effMax) { const r=effMax/spd; ship.vx*=r; ship.vy*=r; }
    ship.vx *= Math.pow(d.drag, dt*60);
    ship.vy *= Math.pow(d.drag, dt*60);

    const mn = d.minSpd||0;
    if (mn>0){const s2=Math.sqrt(ship.vx**2+ship.vy**2);if(s2<mn){ship.vx+=Math.cos(ship.angle)*(mn-s2);ship.vy+=Math.sin(ship.angle)*(mn-s2);}}

    // circular border avoidance for AI
    if (isAI) {
      const R = this._radius;
      const dx = ship.x - CX, dy = ship.y - CY;
      const dist = Math.sqrt(dx*dx+dy*dy);
      if (dist > R - 200) {
        const push = d.thrust * scale * 3 * dt * Math.min(1,(dist-(R-200))/200);
        ship.vx -= (dx/dist)*push;
        ship.vy -= (dy/dist)*push;
      }
    }

    if (inp.fire && ship.fireTimer<=0) this._firePrimary(ship, isAI);

    // Special: RMB for players, inp.special for AI
    if (!isAI && d.special==='chargedMissile') {
      const held = !!inp.rmb;
      const bomb = this._bullets.find(b=>b.type==='chargedBomb'&&b.ownerId===ship.id);
      if (held) {
        if (bomb) { if (!ship._spaceWasHeld){this._detonate(bomb);this._bullets=this._bullets.filter(b=>b!==bomb);} }
        else { if (!ship.charging){ship.charging=true;ship.chargeTime=0;} ship.chargeTime=Math.min(ship.chargeTime+dt,2.0); }
      } else {
        if (ship.charging) {
          ship.charging=false;
          const cl=Math.min(ship.chargeTime/2,1);
          const b=this._mkBullet(ship.x,ship.y,Math.cos(ship.angle)*d.bSpd*0.5,Math.sin(ship.angle)*d.bSpd*0.5,'chargedBomb',d.bDmg*2,4.0,ship.id);
          b.chargeLevel=cl; b.blastR=60+cl*120;
          this._bullets.push(b); ship.chargeTime=0;
        }
      }
      ship._spaceWasHeld = held;
    } else if (inp.special && d.special!=='chargedMissile') {
      this._activateSpecial(ship, isAI);
    }
  }

  _applyAIHydra(ai, inp, dt) {
    const d = ai.d;
    if (d.special !== 'chargedMissile') return;
    const bomb = this._bullets.find(b=>b.type==='chargedBomb'&&b.ownerId===ai.id);
    if (bomb) {
      for (const s of this.allShips) {
        if (s.id===ai.id||s.dead) continue;
        if ((s.x-bomb.x)**2+(s.y-bomb.y)**2 < bomb.blastR**2) {
          this._detonate(bomb); this._bullets=this._bullets.filter(b=>b!==bomb); break;
        }
      }
    } else if (!ai.charging && (ai.spCd||0)<=0) {
      const tgt = ai._target;
      if (tgt&&!tgt.dead&&Math.sqrt((tgt.x-ai.x)**2+(tgt.y-ai.y)**2)<320) {
        ai.charging=true; ai.chargeTime=0;
      }
    } else if (ai.charging) {
      ai.chargeTime+=dt;
      if (ai.chargeTime>=1.2+Math.random()*0.6) {
        ai.charging=false;
        const cl=Math.min(ai.chargeTime/2,1);
        const tgt=ai._target;
        const ta=tgt&&!tgt.dead?Math.atan2(tgt.y-ai.y,tgt.x-ai.x):ai.angle;
        ai.angle=ta; // face target before launching
        const b=this._mkBullet(ai.x+Math.cos(ta)*20,ai.y+Math.sin(ta)*20,Math.cos(ta)*d.bSpd*0.5,Math.sin(ta)*d.bSpd*0.5,'chargedBomb',d.bDmg*B.enemyDmgScale*2,4.0,ai.id);
        b.chargeLevel=cl; b.blastR=60+cl*120;
        this._bullets.push(b); ai.chargeTime=0; ai.spCd=5*B.enemySpCdScale;
      }
    }
  }

  _firePrimary(ship, isAI) {
    const d = ship.d;
    const dmg  = isAI?d.bDmg*B.enemyDmgScale:d.bDmg;
    const bSpd = isAI?d.bSpd*B.enemySpdScale :d.bSpd;
    const a = ship.angle;
    if (d.special==='chargedMissile') {
      // Hydra basic: single large atomic ball
      const b = this._mkBullet(ship.x+Math.cos(a)*20,ship.y+Math.sin(a)*20,Math.cos(a)*bSpd*0.7+ship.vx*0.2,Math.sin(a)*bSpd*0.7+ship.vy*0.2,'atomBall',dmg*0.8,d.bLife,ship.id);
      b.big = true;
      this._bullets.push(b);
    } else if (d.special==='shield') {
      const p=a+Math.PI/2;
      for (const side of [-1,1]) this._bullets.push(this._mkBullet(ship.x+Math.cos(p)*5*side,ship.y+Math.sin(p)*5*side,Math.cos(a)*bSpd+ship.vx*0.2,Math.sin(a)*bSpd+ship.vy*0.2,d.bType,dmg,d.bLife,ship.id));
    } else {
      this._bullets.push(this._mkBullet(ship.x+Math.cos(a)*16,ship.y+Math.sin(a)*16,Math.cos(a)*bSpd+ship.vx*0.2,Math.sin(a)*bSpd+ship.vy*0.2,d.bType,dmg,d.bLife,ship.id));
    }
    ship.fireTimer = d.fireRate;
  }

  _activateSpecial(ship, isAI) {
    const d = ship.d;
    if ((ship.spCd||0)>0) return;
    const scale = isAI?B.enemySpCdScale:1;
    const all   = this.allShips;
    if (d.special==='missiles') {
      const targets=all.filter(s=>s.id!==ship.id&&!s.dead);
      const bSpd=isAI?d.bSpd*B.enemySpdScale:d.bSpd;
      const dmg =isAI?d.bDmg*B.enemyDmgScale:d.bDmg;
      for (let i=0;i<3;i++){
        const ang=ship.angle+[-0.18,0,0.18][i];
        const b=this._mkBullet(ship.x+Math.cos(ang)*18,ship.y+Math.sin(ang)*18,Math.cos(ang)*bSpd*0.85,Math.sin(ang)*bSpd*0.85,'missile',dmg*1.8,3.5,ship.id);
        if (targets.length) b.targetId=targets[i%targets.length].id;
        this._bullets.push(b);
      }
      ship.spCd=d.spCd*scale;
    } else if (d.special==='shield') {
      ship.shieldActive=true; ship.shieldTimer=2.0; ship.invuln=2.0; ship.spCd=d.spCd*scale;
    } else if (d.special==='arc') {
      const dmg = isAI?d.bDmg*B.enemyDmgScale*3.5:d.bDmg*3.5;
      const arcRange = 220;
      const hitTargets = [];
      for (const s of all) {
        if (s.id===ship.id||s.dead) continue;
        if ((s.x-ship.x)**2+(s.y-ship.y)**2 < arcRange**2) {
          this._takeDamage(s, dmg, ship);
          s.slugged = Math.max(s.slugged, 2.0);
          hitTargets.push({ x:~~s.x, y:~~s.y });
        }
      }
      this._broadcast({
        type:'arcEvent',
        sx:~~ship.x, sy:~~ship.y,
        color: ship.color,
        range: arcRange,
        targets: hitTargets,
      });
      ship.spCd = d.spCd*scale;
    }
  }

  _mkBullet(x,y,vx,vy,type,dmg,life,ownerId) {
    return { id:bid(),x,y,vx,vy,type,dmg,life,ownerId,angle:Math.atan2(vy,vx) };
  }

  _stepBullets(dt, all) {
    const R = this._radius;
    for (let i=this._bullets.length-1;i>=0;i--) {
      const b=this._bullets[i];
      if (!b) continue;
      b.life-=dt;
      if (b.life<=0){
        if (b.type==='chargedBomb') this._detonate(b);
        this._bullets.splice(i,1); continue;
      }
      if (b.type==='missile'&&b.targetId) {
        const tgt=all.find(s=>s.id===b.targetId&&!s.dead);
        if (tgt){
          const ta=Math.atan2(tgt.y-b.y,tgt.x-b.x);
          const spd=Math.sqrt(b.vx**2+b.vy**2);
          const cur=Math.atan2(b.vy,b.vx);
          const diff=((ta-cur)+Math.PI*3)%(Math.PI*2)-Math.PI;
          const nA=cur+Math.sign(diff)*Math.min(Math.abs(diff),1.4*dt);
          b.vx=Math.cos(nA)*spd; b.vy=Math.sin(nA)*spd; b.angle=nA;
        }
      }
      b.x+=b.vx*dt; b.y+=b.vy*dt;
      const bdx=b.x-CX,bdy=b.y-CY;
      if (bdx*bdx+bdy*bdy>(R+80)**2){this._bullets.splice(i,1);continue;}
      let hit=false;
      for (const s of all) {
        if (s.id===b.ownerId||s.dead||s.invuln>0) continue;
        if ((s.x-b.x)**2+(s.y-b.y)**2<18**2){
          if (s.shieldActive){this._bullets.splice(i,1);hit=true;break;}
          if (b.type==='chargedBomb'){this._detonate(b);this._bullets.splice(i,1);hit=true;break;}
          if (b.type==='splitter'){
            this._takeDamage(s,b.dmg,this._byId(b.ownerId));
            for (let k=0;k<6;k++){const sa=b.angle+(-0.6+Math.random()*1.2)+(k/6)*Math.PI;this._bullets.push(this._mkBullet(b.x,b.y,Math.cos(sa)*280,Math.sin(sa)*280,'shrapnel',b.dmg*0.4,0.7,b.ownerId));}
          } else {
            this._takeDamage(s,b.dmg,this._byId(b.ownerId));
          }
          this._bullets.splice(i,1); hit=true; break;
        }
      }
      if (hit) continue;
    }
  }

  _stepPickups(dt, all) {
    const R = this._radius;
    this._fuelTimer-=dt; this._healthTimer-=dt;
    if (this._fuelTimer<=0&&this._fuelPickups.length<B.fuelPickupMaxOnMap){
      const a=Math.random()*Math.PI*2, r=(R-100)*Math.random();
      this._fuelPickups.push({x:CX+Math.cos(a)*r,y:CY+Math.sin(a)*r,r:14,seed:Math.random()*10});
      this._fuelTimer=B.fuelPickupMinTime+Math.random()*(B.fuelPickupMaxTime-B.fuelPickupMinTime);
    }
    if (this._healthTimer<=0&&this._healthPickups.length<B.healthPickupMaxOnMap){
      const a=Math.random()*Math.PI*2, r=(R-100)*Math.random();
      this._healthPickups.push({x:CX+Math.cos(a)*r,y:CY+Math.sin(a)*r,r:13,seed:Math.random()*10});
      this._healthTimer=B.healthPickupMinTime+Math.random()*(B.healthPickupMaxTime-B.healthPickupMinTime);
    }
    for (const s of all) {
      if (s.dead) continue;
      for (let i=this._healthPickups.length-1;i>=0;i--){const h=this._healthPickups[i];if((s.x-h.x)**2+(s.y-h.y)**2<(h.r+14)**2){s.hp=Math.min(s.maxHp,s.hp+B.healthPickupAmount);this._healthPickups.splice(i,1);}}
      for (let i=this._fuelPickups.length-1;i>=0;i--){const f=this._fuelPickups[i];if((s.x-f.x)**2+(s.y-f.y)**2<(f.r+14)**2){s.fuel=Math.min(s.d.maxFuel,s.fuel+B.fuelPickupAmount);this._fuelPickups.splice(i,1);}}
    }
  }

  _takeDamage(ship, dmg, attacker) {
    if (!ship||ship.dead||ship.invuln>0||ship.shieldActive) return;
    ship.hp-=dmg; ship.invuln=B.hitInvulnTime;
    if (attacker){ship.lastHitBy=attacker;ship.lastHitTimer=5.0;}
    if (ship.hp<=0) this._kill(ship, attacker||ship.lastHitBy);
  }

  _detonate(b) {
    for (const s of this.allShips) {
      if (s.id===b.ownerId||s.dead) continue;
      const dist=Math.sqrt((s.x-b.x)**2+(s.y-b.y)**2)+1;
      if (dist<(b.blastR||80)) this._takeDamage(s,b.dmg*(1-dist/(b.blastR+1))*2.5,this._byId(b.ownerId));
    }
    const owner = this._byId(b.ownerId);
    this._broadcast({ type:'detonateEvent', x:~~b.x, y:~~b.y, r:~~(b.blastR||80), color: owner?owner.color:'#4f4' });
  }

  _kill(ship, killer) {
    if (ship.dead) return;
    ship.dead=true; ship.deaths++; ship.hp=0;
    ship.charging=false; ship.chargeTime=0;
    this._bullets=this._bullets.filter(b=>b.ownerId!==ship.id);
    if (killer&&killer.id!==ship.id){
      killer.kills++;
      this._broadcast({type:'killEvent',killerName:killer.name,killerColor:killer.color,victimName:ship.name});
      if (killer.kills>=this.killsToWin){this._endMatch(killer);return;}
    }
    ship.respawnTimer=B.respawnTime;
  }

  _respawn(ship) {
    const pos = safeSpawn(this.allShips, CX, CY, this._radius);
    Object.assign(ship,{x:pos.x,y:pos.y,vx:0,vy:0,angle:Math.random()*Math.PI*2,
      hp:ship.maxHp,dead:false,respawnTimer:0,invuln:B.spawnInvulnTime,
      fuel:ship.d.maxFuel,shieldActive:false,shieldTimer:0,spCd:0,
      slugged:0,fireTimer:0,charging:false,chargeTime:0});
  }

  _endMatch(winner) {
    this._matchOver   = true;
    this._winCountdown= 5;
    const scores=this.allShips.map(s=>({name:s.name,color:s.color,kills:s.kills,deaths:s.deaths})).sort((a,b)=>b.kills-a.kills);
    this._broadcast({type:'matchEnd',winnerName:winner.name,winnerColor:winner.color,scores,countdown:5});
  }

  _resetMatch() {
    this._matchOver=false; this._winCountdown=0;
    this._bullets=[]; this._fuelPickups=[]; this._healthPickups=[];
    this._fuelTimer=B.fuelPickupMinTime; this._healthTimer=B.healthPickupMinTime;
    this._aiShips=[];
    for (const [,p] of this._players){p.ship=null;this._send(p.ws,{type:'selectShip'});}
    const need=Math.max(0,this.cfgAiCount-this._players.size);
    for (let i=0;i<need;i++) this._addAI();
  }

  _broadcastState() {
    const msg=JSON.stringify({
      type:'state', tick:this._tick,
      arena:{ cx:CX, cy:CY, radius:this._radius },
      matchOver:this._matchOver,
      winCountdown:this._matchOver?Math.ceil(this._winCountdown):0,
      ships:this.allShips.map(s=>({
        id:s.id,name:s.name,color:s.color,type:s.type,isAI:s.isAI,
        x:~~s.x,y:~~s.y,vx:Math.round(s.vx*10)/10,vy:Math.round(s.vy*10)/10,
        angle:Math.round(s.angle*1000)/1000,
        hp:~~s.hp,maxHp:s.maxHp,fuel:~~s.fuel,maxFuel:s.d.maxFuel,
        dead:s.dead,respawnTimer:Math.round(s.respawnTimer*10)/10,
        shieldActive:s.shieldActive,charging:s.charging,chargeTime:Math.round(s.chargeTime*100)/100,spCd:Math.round(s.spCd*100)/100,
        kills:s.kills,deaths:s.deaths,invuln:s.invuln>0,
      })),
      bullets:this._bullets.map(b=>({id:b.id,type:b.type,x:~~b.x,y:~~b.y,vx:~~b.vx,vy:~~b.vy,angle:Math.round(b.angle*100)/100,ownerId:b.ownerId,chargeLevel:b.chargeLevel,blastR:b.blastR,big:b.big})),
      fuelPickups:this._fuelPickups,
      healthPickups:this._healthPickups,
    });
    for (const [,p] of this._players) if (p.ws.readyState===1) p.ws.send(msg);
  }

  _addAI() {
    const type=SHIP_TYPES[Math.floor(Math.random()*SHIP_TYPES.length)];
    const ai=mkShip('ai_'+(++_bId),type,true,'BOT-'+(this._aiShips.length+1),AI_COLOR);
    const pos=safeSpawn(this.allShips,CX,CY,calcRadius(3));
    ai.x=pos.x; ai.y=pos.y;
    this._aiShips.push(ai);
  }

  _assignColor() {
    for (const c of PLAYER_COLORS) if (!this._usedColors.has(c)){this._usedColors.add(c);return c;}
    return '#'+(Math.random()*0xffffff|0).toString(16).padStart(6,'0');
  }
  _byId(id)     { return this.allShips.find(s=>s.id===id)||null; }
  _emptyInput() { return {w:false,a:false,s:false,d:false,q:false,e:false,fire:false,special:false,rmb:false}; }
  _broadcast(m) { const s=JSON.stringify(m); for(const[,p]of this._players)if(p.ws.readyState===1)p.ws.send(s); }
  _send(ws,m)   { if(ws.readyState===1)ws.send(JSON.stringify(m)); }
}

module.exports = Room;
