/**
 * Our own unit pictograms, drawn with canvas paths (no third-party artwork, no emojis).
 * Light ink: white with a dark outline (on dark player colors); dark ink: dark with a light outline (on light ones) –
 * see `inkOn` in palette.ts.
 */
type Glyph =
  | 'tent' | 'pick' | 'eye' | 'club' | 'spear' | 'bow' | 'horse' | 'sword' | 'catapult' | 'cannon' | 'sail' | 'steamship'
  | 'bag' | 'rifle' | 'tank' | 'transport' | 'plane' | 'bomber' | 'flak' | 'carrier' | 'drone' | 'robot'
  // Unique units of the civilizations and the missionary – one symbol each
  | 'scutum' | 'aspis' | 'chariot' | 'wicker' | 'crossbow' | 'katana' | 'elephant' | 'jaguar' | 'terrace' | 'longship'
  | 'horsebow' | 'bork' | 'lance' | 'arquebus' | 'indiaman' | 'javelins' | 'brimhat' | 'lantern' | 'cowhide' | 'fishboat';

const GLYPH_BY_KEY: Record<string, Glyph> = {
  settler: 'tent', worker: 'pick', scout: 'eye', warrior: 'club', spearman: 'spear', archer: 'bow', horseman: 'horse',
  swordsman: 'sword', catapult: 'catapult', longbow: 'bow', pikeman: 'spear', knight: 'horse', trebuchet: 'catapult',
  galley: 'sail', war_galley: 'sail', caravel: 'sail', merchant: 'bag', musketeer: 'rifle', cannon: 'cannon',
  cavalry: 'horse', frigate: 'sail', rifleman: 'rifle', artillery: 'cannon', ironclad: 'steamship', infantry: 'rifle',
  tank: 'tank', destroyer: 'steamship', transport: 'transport',
  fighter: 'plane', bomber: 'bomber', flak: 'flak', carrier: 'carrier', missionary: 'lantern',
  legionary: 'scutum', hoplite: 'aspis', chariot: 'chariot', immortal: 'wicker', crossbowman: 'crossbow', samurai: 'katana',
  war_elephant: 'elephant', jaguar: 'jaguar', terrace_builder: 'terrace', longship: 'longship', horse_archer: 'horsebow',
  janissary: 'bork', gendarme: 'lance', arquebusier: 'arquebus', east_indiaman: 'indiaman', almogavar: 'javelins',
  bandeirante: 'brimhat', iklwa: 'cowhide', work_boat: 'fishboat', drone: 'drone', combat_robot: 'robot',
};

/** A unit's symbol; undefined if none is stored (then the axe is drawn). */
export function unitGlyph(key: string): Glyph | undefined {
  return GLYPH_BY_KEY[key];
}

/** Draws the pictogram centered at (x, y) in a square of side length s. */
export function drawUnitGlyph(
  ctx: CanvasRenderingContext2D, key: string, x: number, y: number, s: number, ink: 'light' | 'dark' = 'light',
): void {
  const glyph = GLYPH_BY_KEY[key] ?? 'club';
  const FILL = ink === 'light' ? '#ffffff' : '#141820';
  const EDGE = ink === 'light' ? '#141820' : '#ffffff';
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 100, s / 100);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = FILL;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 7;
  const shape = (draw: () => void, fill = true) => {
    ctx.beginPath();
    draw();
    ctx.stroke();
    if (fill) ctx.fill();
  };
  const line = (pts: [number, number][], width = 9) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.lineWidth = width + 7;
    ctx.strokeStyle = EDGE;
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = FILL;
    ctx.stroke();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 7;
  };
  switch (glyph) {
    case 'tent':
      shape(() => {
        ctx.moveTo(-34, 28);
        ctx.lineTo(0, -32);
        ctx.lineTo(34, 28);
        ctx.closePath();
      });
      ctx.fillStyle = EDGE;
      ctx.beginPath();
      ctx.moveTo(-8, 28);
      ctx.lineTo(0, 6);
      ctx.lineTo(8, 28);
      ctx.fill();
      break;
    case 'pick':
      line([[-20, 30], [16, -18]]);
      shape(() => {
        ctx.moveTo(-6, -34);
        ctx.quadraticCurveTo(22, -30, 34, -6);
        ctx.quadraticCurveTo(20, -18, 4, -22);
        ctx.closePath();
      });
      break;
    case 'eye':
      shape(() => {
        ctx.moveTo(-36, 0);
        ctx.quadraticCurveTo(0, -32, 36, 0);
        ctx.quadraticCurveTo(0, 32, -36, 0);
      });
      ctx.fillStyle = EDGE;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'club':
      // Axe: shaft with a crescent blade
      line([[-24, 32], [14, -26]], 8);
      shape(() => {
        ctx.moveTo(6, -30);
        ctx.quadraticCurveTo(34, -34, 36, -6);
        ctx.quadraticCurveTo(22, -14, 14, -12);
        ctx.closePath();
      });
      break;
    case 'spear':
      line([[-26, 32], [20, -20]], 7);
      shape(() => {
        ctx.moveTo(32, -32);
        ctx.lineTo(12, -24);
        ctx.lineTo(24, -12);
        ctx.closePath();
      });
      break;
    case 'bow':
      ctx.beginPath();
      ctx.arc(-6, 0, 32, -Math.PI / 2.4, Math.PI / 2.4);
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.lineWidth = 8;
      ctx.strokeStyle = FILL;
      ctx.stroke();
      ctx.strokeStyle = EDGE;
      line([[-26, 0], [34, 0]], 5);
      shape(() => {
        ctx.moveTo(38, 0);
        ctx.lineTo(26, -8);
        ctx.lineTo(26, 8);
        ctx.closePath();
      });
      break;
    case 'horse':
      shape(() => {
        ctx.moveTo(-24, 32);
        ctx.lineTo(-18, -2);
        ctx.quadraticCurveTo(-14, -30, 10, -34);
        ctx.lineTo(16, -26);
        ctx.quadraticCurveTo(34, -18, 32, -6);
        ctx.lineTo(22, -4);
        ctx.quadraticCurveTo(10, -10, 6, 2);
        ctx.lineTo(14, 32);
        ctx.closePath();
      });
      break;
    case 'sword':
      line([[-24, 28], [24, -24]], 9);
      line([[-14, 6], [0, 20]], 7);
      break;
    case 'catapult':
      shape(() => ctx.rect(-32, 12, 64, 12));
      shape(() => ctx.arc(-20, 28, 8, 0, Math.PI * 2));
      shape(() => ctx.arc(20, 28, 8, 0, Math.PI * 2));
      line([[-10, 12], [22, -26]], 7);
      shape(() => ctx.arc(26, -30, 8, 0, Math.PI * 2));
      break;
    case 'cannon':
      shape(() => {
        ctx.save();
        ctx.rotate(-0.35);
        ctx.roundRect(-30, -12, 62, 22, 8);
        ctx.restore();
      });
      shape(() => ctx.arc(-6, 18, 14, 0, Math.PI * 2));
      break;
    case 'sail':
      shape(() => {
        ctx.moveTo(-36, 14);
        ctx.lineTo(36, 14);
        ctx.lineTo(24, 30);
        ctx.lineTo(-24, 30);
        ctx.closePath();
      });
      shape(() => {
        ctx.moveTo(-2, 8);
        ctx.lineTo(-2, -34);
        ctx.quadraticCurveTo(30, -16, 24, 8);
        ctx.closePath();
      });
      break;
    case 'steamship':
    case 'transport':
      shape(() => {
        ctx.moveTo(-38, 8);
        ctx.lineTo(38, 8);
        ctx.lineTo(28, 28);
        ctx.lineTo(-28, 28);
        ctx.closePath();
      });
      shape(() => ctx.rect(-16, -10, 30, 18));
      shape(() => ctx.rect(-6, -30, 10, 20));
      if (glyph === 'transport') shape(() => ctx.rect(18, -6, 14, 14));
      break;
    case 'bag':
      shape(() => {
        ctx.moveTo(-10, -26);
        ctx.lineTo(10, -26);
        ctx.lineTo(4, -16);
        ctx.quadraticCurveTo(34, 0, 26, 24);
        ctx.quadraticCurveTo(0, 36, -26, 24);
        ctx.quadraticCurveTo(-34, 0, -4, -16);
        ctx.closePath();
      });
      ctx.fillStyle = EDGE;
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 8);
      break;
    case 'rifle':
      line([[-34, 16], [30, -16]], 8);
      shape(() => {
        ctx.moveTo(-34, 16);
        ctx.lineTo(-22, 30);
        ctx.lineTo(-10, 22);
        ctx.lineTo(-18, 10);
        ctx.closePath();
      });
      line([[22, -12], [34, -26]], 4);
      break;
    case 'plane':
    case 'bomber': {
      // Fuselage, wings, tail – seen from above; bomber with wider wings and two engines.
      const wide = glyph === 'bomber';
      shape(() => ctx.roundRect(-6, -36, 12, 72, 6));
      shape(() => {
        ctx.moveTo(-6, -6);
        ctx.lineTo(wide ? -44 : -38, wide ? 8 : 4);
        ctx.lineTo(wide ? -44 : -38, wide ? 18 : 12);
        ctx.lineTo(-6, 10);
        ctx.moveTo(6, -6);
        ctx.lineTo(wide ? 44 : 38, wide ? 8 : 4);
        ctx.lineTo(wide ? 44 : 38, wide ? 18 : 12);
        ctx.lineTo(6, 10);
      });
      shape(() => {
        ctx.moveTo(-4, 24);
        ctx.lineTo(-18, 34);
        ctx.lineTo(18, 34);
        ctx.lineTo(4, 24);
        ctx.closePath();
      });
      if (wide) {
        shape(() => ctx.arc(-22, 6, 6, 0, Math.PI * 2));
        shape(() => ctx.arc(22, 6, 6, 0, Math.PI * 2));
      }
      break;
    }
    case 'flak':
      // Gun with two barrels pointing steeply upward on a carriage.
      shape(() => ctx.roundRect(-30, 14, 60, 16, 6));
      shape(() => ctx.arc(0, 10, 12, Math.PI, 0));
      line([[-4, 4], [-18, -32]], 6);
      line([[4, 4], [10, -34]], 6);
      break;
    case 'carrier':
      // Long hull with a flat deck and an island superstructure.
      shape(() => {
        ctx.moveTo(-42, 4);
        ctx.lineTo(42, 4);
        ctx.lineTo(32, 24);
        ctx.lineTo(-32, 24);
        ctx.closePath();
      });
      shape(() => ctx.rect(-42, -4, 84, 8));
      shape(() => ctx.rect(18, -22, 12, 18));
      line([[-30, 0], [6, 0]], 3);
      break;
    case 'drone':
      // Seen from above: slim fuselage, long straight wings, V-tail, pusher propeller at the back
      shape(() => ctx.roundRect(-5, -34, 10, 60, 5));
      shape(() => ctx.roundRect(-44, -10, 88, 9, 4));
      shape(() => {
        ctx.moveTo(-3, 22);
        ctx.lineTo(-20, 32);
        ctx.lineTo(-17, 36);
        ctx.lineTo(0, 28);
        ctx.lineTo(17, 36);
        ctx.lineTo(20, 32);
        ctx.lineTo(3, 22);
        ctx.closePath();
      });
      line([[-12, 40], [12, 40]], 5);
      break;
    case 'robot':
      // Sensor head with visor and antenna, armored torso, two gun arms, tracks
      line([[6, -34], [10, -44]], 3);
      shape(() => ctx.roundRect(-12, -36, 24, 16, 4));
      shape(() => ctx.roundRect(-20, -16, 40, 28, 6));
      line([[-20, -10], [-38, 2], [-38, 18]], 7);
      line([[20, -10], [38, 2], [38, 18]], 7);
      shape(() => ctx.roundRect(-28, 16, 56, 18, 8));
      line([[-8, -28], [8, -28]], 3);
      break;
    case 'tank':
      shape(() => ctx.roundRect(-34, 6, 68, 22, 10));
      shape(() => ctx.roundRect(-18, -12, 34, 20, 6));
      line([[12, -4], [38, -14]], 6);
      break;

    // --- Unique units -----------------------------------------------------------
    case 'scutum':
      // Tall curved rectangular shield with a boss, short sword behind it
      line([[14, 30], [34, -30]], 7);
      shape(() => ctx.roundRect(-26, -34, 40, 68, 8));
      shape(() => ctx.arc(-6, 0, 8, 0, Math.PI * 2));
      line([[-20, -24], [8, -24]], 3);
      line([[-20, 24], [8, 24]], 3);
      break;
    case 'aspis':
      // Large round shield with a spear
      line([[-30, 34], [30, -34]], 6);
      shape(() => ctx.arc(-4, 4, 26, 0, Math.PI * 2));
      shape(() => ctx.arc(-4, 4, 10, 0, Math.PI * 2));
      shape(() => {
        ctx.moveTo(36, -38);
        ctx.lineTo(22, -32);
        ctx.lineTo(30, -24);
        ctx.closePath();
      });
      break;
    case 'chariot': {
      // Chariot body above a large spoked wheel, pole to the front
      line([[0, -4], [38, -4]], 5);
      shape(() => {
        ctx.moveTo(-30, -24);
        ctx.lineTo(4, -24);
        ctx.lineTo(4, 0);
        ctx.lineTo(-30, 0);
        ctx.closePath();
      });
      shape(() => ctx.arc(-12, 14, 20, 0, Math.PI * 2));
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 4;
        ctx.moveTo(-12 + Math.cos(a) * 18, 14 + Math.sin(a) * 18);
        ctx.lineTo(-12 - Math.cos(a) * 18, 14 - Math.sin(a) * 18);
      }
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.lineWidth = 7;
      break;
    }
    case 'wicker':
      // Woven long shield (horizontal stripes) with a spear
      line([[22, 36], [22, -26]], 6);
      shape(() => {
        ctx.moveTo(22, -40);
        ctx.lineTo(14, -24);
        ctx.lineTo(30, -24);
        ctx.closePath();
      });
      shape(() => ctx.roundRect(-30, -30, 38, 64, 16));
      ctx.beginPath();
      for (let y = -18; y <= 22; y += 10) {
        ctx.moveTo(-26, y);
        ctx.lineTo(4, y);
      }
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.lineWidth = 7;
      break;
    case 'crossbow':
      // Stock across, bow vertical at the front, string
      line([[-34, 4], [24, 4]], 9);
      ctx.beginPath();
      ctx.arc(10, 4, 28, -Math.PI / 2.2, Math.PI / 2.2);
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.lineWidth = 8;
      ctx.strokeStyle = FILL;
      ctx.stroke();
      ctx.strokeStyle = EDGE;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(19, -22);
      ctx.lineTo(-4, 4);
      ctx.lineTo(19, 30);
      ctx.stroke();
      ctx.lineWidth = 7;
      break;
    case 'katana':
      // Slightly curved blade with a round guard and a long grip
      shape(() => {
        ctx.moveTo(-14, 16);
        ctx.quadraticCurveTo(10, -6, 36, -36);
        ctx.quadraticCurveTo(18, -4, -6, 22);
        ctx.closePath();
      });
      shape(() => ctx.ellipse(-12, 20, 10, 6, -0.8, 0, Math.PI * 2));
      line([[-16, 24], [-32, 38]], 8);
      break;
    case 'elephant':
      shape(() => {
        ctx.moveTo(-36, 30);
        ctx.lineTo(-36, -2);
        ctx.quadraticCurveTo(-30, -26, 2, -24);
        ctx.quadraticCurveTo(26, -30, 32, -10);
        ctx.quadraticCurveTo(38, 6, 34, 30);
        ctx.lineTo(26, 30);
        ctx.quadraticCurveTo(26, 12, 22, 6);
        ctx.lineTo(18, 30);
        ctx.lineTo(8, 30);
        ctx.lineTo(8, 14);
        ctx.lineTo(-18, 14);
        ctx.lineTo(-18, 30);
        ctx.closePath();
      });
      shape(() => ctx.ellipse(10, -6, 9, 13, 0.2, 0, Math.PI * 2));
      line([[26, 2], [34, 10]], 4);
      ctx.fillStyle = EDGE;
      ctx.beginPath();
      ctx.arc(22, -14, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'jaguar': {
      // Paw print: pad and four toes
      shape(() => ctx.ellipse(0, 14, 20, 17, 0, 0, Math.PI * 2));
      for (const [x, y] of [[-26, -8], [-10, -26], [10, -26], [26, -8]] as const) shape(() => ctx.ellipse(x, y, 9, 11, x / 60, 0, Math.PI * 2));
      break;
    }
    case 'terrace':
      // Terraced slope: steps with plants
      shape(() => {
        ctx.moveTo(-38, 32);
        ctx.lineTo(-38, 18);
        ctx.lineTo(-18, 18);
        ctx.lineTo(-18, 2);
        ctx.lineTo(2, 2);
        ctx.lineTo(2, -14);
        ctx.lineTo(22, -14);
        ctx.lineTo(22, -30);
        ctx.lineTo(38, -30);
        ctx.lineTo(38, 32);
        ctx.closePath();
      });
      for (const [x, y] of [[-28, 18], [-8, 2], [12, -14], [30, -30]] as const) line([[x, y], [x, y - 10]], 4);
      break;
    case 'longship':
      // Dragon boat: curved hull with a high stem, round shields on the side
      shape(() => {
        ctx.moveTo(-40, -10);
        ctx.quadraticCurveTo(-36, 24, 0, 24);
        ctx.quadraticCurveTo(36, 24, 38, -18);
        ctx.quadraticCurveTo(44, -30, 34, -32);
        ctx.quadraticCurveTo(30, -18, 28, 6);
        ctx.lineTo(-28, 6);
        ctx.closePath();
      });
      for (const x of [-18, -2, 14]) shape(() => ctx.arc(x, 12, 6, 0, Math.PI * 2));
      line([[-4, 6], [-4, -34]], 5);
      break;
    case 'fishboat':
      // Small boat with a triangular sail and a fish hook hanging from the stern
      shape(() => {
        ctx.moveTo(-34, 8);
        ctx.lineTo(34, 8);
        ctx.quadraticCurveTo(28, 28, 0, 28);
        ctx.quadraticCurveTo(-26, 28, -34, 8);
        ctx.closePath();
      });
      shape(() => {
        ctx.moveTo(4, 2);
        ctx.lineTo(4, -38);
        ctx.lineTo(30, 2);
        ctx.closePath();
      });
      line([[-6, 8], [-6, -30]], 4);
      line([[-6, -30], [-34, -18], [-34, -6]], 3);
      line([[-34, -6], [-34, 0], [-28, 0], [-28, -4]], 3);
      break;
    case 'horsebow':
      // Horse's head with a bow in front
      shape(() => {
        ctx.moveTo(-34, 34);
        ctx.lineTo(-30, 2);
        ctx.quadraticCurveTo(-26, -26, -4, -30);
        ctx.lineTo(2, -22);
        ctx.quadraticCurveTo(18, -14, 16, -2);
        ctx.lineTo(6, 0);
        ctx.quadraticCurveTo(-4, -4, -8, 6);
        ctx.lineTo(-2, 34);
        ctx.closePath();
      });
      ctx.beginPath();
      ctx.arc(12, 6, 28, -Math.PI / 2.6, Math.PI / 2.6);
      ctx.lineWidth = 13;
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.strokeStyle = FILL;
      ctx.stroke();
      ctx.strokeStyle = EDGE;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(23, -20);
      ctx.lineTo(23, 32);
      ctx.stroke();
      ctx.lineWidth = 7;
      break;
    case 'bork':
      // Tall felt cap falling backwards with a headband, musket behind it
      line([[-30, 34], [34, -24]], 6);
      shape(() => {
        ctx.moveTo(-22, 22);
        ctx.lineTo(-18, -6);
        ctx.quadraticCurveTo(-30, -30, -10, -38);
        ctx.quadraticCurveTo(6, -36, 10, -10);
        ctx.lineTo(18, 22);
        ctx.closePath();
      });
      shape(() => ctx.rect(-24, 14, 44, 10));
      break;
    case 'lance':
      // Slanted tournament lance with a pennant and a vamplate
      line([[-34, 34], [30, -30]], 7);
      shape(() => {
        ctx.moveTo(16, -16);
        ctx.lineTo(28, -40);
        ctx.lineTo(40, -14);
        ctx.lineTo(28, -22);
        ctx.closePath();
      });
      shape(() => {
        ctx.moveTo(-10, 2);
        ctx.lineTo(4, 16);
        ctx.lineTo(-16, 26);
        ctx.closePath();
      });
      break;
    case 'arquebus':
      // Long gun on a forked rest
      line([[-38, 0], [36, -14]], 8);
      shape(() => {
        ctx.moveTo(-38, 0);
        ctx.lineTo(-30, 14);
        ctx.lineTo(-18, 8);
        ctx.lineTo(-22, -4);
        ctx.closePath();
      });
      line([[14, -10], [14, 34]], 5);
      line([[6, -18], [14, -8], [22, -20]], 4);
      break;
    case 'indiaman':
      // Bulbous hull with a high stern, three masts
      shape(() => {
        ctx.moveTo(-40, -6);
        ctx.lineTo(-24, -6);
        ctx.lineTo(-24, 6);
        ctx.lineTo(40, 6);
        ctx.lineTo(28, 28);
        ctx.lineTo(-30, 28);
        ctx.closePath();
      });
      for (const [x, h] of [[-12, 34], [6, 40], [22, 30]] as const) {
        line([[x, 6], [x, -h]], 4);
        shape(() => ctx.rect(x - 7, -h + 6, 14, 12));
      }
      break;
    case 'cowhide':
      // Tall oval cowhide shield with patches, short broad-bladed stabbing spear across it
      line([[-26, 34], [18, -18]], 6);
      shape(() => {
        ctx.moveTo(30, -34);
        ctx.lineTo(12, -24);
        ctx.lineTo(22, -12);
        ctx.closePath();
      });
      shape(() => ctx.ellipse(-4, 2, 20, 36, 0, 0, Math.PI * 2));
      line([[-4, -34], [-4, 38]], 4);
      ctx.fillStyle = EDGE;
      for (const [x, y, r] of [[-12, -12, 5], [4, 14, 6], [-10, 22, 4]] as const) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = FILL;
      break;
    case 'javelins':
      // Two crossed javelins
      for (const [x0, x1] of [[-30, 26], [30, -26]] as const) {
        line([[x0, 34], [x1, -24]], 6);
        shape(() => {
          const dir = x1 > x0 ? 1 : -1;
          ctx.moveTo(x1 + dir * 10, -38);
          ctx.lineTo(x1 - dir * 6, -26);
          ctx.lineTo(x1 + dir * 6, -18);
          ctx.closePath();
        });
      }
      break;
    case 'brimhat':
      // Wide-brimmed hat over a walking staff
      line([[18, 34], [26, -30]], 6);
      shape(() => ctx.ellipse(-4, 6, 38, 10, 0, 0, Math.PI * 2));
      shape(() => {
        ctx.moveTo(-20, 4);
        ctx.quadraticCurveTo(-22, -24, -4, -26);
        ctx.quadraticCurveTo(14, -24, 12, 4);
        ctx.closePath();
      });
      line([[-20, -2], [12, -2]], 4);
      break;
    case 'lantern':
      // Walking staff with a lantern (missionary)
      line([[-6, 36], [-6, -30]], 7);
      line([[-6, -30], [14, -30], [14, -22]], 5);
      shape(() => ctx.roundRect(4, -20, 20, 26, 5));
      ctx.fillStyle = EDGE;
      ctx.fillRect(10, -12, 8, 10);
      break;
  }
  ctx.restore();
}
