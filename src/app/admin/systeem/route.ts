import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/adminSession";
import { SYSTEM_OVERVIEW_HTML } from "./overviewHtml";

// /admin/systeem: het systeemoverzicht, alleen na inloggen (noemt de accounts en
// dashboards). Een losse HTML-pagina met eigen opmaak, daarom een route en geen page.
export async function GET(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token || !verifySessionToken(token)) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  return new NextResponse(SYSTEM_OVERVIEW_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
