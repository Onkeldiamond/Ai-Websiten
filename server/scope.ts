/**
 * Serverseitige Sichtbarkeitsregeln – zentral an einer Stelle.
 *
 * Quelle der Wahrheit ist die Vertriebsstruktur über die zuständige
 * Führungsperson (users.manager_id), nicht die Karrierestufe.
 *
 *  Administrator    : alles
 *  Teamleiter       : eigene Datensätze + gesamte Unterstruktur (rekursiv)
 *  Vertriebspartner : nur Datensätze, für die er selbst verantwortlich ist
 *
 * Jede Abfrage auf Kontakte, Verkaufschancen, Termine, Aufgaben und Aktivitäten
 * hängt diesen Filter an. Nicht sichtbare Datensätze werden wie nicht vorhandene
 * behandelt (HTTP 404), damit ihre Existenz nicht verraten wird.
 */
import { downlineOf, type SessionUser } from './auth.js';
import type { DB } from './db/connection.js';
import { forbidden } from './lib/http.js';

export interface SqlPart {
  sql: string;
  params: unknown[];
}

/** Personen, deren Datensätze diese Person sehen darf ('all' = Administrator). */
export function visibleUserIdsOf(user: SessionUser): number[] | 'all' {
  if (user.role === 'admin') return 'all';
  if (user.role === 'teamleiter') return [user.id, ...user.downlineIds];
  return [user.id];
}

export function scopeSql(user: SessionUser, ownerCol: string, _teamCol?: string): SqlPart {
  const ids = visibleUserIdsOf(user);
  if (ids === 'all') return { sql: '1=1', params: [] };
  return { sql: `${ownerCol} IN (${ids.map(() => '?').join(',')})`, params: ids };
}

export function canSeeUser(user: SessionUser, userId: number) {
  const ids = visibleUserIdsOf(user);
  return ids === 'all' || ids.includes(userId);
}

/** Personen, die diese Person sehen und als verantwortlich auswählen darf. */
export function visibleUserIds(_db: DB, user: SessionUser): number[] | 'all' {
  return visibleUserIdsOf(user);
}

/** Teams (Beschriftung), deren Leitung im eigenen Bereich liegt, plus das eigene Team. */
export function visibleTeamIds(db: DB, user: SessionUser): number[] | 'all' {
  if (user.role === 'admin') return 'all';
  const ids = new Set<number>();
  if (user.team_id) ids.add(user.team_id);
  const people = visibleUserIdsOf(user) as number[];
  for (const t of db.prepare(`SELECT id FROM teams WHERE leader_id IN (${people.map(() => '?').join(',')})`).all(...people) as { id: number }[])
    ids.add(t.id);
  return [...ids];
}

export type PersonScope = 'own' | 'team' | 'structure';

/**
 * Personenkreis für Auswertungen relativ zu einer Person:
 *  own       – nur die Person
 *  team      – Person + direkt zugeordnete Partner
 *  structure – Person + gesamte Unterstruktur
 */
export function personScopeIds(db: DB, personId: number, scope: PersonScope): number[] {
  if (scope === 'own') return [personId];
  if (scope === 'team')
    return [personId, ...(db.prepare('SELECT id FROM users WHERE manager_id = ?').all(personId) as { id: number }[]).map((r) => r.id)];
  return [personId, ...downlineOf(db, personId)];
}

/**
 * Prüft, ob eine Person einen Datensatz einer Betreuungsperson und einem Team
 * zuordnen darf. Ohne Teamangabe wird das Team der Betreuungsperson verwendet.
 */
export function resolveAssignment(
  db: DB,
  user: SessionUser,
  ownerId: number | undefined | null,
  teamId: number | undefined | null,
): { ownerId: number; teamId: number | null } {
  const owner = ownerId ?? user.id;
  const ownerRow = db.prepare('SELECT id, team_id, active FROM users WHERE id = ?').get(owner) as
    | { id: number; team_id: number | null; active: number }
    | undefined;
  if (!ownerRow || !ownerRow.active) throw forbidden('Die gewählte verantwortliche Person ist nicht verfügbar.');
  if (!canSeeUser(user, owner)) throw forbidden('Sie dürfen Datensätze nur Personen aus Ihrem Bereich zuordnen.');

  const team = teamId === undefined ? ownerRow.team_id : teamId;
  if (team !== null) {
    if (!db.prepare('SELECT 1 FROM teams WHERE id = ?').get(team)) throw forbidden('Das gewählte Team existiert nicht.');
    const teams = visibleTeamIds(db, user);
    if (teams !== 'all' && !teams.includes(team) && team !== ownerRow.team_id)
      throw forbidden('Sie dürfen Datensätze nur Teams aus Ihrem Bereich zuordnen.');
  }
  if (user.role === 'partner' && team !== user.team_id)
    throw forbidden('Vertriebspartner ordnen Datensätze ihrem eigenen Team zu.');
  return { ownerId: owner, teamId: team };
}
