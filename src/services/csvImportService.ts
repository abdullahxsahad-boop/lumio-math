import { Classroom, GradeCategory, GradeLevel, StudentRecord } from '../types';
import { validateStrongPin } from '../../supabase/functions/_shared/pinPolicy';

export interface StandardGradePreset {
  name: string;
  category: GradeCategory;
  orderIndex: number;
}

export const STANDARD_THAI_GRADES: StandardGradePreset[] = [
  { name: 'อ.1', category: 'kindergarten', orderIndex: 1 },
  { name: 'อ.2', category: 'kindergarten', orderIndex: 2 },
  { name: 'อ.3', category: 'kindergarten', orderIndex: 3 },
  { name: 'ป.1', category: 'primary', orderIndex: 11 },
  { name: 'ป.2', category: 'primary', orderIndex: 12 },
  { name: 'ป.3', category: 'primary', orderIndex: 13 },
  { name: 'ป.4', category: 'primary', orderIndex: 14 },
  { name: 'ป.5', category: 'primary', orderIndex: 15 },
  { name: 'ป.6', category: 'primary', orderIndex: 16 },
  { name: 'ม.1', category: 'secondary', orderIndex: 21 },
  { name: 'ม.2', category: 'secondary', orderIndex: 22 },
  { name: 'ม.3', category: 'secondary', orderIndex: 23 },
  { name: 'ม.4', category: 'secondary', orderIndex: 24 },
  { name: 'ม.5', category: 'secondary', orderIndex: 25 },
  { name: 'ม.6', category: 'secondary', orderIndex: 26 },
];

export function getMissingStandardGrades(
  existingGrades: GradeLevel[],
  academicYearId: string
): StandardGradePreset[] {
  const existingNames = new Set(
    existingGrades
      .filter((g) => g.academicYearId === academicYearId)
      .map((g) => g.name.replace(/\s+/g, '').toLowerCase())
  );
  return STANDARD_THAI_GRADES.filter(
    (preset) => !existingNames.has(preset.name.replace(/\s+/g, '').toLowerCase())
  );
}

/** RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted fields, and CRLF/LF newlines. */
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      cell = '';
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

/** Escape a CSV cell and neutralize Excel formula injection (=, +, -, @). */
export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function buildCsvWithBom(headers: string[], dataRows: Array<Array<unknown>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...dataRows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvWithBom(filename: string, headers: string[], dataRows: Array<Array<unknown>>): void {
  const csv = buildCsvWithBom(headers, dataRows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface ParsedStudentCsvRow {
  rowNumber: number;
  studentCode: string;
  firstName: string;
  lastName: string;
  nickname: string;
  roomLabel: string;
  matchedClassroomId: string | null;
  pin: string;
  errors: string[];
}

export function parseStudentsCsv(
  rawText: string,
  params: {
    academicYearId: string;
    classrooms: Classroom[];
    existingStudents: StudentRecord[];
  }
): { rows: ParsedStudentCsvRow[]; headerError?: string } {
  const matrix = parseCsvRows(rawText);
  if (matrix.length < 2) {
    return { rows: [], headerError: 'ไฟล์ CSV ต้องมีหัวตารางอย่างน้อย 1 แถว และข้อมูลอย่างน้อย 1 แถว' };
  }

  const headers = matrix[0].map((h) => h.toLowerCase().replace(/\s+/g, ''));
  const findCol = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));

  const codeIdx = findCol(['studentcode', 'student_code', 'รหัสนักเรียน', 'รหัส']);
  const firstIdx = findCol(['firstname', 'first_name', 'ชื่อ']);
  const lastIdx = findCol(['lastname', 'last_name', 'นามสกุล']);
  const nickIdx = findCol(['nickname', 'ชื่อเล่น']);
  const roomIdx = findCol(['classroom', 'room', 'roomname', 'room_name', 'ห้องเรียน', 'ห้อง']);
  const pinIdx = findCol(['pin', 'รหัสpin', 'pinชั่วคราว']);

  if (codeIdx === -1 || firstIdx === -1 || lastIdx === -1 || roomIdx === -1) {
    return {
      rows: [],
      headerError: 'ไม่พบคอลัมน์ที่จำเป็น กรุณาใช้หัวตาราง: student_code, first_name, last_name, classroom (ตัวเลือก: nickname, pin)',
    };
  }

  const activeRooms = params.classrooms.filter((c) => c.academicYearId === params.academicYearId && c.isActive);
  const existingCodes = new Set(params.existingStudents.map((s) => s.studentCode.trim().toLowerCase()));
  const seenInFile = new Set<string>();

  const rows: ParsedStudentCsvRow[] = matrix.slice(1).map((cols, idx) => {
    const errors: string[] = [];
    const studentCode = (cols[codeIdx] ?? '').trim();
    const firstName = (cols[firstIdx] ?? '').trim();
    const lastName = (cols[lastIdx] ?? '').trim();
    const nickname = nickIdx >= 0 ? (cols[nickIdx] ?? '').trim() : '';
    const roomLabel = (cols[roomIdx] ?? '').trim();
    const pin = pinIdx >= 0 ? (cols[pinIdx] ?? '').trim() : '';

    if (!studentCode) errors.push('ไม่มีรหัสนักเรียน');
    if (!firstName) errors.push('ไม่มีชื่อ');
    if (!lastName) errors.push('ไม่มีนามสกุล');

    const codeKey = studentCode.toLowerCase();
    if (studentCode && existingCodes.has(codeKey)) errors.push('รหัสนักเรียนซ้ำกับในระบบ');
    if (studentCode && seenInFile.has(codeKey)) errors.push('รหัสนักเรียนซ้ำกันในไฟล์');
    if (studentCode) seenInFile.add(codeKey);

    const roomNorm = roomLabel.replace(/\s+/g, '').toLowerCase();
    const matchedRoom = activeRooms.find(
      (c) =>
        c.roomName.replace(/\s+/g, '').toLowerCase() === roomNorm ||
        c.joinCode.trim().toLowerCase() === roomNorm
    );
    if (!matchedRoom) errors.push(`ไม่พบห้องเรียน "${roomLabel}" ในปีการศึกษานี้`);

    if (pin) {
      const pinErr = validateStrongPin(pin);
      if (pinErr === 'INVALID_PIN_FORMAT') errors.push('PIN ต้องเป็นตัวเลข 4–6 หลัก');
      else if (pinErr === 'WEAK_PIN') errors.push('PIN เดาง่ายเกินไป (เช่น 1234/เลขซ้ำ/เลขเรียง)');
    }

    return {
      rowNumber: idx + 2,
      studentCode,
      firstName,
      lastName,
      nickname,
      roomLabel,
      matchedClassroomId: matchedRoom?.id ?? null,
      pin,
      errors,
    };
  });

  return { rows };
}

export interface ParsedTeacherCsvRow {
  rowNumber: number;
  fullName: string;
  email: string;
  errors: string[];
}

export function parseTeachersCsv(rawText: string): { rows: ParsedTeacherCsvRow[]; headerError?: string } {
  const matrix = parseCsvRows(rawText);
  if (matrix.length < 2) {
    return { rows: [], headerError: 'ไฟล์ CSV ต้องมีหัวตารางอย่างน้อย 1 แถว และข้อมูลอย่างน้อย 1 แถว' };
  }

  const headers = matrix[0].map((h) => h.toLowerCase().replace(/\s+/g, ''));
  const findCol = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));
  const nameIdx = findCol(['fullname', 'full_name', 'name', 'ชื่อ-นามสกุล', 'ชื่อสกุล', 'ชื่อครู']);
  const emailIdx = findCol(['email', 'อีเมล']);

  if (nameIdx === -1 || emailIdx === -1) {
    return {
      rows: [],
      headerError: 'ไม่พบคอลัมน์ที่จำเป็น กรุณาใช้หัวตาราง: full_name, email',
    };
  }

  const seenEmails = new Set<string>();
  const rows: ParsedTeacherCsvRow[] = matrix.slice(1).map((cols, idx) => {
    const errors: string[] = [];
    const fullName = (cols[nameIdx] ?? '').trim();
    const email = (cols[emailIdx] ?? '').trim().toLowerCase();
    if (fullName.length < 2) errors.push('ชื่อครูสั้นเกินไป');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('รูปแบบอีเมลไม่ถูกต้อง');
    if (email && seenEmails.has(email)) errors.push('อีเมลซ้ำกันในไฟล์');
    if (email) seenEmails.add(email);
    return { rowNumber: idx + 2, fullName, email, errors };
  });

  return { rows };
}
