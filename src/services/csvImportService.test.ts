import { describe, expect, it } from 'vitest';
import {
  buildCsvWithBom,
  escapeCsvCell,
  getMissingStandardGrades,
  parseCsvRows,
  parseStudentsCsv,
  parseTeachersCsv,
} from './csvImportService';

describe('csvImportService', () => {
  it('parses RFC 4180 CSV with UTF-8 BOM and quoted Thai values', () => {
    const raw = '\uFEFFstudent_code,first_name,last_name,classroom\r\n"67001","สมชาย","ใจดี, มาก","ป.1/1"\r\n';
    const rows = parseCsvRows(raw);
    expect(rows).toEqual([
      ['student_code', 'first_name', 'last_name', 'classroom'],
      ['67001', 'สมชาย', 'ใจดี, มาก', 'ป.1/1'],
    ]);
  });

  it('escapes formula injection and prepends UTF-8 BOM', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('สวัสดี, โลก')).toBe('"สวัสดี, โลก"');
    const csv = buildCsvWithBom(['ชื่อ'], [['ทดสอบ']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
  });

  it('validates student CSV rows including weak PIN and duplicate student codes', () => {
    const raw = [
      'student_code,first_name,last_name,classroom,pin',
      '67001,ก,ข,ป.1/1,4829',
      '67002,ค,ง,ป.1/1,1234',
      '67001,จ,ฉ,ป.1/1,7531',
      '67003,ช,ซ,ป.9/9,8192',
    ].join('\n');
    const res = parseStudentsCsv(raw, {
      academicYearId: 'y1',
      classrooms: [
        {
          id: 'r1',
          schoolId: 's1',
          academicYearId: 'y1',
          gradeId: 'g1',
          roomNumber: 1,
          roomName: 'ป.1/1',
          joinCode: 'P1A',
          isActive: true,
        },
      ],
      existingStudents: [],
    });
    expect(res.headerError).toBeUndefined();
    expect(res.rows[0].errors).toEqual([]);
    expect(res.rows[1].errors.some((e) => e.includes('เดาง่าย'))).toBe(true);
    expect(res.rows[2].errors.some((e) => e.includes('ซ้ำกันในไฟล์'))).toBe(true);
    expect(res.rows[3].errors.some((e) => e.includes('ไม่พบห้องเรียน'))).toBe(true);
  });

  it('validates teacher CSV rows', () => {
    const res = parseTeachersCsv('full_name,email\nครูสมหญิง,a@school.ac.th\nครูผิด,bad-email\n');
    expect(res.rows[0].errors).toEqual([]);
    expect(res.rows[1].errors).toContain('รูปแบบอีเมลไม่ถูกต้อง');
  });

  it('computes missing standard Thai grades (อ.1-ม.6)', () => {
    const missing = getMissingStandardGrades(
      [
        {
          id: 'g1',
          schoolId: 's1',
          academicYearId: 'y1',
          name: 'ป.1',
          category: 'primary',
          orderIndex: 11,
          isActive: true,
        },
      ],
      'y1'
    );
    expect(missing).toHaveLength(14);
    expect(missing.some((g) => g.name === 'ป.1')).toBe(false);
    expect(missing.some((g) => g.name === 'อ.1')).toBe(true);
    expect(missing.some((g) => g.name === 'ม.6')).toBe(true);
  });
});
