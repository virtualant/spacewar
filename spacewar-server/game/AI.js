// ─── AI input generation ──────────────────────────────────────────────────────
const B = require('../config/balance');

function angDiff(to, from) {
  return ((to - from) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
}

function updateAI(ai, allShips, bullets, healthPickups, fuelPickups, dt) {
  const input = { w:false,a:false,s:false,d:false,q:false,e:false,fire:false,special:false };
  if (ai.dead) return input;

  // target refresh
  ai._aiTimer = (ai._aiTimer || 0) - dt;
  if (!ai._target || ai._target.dead || ai._aiTimer <= 0) {
    const others = allShips.filter(s => s.id !== ai.id && !s.dead);
    ai._target = others.length ? others[Math.floor(Math.random() * others.length)] : null;
    ai._aiTimer = 3 + Math.random() * 4;
    ai._strafeDir = Math.random() < 0.5 ? 1 : -1;
  }

  const tgt = ai._target;
  if (!tgt) return input;

  const dx = tgt.x - ai.x, dy = tgt.y - ai.y;
  const dist = Math.sqrt(dx * dx + dy * dy) + 0.001;
  const toTgt = Math.atan2(dy, dx);
  const d = ai.d;

  // pickup seeking
  const hpLow   = ai.hp / ai.maxHp < 0.45;
  const fuelLow  = ai.fuel / d.maxFuel < 0.35;
  let pickup = null, pickDist = Infinity;
  if (hpLow)   for (const h of healthPickups) { const dd=(h.x-ai.x)**2+(h.y-ai.y)**2; if(dd<pickDist){pickDist=dd;pickup=h;} }
  if (fuelLow && !pickup) for (const f of fuelPickups) { const dd=(f.x-ai.x)**2+(f.y-ai.y)**2; if(dd<pickDist){pickDist=dd;pickup=f;} }

  // dodge
  let dodge = false;
  for (const b of bullets) {
    if (b.ownerId === ai.id) continue;
    if ((b.x-ai.x)**2 + (b.y-ai.y)**2 < 90*90) { dodge = true; break; }
  }

  // steer toward pickup if needed
  if (pickup && (hpLow || fuelLow) && !dodge) {
    const toP = Math.atan2(pickup.y - ai.y, pickup.x - ai.x);
    const diff = angDiff(toP, ai.angle);
    if (diff >  0.05) input.d = true;
    else if (diff < -0.05) input.a = true;
    input.w = true;
    return input;
  }

  // state machine
  if      (dodge)                  ai._state = 'dodge';
  else if (ai.hp/ai.maxHp < 0.3)  ai._state = 'retreat';
  else if (dist < 140)             ai._state = 'strafe';
  else if (dist < 320)             ai._state = 'orbit';
  else                             ai._state = 'approach';

  if (ai._state === 'approach' || ai._state === 'orbit') {
    const diff = angDiff(toTgt, ai.angle);
    if (diff >  0.05) input.d = true;
    else if (diff < -0.05) input.a = true;
    if (dist > 180) input.w = true;
    if (ai._state === 'orbit') { if (ai._strafeDir > 0) input.e = true; else input.q = true; }

  } else if (ai._state === 'strafe') {
    const diff = angDiff(toTgt, ai.angle);
    if (diff >  0.05) input.d = true;
    else if (diff < -0.05) input.a = true;
    if (ai._strafeDir > 0) input.e = true; else input.q = true;

  } else if (ai._state === 'retreat') {
    const away = toTgt + Math.PI;
    const diff = angDiff(away, ai.angle);
    if (diff >  0.05) input.d = true;
    else if (diff < -0.05) input.a = true;
    input.w = true;

  } else if (ai._state === 'dodge') {
    if (ai._strafeDir > 0) input.e = true; else input.q = true;
  }

  // fire when facing target (predictive aim)
  const ttr = dist / (d.bSpd * B.enemySpdScale + 0.001);
  const aimA = Math.atan2(tgt.y + tgt.vy*ttr - ai.y, tgt.x + tgt.vx*ttr - ai.x);
  if (dist < 420 && ai._state !== 'retreat' && Math.abs(angDiff(aimA, ai.angle)) < 0.28) input.fire = true;

  // specials
  if ((ai.spCd||0) <= 0) {
    if (d.special==='missiles'       && dist<420)               input.special = true;
    if (d.special==='shield'         && ai.hp/ai.maxHp<0.45)    input.special = true;
    if (d.special==='arc'            && dist<180)               input.special = true;
    if (d.special==='chargedMissile' && dist<320)               input.special = true;
  }

  return input;
}

module.exports = { updateAI };
