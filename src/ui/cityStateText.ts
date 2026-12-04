import { t } from '../i18n';
import { CITY_STATE_BONUS, type CityStateBonus, type CityStateKind } from '../sim/rules/cityStates';

/** Name of a city-state kind ("Seafaring city-state"). */
export function cityStateKindName(kind: CityStateKind): string {
  return t(`cityState.kind.${kind}`);
}

/** What a bonus brings, in words. */
export function bonusText(b: CityStateBonus): string {
  const parts: string[] = [];
  if (b.food) parts.push(b.allyFoodOthers ? t('cityState.bonus.foodAll', { n: b.food, m: b.allyFoodOthers }) : t('cityState.bonus.food', { n: b.food }));
  if (b.culture) parts.push(t('cityState.bonus.culture', { n: b.culture }));
  if (b.gold) parts.push(t('cityState.bonus.gold', { n: b.gold }));
  if (b.unitEvery) parts.push(t('cityState.bonus.unit', { n: b.unitEvery }));
  return parts.join(', ');
}

export function friendBonus(kind: CityStateKind): string {
  return bonusText(CITY_STATE_BONUS[kind].friend);
}

export function allyBonus(kind: CityStateKind): string {
  return bonusText(CITY_STATE_BONUS[kind].ally);
}
