import { etatMaintenance } from "@/lib/maintenance";
import PageMaintenance, { BandeauMaintenance } from "@/components/PageMaintenance";
import VisiteGuidee from "@/components/VisiteGuidee";
import { getSessionSalarie } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import PremiereConnexion from "@/components/PremiereConnexion";
import { estEmail } from "@/lib/adresse-compte";

// Espace salarié : bloqué pendant une maintenance, annonce affichée avant ; présentation guidée (salarié ou manager)
export default async function SalarieLayout({ children }: { children: React.ReactNode }) {
  const maintenance = await etatMaintenance();
  if (maintenance.bloque) return <PageMaintenance etat={maintenance} />;
  const s = await getSessionSalarie();
  // Mot de passe provisoire (ou identifiant sans e-mail de récupération) : écran obligatoire avant l'espace
  if (s.ok) {
    const u = s.utilisateur;
    const besoinRecuperation = !estEmail(u.email) && !estEmail(u.emailRecuperation);
    if (u.doitChangerMdp || besoinRecuperation) {
      return <PremiereConnexion prenom={u.prenom} identifiant={u.email} besoinRecuperation={besoinRecuperation} />;
    }
  }
  const manager = s.ok ? (await prisma.salarie.count({ where: { managerId: s.salarie.id } })) > 0 : false;
  return (
    <>
      <BandeauMaintenance etat={maintenance} />
      {children}
      {s.ok && <VisiteGuidee profil={manager ? "manager" : "salarie"} afficher={!s.utilisateur.entreprise?.demo && !s.utilisateur.visiteVueLe} />}
    </>
  );
}
