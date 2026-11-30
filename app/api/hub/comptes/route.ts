import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appelDuPortail } from "@/lib/hub";
import { envoyerActivation, motDePasseProvisoire } from "@/lib/invitation";

export const dynamic = "force-dynamic";
// Contrat commun des apps FRANEO : comptes de toutes les personnes (équipe, clients, salariés, cabinets) gérés depuis le portail.
const TYPES: Record<string, string> = { ADMIN: "Équipe FRANEO", CLIENT: "Client", SALARIE: "Salarié", CABINET: "Cabinet comptable" };
const refus = () => NextResponse.json({ erreur: "Non autorisé" }, { status: 401 });
const erreur = (m: string, status = 400) => NextResponse.json({ erreur: m }, { status });

/** GET ?q=&type=ADMIN|CLIENT|SALARIE|CABINET : comptes (hors démo) */
export async function GET(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return refus();
  const p = request.nextUrl.searchParams;
  const q = (p.get("q") ?? "").trim(), type = p.get("type");
  const l = await prisma.utilisateur.findMany({
    where: { ...(type && TYPES[type] ? { role: type as "ADMIN" } : {}), NOT: { entreprise: { is: { demo: true } } }, ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { prenom: { contains: q, mode: "insensitive" } }, { entreprise: { is: { nom: { contains: q, mode: "insensitive" } } } }] } : {}) },
    orderBy: [{ role: "asc" }, { email: "asc" }], take: 2000,
    select: { id: true, email: true, prenom: true, role: true, actif: true, createdAt: true, entreprise: { select: { id: true, nom: true } }, etablissement: { select: { nom: true } }, cabinet: { select: { nom: true } } },
  });
  return NextResponse.json({
    comptes: l.map((u) => ({
      id: u.id, email: u.email, nom: u.prenom, type: u.role, typeLabel: `${TYPES[u.role] ?? u.role}${u.etablissement ? ` · ${u.etablissement.nom}` : ""}${u.cabinet ? ` · ${u.cabinet.nom}` : ""}`,
      client: u.entreprise ? { id: u.entreprise.id, nom: u.entreprise.nom } : null, actif: u.actif, derniereConnexion: null, creeLe: u.createdAt,
    })),
  });
}

/** POST { action: lien | activer | desactiver | admin.creer, id?, email?, nom? } */
export async function POST(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return refus();
  const b = await request.json().catch(() => ({}));
  if (b.action === "admin.creer") {
    const email = String(b.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erreur("E-mail invalide.");
    const deja = await prisma.utilisateur.findUnique({ where: { email } });
    if (deja) return deja.role === "ADMIN" ? NextResponse.json({ succes: true, message: "Accès admin déjà présent" }) : erreur(`Cette adresse est déjà un compte ${TYPES[deja.role] ?? deja.role} dans Franeo RH : changez d'abord l'e-mail de ce compte.`, 409);
    await prisma.utilisateur.create({ data: { email, prenom: String(b.nom ?? "").trim().slice(0, 80) || "Admin", role: "ADMIN", motDePasse: await motDePasseProvisoire() } });
    return NextResponse.json({ succes: true, message: "✓ Accès admin créé (ouverture depuis le portail ; « Mot de passe oublié » pour une connexion directe)" });
  }
  const u = await prisma.utilisateur.findUnique({ where: { id: String(b.id ?? "") }, include: { entreprise: { select: { nom: true } } } });
  if (!u) return erreur("Compte introuvable", 404);
  if (b.action === "lien") {
    const r = await envoyerActivation(request, { email: u.email, prenom: u.prenom, entreprise: u.entreprise?.nom ?? null, relance: true, salarie: u.role === "SALARIE" });
    return r.mailEnvoye ? NextResponse.json({ succes: true, message: `✓ Lien envoyé à ${u.email}` }) : NextResponse.json({ succes: true, message: `E-mail non envoyé : transmettez ce lien à la personne : ${r.lien}` });
  }
  if (b.action === "activer" || b.action === "desactiver") {
    const actif = b.action === "activer";
    if (!actif && u.role === "ADMIN" && (await prisma.utilisateur.count({ where: { role: "ADMIN", actif: true, id: { not: u.id } } })) === 0) return erreur("Il doit rester au moins un admin actif.", 409);
    await prisma.utilisateur.update({ where: { id: u.id }, data: { actif } });
    return NextResponse.json({ succes: true, message: actif ? "✓ Compte activé" : "Compte désactivé" });
  }
  return erreur("Action inconnue");
}
