import { NextResponse } from "next/server";

// Debug endpoints are retired. Keep this response for old clients.
export async function GET() {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
