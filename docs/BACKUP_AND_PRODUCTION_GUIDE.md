# คู่มือ Production, การสำรอง/กู้คืนข้อมูล และข้อจำกัดแพ็กเกจ Supabase (Phases 1–5)

เอกสารนี้รวบรวมขั้นตอนปล่อยระบบ **LUMIO** ขึ้นใช้งานจริงครบทั้ง 5 เฟส **โดยไม่ลบข้อมูลเดิม** พร้อมแผนสำรอง/กู้คืนข้อมูลและข้อจำกัดของแพ็กเกจ Supabase

---

## 1. ลำดับการติดตั้ง SQL Migration และ Deploy (ห้ามสลับลำดับ)

รันใน **Supabase Dashboard → SQL Editor → New query** ตามลำดับนี้:

1. [20261229000000_quiz_schedule_and_late_status.sql](file:///d:/โปรเจก/เเอพ/supabase/migrations/20261229000000_quiz_schedule_and_late_status.sql) *(ระบบกำหนดเวลาแบบทดสอบ — ต้องรันก่อน deploy `backup-admin`/`backup-worker`)*
2. [20261230000000_phase1_auth_rls_pdpa.sql](file:///d:/โปรเจก/เเอพ/supabase/migrations/20261230000000_phase1_auth_rls_pdpa.sql) *(Phase 1: คำขอรีเซ็ต PIN, `must_change_pin`, `pin_version`, RLS PDPA, `*_guarded` RPCs)*
3. [20261231000000_phase2_claim_codes_and_roster.sql](file:///d:/โปรเจก/เเอพ/supabase/migrations/20261231000000_phase2_claim_codes_and_roster.sql) *(Phase 2: คอลัมน์ Claim Code, `require_roster_claim`, `roster_import_logs`)*
4. [20261231120000_phase3_4_media_matching_written_attempts.sql](file:///d:/โปรเจก/เเอพ/supabase/migrations/20261231120000_phase3_4_media_matching_written_attempts.sql) *(Phases 3–4: bucket ส่วนตัว `lumio-media`, `matching`, `written`, `max_attempts`, `teacher_grade_written_answer`)*
5. **Deploy Edge Functions:**
   ```powershell
   npx supabase functions deploy student-pin-auth staff-admin
   ```
   *(และถ้าใช้ระบบสำรองข้อมูลฝั่งเซิร์ฟเวอร์: `npx supabase functions deploy backup-admin backup-worker`)*
6. **Deploy หน้าเว็บ Frontend เวอร์ชันใหม่** *(ต้องมี `ForcePinChangeGate`, KaTeX, `ReportsPanel`, `TeacherGradingQueue`, และ PWA `NetworkOnly`)*
7. **หลัง Deploy ฟังก์ชันและหน้าเว็บเสร็จแล้วเท่านั้น ให้รัน:**
   - [20261230120000_phase1_force_legacy_weak_pin_change.sql](file:///d:/โปรเจก/เเอพ/supabase/migrations/20261230120000_phase1_force_legacy_weak_pin_change.sql) *(บังคับเปลี่ยนเฉพาะ legacy hash `1234` และขยาย constraint ของ `pin_reset_audit_logs`)*

---

## 2. สรุปข้อจำกัดแพ็กเกจ Supabase (อ้างอิงเอกสารทางการ)

| รายการ | Free Plan (\$0/เดือน) | Pro Plan (เริ่มต้น \$25/เดือน) |
|---|---|---|
| จำนวนโปรเจกต์ที่ใช้งานได้ | สูงสุด 2 โปรเจกต์ | ไม่จำกัดตามองค์กร (คิดเพิ่มต่อโปรเจกต์) |
| ขนาดฐานข้อมูล Postgres | **500 MB** | **8 GB** (เกินคิดเพิ่ม \$0.125/GB) |
| พื้นที่ Storage (`lumio-media`) | **1 GB** (ไฟล์สูงสุด 50 MB) | **100 GB** |
| ผู้ใช้งานรายเดือน (MAUs) | 50,000 MAUs | 100,000 MAUs |
| ปริมาณรับส่งข้อมูล (Egress) | 5 GB | 250 GB |
| การหยุดพักอัตโนมัติ (Auto-pause) | **หยุดทำงานอัตโนมัติหากไม่มีการใช้งาน 1 สัปดาห์** | ไม่หยุดพัก |
| **การสำรองข้อมูลอัตโนมัติ (Backups)** | **ไม่มี** | **Daily backups เก็บย้อนหลัง 7 วัน** |
| **Point-in-Time Recovery (PITR)** | ไม่มี | Add-on เสริม (~ \$100/เดือน) |

> **คำแนะนำสำหรับโรงเรียนใช้งานจริง:** ควรใช้ **Pro Plan** เพื่อไม่ให้ฐานข้อมูลหยุดทำงานช่วงปิดเทอม/วันหยุดยาว และได้ Daily Backup อัตโนมัติทุกวัน

---

## 3. แผนสำรองและกู้คืนข้อมูล (Backup & Restore)

1. **สำรองข้อมูลประจำวัน (อัตโนมัติบน Pro):** เปิดใช้งาน Daily Backups ใน Supabase Dashboard → Database → Backups
2. **สำรองข้อมูลออกนอกระบบ (แนะนำทำสัปดาห์ละ 1 ครั้ง ทั้ง Free และ Pro):**
   - ใช้หน้า **Admin → Backup** เพื่อส่งออกไฟล์ Excel (`.xlsx`) เก็บไว้ใน Google Drive / OneDrive ที่จำกัดสิทธิ์เฉพาะผู้ดูแลระบบ (เข้ารหัสไฟล์หรือตั้งสิทธิ์ส่วนตัวตาม PDPA)
   - หรือใช้คำสั่ง `pg_dump` แบบไม่เก็บรหัสผ่านไว้ในสคริปต์:
     ```powershell
     pg_dump "$env:SUPABASE_DB_URL" --format=custom --no-owner --no-privileges -f "lumio_backup_$(Get-Date -Format 'yyyyMMdd').dump"
     ```
3. **ขั้นตอนกู้คืนข้อมูล (Restore):**
   - ทดสอบกู้คืนลงโปรเจกต์ **Staging/Test** อย่างน้อยภาคเรียนละ 1 ครั้ง (`pg_restore` หรือ Admin → Restore จากไฟล์ `.xlsx`)
   - ตรวจสอบจำนวนแถวสำคัญ (`schools`, `academic_years`, `students`, `lessons`, `quiz_attempts`, `scores`) และทดสอบล็อกอินนักเรียน/ครู/Admin ก่อนสลับใช้งานจริง
4. **RPO / RTO เป้าหมาย:**
   - Free + ส่งออกรายสัปดาห์: RPO สูงสุด 7 วัน / RTO 1–4 ชั่วโมง
   - Pro + Daily Backups: RPO สูงสุด 24 ชั่วโมง / RTO < 30 นาที
   - Pro + PITR: RPO ระดับนาที / RTO < 15 นาที

---

## 4. ความปลอดภัย PWA (Offline & Cache Policy)

กำหนดใน [vite.config.ts](file:///d:/โปรเจก/เเอพ/vite.config.ts):
- แคชเฉพาะไฟล์ static app shell (`js`, `css`, `html`, `svg`, `png`, `ico`, `woff2` รวมฟอนต์ KaTeX)
- ตั้งค่า **`NetworkOnly`** สำหรับ `*.supabase.co`, `/api/*`, `/rest/v1/*`, `/auth/v1/*`, `/functions/v1/*`, `/storage/v1/*` — **ไม่แคชข้อมูลนักเรียน โทเค็น JWT หรือเฉลยไว้ใน Service Worker**
- แสดง [OfflineBanner.tsx](file:///d:/โปรเจก/เเอพ/src/components/OfflineBanner.tsx) อัตโนมัติเมื่อเครื่องขาดอินเทอร์เน็ต

---

## 5. สิ่งที่เพิ่มครบในแต่ละเฟส

- **Phase 1:** ปิด `join_code` self-reset, คำขอรีเซ็ต PIN อนุมัติโดยครูประจำห้อง/Admin โรงเรียนเดียวกัน, บังคับเปลี่ยน PIN ชั่วคราวและ `1234` / PIN เดาง่าย (`pinPolicy.ts`), `pin_version` ยกเลิก session เดิม, audit logs, PDPA notice modal, RLS เข้มงวด, และ [PHASE1_MIGRATION_AND_TEST_GUIDE.md](file:///d:/โปรเจก/เเอพ/docs/PHASE1_MIGRATION_AND_TEST_GUIDE.md)
- **Phase 2:** ปุ่มเพิ่มระดับชั้นมาตรฐาน **อ.1–อ.3, ป.1–ป.6, ม.1–ม.6**, ตัวช่วยนำเข้านักเรียนด้วย CSV พร้อมตรวจรหัสซ้ำ/ห้องเรียน/PIN อ่อน และตารางตัวอย่างก่อนนำเข้า ([AdminCsvImportPanel.tsx](file:///d:/โปรเจก/เเอพ/src/components/AdminCsvImportPanel.tsx), [csvImportService.ts](file:///d:/โปรเจก/เเอพ/src/services/csvImportService.ts)), โครงสร้าง Claim Code ป้องกันสวมสิทธิ์ `join_code`
- **Phase 3:** แสดงสมการด้วย KaTeX ([MathText.tsx](file:///d:/โปรเจก/เเอพ/src/components/MathText.tsx)), แนบรูปภาพโจทย์ผ่าน Private Storage bucket `lumio-media` พร้อม signed URL ([mediaStorageService.ts](file:///d:/โปรเจก/เเอพ/src/services/mediaStorageService.ts)), รองรับโจทย์ **ปรนัย / เติมคำตอบ / จับคู่ / แสดงวิธีทำ (ครูตรวจ)**, และ `max_attempts`
- **Phase 4:** ตรวจคำตอบฝั่งเซิร์ฟเวอร์ครบทั้ง 4 รูปแบบ (กันส่งเฉลย/เฉลยจับคู่ก่อนส่งงาน), รองรับ **จำกัดจำนวนครั้ง** ใน SQL RPC, คิวครูตรวจวิธีทำ ([TeacherGradingQueue.tsx](file:///d:/โปรเจก/เเอพ/src/components/TeacherGradingQueue.tsx)) และ component โจทย์กลาง ([QuestionInput.tsx](file:///d:/โปรเจก/เเอพ/src/components/student/QuestionInput.tsx)) ใช้ร่วมกันทั้งอนุบาล ประถม มัธยม
- **Phase 5:** รายงานวิเคราะห์หัวข้อที่อ่อน + 10 ข้อที่ผิดบ่อย + คะแนนรายบุคคล พร้อมส่งออก **CSV (UTF-8 BOM กันภาษาไทยเพี้ยนใน Excel และกัน Formula Injection)** ([ReportsPanel.tsx](file:///d:/โปรเจก/เเอพ/src/components/ReportsPanel.tsx), [analyticsService.ts](file:///d:/โปรเจก/เเอพ/src/services/analyticsService.ts)), PWA `NetworkOnly`, [OfflineBanner.tsx](file:///d:/โปรเจก/เเอพ/src/components/OfflineBanner.tsx), และคู่มือสำรองข้อมูลฉบับนี้
