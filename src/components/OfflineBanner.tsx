import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

/**
 * Displays a calm, high-visibility offline banner whenever the browser loses connectivity.
 * Prevents confusion during timed quizzes and reminds users that answers require online sync.
 */
export const OfflineBanner: React.FC = () => {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      className="fixed top-0 left-0 right-0 z-[100] bg-amber-600 text-white px-4 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-md"
    >
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>คุณกำลังออฟไลน์ — แอปไม่แคชข้อมูลส่วนตัวหรือเฉลยไว้ในเครื่อง กรุณาเชื่อมต่ออินเทอร์เน็ตก่อนส่งคำตอบ</span>
    </div>
  );
};
