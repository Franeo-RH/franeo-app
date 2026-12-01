import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appelDuPortail } from "@/lib/hub";
import { appelInterne } from "@/lib/hub-interne";
import { commissionsDuMois } from "@/lib/commissions";
import { appliquerCode } from "@/lib/codes-promo";
import { reglageParrainage, texteRecompense } from "@/lib/parrainage";
import { remisesChiffrees, totaux } from "@/lib/remises-totaux";
import { suiviCommissions } from "@/lib/commissions-suivi";

export const dynamic = "force-dynamic";
const refus = () => NextResponse.json({ erreur: "Non autorisé" }, { status: 401 });

/**
 * GET (portail) ?vue=factures|codes|remises|parrainages|commissions[&mois=2027-01&base=ENCAISSE|FACTURE&statut=impayes|toutes]
 * Factures et impayés, codes promo, parrainages et commissions de Franeo RH.
 */
export async function GET(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return refus();
  const p = request.nextUrl.searchParams;
  const vue = p.get("vue") ?? "factures";
  const m = /^(\d{4})-(\d{2})$/.exec(p.get("mois") || "");
  const now = new Date();
  const annee = m ? +m[1] : now.getFullYear(), mois = m ? +m[2] : now.getMonth() + 1;

  if (vue === "factures") {
    const impayes = p.get("statut") !== "toutes";
    const f = await prisma.facturation.findMany({
      where: { entreprise: { demo: false }, ...(impayes ? { statut: { not: "Payé" } } : { mois, annee }) },
      include: { entreprise: { select: { id: true, nom: true, email: true } } }, orderBy: [{ annee: "desc" }, { mois: "desc" }], take: 500,
    });
    return NextResponse.json({ factures: f.map((x) => ({ id: x.id, client: x.entreprise, mois: x.mois, annee: x.annee, montant: x.montant, statut: x.statut, echeance: x.dateLimitePaie, relances: x.relances, derniereRelance: x.derniereRelance, enRetard: x.statut !== "Payé" && !!x.dateLimitePaie && x.dateLimitePaie < now })) });
  }
  if (vue === "codes") {
    const [codes, suivi, remises] = await Promise.all([
      prisma.codePromo.findMany({ orderBy: { createdAt: "desc" } }),
      suiviCommissions(),
      prisma.remise.findMany({ where: { libelle: { startsWith: "Code promo " }, entreprise: { demo: false } }, select: { libelle: true, entreprise: { select: { id: true, nom: true } } } }),
    ]);
    // Pour chaque code : les clients qui l'ont utilisé et la commission qu'il génère (bénéficiaire, par mois, déjà versé)
    return NextResponse.json({ codes: codes.map((c) => {
      const benef = c.beneficiaire || `Code ${c.code}`;
      const s = suivi.filter((x) => x.source === "CODE_PROMO" && x.beneficiaire === benef);
      const clients = [...new Map([...s.map((x) => x.client), ...remises.filter((r) => r.libelle === `Code promo ${c.code}`).map((r) => r.entreprise)].map((x) => [x.id, x])).values()];
      return { ...c, clients, commission: c.commissionPct ? { beneficiaire: benef, clients: s.length, parMois: Math.round(s.reduce((t, x) => t + (x.enCours || x.aVenir ? x.parMois : 0), 0) * 100) / 100, verse: Math.round(s.reduce((t, x) => t + x.verse, 0) * 100) / 100, debut: s.map((x) => x.debut).filter(Boolean).sort()[0] ?? null } : null };
    }) });
  }
  if (vue === "remises") {
    const l = await remisesChiffrees();
    return NextResponse.json({ remises: l, totaux: totaux(l) });
  }
  if (vue === "parrainages") {
    const [filleuls, remises] = await Promise.all([
      prisma.entreprise.findMany({ where: { demo: false, parrainId: { not: null } }, select: { id: true, nom: true, createdAt: true, parrainId: true, actif: true, commissionPct: true, commissionBeneficiaire: true } }),
      remisesChiffrees(["PARRAINAGE", "FILLEUL"]),
    ]);
    const [parrains, avecCode, reglage] = await Promise.all([
      prisma.entreprise.findMany({ where: { id: { in: filleuls.map((f) => f.parrainId!) } }, select: { id: true, nom: true, codeParrainage: true } }),
      prisma.entreprise.findMany({ where: { demo: false, codeParrainage: { not: null } }, select: { id: true, nom: true, codeParrainage: true }, orderBy: { nom: "asc" } }),
      reglageParrainage(),
    ]);
    const programme = { recompense: texteRecompense(reglage), codes: avecCode.map((e) => ({ client: { id: e.id, nom: e.nom }, code: e.codeParrainage!, filleuls: filleuls.filter((f) => f.parrainId === e.id).length })) };
    const somme = (l: typeof remises) => ({ accorde: l.reduce((t, r) => t + r.accorde, 0), aVenir: l.some((r) => r.aVenir == null) ? null : l.reduce((t, r) => t + (r.aVenir ?? 0), 0), parMois: l.reduce((t, r) => t + (r.enCours ? r.parMois : 0), 0), remises: l.length });
    return NextResponse.json({
      parrainages: filleuls.map((f) => ({
        filleul: { id: f.id, nom: f.nom, actif: f.actif }, parrain: parrains.find((x) => x.id === f.parrainId) ?? null, depuis: f.createdAt,
        commission: f.commissionPct ? `${f.commissionPct} % → ${f.commissionBeneficiaire ?? "parrain"}` : null,
        remiseFilleul: somme(remises.filter((r) => r.motif === "FILLEUL" && r.client.id === f.id)),
        remiseParrain: somme(remises.filter((r) => r.motif === "PARRAINAGE" && r.client.id === f.parrainId && r.libelle === `Parrainage de ${f.nom}`)),
      })),
      remises, totaux: totaux(remises), programme,
    });
  }
  if (vue === "commissions") {
    const base = p.get("base") === "FACTURE" ? "FACTURE" : "ENCAISSE";
    const [commissions, suivi] = await Promise.all([commissionsDuMois(mois, annee, base), suiviCommissions()]);
    return NextResponse.json({ mois: `${annee}-${String(mois).padStart(2, "0")}`, base, commissions, suivi });
  }
  return NextResponse.json({ erreur: "Vue inconnue" }, { status: 400 });
}

/** POST (portail) { action, email, … } : code.creer · code.actif { id, actif } · code.supprimer { id } · code.appliquer { clientId, code } · remise.creer { clientId, type, valeur, debut, nbMois, libelle } · remise.supprimer { id } · commission.verse { entrepriseId, mois, base, verse } */
export async function POST(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return refus();
  const b = await request.json().catch(() => ({}));
  const email = typeof b.email === "string" ? b.email : null;
  const sur = (v: unknown) => (/^[\w-]{1,60}$/.test(String(v ?? "")) ? String(v) : "");
  const rep = async (r: Response) => { const d = await r.json().catch(() => ({})); return NextResponse.json(r.ok ? { succes: true } : { erreur: d?.erreur ?? `Refusé (${r.status})` }, { status: r.ok ? 200 : r.status }); };
  const auteur = typeof b.auteur === "string" && b.auteur ? `${b.auteur.slice(0, 80)} (portail)` : "Portail FRANEO";
  switch (b.action) {
    case "code.appliquer": {
      const e = await prisma.entreprise.findUnique({ where: { id: String(b.clientId ?? "") }, select: { id: true } });
      if (!e) return NextResponse.json({ erreur: "Client introuvable" }, { status: 404 });
      const err = await appliquerCode(e.id, String(b.code ?? ""), auteur);
      return err ? NextResponse.json({ erreur: err }, { status: 400 }) : NextResponse.json({ succes: true, message: "✓ Code appliqué : la remise part de la prochaine facture" });
    }
    case "remise.creer": {
      const e = await prisma.entreprise.findUnique({ where: { id: String(b.clientId ?? "") }, select: { id: true } });
      const valeur = Number(String(b.valeur ?? "").replace(",", "."));
      const d = /^(\d{4})-(\d{2})$/.exec(String(b.debut ?? ""));
      const nbMois = b.nbMois ? Number(b.nbMois) : null;
      if (!e) return NextResponse.json({ erreur: "Client introuvable" }, { status: 404 });
      if (!(valeur > 0) || (b.type !== "MONTANT" && valeur > 100)) return NextResponse.json({ erreur: "Valeur : pourcentage de 1 à 100, ou montant en € par mois." }, { status: 400 });
      if (!d) return NextResponse.json({ erreur: "Mois de début invalide." }, { status: 400 });
      if (nbMois != null && !(Number.isInteger(nbMois) && nbMois >= 1 && nbMois <= 120)) return NextResponse.json({ erreur: "Durée : 1 à 120 mois, ou vide pour sans fin." }, { status: 400 });
      await prisma.remise.create({ data: { entrepriseId: e.id, libelle: String(b.libelle ?? "").trim().slice(0, 120) || "Geste commercial", motif: "COMMERCIALE", type: b.type === "MONTANT" ? "MONTANT" : "POURCENT", valeur, portee: b.portee === "TOUT" ? "TOUT" : "ABONNEMENTS", moisDebut: +d[2], anneeDebut: +d[1], nbMois, creePar: auteur } });
      return NextResponse.json({ succes: true, message: "✓ Remise ajoutée" });
    }
    case "remise.supprimer": {
      await prisma.remise.deleteMany({ where: { id: sur(b.id) } });
      return NextResponse.json({ succes: true, message: "Remise supprimée" });
    }
    case "code.creer": return rep(await appelInterne(request, email, "/api/admin/codes-promo", { methode: "POST", corps: { code: b.code, type: b.type, valeur: b.valeur, portee: b.portee, nbMois: b.nbMois, finValidite: b.finValidite, maxUtilisations: b.maxUtilisations, note: b.note, commissionPct: b.commissionPct, commissionMois: b.commissionMois, beneficiaire: b.beneficiaire } }));
    case "code.actif": return rep(await appelInterne(request, email, `/api/admin/codes-promo/${sur(b.id)}`, { methode: "PATCH", corps: { actif: !!b.actif } }));
    case "code.supprimer": return rep(await appelInterne(request, email, `/api/admin/codes-promo/${sur(b.id)}`, { methode: "DELETE" }));
    case "commission.verse": {
      const m = /^(\d{4})-(\d{2})$/.exec(String(b.mois || ""));
      if (!m) return NextResponse.json({ erreur: "Mois invalide" }, { status: 400 });
      return rep(await appelInterne(request, email, "/api/admin/commissions", { methode: "POST", corps: { entrepriseId: sur(b.entrepriseId), mois: +m[2], annee: +m[1], base: b.base === "FACTURE" ? "FACTURE" : "ENCAISSE", verse: !!b.verse } }));
    }
  }
  return NextResponse.json({ erreur: "Action inconnue" }, { status: 400 });
}
