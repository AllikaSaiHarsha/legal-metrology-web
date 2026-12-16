import { NextResponse } from "next/server";

export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function fail(error: unknown) {
  if (error instanceof HttpError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("Rounds request failed", error instanceof Error ? error.name : "unknown");
  if(process.env.NODE_ENV==="development"&&process.env.ROUNDS_LOCAL_DIAGNOSTICS==="1"&&error instanceof Error){
    console.error(error.stack?.split("\n").slice(1,4).join("\n"));
  }
  return NextResponse.json({ error: "The request could not be completed. Try again." }, { status: 500 });
}

export async function input(request: Request) {
  try {
    const value = await request.json();
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch { /* Return a consistent client response. */ }
  throw new HttpError(400, "Expected a JSON object");
}

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function string(value: unknown, label: string, max = 240) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new HttpError(400, "Invalid " + label);
  return value.trim();
}
