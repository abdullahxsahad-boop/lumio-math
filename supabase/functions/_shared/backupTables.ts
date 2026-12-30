/**
 * Shared full-schema backup exporter in Foreign-Key dependency order.
 * Sensitive credentials (pin_hash, auth_user_id, tokens, secrets) are NEVER queried or exported.
 */

export const EXPORT_TABLE_ORDER = [
  "Schools",
  "Academic_Years",
  "Profiles",
  "Grades",
  "Classrooms",
  "Teachers",
  "Teacher_Grades",
  "Teacher_Classrooms",
  "Students",
  "Student_Enrollments",
  "Lessons",
  "Lesson_Classrooms",
  "Questions",
  "Quiz_Attempts",
  "Student_Answers",
  "Scores",
] as const;

export type SbFetchFn = (path: string, init?: RequestInit) => Promise<Response>;

const PAGE_SIZE = 1000;

async function fetchJson(
  sbFetch: SbFetchFn,
  path: string,
  label: string
): Promise<Array<Record<string, unknown>>> {
  const all: Array<Record<string, unknown>> = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const to = from + PAGE_SIZE - 1;
    const res = await sbFetch(path, {
      headers: {
        Range: `${from}-${to}`,
        "Range-Unit": "items",
      },
    });
    if (!res.ok) {
      throw new Error(`QUERY_FAILED:${label}`);
    }
    const data = await res.json();
    const page = Array.isArray(data) ? data : [];
    all.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return all;
}

function encodeFilterValue(value: string): string {
  return encodeURIComponent(value);
}

function buildInFilter(ids: string[]): string | null {
  const clean = Array.from(new Set(ids.filter((id) => typeof id === "string" && id.length > 0)));
  if (clean.length === 0) return null;
  return `in.(${clean.map(encodeFilterValue).join(",")})`;
}

export async function exportSchoolBackupTables(params: {
  sbFetch: SbFetchFn;
  schoolId: string;
  academicYearId?: string;
}): Promise<Record<string, Array<Record<string, unknown>>>> {
  const { sbFetch, schoolId, academicYearId } = params;

  const encodedSchoolId = encodeFilterValue(schoolId);
  const encodedYearId = academicYearId ? encodeFilterValue(academicYearId) : "";
  const yearFilter = academicYearId ? `&academic_year_id=eq.${encodedYearId}` : "";
  const yearIdFilter = academicYearId ? `&id=eq.${encodedYearId}` : "";

  const [
    schools,
    academicYears,
    profiles,
    grades,
    classrooms,
    teachers,
    students,
    studentEnrollments,
    lessons,
    quizAttempts,
    scores,
  ] = await Promise.all([
    fetchJson(
      sbFetch,
      `/rest/v1/schools?select=id,name,code,current_academic_year_id,created_at&id=eq.${encodedSchoolId}`,
      "schools"
    ),
    fetchJson(
      sbFetch,
      `/rest/v1/academic_years?select=id,school_id,year_label,is_active,status,created_at&school_id=eq.${encodedSchoolId}${yearIdFilter}`,
      "academic_years"
    ),
    // Deliberately exclude auth_user_id and any credentials
    fetchJson(
      sbFetch,
      `/rest/v1/profiles?select=id,school_id,role,full_name,created_at&school_id=eq.${encodedSchoolId}`,
      "profiles"
    ),
    fetchJson(
      sbFetch,
      `/rest/v1/grades?select=id,school_id,academic_year_id,name,category,order_index,is_active&school_id=eq.${encodedSchoolId}${yearFilter}`,
      "grades"
    ),
    fetchJson(
      sbFetch,
      `/rest/v1/classrooms?select=id,school_id,academic_year_id,grade_id,room_number,room_name,join_code,is_active&school_id=eq.${encodedSchoolId}${yearFilter}`,
      "classrooms"
    ),
    fetchJson(
      sbFetch,
      `/rest/v1/teachers?select=id,profile_id,school_id,full_name&school_id=eq.${encodedSchoolId}`,
      "teachers"
    ),
    // Deliberately exclude pin_hash
    fetchJson(
      sbFetch,
      `/rest/v1/students?select=id,profile_id,school_id,academic_year_id,grade_id,classroom_id,student_code,first_name,last_name,nickname,status,total_score&school_id=eq.${encodedSchoolId}${yearFilter}`,
      "students"
    ),
    fetchJson(
      sbFetch,
      `/rest/v1/student_enrollments?select=id,student_id,school_id,academic_year_id,grade_id,classroom_id,status,enrolled_at&school_id=eq.${encodedSchoolId}${yearFilter}`,
      "student_enrollments"
    ),
    fetchJson(
      sbFetch,
      `/rest/v1/lessons?select=id,school_id,academic_year_id,grade_id,grade_label,subject,chapter_number,title,description,estimated_minutes,content_blocks,publish_all_in_grade,created_by_profile_id,status,explanation_policy,allow_retake,show_explanations,kind,opens_at,duration_days,duration_hours,duration_minutes,due_at,late_policy,time_limit_minutes,created_at,updated_at&school_id=eq.${encodedSchoolId}${yearFilter}`,
      "lessons"
    ),
    fetchJson(
      sbFetch,
      `/rest/v1/quiz_attempts?select=id,student_id,lesson_id,academic_year_id,status,started_at,submitted_at,current_question_index,draft_answers,score,max_score,percentage,correct_count,wrong_count,unanswered_count,expires_at,is_late,late_by_seconds,submitted_reason${academicYearId ? `&academic_year_id=eq.${encodedYearId}` : ""}`,
      "quiz_attempts"
    ),
    fetchJson(
      sbFetch,
      `/rest/v1/scores?select=id,student_id,lesson_id,academic_year_id,best_score,max_score,attempts_count,last_submitted_at${academicYearId ? `&academic_year_id=eq.${encodedYearId}` : ""}`,
      "scores"
    ),
  ]);

  const teacherIdsFilter = buildInFilter(teachers.map((t) => String(t.id ?? "")));
  const lessonIdsFilter = buildInFilter(lessons.map((l) => String(l.id ?? "")));
  const attemptIdsFilter = buildInFilter(quizAttempts.map((a) => String(a.id ?? "")));
  const studentIdSet = new Set(students.map((s) => String(s.id ?? "")));
  const enrollmentStudentIds = new Set(studentEnrollments.map((e) => String(e.student_id ?? "")));
  const scopedStudentIds = new Set([...studentIdSet, ...enrollmentStudentIds]);

  const [teacherGrades, teacherClassrooms, lessonClassrooms, questions, studentAnswers] =
    await Promise.all([
      teacherIdsFilter
        ? fetchJson(
            sbFetch,
            `/rest/v1/teacher_grades?select=teacher_id,grade_id,academic_year_id&teacher_id=${teacherIdsFilter}${yearFilter}`,
            "teacher_grades"
          )
        : Promise.resolve([]),
      teacherIdsFilter
        ? fetchJson(
            sbFetch,
            `/rest/v1/teacher_classrooms?select=teacher_id,classroom_id,academic_year_id&teacher_id=${teacherIdsFilter}${yearFilter}`,
            "teacher_classrooms"
          )
        : Promise.resolve([]),
      lessonIdsFilter
        ? fetchJson(
            sbFetch,
            `/rest/v1/lesson_classrooms?select=lesson_id,classroom_id&lesson_id=${lessonIdsFilter}`,
            "lesson_classrooms"
          )
        : Promise.resolve([]),
      lessonIdsFilter
        ? fetchJson(
            sbFetch,
            `/rest/v1/questions?select=id,lesson_id,question_text,question_type,options,correct_answer,tolerance,points,explanation,order_index&lesson_id=${lessonIdsFilter}`,
            "questions"
          )
        : Promise.resolve([]),
      attemptIdsFilter
        ? fetchJson(
            sbFetch,
            `/rest/v1/student_answers?select=id,attempt_id,question_id,raw_answer,normalized_answer,is_correct,earned_points&attempt_id=${attemptIdsFilter}`,
            "student_answers"
          )
        : Promise.resolve([]),
    ]);

  // Filter quiz_attempts and scores to students belonging to this school when exporting full school
  const scopedAttempts = quizAttempts.filter((a) => scopedStudentIds.has(String(a.student_id ?? "")));
  const scopedAttemptIdSet = new Set(scopedAttempts.map((a) => String(a.id ?? "")));
  const scopedAnswers = studentAnswers.filter((ans) =>
    scopedAttemptIdSet.has(String(ans.attempt_id ?? ""))
  );
  const scopedScores = scores.filter((sc) => scopedStudentIds.has(String(sc.student_id ?? "")));

  return {
    Schools: schools,
    Academic_Years: academicYears,
    Profiles: profiles,
    Grades: grades,
    Classrooms: classrooms,
    Teachers: teachers,
    Teacher_Grades: teacherGrades,
    Teacher_Classrooms: teacherClassrooms,
    Students: students,
    Student_Enrollments: studentEnrollments,
    Lessons: lessons,
    Lesson_Classrooms: lessonClassrooms,
    Questions: questions,
    Quiz_Attempts: scopedAttempts,
    Student_Answers: scopedAnswers,
    Scores: scopedScores,
  };
}
