// Notification sur le téléphone des admins, envoyée par le portail FRANEO (Web Push) : l'app lui transmet l'alerte.
// Sans portail configuré (HUB_PORTAIL_URL, HUB_SECRET), rien ne se passe. N'empêche jamais l'action en cours.
export async function pousserPortail(app: string, m: { titre: string; texte?: string; lien?: string; tag?: string }) {
  const portail = (process.env.HUB_PORTAIL_URL || "").replace(/\/$/, "");
  const secret = process.env.HUB_SECRET || "";
  if (!portail || secret.length < 32 || portail.includes("localhost")) return;
  try {
    await fetch(`${portail}/api/notifications/push`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ app, titre: m.titre, texte: m.texte ?? "", lien: m.lien ?? "", tag: m.tag }),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // portail injoignable : l'e-mail reste envoyé
  }
}
