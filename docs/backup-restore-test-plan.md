# LUMIO Excel (`.xlsx`) Backup & Restore Test Plan

## 1. Unit & Integration Tests (รันในเครื่องได้ทันที)
- **Backup Format & Excel Readability:** สร้างไฟล์ `.xlsx` จริงด้วย `exceljs`, อ่านกลับด้วย `exceljs` และตรวจว่ามี `Backup_Metadata` + ครบทุก Data Worksheet
- **Credential Exclusion:** ตรวจทุกเซลล์ในไฟล์ `.xlsx` ว่าไม่มี `pinHash`, `pin_hash`, `auth_user_id`, `password`, `token`, `secret`
- **Formula Injection Protection:** ใส่ค่า `=1+1`, `+cmd`, `-10+2`, `@SUM(A1)` ในชื่อ/คำอธิบาย แล้วตรวจว่าเมื่อเขียนลง Excel ถูก Escape อย่างปลอดภัย และเมื่อ Restore กลับมาเป็นค่าเดิม
- **Academic Year Isolation:** สร้าง Backup เฉพาะปี `2569` แล้วตรวจว่าไม่มีข้อมูลห้องเรียน/นักเรียนของปี `2570` ปะปน
- **Restore Validation & Preview:**
  - ไฟล์เสีย / ไม่ใช่ `.xlsx` -> Reject
  - ขาด `Backup_Metadata` หรือ `format_version` ไม่รองรับ -> Reject
  - `school_id` ไม่ตรงสิทธิ์ Admin -> Reject
  - Foreign Key ไม่พบ Parent -> รายงาน Error/Conflict
  - แถว `students` ที่ไม่มีใน DB ปัจจุบัน (ขาด `pin_hash` / `profile_id`) -> รายงาน Skipped (ไม่สร้าง Credential ปลอม)
- **Safety Backup & Merge Restore:**
  - ตรวจว่ามี Safety Backup ถูกสร้างก่อน Restore
  - Restore ปี `2569` แล้วข้อมูลปี `2570` ไม่ถูกแก้ไขหรือลบ

## 2. Production Verification Checklist (หลัง Deploy Supabase จริง)
- ทดสอบ Student และ Teacher เรียก `backup-admin` -> ต้องได้ HTTP `403 ADMIN_PERMISSION_REQUIRED`
- ทดสอบ `lumio-backups` Private Storage Bucket -> ดาวน์โหลดแบบ Anonymous ต้องไม่ได้
- ทดสอบ Scheduler `lumio-daily-excel-backup` ที่ `0 16 * * *` UTC และตรวจ `backup_runs` + `backup_audit_logs`
