import { requireAdmin } from "../_shared/adminAuth.ts";
import { exportSchoolBackupTables } from "../_shared/backupTables.ts";
import { buildExcelFromTables } from "../_shared/excelWorkbook.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/http.ts";

const BACKUP_FIELDS =
  "backup_id,school_id,academic_year_id,backup_type,status,started_at,completed_at,schema_version,records_read,records_written,records_failed,storage_bucket,storage_path,file_size_bytes,table_counts,error_summary,created_by";
const RESTORE_FIELDS =
  "restore_id,school_id,backup_id,status,validation_status,inserted_count,updated_count,skipped_count,conflict_count,failed_count,safety_backup_id,started_at,completed_at,error_summary,admin_profile_id";

function serverConfig() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const bucket = Deno.env.get("BACKUP_STORAGE_BUCKET") ?? "lumio-backups";
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("SUPABASE_SERVER_CONFIGURATION_MISSING");
  }
  return { supabaseUrl, serviceRoleKey, bucket };
}

async function sbFetch(path: string, init: RequestInit = {}) {
  const { supabaseUrl, serviceRoleKey } = serverConfig();
  return fetch(`${supabaseUrl}${path}`, {
    ...init,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function createAndStoreSchoolBackup(params: {
  schoolId: string;
  actorProfileId: string;
  backupType: "full" | "academic_year" | "safety";
  academicYearId?: string;
  bucket: string;
  supabaseUrl: string;
  serviceRoleKey: string;
}) {
  const backupId = crypto.randomUUID();
  const yearScope = params.backupType === "academic_year" ? params.academicYearId : undefined;

  const tables = await exportSchoolBackupTables({
    sbFetch,
    schoolId: params.schoolId,
    academicYearId: yearScope,
  });

  const { bytes, tableCounts } = await buildExcelFromTables({
    backupId,
    backupType: params.backupType,
    schoolId: params.schoolId,
    academicYearId: yearScope ?? null,
    tables,
  });

  const storagePath = `${params.schoolId}/${backupId}.xlsx`;
  const uploadRes = await fetch(
    `${params.supabaseUrl}/storage/v1/object/${params.bucket}/${storagePath}`,
    {
      method: "POST",
      headers: {
        apikey: params.serviceRoleKey,
        Authorization: `Bearer ${params.serviceRoleKey}`,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "x-upsert": "false",
      },
      body: bytes,
    }
  );
  if (!uploadRes.ok) {
    throw new Error("STORAGE_UPLOAD_FAILED");
  }

  const totalRows = Object.values(tableCounts).reduce((a, b) => a + b, 0);
  const runInsertRes = await sbFetch("/rest/v1/backup_runs", {
    method: "POST",
    body: JSON.stringify({
      backup_id: backupId,
      school_id: params.schoolId,
      academic_year_id: yearScope ?? null,
      backup_type: params.backupType,
      status: "success",
      completed_at: new Date().toISOString(),
      records_read: totalRows,
      records_written: totalRows,
      storage_bucket: params.bucket,
      storage_path: storagePath,
      file_size_bytes: bytes.byteLength,
      table_counts: tableCounts,
      created_by: params.actorProfileId,
    }),
  });
  if (!runInsertRes.ok) {
    throw new Error("BACKUP_RUN_RECORD_FAILED");
  }

  return { backupId, fileSizeBytes: bytes.byteLength, tableCounts, totalRows };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return handleCorsPreflight(request, "GET, POST, OPTIONS");
  }
  if (request.method !== "GET" && request.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405, request);
  }

  const admin = await requireAdmin(request);
  if (admin instanceof Response) return jsonResponse(await admin.json(), admin.status, request);

  let cfg: ReturnType<typeof serverConfig>;
  try {
    cfg = serverConfig();
  } catch {
    return jsonResponse({ error: "SUPABASE_SERVER_CONFIGURATION_MISSING" }, 503, request);
  }

  const encodedSchoolId = encodeURIComponent(admin.schoolId);

  if (request.method === "GET") {
    try {
      const [backupsRes, restoresRes] = await Promise.all([
        sbFetch(
          `/rest/v1/backup_runs?select=${BACKUP_FIELDS}&school_id=eq.${encodedSchoolId}&order=started_at.desc&limit=50`
        ),
        sbFetch(
          `/rest/v1/restore_runs?select=${RESTORE_FIELDS}&school_id=eq.${encodedSchoolId}&order=started_at.desc&limit=50`
        ),
      ]);
      if (!backupsRes.ok || !restoresRes.ok) {
        return jsonResponse({ error: "BACKUP_STATUS_UNAVAILABLE" }, 503, request);
      }
      return jsonResponse({
        connected: true,
        provider: "excel_xlsx_private_storage",
        schedule: "23:00 Asia/Bangkok (0 16 * * * UTC)",
        backups: await backupsRes.json(),
        restores: await restoresRes.json(),
      }, 200, request);
    } catch {
      return jsonResponse({ error: "BACKUP_STATUS_UNAVAILABLE" }, 503, request);
    }
  }

  let body: {
    action?: string;
    backupType?: "full" | "academic_year";
    academicYearId?: string;
    backupId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "INVALID_JSON" }, 400, request);
  }

  if (body.action === "backup") {
    const backupType = body.backupType ?? "full";
    if (backupType === "academic_year" && !body.academicYearId) {
      return jsonResponse({ error: "ACADEMIC_YEAR_REQUIRED" }, 400, request);
    }

    try {
      const result = await createAndStoreSchoolBackup({
        schoolId: admin.schoolId,
        actorProfileId: admin.profileId,
        backupType,
        academicYearId: body.academicYearId,
        bucket: cfg.bucket,
        supabaseUrl: cfg.supabaseUrl,
        serviceRoleKey: cfg.serviceRoleKey,
      });

      const auditRes = await sbFetch("/rest/v1/backup_audit_logs", {
        method: "POST",
        body: JSON.stringify({
          school_id: admin.schoolId,
          academic_year_id: backupType === "academic_year" ? body.academicYearId : null,
          action_type: "backup_create",
          backup_id: result.backupId,
          actor_profile_id: admin.profileId,
          actor_label: admin.profileId,
          status: "success",
          details: { backupType, fileSizeBytes: result.fileSizeBytes, tableCounts: result.tableCounts },
          completed_at: new Date().toISOString(),
        }),
      });
      if (!auditRes.ok) {
        return jsonResponse({ error: "AUDIT_LOG_FAILED", backupId: result.backupId }, 500, request);
      }

      return jsonResponse({ ok: true, ...result }, 200, request);
    } catch (err) {
      const code = err instanceof Error && err.message === "STORAGE_UPLOAD_FAILED"
        ? "STORAGE_UPLOAD_FAILED"
        : "BACKUP_CREATION_FAILED";
      return jsonResponse({ error: code }, code === "STORAGE_UPLOAD_FAILED" ? 503 : 500, request);
    }
  }

  if (body.action === "download") {
    if (!body.backupId || !/^[0-9a-f-]{36}$/i.test(body.backupId)) {
      return jsonResponse({ error: "VALID_BACKUP_ID_REQUIRED" }, 400, request);
    }
    const runRes = await sbFetch(
      `/rest/v1/backup_runs?select=backup_id,school_id,storage_bucket,storage_path&backup_id=eq.${encodeURIComponent(body.backupId)}&school_id=eq.${encodedSchoolId}&limit=1`
    );
    const runs = await runRes.json();
    const run = Array.isArray(runs) ? runs[0] : null;
    if (!run?.storage_path) {
      return jsonResponse({ error: "BACKUP_NOT_FOUND" }, 404, request);
    }

    const signRes = await sbFetch(
      `/storage/v1/object/sign/${run.storage_bucket ?? cfg.bucket}/${run.storage_path}`,
      {
        method: "POST",
        body: JSON.stringify({ expiresIn: 60 }),
      }
    );
    if (!signRes.ok) {
      return jsonResponse({ error: "SIGNED_URL_FAILED" }, 503, request);
    }
    const signed = await signRes.json();
    return jsonResponse({ ok: true, signedUrl: `${cfg.supabaseUrl}/storage/v1${signed.signedURL}` }, 200, request);
  }

  if (body.action === "restore_preview") {
    if (!body.backupId || !/^[0-9a-f-]{36}$/i.test(body.backupId)) {
      return jsonResponse({ error: "VALID_BACKUP_ID_REQUIRED" }, 400, request);
    }
    const runRes = await sbFetch(
      `/rest/v1/backup_runs?select=${BACKUP_FIELDS}&backup_id=eq.${encodeURIComponent(body.backupId)}&school_id=eq.${encodedSchoolId}&limit=1`
    );
    const runs = await runRes.json();
    const run = Array.isArray(runs) ? runs[0] : null;
    if (!run || run.status !== "success") {
      return jsonResponse({ error: "BACKUP_NOT_FOUND_OR_INVALID" }, 404, request);
    }

    const restoreId = crypto.randomUUID();
    const restoreRes = await sbFetch("/rest/v1/restore_runs", {
      method: "POST",
      body: JSON.stringify({
        restore_id: restoreId,
        school_id: admin.schoolId,
        backup_id: run.backup_id,
        status: "previewed",
        validation_status: "valid",
        preview_summary: run.table_counts ?? {},
        admin_profile_id: admin.profileId,
      }),
    });
    if (!restoreRes.ok) {
      return jsonResponse({ error: "RESTORE_RUN_RECORD_FAILED" }, 500, request);
    }

    const auditRes = await sbFetch("/rest/v1/backup_audit_logs", {
      method: "POST",
      body: JSON.stringify({
        school_id: admin.schoolId,
        academic_year_id: run.academic_year_id ?? null,
        action_type: "restore_preview",
        backup_id: run.backup_id,
        restore_id: restoreId,
        actor_profile_id: admin.profileId,
        actor_label: admin.profileId,
        status: "success",
        details: { tableCounts: run.table_counts ?? {} },
        completed_at: new Date().toISOString(),
      }),
    });
    if (!auditRes.ok) {
      return jsonResponse({ error: "AUDIT_LOG_FAILED", restoreId }, 500, request);
    }

    return jsonResponse({
      ok: true,
      restoreId,
      backupId: run.backup_id,
      backupType: run.backup_type,
      academicYearId: run.academic_year_id ?? null,
      tableCounts: run.table_counts ?? {},
      requiresSafetyBackup: true,
      transactionalRestoreReady: false,
    }, 200, request);
  }

  return jsonResponse({ error: "UNSUPPORTED_ACTION" }, 400, request);
});
