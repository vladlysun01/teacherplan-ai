import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isAdminEmail } from "@/lib/admin";
import { callTenderOutreach } from "@/lib/tender-outreach";

const supabaseAuth = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const RESEND_API_KEY = process.env.RESEND_API_KEY!;
const FROM_EMAIL = process.env.OUTREACH_FROM_EMAIL ?? "onboarding@resend.dev";

function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? "");
}

async function sendEmail(to: string, subject: string, html: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to, subject, html }),
  });
  if (!res.ok) {
    throw new Error(`Помилка доставки (${res.status})`);
  }
}

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "Необхідна авторизація" }, { status: 401 });

  const { data: userData } = await supabaseAuth.auth.getUser(token);
  if (!userData?.user || !isAdminEmail(userData.user.email)) {
    return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  }

  const { buyerIds, subject, bodyHtml } = await request.json();
  if (!Array.isArray(buyerIds) || buyerIds.length === 0 || buyerIds.some((id) => typeof id !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
    return NextResponse.json({ error: "Не обрано жодної школи" }, { status: 400 });
  }
  if (typeof subject !== "string" || typeof bodyHtml !== "string" || !subject || !bodyHtml || subject.length > 500 || bodyHtml.length > 100000) {
    return NextResponse.json({ error: "Тема й текст листа обов'язкові" }, { status: 400 });
  }
  if (buyerIds.length > 250) {
    return NextResponse.json({ error: "За раз можна не більше 250 — розбий на кілька пачок" }, { status: 400 });
  }

  type School = { id: string; name: string; contact_name: string | null; contact_email: string | null };
  let schools: School[];
  try {
    ({ schools } = await callTenderOutreach<{ schools: School[] }>("recipients", { buyerIds }));
  } catch {
    return NextResponse.json({ error: "Дані шкіл тимчасово недоступні" }, { status: 502 });
  }

  const results: { buyerId: string; email: string; status: "sent" | "failed"; error?: string }[] = [];

  for (const school of schools ?? []) {
    if (!school.contact_email) {
      results.push({ buyerId: school.id, email: "", status: "failed", error: "Немає email" });
      continue;
    }
    const vars = { contact_name: school.contact_name ?? "Пані/Пане", school_name: school.name };
    try {
      await sendEmail(school.contact_email, fillTemplate(subject, vars), fillTemplate(bodyHtml, vars));
      results.push({ buyerId: school.id, email: school.contact_email, status: "sent" });
    } catch (err: any) {
      results.push({ buyerId: school.id, email: school.contact_email, status: "failed", error: err.message });
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  let logSaved = true;
  try {
    await callTenderOutreach("record", {
      items: results.filter((r) => r.email).map(({ buyerId, status }) => ({ buyerId, status })),
    });
  } catch {
    logSaved = false;
  }

  const sentCount = results.filter((r) => r.status === "sent").length;
  return NextResponse.json({ sentCount, failedCount: results.length - sentCount, results, logSaved });
}
