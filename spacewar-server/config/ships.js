// ═══════════════════════════════════════════════════════════════════════════
//  SHIP STATS  —  authoritative values live here on the server
// ═══════════════════════════════════════════════════════════════════════════
module.exports = {
  spider: {
    health:80,  thrust:600, maxSpd:520, minSpd:0,  drag:0.992, rot:2.8,
    maxFuel:100, fuelBurn:14, fuelRegen:6,
    fireRate:0.09, bSpd:460, bLife:0.65, bDmg:10, bType:'normal',
    special:'missiles', spCd:1,
  },
  titan: {
    health:140, thrust:440, maxSpd:420, minSpd:0,  drag:0.990, rot:2.4,
    maxFuel:120, fuelBurn:18, fuelRegen:7,
    fireRate:0.16, bSpd:520, bLife:1.20, bDmg:22, bType:'normal',
    special:'shield', spCd:7,
  },
  tesla: {
    health:70,  thrust:660, maxSpd:580, minSpd:0,  drag:0.993, rot:3.0,
    maxFuel:90,  fuelBurn:12, fuelRegen:5,
    fireRate:0.20, bSpd:430, bLife:0.90, bDmg:15, bType:'electric',
    special:'arc', spCd:5,
  },
  hydra: {
    health:200, thrust:200, maxSpd:230, minSpd:40, drag:0.988, rot:2.0,
    maxFuel:140, fuelBurn:10, fuelRegen:7,
    fireRate:0.40, bSpd:400, bLife:1.50, bDmg:22, bType:'splitter',
    special:'chargedMissile', spCd:0,
  },
};
