// lib/adresse-compte.ts
// Un compte salarié peut se connecter avec un identifiant simple (ex. « jdupont ») au lieu d'un e-mail.
// Son adresse pour le mot de passe oublié et le code de connexion est alors son e-mail de récupération.

export const estEmail = (v: string | null | undefined) => !!v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/** Adresse où envoyer un code ou un lien de mot de passe : l'e-mail de connexion, sinon l'e-mail de récupération */
export function adresseCompte(u: { email: string; emailRecuperation?: string | null }): string | null {
  if (estEmail(u.email)) return u.email;
  return estEmail(u.emailRecuperation) ? u.emailRecuperation! : null;
}

/** Identifiant de connexion accepté : un e-mail, ou 3 à 40 caractères (lettres, chiffres, point, tiret, tiret bas) */
export function erreurIdentifiant(v: string): string | null {
  if (estEmail(v)) return null;
  if (/^[a-z0-9._-]{3,40}$/.test(v)) return null;
  return "Identifiant invalide : un e-mail, ou 3 à 40 caractères parmi lettres minuscules, chiffres, point, tiret et tiret bas (ex. jdupont).";
}
