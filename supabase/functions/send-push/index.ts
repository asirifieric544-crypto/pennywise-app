import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type WebPushSubscription = {
  endpoint: string;
  expirationTime?: number | null;
  keys: { auth: string; p256dh: string };
};

type PushSubscriptionRow = {
  endpoint: string;
  subscription: WebPushSubscription;
};

const origins = (Deno.env.get("PENNYWISE_ALLOWED_ORIGINS") || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)
  .flatMap((origin) => {
    try {
      const parsed = new URL(origin);
      const isLocalDevelopment = parsed.protocol === "http:"
        && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
      if (parsed.protocol !== "https:" && !isLocalDevelopment) return [];
      return [parsed.origin];
    } catch {
      console.error("Ignoring an invalid PennyWise allowed origin.");
      return [];
    }
  });

function response(origin: string, status: number, payload: Record<string, unknown>) {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Vary": "Origin",
  });
  if (origins.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "authorization, x-client-info, x-supabase-api-version, apikey, content-type");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return new Response(status === 204 ? null : JSON.stringify(payload), { status, headers });
}

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin") || "";
  if (!origins.includes(origin)) return response(origin, 403, { error: "Origin is not allowed." });
  if (request.method === "OPTIONS") return response(origin, 204, {});
  if (request.method !== "POST") return response(origin, 405, { error: "Method not allowed." });

  const authorization = request.headers.get("Authorization") || "";
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return response(origin, 401, { error: "Sign-in is required." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    console.error("Push function secrets are incomplete.");
    return response(origin, 503, { error: "Push notifications are not configured." });
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: authError } = await authClient.auth.getUser(accessToken);
    if (authError || !userData.user) return response(origin, 401, { error: "Sign-in is invalid or expired." });

    const body = await request.json().catch(() => null);
    if (!body || (body.type !== "test" && body.type !== "budget-check")) {
      return response(origin, 400, { error: "Unsupported notification request." });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    let title = "PennyWise notifications are ready";
    let message = "Push notifications are enabled for this account.";
    let alertKey: { month: string; threshold: number } | null = null;

    if (body.type === "budget-check") {
      const month = typeof body.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(body.month)
        ? body.month
        : "";
      if (!month) return response(origin, 400, { error: "A valid budget month is required." });

      const [{ data: budget, error: budgetError }, { data: expenses, error: expenseError }] = await Promise.all([
        admin.from("monthly_budgets").select("amount").eq("user_id", userData.user.id).eq("month", month).maybeSingle(),
        admin.from("transactions").select("amount").eq("user_id", userData.user.id)
          .eq("type", "expense").gte("date", `${month}-01`).lt("date", nextMonth(month)),
      ]);
      if (budgetError) throw budgetError;
      if (expenseError) throw expenseError;
      if (!budget || !expenses) return response(origin, 200, { sent: 0 });

      const limit = Number(budget.amount);
      const spent = expenses.reduce((total, transaction) => total + Number(transaction.amount), 0);
      const threshold = spent >= limit ? 100 : spent >= limit * 0.8 ? 80 : 0;
      if (!threshold) return response(origin, 200, { sent: 0 });

      const { data: subscriptions, error: subscriptionError } = await admin.from("push_subscriptions")
        .select("endpoint").eq("user_id", userData.user.id).limit(1);
      if (subscriptionError) throw subscriptionError;
      if (!subscriptions?.length) return response(origin, 200, { sent: 0 });

      alertKey = { month, threshold };
      const { error: claimError } = await admin.from("budget_notification_state").insert({
        user_id: userData.user.id,
        month,
        threshold,
      });
      if (claimError?.code === "23505") return response(origin, 200, { sent: 0 });
      if (claimError) throw claimError;

      title = threshold === 100 ? "Monthly budget reached" : "Budget reminder";
      message = threshold === 100
        ? `You have reached your ${month} spending limit.`
        : `You have used at least 80% of your ${month} spending limit.`;
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    const { data: subscriptions, error: subscriptionError } = await admin.from("push_subscriptions")
      .select("endpoint,subscription").eq("user_id", userData.user.id);
    if (subscriptionError) throw subscriptionError;
    if (!subscriptions?.length) {
      if (alertKey) {
        await admin.from("budget_notification_state").delete()
          .eq("user_id", userData.user.id).eq("month", alertKey.month).eq("threshold", alertKey.threshold);
      }
      return response(origin, 200, { sent: 0 });
    }

    const payload = JSON.stringify({ title, body: message, url: "./" });
    const outcomes = await Promise.allSettled((subscriptions as PushSubscriptionRow[]).map((row) =>
      webpush.sendNotification(row.subscription, payload, { TTL: 60, urgency: "normal" })
    ));
    const staleEndpoints = outcomes.flatMap((outcome, index) => {
      if (outcome.status === "rejected"
        && outcome.reason && [404, 410].includes(Number(outcome.reason.statusCode))) {
        return [(subscriptions as PushSubscriptionRow[])[index].endpoint];
      }
      return [];
    });
    if (staleEndpoints.length) {
      await admin.from("push_subscriptions").delete()
        .eq("user_id", userData.user.id).in("endpoint", staleEndpoints);
    }

    const sent = outcomes.filter((outcome) => outcome.status === "fulfilled").length;
    if (sent === 0) {
      if (alertKey) {
        await admin.from("budget_notification_state").delete()
          .eq("user_id", userData.user.id).eq("month", alertKey.month).eq("threshold", alertKey.threshold);
      }
      console.error("Push delivery failed for every subscription.", { attempted: outcomes.length });
      return response(origin, 502, { error: "Push delivery failed." });
    }
    return response(origin, 200, { sent });
  } catch (error) {
    console.error("PennyWise push request failed:", error);
    return response(origin, 500, { error: "Push request failed." });
  }
});

function nextMonth(month: string) {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, value, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
