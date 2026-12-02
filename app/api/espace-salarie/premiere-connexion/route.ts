import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getSessionSalarie, oublierSessions } from "@/lib/session";
import { erreurMotDePasse, hacherMotDePasse, journaliser } from "@/lib/securite";
import { ouvrirSession } from "@/lib/jeton-session";
import { estEmail } from "@/lib/adresse-compte";

/**
 * POST { nouveauMotDePasse, emailRecuperation? } : première connexion d'un salarié avec un mot de passe provisoire.
 * Il choisit son mot de passe ; s'il se connecte avec un identifiant sans e-mail, l'e-mail de récupération est obligatoire
 * (il sert uniquement au mot de passe oublié).
 */
export async function POST(request: NextRequest) {
  const s = await getSessionSalarie();
  if (!s.ok) return NextResponse.json({ erreur: "Non autorisé" }, { status: 401 });
  const u = s.utilisateur;
  const corps = await request.json().catch(() => ({}));
  const nouveau = typeof corps?.nouveauMotDePasse === "string" ? corps.nouveauMotDePasse : "";
  const recup = typeof corps?.emailRecuperation === "string" ? corps.emailRecuperation.trim().toLowerCase().slice(0, 200) : "";

  const regle = erreurMotDePasse(nouveau);
  if (regle) return NextResponse.json({ erreur: regle }, { status: 400 });
  if (await bcrypt.compare(nouveau, u.motDePasse)) return NextResponse.json({ erreur: "Choisissez un mot de passe différent du mot de passe provisoire." }, { status: 400 });

  const besoinRecuperation = !estEmail(u.email);
  if (besoinRecuperation && !estEmail(recup) && !estEmail(u.emailRecuperation)) {
    return NextResponse.json({ erreur: "Renseignez un e-mail de récupération valide : il servira si vous oubliez votre mot de passe." }, { status: 400 });
  }

  const misAJour = await prisma.utilisateur.update({
    where: { id: u.id },
    data: { motDePasse: await hacherMotDePasse(nouveau), doitChangerMdp: false, ...(besoinRecuperation && estEmail(recup) ? { emailRecuperation: recup } : {}) },
  });
  oublierSessions(u.id);
  await journaliser({ action: "MDP_CHANGE", utilisateur: misAJour, request });
  // La session continue avec un nouveau cookie (l'ancien était lié au mot de passe provisoire)
  return ouvrirSession(NextResponse.json({ succes: true }), misAJour, 60 * 60 * 24 * 7);
}
