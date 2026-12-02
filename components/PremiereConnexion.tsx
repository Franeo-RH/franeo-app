"use client";

import { useState } from "react";

/** Première connexion d'un salarié : nouveau mot de passe obligatoire, et e-mail de récupération s'il n'a pas d'e-mail */
export default function PremiereConnexion({ prenom, identifiant, besoinRecuperation }: { prenom: string; identifiant: string; besoinRecuperation: boolean }) {
  const [mdp, setMdp] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [recup, setRecup] = useState("");
  const [erreur, setErreur] = useState("");
  const [chargement, setChargement] = useState(false);

  async function valider(e: React.FormEvent) {
    e.preventDefault();
    setErreur("");
    if (mdp !== confirmation) { setErreur("Les deux mots de passe ne sont pas identiques."); return; }
    setChargement(true);
    const res = await fetch("/api/espace-salarie/premiere-connexion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nouveauMotDePasse: mdp, emailRecuperation: recup }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setErreur(data.erreur || "Erreur"); setChargement(false); return; }
    window.location.reload();
  }

  const champ = "w-full border rounded-lg px-4 py-3 text-black bg-white";
  return (
    <main className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      <form onSubmit={valider} className="bg-white rounded-xl shadow p-8 w-full max-w-md flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-bold">Bienvenue {prenom} 👋</h1>
          <p className="text-gray-600 mt-2 text-sm">Vous vous êtes connecté avec un mot de passe provisoire (identifiant <strong>{identifiant}</strong>). Choisissez votre propre mot de passe pour accéder à votre espace.</p>
        </div>
        <label className="text-sm font-semibold">Nouveau mot de passe
          <input type="password" value={mdp} onChange={(e) => setMdp(e.target.value)} className={champ} required minLength={10} autoComplete="new-password" />
        </label>
        <label className="text-sm font-semibold">Confirmation
          <input type="password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className={champ} required minLength={10} autoComplete="new-password" />
        </label>
        <p className="text-xs text-gray-500 -mt-2">10 caractères minimum, avec au moins une lettre et un chiffre.</p>
        {besoinRecuperation && (
          <>
            <label className="text-sm font-semibold">E-mail de récupération
              <input type="email" value={recup} onChange={(e) => setRecup(e.target.value)} className={champ} required placeholder="votre@email.fr" autoComplete="email" />
            </label>
            <p className="text-xs text-gray-500 -mt-2">Obligatoire. Il sert uniquement à recevoir un lien si vous oubliez votre mot de passe : vous continuez à vous connecter avec votre identifiant.</p>
          </>
        )}
        {erreur && <p className="text-red-600 text-sm" role="alert">{erreur}</p>}
        <button type="submit" disabled={chargement} className="bg-orange-500 text-white rounded-lg py-3 font-semibold hover:bg-orange-600 transition disabled:opacity-60">{chargement ? "..." : "Enregistrer et accéder à mon espace"}</button>
      </form>
    </main>
  );
}
