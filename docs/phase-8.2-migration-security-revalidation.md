# PHASE 8.2 — Migration Security Revalidation

**วันที่ตรวจ:** 21 ธันวาคม 2026  
**ขอบเขต:** Read-only 100% — อ่าน migration 12 ไฟล์ + Edge Functions ที่เกี่ยวข้อง + frontend calls  
**ข้อจำกัดที่ปฏิบัติตาม:** ไม่รัน SQL/Migration, ไม่ Deploy, ไม่แก้โค้ดเดิม, ไม่ Commit, ไม่เชื่อมฐานข้อมูล  
**Repo:** `D:\โปรเจก\เเอพ` branch `main` @ `18eeb12`  
**Staging target (ยังไม่เชื่อม):** `lumio-staging-sg` / `plewybkegllrifpvsydn` (Singapore)

---

## 1. สรุปผู้บริหาร (Verdict)

- **ลำดับ migration 12 ไฟล์ถูกต้องตามเวลา และบนฐานข้อมูลเปล่า (fresh empty DB) คาดว่า รันผ่านทั้งชุดได้** — backfill ทั้งหมดเป็น no-op เมื่อไม่มีข้อมูล, pre-flight abort ใน `20261220120000` ผ่านเมื่อไม่มีแถวผิด
- **ช่องโหว่ร้ายแรงที่สุดที่เคยมี (นักเรียนปลอมสถานะ `submitted` เอง แล้วเปิดเฉลย) ถูกปิดแล้วโดย migration สุดท้าย** (`20261220120000` revoke การเขียน `quiz_attempts` โดยตรง + ใช้ guarded submit RPC) — แต่ **ยังเหลือช่อง “ส่งว่าง → อ่านเฉลย → ทำใหม่ไม่จำกัดครั้ง”** ซึ่งต้องตัดสินใจเชิงนโยบายก่อนใช้งานจริง
- **ยังไม่พร้อมรัน Migration ขึ้น Staging** จนกว่าจะปิด/ยอมรับความเสี่ยงข้อ B1–B4 ด้านล่าง และยืนยันว่า staging เป็นฐานเปล่า

### ความเสี่ยงที่เหลือ (Blockers ก่อนใช้งานจริง)

| ID | เรื่อง | ระดับ | หลักฐาน |
|---|---|---|---|
| B1 | Answer-harvesting loop: ส่งคำตอบว่างได้เฉลยทันที (`answer_and_explanation`) แล้วเริ่ม attempt ใหม่ได้ไม่จำกัด ไม่มี attempt cap / unique constraint | **High** | `20261217000000_student_quiz_rpcs.sql:138-146,195,226-235`; review เปิดเมื่อ `submitted` ที่ `20261213120000_explanation_policy_and_experience.sql:33-34,41` |
| B2 | `academic_year_id` เป็น nullable ตลอดกาล: unique ของ `grades` หลุดเมื่อ NULL, backfill อาจทิ้ง NULL, และ `20261216` เพิ่ม PK รวมปีการศึกษาจะ fail ถ้ามีแถว NULL | **High** | `20261213000000_academic_year_isolation.sql:14-25,50-64`; `20261216000000_assignment_year_keys.sql:2-8` |
| B3 | Migration บางตัว fail บนข้อมูลเดิม: ปี active ซ้ำชน partial unique index, admin ซ้ำชน partial unique index, `lesson_classrooms` ผิดเงื่อนไขถูก pre-flight abort | Medium–High (เฉพาะ DB ที่มีข้อมูล) | `20261213140000_school_current_academic_year.sql:16-18`; `20261213160000_single_admin_security.sql:79-81`; `20261220120000_security_boundary_hardening.sql:21-36` |
| B4 | PIN/join-code rate-limit ผูกกับ IP เป็นหลัก ไม่มีตัวนับรายนักเรียน/โรงเรียน — หมุน IP คือหลบ limit; ใช้ IP ร่วม (NAT โรงเรียน) มีทาง DoS ล็อกตัวเอง | Medium | `supabase/functions/student-pin-auth/index.ts:106-132`; limiter ใน `20261215000000_student_pin_auth.sql:22-83` (ตัว limiter เองแข็งแกร่ง) |

### ช่องที่ปิดแล้วโดย migration ชุดเต็ม (ยืนยันแล้ว)

- **Storage `lumio-backups`:** bucket `public=false`, จำกัด 50MB + MIME xlsx และการเพิ่ม `as restrictive` ที่ `20261212130000_excel_backup_restore.sql:68-74` เพียงพอ — restrictive policy ถูก AND กับทุก policy อื่น จึงบล็อก anon/authenticated แม้มี permissive policy อื่น (ทั้งใน repo และที่สร้างจาก Dashboard) เหลือทางเดียวคือ `service_role` ผ่าน Edge Function ✓
- **เฉลยราย RPC:** `get_student_quiz_review` ต้อง `status='submitted'` + เจ้าของ attempt (`20261213120000...:40-42`), `hidden` ซ่อนคำตอบ+คำอธิบาย, `answer_only` ซ่อนคำอธิบาย (`:33-34`) และการปลอม status ถูกปิดใน `20261220` (`:321,324,356-357`) ✓ ส่วน `get_student_visible_questions` ไม่คืน `correct_answer`/`explanation` เลย (`20261217...:34-42`) และนักเรียน SELECT `questions` โดยตรงไม่ได้ (ไม่มี student policy) ✓
- **`pin_hash`:** ถูก revoke ระดับคอลัมน์แล้ว (`20261220120000...:3-19`), backup trigger ตัดคีย์ `pin*` ออก, Excel backup ไม่รวม `pin_hash`/`auth_user_id` ✓
- **Admin เดียวต่อโรงเรียน:** partial unique index บน `profiles(school_id) WHERE role='admin'` + trigger + RLS (`20261213160000...:41-81,94-116`) แข็งแกร่ง — ไม่พบช่องยกระดับเป็น admin ✓
- **Cross-school admin read** ใน migration ต้น ๆ (`20261213`) ถูกแก้ใน `20261220:59-111` (บังคับ `school_id` ตรงกับ profile) ✓
- **Fake score:** นักเรียนเขียน `quiz_attempts` โดยตรงไม่ได้หลัง `20261220:321` ต้องผ่าน `submit_student_quiz_attempt_guarded` ✓

### ประเด็นรองที่ควรเก็บ (ไม่บล็อก staging แบบเปล่า แต่แก้ก่อน production)

1. Review RPC ขาดการเช็ก role/active/enrollment (`20261213120000:40-42`) — นักเรียนถูก suspend ยังอ่าน review เก่าได้
2. `auth_user_id` ในโปรไฟล์แก้โดยเจ้าของได้ (trigger ใน `20261213160000:51-61` ไม่เช็กคอลัมน์นี้); โปรไฟล์โรงเรียนเดียวกันอ่านกันเองได้หมด (`:94-99` เปิดเผย `auth_user_id`/role) — ควรแคบสิทธิ์ลง
3. Defense-in-depth ด้าน grants: `students` (write), `student_answers`, `scores` ยังไม่ revoke ระดับตารางเหมือน `quiz_attempts` — ปัจจุบันพึ่ง RLS อย่างเดียว ถ้าเพิ่ม permissive policy ในอนาคตจะเปิดช่องทันที
4. `get_student_visible_lessons` คืนทุกคอลัมน์รวม `content_blocks` (`20261217:7-13`) — ถ้าครูปักเฉลยไว้ใน content จะหลุดนโยบาย 3 โหมด
5. `save_student_quiz_draft` ไม่จำกัดขนาด/คีย์ของ jsonb (`20261217:91`) — เสี่ยง DoS/ค่าใช้จ่าย
6. ไม่มี composite FK ผูก (school, year, grade, classroom) ให้ตรงกัน — แถวที่ผสมข้ามโรงเรียนจะ “ตายเงียบ” (fail-closed ไม่รั่ว แต่ใช้งานไม่ได้)
7. Backup trigger ไม่ครอบ `schools` และ `student_enrollments` — การเปลี่ยนแปลงสองอย่างนี้ไม่เข้า outbox/restore

---

## 2. รายไฟล์ (โดยย่อ)

| # | Migration | หน้าที่หลัก | หมายเหตุสำคัญ |
|---|---|---|---|
| 1 | `20261211000000_base_schema.sql` | 15 ตารางหลัก + `current_profile_*()` + เปิด RLS ทุกตาราง (ไม่มี policy/grant ในไฟล์นี้) | ต้องการ schema `auth.users` (Supabase-managed) |
| 2 | `20261212000000_backup_restore_control_plane.sql` | `backup_outbox/runs`, `restore_runs`, trigger เข้า outbox 13 ตาราง, revoke client ทั้งหมด | ตัดคีย์ลับออกจาก payload |
| 3 | `20261212130000_excel_backup_restore.sql` | `backup_audit_logs`, storage bucket ส่วนตัว + restrictive policy | แก้ล่าสุด: เพิ่ม `as restrictive` ✓ |
| 4 | `20261213000000_academic_year_isolation.sql` | เพิ่ม `academic_year_id` (nullable) + backfill, `student_enrollments`, 2 policies | จุดอ่อน B2 เริ่มที่นี่; admin policy รั่วข้ามโรงเรียน (แก้ใน #12) |
| 5 | `20261213120000_explanation_policy_and_experience.sql` | `explanation_policy` 3 โหมด + RPC review | แก้ล่าสุด: เพิ่ม `status='submitted'` ✓ |
| 6 | `20261213140000_school_current_academic_year.sql` | `schools.current_academic_year_id` + RPC | เสี่ยง fail ถ้า active year ซ้ำ (B3) |
| 7 | `20261213160000_single_admin_security.sql` | ล็อก admin เดียว/โรงเรียน + trigger กันแก้ role/school | เสี่ยง fail ถ้า admin ซ้ำ (B3) |
| 8 | `20261214000000_rls_and_rpc_hardening.sql` | Policies ทุกตาราง + แข็ง RPC ปีปัจจุบัน | Snapshot นี้ยังมี `quiz_attempts FOR ALL` (ปิดใน #12) |
| 9 | `20261215000000_student_pin_auth.sql` | ตารางจับเวลา PIN ผิด (service_role เท่านั้น, 5 ครั้ง/15 นาที) | ตัว auth จริงอยู่ Edge Function `student-pin-auth` |
| 10 | `20261216000000_assignment_year_keys.sql` | เพิ่มปีการศึกษาเข้า PK ของการมอบหมายครู | เสี่ยง fail ถ้ามี NULL (B2) |
| 11 | `20261217000000_student_quiz_rpcs.sql` | 5 RPC นักเรียน (เห็นบทเรียน/คำถาม, draft, start, submit) + grant review RPC | จุดอ่อน B1 อยู่ที่นี่ |
| 12 | `20261220120000_security_boundary_hardening.sql` | Revoke `pin_hash`, ปิดเขียนตรง `quiz_attempts`, guarded submit, ขอบเขตบทเรียน-ห้องเรียน | ปิดช่องร้ายแรงส่วนใหญ่ ✓ |

---

## 3. Git worktree (ตรวจ ณ เวลาที่ทำ PHASE นี้)

- Branch `main`, commit ล่าสุดใน repo: `18eeb12 Prevent iOS input zoom on mobile`
- Modified 25 ไฟล์ และ **untracked จำนวนมาก โดยเฉพาะ migration 7/12 ไฟล์ยังไม่ถูก track** (`base_schema`, `single_admin_security`, `rls_and_rpc_hardening`, `student_pin_auth`, `assignment_year_keys`, `student_quiz_rpcs`, `security_boundary_hardening`) รวมถึง Edge Functions `student-pin-auth/`, `staff-admin/` และไฟล์ test
- **ห้ามเด็ดขาด:** `git reset --hard`, `git clean`, `git stash` แบบเหมารวม — งานที่ยังไม่ commit จะหาย
- ยังไม่มี `.env.local`/`.env.staging`, ไม่มี `project_id` ใน `supabase/config.toml`, ไม่มี `supabase/seed.sql`

---

## 4. เงื่อนไขก่อน PHASE 8.3 / 8.4

**ต้องตัดสินใจ/ทำก่อนเชื่อม CLI หรือรัน Migration:**

1. ยืนยัน `lumio-staging-sg` (`plewybkegllrifpvsydn`) เป็นฐานเปล่า ไม่ใช่ production/โปรเจกต์ Seoul เดิม
2. ตัดสินใจนโยบาย B1 (จำกัดจำนวน attempt / ล็อกหลังส่ง / เปิดเฉลยเฉพาะเมื่อครูอนุญาต) และแก้ RPC ให้ตรงนโยบาย
3. วางแผนแก้ B2 (ตั้ง `NOT NULL` หลัง backfill ที่จูงใจได้ หรือใช้ `NULLS NOT DISTINCT` กับ unique ของ `grades`) ก่อนรันบน DB ที่มีข้อมูล
4. จัดประเภทและ commit ไฟล์ untracked เป็นชุด ๆ (โดยเฉพาะ 7 migration) เพื่อให้ประวัติชัดเจน — ห้ามแตะแบบเหมารวม
5. เตรียม `seed.sql` สำหรับ bootstrap (โรงเรียน/ปีการศึกษา/admin) และขั้นตอนสร้าง admin แรกคนเดียว

**ข้อห้ามระหว่างนี้:** ห้ามใส่ `SUPABASE_SERVICE_ROLE_KEY` ใน frontend/`VITE_*`, ห้ามเปิดเผย secret ในแชท/log/git, ห้ามรัน `supabase link`/`db push` จนกว่าเงื่อนไขข้างบนจะผ่าน

---

## 5. สถานะ

- [x] ตรวจ migration 12 ไฟล์ + การแก้ 2 จุดล่าสุดแบบ read-only
- [x] ตรวจ storage privacy, RLS, RPC เฉลย, single-admin, PIN auth, grants
- [x] ตรวจ Git worktree
- [x] ตัดสินใจ B1/B2 และแก้ migration (ดูหัวข้อ 6)
- [ ] เตรียม Supabase CLI + `.env.local` (PHASE 8.3)
- [ ] รัน Migration บน staging (PHASE 8.4 — ต้องยืนยัน target ก่อนเท่านั้น)

---

## 6. สิ่งที่แก้ในขั้นที่ 1 (21 ธันวาคม 2026) + ผลทดสอบจริง

แก้ในไฟล์ migration เดิม (staging ยังไม่เคยรัน migration จึงไม่ต้องสร้างไฟล์ใหม่) ยังไม่เชื่อม Supabase จริง:

1. **B1 — หนึ่ง submitted attempt ต่อนักเรียนต่อบทเรียน** (`20261217000000_student_quiz_rpcs.sql`): `start` คืน attempt ที่ส่งแล้วแทนการเริ่มใหม่, `save draft`/`submit` ปฏิเสธถ้ามี submitted อื่น (`ATTEMPT_ALREADY_SUBMITTED`), partial unique index `idx_quiz_attempts_single_submitted_per_lesson` เป็นด่านสุดท้ายกัน race, จำกัดขนาด draft/submit payload 256KB · ครู reset ได้โดยลบ submitted attempt ของนักเรียน (ตามสิทธิ์ RLS เดิม — ควรตรวจสิทธิ์ลบนี้อีกครั้งก่อนเปิดใช้จริง)
2. **B2 — `academic_year_id` NOT NULL** (`20261213000000_academic_year_isolation.sql`): guard แบบ fail-loud ถ้า backfill ไม่ครบ แล้ว `SET NOT NULL` ให้ `grades`, `teacher_grades`, `teacher_classrooms`, `quiz_attempts`, `scores`
3. **Review RPC fail-closed + เช็ก role/active** (`20261213120000_explanation_policy_and_experience.sql`): `correct_answer` โชว์เฉพาะเมื่อ policy อนุญาตแบบชัดแจ้ง, เพิ่ม `current_profile_role()='student'` และ `students.status='active'`
4. **`auth_user_id` แก้โดยเจ้าของไม่ได้** (`20261213160000_single_admin_security.sql`): trigger raise `AUTH_USER_LINK_FORBIDDEN` (service_role ยังผูกบัญชีให้ได้ตามเดิม)
5. **Grants defense-in-depth** (`20261220120000_security_boundary_hardening.sql`): revoke การเขียน `student_answers`/`scores` จาก client, เปลี่ยน `students` UPDATE เป็น column-level grant ไม่รวม `pin_hash`
6. **Frontend**: `startQuizAttempt` แนบ graded answers เมื่อได้ submitted attempt กลับมา และทั้ง 3 student views แสดงหน้าเฉลยแทนปุ่มเริ่มที่เงียบหาย
7. **บั๊กเดิมที่พบเพิ่ม: RLS infinite recursion** — policy `students_scoped_read` -> `student_enrollments_scoped` -> subquery `students` วนลูป ทำให้ authenticated SELECT students ไม่ได้บน DB จริง แก้ด้วย helper `current_student_id()` (SECURITY DEFINER) ใน `20261213000000` และใช้แทน subquery ใน policy ของ `20261213`/`20261220`

**การทดสอบที่รันจริง (แทนการอ้างรายงานเก่า):**

- รัน migration ทั้ง 12 ไฟล์บน PostgreSQL 16 (Docker, stub `auth`/`storage` แบบ Supabase) บนฐานเปล่า — **ผ่านทั้งชุด**
- Functional test ใน DB เดียวกัน: insert grade/teacher_grade ไม่ใส่ปีการศึกษา -> NOT NULL violation ✓ · start -> submit -> start ได้ attempt เดิม ✓ · draft หลัง submit และ submit ครั้งที่สอง -> `ATTEMPT_ALREADY_SUBMITTED` ✓ · insert submitted ซ้ำตรง ๆ -> unique violation ✓ · review หลัง submit ได้เฉลยตาม policy ✓ · authenticated insert `scores` / update `pin_hash` -> permission denied ✓ · แก้ `auth_user_id` เอง -> `AUTH_USER_LINK_FORBIDDEN` ✓ · student SELECT students/enrollments เห็นเฉพาะแถวตัวเองโดยไม่ recursion ✓
- `npm test`: ผ่าน 3 ไฟล์ / 7 tests · `npx tsc --noEmit`: ผ่าน · `npm run build`: ผ่าน (warning ขนาด chunk เดิม)

**ยังไม่ทำ:** ไม่ได้รัน migration/deploy บน Supabase staging จริง, ไม่ได้ commit — รอ PHASE 8.3 (CLI/`.env`) และยืนยัน target ก่อน PHASE 8.4
