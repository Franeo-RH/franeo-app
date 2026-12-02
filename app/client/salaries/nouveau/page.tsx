"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Sidebar from "@/components/Sidebar";
import { ChampsRoleRH, ChoixOrganisation, type RoleRH } from "@/components/ChampsRoleRH";
import ModaleSurcout from "@/components/ModaleSurcout";
import type { Surcout } from "@/lib/surcout";
import { TYPES_RAPPEL, formaterDateFR } from "@/lib/rappels";
import { aDroit } from "@/lib/droits";

/** Mot de passe provisoire lisible (ex. Kmrt-4821-Pa) */
function genererProvisoire() {
  const l = "abcdefghjkmnpqrstuvwxyz", L = "ABCDEFGHJKLMNPQRSTUVWXYZ", c = "23456789";
  const pick = (s: string, n: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => s[x % s.length]).join("");
  return `${pick(L, 1)}${pick(l, 3)}-${pick(c, 4)}-${pick(L, 1)}${pick(l, 1)}`;
}
/** Identifiant proposé : son e-mail, sinon prenom.nom sans accents */
function identifiantPropose(email: string, prenom: string, nom: string) {
  if (email.trim()) return email.trim().toLowerCase();
  const n = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  return [n(prenom), n(nom)].filter(Boolean).join(".");
}

const ONGLETS = ["Infos personnelles", "Poste", "Salaire", "Documents & échéances"];

type RappelSaisi = { type: string; libelle: string; dateEcheance: string };

export default function NouveauSalarie() {
  const router = useRouter();
  const [onglet, setOnglet] = useState(0);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");
  const [surcout, setSurcout] = useState<Surcout | null>(null);
  const [prenom, setPrenom] = useState("");
  const [permissions, setPermissions] = useState<string[]>([]);
  const [demo, setDemo] = useState(false);
  const [creerAcces, setCreerAcces] = useState(false);
  // Accès : identifiant + mot de passe provisoire (par défaut) ou invitation par e-mail
  const [modeAcces, setModeAcces] = useState<"provisoire" | "email">("provisoire");
  const [identifiantAcces, setIdentifiantAcces] = useState("");
  const [mdpAcces, setMdpAcces] = useState("");
  const [copie, setCopie] = useState(false);

  const [rh, setRh] = useState<RoleRH>({ roleRH: "SALARIE", managerId: "", voitSalairesEquipe: false, saisieVariables: false });
  const [form, setForm] = useState({
    matricule: "",
    nom: "", prenom: "", email: "", telephone: "",
    dateNaissance: "", lieuNaissance: "", nationalite: "",
    numeroSecuriteSociale: "", rue: "", codePostal: "", ville: "", pays: "",
    poste: "", typeContrat: "", dateDebut: "", dateFin: "",
    heuresHebdomadaires: "", manager: "", etablissement: "", service: "", soldeConges: "", conventionCollective: "",
    categorie: "", coefficient: "", position: "", iban: "",
    salaireMensuel: "", salaireAnnuel: "", primes: "", avantages: "",
  });

  // Échéances saisies avant l'enregistrement
  const [rappels, setRappels] = useState<RappelSaisi[]>([]);
  const [nouveau, setNouveau] = useState<RappelSaisi>({ type: TYPES_RAPPEL[0].code, libelle: "", dateEcheance: "" });
  const [erreurRappel, setErreurRappel] = useState("");

  useEffect(() => {
    fetch("/api/me").then(r => r.json()).then(data => {
      if (data.prenom) setPrenom(data.prenom);
      if (data.permissions) setPermissions(data.permissions);
    });
    fetch("/api/demo/statut").then(r => r.json()).then(d => setDemo(!!d.demo)).catch(() => {});
  }, []);

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  function ajouterRappel() {
    setErreurRappel("");
    if (!nouveau.dateEcheance) return setErreurRappel("Choisissez une date d'échéance.");
    if (nouveau.type === "AUTRE" && !nouveau.libelle.trim()) return setErreurRappel("Précisez le libellé de l'échéance.");
    setRappels([...rappels, nouveau]);
    setNouveau({ type: TYPES_RAPPEL[0].code, libelle: "", dateEcheance: "" });
  }

  async function handleSubmit() {
    await envoyer(false);
  }

  async function envoyer(accepteSurcout: boolean) {
    setChargement(true);
    setErreur("");
    const res = await fetch("/api/salaries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form, ...(demo ? {} : rh), rappels, accepteSurcout,
        creerAcces: creerAcces && (modeAcces === "provisoire" ? !!identifiantAcces.trim() && !!mdpAcces : !!form.email.trim()),
        accesProvisoire: creerAcces && modeAcces === "provisoire" ? { identifiant: identifiantAcces, motDePasse: mdpAcces } : undefined,
      }),
    });
    // Supplément : on demande l'accord du client
    if (res.status === 402) {
      const data = await res.json();
      if (data.surcoutRequis) {
        setSurcout(data.surcout);
        setChargement(false);
        return;
      }
    }
    if (!res.ok) {
      const data = await res.json();
      const message = data.erreur || "Une erreur est survenue";
      setErreur(message);
      if (message.toLowerCase().includes("matricule")) setOnglet(0);
      setChargement(false);
      setSurcout(null);
      return;
    }
    setSurcout(null);
    // Client « paie » : c'est une demande, envoyée au gestionnaire
    const retour = await res.json().catch(() => ({}));
    if (retour.demande) {
      router.push("/client/salaries/demandes?envoyee=1");
      return;
    }
    // Accès demandé mais pas parti (ou accès provisoire créé) : on ouvre la fiche du salarié
    if (retour.acces && (!retour.acces.envoye || modeAcces === "provisoire") && retour.salarie?.id) {
      setErreur(retour.acces.message);
      router.push(`/client/salaries/${retour.salarie.id}`);
      return;
    }
    router.push("/client/salaries");
  }

  // Case « Créer un accès » : entreprise avec l'espace salarié et compte autorisé à gérer les accès
  const accesPossible = !demo && aDroit(permissions, "espace.gerer");

  // Champ de saisie, ou bloc gris verrouillé dans la version démo
  function champ(label: string, name: keyof typeof form, type = "text", libre = false) {
    if (demo && !libre) return <Verrou key={name} label={label} />;
    return <Field key={name} label={label} name={name} value={form[name]} onChange={handleChange} type={type} />;
  }

  return (
    <div className="min-h-screen bg-gray-100">
      <Navbar role="CLIENT" prenom={prenom} permissions={permissions} />
      <div className="flex">
        <Sidebar role="CLIENT" />
        <main className="flex-1 p-10">
          <div className="bg-white rounded-xl shadow p-8 mb-6">
            <h1 className="text-3xl font-bold">➕ Ajouter un salarié</h1>
            {!demo && <p className="text-gray-500 mt-1">Avec une formule paie, l'ajout est validé par FRANEO RH avant la création du salarié. Sans formule paie, le salarié est créé tout de suite.</p>}
            {demo && (
              <p className="text-sm text-blue-600 mt-2">
                🧪 Version démo : seuls le prénom, le poste, les dates de début et de fin et le salaire sont modifiables. Maximum 30 salariés.
              </p>
            )}
          </div>
          <div className="flex gap-2 mb-6">
            {ONGLETS.map((o, i) => (
              <button
                key={i}
                onClick={() => setOnglet(i)}
                className={`px-5 py-2 rounded-lg font-semibold transition ${onglet === i ? "bg-orange-500 text-white" : "bg-white text-black hover:bg-gray-100"}`}
              >
                {o}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-xl shadow p-8">
            {onglet === 0 && (
              <div className="grid grid-cols-2 gap-6">
                <div className="col-span-2">
                  {champ("Matricule", "matricule")}
                  {!demo && <p className="text-xs text-gray-400 mt-1">Facultatif. Doit être unique dans l&apos;entreprise.</p>}
                </div>
                {champ("Nom *", "nom")}
                {champ("Prénom *", "prenom", "text", true)}
                {champ("Email", "email", "email")}
                {champ("Téléphone", "telephone")}
                {champ("Date de naissance", "dateNaissance", "date")}
                {champ("Lieu de naissance", "lieuNaissance")}
                {champ("Nationalité", "nationalite")}
                {champ("N° sécurité sociale", "numeroSecuriteSociale")}
                {champ("Rue", "rue")}
                {champ("Code postal", "codePostal")}
                {champ("Ville", "ville")}
                {champ("Pays", "pays")}
                {accesPossible && (
                  <label className="col-span-2 flex items-start gap-3 rounded-lg border border-orange-200 bg-orange-50 p-4 cursor-pointer">
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-orange-500" checked={creerAcces} onChange={(e) => { setCreerAcces(e.target.checked); if (e.target.checked && modeAcces === "provisoire") { if (!identifiantAcces) setIdentifiantAcces(identifiantPropose(form.email, form.prenom, form.nom)); if (!mdpAcces) setMdpAcces(genererProvisoire()); } }} />
                    <span>
                      <span className="font-semibold">Créer un accès à l&apos;espace salarié</span>
                      <span className="block text-sm text-gray-600">
                        Il pourra déclarer ses absences et congés, consulter ses documents et ses relevés.
                      </span>
                      {creerAcces && (
                        <span className="block mt-3 space-y-2" onClick={(e) => e.preventDefault()}>
                          <span className="flex gap-4 text-sm">
                            <span className="flex items-center gap-1 cursor-pointer" onClick={() => { setModeAcces("provisoire"); if (!identifiantAcces) setIdentifiantAcces(identifiantPropose(form.email, form.prenom, form.nom)); if (!mdpAcces) setMdpAcces(genererProvisoire()); }}>
                              <input type="radio" readOnly checked={modeAcces === "provisoire"} className="accent-orange-500" /> Identifiant + mot de passe provisoire
                            </span>
                            <span className="flex items-center gap-1 cursor-pointer" onClick={() => setModeAcces("email")}>
                              <input type="radio" readOnly checked={modeAcces === "email"} className="accent-orange-500" /> Invitation par e-mail
                            </span>
                          </span>
                          {modeAcces === "provisoire" ? (
                            <span className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input value={identifiantAcces} onChange={(e) => setIdentifiantAcces(e.target.value.toLowerCase())} onClick={(e) => e.stopPropagation()} placeholder="Identifiant (ex. jdupont)" className="border rounded-lg px-3 py-2 text-sm bg-white" autoComplete="off" />
                              <span className="flex gap-1">
                                <input value={mdpAcces} onChange={(e) => setMdpAcces(e.target.value)} onClick={(e) => e.stopPropagation()} placeholder="Mot de passe provisoire" className="border rounded-lg px-3 py-2 text-sm bg-white flex-1 min-w-0" autoComplete="off" />
                                <button type="button" onClick={(e) => { e.stopPropagation(); setMdpAcces(genererProvisoire()); }} className="border rounded-lg px-2 bg-white" title="Générer">🎲</button>
                              </span>
                              <span className="sm:col-span-2 flex flex-wrap items-center gap-2 text-xs text-gray-600">
                                Son e-mail ou un identifiant simple. 10 caractères minimum pour le mot de passe (lettres et chiffres). Le salarié le changera à sa première connexion{!form.email.trim() ? " et ajoutera un e-mail de récupération" : ""}.
                                <button type="button" onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(`Votre accès à l'espace salarié Franeo\nIdentifiant : ${identifiantAcces}\nMot de passe provisoire : ${mdpAcces}\nVous choisirez votre propre mot de passe à la première connexion.`); setCopie(true); }} className="font-semibold text-orange-700 underline">{copie ? "✓ Copié" : "📋 Copier pour le salarié"}</button>
                              </span>
                            </span>
                          ) : !form.email.trim() ? (
                            <span className="block text-sm text-amber-700">Renseignez son e-mail ci-dessus pour lui envoyer l&apos;invitation.</span>
                          ) : null}
                        </span>
                      )}
                    </span>
                  </label>
                )}
              </div>
            )}

            {onglet === 1 && (
              <div className="grid grid-cols-2 gap-6">
                {champ("Poste *", "poste", "text", true)}
                {demo ? (
                  <Verrou label="Type de contrat" />
                ) : (
                  <div>
                    <label className="block text-sm font-semibold mb-1">Type de contrat</label>
                    <select name="typeContrat" value={form.typeContrat} onChange={handleChange} className="w-full border rounded-lg px-4 py-3">
                      <option value="">Sélectionner...</option>
                      <option value="CDI">CDI</option>
                      <option value="CDD">CDD</option>
                      <option value="Alternance">Alternance</option>
                      <option value="Stage">Stage</option>
                      <option value="Intérim">Intérim</option>
                    </select>
                  </div>
                )}
                {champ("Date de début", "dateDebut", "date", true)}
                {champ("Date de fin", "dateFin", "date", true)}
                {champ("Heures hebdomadaires", "heuresHebdomadaires", "number")}
                
                {demo ? <Verrou label="Établissement" /> : <ChoixOrganisation type="etablissement" valeur={form.etablissement} onChange={(v) => setForm({ ...form, etablissement: v })} />}
                {demo ? <Verrou label="Service" /> : <ChoixOrganisation type="service" valeur={form.service} onChange={(v) => setForm({ ...form, service: v })} />}
                {champ("Convention collective", "conventionCollective")}
                {champ("Catégorie", "categorie")}
                {champ("Coefficient", "coefficient")}
                  {champ("Position", "position")}
                  {!demo && <ChampsRoleRH valeur={rh} onChange={setRh} />}
              </div>
            )}

            {onglet === 2 && (
              <div className="grid grid-cols-2 gap-6">
                {champ("Salaire mensuel (€)", "salaireMensuel", "number", true)}
                {champ("Salaire annuel (€)", "salaireAnnuel", "number", true)}
                {champ("Primes (€)", "primes", "number")}
                {champ("Avantages", "avantages")}
                  {champ("RIB (IBAN)", "iban")}
              </div>
            )}

            {onglet === 3 && (
              <div>
                <p className="text-gray-500 text-sm mb-4">
                  Aucun document à envoyer : notez simplement les dates à ne pas oublier (avenant, titre de séjour, visite médicale…).
                  Elles s&apos;afficheront sur votre tableau de bord.
                </p>

                <div className="grid grid-cols-4 gap-3 items-end mb-3">
                  <div>
                    <label className="block text-sm font-semibold mb-1">Type</label>
                    <select
                      value={nouveau.type}
                      onChange={(e) => setNouveau({ ...nouveau, type: e.target.value })}
                      className="w-full border rounded-lg px-3 py-3"
                    >
                      {TYPES_RAPPEL.map((t) => (
                        <option key={t.code} value={t.code}>{t.icone} {t.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">{nouveau.type === "AUTRE" ? "Libellé *" : "Précision"}</label>
                    <input
                      value={nouveau.libelle}
                      onChange={(e) => setNouveau({ ...nouveau, libelle: e.target.value })}
                      className="w-full border rounded-lg px-3 py-3"
                      placeholder="Facultatif"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Date d&apos;échéance *</label>
                    <input
                      type="date"
                      value={nouveau.dateEcheance}
                      onChange={(e) => setNouveau({ ...nouveau, dateEcheance: e.target.value })}
                      className="w-full border rounded-lg px-3 py-3"
                    />
                  </div>
                  <button onClick={ajouterRappel} className="bg-orange-500 text-white px-4 py-3 rounded-lg font-semibold hover:bg-orange-600 transition">
                    ➕ Ajouter
                  </button>
                </div>
                {erreurRappel && <p className="text-red-500 text-sm mb-3">{erreurRappel}</p>}

                {rappels.length === 0 ? (
                  <p className="text-gray-400 text-sm">Aucune échéance pour le moment.</p>
                ) : (
                  <ul className="divide-y border rounded-lg">
                    {rappels.map((r, i) => {
                      const t = TYPES_RAPPEL.find((x) => x.code === r.type);
                      return (
                        <li key={i} className="flex justify-between items-center px-4 py-3 text-sm">
                          <span>
                            {t?.icone} <strong>{t?.label}</strong>
                            {r.libelle ? ` — ${r.libelle}` : ""} · {formaterDateFR(r.dateEcheance)}
                          </span>
                          <button onClick={() => setRappels(rappels.filter((_, k) => k !== i))} className="text-red-500 hover:underline">
                            Retirer
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          {erreur && <p className="text-red-500 mt-4">{erreur}</p>}
          <div className="flex justify-between mt-6">
            <button
              onClick={() => setOnglet(Math.max(0, onglet - 1))}
              disabled={onglet === 0}
              className="bg-white border px-6 py-3 rounded-lg font-semibold disabled:opacity-30"
            >
              ← Précédent
            </button>
            <div className="flex gap-3">
              <button onClick={handleSubmit} disabled={chargement} className="bg-orange-500 text-white px-6 py-3 rounded-lg font-semibold hover:bg-orange-600 transition">
                {chargement ? "Enregistrement..." : "✅ Enregistrer"}
              </button>
              {onglet < ONGLETS.length - 1 && (
                <button onClick={() => setOnglet(onglet + 1)} className="bg-black text-white px-6 py-3 rounded-lg font-semibold hover:bg-gray-800 transition">
                  Suivant →
                </button>
              )}
            </div>
          </div>
        </main>
      </div>
      {surcout && (
        <ModaleSurcout
          surcout={surcout}
          chargement={chargement}
          onAnnuler={() => { setSurcout(null); setChargement(false); }}
          onAccepter={() => envoyer(true)}
        />
      )}
    </div>
  );
}

function Field({ label, name, value, onChange, type = "text" }: {
  label: string; name: string; value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-semibold mb-1">{label}</label>
      <input type={type} name={name} value={value} onChange={onChange} className="w-full border rounded-lg px-4 py-3" />
    </div>
  );
}

function Verrou({ label }: { label: string }) {
  return (
    <div>
      <label className="block text-sm font-semibold mb-1 text-gray-400">{label}</label>
      <div className="w-full rounded-lg px-4 py-3 bg-gray-200 text-gray-500 text-sm cursor-not-allowed select-none">
        🔒 Non disponible dans la version démo
      </div>
    </div>
  );
}
