import React, { useEffect, useRef, useState } from 'react';
import { AlarmClock, AlertTriangle, CheckCircle2, Clock, Lock } from 'lucide-react';
import {
  formatCountdownClock,
  formatDateTimeThai,
  formatRemainingThai,
  getAttemptRemainingSeconds,
  LessonScheduleEvaluation,
  StudentTaskBucket,
} from '../../services/quizSchedule';
import { Lesson, QuizAttempt } from '../../types';

/**
 * Live clock synced to server time via serverClockOffsetMs.
 */
export function useSyncedNow(serverClockOffsetMs = 0, intervalMs = 1000): number {
  const [nowMs, setNowMs] = useState(() => Date.now() + serverClockOffsetMs);

  useEffect(() => {
    setNowMs(Date.now() + serverClockOffsetMs);
    const id = window.setInterval(() => {
      setNowMs(Date.now() + serverClockOffsetMs);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [serverClockOffsetMs, intervalMs]);

  return nowMs;
}

interface StudentTaskBucketTabsProps {
  variant: 'kindergarten' | 'primary' | 'secondary';
  activeBucket: StudentTaskBucket;
  counts: Record<StudentTaskBucket, number>;
  onChange: (bucket: StudentTaskBucket) => void;
}

const BUCKET_LABELS: Record<
  'kindergarten' | 'primary' | 'secondary',
  Record<StudentTaskBucket, string>
> = {
  kindergarten: {
    todo: 'รอเล่นอยู่',
    done: 'เล่นจบแล้ว',
    late: 'เลยเวลาแล้ว',
  },
  primary: {
    todo: 'ยังไม่ทำ',
    done: 'ทำเสร็จแล้ว',
    late: 'เลท',
  },
  secondary: {
    todo: 'ยังไม่ทำ',
    done: 'ทำเสร็จแล้ว',
    late: 'เลท',
  },
};

export const StudentTaskBucketTabs: React.FC<StudentTaskBucketTabsProps> = ({
  variant,
  activeBucket,
  counts,
  onChange,
}) => {
  const labels = BUCKET_LABELS[variant];
  const items: Array<{ id: StudentTaskBucket; icon: React.ReactNode }> = [
    { id: 'todo', icon: <Clock className="w-4 h-4 shrink-0" aria-hidden="true" /> },
    { id: 'done', icon: <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" /> },
    { id: 'late', icon: <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> },
  ];

  if (variant === 'kindergarten') {
    return (
      <div
        role="tablist"
        aria-label="หมวดบทเรียนและแบบทดสอบ"
        className="grid grid-cols-3 gap-2 sm:gap-3"
      >
        {items.map(({ id, icon }) => {
          const active = activeBucket === id;
          const activeStyle =
            id === 'done'
              ? 'bg-[linear-gradient(180deg,#34d399,#059669)] border-emerald-400 text-white shadow-[0_5px_0_#047857]'
              : id === 'late'
                ? 'bg-[linear-gradient(180deg,#fb7185,#e11d48)] border-rose-400 text-white shadow-[0_5px_0_#9f1239]'
                : 'bg-[linear-gradient(180deg,#fde047,#f59e0b)] border-amber-400 text-amber-950 shadow-[0_5px_0_#b45309]';
          const idleStyle =
            'bg-white border-amber-200 text-slate-700 shadow-[0_4px_0_#fcd34d] hover:bg-amber-50';
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={`lumio-clay-btn min-h-[50px] px-2.5 sm:px-4 py-2.5 rounded-2xl border-2 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 ${
                active ? activeStyle : idleStyle
              }`}
            >
              {icon}
              <span className="truncate">{labels[id]}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono leading-none ${
                  active ? 'bg-white/25 text-current' : 'bg-amber-100 text-amber-900'
                }`}
              >
                {counts[id]}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'primary') {
    return (
      <div
        role="tablist"
        aria-label="หมวดบทเรียนและแบบทดสอบ"
        className="grid grid-cols-3 gap-1.5 bg-white p-1.5 rounded-2xl border-2 border-sky-200/90 shadow-xs"
      >
        {items.map(({ id, icon }) => {
          const active = activeBucket === id;
          const activeStyle =
            id === 'done'
              ? 'bg-emerald-600 text-white shadow-xs'
              : id === 'late'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-sky-600 text-white shadow-xs';
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={`min-h-[44px] px-2 sm:px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                active ? activeStyle : 'text-slate-600 hover:bg-sky-50'
              }`}
            >
              {icon}
              <span className="truncate">{labels[id]}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono leading-none ${
                  active
                    ? 'bg-white/25 text-white'
                    : id === 'late' && counts.late > 0
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {counts[id]}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label="หมวดบทเรียนและแบบทดสอบ"
      className="grid grid-cols-3 sm:inline-flex gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs"
    >
      {items.map(({ id, icon }) => {
        const active = activeBucket === id;
        const activeStyle =
          id === 'done'
            ? 'bg-emerald-600 text-white shadow-xs'
            : id === 'late'
              ? 'bg-rose-600 text-white shadow-xs'
              : 'bg-slate-900 text-white shadow-xs';
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={`min-h-[42px] px-2.5 sm:px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
              active ? activeStyle : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {icon}
            <span className="truncate">{labels[id]}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono leading-none ${
                active
                  ? 'bg-white/20 text-white'
                  : id === 'late' && counts.late > 0
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-slate-100 text-slate-600'
              }`}
            >
              {counts[id]}
            </span>
          </button>
        );
      })}
    </div>
  );
};

interface ScheduleStatusPillProps {
  lesson: Lesson;
  evaluation: LessonScheduleEvaluation;
}

/**
 * Compact badge communicating due window, overdue status, submitted late, or timed quiz limit.
 */
export const ScheduleStatusPill: React.FC<ScheduleStatusPillProps> = ({
  lesson,
  evaluation,
}) => {
  const pills: React.ReactNode[] = [];

  if (lesson.kind === 'quiz') {
    pills.push(
      <span
        key="kind"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold"
      >
        แบบทดสอบ
      </span>
    );
  }

  if (lesson.timeLimitMinutes && lesson.timeLimitMinutes > 0 && evaluation.bucket !== 'done') {
    pills.push(
      <span
        key="limit"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold font-mono"
      >
        <AlarmClock className="w-3 h-3 shrink-0" aria-hidden="true" />
        จำกัด {lesson.timeLimitMinutes} นาที
      </span>
    );
  }

  if (evaluation.bucket === 'done' && evaluation.isSubmittedLate) {
    pills.push(
      <span
        key="submitted-late"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold"
      >
        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
        ส่งช้า {evaluation.lateByMs > 0 ? formatRemainingThai(evaluation.lateByMs) : ''}
      </span>
    );
  } else if (evaluation.bucket === 'late') {
    pills.push(
      <span
        key="late"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold"
      >
        {evaluation.isBlockedAfterDue ? (
          <>
            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
            หมดเวลาส่ง
          </>
        ) : (
          <>
            <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
            เลท {formatRemainingThai(evaluation.lateByMs)}
          </>
        )}
      </span>
    );
  } else if (evaluation.isNotOpenYet && lesson.opensAt) {
    pills.push(
      <span
        key="upcoming"
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-semibold"
      >
        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
        เปิด {formatDateTimeThai(lesson.opensAt)}
      </span>
    );
  } else if (evaluation.remainingMs !== null && evaluation.remainingMs >= 0) {
    const urgent = evaluation.remainingMs < 3600 * 1000;
    pills.push(
      <span
        key="remaining"
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
          urgent
            ? 'bg-amber-50 text-amber-800 border-amber-300'
            : 'bg-sky-50 text-sky-800 border-sky-200'
        }`}
      >
        <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
        เหลือ {formatRemainingThai(evaluation.remainingMs)}
      </span>
    );
  }

  if (pills.length === 0) return null;
  return <div className="flex flex-wrap items-center gap-1.5">{pills}</div>;
};

interface AttemptCountdownBadgeProps {
  attempt: QuizAttempt;
  nowMs: number;
  onExpire: () => void;
}

/**
 * Live countdown badge shown in quiz headers when time_limit_minutes is set.
 * Fires onExpire() once when remaining seconds reaches 0.
 */
export const AttemptCountdownBadge: React.FC<AttemptCountdownBadgeProps> = ({
  attempt,
  nowMs,
  onExpire,
}) => {
  const remaining = getAttemptRemainingSeconds(attempt, nowMs);
  const firedRef = useRef<string | null>(null);

  useEffect(() => {
    if (remaining === 0 && firedRef.current !== attempt.id) {
      firedRef.current = attempt.id;
      onExpire();
    }
  }, [remaining, attempt.id, onExpire]);

  if (remaining === null) return null;

  const critical = remaining <= 60;
  const warning = remaining <= 300;

  return (
    <span
      role="timer"
      aria-live="off"
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold font-mono border shrink-0 ${
        critical
          ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
          : warning
            ? 'bg-amber-400 text-amber-950 border-amber-500'
            : 'bg-white/20 text-white border-white/25'
      }`}
    >
      <AlarmClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {formatCountdownClock(remaining)}
    </span>
  );
};
