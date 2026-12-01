// lib/remises-totaux.ts — combien représentent les remises (parrainage, codes promo, gestes commerciaux) en euros :
// déjà accordé (factures recalculées mois par mois, jusqu'au mois en cours) et à venir (estimation sur la facture du mois).
import { prisma } from "@/lib/prisma";
import { CATEGORIES_ABONNEMENT_REMISE, lignesFacturesMois } from "@/lib/facturation";

export type RemiseTotale = {
  id: string; client: { id: string; nom: string }; libelle: string; motif: string; type: string; valeur: number; portee: string;
  debut: string; nbMois: number | null; accorde: number; parMois: number; moisRestants: number | null; aVenir: number | null; enCours: boolean;
};
const arrondi = (n: number) => Math.round(n * 100) / 100;
const cle = (annee: number, mois: number) => annee * 12 + (mois - 1);
const HISTORIQUE = 24; // mois recalculés au maximum

/** Toutes les remises datées (hors démo), avec leurs montants ; motifs : PARRAINAGE, FILLEUL, CODE_PROMO, COMMERCIALE */
export async function remisesChiffrees(motifs?: string[]): Promise<RemiseTotale[]> {
  const remises = await prisma.remise.findMany({ where: { entreprise: { demo: false }, ...(motifs ? { motif: { in: motifs } } : {}) }, include: { entreprise: { select: { id: true, nom: true } } }, orderBy: { createdAt: "asc" } });
  if (!remises.length) return [];
  const now = new Date();
  const courant = cle(now.getFullYear(), now.getMonth() + 1);
  const besoin = new Map<number, Set<string>>();
  const ajouter = (k: number, id: string) => { const s = besoin.get(k) ?? new Set<string>(); s.add(id); besoin.set(k, s); };
  for (const r of remises) {
    const debut = cle(r.anneeDebut, r.moisDebut), fin = r.nbMois != null ? debut + r.nbMois - 1 : Infinity;
    for (let k = Math.max(debut, courant - HISTORIQUE + 1); k <= Math.min(fin, courant); k++) ajouter(k, r.entrepriseId);
    ajouter(courant, r.entrepriseId); // base du mois en cours, pour estimer la suite
  }
  const montants = new Map<string, Map<number, number>>(); // remise → mois → montant
  const bases = new Map<string, { abo: number; tout: number }>(); // entreprise → base du mois en cours (avant remises)
  const mois = [...besoin.entries()];
  for (let i = 0; i < mois.length; i += 4) {
    await Promise.all(mois.slice(i, i + 4).map(async ([k, ids]) => {
      const lignes = await lignesFacturesMois((k % 12) + 1, Math.floor(k / 12), [...ids]);
      for (const [entrepriseId, ls] of lignes) {
        for (const l of ls) if (l.categorie === "REMISE" && l.refId) { const m = montants.get(l.refId) ?? new Map<number, number>(); m.set(k, (m.get(k) ?? 0) - l.total); montants.set(l.refId, m); }
        if (k === courant) bases.set(entrepriseId, { abo: ls.filter((l) => CATEGORIES_ABONNEMENT_REMISE.includes(l.categorie)).reduce((t, l) => t + l.total, 0), tout: ls.filter((l) => l.categorie !== "REMISE").reduce((t, l) => t + l.total, 0) });
      }
    }));
  }
  return remises.map((r) => {
    const debut = cle(r.anneeDebut, r.moisDebut), fin = r.nbMois != null ? debut + r.nbMois - 1 : null;
    const m = montants.get(r.id) ?? new Map<number, number>();
    const accorde = arrondi([...m.entries()].filter(([k]) => k <= courant).reduce((t, [, v]) => t + v, 0));
    const enCours = debut <= courant && (fin == null || fin >= courant);
    const base = bases.get(r.entrepriseId) ?? { abo: 0, tout: 0 };
    const assiette = r.portee === "TOUT" ? base.tout : base.abo;
    const estime = r.type === "MONTANT" ? Math.min(r.valeur, assiette) : (assiette * Math.min(r.valeur, 100)) / 100;
    const parMois = arrondi(enCours && m.has(courant) ? m.get(courant)! : estime);
    const moisRestants = fin == null ? null : Math.max(0, fin - Math.max(courant, debut - 1));
    return {
      id: r.id, client: r.entreprise, libelle: r.libelle, motif: r.motif, type: r.type, valeur: r.valeur, portee: r.portee,
      debut: `${r.anneeDebut}-${String(r.moisDebut).padStart(2, "0")}`, nbMois: r.nbMois, accorde, parMois, moisRestants,
      aVenir: moisRestants == null ? null : arrondi(parMois * moisRestants), enCours,
    };
  });
}

/** Totaux par motif : déjà accordé, à venir (durées connues), montant mensuel des remises sans fin */
export function totaux(l: RemiseTotale[]) {
  const parMotif: Record<string, { accorde: number; aVenir: number; sansFinParMois: number; nombre: number }> = {};
  for (const r of l) {
    const t = (parMotif[r.motif] ??= { accorde: 0, aVenir: 0, sansFinParMois: 0, nombre: 0 });
    t.nombre++; t.accorde = arrondi(t.accorde + r.accorde);
    if (r.aVenir != null) t.aVenir = arrondi(t.aVenir + r.aVenir); else t.sansFinParMois = arrondi(t.sansFinParMois + r.parMois);
  }
  const s = (k: "accorde" | "aVenir" | "sansFinParMois") => arrondi(Object.values(parMotif).reduce((t, x) => t + x[k], 0));
  return { parMotif, accorde: s("accorde"), aVenir: s("aVenir"), sansFinParMois: s("sansFinParMois") };
}
