/**
 * Standardvorlagen für den Echtbetrieb: Grundkurs und Onboarding-Plan nach den fünf Cs.
 * Die Inhalte sind bewusst als Platzhalter formuliert – Tom ersetzt Texte, Videos
 * und Skool-Links über „Kurse → Lektion bearbeiten“.
 */
import type { DB } from './db/connection.js';
import { addDays } from './lib/time.js';

interface LessonTpl {
  title: string;
  summary: string;
  duration: number;
  materials: string[];
  practice: string | null;
}

export const COURSE_TEMPLATE: { title: string; description: string; modules: { title: string; lessons: LessonTpl[] }[] }[] = [
  {
    title: 'Start als Vertriebspartner',
    description: 'Grundkurs für die ersten Wochen. Inhalte, Videos und Unterlagen werden von der Strukturleitung hinterlegt.',
    modules: [
      {
        title: 'Start & Compliance',
        lessons: [
          { title: 'Zugänge und Werkzeuge einrichten', summary: 'Welche Zugänge du brauchst (CRM, Kalender, Videokonferenz) und wie du sie testest. – Inhalt folgt.', duration: 10, materials: ['Checkliste Zugänge'], practice: 'Alle Zugänge testen und die Checkliste abhaken.' },
          { title: 'Regeln, Zuständigkeiten und Grenzen', summary: 'Was du als Partner übernimmst, wofür die Strukturleitung oder Fachstellen zuständig sind und wo deine Grenzen liegen. – Verbindlicher Inhalt folgt.', duration: 15, materials: ['Übersicht Zuständigkeiten'], practice: null },
        ],
      },
      {
        title: 'Rolle & Qualität',
        lessons: [
          { title: 'Deine Rolle und Qualitätskriterien', summary: 'Woran gute Arbeit im Team erkannt wird: Erreichbarkeit, Dokumentation, verlässliche Follow-ups. – Inhalt folgt.', duration: 12, materials: ['Qualitätskriterien'], practice: null },
          { title: 'Ziele für die ersten 90 Tage', summary: 'Realistische Aktivitätsziele formulieren – ohne Umsatzversprechen. – Inhalt folgt.', duration: 10, materials: ['Vorlage 90-Tage-Plan'], practice: 'Eigene 90-Tage-Ziele formulieren und mit dem Mentor abstimmen.' },
        ],
      },
      {
        title: 'Kundenkommunikation',
        lessons: [
          { title: 'Das Erstgespräch strukturieren', summary: 'Ablauf eines Erstgesprächs: Kennenlernen, Bedarf verstehen, nächsten Schritt vereinbaren. – Inhalt folgt.', duration: 20, materials: ['Gesprächsleitfaden'], practice: 'Ein Übungs-Erstgespräch mit dem Buddy führen und kurz reflektieren.' },
          { title: 'Verlässlich nachfassen', summary: 'Follow-ups planen und im Struktur Cockpit dokumentieren. – Inhalt folgt.', duration: 10, materials: [], practice: 'Drei Follow-ups vollständig im CRM dokumentieren.' },
          { title: 'Umgang mit Fehlern', summary: 'Fehler offen ansprechen, korrigieren und daraus lernen. – Inhalt folgt.', duration: 8, materials: [], practice: null },
        ],
      },
    ],
  },
];

type Area = 'compliance' | 'clarity' | 'culture' | 'connection' | 'checkback';
type Kind = 'lektion' | 'praxis' | 'kontakt';
/** Onboarding-Standardplan. `lesson` verweist auf den Titel einer Lektion aus der Kursvorlage. */
export const ONBOARDING_TEMPLATE: { area: Area; kind: Kind; title: string; day: number; lesson?: string }[] = [
  { area: 'connection', kind: 'kontakt', title: 'Kennenlerngespräch mit dem Mentor', day: 2 },
  { area: 'compliance', kind: 'lektion', title: 'Lektion: Zugänge und Werkzeuge einrichten', day: 3, lesson: 'Zugänge und Werkzeuge einrichten' },
  { area: 'connection', kind: 'kontakt', title: 'Kennenlernen mit dem Buddy', day: 4 },
  { area: 'compliance', kind: 'lektion', title: 'Lektion: Regeln, Zuständigkeiten und Grenzen', day: 5, lesson: 'Regeln, Zuständigkeiten und Grenzen' },
  { area: 'compliance', kind: 'praxis', title: 'Zugänge testen: CRM, Kalender, Videokonferenz', day: 5 },
  { area: 'clarity', kind: 'lektion', title: 'Lektion: Deine Rolle und Qualitätskriterien', day: 7, lesson: 'Deine Rolle und Qualitätskriterien' },
  { area: 'checkback', kind: 'kontakt', title: 'Review nach Woche 1', day: 7 },
  { area: 'connection', kind: 'kontakt', title: 'Erstes Teammeeting besuchen', day: 9 },
  { area: 'clarity', kind: 'lektion', title: 'Lektion: Ziele für die ersten 90 Tage', day: 10, lesson: 'Ziele für die ersten 90 Tage' },
  { area: 'culture', kind: 'lektion', title: 'Lektion: Das Erstgespräch strukturieren', day: 10, lesson: 'Das Erstgespräch strukturieren' },
  { area: 'clarity', kind: 'praxis', title: '90-Tage-Ziele formulieren und mit dem Mentor abstimmen', day: 12 },
  { area: 'culture', kind: 'praxis', title: 'Übungs-Erstgespräch mit dem Buddy führen und reflektieren', day: 14 },
  { area: 'culture', kind: 'lektion', title: 'Lektion: Verlässlich nachfassen', day: 14, lesson: 'Verlässlich nachfassen' },
  { area: 'checkback', kind: 'praxis', title: 'Vereinbarte nächste Schritte aus Review 1 umsetzen', day: 16 },
  { area: 'culture', kind: 'praxis', title: 'Drei Follow-ups vollständig im CRM dokumentieren', day: 18 },
  { area: 'culture', kind: 'lektion', title: 'Lektion: Umgang mit Fehlern', day: 18, lesson: 'Umgang mit Fehlern' },
  { area: 'checkback', kind: 'kontakt', title: 'Review nach Woche 4', day: 28 },
];

/** Legt die Kursvorlage an, falls noch keine Kurse existieren. */
export function ensureCourseTemplate(db: DB) {
  const n = (db.prepare('SELECT COUNT(*) n FROM courses').get() as { n: number }).n;
  if (n > 0) return false;
  db.transaction(() => {
    COURSE_TEMPLATE.forEach((c, ci) => {
      const cid = Number(db.prepare('INSERT INTO courses (title, description, sort_order) VALUES (?,?,?)').run(c.title, c.description, ci + 1).lastInsertRowid);
      c.modules.forEach((m, mi) => {
        const mid = Number(db.prepare('INSERT INTO course_modules (course_id, title, sort_order) VALUES (?,?,?)').run(cid, m.title, mi + 1).lastInsertRowid);
        m.lessons.forEach((l, li) =>
          db
            .prepare('INSERT INTO course_lessons (module_id, title, summary, duration_min, materials, practice_task, sort_order) VALUES (?,?,?,?,?,?,?)')
            .run(mid, l.title, l.summary, l.duration, JSON.stringify(l.materials), l.practice, li + 1),
        );
      });
    });
  })();
  return true;
}

/** Legt einen Onboarding-Plan nach Vorlage an. Lektionen werden über ihren Titel verknüpft (falls vorhanden). */
export function createOnboardingPlan(
  db: DB,
  input: { user_id: number; mentor_id: number | null; buddy_id: number | null; start_date: string; goal: string | null },
) {
  return db.transaction(() => {
    const pid = Number(
      db
        .prepare('INSERT INTO onboarding_plans (user_id, mentor_id, buddy_id, start_date, goal, created_at) VALUES (?,?,?,?,?,?)')
        .run(input.user_id, input.mentor_id, input.buddy_id, input.start_date, input.goal, new Date().toISOString()).lastInsertRowid,
    );
    const lessonId = db.prepare('SELECT id FROM course_lessons WHERE title = ? ORDER BY id LIMIT 1');
    ONBOARDING_TEMPLATE.forEach((it, idx) => {
      const lid = it.lesson ? ((lessonId.get(it.lesson) as { id: number } | undefined)?.id ?? null) : null;
      db.prepare('INSERT INTO onboarding_items (plan_id, area, kind, title, description, due_date, lesson_id, sort_order) VALUES (?,?,?,?,?,?,?,?)').run(
        pid, it.area, it.kind, it.title, lid ? 'Zugehörige Lektion im Kursbereich.' : null, addDays(input.start_date, it.day), lid, idx,
      );
    });
    return pid;
  })();
}
