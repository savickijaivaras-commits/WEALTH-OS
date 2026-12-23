import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "./env";

const GUEST_ONLY = ["/login", "/register", "/forgot-password"];
const PUBLIC = [...GUEST_ONLY, "/auth/callback", "/setup"];

/** Atnaujina sesiją ir nukreipia neprisijungusius. Tikroji duomenų apsauga – RLS ir requireSession(). */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const env = supabaseEnv();
  if (!env) {
    return pathname === "/setup" ? NextResponse.next() : NextResponse.redirect(new URL("/setup", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);

  const redirectTo = (path: string) => {
    const redirectResponse = NextResponse.redirect(new URL(path, request.url));
    // Atnaujinti sesijos slapukai turi pasiekti naršyklę ir nukreipimo atveju.
    for (const cookie of response.cookies.getAll()) redirectResponse.cookies.set(cookie);
    redirectResponse.headers.set("Cache-Control", "private, no-store");
    return redirectResponse;
  };

  if (!signedIn && !PUBLIC.includes(pathname)) return redirectTo("/login");
  if (signedIn && GUEST_ONLY.includes(pathname)) return redirectTo("/dashboard");
  return response;
}
