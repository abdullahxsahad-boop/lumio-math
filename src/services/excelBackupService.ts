import type ExcelJS from 'exceljs';
import {
  AcademicYear,
  AppDatabase,
  Classroom,
  Exercise,
  ExplanationPolicy,
  GradeCategory,
  GradeLevel,
  Lesson,
  LessonKind,
  LessonScoreSummary,
  LessonStatus,
  LatePolicy,
  QuestionType,
  QuizAttempt,
  StudentRecord,
  StudentStatus,
  SubmittedReason,
  TeacherRecord,
} from '../types';

type BackupType = 'full' | 'academic_year' | 'safety';

const BACKUP_FORMAT_VERSION = '1.0';
const BACKUP_SYSTEM_NAME = 'LUMIO_EXCEL_BACKUP';
const MAX_RESTORE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const FORBIDDEN_CREDENTIAL_COLUMNS = new Set([
  'pin',
  'pin_hash',
  'pinhash',
  'password',
  'password_hash',
  'access_token',
  'refresh_token',
  'api_key',
  'service_role_key',
  'secret',
  'auth_user_id',
]);

const REQUIRED_WORKSHEETS = [
  'Backup_Metadata',
  'Schools',
  'Academic_Years',
  'Grades',
  'Classrooms',
  'Teachers',
  'Teacher_Grades',
  'Teacher_Classrooms',
  'Students',
  'Lessons',
  'Lesson_Classrooms',
  'Questions',
  'Quiz_Attempts',
  'Scores',
] as const;

interface BackupMetadata {
  system: string;
  format_version: string;
  backup_id: string;
  created_at_iso: string;
  timezone: string;
  backup_type: BackupType;
  school_id: string;
  academic_year_id: string;
  table_counts: Record<string, number>;
}

export interface BackupArtifact {
  backupId: string;
  backupType: BackupType;
  schoolId: string;
  academicYearId?: string;
  academicYearLabel?: string;
  createdAtIso: string;
  filename: string;
  sizeBytes: number;
  totalRecords: number;
  metadata: BackupMetadata;
  buffer: Uint8Array;
}

interface RestoreConflictItem {
  table: string;
  recordId: string;
  reason: string;
}

export interface RestorePreviewResult {
  valid: boolean;
  error?: string;
  metadata?: BackupMetadata;
  counts: {
    toInsert: number;
    toUpdate: number;
    unchanged: number;
    skipped: number;
    conflicts: number;
  };
  tableBreakdown: Record<string, { insert: number; update: number; unchanged: number; skipped: number }>;
  conflicts: RestoreConflictItem[];
  skippedItems: RestoreConflictItem[];
  parsedData?: ParsedWorkbookData;
}

interface ParsedWorkbookData {
  academicYears: AcademicYear[];
  grades: GradeLevel[];
  classrooms: Classroom[];
  teachers: TeacherRecord[];
  students: Array<Omit<StudentRecord, 'pinHash'>>;
  lessons: Lesson[];
  quizAttempts: QuizAttempt[];
  scores: LessonScoreSummary[];
}

async function loadExcelJS(): Promise<typeof ExcelJS> {
  const mod = await import('exceljs');
  return (mod.default ?? mod) as typeof ExcelJS;
}

/**
 * Prevent Excel Formula Injection on string values starting with =, +, -, @, tab, or CR.
 */
export function sanitizeExcelCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function unsanitizeExcelCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.startsWith("'") && /^'[=+\-@\t\r]/.test(str)) {
    return str.slice(1);
  }
  return str;
}

function writeSheetRows(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  headers: string[],
  rows: Array<Record<string, unknown>>
): number {
  const safeHeaders = headers.filter((h) => !FORBIDDEN_CREDENTIAL_COLUMNS.has(h.toLowerCase()));
  const sheet = workbook.addWorksheet(sheetName);
  sheet.addRow(safeHeaders);

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };

  for (const row of rows) {
    const values = safeHeaders.map((h) => sanitizeExcelCell(row[h]));
    sheet.addRow(values);
  }
  return rows.length;
}

function readSheetObjects(workbook: ExcelJS.Workbook, sheetName: string): Array<Record<string, string>> {
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) return [];
  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber] = String(cell.value ?? '').trim();
  });

  const results: Array<Record<string, string>> = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((h, colIdx) => {
      if (!h || FORBIDDEN_CREDENTIAL_COLUMNS.has(h.toLowerCase())) return;
      const cellVal = row.getCell(colIdx).value;
      const strVal = unsanitizeExcelCell(
        cellVal && typeof cellVal === 'object' && 'text' in cellVal ? cellVal.text : cellVal
      );
      if (strVal !== '') hasValue = true;
      obj[h] = strVal;
    });
    if (hasValue) results.push(obj);
  });
  return results;
}

/**
 * Create a real .xlsx Backup Artifact from AppDatabase.
 * Never exports PIN hashes, auth_user_id, tokens, or secrets.
 */
export async function createExcelBackupBuffer(params: {
  db: AppDatabase;
  backupType: BackupType;
  academicYearId?: string;
  backupId?: string;
}): Promise<BackupArtifact> {
  const { db, backupType, academicYearId } = params;
  const backupId = params.backupId ?? `bkp-${Date.now()}`;
  const createdAtIso = new Date().toISOString();

  if (backupType === 'academic_year' && !academicYearId) {
    throw new Error('กรุณาเลือกปีการศึกษาสำหรับ Academic Year Backup');
  }

  const targetYear = academicYearId
    ? db.academicYears.find((y) => y.id === academicYearId)
    : undefined;

  if (backupType === 'academic_year' && !targetYear) {
    throw new Error('ไม่พบปีการศึกษาที่เลือกในระบบ');
  }

  const scopedYears =
    backupType === 'academic_year' && academicYearId
      ? db.academicYears.filter((y) => y.id === academicYearId)
      : db.academicYears;

  const scopedClassrooms =
    backupType === 'academic_year' && academicYearId
      ? db.classrooms.filter((c) => c.academicYearId === academicYearId)
      : db.classrooms;

  const scopedClassroomIds = new Set(scopedClassrooms.map((c) => c.id));

  const scopedStudents =
    backupType === 'academic_year' && academicYearId
      ? db.students.filter((s) => s.academicYearId === academicYearId)
      : db.students;

  const scopedStudentIds = new Set(scopedStudents.map((s) => s.id));

  const scopedLessons =
    backupType === 'academic_year' && academicYearId
      ? db.lessons.filter((l) => l.academicYearId === academicYearId)
      : db.lessons;

  const scopedLessonIds = new Set(scopedLessons.map((l) => l.id));

  const scopedAttempts = db.quizAttempts.filter(
    (a) => scopedStudentIds.has(a.studentId) && scopedLessonIds.has(a.lessonId)
  );
  const scopedScores = db.scores.filter(
    (s) => scopedStudentIds.has(s.studentId) && scopedLessonIds.has(s.lessonId)
  );

  const ExcelJSRuntime = await loadExcelJS();
  const workbook = new ExcelJSRuntime.Workbook();
  workbook.creator = 'LUMIO Backup Service';
  workbook.created = new Date(createdAtIso);

  // Add Backup_Metadata sheet first (populated after counting rows)
  const metaSheet = workbook.addWorksheet('Backup_Metadata');

  const tableCounts: Record<string, number> = {};

  tableCounts['Schools'] = writeSheetRows(
    workbook,
    'Schools',
    ['id', 'name', 'code'],
    [db.school] as unknown as Array<Record<string, unknown>>
  );

  const scopedGrades =
    backupType === 'academic_year' && academicYearId
      ? db.grades.filter((g) => g.academicYearId === academicYearId)
      : db.grades;

  tableCounts['Academic_Years'] = writeSheetRows(
    workbook,
    'Academic_Years',
    ['id', 'school_id', 'year_label', 'is_active', 'status'],
    scopedYears.map((y) => ({
      id: y.id,
      school_id: y.schoolId,
      year_label: y.yearLabel,
      is_active: y.isActive,
      status: y.status,
    }))
  );

  tableCounts['Grades'] = writeSheetRows(
    workbook,
    'Grades',
    ['id', 'school_id', 'academic_year_id', 'name', 'category', 'order_index', 'is_active'],
    scopedGrades.map((g) => ({
      id: g.id,
      school_id: g.schoolId,
      academic_year_id: g.academicYearId,
      name: g.name,
      category: g.category,
      order_index: g.orderIndex,
      is_active: g.isActive,
    }))
  );

  tableCounts['Classrooms'] = writeSheetRows(
    workbook,
    'Classrooms',
    ['id', 'school_id', 'academic_year_id', 'grade_id', 'room_number', 'room_name', 'join_code', 'is_active'],
    scopedClassrooms.map((c) => ({
      id: c.id,
      school_id: c.schoolId,
      academic_year_id: c.academicYearId,
      grade_id: c.gradeId,
      room_number: c.roomNumber,
      room_name: c.roomName,
      join_code: c.joinCode,
      is_active: c.isActive,
    }))
  );

  tableCounts['Teachers'] = writeSheetRows(
    workbook,
    'Teachers',
    ['id', 'profile_id', 'school_id', 'full_name'],
    db.teachers.map((t) => ({
      id: t.id,
      profile_id: t.profileId,
      school_id: t.schoolId,
      full_name: t.fullName,
    }))
  );

  const teacherGradesRows: Array<Record<string, unknown>> = [];
  const teacherClassroomRows: Array<Record<string, unknown>> = [];
  for (const t of db.teachers) {
    for (const gid of t.assignedGradeIds) {
      teacherGradesRows.push({ teacher_id: t.id, grade_id: gid });
    }
    for (const cid of t.assignedClassroomIds) {
      if (backupType !== 'academic_year' || scopedClassroomIds.has(cid)) {
        teacherClassroomRows.push({ teacher_id: t.id, classroom_id: cid });
      }
    }
  }

  tableCounts['Teacher_Grades'] = writeSheetRows(
    workbook,
    'Teacher_Grades',
    ['teacher_id', 'grade_id'],
    teacherGradesRows
  );

  tableCounts['Teacher_Classrooms'] = writeSheetRows(
    workbook,
    'Teacher_Classrooms',
    ['teacher_id', 'classroom_id'],
    teacherClassroomRows
  );

  // Students: strictly exclude pinHash / credentials
  tableCounts['Students'] = writeSheetRows(
    workbook,
    'Students',
    [
      'id',
      'profile_id',
      'school_id',
      'academic_year_id',
      'grade_id',
      'classroom_id',
      'student_code',
      'first_name',
      'last_name',
      'nickname',
      'status',
      'total_score',
    ],
    scopedStudents.map((s) => ({
      id: s.id,
      profile_id: s.profileId,
      school_id: s.schoolId,
      academic_year_id: s.academicYearId,
      grade_id: s.gradeId,
      classroom_id: s.classroomId,
      student_code: s.studentCode,
      first_name: s.firstName,
      last_name: s.lastName,
      nickname: s.nickname ?? '',
      status: s.status,
      total_score: s.totalScore,
    }))
  );

  tableCounts['Lessons'] = writeSheetRows(
    workbook,
    'Lessons',
    [
      'id',
      'school_id',
      'academic_year_id',
      'grade_id',
      'grade_label',
      'subject',
      'chapter_number',
      'title',
      'description',
      'estimated_minutes',
      'content_blocks_json',
      'publish_all_in_grade',
      'created_by_profile_id',
      'status',
      'explanation_policy',
      'allow_retake',
      'show_explanations',
      'kind',
      'opens_at',
      'duration_days',
      'duration_hours',
      'duration_minutes',
      'due_at',
      'late_policy',
      'time_limit_minutes',
      'created_at',
      'updated_at',
    ],
    scopedLessons.map((l) => ({
      id: l.id,
      school_id: l.schoolId,
      academic_year_id: l.academicYearId,
      grade_id: l.gradeId,
      grade_label: l.gradeLabel,
      subject: l.subject,
      chapter_number: l.chapterNumber,
      title: l.title,
      description: l.description,
      estimated_minutes: l.estimatedMinutes,
      content_blocks_json: JSON.stringify(l.blocks),
      publish_all_in_grade: l.publishToAllClassroomsInGrade,
      created_by_profile_id: l.createdByProfileId,
      status: l.status,
      explanation_policy: l.explanationPolicy,
      allow_retake: l.allowRetake ?? false,
      show_explanations: l.showExplanations,
      kind: l.kind ?? 'lesson',
      opens_at: l.opensAt ?? '',
      duration_days: l.durationDays ?? '',
      duration_hours: l.durationHours ?? '',
      duration_minutes: l.durationMinutes ?? '',
      due_at: l.dueAt ?? '',
      late_policy: l.latePolicy ?? 'allow_late',
      time_limit_minutes: l.timeLimitMinutes ?? '',
      created_at: l.createdAt,
      updated_at: l.updatedAt,
    }))
  );

  const lessonClassroomRows: Array<Record<string, unknown>> = [];
  const questionRows: Array<Record<string, unknown>> = [];
  for (const l of scopedLessons) {
    for (const cid of l.targetClassroomIds) {
      lessonClassroomRows.push({ lesson_id: l.id, classroom_id: cid });
    }
    for (const ex of l.exercises) {
      questionRows.push({
        id: ex.id,
        lesson_id: l.id,
        question_text: ex.questionText,
        question_type: ex.type,
        options_json: ex.options ? JSON.stringify(ex.options) : '',
        correct_answer: ex.correctAnswer,
        numeric_tolerance: ex.tolerance ?? 0,
        points: ex.points,
        explanation: ex.explanation,
      });
    }
  }

  tableCounts['Lesson_Classrooms'] = writeSheetRows(
    workbook,
    'Lesson_Classrooms',
    ['lesson_id', 'classroom_id'],
    lessonClassroomRows
  );

  tableCounts['Questions'] = writeSheetRows(
    workbook,
    'Questions',
    [
      'id',
      'lesson_id',
      'question_text',
      'question_type',
      'options_json',
      'correct_answer',
      'numeric_tolerance',
      'points',
      'explanation',
    ],
    questionRows
  );

  tableCounts['Quiz_Attempts'] = writeSheetRows(
    workbook,
    'Quiz_Attempts',
    [
      'id',
      'student_id',
      'lesson_id',
      'academic_year_id',
      'status',
      'started_at',
      'submitted_at',
      'expires_at',
      'is_late',
      'late_by_seconds',
      'submitted_reason',
      'score',
      'max_score',
      'percentage',
      'correct_count',
      'wrong_count',
      'unanswered_count',
    ],
    scopedAttempts.map((a) => ({
      id: a.id,
      student_id: a.studentId,
      lesson_id: a.lessonId,
      academic_year_id: a.academicYearId,
      status: a.status,
      started_at: a.startedAt,
      submitted_at: a.submittedAt ?? '',
      expires_at: a.expiresAt ?? '',
      is_late: a.isLate ?? false,
      late_by_seconds: a.lateBySeconds ?? 0,
      submitted_reason: a.submittedReason ?? 'manual',
      score: a.score,
      max_score: a.maxScore,
      percentage: a.percentage,
      correct_count: a.correctCount,
      wrong_count: a.wrongCount,
      unanswered_count: a.unansweredCount,
    }))
  );

  tableCounts['Scores'] = writeSheetRows(
    workbook,
    'Scores',
    [
      'student_id',
      'lesson_id',
      'academic_year_id',
      'best_score',
      'max_score',
      'attempts_count',
      'last_submitted_at',
    ],
    scopedScores.map((s) => ({
      student_id: s.studentId,
      lesson_id: s.lessonId,
      academic_year_id: s.academicYearId,
      best_score: s.bestScore,
      max_score: s.maxScore,
      attempts_count: s.attemptsCount,
      last_submitted_at: s.lastSubmittedAt,
    }))
  );

  const metadata: BackupMetadata = {
    system: BACKUP_SYSTEM_NAME,
    format_version: BACKUP_FORMAT_VERSION,
    backup_id: backupId,
    created_at_iso: createdAtIso,
    timezone: 'Asia/Bangkok',
    backup_type: backupType,
    school_id: db.school.id,
    academic_year_id: academicYearId ?? 'ALL',
    table_counts: tableCounts,
  };

  metaSheet.addRow(['key', 'value']);
  metaSheet.getRow(1).font = { bold: true };
  metaSheet.addRow(['system', metadata.system]);
  metaSheet.addRow(['format_version', metadata.format_version]);
  metaSheet.addRow(['backup_id', metadata.backup_id]);
  metaSheet.addRow(['created_at_iso', metadata.created_at_iso]);
  metaSheet.addRow(['timezone', metadata.timezone]);
  metaSheet.addRow(['backup_type', metadata.backup_type]);
  metaSheet.addRow(['school_id', metadata.school_id]);
  metaSheet.addRow(['academic_year_id', metadata.academic_year_id]);
  metaSheet.addRow(['table_counts', JSON.stringify(metadata.table_counts)]);

  const rawBuffer = await workbook.xlsx.writeBuffer();
  const buffer = new Uint8Array(rawBuffer);
  const totalRecords = Object.values(tableCounts).reduce((sum, n) => sum + n, 0);
  const datePart = createdAtIso.slice(0, 10);
  const suffix = backupType === 'academic_year' && targetYear ? `AY${targetYear.yearLabel}` : backupType.toUpperCase();
  const filename = `LUMIO_BACKUP_${suffix}_${datePart}_${backupId.slice(-6)}.xlsx`;

  return {
    backupId,
    backupType,
    schoolId: db.school.id,
    academicYearId,
    academicYearLabel: targetYear?.yearLabel,
    createdAtIso,
    filename,
    sizeBytes: buffer.byteLength,
    totalRecords,
    metadata,
    buffer,
  };
}

/**
 * Validate & Preview an uploaded .xlsx backup without mutating currentDb.
 */
export async function previewExcelRestore(params: {
  fileBytes: Uint8Array;
  fileName: string;
  currentDb: AppDatabase;
}): Promise<RestorePreviewResult> {
  const { fileBytes, fileName, currentDb } = params;

  const emptyResult = (error: string): RestorePreviewResult => ({
    valid: false,
    error,
    counts: { toInsert: 0, toUpdate: 0, unchanged: 0, skipped: 0, conflicts: 0 },
    tableBreakdown: {},
    conflicts: [],
    skippedItems: [],
  });

  if (!fileName.toLowerCase().endsWith('.xlsx')) {
    return emptyResult('รองรับเฉพาะไฟล์นามสกุล .xlsx เท่านั้น');
  }
  if (fileBytes.byteLength === 0 || fileBytes.byteLength > MAX_RESTORE_FILE_BYTES) {
    return emptyResult('ขนาดไฟล์ไม่ถูกต้องหรือเกิน 25 MB');
  }

  const ExcelJSRuntime = await loadExcelJS();
  const workbook = new ExcelJSRuntime.Workbook();
  try {
    await workbook.xlsx.load(fileBytes.buffer.slice(fileBytes.byteOffset, fileBytes.byteOffset + fileBytes.byteLength));
  } catch {
    return emptyResult('ไฟล์เสียหายหรือไม่ใช่รูปแบบ Excel (.xlsx) ที่ถูกต้อง');
  }

  for (const reqSheet of REQUIRED_WORKSHEETS) {
    if (!workbook.getWorksheet(reqSheet)) {
      return emptyResult(`ไม่พบ Worksheet "${reqSheet}" ที่จำเป็นในไฟล์ Backup`);
    }
  }

  // Parse Backup_Metadata
  const metaRows = readSheetObjects(workbook, 'Backup_Metadata');
  const metaMap = new Map<string, string>();
  for (const r of metaRows) {
    if (r.key) metaMap.set(r.key, r.value ?? '');
  }

  if (metaMap.get('system') !== BACKUP_SYSTEM_NAME) {
    return emptyResult('ไฟล์นี้ไม่ใช่ Backup ของระบบ LUMIO');
  }
  if (metaMap.get('format_version') !== BACKUP_FORMAT_VERSION) {
    return emptyResult(`ไม่รองรับ Backup Format Version: ${metaMap.get('format_version') ?? '-'}`);
  }
  if (metaMap.get('school_id') !== currentDb.school.id) {
    return emptyResult('School ID ในไฟล์ Backup ไม่ตรงกับโรงเรียนที่คุณมีสิทธิ์ดูแล');
  }

  const metadata: BackupMetadata = {
    system: metaMap.get('system')!,
    format_version: metaMap.get('format_version')!,
    backup_id: metaMap.get('backup_id') ?? '',
    created_at_iso: metaMap.get('created_at_iso') ?? '',
    timezone: metaMap.get('timezone') ?? 'Asia/Bangkok',
    backup_type: (metaMap.get('backup_type') as BackupType) || 'full',
    school_id: metaMap.get('school_id')!,
    academic_year_id: metaMap.get('academic_year_id') ?? 'ALL',
    table_counts: (() => {
      try {
        return JSON.parse(metaMap.get('table_counts') ?? '{}');
      } catch {
        return {};
      }
    })(),
  };

  // Parse Worksheets
  const academicYears: AcademicYear[] = readSheetObjects(workbook, 'Academic_Years').map((r) => ({
    id: r.id,
    schoolId: r.school_id,
    yearLabel: r.year_label,
    isActive: r.is_active === 'true',
    status: r.status === 'archived' ? 'archived' : 'active',
  }));

  const grades: GradeLevel[] = readSheetObjects(workbook, 'Grades').map((r) => ({
    id: r.id,
    schoolId: r.school_id,
    academicYearId: r.academic_year_id || metadata.academic_year_id,
    name: r.name,
    category: (r.category as GradeCategory) || 'primary',
    orderIndex: Number(r.order_index) || 0,
    isActive: r.is_active === 'true',
  }));

  const classrooms: Classroom[] = readSheetObjects(workbook, 'Classrooms').map((r) => ({
    id: r.id,
    schoolId: r.school_id,
    academicYearId: r.academic_year_id,
    gradeId: r.grade_id,
    roomNumber: Number(r.room_number) || 1,
    roomName: r.room_name,
    joinCode: r.join_code,
    isActive: r.is_active === 'true',
  }));

  const teacherGrades = readSheetObjects(workbook, 'Teacher_Grades');
  const teacherClassrooms = readSheetObjects(workbook, 'Teacher_Classrooms');
  const teachers: TeacherRecord[] = readSheetObjects(workbook, 'Teachers').map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    schoolId: r.school_id,
    fullName: r.full_name,
    assignedGradeIds: teacherGrades.filter((tg) => tg.teacher_id === r.id).map((tg) => tg.grade_id),
    assignedClassroomIds: teacherClassrooms
      .filter((tc) => tc.teacher_id === r.id)
      .map((tc) => tc.classroom_id),
  }));

  const students: Array<Omit<StudentRecord, 'pinHash'>> = readSheetObjects(workbook, 'Students').map(
    (r) => ({
      id: r.id,
      profileId: r.profile_id,
      schoolId: r.school_id,
      academicYearId: r.academic_year_id,
      gradeId: r.grade_id,
      classroomId: r.classroom_id,
      studentCode: r.student_code,
      firstName: r.first_name,
      lastName: r.last_name,
      nickname: r.nickname || undefined,
      status: (r.status as StudentStatus) || 'active',
      totalScore: Number(r.total_score) || 0,
    })
  );

  const lessonClassrooms = readSheetObjects(workbook, 'Lesson_Classrooms');
  const questionRows = readSheetObjects(workbook, 'Questions');

  const lessons: Lesson[] = readSheetObjects(workbook, 'Lessons').map((r) => {
    const exercises: Exercise[] = questionRows
      .filter((q) => q.lesson_id === r.id)
      .map((q) => ({
        id: q.id,
        lessonId: q.lesson_id,
        questionText: q.question_text,
        type: (q.question_type as QuestionType) || 'multiple_choice',
        options: q.options_json ? (JSON.parse(q.options_json) as string[]) : undefined,
        correctAnswer: q.correct_answer,
        tolerance: Number(q.numeric_tolerance) || 0,
        points: Number(q.points) || 10,
        explanation: q.explanation ?? '',
      }));

    return {
      id: r.id,
      schoolId: r.school_id,
      academicYearId: r.academic_year_id,
      gradeId: r.grade_id,
      gradeLabel: r.grade_label,
      subject: r.subject || 'คณิตศาสตร์',
      chapterNumber: Number(r.chapter_number) || 1,
      title: r.title,
      description: r.description,
      estimatedMinutes: Number(r.estimated_minutes) || 10,
      blocks: r.content_blocks_json ? JSON.parse(r.content_blocks_json) : [],
      exercises,
      publishToAllClassroomsInGrade: r.publish_all_in_grade === 'true',
      targetClassroomIds: lessonClassrooms
        .filter((lc) => lc.lesson_id === r.id)
        .map((lc) => lc.classroom_id),
      createdByProfileId: r.created_by_profile_id,
      status: (r.status as LessonStatus) || 'published',
      explanationPolicy: (r.explanation_policy as ExplanationPolicy) || (r.show_explanations === 'true' ? 'answer_and_explanation' : 'hidden'),
      allowRetake: r.allow_retake === 'true',
      showExplanations: r.show_explanations === 'true',
      kind: (r.kind === 'quiz' ? 'quiz' : 'lesson') as LessonKind,
      opensAt: r.opens_at || undefined,
      durationDays: r.duration_days !== undefined && r.duration_days !== '' ? Number(r.duration_days) : undefined,
      durationHours: r.duration_hours !== undefined && r.duration_hours !== '' ? Number(r.duration_hours) : undefined,
      durationMinutes: r.duration_minutes !== undefined && r.duration_minutes !== '' ? Number(r.duration_minutes) : undefined,
      dueAt: r.due_at || undefined,
      latePolicy: (r.late_policy === 'block_after_due' ? 'block_after_due' : 'allow_late') as LatePolicy,
      timeLimitMinutes: r.time_limit_minutes !== undefined && r.time_limit_minutes !== '' ? Number(r.time_limit_minutes) : undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });

  const quizAttempts: QuizAttempt[] = readSheetObjects(workbook, 'Quiz_Attempts').map((r) => ({
    id: r.id,
    studentId: r.student_id,
    lessonId: r.lesson_id,
    academicYearId: r.academic_year_id || metadata.academic_year_id,
    status: r.status === 'submitted' ? 'submitted' : 'in_progress',
    startedAt: r.started_at,
    submittedAt: r.submitted_at || undefined,
    expiresAt: r.expires_at || undefined,
    isLate: r.is_late === 'true',
    lateBySeconds: r.late_by_seconds !== undefined && r.late_by_seconds !== '' ? Number(r.late_by_seconds) : 0,
    submittedReason: (r.submitted_reason === 'time_expired' ? 'time_expired' : 'manual') as SubmittedReason,
    currentQuestionIndex: 0,
    draftAnswers: {},
    score: Number(r.score) || 0,
    maxScore: Number(r.max_score) || 0,
    percentage: Number(r.percentage) || 0,
    correctCount: Number(r.correct_count) || 0,
    wrongCount: Number(r.wrong_count) || 0,
    unansweredCount: Number(r.unanswered_count) || 0,
  }));

  const scores: LessonScoreSummary[] = readSheetObjects(workbook, 'Scores').map((r) => ({
    studentId: r.student_id,
    lessonId: r.lesson_id,
    academicYearId: r.academic_year_id || metadata.academic_year_id,
    bestScore: Number(r.best_score) || 0,
    maxScore: Number(r.max_score) || 0,
    attemptsCount: Number(r.attempts_count) || 1,
    lastSubmittedAt: r.last_submitted_at,
  }));

  // Validate FK, Scope & Conflicts
  const conflicts: RestoreConflictItem[] = [];
  const skippedItems: RestoreConflictItem[] = [];
  const tableBreakdown: RestorePreviewResult['tableBreakdown'] = {};

  const validYearIds = new Set([...currentDb.academicYears.map((y) => y.id), ...academicYears.map((y) => y.id)]);
  const validGradeIds = new Set([...currentDb.grades.map((g) => g.id), ...grades.map((g) => g.id)]);

  // Check Academic Years
  let ayIns = 0, ayUpd = 0, ayUnc = 0;
  for (const y of academicYears) {
    const cur = currentDb.academicYears.find((c) => c.id === y.id);
    if (!cur) ayIns++;
    else if (cur.yearLabel !== y.yearLabel || cur.isActive !== y.isActive) ayUpd++;
    else ayUnc++;
  }
  tableBreakdown['Academic_Years'] = { insert: ayIns, update: ayUpd, unchanged: ayUnc, skipped: 0 };

  // Check Grades
  let grdIns = 0, grdUpd = 0, grdUnc = 0;
  for (const g of grades) {
    const cur = currentDb.grades.find((c) => c.id === g.id);
    if (!cur) grdIns++;
    else if (cur.name !== g.name || cur.isActive !== g.isActive || cur.category !== g.category) grdUpd++;
    else grdUnc++;
  }
  tableBreakdown['Grades'] = { insert: grdIns, update: grdUpd, unchanged: grdUnc, skipped: 0 };

  // Check Classrooms (including natural key conflicts)
  let clsIns = 0, clsUpd = 0, clsUnc = 0, clsSkip = 0;
  for (const c of classrooms) {
    if (!validYearIds.has(c.academicYearId) || !validGradeIds.has(c.gradeId)) {
      conflicts.push({
        table: 'Classrooms',
        recordId: c.id,
        reason: `ไม่พบ ปีการศึกษา (${c.academicYearId}) หรือ ระดับชั้น (${c.gradeId})`,
      });
      clsSkip++;
      continue;
    }
    const naturalDup = currentDb.classrooms.find(
      (ex) =>
        ex.id !== c.id &&
        ((ex.academicYearId === c.academicYearId &&
          ex.gradeId === c.gradeId &&
          ex.roomNumber === c.roomNumber) ||
          ex.joinCode.toUpperCase() === c.joinCode.toUpperCase())
    );
    if (naturalDup) {
      conflicts.push({
        table: 'Classrooms',
        recordId: c.id,
        reason: `ห้อง ${c.roomName} (${c.joinCode}) ชนกับห้องเดิม ${naturalDup.roomName} (${naturalDup.joinCode})`,
      });
      clsSkip++;
      continue;
    }
    const cur = currentDb.classrooms.find((ex) => ex.id === c.id);
    if (!cur) clsIns++;
    else if (cur.roomName !== c.roomName || cur.joinCode !== c.joinCode || cur.isActive !== c.isActive) clsUpd++;
    else clsUnc++;
  }
  tableBreakdown['Classrooms'] = { insert: clsIns, update: clsUpd, unchanged: clsUnc, skipped: clsSkip };

  // Check Students: existing records can be updated (preserving pinHash); missing students are skipped
  let stuUpd = 0, stuUnc = 0, stuSkip = 0;
  for (const s of students) {
    const cur = currentDb.students.find((ex) => ex.id === s.id);
    if (!cur) {
      skippedItems.push({
        table: 'Students',
        recordId: s.id,
        reason: `ไม่พบบัญชีนักเรียน ${s.studentCode} (${s.firstName}) ในระบบปัจจุบัน (ต้องสร้างบัญชี/PIN ใหม่เพื่อความปลอดภัย)`,
      });
      stuSkip++;
    } else if (
      cur.classroomId !== s.classroomId ||
      cur.status !== s.status ||
      cur.totalScore !== s.totalScore ||
      cur.firstName !== s.firstName ||
      cur.lastName !== s.lastName
    ) {
      stuUpd++;
    } else {
      stuUnc++;
    }
  }
  tableBreakdown['Students'] = { insert: 0, update: stuUpd, unchanged: stuUnc, skipped: stuSkip };

  // Check Lessons
  let lesIns = 0, lesUpd = 0, lesUnc = 0;
  for (const l of lessons) {
    const cur = currentDb.lessons.find((ex) => ex.id === l.id);
    if (!cur) lesIns++;
    else if (cur.title !== l.title || cur.status !== l.status || cur.exercises.length !== l.exercises.length) {
      lesUpd++;
    } else lesUnc++;
  }
  tableBreakdown['Lessons'] = { insert: lesIns, update: lesUpd, unchanged: lesUnc, skipped: 0 };

  // Check Scores
  let scIns = 0, scUpd = 0, scUnc = 0;
  for (const sc of scores) {
    const cur = currentDb.scores.find(
      (ex) => ex.studentId === sc.studentId && ex.lessonId === sc.lessonId
    );
    if (!cur) scIns++;
    else if (cur.bestScore !== sc.bestScore || cur.attemptsCount !== sc.attemptsCount) scUpd++;
    else scUnc++;
  }
  tableBreakdown['Scores'] = { insert: scIns, update: scUpd, unchanged: scUnc, skipped: 0 };

  const totals = Object.values(tableBreakdown).reduce(
    (acc, t) => ({
      toInsert: acc.toInsert + t.insert,
      toUpdate: acc.toUpdate + t.update,
      unchanged: acc.unchanged + t.unchanged,
      skipped: acc.skipped + t.skipped,
    }),
    { toInsert: 0, toUpdate: 0, unchanged: 0, skipped: 0 }
  );

  return {
    valid: true,
    metadata,
    counts: {
      ...totals,
      conflicts: conflicts.length,
    },
    tableBreakdown,
    conflicts,
    skippedItems,
    parsedData: {
      academicYears,
      grades,
      classrooms,
      teachers,
      students,
      lessons,
      quizAttempts,
      scores,
    },
  };
}

/**
 * Execute Merge/Upsert Restore after creating a Safety Backup.
 * Preserves existing PIN hashes, never deletes unrelated records, and isolates academic years.
 */
export async function executeExcelRestore(params: {
  currentDb: AppDatabase;
  preview: RestorePreviewResult;
}): Promise<{
  ok: boolean;
  error?: string;
  restoredDb?: AppDatabase;
  safetyBackup?: BackupArtifact;
}> {
  const { currentDb, preview } = params;
  if (!preview.valid || !preview.parsedData || !preview.metadata) {
    return { ok: false, error: preview.error ?? 'ข้อมูล Preview ไม่ถูกต้อง' };
  }

  // Mandatory Safety Backup before any mutation
  let safetyBackup: BackupArtifact;
  try {
    safetyBackup = await createExcelBackupBuffer({
      db: currentDb,
      backupType: 'safety',
      academicYearId:
        preview.metadata.backup_type === 'academic_year'
          ? preview.metadata.academic_year_id
          : undefined,
    });
  } catch {
    return { ok: false, error: 'ไม่สามารถสร้าง Safety Backup ก่อน Restore ได้ ระบบจึงยกเลิกการกู้คืน' };
  }

  const parsed = preview.parsedData;
  const conflictClassroomIds = new Set(
    preview.conflicts.filter((c) => c.table === 'Classrooms').map((c) => c.recordId)
  );

  // Merge Parent -> Child (never remove records from other academic years)
  const mergedYears = [...currentDb.academicYears];
  for (const y of parsed.academicYears) {
    const idx = mergedYears.findIndex((c) => c.id === y.id);
    if (idx >= 0) mergedYears[idx] = y;
    else mergedYears.push(y);
  }

  const mergedGrades = [...currentDb.grades];
  for (const g of parsed.grades) {
    const idx = mergedGrades.findIndex((c) => c.id === g.id);
    if (idx >= 0) mergedGrades[idx] = g;
    else mergedGrades.push(g);
  }

  const mergedClassrooms = [...currentDb.classrooms];
  for (const c of parsed.classrooms) {
    if (conflictClassroomIds.has(c.id)) continue;
    const idx = mergedClassrooms.findIndex((ex) => ex.id === c.id);
    if (idx >= 0) mergedClassrooms[idx] = c;
    else mergedClassrooms.push(c);
  }

  // Students: only update existing students while preserving pinHash
  const mergedStudents = currentDb.students.map((curStu) => {
    const incoming = parsed.students.find((s) => s.id === curStu.id);
    if (!incoming) return curStu;
    return {
      ...curStu,
      classroomId: incoming.classroomId,
      gradeId: incoming.gradeId,
      academicYearId: incoming.academicYearId,
      firstName: incoming.firstName,
      lastName: incoming.lastName,
      nickname: incoming.nickname,
      status: incoming.status,
      totalScore: incoming.totalScore,
      pinHash: curStu.pinHash, // Never overwrite credential
    };
  });

  const mergedLessons = [...currentDb.lessons];
  for (const l of parsed.lessons) {
    const idx = mergedLessons.findIndex((ex) => ex.id === l.id);
    if (idx >= 0) mergedLessons[idx] = l;
    else mergedLessons.push(l);
  }

  const mergedScores = [...currentDb.scores];
  for (const sc of parsed.scores) {
    const idx = mergedScores.findIndex(
      (ex) => ex.studentId === sc.studentId && ex.lessonId === sc.lessonId
    );
    if (idx >= 0) mergedScores[idx] = sc;
    else mergedScores.push(sc);
  }

  const restoredDb: AppDatabase = {
    ...currentDb,
    academicYears: mergedYears,
    grades: mergedGrades,
    classrooms: mergedClassrooms,
    students: mergedStudents,
    lessons: mergedLessons,
    scores: mergedScores,
  };

  return {
    ok: true,
    restoredDb,
    safetyBackup,
  };
}
