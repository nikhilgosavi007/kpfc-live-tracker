export type Stage = 'league' | 'sf1' | 'sf2' | 'final'
export type Status = 'scheduled' | 'live' | 'ended' | 'confirmed'

export interface Player { id: number; name: string; isCaptain: boolean; added: boolean }
export interface Team { id: number; code: string; name: string; captain: string; jersey: string; color: string; players: Player[] }
export interface Slot { ref: string; label: string; teamId?: number; hintId?: number }
export interface Clock {
  phase: 'pre' | 'running' | 'paused' | 'break' | 'finished'
  period: number; periods: number; periodMs: number; accumulatedMs: number
  runningSince?: string; extraMs: number[]; breakEndsAt?: string; kickedOffAt?: string; finishedAt?: string
}
export type GoalType = 'open_play' | 'corner' | 'penalty' | 'own_goal'
export type CardReason = 'rough' | 'dissent' | 'unsporting' | 'violence' | 'abuse'
export interface MatchEvent {
  id: string; kind: 'goal' | 'card'; teamId: number; playerId?: number; assistId?: number
  goalType?: GoalType; cardColor?: 'yellow' | 'red'; cardReason?: CardReason; minute: string
}
export interface Match {
  id: number; number: number; stage: Stage; round?: number; status: Status
  home: Slot; away: Slot; homeEnd: string; awayEnd: string
  scheduledStart: string; scheduledEnd: string
  homeScore: number; awayScore: number; shootout?: { home: number; away: number }
  winnerId?: number; needsShootout: boolean; clock: Clock; events: MatchEvent[]
  sentOff: number[]; suspended: number[]
}
export interface Row {
  teamId: number; position: number; played: number; won: number; drawn: number; lost: number
  gf: number; ga: number; gd: number; points: number; form: ('W' | 'D' | 'L')[]; live: boolean; tieUnresolved: boolean
}
export interface PlayerStat { playerId: number; teamId: number; goals: number; assists: number; ownGoals: number; yellow: number; red: number }
export interface TeamStat { teamId: number; played: number; gf: number; ga: number; cleanSheets: number; yellow: number; red: number; fairPlay: number }
export interface Snapshot {
  serverNow: string
  tournament: { slug: string; name: string; date: string; venue: string; timezone: string }
  teams: Team[]; matches: Match[]; standings: Row[]; rounds: Row[][]; leagueComplete: boolean
  playerStats: PlayerStat[]; teamStats: TeamStat[]
  /** server clock minus this device's clock, added on arrival */
  offset: number
}
