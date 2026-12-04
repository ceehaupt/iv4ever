import type { GameView } from '../protocol';
import type { TurnEvent } from '../sim/city';
import type { CombatEvent } from '../sim/war';
import type { Msg } from '../i18n/msg';

export type NoticeView = Pick<GameView, 'human' | 'players' | 'units' | 'diplomacy'> & { research?: Pick<GameView['research'], 'current'> };
export type MajorKind = 'war' | 'peace' | 'trade' | 'diplomacy' | 'research';
export interface MajorNotice {
  id: number;
  kind: MajorKind;
  message: Msg;
  player?: number;
  proposal?: number;
  /** Discovered technology (kind 'research'). */
  tech?: number;
}
export interface CombatNotice {
  unit: number;
  type: number;
  tile: number;
  enemy: number;
  enemyType: number;
  outcome: 'attacked' | 'won' | 'lost';
  hp?: number;
  revision: number;
}

const majorKinds: Record<string, MajorKind> = {
  'event.warDeclared': 'war', 'event.allyJoinsWar': 'war',
  'event.peace': 'peace', 'event.trade': 'trade',
  'event.alliance': 'diplomacy', 'event.allianceCancelled': 'diplomacy',
  'event.openBorders': 'diplomacy', 'event.demandMet': 'trade',
  'event.researched': 'research',
};

/** Presentation state only: consumes the already filtered human view, never hidden game state. */
export class EventNoticeState {
  major: MajorNotice[] = [];
  small: CombatNotice[] = [];
  private offers = new Set<number>();
  private nextId = 0;

  reset(): void {
    this.major = [];
    this.small = [];
    this.offers.clear();
  }

  update(view: NoticeView, events: TurnEvent[], combats: CombatEvent[]): void {
    const pending = new Set(view.diplomacy.pending.map((p) => p.id));
    this.major = this.major.filter((n) => n.proposal === undefined || pending.has(n.proposal));
    // Keep dismissed offers quiet until they are resolved or expire.
    for (const id of this.offers) if (!pending.has(id)) this.offers.delete(id);
    for (const event of events) {
      const kind = majorKinds[event.msg.key];
      if (event.player !== view.human || !kind) continue;
      const players = Object.values(event.msg.params ?? {}).flatMap((value) =>
        typeof value === 'object' && 'player' in value && value.player !== view.human ? [value.player] : []);
      if (kind === 'research') {
        const tech = (event.msg.params?.tech as { tech?: number } | undefined)?.tech;
        if (tech !== undefined) this.major.push({ id: this.nextId++, kind, message: event.msg, tech });
        continue;
      }
      this.major.push({ id: this.nextId++, kind, message: event.msg, player: players[0] });
    }
    for (const p of view.diplomacy.pending) {
      // An AI's counter-proposal is its answer, shown in the diplomacy window where the player negotiates.
      if (p.answer || this.offers.has(p.id)) continue;
      this.offers.add(p.id);
      this.major.push({ id: this.nextId++, kind: p.deal.peace ? 'peace' : p.deal.give.length || p.deal.get.length ? 'trade' : 'diplomacy', message: p.text, player: p.from, proposal: p.id });
    }
    for (const c of combats) {
      const defending = c.defenderOwner === view.human && c.defender !== null && c.defenderType !== null;
      const id = defending ? c.defender! : c.attacker;
      const existing = this.small.find((n) => n.unit === id);
      // Outgoing attacks only update an existing defensive notice.
      if (!defending && !(c.attackerOwner === view.human && existing)) continue;
      const died = defending ? c.defenderDied : c.attackerDied;
      const won = defending ? c.attackerDied : c.defenderDied;
      const notice: CombatNotice = {
        unit: id, type: defending ? c.defenderType! : c.attackerType, tile: c.tile,
        enemy: defending ? c.attackerOwner : c.defenderOwner,
        enemyType: defending ? c.attackerType : c.defenderType ?? c.attackerType,
        outcome: died ? 'lost' : won ? 'won' : 'attacked',
        hp: view.units.find((u) => u.id === id && u.owner === view.human)?.hp,
        revision: (existing?.revision ?? 0) + 1,
      };
      if (existing) Object.assign(existing, notice);
      else { this.small.push(notice); if (this.small.length > 2) this.small.shift(); }
    }
    for (const notice of this.small) {
      const unit = view.units.find((u) => u.id === notice.unit && u.owner === view.human);
      if (!unit && notice.outcome !== 'lost') {
        notice.outcome = 'lost'; notice.hp = undefined; notice.revision++;
      } else if (unit && notice.hp !== unit.hp) {
        notice.hp = unit.hp; notice.revision++;
      }
    }
  }
}
