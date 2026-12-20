'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Calendar, Gamepad2, Receipt, Utensils, User, Compass } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
);

type Account = { id: string; nickname: string };

// 로컬 시간 기준 YYYY-MM-DD 포맷 헬퍼 (UTC 시차 방지)
const formatLocalDate = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export default function MainPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [currentUserNickname, setCurrentUserNickname] = useState<string>('');
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState<string>('');

  // 배지 노출 상태
  const [showReceiptBadge, setShowReceiptBadge] = useState(false);
  const [showScheduleBadge, setShowScheduleBadge] = useState(false);

  // 1. 초기 데이터 로드 (계정 목록, 로그인 상태, 배지 조건 판별)
  useEffect(() => {
    const fetchInitialData = async () => {
      const { data: accData } = await supabase
        .from('boardgame_accounts')
        .select('id, nickname')
        .order('created_at');
      if (accData) setAccounts(accData);

      const savedUserId = localStorage.getItem('gatan_current_user');
      if (savedUserId) {
        setCurrentUserId(savedUserId);
        const match = accData?.find(a => a.id === savedUserId);
        if (match) setCurrentUserNickname(match.nickname);
      }

      const now = new Date();
      const todayStr = formatLocalDate(now);
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const yesterdayStr = formatLocalDate(yesterday);

      // [조건 1] 오늘 또는 어제 일정 중 is_receipt_updated === true 여부 확인
      const { data: receiptPlans } = await supabase
        .from('gatan_plan')
        .select('id')
        .in('meeting_date', [todayStr, yesterdayStr])
        .eq('is_receipt_updated', true);

      setShowReceiptBadge(Boolean(receiptPlans && receiptPlans.length > 0));

      // [조건 2] 목요일(4) 또는 금요일(5)일 때 미래 일정 2개의 전원 응답 완료 여부 확인
      const dayOfWeek = now.getDay();
      const isThuOrFri = dayOfWeek === 4 || dayOfWeek === 5;

      if (isThuOrFri && accData && accData.length > 0) {
        const { data: upcomingPlans } = await supabase
          .from('gatan_plan')
          .select('id, meeting_date')
          .gt('meeting_date', todayStr)
          .order('meeting_date', { ascending: true })
          .limit(2);

        if (upcomingPlans && upcomingPlans.length > 0) {
          const planIds = upcomingPlans.map(p => p.id);
          const { data: rsvpRows } = await supabase
            .from('gatan_plan_rsvp')
            .select('plan_id, account_id, attend_status')
            .in('plan_id', planIds);

          const isAllResponded = upcomingPlans.every(plan =>
            accData.every(acc => {
              const record = rsvpRows?.find(
                r =>
                  String(r.plan_id) === String(plan.id) &&
                  String(r.account_id) === String(acc.id)
              );
              return Boolean(record && record.attend_status && record.attend_status !== 'PENDING');
            })
          );

          setShowScheduleBadge(!isAllResponded);
        } else {
          setShowScheduleBadge(false);
        }
      } else {
        setShowScheduleBadge(false);
      }
    };

    fetchInitialData();
  }, []);

  // 2. 하단 시계 업데이트 로직
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 ${now.getHours()}시 ${now.getMinutes()}분 ${now.getSeconds()}초`
      );
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  // 3. 로그인(유저 선택) 처리
  const handleUserSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedId = e.target.value;
    setCurrentUserId(selectedId);
    
    if (selectedId) {
      localStorage.setItem('gatan_current_user', selectedId);
      const match = accounts.find(a => a.id === selectedId);
      if (match) setCurrentUserNickname(match.nickname);
    } else {
      localStorage.removeItem('gatan_current_user');
      setCurrentUserNickname('');
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fa] flex flex-col relative pb-24">
      {/* --- GATAN 타이틀 --- */}
      <header className="pt-12 pb-8 sm:pt-20 sm:pb-12 flex justify-center">
        <h1 className="text-[2.75rem] sm:text-[3.5rem] font-black tracking-widest text-[#0f172a]">
          GATAN
        </h1>
      </header>

      {/* --- 메인 2x2 카드 그리드 (모바일·PC 모두 4개 동일 정사각형 유지) --- */}
      <main className="flex-1 flex justify-center items-start px-5 sm:px-6">
        <div className="grid grid-cols-2 grid-rows-2 gap-4 sm:gap-6 max-w-[600px] w-full">
          
          <Link
            href="/schedule"
            className="relative group bg-white rounded-3xl p-5 sm:p-10 flex flex-col items-center justify-center text-center shadow-sm border border-gray-100 hover:shadow-md transition-all cursor-pointer aspect-square w-full h-full"
          >
            {/* 일정 갱신 요청 배지 */}
            {showScheduleBadge && (
              <div className="absolute -top-2.5 right-3 sm:-top-3 sm:right-6 bg-[#3b82f6] text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow-sm z-10 whitespace-nowrap">
                일정 갱신 요청
              </div>
            )}
            <Calendar
              className="w-12 h-12 sm:w-16 sm:h-16 text-[#3b82f6] mb-3 sm:mb-4 group-hover:scale-110 transition-transform shrink-0"
              strokeWidth={2}
            />
            <span className="text-base sm:text-lg font-bold text-gray-800 leading-snug break-keep">
              일정
            </span>
          </Link>

          <Link
            href="/catalog"
            className="relative group bg-white rounded-3xl p-5 sm:p-10 flex flex-col items-center justify-center text-center shadow-sm border border-gray-100 hover:shadow-md transition-all cursor-pointer aspect-square w-full h-full"
          >
            <Gamepad2
              className="w-12 h-12 sm:w-16 sm:h-16 text-[#8b5cf6] mb-3 sm:mb-4 group-hover:scale-110 transition-transform shrink-0"
              strokeWidth={2}
            />
            <span className="text-base sm:text-lg font-bold text-gray-800 leading-snug break-keep">
              보드게임 카탈로그
            </span>
          </Link>

          <Link
            href="/expense"
            className="relative group bg-white rounded-3xl p-5 sm:p-10 flex flex-col items-center justify-center text-center shadow-sm border border-gray-100 hover:shadow-md transition-all cursor-pointer aspect-square w-full h-full"
          >
            {/* 정산 갱신 배지 */}
            {showReceiptBadge && (
              <div className="absolute -top-2.5 right-3 sm:-top-3 sm:right-6 bg-[#ff3b30] text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full shadow-sm z-10 whitespace-nowrap">
                정산 갱신
              </div>
            )}
            <Receipt
              className="w-12 h-12 sm:w-16 sm:h-16 text-[#ff9500] mb-3 sm:mb-4 group-hover:scale-110 transition-transform shrink-0"
              strokeWidth={2}
            />
            <span className="text-base sm:text-lg font-bold text-gray-800 leading-snug break-keep">
              정산
            </span>
          </Link>

          <Link
            href="/food"
            className="relative group bg-white rounded-3xl p-5 sm:p-10 flex flex-col items-center justify-center text-center shadow-sm border border-gray-100 hover:shadow-md transition-all cursor-pointer aspect-square w-full h-full"
          >
            <Utensils
              className="w-12 h-12 sm:w-16 sm:h-16 text-[#34c759] mb-3 sm:mb-4 group-hover:scale-110 transition-transform shrink-0"
              strokeWidth={2}
            />
            <span className="text-base sm:text-lg font-bold text-gray-800 leading-snug break-keep">
              오늘 뭐먹
            </span>
          </Link>

          <Link
            href="/campaigns"
            className="sm:col-span-2 bg-white rounded-3xl shadow-sm border border-gray-100 hover:shadow-md hover:border-rose-200 transition-all p-8 flex flex-col items-center justify-center gap-4 min-h-[160px] group"
          >
            <Compass className="w-12 h-12 text-rose-500 group-hover:scale-110 transition-transform" />
            <span className="text-lg font-extrabold text-gray-800">캠페인 기록</span>
          </Link>

        </div>
      </main>

      {/* --- 하단 고정 푸터(Footer) --- */}
      <footer className="fixed bottom-0 w-full bg-white/90 backdrop-blur-sm border-t border-gray-200 px-4 sm:px-6 py-3.5 sm:py-4 flex justify-between items-center gap-3 z-40">
        <div className="text-xs sm:text-[13px] text-gray-600 font-medium leading-snug">
          {currentUserId 
            ? `안녕하세요, ${currentUserNickname}님! 오늘 날짜는 ${currentTime} 입니다.`
            : `로그인을 진행해 주세요. 오늘 날짜는 ${currentTime} 입니다.`
          }
        </div>
        
        <button 
          onClick={() => setIsLoginModalOpen(true)}
          className="shrink-0 whitespace-nowrap flex items-center gap-1.5 sm:gap-2 bg-[#1c1c1e] text-white px-4 sm:px-5 py-2.5 rounded-lg text-xs sm:text-sm font-bold hover:bg-black transition-colors"
        >
          <User className="w-4 h-4 shrink-0" />
          {currentUserId ? '사용자 변경' : '로그인'}
        </button>
      </footer>

      {/* --- 로그인 선택 팝업 (모달) --- */}
      {isLoginModalOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center backdrop-blur-sm px-4">
          <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-[320px]">
            <h3 className="text-xl font-bold text-gray-900 mb-6 text-center">GATAN 접속하기</h3>
            <select
              value={currentUserId}
              onChange={handleUserSelect}
              className="w-full border border-gray-300 rounded-lg p-3 text-gray-700 font-medium focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 mb-6"
            >
              <option value="">-- 나를 선택하세요 --</option>
              {accounts.map(acc => (
                <option key={acc.id} value={acc.id}>{acc.nickname}</option>
              ))}
            </select>
            <button 
              onClick={() => setIsLoginModalOpen(false)}
              className="w-full bg-[#1c1c1e] text-white font-bold py-3 rounded-lg hover:bg-black transition-colors"
            >
              확인
            </button>
          </div>
        </div>
      )}
    </div>
  );
}