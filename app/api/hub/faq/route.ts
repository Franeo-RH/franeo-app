import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { appelDuPortail } from "@/lib/hub";

export const dynamic = "force-dynamic";
// FAQ visible par tous les clients (les questions réservées à une entreprise restent gérées dans l'app). Thème = module.
const refus = () => NextResponse.json({ erreur: "Non autorisé" }, { status: 401 });
const t = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/** GET (portail) : FAQ par thème · POST { theme, question, reponse } · PUT { id, … } · DELETE ?id= */
export async function GET(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return refus();
  const l = await prisma.fAQ.findMany({ where: { entrepriseId: null }, orderBy: [{ module: "asc" }, { ordre: "asc" }, { createdAt: "asc" }] });
  return NextResponse.json({ themes: [...new Set(["Général", ...l.map((q) => q.module)])], faq: l.map((q) => ({ id: q.id, question: q.question, reponse: q.reponse, theme: q.module })) });
}
export async function POST(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return refus();
  const b = await request.json().catch(() => ({}));
  if (!t(b.question, 300) || !t(b.reponse, 5000)) return NextResponse.json({ erreur: "Question et réponse obligatoires." }, { status: 400 });
  const module = t(b.theme, 80) || "Général";
  await prisma.fAQ.create({ data: { module, question: t(b.question, 300), reponse: t(b.reponse, 5000), ordre: await prisma.fAQ.count({ where: { module, entrepriseId: null } }) } });
  return NextResponse.json({ succes: true });
}
export async function PUT(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return refus();
  const b = await request.json().catch(() => ({}));
  if (!t(b.question, 300) || !t(b.reponse, 5000)) return NextResponse.json({ erreur: "Question et réponse obligatoires." }, { status: 400 });
  const r = await prisma.fAQ.updateMany({ where: { id: String(b.id ?? ""), entrepriseId: null }, data: { module: t(b.theme, 80) || "Général", question: t(b.question, 300), reponse: t(b.reponse, 5000) } });
  return r.count ? NextResponse.json({ succes: true }) : NextResponse.json({ erreur: "Question introuvable" }, { status: 404 });
}
export async function DELETE(request: NextRequest) {
  if (!appelDuPortail(request.headers.get("authorization"))) return refus();
  await prisma.fAQ.deleteMany({ where: { id: request.nextUrl.searchParams.get("id") ?? "", entrepriseId: null } });
  return NextResponse.json({ succes: true });
}
