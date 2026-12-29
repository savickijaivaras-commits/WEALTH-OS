import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { ACTIVE_COOKIE, activeCookieOptions } from "@/lib/idle-lock";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = ["signup", "recovery", "email", "email_change", "invite", "magiclink"];

/**
 * El. laiškų nuorodos: standartinis PKCE ?code= arba ?token_hash=&type= (savas laiško šablonas).
 * `next` priimamas tik iš sąrašo, kad nuoroda negalėtų nukreipti į svetimą svetainę.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = params.get("next") === "/update-password" ? "/update-password" : "/dashboard";
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = OTP_TYPES.find((t) => t === params.get("type"));

  const supabase = await createClient();
  let failed = true;
  if (code) failed = Boolean((await supabase.auth.exchangeCodeForSession(code)).error);
  else if (tokenHash && type) {
    failed = Boolean((await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error);
  }
  if (!failed) (await cookies()).set(ACTIVE_COOKIE, "1", activeCookieOptions);
  redirect(failed ? "/login?error=link" : next);
}
