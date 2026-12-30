import React, { useMemo } from 'react';
import { AlertTriangle, BarChart3, Download, TrendingDown, Users } from 'lucide-react';
import { buildClassroomAnalytics } from '../services/analyticsService';
import { downloadCsvWithBom } from '../services/csvImportService';
import { AppDatabase, Lesson, StudentRecord } from '../types';
import { MathText } from './MathText';
import { Badge, Button, Card, EmptyState } from './ui';

interface ReportsPanelProps {
  db: AppDatabase;
  lessons: Lesson[];
  students: StudentRecord[];
  scopeLabel: string;
}

/**
 * Reusable analytics report & UTF-8 BOM CSV export panel for both TeacherView and AdminView.
 * Covers weak topics, top missed questions, and per-student summaries.
 */
export const ReportsPanel: React.FC<ReportsPanelProps> = ({
  db,
  lessons,
  students,
  scopeLabel,
}) => {
  const report = useMemo(
    () => buildClassroomAnalytics({ db, lessons, students }),
    [db, lessons, students]
  );

  const exportStudentsCsv = () => {
    downloadCsvWithBom(
      `lumio-report-students-${scopeLabel.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_')}.csv`,
      ['รหัสนักเรียน', 'ชื่อ-นามสกุล', 'ห้องเรียน', 'บทเรียนที่ส่ง', 'บทเรียนทั้งหมด', 'คะแนนรวม', 'คะแนนเต็ม', 'ค่าเฉลี่ย (%)', 'รอครูตรวจ', 'หัวข้อที่อ่อนที่สุด'],
      report.studentRows.map((r) => [
        r.studentCode,
        r.fullName,
        r.roomName,
        r.completedLessons,
        r.totalLessons,
        r.totalBestScore,
        r.totalMaxScore,
        r.avgPercent,
        r.pendingReviewCount,
        r.weakestTopic,
      ])
    );
  };

  const exportMissedQuestionsCsv = () => {
    downloadCsvWithBom(
      `lumio-report-missed-questions-${scopeLabel.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_')}.csv`,
      ['บทเรียน', 'คำถาม', 'จำนวนครั้งที่ตรวจ', 'ตอบผิด/ไม่ตอบ', 'อัตราผิด (%)'],
      report.topMissedQuestions.map((q) => [
        q.lessonTitle,
        q.questionText,
        q.totalAttempts,
        q.wrongOrUnanswered,
        q.missRate,
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">รายงานวิเคราะห์การเรียนรู้ — {scopeLabel}</h2>
          <p className="text-xs text-slate-500">
            สรุปหัวข้อที่อ่อน ข้อที่นักเรียนผิดบ่อย และคะแนนรายบุคคล (ส่งออก CSV รองรับภาษาไทยบน Excel)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={exportMissedQuestionsCsv}
            disabled={report.topMissedQuestions.length === 0}
          >
            ส่งออกข้อที่ผิดบ่อย CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={exportStudentsCsv}
            disabled={report.studentRows.length === 0}
          >
            ส่งออกรายงานรายบุคคล CSV
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-500">นักเรียนในขอบเขต</p>
            <p className="text-2xl font-extrabold font-mono text-slate-900">{report.totalStudents}</p>
          </div>
        </Card>
        <Card padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-500">คะแนนเฉลี่ยรวม</p>
            <p className="text-2xl font-extrabold font-mono text-slate-900">{report.overallAvgPercent}%</p>
          </div>
        </Card>
        <Card padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-slate-500">การส่งงานที่นำมาวิเคราะห์</p>
            <p className="text-2xl font-extrabold font-mono text-slate-900">{report.totalSubmittedAttempts}</p>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Weak Topics */}
        <Card padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-rose-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">หัวข้อที่ควรทบทวน (เรียงจากคะแนนเฉลี่ยต่ำสุด)</h3>
          </div>
          {report.weakTopics.length === 0 ? (
            <EmptyState title="ยังไม่มีข้อมูลการส่งแบบทดสอบ" description="เมื่อนักเรียนส่งงานแล้ว ระบบจะคำนวณหัวข้อที่อ่อนให้อัตโนมัติ" />
          ) : (
            <div className="space-y-3">
              {report.weakTopics.map((t) => (
                <div key={t.lessonId} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 truncate">{t.title}</span>
                    <span className="font-mono text-slate-600 shrink-0">
                      เฉลี่ย {t.avgPercent}% • ผ่าน {t.passRate}% ({t.submittedStudents} คน)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        t.avgPercent < 50 ? 'bg-rose-500' : t.avgPercent < 70 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.max(4, t.avgPercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Top Missed Questions */}
        <Card padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">10 ข้อที่นักเรียนผิดบ่อยที่สุด</h3>
          </div>
          {report.topMissedQuestions.length === 0 ? (
            <EmptyState title="ยังไม่มีข้อที่ตอบผิด" description="ยอดเยี่ยม! ยังไม่พบข้อที่นักเรียนพลาดในขอบเขตนี้" />
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {report.topMissedQuestions.map((q) => (
                <div key={q.questionId} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 truncate">{q.lessonTitle}</span>
                    <Badge variant={q.missRate >= 60 ? 'danger' : 'warning'} size="sm" className="font-mono">
                      ผิด {q.missRate}% ({q.wrongOrUnanswered}/{q.totalAttempts})
                    </Badge>
                  </div>
                  <div className="text-xs font-medium text-slate-800 line-clamp-2">
                    <MathText text={q.questionText} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Individual Student Table */}
      <Card padding="md" className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900">สรุปรายบุคคล ({report.studentRows.length} คน)</h3>
        {report.studentRows.length === 0 ? (
          <EmptyState title="ไม่มีรายชื่อนักเรียนในขอบเขตนี้" />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">รหัส</th>
                  <th className="px-3 py-2 font-semibold">ชื่อ-นามสกุล</th>
                  <th className="px-3 py-2 font-semibold">ห้อง</th>
                  <th className="px-3 py-2 font-semibold">ส่งแล้ว</th>
                  <th className="px-3 py-2 font-semibold">คะแนนรวม</th>
                  <th className="px-3 py-2 font-semibold">เฉลี่ย</th>
                  <th className="px-3 py-2 font-semibold">หัวข้อที่อ่อนที่สุด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.studentRows.map((r) => (
                  <tr key={r.studentId} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-semibold text-slate-800">{r.studentCode}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{r.fullName}</td>
                    <td className="px-3 py-2 text-slate-600">{r.roomName}</td>
                    <td className="px-3 py-2 font-mono text-slate-700">{r.completedLessons}/{r.totalLessons}</td>
                    <td className="px-3 py-2 font-mono text-slate-800">{r.totalBestScore}/{r.totalMaxScore}</td>
                    <td className="px-3 py-2 font-mono">
                      <Badge variant={r.avgPercent >= 70 ? 'success' : r.avgPercent >= 50 ? 'warning' : 'danger'} size="sm">
                        {r.avgPercent}%
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-slate-600 max-w-[220px] truncate">{r.weakestTopic}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
