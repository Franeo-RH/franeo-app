"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import InstallerApp from "@/components/InstallerApp";
import BoutonTheme from "@/components/BoutonTheme";
import { viderCacheHorsLigne } from "@/components/EnregistrerSW";
import { oublierDroits, useDroits } from "@/components/useDroits";
import EtiquettesTableaux from "@/components/EtiquettesTableaux";

// Adresse du site vitrine (modifiable avec la variable NEXT_PUBLIC_SITE_URL sur Vercel)
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://franeo-rh.com";

interface NavbarProps {
  role: "ADMIN" | "CLIENT";
  prenom: string;
  permissions?: string[];
}

type Lien = { href: string; label: string; icon: string; visible: boolean; actifSur?: string[] };

// Les droits viennent du cache partagé useDroits : un seul appel à /api/me par visite (et non à chaque page)

export default function Navbar({ role, prenom, permissions = [] }: NavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [chargement, setChargement] = useState(false);
  const [menuOuvert, setMenuOuvert] = useState(false);
  const moi = useDroits();

  // Ferme le menu téléphone à chaque changement de page
  useEffect(() => {
    setMenuOuvert(false);
  }, [pathname]);


  async function handleLogout() {
    setChargement(true);
    oublierDroits();
    await viderCacheHorsLigne(); // les pages gardées pour le hors-ligne ne restent pas sur l'appareil
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const perms = moi?.permissions ?? permissions;
  const nom = prenom || moi?.prenom || "";
  const a = (p: string) => perms.includes(p);

  const liens: Lien[] = role === "ADMIN"
    ? [
        { href: "/admin/dashboard", label: "Dashboard", icon: "/DASHBOARD-LOGO.png", visible: true },
        { href: "/admin/entreprises", label: "Entreprises", icon: "/ENTREPRISE-LOGO.png", visible: true, actifSur: ["/admin/abonnement-paie", "/admin/abonnements-rh"] },
        // Les salariés d'un client s'ouvrent depuis sa carte (Entreprises) ; l'onglet devient l'espace Documentaire
        { href: "/admin/documentaire", label: "Documentaire", icon: "/FAQ-LOGO.png", visible: true, actifSur: ["/admin/salaries"] },
        { href: "/admin/paie", label: "Paie", icon: "/PAIE-LOGO.png", visible: true },
        { href: "/admin/tickets", label: "Tickets RH", icon: "/TICKET-LOGO.png", visible: true, actifSur: ["/admin/recrutement", "/admin/entreprises/tickets"] },
        { href: "/admin/communication", label: "Communication", icon: "/COMMUNICATION-LOGO.png", visible: true, actifSur: ["/admin/actualites", "/admin/faq"] },
        { href: "/admin/helpdesk", label: "Helpdesk", icon: "/HELPDESK-LOGO.png", visible: true },
      ]
    : [
        { href: "/client/dashboard", label: "Dashboard", icon: "/DASHBOARD-LOGO.png", visible: true },
        { href: "/client/entreprise", label: "Mon entreprise", icon: "/ENTREPRISE-LOGO.png", visible: a("entreprise"), actifSur: ["/client/abonnement-paie"] },
        { href: "/client/salaries/tableau-de-bord", label: "Gestion RH", icon: "/SALARIE-LOGO.png", visible: a("salaries") || a("absences"), actifSur: ["/client/salaries"] },
        { href: "/client/paie", label: "Paie", icon: "/PAIE-LOGO.png", visible: moi ? moi.aPaie : a("paie") },
        // Client suivi par un cabinet comptable : pas de tickets RH, seulement le conseil RH ponctuel
        moi?.sansTickets
          ? { href: "/client/tickets/questions", label: "Conseil RH", icon: "/TICKET-LOGO.png", visible: a("tickets") }
          : { href: "/client/tickets", label: "Tickets RH", icon: "/TICKET-LOGO.png", visible: a("tickets") },
        { href: "/client/projets/tableau-de-bord", label: "Projets", icon: "/INDICATEURS-LOGO.png", visible: a("projets") && !perms.includes("-projets.voir"), actifSur: ["/client/projets"] },
        { href: "/client/actualites", label: "Communication", icon: "/COMMUNICATION-LOGO.png", visible: true, actifSur: ["/client/faq"] },
        { href: "/client/helpdesk", label: "Helpdesk", icon: "/HELPDESK-LOGO.png", visible: true },
        { href: "/client/apps-franeo", label: "Nos apps", icon: "/DASHBOARD-LOGO.png", visible: true },
      ];

  const visibles = liens.filter((l) => l.visible);
  const sousChemin = (h: string) => pathname === h || pathname.startsWith(h + "/");
  // Le lien le plus précis gagne (évite que /admin/entreprises/tickets allume « Entreprises »)
  const actif = (l: Lien) => {
    if ((l.actifSur || []).some(sousChemin)) return true;
    if (!sousChemin(l.href)) return false;
    return !visibles.some((autre) => autre !== l && (autre.actifSur || []).some(sousChemin));
  };

  const profil = (
    <>
      {role === "CLIENT" && <Link href="/client/profil" className="fr-nav-petit">🔒 Mot de passe</Link>}
      <a href={SITE_URL} target="_blank" rel="noopener noreferrer" className="fr-nav-petit">🌐 Voir nos offres ↗</a>
      <BoutonTheme className="fr-nav-theme" />
      <button onClick={handleLogout} disabled={chargement} className="fr-nav-deco">
        {chargement ? "..." : "Déconnexion"}
      </button>
    </>
  );

  return (
    <nav className="fr-nav">
      <EtiquettesTableaux />
      <div className="fr-nav-barre">
        <Link href={role === "ADMIN" ? "/admin/dashboard" : "/client/dashboard"} className="fr-nav-logo" aria-label="Accueil Franeo">
          <Image src="/FRANEO-Logo-Orange-H.png" alt="Franeo RH" width={900} height={335} className="fr-nav-logo-img" priority unoptimized />
        </Link>

        {/* Ordinateur : onglets centrés */}
        <div className="fr-nav-liens">
          {visibles.map((lien) => (
            <Link key={lien.href} href={lien.href} className={`fr-nav-lien${actif(lien) ? " fr-actif" : ""}`}>
              <Image src={lien.icon} alt="" width={18} height={18} className="invert" style={{ objectFit: "contain" }} />
              <span>{lien.label}</span>
            </Link>
          ))}
        </div>

        <div className="fr-nav-droite">
          <div className="fr-nav-profil">
            <span className="fr-nav-prenom">{nom || " "}</span>
            {moi?.etablissement && <span className="fr-nav-petit" title="Accès limité à cet établissement">🏢 {moi.etablissement}</span>}
            {profil}
          </div>
          {/* Logo du client (Mon entreprise › Logo) */}
          {role === "CLIENT" && moi?.logoVersion && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/entreprises/logo?v=${moi.logoVersion}`} alt="Logo de l'entreprise" className="fr-nav-logo-client" />
          )}
        </div>

        {/* Téléphone : bouton menu */}
        <button
          type="button"
          className="fr-burger"
          aria-label={menuOuvert ? "Fermer le menu" : "Ouvrir le menu"}
          aria-expanded={menuOuvert}
          onClick={() => setMenuOuvert((o) => !o)}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {menuOuvert ? (
              <>
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </>
            ) : (
              <>
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </>
            )}
          </svg>
        </button>
      </div>

      {/* Téléphone : menu déroulant */}
      {menuOuvert && (
        <div className="fr-menu-mobile">
          <div className="fr-menu-grille">
            {visibles.map((lien) => (
              <Link key={lien.href} href={lien.href} className={`fr-menu-lien${actif(lien) ? " fr-actif" : ""}`}>
                <Image src={lien.icon} alt="" width={22} height={22} className="invert" style={{ objectFit: "contain" }} />
                <span>{lien.label}</span>
              </Link>
            ))}
          </div>
          <InstallerApp className="fr-menu-installer" />
          <div className="fr-menu-pied">
            <span>👤 {nom}</span>
            <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>{profil}</div>
          </div>
        </div>
      )}
    </nav>
  );
}
