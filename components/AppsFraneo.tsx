import Image from "next/image";
import { APPS_FRANEO } from "@/lib/apps-franeo";

// Franeo Tréso, ajoutée aux liens rapides si la liste ne la contient pas encore (logo intégré)
const TRESO = { code: "TRESO", nom: "Franeo Tréso", description: "Factures, relances et trésorerie.", url: process.env.NEXT_PUBLIC_URL_TRESO || "https://treso.franeo-rh.com", couleur: "#ca8a04", fond: "#fefce8", logo: "data:image/png;base64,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" };
const LISTE = APPS_FRANEO.some((a) => a.code === "TRESO") ? APPS_FRANEO : [...APPS_FRANEO, TRESO];

/** Boutons vers les autres applications Franeo, chacun dans sa couleur (logos de même taille, même fond) */
export default function AppsFraneo({ compact = false }: { compact?: boolean }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${compact ? 150 : 200}px, 1fr))`, gap: "10px" }}>
      {LISTE.map((a) => (
        <a
          key={a.code}
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          style={{ display: "flex", alignItems: "center", gap: "10px", background: "#ffffff", border: `2px solid ${a.couleur}`, borderRadius: "14px", padding: compact ? "8px 10px" : "12px", textDecoration: "none", color: "#111827" }}
        >
          <span style={{ width: compact ? 34 : 44, height: compact ? 34 : 44, flexShrink: 0, borderRadius: "10px", background: a.fond, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Image src={a.logo} alt="" width={compact ? 26 : 34} height={compact ? 26 : 34} style={{ objectFit: "contain" }} />
          </span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 800, fontSize: compact ? "13px" : "15px", color: a.couleur }}>{a.nom} ↗</span>
            {!compact && <span style={{ display: "block", fontSize: "12px", color: "#6b7280" }}>{a.description}</span>}
          </span>
        </a>
      ))}
      <a href="/client/apps-franeo" style={{ display: "flex", alignItems: "center", justifyContent: "center", border: "2px dashed #f97316", borderRadius: "14px", padding: compact ? "8px 10px" : "12px", textDecoration: "none", color: "#c2410c", fontWeight: 800, fontSize: compact ? "13px" : "15px" }}>
        Nos apps : tout voir →
      </a>
    </div>
  );
}
