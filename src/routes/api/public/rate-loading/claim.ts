// Worker queue endpoint: claim the next Rate Loading job.
// Authenticated by a shared worker token; never reachable from the browser UI.
import { createFileRoute } from "@tanstack/react-router";

function unauthorized() {
  return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: { "content-type": "application/json" },
  });
}

export const Route = createFileRoute("/api/public/rate-loading/claim")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("x-worker-token") ?? "";
        const expected = process.env["RATE_LOADING_WORKER_TOKEN"] ?? "";
        if (!expected || token.length !== expected.length || token !== expected)
          return unauthorized();

        const body = (await request.json().catch(() => ({}))) as {
          workerId?: string;
          leaseSeconds?: number;
        };
        const workerId = (body.workerId ?? "worker").slice(0, 64);
        const leaseSeconds = Math.min(Math.max(body.leaseSeconds ?? 300, 60), 1800);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: jobs, error } = await supabaseAdmin.rpc("claim_rate_loading_job", {
          _worker_id: workerId,
          _lease_seconds: leaseSeconds,
        });
        if (error) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: { "content-type": "application/json" },
          });
        }
        const job = Array.isArray(jobs) ? jobs[0] : jobs;
        if (!job)
          return new Response(JSON.stringify({ job: null }), {
            headers: { "content-type": "application/json" },
          });

        const [checkRes, connRes] = await Promise.all([
          supabaseAdmin.from("rate_loading_checks").select("*").eq("id", job.check_id).single(),
          job.portal_connection_id
            ? supabaseAdmin
                .from("rate_loading_portal_connections")
                .select("*")
                .eq("id", job.portal_connection_id)
                .single()
            : Promise.resolve({ data: null, error: null }),
        ]);

        const check = checkRes.data;
        const conn = connRes.data;
        const noJob = () =>
          new Response(JSON.stringify({ job: null }), {
            headers: { "content-type": "application/json", "cache-control": "no-store" },
          });
        if (!check) {
          await supabaseAdmin
            .from("rate_loading_jobs")
            .update({
              status: "failed",
              last_error: "missing_check_or_connection",
              finished_at: new Date().toISOString(),
            })
            .eq("id", job.id);
          return noJob();
        }

        // Fail-closed gate BEFORE any decrypt and before the response is built.
        const { decideClaim } = await import("@/lib/rateLoading/claimGuard");
        const decision = await decideClaim(job, check, conn, async () => {
          if (!conn?.credential_secret_ref) return null;
          const { data: cred } = await supabaseAdmin
            .from("rate_loading_portal_credentials")
            .select("ciphertext")
            .eq("secret_ref", conn.credential_secret_ref)
            .maybeSingle();
          if (!cred?.ciphertext) return null;
          const { decryptCredential } = await import("@/lib/rateLoading/credentialCrypto.server");
          return decryptCredential(cred.ciphertext);
        });

        if (!decision.deliver || !conn) {
          // Quarantine ONLY this job, as a non-billable technical failure, following
          // the same records the result endpoint writes. Nothing is sent to the worker.
          const q = decision.deliver ? null : decision.quarantine;
          const now = new Date().toISOString();
          const { data: closed } = await supabaseAdmin
            .from("rate_loading_jobs")
            .update({
              status: "failed",
              finished_at: now,
              last_error: q?.jobLastError ?? "missing_check_or_connection",
            })
            .eq("id", job.id)
            .eq("status", "processing")
            .select("id");
          if (q && closed?.length) {
            const { data: attempt } = await supabaseAdmin
              .from("rate_loading_attempts")
              .insert({
                client_tenant_id: job.client_tenant_id,
                check_id: job.check_id,
                attempt_number: (job.attempts ?? 1) as number,
                job_id: job.id,
                status: "failed",
                worker_id: workerId,
                correlation_id: job.idempotency_key,
                started_at: job.started_at,
                finished_at: now,
                result_code: q.resultCode,
                result_summary: q.summary,
                error_code: q.errorCode,
                error_message_sanitized: q.summary,
              })
              .select("id")
              .single();
            if (attempt) {
              await supabaseAdmin
                .from("rate_loading_checks")
                .update({
                  status: "completed",
                  latest_attempt_id: attempt.id,
                  latest_result_code: q.resultCode,
                  last_checked_at: now,
                })
                .eq("id", job.check_id);
              // Release the reserved unit through the existing atomic function (no charge).
              const { data: ent } = await supabaseAdmin
                .from("feature_entitlements")
                .select("quota_period")
                .eq("client_tenant_id", job.client_tenant_id)
                .eq("feature_key", "RATE_LOADING")
                .maybeSingle();
              const period = ent?.quota_period ?? "monthly";
              const d = new Date();
              const periodKey =
                period === "annual"
                  ? `${d.getUTCFullYear()}`
                  : period === "contract"
                    ? "contract"
                    : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
              const { error: usageErr } = await supabaseAdmin.rpc("finalize_feature_usage", {
                _tenant_id: job.client_tenant_id,
                _feature_key: "RATE_LOADING",
                _period_key: periodKey,
                _campaign_id: job.campaign_id,
                _check_id: job.check_id,
                _attempt_id: attempt.id,
                _billable: q.billable,
                _reason: q.usageReason,
              });
              if (usageErr)
                console.error("rate-loading claim: quota release pending", { jobId: job.id });
            } else {
              console.error(
                "rate-loading claim: quarantine attempt not recorded; quota release pending",
                {
                  jobId: job.id,
                },
              );
            }
            const { count: openJobs } = await supabaseAdmin
              .from("rate_loading_jobs")
              .select("id", { count: "exact", head: true })
              .eq("campaign_id", job.campaign_id)
              .in("status", ["pending", "processing"]);
            if ((openJobs ?? 0) === 0) {
              await supabaseAdmin
                .from("rate_loading_campaigns")
                .update({ status: "completed", finished_at: now })
                .eq("id", job.campaign_id);
            }
          }
          return noJob();
        }
        const credential = decision.credential;

        const attemptNumber = (job.attempts ?? 1) as number;

        return new Response(
          JSON.stringify({
            job: {
              id: job.id,
              tenantId: job.client_tenant_id,
              campaignId: job.campaign_id,
              checkId: job.check_id,
              attemptNumber,
              leaseExpiresAt: job.lease_expires_at,
              idempotencyKey: job.idempotency_key,
            },
            connection: {
              id: conn.id,
              adapterKey: conn.portal_adapter_key,
              adapterVersion: conn.adapter_version,
              baseUrl: conn.base_url,
              authType: conn.auth_type,
              mfaMode: conn.mfa_mode,
              credential,
            },
            check: {
              id: check.id,
              hotelName: check.hotel_name,
              city: check.city,
              checkIn: check.check_in,
              checkOut: check.check_out,
              nights: check.number_of_nights,
              rooms: check.rooms,
              adults: check.adults,
              children: check.children,
              expectedSnapshot: check.expected_snapshot,
              expectedSnapshotHash: check.expected_snapshot_hash,
              toleranceAmount: check.rate_tolerance_amount,
              tolerancePercent: check.rate_tolerance_percent,
            },
          }),
          { headers: { "content-type": "application/json", "cache-control": "no-store" } },
        );
      },
    },
  },
});
