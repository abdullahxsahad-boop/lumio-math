import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { formatDateTimeThai } from '../services/quizSchedule';
import { getPinPolicyErrorMessage, validateStrongPin } from '../../supabase/functions/_shared/pinPolicy';
import { PinResetRequestItem } from '../types';
import { AlertBanner, Badge, Button, Card, EmptyState, Modal } from './ui';

interface ForcePinChangeGateProps {
  studentName: string;
  studentCode: string;
  tempPinExpiresAt?: string;
  onChangePin: (currentPin: string, newPin: string) => Promise<void>;
  onLogout: () => void;
}

/**
 * Mandatory PIN change gate shown whenever a student logs in with a temporary
 * or admin/teacher-issued PIN (also strictly enforced server-side in RLS & RPCs).
 */
export const ForcePinChangeGate: React.FC<ForcePinChangeGateProps> = ({
  studentName,
  studentCode,
  tempPinExpiresAt,
  onChangePin,
  onLogout,
}) => {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{4,6}$/.test(currentPin.trim())) {
      setError('กรุณากรอก PIN เดิมหรือ PIN ชั่วคราว (ตัวเลข 4–6 หลัก)');
      return;
    }
    const newPinError = validateStrongPin(newPin);
    if (newPinError) {
      setError(getPinPolicyErrorMessage(newPinError));
      return;
    }
    if (newPin.trim() === currentPin.trim()) {
      setError('PIN ใหม่ต้องไม่ซ้ำกับ PIN เดิมหรือ PIN ชั่วคราว');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setError('PIN ใหม่และช่องยืนยันไม่ตรงกัน');
      return;
    }

    setSubmitting(true);
    try {
      await onChangePin(currentPin.trim(), newPin.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เปลี่ยน PIN ไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-svh bg-paper-grid flex items-center justify-center p-4">
      <div className="lumio-enter w-full max-w-md bg-white rounded-[28px] border border-slate-200/80 shadow-[0_24px_70px_rgba(15,23,42,0.12)] p-6 sm:p-7 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
            <KeyRound className="w-6 h-6" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            ออกจากระบบ
          </button>
        </div>

        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900">ตั้งรหัส PIN ใหม่ก่อนเข้าใช้งาน</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            สวัสดี <b>{studentName}</b> (<span className="font-mono">{studentCode}</span>){' '}
            {tempPinExpiresAt
              ? 'บัญชีของคุณกำลังใช้ PIN ชั่วคราว กรุณาตั้ง PIN ใหม่ที่ปลอดภัยและไม่เดาง่ายก่อนเข้าเรียน'
              : 'บัญชีของคุณกำลังใช้ PIN เดิมที่เดาง่ายหรือถูกบังคับเปลี่ยน กรุณาตั้ง PIN ใหม่ที่ปลอดภัยก่อนเข้าเรียน'}
          </p>
          {tempPinExpiresAt && (
            <p className="text-xs font-semibold text-amber-700 pt-1">
              PIN ชั่วคราวนี้หมดอายุ: {formatDateTimeThai(tempPinExpiresAt)}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="force-current-pin" className="block text-xs font-semibold text-slate-700 mb-1">
              {tempPinExpiresAt ? 'PIN ชั่วคราว (ที่ได้รับจากครู / Admin)' : 'PIN เดิม / PIN ชั่วคราว'}
            </label>
            <input
              id="force-current-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
              placeholder={tempPinExpiresAt ? 'กรอก PIN ชั่วคราว' : 'กรอก PIN ปัจจุบัน'}
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="force-new-pin" className="block text-xs font-semibold text-slate-700 mb-1">
              PIN ใหม่ของคุณ (4–6 หลัก)
            </label>
            <input
              id="force-new-pin"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
              placeholder="ตัวเลข 4–6 หลัก"
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="force-confirm-pin" className="block text-xs font-semibold text-slate-700 mb-1">
              ยืนยัน PIN ใหม่อีกครั้ง
            </label>
            <input
              id="force-confirm-pin"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              placeholder="กรอก PIN ใหม่อีกครั้ง"
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {error && <AlertBanner variant="error" title={error} />}

          <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            บันทึก PIN ใหม่และเข้าสู่บทเรียน
          </Button>
        </form>
      </div>
    </div>
  );
};

interface PdpaNoticeModalProps {
  open: boolean;
  schoolName: string;
  onAccept: () => Promise<void>;
}

/**
 * Concise, child-friendly PDPA data minimization & privacy acknowledgment modal.
 */
export const PdpaNoticeModal: React.FC<PdpaNoticeModalProps> = ({
  open,
  schoolName,
  onAccept,
}) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  return (
    <Modal
      open={open}
      onClose={() => {}}
      closeOnBackdrop={false}
      showCloseButton={false}
      title="ประกาศความเป็นส่วนตัว (PDPA)"
      description={`สำหรับผู้ใช้งานระบบ LUMIO — ${schoolName}`}
      size="md"
    >
      <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
        <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-blue-50 border border-blue-200">
          <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs sm:text-sm text-blue-950">
            ระบบจัดเก็บเฉพาะข้อมูลที่จำเป็นต่อการเรียนการสอนเท่านั้น และแยกสิทธิ์การเข้าถึงตามโรงเรียน ปีการศึกษา ห้องเรียน และบทบาทอย่างเคร่งครัด
          </p>
        </div>

        <ul className="space-y-2 text-xs sm:text-sm list-disc pl-5 text-slate-600">
          <li><b>ข้อมูลที่เก็บ:</b> ชื่อ-นามสกุล, ชื่อเล่น (ถ้ามี), รหัสนักเรียน, ห้องเรียน, คำตอบ และคะแนน</li>
          <li><b>รหัสผ่านและ PIN:</b> จัดเก็บในรูปแบบแฮชเข้ารหัสเท่านั้น ไม่มีใครมองเห็นรหัสจริงของคุณ</li>
          <li><b>ผู้ที่มีสิทธิ์เข้าถึง:</b> เฉพาะตัวนักเรียนเอง ครูประจำห้องที่ได้รับมอบหมาย และผู้ดูแลระบบของโรงเรียนเดียวกัน</li>
          <li><b>ข้อมูลไม่ถูกขายหรือเปิดเผยสาธารณะ</b> และโรงเรียนสามารถร้องขอแก้ไขหรือลบข้อมูลได้ตลอดเวลา</li>
        </ul>

        {error && <AlertBanner variant="error" title={error} />}

        <Button
          variant="primary"
          size="lg"
          fullWidth
          loading={saving}
          onClick={async () => {
            setError('');
            setSaving(true);
            try {
              await onAccept();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่');
            } finally {
              setSaving(false);
            }
          }}
        >
          รับทราบและเข้าใช้งานระบบ
        </Button>
      </div>
    </Modal>
  );
};

interface PinResetRequestsPanelProps {
  isSupabaseMode: boolean;
  onListRequests: () => Promise<PinResetRequestItem[]>;
  onApprove: (requestId: string) => Promise<{ temporaryPin: string; expiresAt: string; studentCode: string }>;
  onReject: (requestId: string, note?: string) => Promise<void>;
}

/**
 * Reusable Teacher/Admin panel for approving or rejecting forgot-PIN requests.
 * Issued temporary PINs are shown once with expiry and force change on next login.
 */
export const PinResetRequestsPanel: React.FC<PinResetRequestsPanelProps> = ({
  isSupabaseMode,
  onListRequests,
  onApprove,
  onReject,
}) => {
  const [requests, setRequests] = useState<PinResetRequestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [issuedResult, setIssuedResult] = useState<{
    studentCode: string;
    studentName: string;
    temporaryPin: string;
    expiresAt: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!isSupabaseMode) return;
    setLoading(true);
    setError('');
    try {
      const items = await onListRequests();
      setRequests(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดรายการคำขอไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [isSupabaseMode, onListRequests]);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingItems = requests.filter((r) => r.status === 'pending');

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-amber-600 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              คำขอแจ้งลืม PIN นักเรียน
              {pendingItems.length > 0 && (
                <Badge variant="warning" size="sm" className="ml-2 font-mono">
                  รออนุมัติ {pendingItems.length}
                </Badge>
              )}
            </h2>
            <p className="text-xs text-slate-500">
              ระบบจะสุ่ม PIN ชั่วคราว 6 หลัก (หมดอายุใน 24 ชม.) และบังคับให้นักเรียนเปลี่ยนทันทีที่เข้าสู่ระบบ
            </p>
          </div>
        </div>
        {isSupabaseMode && (
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => void load()}
          >
            รีเฟรช
          </Button>
        )}
      </div>

      {!isSupabaseMode && (
        <AlertBanner
          variant="info"
          title="โหมดทดลองในเครื่อง"
          description="คิวอนุมัติคำขอแจ้งลืม PIN ทำงานเต็มรูปแบบเมื่อเชื่อมต่อ Supabase"
        />
      )}

      {error && <AlertBanner variant="error" title={error} onClose={() => setError('')} />}

      {issuedResult && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              ออก PIN ชั่วคราวสำเร็จ (แสดงเพียงครั้งเดียว — กรุณาแจ้งนักเรียนโดยตรง)
            </span>
            <button
              type="button"
              onClick={() => setIssuedResult(null)}
              className="text-xs font-semibold text-emerald-800 hover:underline"
            >
              ปิด
            </button>
          </div>
          <div className="text-xs text-emerald-900">
            นักเรียน: <b>{issuedResult.studentName}</b> (<span className="font-mono">{issuedResult.studentCode}</span>)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-4 py-2 rounded-xl bg-white border border-emerald-300 text-2xl font-extrabold font-mono tracking-[0.2em] text-slate-900">
              {issuedResult.temporaryPin}
            </span>
            <Button
              variant="outline"
              size="sm"
              leftIcon={copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              onClick={() => {
                void navigator.clipboard?.writeText(issuedResult.temporaryPin);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              {copied ? 'คัดลอกแล้ว' : 'คัดลอก PIN'}
            </Button>
          </div>
          <p className="text-[11px] text-emerald-800">
            หมดอายุ: {formatDateTimeThai(issuedResult.expiresAt)} • ระบบยกเลิกเซสชันเดิมของนักเรียนแล้วและบันทึกประวัติการอนุมัติเรียบร้อย
          </p>
        </div>
      )}

      {isSupabaseMode && pendingItems.length === 0 && !loading ? (
        <EmptyState
          icon={<CheckCircle2 className="w-6 h-6 text-emerald-500" />}
          title="ไม่มีคำขอแจ้งลืม PIN ที่รออนุมัติ"
          description="เมื่อนักเรียนกดแจ้งลืม PIN ในห้องที่คุณรับผิดชอบ รายการจะแสดงที่นี่"
        />
      ) : (
        <div className="space-y-2.5">
          {pendingItems.map((item) => (
            <div
              key={item.id}
              className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-white border border-amber-200 text-slate-800">
                    {item.studentCode || '-'}
                  </span>
                  <span className="font-semibold text-sm text-slate-900 truncate">
                    {item.studentName || 'นักเรียน'}
                  </span>
                  {item.roomName && (
                    <Badge variant="neutral" size="sm">{item.roomName}</Badge>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  ส่งคำขอเมื่อ: {formatDateTimeThai(item.requestedAt)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  loading={busyId === item.id}
                  disabled={busyId !== null}
                  onClick={async () => {
                    setBusyId(item.id);
                    setError('');
                    try {
                      const res = await onApprove(item.id);
                      setIssuedResult({
                        studentCode: res.studentCode || item.studentCode || '-',
                        studentName: item.studentName || 'นักเรียน',
                        temporaryPin: res.temporaryPin,
                        expiresAt: res.expiresAt,
                      });
                      await load();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'อนุมัติไม่สำเร็จ');
                    } finally {
                      setBusyId(null);
                    }
                  }}
                >
                  อนุมัติ &amp; ออก PIN ชั่วคราว
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busyId !== null}
                  leftIcon={<XCircle className="w-3.5 h-3.5 text-rose-600" />}
                  onClick={async () => {
                    setBusyId(item.id);
                    setError('');
                    try {
                      await onReject(item.id);
                      await load();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'ปฏิเสธคำขอไม่สำเร็จ');
                    } finally {
                      setBusyId(null);
                    }
                  }}
                >
                  ปฏิเสธ
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};
