import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { quotaTickets, ticketsDuMois } from "@/lib/facturation";

export const dynamic = "force-dynamic";

/** GET (client) : tickets RH inclus ce mois-ci, déjà utilisés, et prix d'un ticket supplémentaire selon sa formule */
export async function GET() {
  const s = await getSession();
  if (!s || s.role !== "CLIENT" || !s.entrepriseId) return NextResponse.json({ erreur: "Non autorisé" }, { status: 401 });
  const e = await prisma.entreprise.findUnique({ where: { id: s.entrepriseId }, include: { abonnement: true, abonnementPaie: true } });
  if (!e || e.demo) return NextResponse.json({ inclus: 0, utilises: 0, prixSupp: 0, demo: true });
  const now = new Date();
  const q = quotaTickets(e);
  return NextResponse.json({ inclus: q.inclus, prixSupp: q.prixSupp, utilises: await ticketsDuMois(e.id, now.getMonth() + 1, now.getFullYear()) });
}
