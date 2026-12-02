import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import Navbar from "@/components/Navbar";
import Sidebar from "@/components/Sidebar";
import Link from "next/link";
import BoutonSupprimer from "@/components/BoutonSupprimer";
import RappelsSalarie, { type RappelLite } from "@/components/RappelsSalarie";
import { versISO } from "@/lib/rappels";
import { aDroit, passeParValidation } from "@/lib/droits";
import EspaceSalarieFiche from "@/components/EspaceSalarieFiche";
import AvantagesSalarie from "@/components/AvantagesSalarie";
import RgpdSalarie from "@/components/RgpdSalarie";
import CompteurConges from "@/components/CompteurConges";
import { estSorti } from "@/lib/rgpd";
import { salarieVisible } from "@/lib/perimetre";

export default async function FicheSalarie({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();

  const { id } = await params;

  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/admin/dashboard");

  const salarie = await prisma.salarie.findUnique({
    where: { id },
    include: { managerFiche: { select: { prenom: true, nom: true } }, rappels: { orderBy: { dateEcheance: "asc" } }, compte: { select: { actif: true } } },
  });

  if (!salarie || salarie.entrepriseId !== session.entrepriseId || !salarieVisible(session, salarie)) {
    redirect("/client/salaries");
  }

  // Droits du client et demandes en attente sur ce salarié
  const permissions = session.entreprise?.permissions || [];
  const peutModifier = aDroit(permissions, "salaries.modifier");
  const peutSupprimer = aDroit(permissions, "salaries.supprimer");
  const voitSalaires = aDroit(permissions, "salaries.salaires");
  const validation = passeParValidation(session.entreprise);
  const demandesEnCours = await prisma.demandeSalarie.count({ where: { salarieId: salarie.id, statut: "EN_ATTENTE" } });

  const rappels: RappelLite[] = salarie.rappels.map((r) => ({
    id: r.id,
    type: r.type,
    libelle: r.libelle,
    commentaire: r.commentaire,
    traite: r.traite,
    date: versISO(r.dateEcheance),
  }));

  return (
    <div className="min-h-screen bg-gray-100">
      <Navbar role={session.role} prenom={session.prenom} permissions={session.entreprise?.permissions || []} />
      <div className="flex">
        <Sidebar role={session.role} />
        <main className="flex-1 p-10">

          {demandesEnCours > 0 && (
            <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", color: "#9a3412", borderRadius: "12px", padding: "12px 16px", marginBottom: "16px", fontWeight: 600 }}>
              ⏳ {demandesEnCours} demande(s) en attente de validation sur ce salarié. <Link href="/client/salaries/demandes" style={{ textDecoration: "underline" }}>Voir mes demandes</Link>
            </div>
          )}

          <div className="bg-white rounded-xl shadow p-8 mb-6 flex justify-between items-center">
            <div>
              <h1 className="text-3xl font-bold">
                {salarie.prenom} {salarie.nom}
              </h1>
              <p className="text-gray-500 mt-1">{salarie.poste}</p>
              {salarie.matricule && (
                <span className="mt-2 inline-block px-3 py-1 rounded-full text-xs font-semibold bg-orange-100 text-orange-600">
                  Matricule {salarie.matricule}
                </span>
              )}
            </div>
            <div className="flex gap-3">
              {peutModifier && (
                <Link
                  href={`/client/salaries/${salarie.id}/modifier`}
                  className="bg-orange-500 text-white px-5 py-2 rounded-lg font-semibold hover:bg-orange-600 transition"
                >
                  ✏️ Modifier
                </Link>
              )}
              {aDroit(session.entreprise?.permissions, "rh.documents") && (
                <Link href={`/client/salaries/documents?salarie=${salarie.id}`} className="bg-white border px-5 py-2 rounded-lg font-semibold hover:bg-gray-100 transition">📁 Documents</Link>
              )}
              {peutSupprimer && <BoutonSupprimer id={salarie.id} redirectUrl="/client/salaries" />}
              <Link
                href="/client/salaries"
                className="bg-white border px-5 py-2 rounded-lg font-semibold hover:bg-gray-100 transition"
              >
                ← Retour
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6">

            <div className="bg-white rounded-xl shadow p-6">
              <h2 className="text-lg font-bold mb-4">👤 Infos personnelles</h2>
              <div className="flex flex-col gap-3">
                <Info label="Matricule" value={salarie.matricule} />
                <Info label="Email" value={salarie.email} />
                <Info label="Téléphone" value={salarie.telephone} />
                <Info label="Date de naissance" value={salarie.dateNaissance?.toLocaleDateString("fr-FR")} />
                <Info label="Lieu de naissance" value={salarie.lieuNaissance} />
                <Info label="Nationalité" value={salarie.nationalite} />
                {voitSalaires && <Info label="N° sécurité sociale" value={salarie.numeroSecuriteSociale} />}
              </div>
            </div>

            <div className="bg-white rounded-xl shadow p-6">
              <h2 className="text-lg font-bold mb-4">📍 Adresse</h2>
              <div className="flex flex-col gap-3">
                <Info label="Rue" value={salarie.rue} />
                <Info label="Code postal" value={salarie.codePostal} />
                <Info label="Ville" value={salarie.ville} />
                <Info label="Pays" value={salarie.pays} />
              </div>
            </div>

            <div className="bg-white rounded-xl shadow p-6">
              <h2 className="text-lg font-bold mb-4">💼 Poste</h2>
              <div className="flex flex-col gap-3">
                <Info label="Type de contrat" value={salarie.typeContrat} />
                <Info label="Date de début" value={salarie.dateDebut?.toLocaleDateString("fr-FR")} />
                <Info label="Date de fin" value={salarie.dateFin?.toLocaleDateString("fr-FR")} />
                <Info label="Heures hebdomadaires" value={salarie.heuresHebdomadaires?.toString()} />
                <Info label="Rôle" value={({ SALARIE: "Salarié", MANAGER: "Manager", DIRIGEANT: "Dirigeant" } as Record<string, string>)[salarie.roleRH] ?? salarie.roleRH} />
                <Info label="Manager (N+1)" value={salarie.managerFiche ? `${salarie.managerFiche.prenom} ${salarie.managerFiche.nom}` : salarie.manager} />
                <Info label="Service" value={salarie.service} />
                <Info label="Établissement" value={salarie.etablissement} />
                <Info label="Convention collective" value={salarie.conventionCollective} />
                <Info label="Catégorie" value={salarie.categorie} />
                <Info label="Coefficient" value={salarie.coefficient} />
                <Info label="Position" value={salarie.position} />
              </div>
            </div>

            <div className="bg-white rounded-xl shadow p-6" style={{ display: voitSalaires ? undefined : "none" }}>
              <h2 className="text-lg font-bold mb-4">💰 Salaire</h2>
              <div className="flex flex-col gap-3">
                <Info label="Salaire mensuel" value={salarie.salaireMensuel ? `${salarie.salaireMensuel} €` : null} />
                <Info label="Salaire annuel" value={salarie.salaireAnnuel ? `${salarie.salaireAnnuel} €` : null} />
                <Info label="Primes" value={salarie.primes ? `${salarie.primes} €` : null} />
                <Info label="Avantages" value={salarie.avantages} />
              </div>
            </div>

            <div className="col-span-2">
              <RappelsSalarie
                salarieId={salarie.id}
                initial={rappels}
                finContrat={salarie.dateFin ? { date: versISO(salarie.dateFin), typeContrat: salarie.typeContrat } : null}
              />
            </div>

          </div>

          <div className="mt-6"><CompteurConges salarieId={salarie.id} /></div>
          {voitSalaires && <div className="mt-6"><AvantagesSalarie salarieId={salarie.id} modifiable={peutModifier} lienEntreprise="/client/entreprise" /></div>}

          {peutModifier && (
            <div className="mt-6">
              <RgpdSalarie
                salarieId={salarie.id}
                sorti={estSorti(salarie)}
                anonymiseLe={salarie.anonymiseLe ? salarie.anonymiseLe.toISOString() : null}
                peutAnonymiser={peutSupprimer && !validation && !session.entreprise?.demo}
                messageAnonymisation={validation ? "Pour l'anonymiser, faites la demande à FRANEO RH par ticket." : undefined}
              />
            </div>
          )}

          <div className="bg-white rounded-xl shadow p-6 mt-6">
            <h2 className="text-lg font-bold mb-3">📱 Espace salarié</h2>
            {session.entreprise?.demo ? (
              <p className="text-sm text-gray-600">
                Dans la démo, les invitations sont désactivées. Pour voir l&apos;espace côté salarié, déconnectez-vous et choisissez « 📱 Démo salarié » sur la page de connexion.
              </p>
            ) : permissions.includes("espace-salaries") ? (
              <EspaceSalarieFiche
                salarieId={salarie.id}
                email={salarie.email}
                prenom={salarie.prenom}
                nom={salarie.nom}
                statut={!salarie.compte ? "aucun" : salarie.compte.actif ? "actif" : "coupe"}
              />
            ) : (
              <p className="text-sm text-gray-600">
                Vos salariés peuvent déclarer leurs absences et leurs heures depuis leur téléphone (inclus dans votre formule). Pour l&apos;activer, contactez FRANEO RH par ticket.
              </p>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex justify-between border-b pb-2">
      <span className="text-gray-500 text-sm">{label}</span>
      <span className="font-semibold text-sm">{value || "—"}</span>
    </div>
  );
}