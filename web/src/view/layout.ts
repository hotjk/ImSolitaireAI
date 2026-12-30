export const DESIGN_W = 1280;
export const DESIGN_H = 720;

export interface Vec2 {
  x: number;
  y: number;
}

export interface BoardLayout {
  cardW: number;
  cardH: number;
  stock: Vec2;
  waste: Vec2;
  foundations: Vec2[];
  tableaus: Vec2[];
}

export function computeBoardLayout(viewW = DESIGN_W): BoardLayout {
  const margin = 28;
  const gap = 14;
  const cardW = Math.min(114, (viewW - margin * 2 - gap * 6) / 7);
  const cardH = cardW * 156 / 128;
  const totalW = cardW * 7 + gap * 6;
  const left = (viewW - totalW) * 0.5;
  const top = 72;
  const foundations: Vec2[] = [];
  for (let i = 0; i < 4; i += 1) {
    foundations.push({ x: left + (cardW + gap) * (3 + i), y: top });
  }
  const tableaus: Vec2[] = [];
  const tableauTop = top + cardH + 28;
  for (let i = 0; i < 7; i += 1) {
    tableaus.push({ x: left + (cardW + gap) * i, y: tableauTop });
  }
  return {
    cardW,
    cardH,
    stock: { x: left, y: top },
    waste: { x: left + cardW + gap, y: top },
    foundations,
    tableaus,
  };
}

export function hitRect(px: number, py: number, origin: Vec2, w: number, h: number): boolean {
  return px >= origin.x && py >= origin.y && px <= origin.x + w && py <= origin.y + h;
}
