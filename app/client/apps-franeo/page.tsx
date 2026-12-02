import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import Navbar from "@/components/Navbar";
import Sidebar from "@/components/Sidebar";
import AppsFraneoGroupe from "@/components/AppsFraneoGroupe";

export const metadata = { title: "Les apps FRANEO" };

/** Nos apps : toutes les apps du groupe, avec le menu habituel de l'espace client */
export default async function Page() {
  await connection();
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/admin/dashboard");
  return (
    <div className="min-h-screen bg-gray-100">
      <Navbar role={session.role} prenom={session.prenom} permissions={session.entreprise?.permissions || []} />
      <div className="flex">
        <Sidebar role={session.role} />
        <main className="flex-1 p-10">
          <AppsFraneoGroupe actuelle="rh" />
        </main>
      </div>
    </div>
  );
}
