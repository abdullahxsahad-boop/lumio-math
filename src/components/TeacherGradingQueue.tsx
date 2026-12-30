import React, { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCheck, PenLine } from 'lucide-react';
import { formatDateTimeThai } from '../services/quizSchedule';
import { AppDatabase, Lesson, StudentRecord } from '../types';
import { MathText } from './MathText';
import { AlertBanner, Badge, Button, Card, EmptyState } from './ui';

interface TeacherGradingQueueProps {
  db: AppDatabase;
  scopedLessons: Lesson[];
  allowedClassroomIds: string[];
  onGradeWrittenAnswer: (
    attemptId: string,
    questionId: string,
    earnedPoints: number,
    feedback: string
  ) => Promise<void> | void;
}

interface PendingGradingItem {
  key: string;
  attemptId: string;
  questionId: string;
  lessonTitle: string;
  questionText: string;
  rubricHint?: string;
  maxPoints: number;
  student: StudentRecord;
  roomName: string;
  rawAnswer: string;
  submittedAt: string;
  gradingStatus: 'pending_review' | 'teacher_graded';
  earnedPoints: number;
  teacherFeedback: string;
}

export const TeacherGradingQueue: React.FC<TeacherGradingQueueProps> = ({
  db,
  scopedLessons,
  allowedClassroomIds,
  onGradeWrittenAnswer,
}) => {
  const [filterMode, setFilterMode] = useState<'pending' | 'all'>('pending');
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const items = useMemo<PendingGradingItem[]>(() => {
    const lessonById = new Map(scopedLessons.map((l) => [l.id, l]));
    const studentById = new Map(db.students.map((s) => [s.id, s]));
    const roomById = new Map(db.classrooms.map((r) => [r.id, r]));
    const roomSet = new Set(allowedClassroomIds);
    const out: PendingGradingItem[] = [];

    for (const attempt of db.quizAttempts) {
      if (attempt.status !== 'submitted' || !attempt.gradedAnswers?.length) continue;
      const lesson = lessonById.get(attempt.lessonId);
      if (!lesson) continue;
      const student = studentById.get(attempt.studentId);
      if (!student || !roomSet.has(student.classroomId)) continue;
      const exById = new Map(lesson.exercises.map((ex) => [ex.id, ex]));

      for (const ans of attempt.gradedAnswers) {
        const ex = exById.get(ans.questionId);
        if (!ex || ex.type !== 'written') continue;
        const isPending = ans.gradingStatus === 'pending_review';
        if (filterMode === 'pending' && !isPending) continue;
        out.push({
          key: `${attempt.id}:${ex.id}`,
          attemptId: attempt.id,
          questionId: ex.id,
          lessonTitle: lesson.title,
          questionText: ex.questionText,
          rubricHint: ex.rubricHint,
          maxPoints: ex.points,
          student,
          roomName: roomById.get(student.classroomId)?.roomName ?? '-',
          rawAnswer: ans.rawAnswer,
          submittedAt: attempt.submittedAt ?? attempt.startedAt,
          gradingStatus: isPending ? 'pending_review' : 'teacher_graded',
          earnedPoints: ans.earnedPoints,
          teacherFeedback: ans.teacherFeedback ?? '',
        });
      }
    }
    return out.sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
  }, [db, scopedLessons, allowedClassroomIds, filterMode]);

  const pendingCount = items.filter((i) => i.gradingStatus === 'pending_review').length;

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-indigo-600 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              คิวตรวจข้อสอบแสดงวิธีทำ
              {pendingCount > 0 && (
                <Badge variant="warning" size="sm" className="ml-2 font-mono">
                  รอตรวจ {pendingCount}
                </Badge>
              )}
            </h2>
            <p className="text-xs text-slate-500">
              เฉพาะห้องเรียนที่คุณรับผิดชอบ • คะแนนรวมและอันดับจะคำนวณใหม่อัตโนมัติหลังบันทึก
            </p>
          </div>
        </div>
        <div className="inline-flex rounded-xl border border-slate-200 p-1 bg-slate-50">
          <button
            type="button"
            onClick={() => setFilterMode('pending')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              filterMode === 'pending' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            รอตรวจ
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              filterMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            ทั้งหมด
          </button>
        </div>
      </div>

      {statusMsg && (
        <AlertBanner
          variant={statusMsg.type === 'ok' ? 'success' : 'error'}
          title={statusMsg.text}
          onClose={() => setStatusMsg(null)}
        />
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="w-6 h-6 text-emerald-500" />}
          title={filterMode === 'pending' ? 'ไม่มีคำตอบวิธีทำที่รอตรวจ' : 'ยังไม่มีข้อสอบแสดงวิธีทำที่ส่งเข้ามา'}
          description="เมื่อนักเรียนส่งคำตอบแบบแสดงวิธีทำ รายการจะแสดงที่นี่เพื่อให้ครูตรวจและใส่ข้อเสนอแนะ"
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const draftScore = scoreDrafts[item.key] ?? String(item.earnedPoints);
            const draftFb = feedbackDrafts[item.key] ?? item.teacherFeedback;
            return (
              <div
                key={item.key}
                className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-800">
                      {item.student.studentCode}
                    </span>
                    <span className="font-bold text-slate-900 text-sm">
                      {item.student.firstName} {item.student.lastName}
                    </span>
                    <Badge variant="neutral" size="sm">{item.roomName}</Badge>
                    <span className="text-slate-500">{item.lessonTitle}</span>
                  </div>
                  <Badge variant={item.gradingStatus === 'pending_review' ? 'warning' : 'success'} size="sm">
                    {item.gradingStatus === 'pending_review' ? 'รอตรวจ' : `ตรวจแล้ว ${item.earnedPoints}/${item.maxPoints}`}
                  </Badge>
                </div>

                <div className="text-sm font-semibold text-slate-900">
                  <MathText text={item.questionText} />
                </div>
                {item.rubricHint && (
                  <p className="text-xs text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-lg px-2.5 py-1.5">
                    <b>เกณฑ์:</b> <MathText text={item.rubricHint} />
                  </p>
                )}

                <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                    <PenLine className="w-3.5 h-3.5" aria-hidden="true" /> คำตอบนักเรียน (ส่งเมื่อ {formatDateTimeThai(item.submittedAt)})
                  </span>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {item.rawAnswer || '(ไม่ได้กรอกคำตอบ)'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr_auto] gap-2.5 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      คะแนน (0–{item.maxPoints})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={item.maxPoints}
                      value={draftScore}
                      onChange={(e) => setScoreDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      ข้อเสนอแนะถึงนักเรียน
                    </label>
                    <input
                      type="text"
                      maxLength={500}
                      value={draftFb}
                      onChange={(e) => setFeedbackDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))}
                      placeholder="เช่น วิธีคิดถูกต้อง แต่ตรวจการบวกบรรทัดสุดท้ายอีกครั้ง"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <Button
                    variant="primary"
                    size="md"
                    loading={busyKey === item.key}
                    disabled={busyKey !== null}
                    onClick={async () => {
                      const pts = Number(draftScore);
                      if (!Number.isFinite(pts) || pts < 0 || pts > item.maxPoints) {
                        setStatusMsg({ type: 'err', text: `คะแนนต้องอยู่ระหว่าง 0 ถึง ${item.maxPoints}` });
                        return;
                      }
                      setBusyKey(item.key);
                      setStatusMsg(null);
                      try {
                        await onGradeWrittenAnswer(item.attemptId, item.questionId, Math.round(pts), draftFb.trim());
                        setStatusMsg({ type: 'ok', text: `บันทึกคะแนนให้ ${item.student.firstName} (${Math.round(pts)}/${item.maxPoints}) เรียบร้อยแล้ว` });
                      } catch (err) {
                        setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'บันทึกคะแนนไม่สำเร็จ' });
                      } finally {
                        setBusyKey(null);
                      }
                    }}
                  >
                    บันทึกคะแนน
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
};
