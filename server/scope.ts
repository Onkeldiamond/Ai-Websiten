/**
 * Serverseitige Sichtbarkeitsregeln – zentral an einer Stelle.
 *
 *  Administrator    : alles
 *  Teamleiter       : Datensätze der Teams, die er leitet, plus eigene
 *  Vertriebspartner : nur Datensätze, für die er selbst verantwortlich ist
 *
 * Jede Abfrage auf Kontakte, Verkaufschancen, Termine und Aufgaben hängt
 * diesen Filter an. Nicht sichtbare Datensätze werden wie nicht vorhandene
 * behandelt (HTTP 404), damit ihre Existenz nicht verraten wird.
 */
import type { SessionUser } from './auth.js';
import type { DB } from './db/connection.js';
import { forbidden } from './lib/http.js';

export interface SqlPart {
  sql: string;
  params: unknown[];
}

export function scopeSql(user: SessionUser, ownerCol: string, teamCol: string): SqlPart {
  if (user.role === 'admin') return { sql: '1=1', params: [] };
  if (user.role === 'teamleiter' && user.ledTeamIds.length) {
    const ph = user.ledTeamIds.map(() => '?').join(',');
    return { sql: `(${teamCol} IN (${ph}) OR ${ownerCol} = ?)`, params: [...user.ledTeamIds, user.id] };
  }
  return { sql: `${ownerCol} = ?`, params: [user.id] };
}

/** Personen, die diese Person sehen und als verantwortlich auswählen darf. */
export function visibleUserIds(db: DB, user: SessionUser): number[] | 'all' {
  if (user.role === 'admin') return 'all';
  if (user.role === 'teamleiter' && user.ledTeamIds.length) {
    const ph = user.ledTeamIds.map(() => '?').join(',');
    const ids = (
      db.prepare(`SELECT id FROM users WHERE team_id IN (${ph})`).all(...user.ledTeamIds) as { id: number }[]
    ).map((r) => r.id);
    return Array.from(new Set([user.id, ...ids]));
  }
  return [user.id];
}

export function visibleTeamIds(_db: DB, user: SessionUser): number[] | 'all' {
  if (user.role === 'admin') return 'all';
  const ids = new Set<number>(user.ledTeamIds);
  if (user.team_id) ids.add(user.team_id);
  return [...ids];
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

  const users = visibleUserIds(db, user);
  if (users !== 'all' && !users.includes(owner))
    throw forbidden('Sie dürfen Datensätze nur Personen aus Ihrem Bereich zuordnen.');

  const team = teamId === undefined ? ownerRow.team_id : teamId;
  if (team !== null) {
    if (!db.prepare('SELECT 1 FROM teams WHERE id = ?').get(team)) throw forbidden('Das gewählte Team existiert nicht.');
    const teams = visibleTeamIds(db, user);
    if (teams !== 'all' && !teams.includes(team))
      throw forbidden('Sie dürfen Datensätze nur Teams aus Ihrem Bereich zuordnen.');
  }
  if (user.role === 'partner' && team !== user.team_id)
    throw forbidden('Vertriebspartner ordnen Datensätze ihrem eigenen Team zu.');
  return { ownerId: owner, teamId: team };
}
