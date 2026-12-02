"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Etat = { identifiant: string | null; provisoireEnAttente: boolean; sansEmail: boolean; recuperation: boolean };

/** Mot de passe provisoire lisible : 4 lettres, 4 chiffres, 2 lettres (ex. Kmrt-4821-Pa) */
function genererProvisoire() {
  const l = "abcdefghjkmnpqrstuvwxyz", L = "ABCDEFGHJKLMNPQRSTUVWXYZ", c = "23456789";
  const pick = (s: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => s[x % s.length]).join("");
  return `${pick(L, 1)}${pick(l, 3)}-${pick(c, 4)}-${pick(L, 1)}${pick(l, 1)}`;
}
/** Identifiant proposé : prénom.nom sans accents, sinon l'e-mail de la fiche */
function identifiantPropose(email: string | null, prenom?: string, nom?: string) {
  if (email) return email.toLowerCase();
  const n = (v?: string) => (v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  return [n(prenom), n(nom)].filter(Boolean).join(".");
}

/**
 * Bloc de la fiche salarié : accès à l'espace salarié.
 * - Identifiant + mot de passe provisoire choisis ici (changement obligatoire à la première connexion)
 * - ou invitation par e-mail (le salarié choisit son mot de passe depuis le lien)
 * - couper / rétablir l'accès
 */
export default function EspaceSalarieFiche({
  salarieId,
  email,
  statut,
  prenom,
  nom,
}: {
  salarieId: string;
  email: string | null;
  statut: "aucun" | "actif" | "coupe";
  prenom?: string;
  nom?: string;
}) {
  const router = useRouter();
  const [chargement, setChargement] = useState(false);
  const [message, setMessage] = useState("");
  const [lien, setLien] = useState("");
  const [etat, setEtat] = useState<Etat | null>(null);
  const [formulaire, setFormulaire] = useState(false);
  const [identifiant, setIdentifiant] = useState("");
  const [mdp, setMdp] = useState("");
  const [aTransmettre, setATransmettre] = useState<{ identifiant: string; mdp: string } | null>(null);

  useEffect(() => {
    fetch(`/api/salaries/${salarieId}/espace`).then((r) => (r.ok ? r.json() : null)).then((d) => d && setEtat(d)).catch(() => {});
  }, [salarieId, statut]);

  function ouvrirFormulaire() {
    setIdentifiant(etat?.identifiant || identifiantPropose(email, prenom, nom));
    setMdp(genererProvisoire());
    setFormulaire(true);
    setMessage("");
    setATransmettre(null);
  }

  async function creerProvisoire(e: React.FormEvent) {
    e.preventDefault();
    setChargement(true);
    setMessage("");
    const res = await fetch(`/api/salaries/${salarieId}/espace`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifiant, motDePasse: mdp }) });
    const data = await res.json().catch(() => ({}));
    setChargement(false);
    if (!res.ok) { setMessage(`❌ ${data.erreur || "Erreur"}`); return; }
    setFormulaire(false);
    setATransmettre({ identifiant: data.identifiant, mdp });
    setMessage("✅ Accès prêt. Transmettez ces informations au salarié : il choisira son propre mot de passe à sa première connexion.");
    setEtat((x) => ({ identifiant: data.identifiant, provisoireEnAttente: true, sansEmail: !String(data.identifiant).includes("@"), recuperation: !!x?.recuperation && x.identifiant === data.identifiant }));
    router.refresh();
  }

  async function appeler(methode: "POST" | "DELETE") {
    if (methode === "DELETE" && !confirm("Couper l'accès de ce salarié à son espace ?")) return;
    setChargement(true);
    setMessage("");
    setATransmettre(null);
    const res = await fetch(`/api/salaries/${salarieId}/espace`, { method: methode });
    const data = await res.json().catch(() => ({}));
    setChargement(false);
    if (!res.ok) {
      setMessage(`❌ ${data.erreur || "Erreur"}`);
      return;
    }
    if (methode === "POST") {
      // Le lien n'est renvoyé que si l'e-mail n'a pas pu partir : on le propose alors à la copie
      setLien(data.mailEnvoye ? "" : data.lien || "");
      setMessage(data.mailEnvoye
        ? `✅ Invitation envoyée à ${data.email}. Le salarié choisit son mot de passe depuis le lien reçu.`
        : `⚠️ L'e-mail n'a pas pu partir. Copiez le lien ci-dessous et transmettez-le à ${data.email} (SMS, WhatsApp…).`);
    } else {
      setLien("");
      setMessage("Accès coupé.");
    }
    router.refresh();
  }

  const bouton = (label: string, action: () => void, fond: string) => (
    <button type="button" onClick={action} disabled={chargement} style={{ background: fond, color: "#ffffff", border: "none", borderRadius: "8px", padding: "9px 14px", fontWeight: 600, fontSize: "14px", cursor: "pointer", opacity: chargement ? 0.6 : 1 }}>
      {label}
    </button>
  );
  const champ = { border: "1px solid #d1d5db", borderRadius: "8px", padding: "8px 10px", fontSize: "14px", width: "100%", color: "#111827", background: "#ffffff" } as const;
  const parIdentifiant = !!etat?.sansEmail;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <p style={{ margin: 0, fontSize: "14px", color: "#4b5563" }}>
        {statut === "actif"
          ? "✅ Ce salarié a accès à son espace : il déclare ses congés et absences, vous les validez."
          : statut === "coupe"
            ? "⏸️ L'accès de ce salarié est coupé."
            : "Ce salarié n'a pas encore d'espace. Créez-lui un identifiant et un mot de passe provisoire, ou invitez-le par e-mail."}
      </p>

      {etat?.identifiant && statut !== "aucun" && (
        <p style={{ margin: 0, fontSize: "13px", color: "#374151" }}>
          Identifiant : <strong>{etat.identifiant}</strong>
          {etat.provisoireEnAttente && <span style={{ color: "#b45309" }}> · mot de passe provisoire pas encore changé</span>}
          {parIdentifiant && <span style={{ color: etat.recuperation ? "#15803d" : "#b45309" }}> · {etat.recuperation ? "e-mail de récupération renseigné" : "e-mail de récupération à renseigner à la première connexion"}</span>}
        </p>
      )}

      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        {statut === "aucun" && bouton("🔑 Créer l'accès (mot de passe provisoire)", ouvrirFormulaire, "#f97316")}
        {statut === "aucun" && email && bouton("✉️ Inviter par e-mail", () => appeler("POST"), "#4b5563")}
        {statut === "actif" && bouton("🔑 Nouveau mot de passe provisoire", ouvrirFormulaire, "#4b5563")}
        {statut === "actif" && !parIdentifiant && bouton("✉️ Renvoyer l'invitation", () => appeler("POST"), "#6b7280")}
        {statut === "actif" && bouton("Couper l'accès", () => appeler("DELETE"), "#ef4444")}
        {statut === "coupe" && bouton("Rétablir l'accès", () => (parIdentifiant ? ouvrirFormulaire() : appeler("POST")), "#16a34a")}
      </div>

      {formulaire && (
        <form onSubmit={creerProvisoire} style={{ display: "flex", flexDirection: "column", gap: "8px", background: "#fff7ed", borderRadius: "10px", padding: "12px" }}>
          <label style={{ fontSize: "13px", fontWeight: 600 }}>
            Identifiant de connexion
            <input value={identifiant} onChange={(e) => setIdentifiant(e.target.value.toLowerCase())} required style={champ} placeholder="jdupont ou prenom.nom@exemple.fr" autoComplete="off" />
          </label>
          <span style={{ fontSize: "12px", color: "#6b7280" }}>Son e-mail, ou un identifiant simple (lettres, chiffres, point, tiret). Sans e-mail, il devra ajouter un e-mail de récupération à sa première connexion.</span>
          <label style={{ fontSize: "13px", fontWeight: 600 }}>
            Mot de passe provisoire
            <span style={{ display: "flex", gap: "6px" }}>
              <input value={mdp} onChange={(e) => setMdp(e.target.value)} required minLength={10} style={champ} autoComplete="off" />
              <button type="button" onClick={() => setMdp(genererProvisoire())} style={{ border: "1px solid #d1d5db", borderRadius: "8px", background: "#fff", padding: "0 10px", cursor: "pointer" }} title="Générer">🎲</button>
            </span>
          </label>
          <span style={{ fontSize: "12px", color: "#6b7280" }}>10 caractères minimum, avec au moins une lettre et un chiffre. Le salarié devra le changer à sa première connexion.</span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="submit" disabled={chargement} style={{ background: "#f97316", color: "#ffffff", border: "none", borderRadius: "8px", padding: "9px 14px", fontWeight: 600, fontSize: "14px", cursor: "pointer", opacity: chargement ? 0.6 : 1 }}>{chargement ? "..." : "Enregistrer l'accès"}</button>
            <button type="button" onClick={() => setFormulaire(false)} style={{ background: "transparent", border: "none", color: "#6b7280", cursor: "pointer" }}>Annuler</button>
          </div>
        </form>
      )}

      {aTransmettre && (
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "10px", padding: "12px", fontSize: "14px" }}>
          <p style={{ margin: 0 }}>Identifiant : <strong>{aTransmettre.identifiant}</strong></p>
          <p style={{ margin: "4px 0 8px" }}>Mot de passe provisoire : <strong style={{ fontFamily: "monospace" }}>{aTransmettre.mdp}</strong></p>
          <button type="button" onClick={() => { navigator.clipboard?.writeText(`Votre accès à l'espace salarié Franeo\nIdentifiant : ${aTransmettre.identifiant}\nMot de passe provisoire : ${aTransmettre.mdp}\nVous choisirez votre propre mot de passe à la première connexion.`); setMessage("📋 Copié : envoyez-le au salarié (SMS, WhatsApp, remis en main propre…)."); }} style={{ background: "#111827", color: "#ffffff", border: "none", borderRadius: "8px", padding: "8px 12px", fontWeight: 600, fontSize: "13px", cursor: "pointer" }}>
            📋 Copier pour le salarié
          </button>
          <p style={{ margin: "8px 0 0", fontSize: "12px", color: "#6b7280" }}>Ce mot de passe ne sera plus affiché : copiez-le maintenant.</p>
        </div>
      )}

      {message && <p style={{ margin: 0, fontSize: "14px" }}>{message}</p>}
      {lien && (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <input readOnly value={lien} aria-label="Lien d'invitation" onFocus={(e) => e.target.select()} style={{ flex: "1 1 220px", minWidth: 0, border: "1px solid #d1d5db", borderRadius: "8px", padding: "8px", fontSize: "13px" }} />
          <button type="button" onClick={() => { navigator.clipboard?.writeText(lien); setMessage("📋 Lien copié : envoyez-le au salarié. Il est valable 7 jours."); }} style={{ background: "#111827", color: "#ffffff", border: "none", borderRadius: "8px", padding: "8px 12px", fontWeight: 600, fontSize: "13px", cursor: "pointer" }}>
            📋 Copier le lien
          </button>
        </div>
      )}
      <p style={{ margin: 0, fontSize: "12px", color: "#6b7280" }}>
        Le salarié se connecte sur la page de connexion habituelle de Franeo avec son identifiant. En cas d&apos;oubli, il reçoit un lien sur son e-mail (ou son e-mail de récupération).
      </p>
    </div>
  );
}
