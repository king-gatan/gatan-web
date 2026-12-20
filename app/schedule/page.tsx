'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Home, UserCheck } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

// Supabase 클라이언트 초기화
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase = createClient(supabaseUrl, supabaseKey);

// 모임장 계정 ID
const LEADER_ACCOUNT_ID = 'e6c0242a-fd9c-42ff-ae74-8347fe7605f0';

// --- 유틸리티 함수 ---
const chunkArray = (arr: any[], size: number) => {
  return Array.from({ length: Math.ceil(arr.length / size) }, (v, i) =>
    arr.slice(i * size, i * size + size)
  );
};

const getTodayString = () => {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatGameTitle = (title: string) => {
  if (!title) return '';
  return title.replace(/\s*\(.*?\)/g, '').trim();
};

const formatBestPlayer = (val: string | number) => {
  if (!val) return '';
  const str = String(val).replace(/[^0-9]/g, '');
  if (str.length > 1) {
    return `${str[0]}~${str[str.length - 1]}`;
  }
  return str;
};

// --- RSVP 상태 업데이트용 개별 Select 컴포넌트 ---
const RsvpSelect = ({
  planId,
  accountId,
  initialValue,
  disabled = false,
  onStatusChange,
}: {
  planId: string;
  accountId: string;
  initialValue: string;
  disabled?: boolean;
  onStatusChange: (newStatus: string) => void;
}) => {
  const [isUpdating, setIsUpdating] = useState(false);
  const value = initialValue || 'PENDING';

  let colorClass = '';
  if (value === 'O') colorClass = 'text-blue-600 border-blue-200 bg-blue-50';
  else if (value === 'X') colorClass = 'text-red-600 border-red-200 bg-red-50';
  else colorClass = 'text-emerald-600 border-emerald-200 bg-emerald-50';

  const handleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (disabled) return;

    const newValue = e.target.value;
    setIsUpdating(true);

    const { error } = await supabase
      .from('gatan_plan_rsvp')
      .upsert(
        { plan_id: planId, account_id: accountId, attend_status: newValue },
        { onConflict: 'plan_id, account_id' }
      );

    setIsUpdating(false);

    if (error) {
      console.error('RSVP 업데이트 에러:', error);
      alert('상태 업데이트에 실패했습니다.');
    } else {
      onStatusChange(newValue);
    }
  };

  return (
    <select
      value={value}
      onChange={handleChange}
      disabled={isUpdating || disabled}
      className={`w-full p-1 border rounded font-bold text-center outline-none text-sm transition-colors ${colorClass} ${
        disabled
          ? 'opacity-65 cursor-not-allowed'
          : isUpdating
          ? 'opacity-50 cursor-wait'
          : 'cursor-pointer hover:ring-2 hover:ring-indigo-300'
      }`}
    >
      <option value="PENDING">-</option>
      <option value="O">O</option>
      <option value="X">X</option>
    </select>
  );
};

export default function SchedulePage() {
  const [currentDate, setCurrentDate] = useState(new Date('2026-11-01'));
  const [isLoading, setIsLoading] = useState(true);
  const [todayStr, setTodayStr] = useState('');
  const [currentUserId, setCurrentUserId] = useState<string>('');

  // 모바일 터치용 Play_wish_List 팝업 상태
  const [isWishOpen, setIsWishOpen] = useState(false);
  const wishContainerRef = useRef<HTMLDivElement>(null);

  // DB 연동 상태 변수들
  const [users, setUsers] = useState<any[]>([]);
  const [plans, setPlans] = useState<Record<string, any>>({});
  const [rsvps, setRsvps] = useState<Record<string, Record<string, string>>>({});
  const [wishlist, setWishlist] = useState<any[]>([]);

  const [boardgamesMap, setBoardgamesMap] = useState<Record<string, any>>({});
  const [collectionMap, setCollectionMap] = useState<Record<string, any>>({});

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const blanks = Array.from({ length: firstDayOfMonth }, (_, i) => i);

  // 바깥 영역 터치/클릭 시 Play_wish_List 팝업 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (
        wishContainerRef.current &&
        !wishContainerRef.current.contains(event.target as Node)
      ) {
        setIsWishOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    setCurrentDate(new Date());
    setTodayStr(getTodayString());

    const savedUserId = localStorage.getItem('gatan_current_user');
    if (savedUserId) setCurrentUserId(savedUserId);

    const fetchData = async () => {
      setIsLoading(true);

      const { data: accountsData } = await supabase
        .from('boardgame_accounts')
        .select('id, nickname')
        .order('created_at');
      if (accountsData) setUsers(accountsData);

      // 2. 보드게임 테이블 (이름, 타입, 베스트 인원, 웨이트)
      const { data: gamesData } = await supabase
        .from('boardgame')
        .select('id, title, game_type, best_player, weight');
      const gMap: Record<string, any> = {};
      if (gamesData) {
        gamesData.forEach((g) => {
          gMap[String(g.id)] = g;
        });
        setBoardgamesMap(gMap);
      }

      // 3. 보드게임 컬렉션 테이블 (카탈로그 태그)
      const { data: collectionData, error: collError } = await supabase
        .from('boardgame_collection')
        .select('boardgame_id, catalog_tags');

      if (collError) console.error('컬렉션 테이블 로드 에러:', collError);

      const cMap: Record<string, any> = {};
      if (collectionData) {
        collectionData.forEach((c) => {
          cMap[String(c.boardgame_id)] = c;
        });
        setCollectionMap(cMap);
      }

      const { data: planData } = await supabase.from('gatan_plan').select('*');
      const pMap: Record<string, any> = {};
      if (planData) planData.forEach((p) => (pMap[p.meeting_date] = p));
      setPlans(pMap);

      const { data: rsvpData } = await supabase
        .from('gatan_plan_rsvp')
        .select('*, gatan_plan(meeting_date)');
      const rMap: Record<string, Record<string, string>> = {};
      if (rsvpData) {
        rsvpData.forEach((r) => {
          const date = r.gatan_plan?.meeting_date;
          if (date) {
            if (!rMap[date]) rMap[date] = {};
            rMap[date][r.account_id] = r.attend_status;
          }
        });
      }
      setRsvps(rMap);

      const { data: wishData } = await supabase
        .from('gatan_plan_wishlist')
        .select('*, boardgame(title), boardgame_accounts(nickname)')
        .eq('wish_status', 'ACTIVE');
      if (wishData) setWishlist(wishData);

      setIsLoading(false);
    };

    if (supabaseUrl && supabaseKey) fetchData();
    else setIsLoading(false);
  }, []);

  const handlePrevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const handleNextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  // 현재 접속자 정보 조회
  const currentUser = users.find((u) => String(u.id) === String(currentUserId));

  // --- 달력 날짜 상태 판정 로직 ('2인', '3인'만 표시) ---
  const getDayStatus = (day: number) => {
    const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(
      day
    ).padStart(2, '0')}`;
    const dayRsvps = rsvps[dateKey];
    if (!dayRsvps) return null;

    const leaderStatus = dayRsvps[LEADER_ACCOUNT_ID];

    // 모임장이 'O'가 아니면('X', 'PENDING' 등) 달력에 표시하지 않음
    if (leaderStatus !== 'O') return null;

    // 남은 모임원들의 참석 상태 집계
    const otherMembers = users.filter((u) => u.id !== LEADER_ACCOUNT_ID);
    const otherStatuses =
      otherMembers.length > 0
        ? otherMembers.map((u) => dayRsvps[u.id] || 'PENDING')
        : Object.entries(dayRsvps)
            .filter(([accountId]) => accountId !== LEADER_ACCOUNT_ID)
            .map(([, status]) => status);

    const otherOCount = otherStatuses.filter((status) => status === 'O').length;

    // 1. 모임장이 'O'이고, 남은 모임원이 모두 'O'를 표시한 경우 -> '3인'
    if (otherMembers.length > 0 && otherOCount === otherMembers.length) {
      return '3인';
    }
    if (otherMembers.length === 0 && otherOCount >= 2) {
      return '3인';
    }

    // 2. 모임장이 'O'이고, 남은 모임원 중 1명이 'O'이며, 해당 날짜에 line_up이 존재하는 경우 -> '2인'
    const plan = plans[dateKey];
    const hasLineUp =
      Array.isArray(plan?.line_up) &&
      plan.line_up.filter(
        (item: any) => item !== null && String(item).trim() !== ''
      ).length > 0;

    if (otherOCount === 1 && hasLineUp) {
      return '2인';
    }

    return null;
  };

  // --- 월별 데이터 동적 분할 및 빈칸 처리 ---
  const currentMonthDates = Object.keys(plans)
    .filter((date) => {
      const [y, m] = date.split('-');
      return parseInt(y) === year && parseInt(m) === month + 1;
    })
    .sort();

  const totalDates = currentMonthDates.length;
  const chunkSize = totalDates > 10 ? 5 : Math.ceil(totalDates / 2) || 1;

  const rawChunks =
    totalDates > 0 ? chunkArray(currentMonthDates, chunkSize) : [];
  const paddedChunks = rawChunks.map((chunk) => {
    const padCount = chunkSize - chunk.length;
    return padCount > 0 ? [...chunk, ...Array(padCount).fill(null)] : chunk;
  });

  // --- 다가오는 미래의 확정된 라인업 ---
  const upcomingConfirmedPlans = todayStr
    ? Object.values(plans)
        .filter(
          (p) =>
            p.meeting_date >= todayStr &&
            Array.isArray(p.line_up) &&
            p.line_up.length > 0
        )
        .sort((a, b) => a.meeting_date.localeCompare(b.meeting_date))
    : [];

  const nextConfirmedPlan =
    upcomingConfirmedPlans.length > 0 ? upcomingConfirmedPlans[0] : null;

  if (isLoading)
    return (
      <div className="min-h-screen flex items-center justify-center font-bold text-gray-500">
        데이터를 불러오는 중입니다...
      </div>
    );
  if (!supabaseUrl && users.length === 0)
    return (
      <div className="min-h-screen flex items-center justify-center font-bold text-red-500 p-8 text-center">
        환경변수 설정이 필요합니다.
      </div>
    );

  return (
    <main className="min-h-screen bg-gray-50 p-5 sm:p-6 md:p-12 pb-24">
      {/* 반응형 헤더: 모바일에서는 상단 유틸리티 바 + 하단 중앙 타이틀로 분리, PC에서는 1줄 중앙 정렬 유지 */}
      <header className="max-w-6xl mx-auto mb-8 md:mb-10">
        <div className="relative flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-1.5 text-sm md:text-base text-gray-500 hover:text-gray-900 font-bold transition-colors"
          >
            <Home className="w-4 h-4 md:w-5 md:h-5" /> 메인으로
          </Link>

          {/* PC 전용 중앙 타이틀 */}
          <h1 className="hidden md:block text-4xl font-extrabold text-gray-900 tracking-wider md:absolute md:left-1/2 md:-translate-x-1/2">
            일정
          </h1>

          <div className="flex items-center gap-1.5 md:gap-2 bg-white px-3 py-1.5 md:px-4 md:py-2 rounded-xl border border-gray-200 shadow-sm text-xs md:text-sm font-bold text-gray-700">
            <UserCheck className="w-3.5 h-3.5 md:w-4 md:h-4 text-indigo-600 shrink-0" />
            <span>
              현재 접속자:{' '}
              <span
                className={
                  currentUser ? 'text-indigo-600 font-extrabold' : 'text-gray-400'
                }
              >
                {currentUser ? currentUser.nickname : '미로그인'}
              </span>
            </span>
          </div>
        </div>

        {/* 모바일 전용 분리 타이틀 */}
        <h1 className="md:hidden text-3xl font-extrabold text-gray-900 tracking-wider text-center mt-5">
          일정
        </h1>
      </header>

      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* 달력 영역 */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="bg-slate-800 text-white flex justify-between items-center p-4">
            <button
              onClick={handlePrevMonth}
              className="p-1 hover:bg-slate-700 rounded"
            >
              <ChevronLeft />
            </button>
            <h2 className="text-xl font-bold">
              {year}년 {month + 1}월
            </h2>
            <button
              onClick={handleNextMonth}
              className="p-1 hover:bg-slate-700 rounded"
            >
              <ChevronRight />
            </button>
          </div>
          <div className="grid grid-cols-7 text-center py-3 bg-slate-50 border-b border-gray-100 font-semibold text-sm text-gray-700">
            <div className="text-red-500">일</div>
            <div>월</div>
            <div>화</div>
            <div>수</div>
            <div>목</div>
            <div>금</div>
            <div className="text-blue-500">토</div>
          </div>
          <div className="grid grid-cols-7 gap-px bg-gray-200">
            {blanks.map((b) => (
              <div key={`blank-${b}`} className="bg-white min-h-[80px]" />
            ))}
            {daysArray.map((day) => {
              const status = getDayStatus(day);
              return (
                <div
                  key={day}
                  className="bg-white min-h-[80px] p-2 flex flex-col justify-between hover:bg-slate-50 transition-colors"
                >
                  <span className="text-sm font-medium text-gray-700">
                    {day}
                  </span>
                  {status && (
                    <div
                      className={`text-center text-sm font-bold py-1 rounded ${
                        status === '3인'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {status}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 참석 여부 테이블 영역 */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col gap-6">
          {paddedChunks.map((chunk, chunkIdx) => (
            <table
              key={chunkIdx}
              className="w-full text-center border-collapse table-fixed"
            >
              <thead>
                <tr>
                  <th className="p-2 border-b-2 border-slate-800 text-slate-800 w-16">
                    이름
                  </th>
                  {chunk.map((date, idx) => {
                    if (!date)
                      return (
                        <th
                          key={`empty-th-${chunkIdx}-${idx}`}
                          className="p-2 border-b-2 border-slate-800 bg-slate-700 border-r border-slate-600 last:border-r-0"
                        ></th>
                      );
                    const d = new Date(date);
                    return (
                      <th
                        key={date}
                        className="p-2 border-b-2 border-slate-800 text-white text-sm bg-slate-700 border-r border-slate-600 last:border-r-0"
                      >
                        {d.getMonth() + 1}/{d.getDate()} (
                        {['일', '월', '화', '수', '목', '금', '토'][d.getDay()]})
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const isCurrentUser =
                    String(user.id) === String(currentUserId);

                  return (
                    <tr
                      key={user.id}
                      className={`border-b border-gray-100 last:border-0 transition-colors ${
                        isCurrentUser ? 'bg-indigo-50/40' : 'hover:bg-gray-50'
                      }`}
                    >
                      <td
                        className={`p-2 border-r border-gray-100 text-sm ${
                          isCurrentUser
                            ? 'font-extrabold text-indigo-700 bg-indigo-50/80'
                            : 'font-semibold text-gray-700 bg-slate-50'
                        }`}
                      >
                        {user.nickname}
                      </td>
                      {chunk.map((date, idx) => {
                        if (!date)
                          return (
                            <td
                              key={`empty-td-${chunkIdx}-${idx}`}
                              className="p-1.5 bg-gray-50 border-r border-gray-100 last:border-r-0"
                            ></td>
                          );
                        const planId = plans[date]?.id;
                        const val = rsvps[date]?.[user.id] || 'PENDING';
                        return (
                          <td
                            key={`${user.id}-${date}`}
                            className="p-1.5 border-r border-gray-100 last:border-r-0"
                          >
                            {planId ? (
                              <RsvpSelect
                                planId={planId}
                                accountId={user.id}
                                initialValue={val}
                                disabled={!isCurrentUser}
                                onStatusChange={(newVal) =>
                                  setRsvps((prev) => ({
                                    ...prev,
                                    [date]: {
                                      ...prev[date],
                                      [user.id]: newVal,
                                    },
                                  }))
                                }
                              />
                            ) : (
                              <span className="text-xs text-gray-400">
                                일정 없음
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}
          {paddedChunks.length === 0 && (
            <div className="text-center text-gray-500 py-8 font-medium">
              이번 달에 등록된 일정이 없습니다.
            </div>
          )}
        </section>
      </div>

      <section className="max-w-6xl mx-auto mt-8 flex flex-col md:flex-row gap-6 items-start">
        {/* Play Wish List 팝업 버튼 (PC: hover 유지 / 모바일: click 토글) */}
        <div
          ref={wishContainerRef}
          onMouseLeave={() => setIsWishOpen(false)}
          className="relative group shrink-0"
        >
          <button
            type="button"
            onClick={() => setIsWishOpen((prev) => !prev)}
            aria-expanded={isWishOpen}
            className="px-6 py-4 bg-white border-2 border-slate-800 text-slate-800 font-bold rounded-xl hover:bg-slate-50 active:bg-slate-100 transition-colors shadow-sm cursor-pointer"
          >
            Play_wish_List
          </button>
          <div
            className={`absolute bottom-full left-0 mb-3 w-80 max-w-[calc(100vw-2.5rem)] p-4 bg-gray-900 text-white text-sm rounded-xl shadow-xl transition-all z-20 ${
              isWishOpen
                ? 'opacity-100 visible'
                : 'opacity-0 invisible md:group-hover:opacity-100 md:group-hover:visible'
            }`}
          >
            <div className="font-bold mb-3 text-indigo-300">
              현재 등록된 위시리스트
            </div>
            <ul className="list-disc list-inside text-gray-200 space-y-1.5">
              {wishlist.length > 0 ? (
                wishlist.map((w) => (
                  <li key={w.id}>
                    {w.boardgame?.title} / {w.boardgame_accounts?.nickname} /{' '}
                    {w.added_date}
                  </li>
                ))
              ) : (
                <li className="list-none text-gray-400 text-center">
                  등록된 위시리스트가 없습니다.
                </li>
              )}
            </ul>
            <div className="absolute -bottom-2 left-8 w-4 h-4 bg-gray-900 transform rotate-45"></div>
          </div>
        </div>

        {/* 확정된 미래 라인업 영역 */}
        <div className="w-full md:flex-1 bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex items-center flex-wrap gap-2">
          <span className="font-bold text-gray-800 mr-2 shrink-0">
            {nextConfirmedPlan
              ? `${nextConfirmedPlan.meeting_date} 라인업 :`
              : '라인업 미확정 :'}
          </span>

          {nextConfirmedPlan ? (
            nextConfirmedPlan.line_up.map((item: any, idx: number) => {
              const gameId =
                typeof item === 'object' && item !== null
                  ? String(item.id || item.boardgame_id)
                  : String(item);
              const gameData = boardgamesMap[gameId];
              const collectionData = collectionMap[gameId];

              const displayTitle = gameData
                ? formatGameTitle(gameData.title)
                : '알 수 없는 게임';
              const bestPlayerText = gameData?.best_player
                ? formatBestPlayer(gameData.best_player)
                : '';

              return (
                <div
                  key={idx}
                  className="relative group cursor-help text-indigo-600 hover:text-indigo-800 font-medium px-2 border-r last:border-0 border-gray-300"
                >
                  <span className="hover:underline">{displayTitle}</span>

                  {/* 마우스 오버 툴팁 */}
                  {gameData && (
                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-3 w-64 p-3 bg-gray-900 text-white text-sm rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 pointer-events-none">
                      <div className="font-bold text-indigo-300 mb-2 border-b border-gray-700 pb-1">
                        {displayTitle}
                      </div>

                      <ul className="text-gray-200 space-y-1.5 text-xs mb-3">
                        {gameData.game_type && (
                          <li>🏷️ 타입: {gameData.game_type}</li>
                        )}
                        {bestPlayerText && (
                          <li>👥 추천 인원: {bestPlayerText}인</li>
                        )}
                        {gameData.weight && (
                          <li>🧠 웨이트: {gameData.weight} / 5</li>
                        )}
                        {collectionData?.catalog_tags &&
                          Array.isArray(collectionData.catalog_tags) &&
                          collectionData.catalog_tags.length > 0 && (
                            <li>
                              🔖 태그: {collectionData.catalog_tags.join(', ')}
                            </li>
                          )}
                      </ul>

                      <div className="mt-2 pt-2 border-t border-gray-700 text-[10.5px] text-gray-400 leading-tight text-center">
                        💡 룰북이나 룰 영상이 필요한 경우
                        <br />
                        카탈로그 페이지를 참조해 주세요.
                      </div>

                      <div className="absolute -bottom-1.5 left-1/2 transform -translate-x-1/2 w-3 h-3 bg-gray-900 rotate-45"></div>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <span className="text-gray-400 font-medium italic">
              라인업이 확정되지 않았습니다.
            </span>
          )}
        </div>
      </section>
    </main>
  );
}