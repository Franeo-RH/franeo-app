// lib/commissions-suivi.ts — suivi des commissions à reverser (codes promo, parrainages, apporteurs) :
// par client, ce que représente la commission chaque mois (sur la facture du mois en cours) et ce qui a déjà été versé.
import { prisma } from "@/lib/prisma";
import { lignesFacturesMois } from "@/lib/facturation";
import { rangCommission } from "@/lib/commissions";

export type SuiviCommission = {
  client: { id: string; nom: string }; beneficiaire: string; source: string | null; pct: number;
  debut: string | null; nbMois: number | null; enCours: boolean; aVenir: boolean; caMois: number; parMois: number; verse: number; versements: number;
};
const arr = (n: number) => Math.round(n * 100) / 100;

export async function suiviCommissions(): Promise<SuiviCommission[]> {
  const l = await prisma.entreprise.findMany({
    where: { demo: false, commissionPct: { gt: 0 } },
    select: { id: true, nom: true, commissionPct: true, commissionMoisDebut: true, commissionAnneeDebut: true, commissionNbMois: true, commissionBeneficiaire: true, commissionSource: true },
    orderBy: { nom: "asc" },
  });
  if (!l.length) return [];
  const now = new Date(), mois = now.getMonth() + 1, annee = now.getFullYear();
  const [lignes, versees] = await Promise.all([
    lignesFacturesMois(mois, annee, l.map((e) => e.id)),
    prisma.commissionVersee.groupBy({ by: ["entrepriseId"], where: { entrepriseId: { in: l.map((e) => e.id) } }, _sum: { montant: true }, _count: true }),
  ]);
  return l.map((e) => {
    const ca = arr((lignes.get(e.id) ?? []).reduce((t, x) => t + x.total, 0));
    const debut = e.commissionMoisDebut && e.commissionAnneeDebut ? `${e.commissionAnneeDebut}-${String(e.commissionMoisDebut).padStart(2, "0")}` : null;
    const enCours = rangCommission(e, mois, annee) != null;
    const aVenir = !enCours && !!debut && (e.commissionAnneeDebut! * 12 + e.commissionMoisDebut!) > annee * 12 + mois;
    const v = versees.find((x) => x.entrepriseId === e.id);
    return {
      client: { id: e.id, nom: e.nom }, beneficiaire: e.commissionBeneficiaire || "—", source: e.commissionSource, pct: e.commissionPct!,
      debut, nbMois: e.commissionNbMois, enCours, aVenir, caMois: ca, parMois: arr((ca * e.commissionPct!) / 100), verse: arr(v?._sum.montant ?? 0), versements: v?._count ?? 0,
    };
  });
}
