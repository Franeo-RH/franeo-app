// lib/acces-salarie.ts
// Accès d'un salarié à son espace : création (ou réactivation) du compte, puis e-mail pour choisir son mot de passe.
// Utilisé par la fiche salarié (« Inviter »), par l'ajout d'un salarié (case « Créer un accès ») et à la validation
// d'une demande d'ajout par FRANEO RH.

import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { envoyerActivation, motDePasseProvisoire } from "@/lib/invitation";
import { erreurMotDePasse, hacherMotDePasse } from "@/lib/securite";
import { oublierSessions } from "@/lib/session";
import { erreurIdentifiant } from "@/lib/adresse-compte";

export type ResultatAcces =
  | { ok: true; email: string; mailEnvoye: boolean; lien: string | null }
  | { ok: false; erreur: string; statut: number };

export async function creerAccesSalarie(salarieId: string, request: NextRequest | null, relance = false): Promise<ResultatAcces> {
  const salarie = await prisma.salarie.findUnique({ where: { id: salarieId }, include: { entreprise: { select: { nom: true, demo: true, permissions: true } }, compte: true } });
  if (!salarie) return { ok: false, erreur: "Salarié introuvable", statut: 404 };
  if (salarie.entreprise.demo) return { ok: false, erreur: "L'espace salarié n'est pas disponible dans la démo.", statut: 403 };
  if (!salarie.entreprise.permissions.includes("espace-salaries")) return { ok: false, erreur: "L'espace salarié n'est pas activé pour cette entreprise.", statut: 403 };
  const email = (salarie.compte?.email || salarie.email || "").trim().toLowerCase();
  if (!email) return { ok: false, erreur: "Renseignez d'abord l'e-mail du salarié dans sa fiche.", statut: 400 };
  if (!email.includes("@")) return { ok: false, erreur: "Ce salarié se connecte avec un identifiant, sans e-mail : redonnez-lui un mot de passe provisoire.", statut: 400 };
  if (salarie.dateFin && new Date(salarie.dateFin) < new Date()) return { ok: false, erreur: "Ce salarié a quitté l'entreprise.", statut: 400 };

  if (salarie.compte) {
    await prisma.utilisateur.update({ where: { id: salarie.compte.id }, data: { actif: true } });
  } else {
    const existant = await prisma.utilisateur.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (existant) return { ok: false, erreur: "Cet e-mail est déjà utilisé par un autre compte Franeo.", statut: 409 };
    await prisma.utilisateur.create({
      data: { email, prenom: salarie.prenom, role: "SALARIE", entrepriseId: salarie.entrepriseId, salarieId: salarie.id, motDePasse: await motDePasseProvisoire() },
    });
  }
  const r = await envoyerActivation(request, { email, prenom: salarie.prenom, entreprise: salarie.entreprise.nom, salarie: true, relance });
  return { ok: true, email, ...r };
}

/**
 * Accès avec un identifiant et un mot de passe provisoire choisis par l'employeur (ou FRANEO).
 * Le salarié doit choisir son propre mot de passe à la première connexion, et ajouter un e-mail de récupération
 * s'il se connecte avec un identifiant sans e-mail. Sert aussi à redonner un mot de passe provisoire.
 */
export async function creerAccesProvisoire(salarieId: string, o: { identifiant: string; motDePasse?: string; hache?: string }): Promise<ResultatAcces> {
  const salarie = await prisma.salarie.findUnique({ where: { id: salarieId }, include: { entreprise: { select: { demo: true, permissions: true } }, compte: true } });
  if (!salarie) return { ok: false, erreur: "Salarié introuvable", statut: 404 };
  if (salarie.entreprise.demo) return { ok: false, erreur: "L'espace salarié n'est pas disponible dans la démo.", statut: 403 };
  if (!salarie.entreprise.permissions.includes("espace-salaries")) return { ok: false, erreur: "L'espace salarié n'est pas activé pour cette entreprise.", statut: 403 };
  if (salarie.dateFin && new Date(salarie.dateFin) < new Date()) return { ok: false, erreur: "Ce salarié a quitté l'entreprise.", statut: 400 };
  const identifiant = o.identifiant.trim().toLowerCase().slice(0, 200);
  const errId = erreurIdentifiant(identifiant);
  if (errId) return { ok: false, erreur: errId, statut: 400 };
  if (!o.hache) {
    const errMdp = erreurMotDePasse(o.motDePasse);
    if (errMdp) return { ok: false, erreur: `Mot de passe provisoire : ${errMdp}`, statut: 400 };
  }
  const pris = await prisma.utilisateur.findFirst({ where: { email: { equals: identifiant, mode: "insensitive" }, ...(salarie.compte ? { id: { not: salarie.compte.id } } : {}) }, select: { id: true } });
  if (pris) return { ok: false, erreur: "Cet identifiant est déjà utilisé par un autre compte Franeo : choisissez-en un autre.", statut: 409 };
  const data = { email: identifiant, motDePasse: o.hache ?? (await hacherMotDePasse(o.motDePasse!)), doitChangerMdp: true, actif: true };
  if (salarie.compte) {
    await prisma.utilisateur.update({ where: { id: salarie.compte.id }, data });
    oublierSessions(salarie.compte.id);
  } else {
    await prisma.utilisateur.create({ data: { ...data, prenom: salarie.prenom, role: "SALARIE", entrepriseId: salarie.entrepriseId, salarieId: salarie.id } });
  }
  return { ok: true, email: identifiant, mailEnvoye: false, lien: null };
}

/** Accès provisoire demandé à la création d'un salarié : { identifiant, motDePasse } lu dans le formulaire */
export function lireAccesProvisoire(v: unknown): { identifiant: string; motDePasse: string } | null {
  const o = v as { identifiant?: unknown; motDePasse?: unknown } | null;
  return o && typeof o.identifiant === "string" && typeof o.motDePasse === "string" && o.identifiant.trim() ? { identifiant: o.identifiant, motDePasse: o.motDePasse } : null;
}
