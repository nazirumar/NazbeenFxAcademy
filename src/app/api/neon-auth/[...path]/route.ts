import { NextResponse } from "next/server";
import { neonAuth } from "@/lib/neon-auth";

/**
 * Neon Managed Auth proxy (additive identity surface).
 *
 * Mounted at /api/neon-auth rather than /api/auth because Auth.js owns the
 * latter. The SDK derives the upstream path from the catch-all segment, so the
 * full Better Auth API is reachable here (for example
 * `GET /api/neon-auth/get-session` returns `{ session, user }`).
 *
 * Application sign-in and authorization stay on Auth.js; see docs/neon.md.
 */

const handlers = neonAuth?.handler();

function notConfigured(): Response {
  return NextResponse.json(
    { error: "auth_not_configured", message: "Neon Auth is not provisioned for this deployment." },
    { status: 503 },
  );
}

type Context = { params: Promise<{ path: string[] }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  return handlers ? handlers.GET(request, context) : notConfigured();
}

export async function POST(request: Request, context: Context): Promise<Response> {
  return handlers ? handlers.POST(request, context) : notConfigured();
}

export async function PUT(request: Request, context: Context): Promise<Response> {
  return handlers ? handlers.PUT(request, context) : notConfigured();
}

export async function PATCH(request: Request, context: Context): Promise<Response> {
  return handlers ? handlers.PATCH(request, context) : notConfigured();
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  return handlers ? handlers.DELETE(request, context) : notConfigured();
}
