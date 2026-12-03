import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appelDuPortail } from "@/lib/hub";

export const dynamic = "force-dynamic";

/** GET ?id=<entreprise> (portail) : le logo enregistré par le client, en image (404 s'il n'en a pas) */
export async function GET(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return NextResponse.json({ erreur: "Non autorisé" }, { status: 401 });
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^[\w-]{1,80}$/.test(id)) return NextResponse.json({ erreur: "Identifiant invalide" }, { status: 400 });
  const l = await prisma.logoEntreprise.findUnique({ where: { entrepriseId: id }, select: { data: true } });
  const m = l ? /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(l.data) : null;
  if (!m) return NextResponse.json({ erreur: "Pas de logo" }, { status: 404 });
  return new NextResponse(new Uint8Array(Buffer.from(m[2], "base64")), { headers: { "Content-Type": m[1], "Cache-Control": "private, max-age=3600" } });
}
