import "server-only";

export async function callTenderOutreach<T>(operation: string, input: object): Promise<T> {
  const base = process.env.TENDER_INTEL_OUTREACH_URL;
  const secret = process.env.SCHOOL_OUTREACH_BRIDGE_SECRET;
  if (!base || !secret || secret.length < 32) throw new Error("Outreach integration unavailable");
  const url = new URL("/api/internal/school-outreach", base);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Outreach integration unavailable");
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify({ operation, ...input }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Outreach integration unavailable");
  return response.json() as Promise<T>;
}
