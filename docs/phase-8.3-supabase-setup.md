# PHASE 8.3 — Supabase Staging Setup (ข้อ 3: ใช้จริงระยะยาว)

**เป้าหมาย:** `lumio-staging-sg` · Project ref `plewybkegllrifpvsydn` · Singapore
**Dashboard:** https://supabase.com/dashboard/project/plewybkegllrifpvsydn

> ⚠️ **ความปลอดภัย:** ห้ามวาง Access Token / Service Role Key ในแชท, Git, หรือไฟล์ที่ commit
> ค่าเหล่านี้ใส่ใน terminal ของตัวเอง (session เดียว) และใน Supabase/GitHub Settings เท่านั้น
> `.env.local` ถูก gitignore แล้ว — ตรวจก่อน commit ทุกครั้ง

สิ่งที่เตรียมไว้ใน repo แล้ว: `project_id` ใน `supabase/config.toml`, workflow ส่ง `VITE_SUPABASE_*`
จาก GitHub Variables (ว่าง = โหมด demo), `supabase/seed.sql` (โรงเรียน+ปี 2569+ชั้น อ.1–ม.6),
migration 12 ไฟล์ผ่านการทดสอบบน PostgreSQL 16 แล้ว (ดู PHASE 8.2 หัวข้อ 6)

## ขั้นตอนที่เหลือ (ต้องใช้ค่าจากบัญชีของคุณ)

### 1) เตรียม `.env.local` (Frontend)
ที่ Dashboard → Project Settings → API คัดลอก **Project URL** และ **anon public key**
ใส่ไฟล์ `.env.local` ในโฟลเดอร์โปรเจกต์:

```
VITE_SUPABASE_URL=https://plewybkegllrifpvsydn.supabase.co
VITE_SUPABASE_ANON_KEY=<anon public key ของโปรเจกต์>
VITE_SUPABASE_SCHOOL_CODE=SCH-001
```

### 2) เชื่อม CLI และรัน Migration
สร้าง **Access Token** ที่ Dashboard → Account Settings → Access Tokens
แล้วใน PowerShell ของตัวเอง (ห้ามส่ง token ให้ผู้ช่วยในแชท):

```powershell
$env:SUPABASE_ACCESS_TOKEN = "<access token ของคุณ>"
npx supabase link --project-ref plewybkegllrifpvsydn   # จะถาม DB password ของโปรเจกต์ (ลืมให้ reset ที่ Dashboard > Database Settings)
npx supabase migration list --linked                    # ตรวจว่า ref เป็น plewybkegllrifpvsydn ก่อน push ทุกครั้ง
npx supabase db push                                    # รัน migration 12 ไฟล์ตามลำดับ
```

จากนั้นวางเนื้อ `supabase/seed.sql` ใน Dashboard → SQL Editor → Run (สร้างโรงเรียน SCH-001, ปี 2569, ชั้น อ.1–ม.6, ห้องละ 1 ห้อง)

### 3) สร้าง Admin หลักเพียงบัญชีเดียว
1. Dashboard → Authentication → Users → Add user: อีเมล + รหัสผ่าน (ติ๊ก Auto Confirm)
2. SQL Editor รัน:

```sql
insert into public.profiles (auth_user_id, school_id, role, full_name)
select id, 'a0000000-0000-4000-8000-000000000001', 'admin', 'ผู้ดูแลระบบโรงเรียน'
from auth.users
where email = '<อีเมลที่เพิ่งสร้าง>';
```

### 4) Deploy Edge Functions + ตั้งค่า Secrets

```powershell
npx supabase functions deploy
npx supabase secrets set BACKUP_CRON_TOKEN="<สุ่มอย่างน้อย 32 ตัวอักษร>"
npx supabase secrets set APP_ORIGIN="https://abdullahxsahad-boop.github.io"
```

(`SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` แพลตฟอร์มเติมให้ Edge Functions อัตโนมัติ — ห้ามใส่ Service Role Key ใน Frontend เด็ดขาด)

### 5) ให้ GitHub Pages ใช้ Supabase
ที่ GitHub repo → Settings → Secrets and variables → Actions → **Variables** เพิ่ม
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_SCHOOL_CODE=SCH-001`
จากนั้นเข้า Actions → "Deploy to GitHub Pages" → Run workflow

### 6) ตรวจรับ
เปิด https://abdullahxsahad-boop.github.io/lumio-math/ → ล็อกอิน Admin (ข้อ 3) → เพิ่มครู/นักเรียน →
ล็อกอินครูและนักเรียน (PIN) → ทำแบบฝึกหัด → ตรวจคะแนนและแยกข้อมูลข้ามปีการศึกษา

## สถานะข้อ 1 (ลิงก์สาธารณะ)

push ขึ้น `main` จะ deploy ไป GitHub Pages อัตโนมัติ (workflow `deploy.yml`)
โดยไม่มีค่า Supabase ใน Variables เว็บจะอยู่โหมดทดลอง/Excel-fallback:
ข้อมูลเก็บในเครื่องผู้ใช้แต่ละคน ไม่แชร์กัน — ใช้ลองเล่นได้ทันที
