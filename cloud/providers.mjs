import { randomBytes, createHash } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
export function providers(env, origin, request = fetch) {
  const client =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? new OAuth2Client(
          env.GOOGLE_CLIENT_ID,
          env.GOOGLE_CLIENT_SECRET,
          origin + "/oauth",
        )
      : null;
  const google = client && {
    start() {
      const state = randomBytes(32).toString("hex"),
        verifier = randomBytes(48).toString("base64url"),
        nonce = randomBytes(32).toString("hex");
      const url = client.generateAuthUrl({
        scope: ["openid", "email"],
        state,
        nonce,
        prompt: "select_account",
        code_challenge_method: "S256",
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
      });
      return { url, cookie: [state, verifier, nonce].join(".") };
    },
    async complete(cookie, params) {
      const [state, codeVerifier, nonce] = cookie.split(".");
      if (
        !state ||
        !nonce ||
        !codeVerifier ||
        state !== params.get("state") ||
        !params.get("code")
      )
        throw Error("Login expired");
      const { tokens } = await client.getToken({
        code: params.get("code"),
        codeVerifier,
      });
      const data = (
        await client.verifyIdToken({
          idToken: tokens.id_token,
          audience: env.GOOGLE_CLIENT_ID,
        })
      ).getPayload();
      if (
        !data?.sub ||
        data.email_verified !== true ||
        data.nonce !== nonce ||
        !data.email
      )
        throw Error("Unverified identity");
      return data;
    },
  };
  async function deliver(email, subject, text) {
    const response = await request("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": env.BREVO_API_KEY,
        "Content-Type": "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        sender: { name: "KobaPair", email: env.MAIL_FROM },
        to: [{ email }],
        subject,
        textContent: text,
      }),
    });
    if (response.status !== 201 || !(await response.json()).messageId)
      throw Error("Mail delivery unavailable");
  }
  return { google, deliver };
}
// Public access requires an explicit server-side choice. Missing settings retain the pilot.
export function registrationPolicy(env, secure) {
  const mode = env.KOBA_REGISTRATION ?? "restricted";
  if (!["restricted", "public-google", "public-email-google"].includes(mode))
    throw Error("Unknown registration mode");
  const publicSignup = mode !== "restricted";
  const googleOnly = publicSignup
    ? mode === "public-google"
    : env.KOBA_FUNCTION === "1" || env.KOBA_GOOGLE_ONLY === "1";
  if (publicSignup && (env.KOBA_PILOT_EMAILS?.trim() || env.KOBA_GOOGLE_ONLY))
    throw Error("Remove conflicting pilot settings before public registration");
  if (publicSignup && (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET))
    throw Error("Public registration requires Google credentials");
  if (publicSignup && !googleOnly && (!env.BREVO_API_KEY || !env.MAIL_FROM))
    throw Error("Public email registration requires a verified sender");
  if (!publicSignup && secure && !env.KOBA_PILOT_EMAILS?.trim())
    throw Error("Restricted mode requires invited accounts");
  return { publicSignup, googleOnly };
}
export function checkConfig(env, secure) {
  if (!!env.GOOGLE_CLIENT_ID !== !!env.GOOGLE_CLIENT_SECRET)
    throw Error("Set both Google credentials");
  if ((env.BREVO_API_KEY || env.SMTP_URL) && !env.MAIL_FROM)
    throw Error("Set a verified sender");
  if (env.BREVO_API_KEY && env.SMTP_URL)
    throw Error("Choose one mail transport");
  if (env.DATABASE_URL && !secure)
    throw Error("Cloud databases require HTTPS mode");
  const { googleOnly, publicSignup } = registrationPolicy(env, secure);
  if (
    googleOnly &&
    (!env.GOOGLE_CLIENT_ID ||
      (!publicSignup && !env.KOBA_PILOT_EMAILS?.trim()) ||
      env.SMTP_URL ||
      env.BREVO_API_KEY)
  )
    throw Error("Invalid Google-only pilot");
  if (secure || env.NODE_ENV === "production" || env.KOBA_FUNCTION === "1") {
    if (
      !secure ||
      !env.DATABASE_URL ||
      !env.KOBA_KEY ||
      (!googleOnly && (!env.BREVO_API_KEY || !env.MAIL_FROM)) ||
      !env.GOOGLE_CLIENT_ID ||
      env.KOBA_PG_TEST
    )
      throw Error("Incomplete cloud configuration");
  }
}
