/** Po tiek minučių be jokio veiksmo programa atsijungia ir paprašo slaptažodžio. */
export const IDLE_MINUTES = 15;

/**
 * Slapukas gyvuoja IDLE_MINUTES nuo paskutinio veiksmo; jam pasibaigus programa užrakinta.
 * Jį pratęsia tik vartotojo veiksmai (IdleLock), o ne foninės užklausos, pvz., kainų atnaujinimas.
 */
export const ACTIVE_COOKIE = "wealth-os-active";
/** El. paštas, kad atrakinant reikėtų įvesti tik slaptažodį. Įrašomas užrakinus, ištrinamas atsijungus. */
export const LOCKED_EMAIL_COOKIE = "wealth-os-locked-email";

export const activeCookieOptions = { path: "/", maxAge: IDLE_MINUTES * 60, sameSite: "lax" } as const;
