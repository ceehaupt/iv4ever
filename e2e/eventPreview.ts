import '../src/style.css';
import { setLang, type Lang } from '../src/i18n';
import { setMsgContext } from '../src/i18n/say';
import { leaderOf } from '../src/sim/rules/leaders';
import { leaderBio, leaderImageUrl } from '../src/ui/leaderBios';
import { EventNotifications } from '../src/ui/eventNotifications';
import type { NoticeView } from '../src/ui/eventNoticeState';
import type { CombatEvent } from '../src/sim/war';
import type { TurnEvent } from '../src/sim/city';

export function setup(language: Lang): void {
  setLang(language, false);
  const players = [
    { id: 0, name: 'Ada', human: true, alive: true, slot: 0, user: 'Ada' },
    { id: 1, name: 'Babbage', human: true, alive: true, slot: 1, user: 'Babbage' },
  ];
  const v: NoticeView = { human: 0, players, units: [1, 2, 3].map((id) => ({ id, owner: 0, hp: 70 })) as NoticeView['units'], diplomacy: { civs: [], pending: [] } };
  const calls: unknown[] = [];
  let canRespond = true;
  setMsgContext({ viewer: 0, player: (id) => players[id] });
  const ui = new EventNotifications({
    canShow: () => !document.querySelector('.overlay:not([hidden]), #eventlog[open]'),
    canRespond: () => canRespond,
    onRespond: (id, accept) => calls.push({ id, accept }),
    onLocate: (tile) => calls.push({ tile }),
    faceOf: (id) => {
      const leader = leaderOf(players[id]);
      const url = leader && leaderImageUrl(leader.name);
      const credit = leader && leaderBio(leader.name)?.image;
      return url && credit ? { url, credit: `${credit.artist} · ${credit.license}` } : undefined;
    },
  });
  const combat = (defender = 1, over: Partial<CombatEvent> = {}): CombatEvent => ({ attacker: 10, attackerOwner: 1, attackerType: 1, defender, defenderOwner: 0, defenderType: 1, from: 4, tile: 5, ranged: false, dmgAtt: 20, dmgDef: 30, attackerDied: false, defenderDied: false, ...over });
  const event = (key: string): TurnEvent => ({ player: 0, tile: -1, msg: { key, params: { a: { player: 1 }, b: { player: 0 } } } });
  Object.assign(window, { preview: { ui, v, calls, combat, event, setRespond: (enabled: boolean) => { canRespond = enabled; ui.update(v, [], []); } } });
  ui.update(v, [], []);
}
