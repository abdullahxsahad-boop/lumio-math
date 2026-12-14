# LUMIO — ข้อกำหนดระบบสำรองและกู้คืนข้อมูลด้วย Excel (`.xlsx`)

> สถานะ: Baseline Specification (Phase 1 — Excel `.xlsx` Only)  
> ฐานข้อมูลหลัก: Supabase (PostgreSQL)  
> ที่เก็บไฟล์: Private Supabase Storage (`lumio-backups`) และดาวน์โหลดโดย Admin  
> ไม่รวมในระยะแรก: OneDrive, Microsoft Graph API, Google Sheets, OAuth/Refresh Token

## 1. เป้าหมายและหลักการสำคัญ
- Supabase เป็น Source of Truth เพียงแห่งเดียว; ไฟล์ `.xlsx` เป็น Backup Artifact เท่านั้น
- รองรับ 3 ประเภท Backup: `full`, `academic_year`, `safety`
- ห้ามส่งออกหรือกู้คืน `pin_hash`, `auth_user_id`, Password, Token, API Keys หรือ Secrets ทุกชนิด
- ป้องกัน Excel Formula Injection (`=`, `+`, `-`, `@`, `\t`, `\r`) ในข้อมูลข้อความทุกเซลล์
- Restore ต้องผ่านขั้นตอน: ตรวจไฟล์ -> ตรวจ Metadata & Schema -> ตรวจ PK/FK & ขอบเขตโรงเรียน/ปีการศึกษา -> Preview & Conflict Summary -> ยืนยันโดย Admin -> สร้าง Safety Backup -> Merge/Upsert ตามลำดับ Parent ก่อน Child -> บันทึก Audit Log
- ข้อมูล `students` หรือ `profiles` ที่ไม่มีอยู่ในฐานข้อมูลปัจจุบันจะถูก **Skip และรายงานใน Conflict/Skipped Summary** (ไม่สร้าง `pin_hash` หรือ `auth_user_id` ปลอม)
