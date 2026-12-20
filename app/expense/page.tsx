'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Home,
  Star,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  ListChecks,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
);

// --- 상수 & 타입 정의 ---
const PLAY_GROUPS = [
  { value: 'FRIEND', label: '친구 모임 (FRIEND)' },
  { value: 'FAMILY', label: '가족 (FAMILY)' },
  { value: 'COUSIN', label: '사촌 (COUSIN)' },
  { value: 'SOLO', label: '솔로 (SOLO)' },
  { value: 'BGA', label: 'BGA (온라인)' },
  { value: 'STEAM', label: '스팀 (STEAM)' },
] as const;

type PlayGroup = (typeof PLAY_GROUPS)[number]['value'];

type ExpenseSummary = {
  accountId: string;
  nickname: string;
  total: number;
  details: Record<string, number>;
};

type Playlog = {
  id: string;
  boardgame_id: string;
  boardgame: { title: string };
  myRating?: number;
};

type LineupDraftItem = {
  boardgame_id: string;
  title: string;
  selected: boolean;
  alreadyLogged: boolean;
  play_count: number;
  party_size: number;
  play_time_min: number;
  play_group: PlayGroup;
};

/** gatan_plan.line_up JSONB에서 boardgame UUID 배열을 안전하게 추출 */
function extractLineupIds(raw: unknown): string[] {
  let parsed = raw;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const id = obj.boardgame_id ?? obj.id;
        return typeof id === 'string' ? id.trim() : '';
      }
      return '';
    })
    .filter(Boolean);
}

/** 화면 표시용 게임 제목 정리 (괄호 영제 제거) */
function formatDisplayTitle(title: string): string {
  return title.replace(/\s*\(.*?\)/g, '').trim() || title;
}

export default function ReceiptPage() {
  const [isLoading, setIsLoading] = useState(true);

  // 현재 접속자 상태
  const [currentAccountId, setCurrentAccountId] = useState<string>('');
  const [currentUserNickname, setCurrentUserNickname] = useState<string>('');

  // 날짜 이동을 위한 상태 (모든 완료된 일정 목록과 현재 보고 있는 인덱스)
  const [validPlans, setValidPlans] = useState<
    { id: string; meeting_date: string }[]
  >([]);
  const [currentPlanIndex, setCurrentPlanIndex] = useState<number>(0);

  const [targetDate, setTargetDate] = useState<string>('');
  const [targetPlanId, setTargetPlanId] = useState<string>('');
  const [expenses, setExpenses] = useState<ExpenseSummary[]>([]);
  const [playlogs, setPlaylogs] = useState<Playlog[]>([]);

  // 라인업 불러오기 & 플레이로그 반영 패널 상태
  const [isLineupOpen, setIsLineupOpen] = useState(false);
  const [isLoadingLineup, setIsLoadingLineup] = useState(false);
  const [isSavingPlaylogs, setIsSavingPlaylogs] = useState(false);
  const [lineupDrafts, setLineupDrafts] = useState<LineupDraftItem[]>([]);
  const [defaultPlayGroup, setDefaultPlayGroup] = useState<PlayGroup>('FRIEND');
  const [defaultPartySize, setDefaultPartySize] = useState<number>(4);
  const [rsvpAttendCount, setRsvpAttendCount] = useState<number | null>(null);
  const [lineupStatus, setLineupStatus] = useState<{
    type: 'error' | 'success' | 'info' | '';
    message: string;
  }>({ type: '', message: '' });

  // 1. 초기 데이터 로드 (유저 확인 & 완료된 모든 일정 목록 가져오기)
  useEffect(() => {
    const fetchInitialData = async () => {
      const savedAccountId = localStorage.getItem('gatan_current_user');

      if (savedAccountId) {
        setCurrentAccountId(savedAccountId);
        const { data: userData } = await supabase
          .from('boardgame_accounts')
          .select('nickname')
          .eq('id', savedAccountId)
          .single();
        if (userData) setCurrentUserNickname(userData.nickname);
      }

      // gatan_plan에서 is_receipt_updated가 true인 "모든" 일정 최신순으로 가져오기
      const { data: planData } = await supabase
        .from('gatan_plan')
        .select('id, meeting_date')
        .eq('is_receipt_updated', true)
        .order('meeting_date', { ascending: false });

      if (planData && planData.length > 0) {
        setValidPlans(planData);
        setCurrentPlanIndex(0);
        setTargetDate(planData[0].meeting_date);
        setTargetPlanId(planData[0].id);
      }
      setIsLoading(false);
    };

    fetchInitialData();
  }, []);

  // 2. 타겟 플랜(날짜) 또는 현재 유저가 바뀔 때 통합 데이터 갱신 (비용 + 플레이로그 + 내 평점)
  const fetchReceiptDetails = useCallback(async () => {
    if (!targetPlanId || !targetDate) return;

    // --- 비용 데이터 정산 ---
    const { data: expData } = await supabase
      .from('gatan_plan_expenses')
      .select('*, boardgame_accounts(nickname)')
      .eq('plan_id', targetPlanId);

    if (expData) {
      const summaryMap: Record<string, ExpenseSummary> = {};

      expData.forEach((exp) => {
        const accId = exp.account_id;
        if (!summaryMap[accId]) {
          summaryMap[accId] = {
            accountId: accId,
            nickname: exp.boardgame_accounts?.nickname || '알 수 없음',
            total: 0,
            details: {},
          };
        }
        summaryMap[accId].details[exp.category] =
          (summaryMap[accId].details[exp.category] || 0) + exp.price;
        if (exp.category === '감액') {
          summaryMap[accId].total -= exp.price;
        } else {
          summaryMap[accId].total += exp.price;
        }
      });
      setExpenses(Object.values(summaryMap));
    } else {
      setExpenses([]);
    }

    // --- 플레이로그 데이터 가져오기 ---
    const { data: playData } = await supabase
      .from('boardgame_playlog')
      .select('id, boardgame_id, boardgame(title)')
      .eq('play_date', targetDate);

    if (playData) {
      const ratingsMap: Record<string, number> = {};

      if (currentAccountId && playData.length > 0) {
        const playlogIds = playData.map((p: any) => p.id);
        const { data: ratingData } = await supabase
          .from('boardgame_playlog_ratings')
          .select('playlog_id, rating')
          .eq('account_id', currentAccountId)
          .in('playlog_id', playlogIds);

        if (ratingData) {
          ratingData.forEach((r) => {
            ratingsMap[r.playlog_id] = r.rating;
          });
        }
      }

      const formattedPlaylogs: Playlog[] = playData.map((item: any) => ({
        id: item.id,
        boardgame_id: item.boardgame_id,
        boardgame: {
          title: Array.isArray(item.boardgame)
            ? item.boardgame[0]?.title
            : item.boardgame?.title || '알 수 없는 게임',
        },
        myRating: ratingsMap[item.id] || 0,
      }));

      setPlaylogs(formattedPlaylogs);
    } else {
      setPlaylogs([]);
    }
  }, [targetPlanId, targetDate, currentAccountId]);

  useEffect(() => {
    fetchReceiptDetails();
  }, [fetchReceiptDetails]);

  // 날짜가 바뀔 때 라인업 확인 패널 초기화
  useEffect(() => {
    setIsLineupOpen(false);
    setLineupDrafts([]);
    setRsvpAttendCount(null);
    setLineupStatus({ type: '', message: '' });
  }, [targetPlanId, targetDate]);

  // 3. 해당 날짜 라인업 불러오기 (gatan_plan.line_up + boardgame + gatan_plan_rsvp)
  const handleLoadLineup = async () => {
    if (!targetPlanId || !targetDate) return;

    setIsLineupOpen(true);
    setIsLoadingLineup(true);
    setLineupStatus({ type: '', message: '' });

    try {
      const [planRes, rsvpRes, existingLogRes] = await Promise.all([
        supabase
          .from('gatan_plan')
          .select('line_up')
          .eq('id', targetPlanId)
          .single(),
        supabase
          .from('gatan_plan_rsvp')
          .select('account_id')
          .eq('plan_id', targetPlanId)
          .eq('attend_status', 'O'),
        supabase
          .from('boardgame_playlog')
          .select('boardgame_id')
          .eq('play_date', targetDate),
      ]);

      if (planRes.error) {
        throw new Error(`라인업 조회 실패: ${planRes.error.message}`);
      }

      const rawIds = extractLineupIds(planRes.data?.line_up);
      const attendCount = rsvpRes.data ? rsvpRes.data.length : 0;
      setRsvpAttendCount(attendCount > 0 ? attendCount : null);

      const inferredPartySize =
        attendCount > 0 ? attendCount : expenses.length > 0 ? expenses.length : 4;
      setDefaultPartySize(inferredPartySize);

      if (rawIds.length === 0) {
        setLineupDrafts([]);
        setLineupStatus({
          type: 'info',
          message: `${targetDate} 일정(gatan_plan)에 등록된 라인업이 없습니다.`,
        });
        setIsLoadingLineup(false);
        return;
      }

      // 라인업 순서 유지 + 중복 UUID가 있으면 횟수(play_count)로 합산
      const countMap = new Map<string, number>();
      const orderedUniqueIds: string[] = [];
      for (const id of rawIds) {
        if (!countMap.has(id)) {
          orderedUniqueIds.push(id);
          countMap.set(id, 1);
        } else {
          countMap.set(id, (countMap.get(id) || 1) + 1);
        }
      }

      const { data: gamesData, error: gamesError } = await supabase
        .from('boardgame')
        .select('id, title')
        .in('id', orderedUniqueIds);

      if (gamesError) {
        throw new Error(`게임 정보 조회 실패: ${gamesError.message}`);
      }

      const titleMap = new Map<string, string>();
      (gamesData || []).forEach((g: any) => {
        titleMap.set(String(g.id), String(g.title));
      });

      const loggedIds = new Set(
        (existingLogRes.data || []).map((row: any) => String(row.boardgame_id))
      );

      const drafts: LineupDraftItem[] = orderedUniqueIds.map((gid) => {
        const alreadyLogged = loggedIds.has(gid);
        return {
          boardgame_id: gid,
          title: titleMap.get(gid) || `알 수 없는 게임 (${gid.slice(0, 8)})`,
          selected: !alreadyLogged,
          alreadyLogged,
          play_count: countMap.get(gid) || 1,
          party_size: inferredPartySize,
          play_time_min: 0,
          play_group: defaultPlayGroup,
        };
      });

      setLineupDrafts(drafts);

      const unloggedCount = drafts.filter((d) => !d.alreadyLogged).length;
      if (unloggedCount === 0) {
        setLineupStatus({
          type: 'info',
          message:
            '라인업의 모든 게임이 이미 플레이로그에 등록되어 있습니다. 추가 등록이 필요하면 체크 후 저장하세요.',
        });
      }
    } catch (err: unknown) {
      setLineupStatus({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : '라인업을 불러오는 중 오류가 발생했습니다.',
      });
    } finally {
      setIsLoadingLineup(false);
    }
  };

  // 라인업 항목 수정 핸들러
  const updateDraftItem = (
    boardgameId: string,
    patch: Partial<LineupDraftItem>
  ) => {
    setLineupDrafts((prev) =>
      prev.map((item) =>
        item.boardgame_id === boardgameId ? { ...item, ...patch } : item
      )
    );
  };

  // 일괄 기본값(그룹 / 인원) 적용
  const applyGroupToAll = (nextGroup: PlayGroup) => {
    setDefaultPlayGroup(nextGroup);
    setLineupDrafts((prev) =>
      prev.map((item) => ({ ...item, play_group: nextGroup }))
    );
  };

  const applyPartySizeToAll = (nextSize: number) => {
    const safeSize = Math.max(1, Math.floor(nextSize) || 1);
    setDefaultPartySize(safeSize);
    setLineupDrafts((prev) =>
      prev.map((item) => ({ ...item, party_size: safeSize }))
    );
  };

  // 4. 선택한 라인업을 boardgame_playlog에 즉시 저장
  const handleSaveLineupToPlaylog = async () => {
    const targets = lineupDrafts.filter((item) => item.selected);
    if (targets.length === 0) {
      setLineupStatus({
        type: 'error',
        message: '플레이로그에 저장할 게임을 1개 이상 선택해 주세요.',
      });
      return;
    }

    for (const item of targets) {
      if (!Number.isInteger(item.play_count) || item.play_count < 1) {
        setLineupStatus({
          type: 'error',
          message: `[${formatDisplayTitle(item.title)}] 플레이 횟수는 1 이상이어야 합니다.`,
        });
        return;
      }
      if (!Number.isInteger(item.party_size) || item.party_size < 1) {
        setLineupStatus({
          type: 'error',
          message: `[${formatDisplayTitle(item.title)}] 인원수는 1명 이상이어야 합니다.`,
        });
        return;
      }
      if (!Number.isInteger(item.play_time_min) || item.play_time_min < 0) {
        setLineupStatus({
          type: 'error',
          message: `[${formatDisplayTitle(item.title)}] 플레이 시간은 0분 이상이어야 합니다.`,
        });
        return;
      }
    }

    const confirmed = window.confirm(
      `선택한 ${targets.length}개 게임을 ${targetDate} 플레이로그에 즉시 반영(저장)하시겠습니까?`
    );
    if (!confirmed) return;

    setIsSavingPlaylogs(true);
    setLineupStatus({ type: '', message: '' });

    const payload = targets.map((item) => ({
      play_date: targetDate,
      boardgame_id: item.boardgame_id,
      play_count: item.play_count,
      play_group: item.play_group,
      party_size: item.party_size,
      play_time_min: item.play_time_min,
    }));

    const { error } = await supabase.from('boardgame_playlog').insert(payload);

    if (error) {
      setIsSavingPlaylogs(false);
      setLineupStatus({
        type: 'error',
        message: `플레이로그 저장 실패: ${error.message}`,
      });
      return;
    }

    const savedIds = new Set(targets.map((t) => t.boardgame_id));
    setLineupDrafts((prev) =>
      prev.map((item) =>
        savedIds.has(item.boardgame_id)
          ? { ...item, alreadyLogged: true, selected: false }
          : item
      )
    );

    await fetchReceiptDetails();
    setIsSavingPlaylogs(false);
    setLineupStatus({
      type: 'success',
      message: `${targets.length}개 게임이 ${targetDate} 플레이로그에 반영되었습니다. 아래에서 바로 별점을 평가할 수 있습니다.`,
    });
  };

  const selectedDraftCount = useMemo(
    () => lineupDrafts.filter((d) => d.selected).length,
    [lineupDrafts]
  );

  // --- 날짜 이동 핸들러 ---
  const handlePrevDate = () => {
    if (currentPlanIndex < validPlans.length - 1) {
      const newIndex = currentPlanIndex + 1;
      setCurrentPlanIndex(newIndex);
      setTargetDate(validPlans[newIndex].meeting_date);
      setTargetPlanId(validPlans[newIndex].id);
    }
  };

  const handleNextDate = () => {
    if (currentPlanIndex > 0) {
      const newIndex = currentPlanIndex - 1;
      setCurrentPlanIndex(newIndex);
      setTargetDate(validPlans[newIndex].meeting_date);
      setTargetPlanId(validPlans[newIndex].id);
    }
  };

  // --- 별점 UPSERT (INSERT or UPDATE) 전송 핸들러 ---
  const handleRatingSubmit = async (playlogId: string, ratingVal: number) => {
    if (!currentAccountId) {
      alert('메인 페이지에서 유저를 먼저 선택(로그인)해 주세요!');
      return;
    }

    const { error } = await supabase
      .from('boardgame_playlog_ratings')
      .upsert(
        {
          playlog_id: playlogId,
          account_id: currentAccountId,
          rating: ratingVal,
        },
        { onConflict: 'playlog_id,account_id' }
      );

    if (error) {
      console.error('평가 전송 에러:', error);
      alert('평가 저장에 실패했습니다.');
    } else {
      setPlaylogs((prev) =>
        prev.map((p) => (p.id === playlogId ? { ...p, myRating: ratingVal } : p))
      );
      alert('평가가 정상적으로 반영되었습니다.');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center font-bold text-gray-500">
        데이터를 불러오는 중입니다...
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 p-4 sm:p-6 md:p-12 pb-24">
      {/* 반응형 헤더 */}
      <header className="max-w-4xl mx-auto mb-6 md:mb-10">
        <div className="relative flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-1.5 text-sm md:text-base text-gray-500 hover:text-gray-900 font-bold transition-colors whitespace-nowrap"
          >
            <Home className="w-4 h-4 md:w-5 md:h-5 shrink-0" /> 메인으로
          </Link>

          {/* PC 전용 중앙 타이틀 */}
          <h1 className="hidden md:block text-3xl font-extrabold text-gray-900 md:absolute md:left-1/2 md:-translate-x-1/2 whitespace-nowrap">
            정산 및 평가
          </h1>

          {/* 현재 접속자 배지 */}
          <div className="bg-white px-3 py-1.5 md:px-4 md:py-2 rounded-xl shadow-sm border border-gray-200 flex items-center gap-1.5 md:gap-2 whitespace-nowrap">
            <UserCheck className="w-3.5 h-3.5 md:w-4 md:h-4 text-indigo-600 shrink-0" />
            <span className="text-xs md:text-sm font-bold text-gray-600">
              현재 접속자 :
            </span>
            {currentAccountId ? (
              <span className="text-xs md:text-sm font-extrabold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                {currentUserNickname}
              </span>
            ) : (
              <span className="text-xs md:text-sm font-bold text-red-500">
                로그인 필요
              </span>
            )}
          </div>
        </div>

        {/* 모바일 전용 분리 타이틀 */}
        <h1 className="md:hidden text-2xl sm:text-3xl font-extrabold text-gray-900 text-center mt-5">
          정산 및 평가
        </h1>
      </header>

      {validPlans.length > 0 ? (
        <div className="max-w-4xl mx-auto space-y-6 md:space-y-8">
          {/* --- 날짜 내비게이션 컨트롤 --- */}
          <div className="flex items-center justify-between gap-2 bg-white rounded-2xl shadow-sm border border-gray-200 px-3 py-3.5 sm:p-4">
            <button
              onClick={handlePrevDate}
              disabled={currentPlanIndex === validPlans.length - 1}
              className="shrink-0 whitespace-nowrap flex items-center gap-1 px-2.5 py-2 sm:px-4 text-xs sm:text-sm font-bold text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-all"
            >
              <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" /> 이전 날짜
            </button>

            <h2 className="text-base sm:text-xl md:text-2xl font-bold text-indigo-900 text-center break-keep">
              {targetDate}
            </h2>

            <button
              onClick={handleNextDate}
              disabled={currentPlanIndex === 0}
              className="shrink-0 whitespace-nowrap flex items-center gap-1 px-2.5 py-2 sm:px-4 text-xs sm:text-sm font-bold text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-all"
            >
              다음 날짜 <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            </button>
          </div>

          {/* 정산 요약 영역 */}
          <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-6">
            <div className="overflow-x-auto">
              <table className="w-full text-center table-auto border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b-2 border-slate-200 text-xs sm:text-sm text-slate-600">
                    <th className="py-3 px-2.5 sm:p-3 font-bold whitespace-nowrap">
                      이름
                    </th>
                    <th className="py-3 px-2.5 sm:p-3 font-bold text-blue-600 whitespace-nowrap">
                      최종 정산금액
                    </th>
                    <th className="py-3 px-2.5 sm:p-3 font-medium text-xs text-gray-400 whitespace-nowrap">
                      상세 내역
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((exp, idx) => (
                    <tr
                      key={idx}
                      className="border-b border-gray-100 hover:bg-gray-50 transition-colors"
                    >
                      <td className="py-3.5 px-2.5 sm:p-4 font-bold text-sm sm:text-base text-gray-800 whitespace-nowrap">
                        {exp.nickname}
                      </td>
                      <td className="py-3.5 px-2.5 sm:p-4 font-extrabold text-sm sm:text-lg text-blue-600 whitespace-nowrap">
                        {exp.total.toLocaleString()}원
                      </td>
                      <td className="py-3.5 px-2.5 sm:p-4 text-[11px] sm:text-xs text-gray-500 text-left sm:w-1/2">
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(exp.details).map(([cat, price]) => (
                            <span
                              key={cat}
                              className="whitespace-nowrap bg-gray-100 px-2 py-1 rounded"
                            >
                              {cat}:{' '}
                              {cat === '감액' ? (
                                <span className="text-red-500">
                                  -{(price as number).toLocaleString()}
                                </span>
                              ) : (
                                (price as number).toLocaleString()
                              )}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {expenses.length === 0 && (
                    <tr>
                      <td colSpan={3} className="p-8 text-gray-400 font-medium">
                        등록된 비용 내역이 없습니다.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* 플레이 평가 + 라인업 불러오기/플레이로그 반영 영역 */}
          <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 sm:mb-6 border-b pb-3">
              <h2 className="text-lg sm:text-xl font-bold text-slate-800 flex items-center gap-2">
                🎲 {targetDate} 플레이 게임 평가
              </h2>

              <div className="flex items-center gap-2">
                {isLineupOpen ? (
                  <>
                    <button
                      type="button"
                      onClick={handleLoadLineup}
                      disabled={isLoadingLineup || isSavingPlaylogs}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                      title="라인업 다시 불러오기"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          isLoadingLineup ? 'animate-spin' : ''
                        }`}
                      />
                      새로고침
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsLineupOpen(false)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" /> 닫기
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleLoadLineup}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    <ListChecks className="w-4 h-4" /> 라인업 불러오기
                  </button>
                )}
              </div>
            </div>

            {/* --- 라인업 확인 & 플레이로그 즉시 반영 패널 --- */}
            {isLineupOpen && (
              <div className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50/45 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-indigo-950 flex items-center gap-1.5">
                      <ListChecks className="w-4 h-4 text-indigo-600" />
                      {targetDate} 모임 라인업 확인 및 플레이로그 반영
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                      실제로 플레이한 게임을 선택·수정하고 저장하면{' '}
                      <code className="font-mono text-indigo-700">
                        boardgame_playlog
                      </code>
                      에 즉시 반영됩니다.
                      {rsvpAttendCount !== null &&
                        ` (참석 RSVP 기준 기본 ${rsvpAttendCount}명)`}
                    </p>
                  </div>
                </div>

                {/* 상태 메시지 */}
                {lineupStatus.type === 'error' && (
                  <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{lineupStatus.message}</span>
                  </div>
                )}

                {lineupStatus.type === 'success' && (
                  <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{lineupStatus.message}</span>
                  </div>
                )}

                {lineupStatus.type === 'info' && (
                  <div className="rounded-xl bg-white border border-indigo-200 px-3.5 py-2.5 text-xs font-bold text-indigo-800">
                    {lineupStatus.message}
                  </div>
                )}

                {isLoadingLineup ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-sm font-bold text-indigo-600">
                    <Loader2 className="w-5 h-5 animate-spin" /> 라인업을 불러오는
                    중입니다...
                  </div>
                ) : lineupDrafts.length > 0 ? (
                  <>
                    {/* 일괄 설정 바 (그룹 / 인원 / 빠른 선택) */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white rounded-xl border border-indigo-100 p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 font-bold text-slate-600">
                          <span>일괄 그룹</span>
                          <select
                            value={defaultPlayGroup}
                            onChange={(e) =>
                              applyGroupToAll(e.target.value as PlayGroup)
                            }
                            className="border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 bg-white"
                          >
                            {PLAY_GROUPS.map((g) => (
                              <option key={g.value} value={g.value}>
                                {g.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="inline-flex items-center gap-1.5 font-bold text-slate-600">
                          <span>일괄 인원</span>
                          <input
                            type="number"
                            min={1}
                            value={defaultPartySize}
                            onChange={(e) =>
                              applyPartySizeToAll(Number(e.target.value))
                            }
                            className="w-16 border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-center text-slate-800"
                          />
                          <span>명</span>
                        </label>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setLineupDrafts((prev) =>
                              prev.map((d) => ({
                                ...d,
                                selected: !d.alreadyLogged,
                              }))
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold cursor-pointer"
                        >
                          미등록만 선택
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setLineupDrafts((prev) =>
                              prev.map((d) => ({ ...d, selected: true }))
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                        >
                          전체 선택
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setLineupDrafts((prev) =>
                              prev.map((d) => ({ ...d, selected: false }))
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 font-bold cursor-pointer"
                        >
                          해제
                        </button>
                      </div>
                    </div>

                    {/* 라인업 게임별 편집 카드 목록 */}
                    <div className="space-y-2">
                      {lineupDrafts.map((item) => (
                        <div
                          key={item.boardgame_id}
                          className={`rounded-xl border p-3 transition-colors ${
                            item.selected
                              ? 'bg-white border-indigo-300 shadow-2xs'
                              : 'bg-slate-50/80 border-gray-200 opacity-75'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            {/* 좌측: 체크박스 + 게임명 + 등록 상태 */}
                            <label className="flex items-center gap-2.5 cursor-pointer min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={item.selected}
                                onChange={(e) =>
                                  updateDraftItem(item.boardgame_id, {
                                    selected: e.target.checked,
                                  })
                                }
                                className="w-4 h-4 accent-indigo-600 rounded shrink-0 cursor-pointer"
                              />
                              <span
                                className="font-bold text-sm text-gray-900 truncate"
                                title={item.title}
                              >
                                {formatDisplayTitle(item.title)}
                              </span>
                              {item.alreadyLogged && (
                                <span className="shrink-0 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                                  <CheckCircle2 className="w-3 h-3" /> 이미 등록됨
                                </span>
                              )}
                            </label>

                            {/* 우측: 개별 수치 입력 (횟수 / 인원 / 시간 / 그룹) */}
                            <div className="flex flex-wrap items-center gap-2 text-xs pl-6 sm:pl-0">
                              <label className="inline-flex items-center gap-1 text-slate-600 font-semibold">
                                <span>횟수</span>
                                <input
                                  type="number"
                                  min={1}
                                  value={item.play_count}
                                  onChange={(e) =>
                                    updateDraftItem(item.boardgame_id, {
                                      play_count: Math.max(
                                        1,
                                        parseInt(e.target.value, 10) || 1
                                      ),
                                    })
                                  }
                                  className="w-12 border border-slate-300 rounded-md px-1.5 py-1 text-center font-bold bg-white text-slate-800"
                                />
                              </label>

                              <label className="inline-flex items-center gap-1 text-slate-600 font-semibold">
                                <span>인원</span>
                                <input
                                  type="number"
                                  min={1}
                                  value={item.party_size}
                                  onChange={(e) =>
                                    updateDraftItem(item.boardgame_id, {
                                      party_size: Math.max(
                                        1,
                                        parseInt(e.target.value, 10) || 1
                                      ),
                                    })
                                  }
                                  className="w-12 border border-slate-300 rounded-md px-1.5 py-1 text-center font-bold bg-white text-slate-800"
                                />
                              </label>

                              <label className="inline-flex items-center gap-1 text-slate-600 font-semibold">
                                <span>분</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={item.play_time_min}
                                  onChange={(e) =>
                                    updateDraftItem(item.boardgame_id, {
                                      play_time_min: Math.max(
                                        0,
                                        parseInt(e.target.value, 10) || 0
                                      ),
                                    })
                                  }
                                  className="w-14 border border-slate-300 rounded-md px-1.5 py-1 text-center font-bold bg-white text-slate-800"
                                />
                              </label>

                              <select
                                value={item.play_group}
                                onChange={(e) =>
                                  updateDraftItem(item.boardgame_id, {
                                    play_group: e.target.value as PlayGroup,
                                  })
                                }
                                className="border border-slate-300 rounded-md px-2 py-1 text-xs font-bold bg-white text-slate-700"
                              >
                                {PLAY_GROUPS.map((g) => (
                                  <option key={g.value} value={g.value}>
                                    {g.value}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* 하단 저장 액션 바 */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-200/80">
                      <span className="text-xs font-bold text-slate-600">
                        총 {lineupDrafts.length}개 중{' '}
                        <strong className="text-indigo-700">
                          {selectedDraftCount}개
                        </strong>{' '}
                        선택됨
                      </span>

                      <button
                        type="button"
                        disabled={selectedDraftCount === 0 || isSavingPlaylogs}
                        onClick={handleSaveLineupToPlaylog}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        {isSavingPlaylogs ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        선택한 {selectedDraftCount}개 플레이로그에 즉시 반영
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            )}

            {/* 기존 플레이 게임 별점 평가 카드 그리드 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {playlogs.map((log) => (
                <div
                  key={log.id}
                  className="border border-gray-200 p-4 rounded-xl flex flex-col justify-between bg-slate-50 hover:border-indigo-300 transition-colors"
                >
                  <div className="font-bold text-gray-800 mb-4">
                    {formatDisplayTitle(log.boardgame?.title || '')}
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          onClick={() => handleRatingSubmit(log.id, star)}
                          className={`w-6 h-6 cursor-pointer transition-colors ${
                            (log.myRating || 0) >= star
                              ? 'fill-yellow-400 text-yellow-400'
                              : 'fill-gray-200 text-gray-200 hover:fill-yellow-200'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs text-gray-400 font-medium">
                      {log.myRating ? '평가 완료' : '별을 눌러 평가하세요'}
                    </span>
                  </div>
                </div>
              ))}
              {playlogs.length === 0 && (
                <div className="col-span-full text-center text-gray-400 py-8">
                  해당 날짜에 등록된 플레이 기록이 없습니다.
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="max-w-4xl mx-auto text-center py-20 text-gray-500 font-bold bg-white rounded-2xl shadow-sm border border-gray-200">
          정산이 완료된 일정이 없습니다.
        </div>
      )}
    </main>
  );
}