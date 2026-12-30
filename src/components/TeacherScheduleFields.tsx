import React from 'react';
import { AlarmClock, CalendarClock, Clock } from 'lucide-react';
import {
  computeDueAtIso,
  durationToTotalMinutes,
  formatDateTimeThai,
  formatDurationThai,
} from '../services/quizSchedule';
import { LessonScheduleInput } from '../store/useAppStore';
import { LatePolicy, LessonKind } from '../types';

export interface ScheduleFormState {
  kind: LessonKind;
  opensAtLocal: string; // datetime-local value or ''
  days: string;
  hours: string;
  minutes: string;
  latePolicy: LatePolicy;
  timeLimitMinutes: string;
}

export function isoToLocalInputValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildScheduleInputFromState(state: ScheduleFormState): LessonScheduleInput {
  const opensAt = state.opensAtLocal ? new Date(state.opensAtLocal).toISOString() : undefined;
  const days = Math.max(0, Math.min(365, Math.floor(Number(state.days) || 0)));
  const hours = Math.max(0, Math.min(23, Math.floor(Number(state.hours) || 0)));
  const minutes = Math.max(0, Math.min(59, Math.floor(Number(state.minutes) || 0)));
  const totalMins = durationToTotalMinutes({ days, hours, minutes });
  const dueAt = totalMins > 0 ? computeDueAtIso(opensAt, { days, hours, minutes }) : undefined;
  const rawLimit = Math.floor(Number(state.timeLimitMinutes) || 0);
  const timeLimitMinutes = rawLimit >= 1 ? Math.min(1440, rawLimit) : undefined;

  return {
    kind: state.kind,
    opensAt,
    durationDays: totalMins > 0 ? days : undefined,
    durationHours: totalMins > 0 ? hours : undefined,
    durationMinutes: totalMins > 0 ? minutes : undefined,
    dueAt,
    latePolicy: state.latePolicy,
    timeLimitMinutes,
  };
}

export const EMPTY_SCHEDULE_STATE: ScheduleFormState = {
  kind: 'lesson',
  opensAtLocal: '',
  days: '0',
  hours: '0',
  minutes: '0',
  latePolicy: 'allow_late',
  timeLimitMinutes: '',
};

const QUICK_PRESETS: Array<{ label: string; days: number; hours: number; minutes: number }> = [
  { label: '30 นาที', days: 0, hours: 0, minutes: 30 },
  { label: '1 ชม.', days: 0, hours: 1, minutes: 0 },
  { label: '1 วัน', days: 1, hours: 0, minutes: 0 },
  { label: '3 วัน', days: 3, hours: 0, minutes: 0 },
  { label: '7 วัน', days: 7, hours: 0, minutes: 0 },
];

interface TeacherScheduleFieldsProps {
  value: ScheduleFormState;
  onChange: (next: ScheduleFormState) => void;
}

export const TeacherScheduleFields: React.FC<TeacherScheduleFieldsProps> = ({
  value,
  onChange,
}) => {
  const daysNum = Math.max(0, Math.floor(Number(value.days) || 0));
  const hoursNum = Math.max(0, Math.floor(Number(value.hours) || 0));
  const minsNum = Math.max(0, Math.floor(Number(value.minutes) || 0));
  const totalMinutes = durationToTotalMinutes({ days: daysNum, hours: hoursNum, minutes: minsNum });
  const previewOpensIso = value.opensAtLocal ? new Date(value.opensAtLocal).toISOString() : undefined;
  const previewDueIso =
    totalMinutes > 0
      ? computeDueAtIso(previewOpensIso, { days: daysNum, hours: hoursNum, minutes: minsNum })
      : undefined;

  return (
    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <CalendarClock className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          ประเภท &amp; กำหนดระยะเวลาส่งงาน
        </span>
        <span className="text-[11px] text-slate-500">ไม่บังคับ — ปล่อย 0 ทั้งหมดหากไม่จำกัดเวลา</span>
      </div>

      {/* Kind Toggle */}
      <div className="grid grid-cols-2 gap-2">
        {[
          { id: 'lesson' as const, label: 'บทเรียนทั่วไป' },
          { id: 'quiz' as const, label: 'แบบทดสอบ (Quiz)' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange({ ...value, kind: item.id })}
            className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition ${
              value.kind === item.id
                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Optional Opening Time */}
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          วัน-เวลาเปิดให้ทำ (ปล่อยว่าง = เปิดทันทีเมื่อเผยแพร่)
        </label>
        <input
          type="datetime-local"
          value={value.opensAtLocal}
          onChange={(e) => onChange({ ...value, opensAtLocal: e.target.value })}
          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
        />
      </div>

      {/* Duration: Days / Hours / Minutes */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            ระยะเวลาเปิดรับคำตอบ
          </span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    kind: 'quiz',
                    days: String(preset.days),
                    hours: String(preset.hours),
                    minutes: String(preset.minutes),
                  })
                }
                className="min-h-[30px] px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[11px] font-semibold text-blue-700 transition"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">วัน</label>
            <input
              type="number"
              min={0}
              max={365}
              value={value.days}
              onChange={(e) => onChange({ ...value, days: e.target.value })}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">ชั่วโมง</label>
            <input
              type="number"
              min={0}
              max={23}
              value={value.hours}
              onChange={(e) => onChange({ ...value, hours: e.target.value })}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">นาที</label>
            <input
              type="number"
              min={0}
              max={59}
              value={value.minutes}
              onChange={(e) => onChange({ ...value, minutes: e.target.value })}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
            />
          </div>
        </div>

        <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            ระยะเวลา:{' '}
            <b className="text-slate-900">
              {formatDurationThai({ days: daysNum, hours: hoursNum, minutes: minsNum })}
            </b>
          </span>
          {previewDueIso && (
            <span className="font-semibold text-blue-700">
              ครบกำหนด: {formatDateTimeThai(previewDueIso)}
            </span>
          )}
        </div>
      </div>

      {/* Late Policy & Per-Attempt Time Limit */}
      <div className="grid sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            เมื่อเลยกำหนดส่ง
          </label>
          <select
            value={value.latePolicy}
            onChange={(e) => onChange({ ...value, latePolicy: e.target.value as LatePolicy })}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="allow_late">อนุญาตให้ส่งช้า (ติดป้าย "เลท")</option>
            <option value="block_after_due">ปิดรับคำตอบหลังเลยกำหนด</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1 inline-flex items-center gap-1">
            <AlarmClock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            จับเวลาต่อรอบ (นาที)
          </label>
          <input
            type="number"
            min={0}
            max={1440}
            placeholder="ว่าง = ไม่จับเวลาขณะทำ"
            value={value.timeLimitMinutes}
            onChange={(e) => onChange({ ...value, timeLimitMinutes: e.target.value })}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono"
          />
        </div>
      </div>
    </div>
  );
};
