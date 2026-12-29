/* Everything worth tuning is here. Units: metres, seconds, kilograms, newtons, radians. */
export const RULES={winScore:5,respawn:4,edge:6300,ceiling:4200,startZ:300,padX:230,padZ:520,padY:16,baseZ:2600,flakRange:1050,flakDps:9,repair:16,rearm:70,refuel:9,towDelay:1.5};
export const PLANE={
  mass:3050, wing:22.5, aspect:5.7,            // a late-1940s style piston fighter
  power:1.06e6, staticThrust:15500, boost:1.16, // watts at the propeller, newtons standing still, emergency power factor
  cd0:.0205, cdGear:.024, cdFlap:[0,.016,.07], clFlap:[0,.32,.72], clAlpha:4.9, stall:.285, maxG:8,
  elevator:12, pitchStiff:22, pitchDamp:4.5, aileron:22, rollDamp:7.5, rudder:3.2, yawStiff:9, yawDamp:3,
  fuelTime:540, scale:1.2, gearY:2.32
};
export const GUNS={rate:15,speed:820,life:1.35,damage:2.1,cannonEvery:2,cannonDamage:6.5,rounds:900,shells:240,radius:5.2,spread:.0022,assistAngle:.05,assistRange:750,assist:.55,heatUp:.17,heatDown:.22};
export const BOTS={easy:{skill:.55,aim:.02,damage:.45,range:420},normal:{skill:.8,aim:.011,damage:.75,range:560},ace:{skill:1,aim:.0055,damage:1,range:680}};
