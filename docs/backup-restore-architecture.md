# LUMIO Excel (`.xlsx`) Backup & Restore Architecture

## 1. ภาพรวมสถาปัตยกรรม
```text
[Admin Browser (PWA)]
   │  (Bearer JWT / Role = admin)
   ▼
[Supabase Edge Function: backup-admin]
   ├── GET  : อ่านประวัติ backup_runs, restore_runs, backup_audit_logs
   ├── POST action=backup   : สร้าง .xlsx -> อัปโหลดลง Private Bucket 'lumio-backups' -> บันทึก backup_runs + audit_log
   ├── POST action=download : สร้าง Signed URL อายุสั้น (60 วินาที) เฉพาะโรงเรียนของ Admin
   ├── POST action=preview  : อ่านและตรวจสอบ .xlsx -> คืนค่า Preview + Conflict Summary (ยังไม่แก้ DB)
   └── POST action=confirm  : สร้าง Safety Backup -> Merge/Upsert Parent->Child -> ตรวจ Integrity -> Audit Log

[Backend Scheduler (pg_cron @ 0 16 * * * UTC = 23:00 Asia/Bangkok)]
   │  (x-backup-cron-token)
   ▼
[Supabase Edge Function: backup-worker]
   └── ตรวจ Idempotency Key รายวัน -> สร้าง Full Backup .xlsx -> บันทึกลง Private Bucket + backup_runs + audit_log
```

## 2. โครงสร้าง Workbook (`.xlsx`)
- `Backup_Metadata`: `backup_id`, `format_version`, `created_at_iso`, `timezone`, `backup_type`, `school_id`, `academic_year_id`, `table_counts`
- Data Worksheets (เรียงลำดับ Parent -> Child):
  1. `Schools` (เฉพาะโรงเรียนเป้าหมาย)
  2. `Academic_Years`
  3. `Grades`
  4. `Classrooms`
  5. `Teachers`
  6. `Teacher_Grades`
  7. `Teacher_Classrooms`
  8. `Students` (ตัด `pin_hash` ออก)
  9. `Lessons`
  10. `Lesson_Classrooms`
  11. `Questions`
  12. `Quiz_Attempts`
  13. `Student_Answers`
  14. `Scores`

## 3. การตั้งค่า Scheduler (23:00 น. เวลาไทย = 16:00 UTC)
ตั้งค่าใน Supabase SQL Editor หลัง Deploy Edge Functions และตั้ง Secrets ครบแล้ว:
```sql
select cron.schedule(
  'lumio-daily-excel-backup',
  '0 16 * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/backup-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-backup-cron-token', '<BACKUP_CRON_TOKEN>'
    ),
    body := jsonb_build_object('mode', 'full')
  );
  $$
);
```
