import type { DB } from '../db/connection.js';

/** Allgemeines Änderungsprotokoll (wer hat wann was geändert). */
export function audit(db: DB, userId: number | null, entity: string, entityId: number | null, action: string, details?: unknown) {
  db.prepare('INSERT INTO audit_log (user_id, entity, entity_id, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    userId,
    entity,
    entityId,
    action,
    details === undefined ? null : JSON.stringify(details),
    new Date().toISOString(),
  );
}
