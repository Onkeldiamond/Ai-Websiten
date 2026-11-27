/**
 * Normalisierung für die Dublettenerkennung.
 * Bewusst konservativ: keine Gmail-Punkt- oder Plus-Regeln,
 * damit keine unterschiedlichen Personen als gleich erkannt werden.
 */
export function normalizeEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const e = email.trim().toLowerCase();
  return e.length ? e : null;
}

/** Telefon: nur Ziffern; führende 0 → 49, 0049 → 49. Nur als schwacher Hinweis genutzt. */
export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let p = phone.trim();
  const plus = p.startsWith('+');
  p = p.replace(/\D/g, '');
  if (!p) return null;
  if (!plus) {
    if (p.startsWith('00')) p = p.slice(2);
    else if (p.startsWith('0')) p = '49' + p.slice(1);
  }
  return p.length >= 6 ? p : null;
}
