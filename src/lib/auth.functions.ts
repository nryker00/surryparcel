import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const USER_DOMAIN = "surrytax.internal";

function toEmail(username: string) {
  const u = username.trim().toLowerCase();
  // Existing accounts created with a real email can still sign in with it.
  if (u.includes("@")) return u;
  return `${u}@${USER_DOMAIN}`;
}

const schema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[a-zA-Z0-9._@-]+$/, "Username may only use letters, numbers, . _ -"),
  password: z.string().min(6).max(128),
  securityKey: z.string().min(1).max(256),
});

function checkKey(key: string) {
  const expected = process.env["SECURITY_KEY"];
  if (!expected) throw new Error("Security key is not configured yet.");
  // constant-time-ish compare
  if (key.length !== expected.length) throw new Error("Invalid security key.");
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) throw new Error("Invalid security key.");
}

async function passwordSignIn(email: string, password: string) {
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(process.env["SUPABASE_URL"]!, process.env["SUPABASE_PUBLISHABLE_KEY"]!, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error("Wrong username or password.");
  return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
}

export const signInWithKey = createServerFn({ method: "POST" })
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data }) => {
    checkKey(data.securityKey);
    return passwordSignIn(toEmail(data.username), data.password);
  });

export const signUpWithKey = createServerFn({ method: "POST" })
  .inputValidator((d) => schema.extend({ username: z.string().trim().min(3).max(32).regex(/^[a-zA-Z0-9._-]+$/, "Username may only use letters, numbers, . _ -") }).parse(d))
  .handler(async ({ data }) => {
    checkKey(data.securityKey);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = toEmail(data.username);
    const { error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: { username: data.username.trim().toLowerCase() },
    });
    if (error) {
      if (/already/i.test(error.message)) throw new Error("That username is taken.");
      throw new Error("Could not create account.");
    }
    return passwordSignIn(email, data.password);
  });
