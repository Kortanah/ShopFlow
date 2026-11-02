import { NextResponse } from "next/server";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ message: "Hello, world!" });
}