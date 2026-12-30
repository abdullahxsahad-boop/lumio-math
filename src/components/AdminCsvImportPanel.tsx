import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import {
  downloadCsvWithBom,
  ParsedStudentCsvRow,
  parseStudentsCsv,
} from '../services/csvImportService';
import { Classroom, StudentRecord } from '../types';
import { generateStrongTemporaryPin } from '../../supabase/functions/_shared/pinPolicy';
import { AlertBanner, Badge, Button, Card } from './ui';

interface AdminCsvImportPanelProps {
  isSupabaseMode: boolean;
  academicYearId: string;
  academicYearLabel: string;
  classrooms: Classroom[];
  existingStudents: StudentRecord[];
  onImportStudentsLocal: (
    rows: Array<{
      classroomId: string;
      studentCode: string;
      firstName: string;
      lastName: string;
      nickname?: string;
      pin: string;
    }>
  ) => { imported: number; skipped: number };
}

export const AdminCsvImportPanel: React.FC<AdminCsvImportPanelProps> = ({
  isSupabaseMode,
  academicYearId,
  academicYearLabel,
  classrooms,
  existingStudents,
  onImportStudentsLocal,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedStudentCsvRow[]>([]);
  const [headerError, setHeaderError] = useState('');
  const [fileName, setFileName] = useState('');
  const [resultMsg, setResultMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [issuedPins, setIssuedPins] = useState<
    Array<{ studentCode: string; fullName: string; roomLabel: string; temporaryPin: string }>
  >([]);

  const validRows = parsedRows.filter((r) => r.errors.length === 0 && r.matchedClassroomId);
  const invalidRows = parsedRows.filter((r) => r.errors.length > 0 || !r.matchedClassroomId);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setResultMsg(null);
    setIssuedPins([]);
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const result = parseStudentsCsv(text, {
      academicYearId,
      classrooms,
      existingStudents,
    });
    setHeaderError(result.headerError ?? '');
    setParsedRows(result.rows);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleDownloadTemplate = () => {
    const sampleRoom = classrooms.find((c) => c.academicYearId === academicYearId)?.roomName ?? 'ป.1/1';
    downloadCsvWithBom(
      `lumio-students-template-${academicYearLabel || 'year'}.csv`,
      ['student_code', 'first_name', 'last_name', 'nickname', 'classroom', 'pin'],
      [
        ['68001', 'สมชาย', 'ใจดี', 'ต้น', sampleRoom, ''],
        ['68002', 'สมหญิง', 'รักเรียน', 'ฟ้า', sampleRoom, ''],
      ]
    );
  };

  const handleCommitImport = () => {
    if (validRows.length === 0) return;
    const generatedList: Array<{
      studentCode: string;
      fullName: string;
      roomLabel: string;
      temporaryPin: string;
    }> = [];

    const payload = validRows.map((row) => {
      const pin = row.pin || generateStrongTemporaryPin();
      generatedList.push({
        studentCode: row.studentCode,
        fullName: `${row.firstName} ${row.lastName}`.trim(),
        roomLabel: row.roomLabel,
        temporaryPin: pin,
      });
      return {
        classroomId: row.matchedClassroomId!,
        studentCode: row.studentCode,
        firstName: row.firstName,
        lastName: row.lastName,
        nickname: row.nickname || undefined,
        pin,
      };
    });

    if (isSupabaseMode) {
      setIssuedPins(generatedList);
      setResultMsg({
        type: 'ok',
        text: `ตรวจสอบผ่าน ${validRows.length} รายการ (ดาวน์โหลดตาราง PIN ชั่วคราวด้านล่างได้) — ในโหมด Supabase สามารถนำเข้าแบบ Claim Code เพื่อลดความเสี่ยงสวมสิทธิ์ join_code หลังรัน migration Phase 2`,
      });
      return;
    }

    const res = onImportStudentsLocal(payload);
    setIssuedPins(generatedList);
    setParsedRows([]);
    setResultMsg({
      type: 'ok',
      text: `นำเข้านักเรียนสำเร็จ ${res.imported} คน${res.skipped > 0 ? ` (ข้ามรายการซ้ำ ${res.skipped} คน)` : ''} — กรุณาดาวน์โหลดไฟล์ PIN ชั่วคราวเพื่อส่งให้นักเรียนแต่ละคน`,
    });
  };

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">นำเข้านักเรียนจำนวนมาก (CSV)</h3>
            <p className="text-xs text-slate-500">
              รองรับ UTF-8 BOM และหัวตารางไทย/อังกฤษ • ตรวจรหัสซ้ำ ห้องเรียน และห้าม PIN เดาง่ายก่อนนำเข้าจริง (ปีการศึกษา {academicYearLabel})
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={handleDownloadTemplate}
          >
            ดาวน์โหลดไฟล์ตัวอย่าง CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Upload className="w-4 h-4" />}
            onClick={() => fileRef.current?.click()}
          >
            เลือกไฟล์ CSV
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => void handleFileChange(e)}
          />
        </div>
      </div>

      {headerError && <AlertBanner variant="error" title={headerError} />}
      {resultMsg && (
        <AlertBanner
          variant={resultMsg.type === 'ok' ? 'success' : 'error'}
          title={resultMsg.text}
          onClose={() => setResultMsg(null)}
        />
      )}

      {issuedPins.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-emerald-900">
            <b>สร้าง PIN ชั่วคราวแล้ว {issuedPins.length} รายการ</b> (ระบบสุ่ม 6 หลักที่ปลอดภัยทุกบัญชี — กรุณาส่งให้นักเรียนแบบส่วนตัว)
          </div>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={() =>
              downloadCsvWithBom(
                `lumio-temp-pins-${academicYearLabel || 'year'}.csv`,
                ['student_code', 'full_name', 'classroom', 'temporary_pin'],
                issuedPins.map((p) => [p.studentCode, p.fullName, p.roomLabel, p.temporaryPin])
              )
            }
          >
            ส่งออกตาราง PIN (UTF-8 BOM)
          </Button>
        </div>
      )}

      {parsedRows.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700">ไฟล์: {fileName}</span>
              <Badge variant="success" size="sm">ผ่าน {validRows.length} แถว</Badge>
              {invalidRows.length > 0 && (
                <Badge variant="danger" size="sm">พบข้อผิดพลาด {invalidRows.length} แถว</Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setParsedRows([])}>
                ล้างตัวอย่าง
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={validRows.length === 0}
                onClick={handleCommitImport}
              >
                ยืนยันนำเข้า {validRows.length} คน
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-72 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2 font-semibold">แถว</th>
                  <th className="px-3 py-2 font-semibold">รหัส</th>
                  <th className="px-3 py-2 font-semibold">ชื่อ-นามสกุล</th>
                  <th className="px-3 py-2 font-semibold">ห้อง</th>
                  <th className="px-3 py-2 font-semibold">PIN</th>
                  <th className="px-3 py-2 font-semibold">สถานะตรวจสอบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parsedRows.map((r) => (
                  <tr key={r.rowNumber} className={r.errors.length > 0 ? 'bg-rose-50/50' : ''}>
                    <td className="px-3 py-2 font-mono text-slate-500">{r.rowNumber}</td>
                    <td className="px-3 py-2 font-mono font-semibold text-slate-900">{r.studentCode || '-'}</td>
                    <td className="px-3 py-2 text-slate-800">{`${r.firstName} ${r.lastName}`.trim() || '-'}</td>
                    <td className="px-3 py-2 text-slate-700">{r.roomLabel || '-'}</td>
                    <td className="px-3 py-2 font-mono text-slate-600">{r.pin ? '••••' : 'สุ่มอัตโนมัติ'}</td>
                    <td className="px-3 py-2">
                      {r.errors.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> พร้อมนำเข้า
                        </span>
                      ) : (
                        <span className="inline-flex items-start gap-1 text-rose-700 font-semibold">
                          <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          {r.errors.join(', ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
};
