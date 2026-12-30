import React, { useMemo } from 'react';
import { Check, Link2, PenLine } from 'lucide-react';
import { Exercise } from '../../types';
import { parseMatchingAnswer } from '../../utils/mathChecker';
import { MathText } from '../MathText';

interface ExtraQuestionInputProps {
  exercise: Exercise;
  value: string;
  onChange: (nextValue: string) => void;
  accent?: 'amber' | 'sky' | 'blue';
}

/**
 * Renders the exercise image attachment (if any) cleanly with lazy loading.
 */
export const ExerciseImageBlock: React.FC<{ imageUrl?: string; alt?: string }> = ({
  imageUrl,
  alt = 'ภาพประกอบโจทย์',
}) => {
  if (!imageUrl) return null;
  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 p-2 max-w-md">
      <img
        src={imageUrl}
        alt={alt}
        loading="lazy"
        className="w-full max-h-64 object-contain rounded-xl bg-white"
      />
    </div>
  );
};

/**
 * Shared interactive renderer for `matching` and `written` question types
 * across Kindergarten, Primary, and Secondary student experiences.
 */
export const ExtraQuestionInput: React.FC<ExtraQuestionInputProps> = ({
  exercise,
  value,
  onChange,
  accent = 'blue',
}) => {
  const ringClass =
    accent === 'amber'
      ? 'focus:ring-amber-500 border-amber-300'
      : accent === 'sky'
        ? 'focus:ring-sky-500 border-sky-300'
        : 'focus:ring-blue-600 border-slate-300';

  const leftItems = useMemo(() => {
    if (exercise.matchingPairs?.length) return exercise.matchingPairs.map((p) => p.left);
    return (exercise.options ?? []).map((_, idx) => `ข้อ ${idx + 1}`);
  }, [exercise]);

  const rightChoices = useMemo(() => {
    if (exercise.options?.length) return exercise.options;
    if (exercise.matchingPairs?.length) return exercise.matchingPairs.map((p) => p.right);
    return [];
  }, [exercise]);

  if (exercise.type === 'matching') {
    const selectedMap = parseMatchingAnswer(value);
    const matchedCount = leftItems.filter((l) => Boolean(selectedMap[l]?.trim())).length;

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-600 font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <Link2 className="w-4 h-4 text-blue-600" aria-hidden="true" />
            จับคู่คำตอบที่ตรงกันให้ครบทุกข้อ
          </span>
          <span className="font-mono text-slate-500">
            เลือกแล้ว {matchedCount}/{leftItems.length}
          </span>
        </div>

        <div className="space-y-2.5">
          {leftItems.map((leftText, idx) => {
            const current = selectedMap[leftText] ?? '';
            return (
              <div
                key={`${leftText}-${idx}`}
                className={`p-3 rounded-2xl border bg-white flex flex-col sm:flex-row sm:items-center gap-2.5 ${
                  current ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 sm:flex-1 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="text-sm font-semibold text-slate-900 break-words">
                    <MathText text={leftText} />
                  </div>
                </div>
                <div className="sm:w-56 shrink-0 flex items-center gap-2">
                  <select
                    aria-label={`เลือกคู่สำหรับ ${leftText}`}
                    value={current}
                    onChange={(e) => {
                      const nextMap = { ...selectedMap, [leftText]: e.target.value };
                      onChange(JSON.stringify(nextMap));
                    }}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl border bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 ${ringClass}`}
                  >
                    <option value="">-- เลือกคำตอบ --</option>
                    {rightChoices.map((choice, cIdx) => (
                      <option key={`${choice}-${cIdx}`} value={choice}>
                        {choice}
                      </option>
                    ))}
                  </select>
                  {current && (
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (exercise.type === 'written') {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-600 font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <PenLine className="w-4 h-4 text-indigo-600" aria-hidden="true" />
            แสดงวิธีทำ (ครูจะเป็นผู้ตรวจให้คะแนน)
          </span>
          <span className="font-mono text-slate-400">{value.length}/2000</span>
        </div>
        {exercise.rubricHint && (
          <div className="text-xs text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-xl px-3 py-2">
            <b>แนวทางการให้คะแนน:</b> <MathText text={exercise.rubricHint} />
          </div>
        )}
        <textarea
          rows={5}
          maxLength={2000}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="เขียนขั้นตอนวิธีคิดและคำตอบสุดท้ายของคุณ..."
          className={`w-full p-3.5 rounded-2xl border bg-white text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 ${ringClass}`}
        />
        <p className="text-[11px] text-slate-500">
          คำตอบข้อนี้จะอยู่ในสถานะ <b>รอครูตรวจ</b> หลังส่งงาน และคะแนนรวมจะอัปเดตทันทีเมื่อครูตรวจเสร็จ
        </p>
      </div>
    );
  }

  return null;
};
