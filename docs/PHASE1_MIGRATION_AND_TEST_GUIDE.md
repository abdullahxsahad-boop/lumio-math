# คู่มือรัน SQL Migration, สร้างข้อมูลทดสอบ, ทดสอบ และย้อนกลับ — Phase 1

เอกสารนี้สรุปขั้นตอนติดตั้งและทดสอบความปลอดภัย **Phase 1 (Auth, สิทธิ์, RLS, PDPA และนโยบาย PIN)** บน Supabase **โดยไม่ลบข้อมูลเดิมในระบบ**

---

## 1. ลำดับการปล่อยขึ้นระบบ (Deployment Order)

> **สำคัญมาก:** ต้องรัน `20261230120000_phase1_force_legacy_weak_pin_change.sql` **หลัง Deploy Edge Functions และหน้าเว็บใหม่แล้วเท่านั้น**

1. **รัน SQL Migration พื้นฐาน (Supabase Dashboard → SQL Editor):**
   - [20261229000000_quiz_schedule_and_late_status.sql](file:///d:/โปรเจก/เเอพ/supabase/migrations/20261229000000_quiz_schedule_and_late_status.sql) *(หากยังไม่เคยรัน; จำเป็นก่อน deploy `backup-admin`/`backup-worker`)*
   - [20261230000000_phase1_auth_rls_pdpa.sql](file:///d:/โปรเจก/เเอพ/supabase/migrations/20261230000000_phase1_auth_rls_pdpa.sql)
2. **Deploy Edge Functions ทันที:**
   ```powershell
   npx supabase functions deploy student-pin-auth staff-admin
   ```
3. **Deploy หน้าเว็บ Frontend เวอร์ชันใหม่ทันที**
   *(ช่วงช่องว่างระหว่างข้อ 1 → 3 หน้าเว็บเก่าจะเรียก `start_student_quiz_attempt` / `save_student_quiz_draft` เดิมไม่ได้ เพราะ SQL เพิกถอนสิทธิ์เพื่อบังคับผ่าน `*_guarded` แล้ว)*
4. **หลัง Deploy ฟังก์ชันและหน้าเว็บเสร็จแล้ว ให้รัน SQL บังคับเปลี่ยนบัญชี `1234` แบบเก่า:**
   - [20261230120000_phase1_force_legacy_weak_pin_change.sql](file:///d:/โปรเจก/เเอพ/supabase/migrations/20261230120000_phase1_force_legacy_weak_pin_change.sql)
   - *ไม่แก้ไฟล์ migration เดิม, ไม่กระทบบัญชี `pbkdf2$` ที่ตั้ง PIN แข็งแรงเอง, ไม่ลบข้อมูลใด ๆ*

---

## 2. Session ที่ล็อกอินค้างอยู่ของบัญชี `1234` ถูกจัดการอย่างไร?

| รูปแบบ `pin_hash` ของบัญชี `1234` | สิ่งที่เกิดขึ้นกับ Session ที่ล็อกอินค้างอยู่ |
|---|---|
| **Legacy hash (`h_640068304c88c912`)** | เมื่อรัน `20261230120000_...` จะตั้ง `must_change_pin = true`, `temp_pin_expires_at = null` **และเพิ่ม `pin_version = pin_version + 1`** → Session/JWT เก่าที่ค้างอยู่ทุกแท็บจะ **ถูกปฏิเสธทันที** (`SESSION_REVOKED`) ในคำขอ DB/RPC ถัดไป และถูกบังคับให้ล็อกอินใหม่เพื่อเข้าสู่หน้าเปลี่ยน PIN |
| **Salted `pbkdf2$` ที่ PIN เป็น `1234`** | Postgres มองไม่เห็น plaintext ภายใต้ salted hash จึงตรวจไม่ได้ด้วย SQL — Session เก่าที่ค้างอยู่จะยังใช้งานได้ **จนกว่า** นักเรียนจะล็อกอินใหม่ (เมื่อล็อกอินด้วย `1234` สำเร็จ `student-pin-auth` จะตั้ง `must_change_pin = true`, เพิ่ม `pin_version` เพื่อ **ยกเลิก session เดิมทุกเครื่อง/แท็บอื่นทันที**, และส่งหน้าจอเข้า `ForcePinChangeGate`) หรือ Admin รันสคริปต์ตรวจสอบ `pbkdf2$` ฝั่งเซิร์ฟเวอร์แบบ batch เพิ่มเติมในภายหลัง |

---

## 3. สคริปต์สร้างข้อมูลสมมติ (สำหรับโปรเจกต์ทดสอบเท่านั้น!)

> **ห้ามรันกับฐานข้อมูลโรงเรียนจริง (Production)**

ใช้สคริปต์ [seed-phase1-test.mjs](file:///d:/โปรเจก/เเอพ/scripts/seed-phase1-test.mjs) เพื่อสร้างข้อมูลสมมติครบทั้ง 2 โรงเรียน, 2 ห้องในโรงเรียน A, บัญชี `auth.users` จริง, คำตอบ/คะแนนจริงของ `STU-A2` / `STU-A2R` / `STU-B1`, บัญชี `1234` ทั้งแบบ legacy `h_` และ `pbkdf2$`, และคำขอรีเซ็ต PIN ค้างอนุมัติของ `STU-A1`:

```powershell
# PowerShell — ชี้ไปที่โปรเจกต์ทดสอบ (Staging/Test) เท่านั้น
$env:SUPABASE_URL = "https://<TEST-PROJECT-REF>.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "<TEST-PROJECT-SERVICE-ROLE-KEY>"
# ไม่บังคับ: กำหนดรหัสผ่านครู/Admin ทดสอบเอง หรือปล่อยให้สคริปต์สุ่มและพิมพ์ออกมาครั้งเดียว
# $env:TEST_STAFF_PASSWORD = "<STRONG-TEST-PASSWORD>"

node scripts/seed-phase1-test.mjs --confirm-test-project

# เมื่อทดสอบเสร็จแล้ว ลบเฉพาะข้อมูลสมมติที่สคริปต์สร้าง (SCH-A-P1TEST / SCH-B-P1TEST)
node scripts/seed-phase1-test.mjs --cleanup --confirm-test-project
```

---

## 4. Checklist ทดสอบฉบับสมบูรณ์

### บัญชีและข้อมูลสมมติ (สร้างจาก `seed-phase1-test.mjs`)
- **โรงเรียน A (`SCH-A-P1TEST`)** — *บังคับ*
  - `ADMIN-A`, `TEACHER-A1` (ห้อง **ป.1/1 `ROOM-A1`**), `TEACHER-A2` (ห้อง **ป.1/2 `ROOM-A2`**)
  - `STU-A1` (`67001`, `ROOM-A1`, PIN `4829`) — **ยังไม่ส่ง `QUIZ-A1`** + มีคำขอรีเซ็ต PIN `pending` รอไว้
  - `STU-A2` (`67002`, `ROOM-A1`, PIN `7531`) — **มี `quiz_attempts`, `student_answers`, `scores` จริงแล้ว** (20/20)
  - `STU-A2R` (`67101`, `ROOM-A2`, PIN `9042`) — **มี `quiz_attempts`, `student_answers`, `scores` จริงแล้ว** (20/20)
  - `STU-A_LEGACY1234` (`67004`, `ROOM-A1`, PIN `1234` แบบ legacy hash `h_640068304c88c912`)
  - `STU-A_PBKDF2_1234` (`67005`, `ROOM-A1`, PIN `1234` แบบ `pbkdf2$`)
- **โรงเรียน B (`SCH-B-P1TEST`)** — *บังคับ*
  - `ADMIN-B`, `TEACHER-B1` (ห้อง **ป.1/1 `ROOM-B1`**)
  - `STU-B1` (`68001`, `ROOM-B1`, PIN `6184`) — **มี `quiz_attempts`, `student_answers`, `scores` จริงแล้ว** (20/20)

### ขั้นตอนทดสอบ

| # | หัวข้อทดสอบ | บัญชีที่ใช้ | ขั้นตอน | ผลที่คาดหวัง | ผลจริง |
|---|---|---|---|---|---|
| 1 | Sanity Check สิทธิ์คอลัมน์ & RPC | SQL Editor | รัน query ตรวจสิทธิ์ในข้อ 5 ด้านล่าง | ทั้ง 5 ค่า (`can_select_pin_hash`, `can_update_must_change_pin`, `can_exec_unguarded_*`) เป็น `false` | [ ] |
| 2 | ปิด self-reset ด้วย `join_code` | ไม่ล็อกอิน | `POST /functions/v1/student-pin-auth` ด้วย `action: "resetPin"`, `joinCode: "P1A-R1"` | ได้ `403` และ `error: "PIN_SELF_RESET_DISABLED"` | [ ] |
| 3 | แจ้งลืม PIN ไม่รั่วว่ามีบัญชีจริง | ไม่ล็อกอิน | หน้าล็อกอิน → **แจ้งลืม PIN** → ส่งรหัสจริง (`67002`) และรหัสมั่ว (`999999`) | ทั้งคู่ได้ `200 OK` ข้อความเหมือนกันทุกตัวอักษร | [ ] |
| 4 | Rate limit แจ้งลืม PIN | ไม่ล็อกอิน | กดแจ้งลืม PIN ซ้ำติดกัน 6 ครั้งจาก IP เดิม | ครั้งที่ 5–6 ได้ `429 RATE_LIMITED` และไม่สร้างแถวซ้ำใน `pin_reset_requests` | [ ] |
| 5 | ห้ามตั้ง PIN `1234` / เดาง่าย (สมัครใหม่) | ไม่ล็อกอิน | สมัครด้วย `joinCode: "P1A-R1"` แล้วลอง PIN `1234`, `1111`, `4321`, `123456` (ทั้ง UI และยิง API ตรง) | UI บล็อกและ API คืน `400 WEAK_PIN` ทุกค่า | [ ] |
| 6 | ห้าม Admin ตั้ง PIN `1234` / เดาง่าย | `ADMIN-A` | หน้า Admin → รีเซ็ต PIN `STU-A1` → กรอก `1234` / `0000` (และยิง `staff-admin` ตรง) | ปฏิเสธด้วย `400 WEAK_PIN`; ปุ่ม **สุ่ม PIN 6 หลัก** และโหมดเว้นว่างให้ PIN ที่ผ่าน `isWeakPin() === false` | [ ] |
| 7 | ครูห้องอื่น (`TEACHER-A2`) ดู/อนุมัติคำขอ `ROOM-A1` ไม่ได้ | `TEACHER-A2` | เปิดแท็บ **คำขอรีเซ็ต PIN** และยิง `approvePinResetRequest` ด้วย `pendingResetRequestIdForStuA1` | ไม่เห็นคำขอของ `STU-A1` และ API คืน `403 FORBIDDEN_CLASSROOM` | [ ] |
| 8 | **Admin ต่างโรงเรียน (`ADMIN-B`) อนุมัติ/ปฏิเสธรีเซ็ต PIN โรงเรียน A ไม่ได้** | `ADMIN-B` | เปิดแท็บ **คำขอรีเซ็ต PIN** และยิง `approvePinResetRequest` + `rejectPinResetRequest` ด้วย `pendingResetRequestIdForStuA1` | ไม่เห็นคำขอของ `SCH-A-P1TEST` และ API คืน `404 REQUEST_NOT_PENDING` (กรอง `school_id = staff.schoolId`) และคำขอของ `STU-A1` ยังคงเป็น `pending` | [ ] |
| 9 | ครูประจำห้อง (`TEACHER-A1`) อนุมัติ & ยกเลิก session เดิม | `TEACHER-A1` + `STU-A1` | เปิดล็อกอิน `STU-A1` ค้างไว้ในแท็บ A → `TEACHER-A1` อนุมัติคำขอของ `STU-A1` → กลับไปแท็บ A แล้วรีเฟรช/เริ่มแบบทดสอบ | ได้ PIN สุ่ม 6 หลักครั้งเดียว + มีแถว `approved_temp_pin` ใน audit log; แท็บ A ถูกเตะออก (`SESSION_REVOKED`) | [ ] |
| 10 | บังคับเปลี่ยน PIN (UI + Server) & ห้ามตั้ง PIN เดาง่าย | `STU-A1` | ล็อกอินด้วย PIN ชั่วคราว → ลองเรียก `get_student_visible_lessons()` และ `start_student_quiz_attempt_guarded(...)` → ลองตั้ง PIN ใหม่เป็น `1234` และซ้ำ PIN ชั่วคราว → สุดท้ายตั้ง `5928` | RPC คืน `MUST_CHANGE_PIN`; `1234` คืน `WEAK_PIN`; ซ้ำเดิมคืน `NEW_PIN_SAME_AS_CURRENT`; `5928` ผ่านและบันทึก `student_changed_own_pin` | [ ] |
| 11 | **เริ่ม → บันทึก draft → ส่งแบบทดสอบ → เห็นคะแนนและเฉลย** | `STU-A1` (หลังเปลี่ยนเป็น `5928`) | เปิด `QUIZ-A1` → ตอบข้อ 1 (`5`) รอบันทึก draft → ตอบข้อ 2 (`5`) → กดส่งคำตอบ → ดูหน้าผลคะแนนและเฉลย | เริ่ม/บันทึก/ส่งผ่าน `*_guarded` RPC สำเร็จ, ได้คะแนน **20/20 (100%)**, เห็นเฉลยและคำอธิบายครบ **หลังส่งเท่านั้น**, มีแถวใน `quiz_attempts`, `student_answers`, `scores` | [ ] |
| 12 | PIN ชั่วคราวหมดอายุ | `STU-A1` (หรือบัญชีทดสอบ) | ครู/Admin ออก PIN ชั่วคราว → ปรับ `temp_pin_expires_at` เป็นอดีตใน SQL → ลองล็อกอิน | คืน `401 TEMP_PIN_EXPIRED` และบันทึก `temp_pin_expired_login` | [ ] |
| 13 | Legacy `1234` (`h_`) หลังรัน `20261230120000` | `STU-A_LEGACY1234` (`67004`) | เปิด session ค้างก่อนรัน `20261230120000` → รัน migration → รีเฟรช session เก่า → ล็อกอินใหม่ด้วย `1234` → เปลี่ยนเป็น `8391` | session เก่าถูก `SESSION_REVOKED`; ล็อกอินด้วย `1234` เข้าหน้า `ForcePinChangeGate` (ไม่มีวันหมดอายุ); มีแถว `legacy_1234_flagged`; เปลี่ยนเป็น `8391` แล้วเข้าเรียนได้ | [ ] |
| 14 | Salted `pbkdf2$` `1234` ถูกบังคับเปลี่ยนตอนล็อกอิน | `STU-A_PBKDF2_1234` (`67005`) | เปิด session ค้างในแท็บ A → เปิดแท็บ B ล็อกอินด้วย `1234` → รีเฟรชแท็บ A | แท็บ B เข้าหน้า `ForcePinChangeGate` (`must_change_pin = true`, `weakPinFlagged = true`); แท็บ A ถูกยกเลิก (`SESSION_REVOKED`) เพราะ `pin_version` เพิ่มขึ้น; มีแถว `weak_pin_login_flagged` | [ ] |
| 15 | **แยกข้อมูลข้ามนักเรียน / ห้อง A2 / โรงเรียน B (มีข้อมูลจริงแล้ว)** | `STU-A1` | รัน SQL เคส A ในข้อ 5 ด้านล่าง | `profiles` = 1, `students` = 1, `other_scores` = 0 (ไม่เห็นคะแนนของ `STU-A2`, `STU-A2R`, `STU-B1`), `other_attempts` = 0, `other_answers` = 0, `direct_questions` = 0 | [ ] |
| 16 | **ครูอ่านคำตอบห้องตนเองได้ แต่ไม่เห็นห้อง A2 และโรงเรียน B** | `TEACHER-A1` | รัน SQL เคส B ในข้อ 5 ด้านล่าง | `room_a1_answers` > 0 (เห็นของ `STU-A2` และ `STU-A1`), **`room_a2_answers` = 0** (ไม่เห็น `STU-A2R`), **`school_b_answers` = 0** (ไม่เห็น `STU-B1`) | [ ] |
| 17 | PDPA Notice | บัญชีที่ `pdpa_consented_at is null` | ล็อกอินครั้งแรก | แสดงหน้าต่าง PDPA (ไม่มีปุ่มกากบาท และกด `Escape` ปิดไม่ได้) พอกดยอมรับแล้วบันทึก `pdpa_consented_at` และ `pdpa_policy_version` | [ ] |

---

## 5. SQL Sanity Check และทดสอบ RLS (ใช้ `begin; ... rollback;`)

```sql
-- A) Sanity Check สิทธิ์คอลัมน์และ RPC (ต้องได้ false ทั้ง 5 ค่า)
select
  has_column_privilege('authenticated', 'public.students', 'pin_hash', 'SELECT') as can_select_pin_hash,
  has_column_privilege('authenticated', 'public.students', 'must_change_pin', 'UPDATE') as can_update_must_change_pin,
  has_function_privilege('authenticated', 'public.start_student_quiz_attempt(uuid, uuid)', 'EXECUTE') as can_exec_unguarded_start,
  has_function_privilege('authenticated', 'public.save_student_quiz_draft(uuid, uuid, integer, jsonb)', 'EXECUTE') as can_exec_unguarded_draft,
  has_function_privilege('authenticated', 'public.submit_student_quiz_attempt(uuid, jsonb)', 'EXECUTE') as can_exec_unguarded_submit;

-- B) เคส A: STU-A1 ต้องไม่เห็นข้อมูล/คำตอบ/คะแนนของ STU-A2, STU-A2R และ STU-B1 และห้ามอ่าน questions โดยตรง
begin;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"<AUTH_USER_ID_STU_A1>","role":"authenticated","app_metadata":{"lumio_pv":1}}';

  select count(*) as visible_profiles from public.profiles;
  select count(*) as visible_students from public.students;
  select count(*) as other_scores from public.scores where student_id <> public.current_student_id();
  select count(*) as other_attempts from public.quiz_attempts where student_id <> public.current_student_id();
  select count(*) as other_answers
  from public.student_answers sa
  join public.quiz_attempts qa on qa.id = sa.attempt_id
  where qa.student_id <> public.current_student_id();
  select count(*) as direct_questions from public.questions;
rollback;

-- C) เคส B: TEACHER-A1 เห็นคำตอบห้อง A1 แต่ไม่เห็นห้อง A2 และโรงเรียน B
begin;
  set local role authenticated;
  set local request.jwt.claims = '{"sub":"<AUTH_USER_ID_TEACHER_A1>","role":"authenticated"}';

  select count(*) as room_a1_answers
  from public.student_answers sa
  join public.quiz_attempts qa on qa.id = sa.attempt_id
  join public.students s on s.id = qa.student_id
  where s.classroom_id = '<ROOM_A1_ID>';

  select count(*) as room_a2_answers
  from public.student_answers sa
  join public.quiz_attempts qa on qa.id = sa.attempt_id
  join public.students s on s.id = qa.student_id
  where s.classroom_id = '<ROOM_A2_ID>';

  select count(*) as school_b_answers
  from public.student_answers sa
  join public.quiz_attempts qa on qa.id = sa.attempt_id
  join public.students s on s.id = qa.student_id
  where s.school_id = '<SCHOOL_B_ID>';
rollback;
```

---

## 6. วิธีย้อนกลับอย่างปลอดภัย (Safe Rollback SQL)

คืนนโยบาย RLS และสิทธิ์ RPC กลับสภาพก่อน Phase 1 **โดยไม่ลบตาราง `pin_reset_requests`, `pin_reset_audit_logs` หรือข้อมูลผู้ใช้ใด ๆ**:

```sql
drop policy if exists "profiles_select_scoped" on public.profiles;
create policy "profiles_select_same_school" on public.profiles
  for select using (id = current_profile_id() or school_id = current_profile_school_id());

drop policy if exists "student_answers_scoped" on public.student_answers;
create policy "student_answers_scoped" on public.student_answers
  for select using (
    exists (
      select 1 from public.quiz_attempts qa
      join public.students s on s.id = qa.student_id
      where qa.id = student_answers.attempt_id
        and s.school_id = current_profile_school_id()
        and (current_profile_role() = 'admin' or s.profile_id = current_profile_id())
    )
  );

grant execute on function public.start_student_quiz_attempt(uuid, uuid) to authenticated;
grant execute on function public.save_student_quiz_draft(uuid, uuid, integer, jsonb) to authenticated;
```

*(หากจำเป็นต้องถอยกลับหน้าเว็บ ให้ revert commit/branch และ Deploy Edge Functions เวอร์ชันเดิมควบคู่กัน)*
