import { blockyUnitFigure } from './blockyUnitFigures';
import type { Figure } from './figures3d';
import { unitFigure } from './unitFigures';
import { DEFAULT_FIGURE_STYLE, type FigureStyle } from './unitFigureStyle';

/** Storage-compatible classic figures, newly detailed figures, or the original symbol badges. */
export type UnitStyle = 'badge' | 'lowpoly' | 'detailed';
export function appearanceFigure(key: string, appearance: UnitStyle, culture: FigureStyle = DEFAULT_FIGURE_STYLE): Figure {
  return appearance === 'lowpoly' ? blockyUnitFigure(key) : unitFigure(key, culture);
}
