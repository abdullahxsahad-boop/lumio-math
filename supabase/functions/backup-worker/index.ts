import { buildExcelFromTables } from "../_shared/excelWorkbook.ts";
import { corsHeaders, jsonResponse, missingSecrets } from "../_shared/http.ts";

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const cronSecret = Deno.env.get("BACKUP_CRON_TOKEN");
  const suppliedSecret = request.headers.get("x-backup-cron-token");
  if (!cronSecret || !suppliedSecret || suppliedSecret !== cronSecret) {
    return jsonResponse({ error: "SCHEDULER_AUTHENTICATION_FAILED" }, 401);
  }

  const missing = missingSecrets(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  if (missing.length > 0) {
    return jsonResponse({ error: "BACKUP_WORKER_NOT_CONFIGURED", missing }, 503);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const bucket = Deno.env.get("BACKUP_STORAGE_BUCKET") ?? "lumio-backups";

  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  // Daily idempotency key in Asia/Bangkok date
  const bkkDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(
    new Date()
  );

  const schoolsRes = await fetch(`${supabaseUrl}/rest/v1/schools?select=id,name,code`, { headers });
  if (!schoolsRes.ok) {
    return jsonResponse({ error: "SCHOOL_QUERY_FAILED" }, 503);
  }
  const schools: Array<{ id: string; name: string; code: string }> = await schoolsRes.json();

  const results: Array<{ schoolId: string; status: string; backupId?: string }> = [];

  for (const school of schools) {
    const idempotencyKey = `daily_full_${school.id}_${bkkDate}`;
    const existingRes = await fetch(
      `${supabaseUrl}/rest/v1/backup_runs?select=backup_id&idempotency_key=eq.${idempotencyKey}&limit=1`,
      { headers }
    );
    const existing = await existingRes.json();
    if (Array.isArray(existing) && existing.length > 0) {
      results.push({ schoolId: school.id, status: "already_completed_today" });
      continue;
    }

    const backupId = crypto.randomUUID();
    try {
      const [academicYears, grades, classrooms, teachers, students, lessons] = await Promise.all([
        fetch(
          `${supabaseUrl}/rest/v1/academic_years?select=id,school_id,year_label,is_active&school_id=eq.${school.id}`,
          { headers }
        ).then((r) => r.json()),
        fetch(
          `${supabaseUrl}/rest/v1/grades?select=id,school_id,name,category,order_index,is_active&school_id=eq.${school.id}`,
          { headers }
        ).then((r) => r.json()),
        fetch(
          `${supabaseUrl}/rest/v1/classrooms?select=id,school_id,academic_year_id,grade_id,room_number,room_name,join_code,is_active&school_id=eq.${school.id}`,
          { headers }
        ).then((r) => r.json()),
        fetch(
          `${supabaseUrl}/rest/v1/teachers?select=id,profile_id,school_id,full_name&school_id=eq.${school.id}`,
          { headers }
        ).then((r) => r.json()),
        fetch(
          `${supabaseUrl}/rest/v1/students?select=id,profile_id,school_id,academic_year_id,grade_id,classroom_id,student_code,first_name,last_name,nickname,status,total_score&school_id=eq.${school.id}`,
          { headers }
        ).then((r) => r.json()),
        fetch(
          `${supabaseUrl}/rest/v1/lessons?select=id,school_id,academic_year_id,grade_id,subject,chapter_number,title,description,estimated_minutes,content_blocks,publish_all_in_grade,status,show_explanations,created_at,updated_at&school_id=eq.${school.id}`,
          { headers }
        ).then((r) => r.json()),
      ]);

      const { bytes, tableCounts } = await buildExcelFromTables({
        backupId,
        backupType: "full",
        schoolId: school.id,
        academicYearId: null,
        tables: {
          Schools: [school],
          Academic_Years: academicYears,
          Grades: grades,
          Classrooms: classrooms,
          Teachers: teachers,
          Students: students,
          Lessons: lessons,
        },
      });

      const storagePath = `${school.id}/${backupId}.xlsx`;
      const uploadRes = await fetch(`${supabaseUrl}/storage/v1/object/${bucket}/${storagePath}`, {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
        body: bytes,
      });

      if (!uploadRes.ok) {
        throw new Error("STORAGE_UPLOAD_FAILED");
      }

      const totalRows = Object.values(tableCounts).reduce((a, b) => a + b, 0);
      await fetch(`${supabaseUrl}/rest/v1/backup_runs`, {
        method: "POST",
        headers,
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

      results.push({ schoolId: school.id, status: "success", backupId });
    } catch (err) {
      await fetch(`${supabaseUrl}/rest/v1/backup_runs`, {
        method: "POST",
        headers,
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

  return jsonResponse({ ok: true, dateBkk: bkkDate, results });
});
