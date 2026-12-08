import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isAdminEmail } from "@/lib/admin";
import { callTenderOutreach } from "@/lib/tender-outreach";

const supabaseAuth = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "Необхідна авторизація" }, { status: 401 });

  const { data: userData } = await supabaseAuth.auth.getUser(token);
  if (!userData?.user || !isAdminEmail(userData.user.email)) {
    return NextResponse.json({ error: "Доступ заборонено" }, { status: 403 });
  }

  const { searchParams } = request.nextUrl;
  const region = searchParams.get("region");
  const search = searchParams.get("search");
  const onlyNotSent = searchParams.get("onlyNotSent") === "true";
  const page = parseInt(searchParams.get("page") ?? "0", 10);

  if (!Number.isInteger(page) || page < 0 || page > 10000) {
    return NextResponse.json({ error: "Некоректна сторінка" }, { status: 400 });
  }
  try {
    const data = await callTenderOutreach("list", { region, search, onlyNotSent, page });
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Дані шкіл тимчасово недоступні" }, { status: 502 });
  }
}
