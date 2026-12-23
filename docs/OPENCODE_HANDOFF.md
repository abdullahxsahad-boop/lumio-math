# LUMIO — Handoff Summary for `opencode`

**Date:** 22 ธันวาคม 2026
**Repo:** `abdullahxsahad-boop/lumio-math` (branch `main`)
**Live Web:** https://abdullahxsahad-boop.github.io/lumio-math/
**Supabase Staging:** `lumio-staging-sg` (`plewybkegllrifpvsydn`, Singapore)

---

## 1. สิ่งที่แก้และพัฒนาแล้วในรอบนี้ (ยังไม่ commit)

### Client & Data Layer
- **`src/services/supabaseDataRepository.ts`**
  - เพิ่ม `fetchAllPages()` + pagination `.range(from, to)` ขนาดหน้า 1,000 แถวใน `rows()` กันข้อมูลถูกตัดเงียบ ๆ เมื่อเกิน 1,000 แถว (แก้ M3)
  - เพิ่ม `createSerialQueue()` และเปลี่ยน `saveDatabase()` / `saveQuizDraft()` ให้รันเรียงคิว FIFO ไม่ชนกันเอง (แก้ High #4)
  - ล้าง `lastPersistedDatabase = null` ตอน `signOut()` กันแคชค้างข้ามบัญชี
- **`src/store/useAppStore.ts`**
  - เพิ่ม `saveError` + `clearSaveError` และส่งต่อไปแสดงผลใน `src/App.tsx` แทนการกลืน error เงียบ ๆ (แก้ High #4)
  - เพิ่ม `authEpochRef` ใน `authenticateStudent`, `authenticateStaff`, `registerStudentRemote`, `logout` กันกรณีล็อกเอาต์ระหว่างรอยืนยันตัวตนแล้วโดนเขียน session กลับ (แก้ M6)
  - ใช้ `dbRef` อัปเดตแบบ sync ใน `updateQuizDraft` กันส่งภาพ draft เก่าเมื่อกดตอบเร็ว ๆ (แก้ M6)
  - แก้ `toggleLessonExplanations` ให้อัปเดต `explanationPolicy` ไปพร้อมกับ `showExplanations` กันค่าถูกทับตอนโหลดใหม่ (แก้ M6)
- **`src/App.tsx`**
  - แสดง dismissible alert banner เมื่อ `saveError` มีค่า (ทั้งหน้า Student / Teacher / Admin)
- **`src/services/supabaseDataRepository.test.ts`** (ไฟล์ใหม่)
  - เพิ่ม unit tests 5 ตัวสำหรับ `fetchAllPages` และ `createSerialQueue`

### Edge Functions (ต้อง deploy ใหม่ขึ้น Supabase!)
- **`supabase/functions/_shared/backupTables.ts`**
  - URL-encode `schoolId`, `academicYearId`, และค่าใน `buildInFilter()` ทุกตัว (แก้ M4)
  - เพิ่ม `Range` pagination (1,000 แถว/หน้า) ใน `fetchJson()` กันไฟล์สำรองตัดข้อมูล
- **`supabase/functions/backup-admin/index.ts`**
  - URL-encode `admin.schoolId` และ `body.backupId`
  - ตรวจสอบ `res.ok` สำหรับ `POST /rest/v1/backup_runs`, `restore_runs`, `backup_audit_logs` แทนการแจ้งสำเร็จเงียบ ๆ (แก้ M4)
- **`supabase/functions/backup-worker/index.ts`**
  - URL-encode `idempotencyKey`
  - ตรวจสอบ `res.ok` สำหรับ `GET/POST backup_runs` และ `backup_audit_logs` (แก้ M4)

### Local Excel Server
- **`server/excelServer.mjs`**
  - จำกัด CORS จาก `*` เป็น allowlist เฉพาะ `127.0.0.1`/`localhost` พอร์ต `5173`/`4173` (ปรับเพิ่มได้ผ่าน env `LUMIO_EXCEL_ALLOWED_ORIGINS`)
  - ปฏิเสธ `Origin` ที่ไม่อยู่ใน allowlist ด้วย `403 FORBIDDEN_ORIGIN` (บรรเทา High #1)

### Uncommitted Existing Change (เดิมมีอยู่ก่อนหน้า)
- **`src/index.css`** — ปรับสีตัวแปร theme (`--lumio-bg`, `--lumio-ink`, `--lumio-primary`, `--lumio-accent`, `--lumio-success`) ให้ตรวจและตัดสินใจ commit หรือ revert ตามความเหมาะสม

> **หมายเหตุ:** `exceljs` ถูกทำ dynamic `import('exceljs')` อยู่แล้วใน `src/services/excelBackupService.ts` และ `src/services/reportExportService.ts` และแยกเป็น chunk `exceljs.min-*.js` (~940 kB) เรียบร้อย

---

## 2. ผลการตรวจสอบล่าสุด

- `npx tsc --noEmit` — **ผ่าน (0 errors)**
- `npm test` — **4 test files / 12 tests ผ่านทั้งหมด**
- `npm run build` — **ผ่าน** (`dist/assets/index-*.js` ~700 kB, `exceljs.min-*.js` ~940 kB lazy chunk, `AdminView` ~124 kB, `TeacherView` ~47 kB)

---

## 3. งานที่ `opencode` ควรทำต่อ (เรียงตามความสำคัญ)

1. **ตรวจและ commit การเปลี่ยนแปลงทั้งหมด**
   - Review `src/index.css` (ไฟล์เดิมที่ยังไม่ commit) + ไฟล์ที่แก้ในรอบนี้
   - Commit และ push ขึ้น `main` เพื่อ trigger GitHub Pages deploy
2. **Deploy Edge Functions ที่แก้ไขขึ้น Supabase**
   - Deploy `backup-admin` และ `backup-worker` (เพราะมีการแก้ `_shared/backupTables.ts`, `backup-admin/index.ts`, `backup-worker/index.ts`)
   - ทดสอบเรียก `backup-admin` (GET/backup/restore_preview) และ `backup-worker` บน staging
3. **อัปเดต `exceljs` / ลดช่องโหว่ `npm audit` (M1)**
   - ปัจจุบัน `npm audit` มี Critical 0, **High 2**, Moderate 5 (หลัก ๆ จาก `exceljs` → `unzipper`/`uuid`)
   - ทดสอบเส้นทาง backup/restore และ report export ซ้ำหลังอัปเดต
4. **ทำให้ Backup & Restore สมบูรณ์ (Production blocker)**
   - สร้างตัว Restore แบบธุรกรรม (transactional) พร้อม Safety Backup อัตโนมัติก่อนเขียนทับ
   - เชื่อมหน้าเว็บ Admin เข้ากับ Edge Function `backup-admin`
   - ตั้ง Cron / Scheduled trigger เรียก `backup-worker` ทุกวันเวลา 23:00 น. (Asia/Bangkok)
5. **ความปลอดภัย PIN Reset & ข้อมูลจริง**
   - พิจารณาปรับ flow `resetPin` ใน `student-pin-auth` (ปัจจุบันใช้รหัสโรงเรียน + รหัสนักเรียน + รหัสเข้าห้องที่แชร์กันทั้งห้อง) เช่น เพิ่มการอนุมัติจากครู/ผู้ดูแล
   - เตรียม script/ขั้นตอนนำเข้าข้อมูลโรงเรียนจริง (นักเรียน/ครู/บทเรียน) และ **อย่า** รัน `server/importSimToSupabase.mjs` กับโปรเจกต์จริง
   - ตั้งค่า SMTP/อีเมลจริงสำหรับรีเซ็ตรหัสครู (เลิกใช้ `@lumio.local`)
   - ลบ/หมุนเวียน Supabase Personal Access Token ที่ใช้ผ่าน CLI เมื่อไม่ใช้แล้ว
6. **Refactor & UI polish (M2 / โครงสร้าง)**
   - แยกไฟล์ขนาดใหญ่ (`AdminView.tsx` ~3,460 บรรทัด, `TeacherView.tsx` ~1,540 บรรทัด, `RoleLoginView.tsx` ~1,360 บรรทัด)
   - รวม logic ฝั่งนักเรียน 3 ระดับ (อนุบาล/ประถม/มัธยม) ที่ซ้ำกัน
   - เปลี่ยน `<select>` ที่เหลือในหน้าบุคลากรเป็น chip ให้สม่ำเสมอ
