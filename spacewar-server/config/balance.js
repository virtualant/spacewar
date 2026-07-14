// ═══════════════════════════════════════════════════════════════════════════
//  GAME BALANCE  —  edit anything here and restart the server
// ═══════════════════════════════════════════════════════════════════════════
module.exports = {
  tickRate:          20,     // server ticks per second
  arenaW:          1920,
  arenaH:          1080,

  respawnTime:       3.0,
  spawnInvulnTime:   2.5,
  hitInvulnTime:     0,

  fuelPickupAmount:    45,
  fuelPickupMinTime:   18,
  fuelPickupMaxTime:   28,
  fuelPickupMaxOnMap:   4,

  healthPickupAmount:  35,
  healthPickupMinTime: 22,
  healthPickupMaxTime: 38,
  healthPickupMaxOnMap: 3,

  enemyDmgScale:     0.65,
  enemySpdScale:     0.72,
  enemySpCdScale:    1.8,
};
