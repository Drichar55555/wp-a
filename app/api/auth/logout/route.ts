import { NextResponse } from "next/server";
import { clearStudentCookie } from "@/lib/auth";
import { clearFormalSessionCookie } from "@/lib/server/formal-session";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(clearStudentCookie());
  response.cookies.set(clearFormalSessionCookie());
  return response;
}
