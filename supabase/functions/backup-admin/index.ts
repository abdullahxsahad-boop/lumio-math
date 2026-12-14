import { requireAdmin } from "../_shared/adminAuth.ts";
import { buildExcelFromTables } from "../_shared/excelWorkbook.ts";
import { corsHeaders, jsonResponse } from "../_shared/http.ts";

const BACKUP_FIELDS =
  "backup_id,school_id,academic_year_id,backup_type,status,started_at,completed_at,schema_version,records_read,records_written,records_failed,storage_bucket,storage_path,file_size_bytes,error_summary,created_by";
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

async function readSchoolTable(
  table: string,
  select: string,
  schoolId: string,
  academicYearId?: string
): Promise<Array<Record<string, unknown>>> {
  const params = new URLSearchParams({ select, school_id: `eq.${schoolId}` });
  if (academicYearId) {
    params.set("academic_year_id", `eq.${academicYearId}`);
  }
  const res = await sbFetch(`/rest/v1/${table}?${params.toString()}`);
  if (!res.ok) throw new Error(`QUERY_FAILED:${table}`);
  return res.json();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "GET" && request.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const admin = await requireAdmin(request);
  if (admin instanceof Response) return jsonResponse(await admin.json(), admin.status);

  let cfg: ReturnType<typeof serverConfig>;
  try {
    cfg = serverConfig();
  } catch {
    return jsonResponse({ error: "SUPABASE_SERVER_CONFIGURATION_MISSING" }, 503);
  }

  if (request.method === "GET") {
    try {
      const [backupsRes, restoresRes] = await Promise.all([
        sbFetch(
          `/rest/v1/backup_runs?select=${BACKUP_FIELDS}&school_id=eq.${admin.schoolId}&order=started_at.desc&limit=50`
        ),
        sbFetch(
          `/rest/v1/restore_runs?select=${RESTORE_FIELDS}&school_id=eq.${admin.schoolId}&order=started_at.desc&limit=50`
        ),
      ]);
      if (!backupsRes.ok || !restoresRes.ok) {
        return jsonResponse({ error: "BACKUP_STATUS_UNAVAILABLE" }, 503);
      }
      return jsonResponse({
        connected: true,
        provider: "excel_xlsx_private_storage",
        schedule: "23:00 Asia/Bangkok (0 16 * * * UTC)",
        backups: await backupsRes.json(),
        restores: await restoresRes.json(),
      });
    } catch {
      return jsonResponse({ error: "BACKUP_STATUS_UNAVAILABLE" }, 503);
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
    return jsonResponse({ error: "INVALID_JSON" }, 400);
  }

  if (body.action === "backup") {
    const backupType = body.backupType ?? "full";
    if (backupType === "academic_year" && !body.academicYearId) {
      return jsonResponse({ error: "ACADEMIC_YEAR_REQUIRED" }, 400);
    }

    const backupId = crypto.randomUUID();
    const yearScope = backupType === "academic_year" ? body.academicYearId : undefined;

    try {
      const [schools, academicYears, grades, classrooms, teachers, students, lessons] =
        await Promise.all([
          readSchoolTable("schools", "id,name,code", admin.schoolId),
          yearScope
            ? sbFetch(
                `/rest/v1/academic_years?select=id,school_id,year_label,is_active&school_id=eq.${admin.schoolId}&id=eq.${yearScope}`
              ).then((r) => r.json())
            : readSchoolTable("academic_years", "id,school_id,year_label,is_active", admin.schoolId),
          readSchoolTable("grades", "id,school_id,name,category,order_index,is_active", admin.schoolId),
          readSchoolTable(
            "classrooms",
            "id,school_id,academic_year_id,grade_id,room_number,room_name,join_code,is_active",
            admin.schoolId,
            yearScope
          ),
          readSchoolTable("teachers", "id,profile_id,school_id,full_name", admin.schoolId),
          readSchoolTable(
            "students",
            "id,profile_id,school_id,academic_year_id,grade_id,classroom_id,student_code,first_name,last_name,nickname,status,total_score",
            admin.schoolId,
            yearScope
          ),
          readSchoolTable(
            "lessons",
            "id,school_id,academic_year_id,grade_id,subject,chapter_number,title,description,estimated_minutes,content_blocks,publish_all_in_grade,status,show_explanations,created_at,updated_at",
            admin.schoolId,
            yearScope
          ),
        ]);

      const { bytes, tableCounts } = await buildExcelFromTables({
        backupId,
        backupType,
        schoolId: admin.schoolId,
        academicYearId: yearScope ?? null,
        tables: {
          Schools: schools,
          Academic_Years: academicYears,
          Grades: grades,
          Classrooms: classrooms,
          Teachers: teachers,
          Students: students,
          Lessons: lessons,
        },
      });

      const storagePath = `${admin.schoolId}/${backupId}.xlsx`;
      const uploadRes = await fetch(
        `${cfg.supabaseUrl}/storage/v1/object/${cfg.bucket}/${storagePath}`,
        {
          method: "POST",
          headers: {
            apikey: cfg.serviceRoleKey,
            Authorization: `Bearer ${cfg.serviceRoleKey}`,
            "Content-Type":
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "x-upsert": "false",
          },
          body: bytes,
        }
      );
      if (!uploadRes.ok) {
        return jsonResponse({ error: "STORAGE_UPLOAD_FAILED" }, 503);
      }

      const totalRows = Object.values(tableCounts).reduce((a, b) => a + b, 0);
      await sbFetch("/rest/v1/backup_runs", {
        method: "POST",
        body: JSON.stringify({
          backup_id: backupId,
          school_id: admin.schoolId,
          academic_year_id: yearScope ?? null,
          backup_type: backupType,
          status: "success",
          completed_at: new Date().toISOString(),
          records_read: totalRows,
          records_written: totalRows,
          storage_bucket: cfg.bucket,
          storage_path: storagePath,
          file_size_bytes: bytes.byteLength,
          table_counts: tableCounts,
          created_by: admin.profileId,
        }),
      });

      await sbFetch("/rest/v1/backup_audit_logs", {
        method: "POST",
        body: JSON.stringify({
          school_id: admin.schoolId,
          academic_year_id: yearScope ?? null,
          action_type: "backup_create",
          backup_id: backupId,
          actor_profile_id: admin.profileId,
          actor_label: admin.profileId,
          status: "success",
          details: { backupType, fileSizeBytes: bytes.byteLength, tableCounts },
          completed_at: new Date().toISOString(),
        }),
      });

      return jsonResponse({
        ok: true,
        backupId,
        fileSizeBytes: bytes.byteLength,
        tableCounts,
      });
    } catch {
      return jsonResponse({ error: "BACKUP_CREATION_FAILED" }, 500);
    }
  }

  if (body.action === "download") {
    if (!body.backupId || !/^[0-9a-f-]{36}$/i.test(body.backupId)) {
      return jsonResponse({ error: "VALID_BACKUP_ID_REQUIRED" }, 400);
    }
    const runRes = await sbFetch(
      `/rest/v1/backup_runs?select=backup_id,school_id,storage_bucket,storage_path&backup_id=eq.${body.backupId}&school_id=eq.${admin.schoolId}&limit=1`
    );
    const runs = await runRes.json();
    const run = Array.isArray(runs) ? runs[0] : null;
    if (!run?.storage_path) {
      return jsonResponse({ error: "BACKUP_NOT_FOUND" }, 404);
    }

    const signRes = await sbFetch(
      `/storage/v1/object/sign/${run.storage_bucket ?? cfg.bucket}/${run.storage_path}`,
      {
        method: "POST",
        body: JSON.stringify({ expiresIn: 60 }),
      }
    );
    if (!signRes.ok) {
      return jsonResponse({ error: "SIGNED_URL_FAILED" }, 503);
    }
    const signed = await signRes.json();
    return jsonResponse({ ok: true, signedUrl: `${cfg.supabaseUrl}/storage/v1${signed.signedURL}` });
  }

  return jsonResponse({ error: "UNSUPPORTED_ACTION" }, 400);
});
