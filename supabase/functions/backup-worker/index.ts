import { exportSchoolBackupTables } from "../_shared/backupTables.ts";
import { buildExcelFromTables } from "../_shared/excelWorkbook.ts";
import { handleCorsPreflight, jsonResponse, missingSecrets } from "../_shared/http.ts";

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return handleCorsPreflight(request, "POST, OPTIONS");
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405, request, "POST, OPTIONS");
  }

  const cronSecret = Deno.env.get("BACKUP_CRON_TOKEN");
  const suppliedSecret = request.headers.get("x-backup-cron-token");
  if (!cronSecret || !suppliedSecret || suppliedSecret !== cronSecret) {
    return jsonResponse({ error: "SCHEDULER_AUTHENTICATION_FAILED" }, 401, request, "POST, OPTIONS");
  }

  const missing = missingSecrets(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  if (missing.length > 0) {
    return jsonResponse({ error: "BACKUP_WORKER_NOT_CONFIGURED", missing }, 503, request, "POST, OPTIONS");
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const bucket = Deno.env.get("BACKUP_STORAGE_BUCKET") ?? "lumio-backups";

  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const sbFetch = (path: string, init: RequestInit = {}) =>
    fetch(`${supabaseUrl}${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers ?? {}) },
    });

  // Daily idempotency key in Asia/Bangkok date
  const bkkDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
    new Date()
  );

  const schoolsRes = await sbFetch("/rest/v1/schools?select=id,name,code");
  if (!schoolsRes.ok) {
    return jsonResponse({ error: "SCHOOL_QUERY_FAILED" }, 503, request, "POST, OPTIONS");
  }
  const schools: Array<{ id: string; name: string; code: string }> = await schoolsRes.json();

  const results: Array<{ schoolId: string; status: string; backupId?: string }> = [];

  for (const school of schools) {
    const idempotencyKey = `daily_full_${school.id}_${bkkDate}`;
    const existingRes = await sbFetch(
      `/rest/v1/backup_runs?select=backup_id&idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&limit=1`
    );
    if (!existingRes.ok) {
      results.push({ schoolId: school.id, status: "query_failed" });
      continue;
    }
    const existing = await existingRes.json();
    if (Array.isArray(existing) && existing.length > 0) {
      results.push({ schoolId: school.id, status: "already_completed_today" });
      continue;
    }

    const backupId = crypto.randomUUID();
    try {
      const tables = await exportSchoolBackupTables({ sbFetch, schoolId: school.id });

      const { bytes, tableCounts } = await buildExcelFromTables({
        backupId,
        backupType: "full",
        schoolId: school.id,
        academicYearId: null,
        tables,
      });

      const storagePath = `${school.id}/${backupId}.xlsx`;
      const uploadRes = await fetch(`${supabaseUrl}/storage/v1/object/${bucket}/${storagePath}`, {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
        body: bytes,
      });

      if (!uploadRes.ok) {
        throw new Error("STORAGE_UPLOAD_FAILED");
      }

      const totalRows = Object.values(tableCounts).reduce((a, b) => a + b, 0);
      const runRes = await sbFetch("/rest/v1/backup_runs", {
        method: "POST",
        body: JSON.stringify({
          backup_id: backupId,
          school_id: school.id,
          backup_type: "full",
          status: "success",
          completed_at: new Date().toISOString(),
          records_read: totalRows,
          records_written: totalRows,
          storage_bucket: bucket,
          storage_path: storagePath,
          file_size_bytes: bytes.byteLength,
          idempotency_key: idempotencyKey,
          table_counts: tableCounts,
        }),
      });
      if (!runRes.ok) {
        throw new Error("BACKUP_RUN_RECORD_FAILED");
      }

      const auditRes = await sbFetch("/rest/v1/backup_audit_logs", {
        method: "POST",
        body: JSON.stringify({
          school_id: school.id,
          action_type: "scheduled_backup",
          backup_id: backupId,
          actor_label: "SCHEDULER_2300_BKK",
          status: "success",
          details: { fileSizeBytes: bytes.byteLength, tableCounts },
          completed_at: new Date().toISOString(),
        }),
      });
      if (!auditRes.ok) {
        throw new Error("AUDIT_LOG_FAILED");
      }

      results.push({ schoolId: school.id, status: "success", backupId });
    } catch (err) {
      await sbFetch("/rest/v1/backup_runs", {
        method: "POST",
        body: JSON.stringify({
          backup_id: backupId,
          school_id: school.id,
          backup_type: "full",
          status: "failed",
          completed_at: new Date().toISOString(),
          error_summary: err instanceof Error ? err.message : "BACKUP_WORKER_ERROR",
        }),
      });
      results.push({ schoolId: school.id, status: "failed" });
    }
  }

  return jsonResponse({ ok: true, dateBkk: bkkDate, results }, 200, request, "POST, OPTIONS");
});
