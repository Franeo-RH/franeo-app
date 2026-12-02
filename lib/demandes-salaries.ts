// lib/demandes-salaries.ts
// Clients « paie » : ajout, modification et suppression de salariés passent par une demande
// que l'administrateur valide (la modification est alors appliquée) ou refuse.

import { prisma } from "@/lib/prisma";
import { lireRappel } from "@/lib/rappels";
import { matriculeDejaPris, nettoyerMatricule } from "@/lib/matricule";
import { notifierAdmin } from "@/lib/notifications";
import { supprimerSalarieComplet } from "@/lib/rgpd";
import { libelleMotif, PREAVIS } from "@/lib/sorties";
import { creerAccesProvisoire, creerAccesSalarie } from "@/lib/acces-salarie";

export type TypeDemande = "AJOUT" | "MODIFICATION" | "SUPPRESSION" | "SORTIE";

export const LIBELLES_TYPE: Record<string, string> = {
  AJOUT: "Ajout de salarié",
  MODIFICATION: "Modification",
  SUPPRESSION: "Suppression",
  SORTIE: "Sortie de salarié",
};

const nombre = (v: unknown) => (v === undefined || v === null || v === "" ? null : parseFloat(String(v)));
const date = (v: unknown) => (v ? new Date(String(v)) : null);
const texte = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Champs d'une fiche salarié, tels qu'enregistrés en base (même règle que les formulaires) */
export function champsSalarie(d: Record<string, unknown>) {
  return {
    nom: String(d.nom ?? "").trim(),
    prenom: String(d.prenom ?? "").trim(),
    email: texte(d.email),
    telephone: texte(d.telephone),
    dateNaissance: date(d.dateNaissance),
    lieuNaissance: texte(d.lieuNaissance),
    nationalite: texte(d.nationalite),
    numeroSecuriteSociale: texte(d.numeroSecuriteSociale),
    rue: texte(d.rue),
    codePostal: texte(d.codePostal),
    ville: texte(d.ville),
    pays: texte(d.pays),
    poste: String(d.poste ?? "").trim(),
    typeContrat: texte(d.typeContrat),
    dateDebut: date(d.dateDebut),
    dateFin: date(d.dateFin),
    heuresHebdomadaires: nombre(d.heuresHebdomadaires),
    manager: texte(d.manager),
    etablissement: texte(d.etablissement),
    service: texte(d.service),
    conventionCollective: texte(d.conventionCollective),
    categorie: texte(d.categorie),
    coefficient: texte(d.coefficient),
    position: texte(d.position),
    iban: texte(d.iban),
    roleRH: ["SALARIE", "MANAGER", "DIRIGEANT"].includes(String(d.roleRH)) ? String(d.roleRH) : "SALARIE",
    managerId: texte(d.managerId),
    salaireMensuel: nombre(d.salaireMensuel),
    salaireAnnuel: nombre(d.salaireAnnuel),
    primes: nombre(d.primes),
    avantages: texte(d.avantages),
  };
}

const fr = (d: unknown) => (d ? new Date(String(d)).toLocaleDateString("fr-FR") : "");

/** Résumé lisible d'une demande (affiché au client, à l'admin et dans le mail) */
async function resumer(type: TypeDemande, donnees: Record<string, unknown>, salarieId?: string | null) {
  if (type === "AJOUT") {
    const s = champsSalarie(donnees);
    return `${s.prenom} ${s.nom} — ${s.poste}${s.typeContrat ? `, ${s.typeContrat}` : ""}${s.dateDebut ? `, entrée le ${fr(s.dateDebut)}` : ""}${s.salaireMensuel ? `, ${s.salaireMensuel} € brut/mois` : ""}${donnees.creerAcces === true ? ((donnees.accesProvisoire as { identifiant?: string } | undefined)?.identifiant ? ` · accès à l'espace salarié (identifiant ${(donnees.accesProvisoire as { identifiant: string }).identifiant}, mot de passe provisoire)` : " · accès à l'espace salarié envoyé par e-mail à la validation") : ""}`;
  }
  const avant = salarieId ? await prisma.salarie.findUnique({ where: { id: salarieId } }) : null;
  const nom = avant ? `${avant.prenom} ${avant.nom}` : "salarié";
  if (type === "SUPPRESSION") return `Supprimer ${nom}`;
  if (type === "SORTIE") {
    return [
      `Sortie de ${nom} : ${libelleMotif(donnees.motif)}`,
      `fin de contrat le ${fr(donnees.dateFin)}`,
      donnees.dernierJour ? `dernier jour travaillé le ${fr(donnees.dernierJour)}` : "",
      donnees.preavis ? PREAVIS[String(donnees.preavis)] ?? "" : "",
    ].filter(Boolean).join(", ");
  }

  // Modification : on liste ce qui change
  if (!avant) return `Modifier ${nom}`;
  if (donnees.partiel) {
    const lib: Record<string, string> = { poste: "poste", salaireMensuel: "salaire mensuel", salaireAnnuel: "salaire annuel", coefficient: "coefficient", iban: "RIB (IBAN)" };
    const ch = Object.keys(lib)
      .filter((k) => k in donnees)
      .map((k) => `${lib[k]} : ${(avant as Record<string, unknown>)[k] ?? "—"} → ${donnees[k] ?? "—"}`);
    return `Modifier ${nom} : ${ch.join(" ; ") || "aucun changement détecté"}`;
  }
  const apres = champsSalarie(donnees);
  const changements: string[] = [];
  const libelles: Record<string, string> = {
    nom: "nom", prenom: "prénom", poste: "poste", typeContrat: "contrat", dateDebut: "date d'entrée", dateFin: "date de sortie",
    salaireMensuel: "salaire mensuel", salaireAnnuel: "salaire annuel", heuresHebdomadaires: "heures hebdo", primes: "primes",
    email: "email", telephone: "téléphone", rue: "adresse", ville: "ville", manager: "manager", categorie: "catégorie", coefficient: "coefficient",
  };
  for (const [cle, label] of Object.entries(libelles)) {
    const a = (avant as Record<string, unknown>)[cle];
    const b = (apres as Record<string, unknown>)[cle];
    const va = a instanceof Date ? fr(a) : a ?? "";
    const vb = b instanceof Date ? fr(b) : b ?? "";
    if (String(va) !== String(vb)) changements.push(`${label} : ${va || "—"} → ${vb || "—"}`);
  }
  if (donnees.matricule !== undefined && nettoyerMatricule(donnees.matricule) !== avant.matricule) {
    changements.push(`matricule : ${avant.matricule || "—"} → ${nettoyerMatricule(donnees.matricule) || "—"}`);
  }
  return `Modifier ${nom} : ${changements.length > 0 ? changements.join(" ; ") : "aucun changement détecté"}`;
}

/** Enregistre une demande et prévient l'administrateur par mail */
export async function creerDemande(options: {
  entrepriseId: string;
  type: TypeDemande;
  donnees?: Record<string, unknown>;
  salarieId?: string | null;
  auteur?: string;
}) {
  const donnees = options.donnees || {};
  const resume = await resumer(options.type, donnees, options.salarieId);
  const demande = await prisma.demandeSalarie.create({
    data: {
      entrepriseId: options.entrepriseId,
      type: options.type,
      resume,
      donnees: donnees as object,
      salarieId: options.salarieId || null,
      auteur: options.auteur || null,
    },
    include: { entreprise: { select: { nom: true } } },
  });

  await notifierAdmin({
    sujet: `${LIBELLES_TYPE[options.type]} à valider — ${demande.entreprise.nom}`,
    titre: `${LIBELLES_TYPE[options.type]} à valider`,
    lignes: [`Entreprise : ${demande.entreprise.nom}`, ...(options.auteur ? [`Demandé par : ${options.auteur}`] : []), resume],
    lien: "/admin/salaries/demandes",
    entrepriseId: options.entrepriseId,
  });

  return demande;
}

/** Applique une demande validée. Renvoie un message d'erreur si impossible. */
export async function appliquerDemande(demandeId: string): Promise<{ erreur?: string; avertissement?: string }> {
  const d = await prisma.demandeSalarie.findUnique({ where: { id: demandeId } });
  if (!d) return { erreur: "Demande introuvable." };
  if (d.statut !== "EN_ATTENTE") return { erreur: "Cette demande a déjà été traitée." };
  const donnees = (d.donnees || {}) as Record<string, unknown>;

  if (d.type === "AJOUT") {
    const champs = champsSalarie(donnees);
    if (!champs.nom || !champs.prenom || !champs.poste) return { erreur: "Nom, prénom et poste sont obligatoires." };
    const matricule = nettoyerMatricule(donnees.matricule);
    if (matricule && (await matriculeDejaPris(d.entrepriseId, matricule))) {
      return { erreur: `Le matricule « ${matricule} » est déjà attribué. Modifiez-le avant de valider.` };
    }
    const rappels = [];
    if (Array.isArray(donnees.rappels)) {
      for (const r of donnees.rappels) {
        const lu = lireRappel(r);
        if (lu.valeur) rappels.push(lu.valeur);
      }
    }
    const cree = await prisma.salarie.create({
      data: { ...champs, matricule, entrepriseId: d.entrepriseId, statut: "Actif", rappels: rappels.length ? { create: rappels } : undefined },
    });
    await prisma.demandeSalarie.update({ where: { id: d.id }, data: { statut: "VALIDEE", traiteAt: new Date(), salarieId: cree.id } });
    // Le client avait coché « Créer un accès » : le salarié reçoit son invitation dès la validation
    if (donnees.creerAcces === true) {
      try {
        const ap = donnees.accesProvisoire as { identifiant?: string; hache?: string } | undefined;
        const r = ap?.identifiant && ap.hache
          ? await creerAccesProvisoire(cree.id, { identifiant: ap.identifiant, hache: ap.hache })
          : await creerAccesSalarie(cree.id, null);
        if (!r.ok) return { avertissement: `Salarié créé, mais l'accès n'a pas pu être ouvert : ${r.erreur}` };
        if (!ap?.hache && !r.mailEnvoye) return { avertissement: "Salarié créé, mais l'e-mail d'invitation n'a pas pu partir : renvoyez-le depuis sa fiche." };
      } catch (e) {
        console.error("Accès salarié :", e);
        return { avertissement: "Salarié créé, mais l'accès n'a pas pu être ouvert : réessayez depuis sa fiche." };
      }
    }
    return {};
  }

  if (!d.salarieId) return { erreur: "Salarié non précisé." };
  const salarie = await prisma.salarie.findFirst({ where: { id: d.salarieId, entrepriseId: d.entrepriseId } });
  if (!salarie) return { erreur: "Ce salarié n'existe plus." };

  if (d.type === "MODIFICATION" && donnees.partiel) {
    // Demande limitée au poste et au salaire : on n'applique que ces champs
    const maj: Record<string, unknown> = {};
    if ("poste" in donnees) {
      const poste = String(donnees.poste ?? "").trim();
      if (!poste) return { erreur: "Le poste est obligatoire." };
      maj.poste = poste;
    }
    for (const k of ["salaireMensuel", "salaireAnnuel"]) {
      if (k in donnees) {
        const v = donnees[k] === null || donnees[k] === "" ? null : Number(donnees[k]);
        maj[k] = v === null || Number.isFinite(v) ? v : null;
      }
    }
    for (const k of ["coefficient", "iban"]) {
      if (k in donnees) maj[k] = donnees[k] === null || donnees[k] === "" ? null : String(donnees[k]).trim();
    }
    await prisma.salarie.update({ where: { id: salarie.id }, data: maj });
  } else if (d.type === "MODIFICATION") {
    const champs = champsSalarie(donnees);
    if (!champs.nom || !champs.prenom || !champs.poste) return { erreur: "Nom, prénom et poste sont obligatoires." };
    const modifierMatricule = donnees.matricule !== undefined;
    const matricule = nettoyerMatricule(donnees.matricule);
    if (modifierMatricule && matricule && (await matriculeDejaPris(d.entrepriseId, matricule, salarie.id))) {
      return { erreur: `Le matricule « ${matricule} » est déjà attribué.` };
    }
    await prisma.salarie.update({ where: { id: salarie.id }, data: { ...champs, ...(modifierMatricule ? { matricule } : {}) } });
  } else if (d.type === "SUPPRESSION") {
    await supprimerSalarieComplet(salarie.id);
  } else if (d.type === "SORTIE") {
    const fin = date(donnees.dateFin);
    if (!fin || Number.isNaN(fin.getTime())) return { erreur: "Date de fin de contrat manquante." };
    await prisma.salarie.update({ where: { id: salarie.id }, data: { dateFin: fin, motifSortie: libelleMotif(donnees.motif) || null } });
  }

  await prisma.demandeSalarie.update({ where: { id: d.id }, data: { statut: "VALIDEE", traiteAt: new Date() } });
  return {};
}
