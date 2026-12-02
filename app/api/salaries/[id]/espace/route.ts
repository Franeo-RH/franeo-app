import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { creerAccesProvisoire, creerAccesSalarie } from "@/lib/acces-salarie";
import { estEmail } from "@/lib/adresse-compte";
import { getSession } from "@/lib/session";
import { refuserSansDroit } from "@/lib/droits-serveur";
import { salarieVisible } from "@/lib/perimetre";

type Ctx = { params: Promise<{ id: string }> };

/** Vérifie que l'utilisateur (client de l'entreprise ou admin) peut gérer l'espace de ce salarié */
async function controler(id: string) {
  const session = await getSession();
  if (!session) return { erreur: NextResponse.json({ erreur: "Non autorisé" }, { status: 401 }) };
  const salarie = await prisma.salarie.findUnique({
    where: { id },
    include: { entreprise: true, compte: true },
  });
  if (!salarie) return { erreur: NextResponse.json({ erreur: "Salarié introuvable" }, { status: 404 }) };
  if (session.role === "CLIENT" && (salarie.entrepriseId !== session.entrepriseId || !salarieVisible(session, salarie))) {
    return { erreur: NextResponse.json({ erreur: "Non autorisé" }, { status: 401 }) };
  }
  if (salarie.entreprise.demo) {
    return { erreur: NextResponse.json({ erreur: "L'espace salarié n'est pas disponible dans la démo." }, { status: 403 }) };
  }
  if (!salarie.entreprise.permissions.includes("espace-salaries")) {
    return { erreur: NextResponse.json({ erreur: "L'option « Espace salarié » n'est pas activée. Contactez votre gestionnaire." }, { status: 403 }) };
  }
  return { session, salarie };
}

// État de l'accès : identifiant, mot de passe provisoire en attente, e-mail de récupération renseigné
export async function GET(_request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const r = await controler(id);
  if (r.erreur) return r.erreur;
  const c = r.salarie.compte;
  return NextResponse.json({
    identifiant: c?.email ?? null,
    provisoireEnAttente: !!c?.doitChangerMdp,
    sansEmail: !!c && !estEmail(c.email),
    recuperation: !!c && estEmail(c.emailRecuperation),
  });
}

// Corps vide : inviter (ou renvoyer l'invitation) par e-mail ; le lien n'est renvoyé que si l'e-mail n'a pas pu partir.
// Corps { identifiant, motDePasse } : accès avec un mot de passe provisoire, à changer à la première connexion.
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const refusPOST = await refuserSansDroit("espace.gerer");
  if (refusPOST) return refusPOST;
  const r = await controler(id);
  if (r.erreur) return r.erreur;
  const corps = await request.json().catch(() => ({}));
  if (typeof corps?.identifiant === "string" && typeof corps?.motDePasse === "string") {
    const p = await creerAccesProvisoire(id, { identifiant: corps.identifiant, motDePasse: corps.motDePasse });
    if (!p.ok) return NextResponse.json({ erreur: p.erreur }, { status: p.statut });
    return NextResponse.json({ succes: true, identifiant: p.email, provisoire: true });
  }
  const res = await creerAccesSalarie(id, request, !!r.salarie.compte);
  if (!res.ok) return NextResponse.json({ erreur: res.erreur }, { status: res.statut });
  return NextResponse.json({ succes: true, email: res.email, mailEnvoye: res.mailEnvoye, lien: res.lien });
}

// PATCH { emailRecuperation } : e-mail de récupération d'un salarié qui se connecte par identifiant (mot de passe oublié uniquement)
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const refus = await refuserSansDroit("espace.gerer");
  if (refus) return refus;
  const r = await controler(id);
  if (r.erreur) return r.erreur;
  const c = r.salarie.compte;
  if (!c) return NextResponse.json({ erreur: "Ce salarié n'a pas encore d'accès." }, { status: 400 });
  if (estEmail(c.email)) return NextResponse.json({ erreur: "Ce salarié se connecte avec son e-mail : pas besoin d'e-mail de récupération." }, { status: 400 });
  const corps = await request.json().catch(() => ({}));
  const recup = typeof corps?.emailRecuperation === "string" ? corps.emailRecuperation.trim().toLowerCase().slice(0, 200) : "";
  if (!estEmail(recup)) return NextResponse.json({ erreur: "E-mail de récupération invalide." }, { status: 400 });
  await prisma.utilisateur.update({ where: { id: c.id }, data: { emailRecuperation: recup } });
  return NextResponse.json({ succes: true });
}

// Couper l'accès (le compte est gardé, l'historique aussi)
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const refusDELETE = await refuserSansDroit("espace.gerer");
  if (refusDELETE) return refusDELETE;
  const r = await controler(id);
  if (r.erreur) return r.erreur;
  if (!r.salarie.compte) return NextResponse.json({ succes: true });
  await prisma.utilisateur.update({ where: { id: r.salarie.compte.id }, data: { actif: false } });
  return NextResponse.json({ succes: true });
}
