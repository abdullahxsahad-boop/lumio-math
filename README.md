# LUMIO

เว็บแอปทดลองเพื่อการเรียนรู้คณิตศาสตร์ สร้างด้วย React, TypeScript และ Vite

## ทดลองในเครื่อง

```bash
npm ci
npm run dev
```

## เผยแพร่ด้วย GitHub Pages

ตั้งค่า repository ที่ **Settings → Pages → Build and deployment → Source** เป็น **GitHub Actions** หนึ่งครั้ง จากนั้นทุกครั้งที่ push ไปยัง branch `main` GitHub Actions จะ build และ deploy เว็บไซต์ให้อัตโนมัติ

เปิดเว็บไซต์ที่ `https://<เจ้าของบัญชี>.github.io/lumio-math/` หลัง workflow `Deploy to GitHub Pages` สำเร็จ

## ข้อจำกัดของโหมดทดลอง

ปัจจุบันแอปเก็บข้อมูลใน LocalStorage ของ browser แต่ละเครื่อง ข้อมูลจึงไม่แชร์ระหว่างผู้ใช้ และการล้างข้อมูล browser จะทำให้ข้อมูลทดลองหายไป การเผยแพร่เว็บไซต์ไม่ได้ตั้งค่าฐานข้อมูลหรือระบบเข้าสู่ระบบจริงให้โดยอัตโนมัติ โปรดใช้ข้อมูลตัวอย่างเท่านั้นจนกว่าจะเชื่อมต่อ backend และกำหนดสิทธิ์การเข้าถึงเรียบร้อย
