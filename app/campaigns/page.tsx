'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Home,
  UserCheck,
  Compass,
  Search,
  ArrowLeft,
  Clock,
  Users,
  Calendar,
  Flag,
  BookOpen,
  ScrollText,
  RotateCw,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Sparkles,
  CheckCircle2,
  XCircle,
  PauseCircle,
  Trophy,
  AlertTriangle,
  Tag,
  X,
  ChevronLeft,
  ChevronRight,
  Layers,
  StickyNote,
} from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase = createClient(supabaseUrl, supabaseKey);

// --- 상수 & 타입 정의 ---
const CAMPAIGN_STATUSES = [
  '진행중',
  '준비중',
  '승리',
  '완료',
  '패배',
  '중단',
] as const;

type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

type CampaignSummary = {
  id: string;
  boardgame_id: string;
  game_title: string;
  campaign_name: string;
  run_number: number;
  status: CampaignStatus;
  difficulty: string | null;
  players: string[];
  party_roster: unknown[];
  initial_state: Record<string, number>;
  campaign_state: Record<string, number>;
  campaign_notes: string[];
  total_entries: number;
  scenario_count: number;
  interlude_count: number;
  retry_count: number;
  linked_playlog_count: number;
  total_play_time_min: number;
  first_play_date: string | null;
  last_play_date: string | null;
  last_scenario_code: string | null;
  last_scenario_name: string | null;
  last_attempt_no: number | null;
  last_resolution: string | null;
  summary: string | null;
  image_urls: string[];
  tags: string[];
  created_at: string;
  updated_at: string;
};

type TimelineLog = {
  campaign_id: string;
  boardgame_id: string;
  game_title: string;
  campaign_name: string;
  run_number: number;
  campaign_status: string;
  log_id: string;
  playlog_id: string | null;
  play_date: string | null;
  play_group: string | null;
  party_size: number | null;
  play_time_min: number | null;
  step_order: number;
  attempt_no: number;
  total_attempts_for_step: number;
  is_final_attempt: boolean;
  include_in_state_sum: boolean;
  entry_type: string;
  scenario_code: string | null;
  scenario_name: string;
  resolution: string | null;
  outcome: string | null;
  retry_reason: string | null;
  content: string;
  recorded_facts: string[];
  state_changes: Record<string, number>;
  memo: string | null;
  created_at: string;
  updated_at: string;
};

type StepGroup = {
  stepOrder: number;
  finalLog: TimelineLog;
  otherAttempts: TimelineLog[];
  allAttempts: TimelineLog[];
};

const STATUS_STYLE: Record<
  string,
  { badge: string; border: string; label: string }
> = {
  진행중: {
    badge: 'bg-indigo-100 text-indigo-700 border-indigo-200',
    border: 'border-l-indigo-500',
    label: '진행중',
  },
  준비중: {
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    border: 'border-l-slate-400',
    label: '준비중',
  },
  승리: {
    badge: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    border: 'border-l-emerald-500',
    label: '승리',
  },
  완료: {
    badge: 'bg-sky-100 text-sky-700 border-sky-200',
    border: 'border-l-sky-500',
    label: '완료',
  },
  패배: {
    badge: 'bg-rose-100 text-rose-700 border-rose-200',
    border: 'border-l-rose-500',
    label: '패배',
  },
  중단: {
    badge: 'bg-amber-100 text-amber-700 border-amber-200',
    border: 'border-l-amber-500',
    label: '중단',
  },
};

const ENTRY_TYPE_STYLE: Record<string, string> = {
  프롤로그: 'bg-violet-100 text-violet-700 border-violet-200',
  시나리오: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  막간: 'bg-amber-100 text-amber-800 border-amber-200',
  사이드: 'bg-teal-100 text-teal-700 border-teal-200',
  에필로그: 'bg-rose-100 text-rose-700 border-rose-200',
  기타: 'bg-gray-100 text-gray-700 border-gray-200',
};

const OUTCOME_STYLE: Record<string, string> = {
  성공: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  실패: 'bg-rose-50 text-rose-700 border-rose-200',
  부분성공: 'bg-amber-50 text-amber-700 border-amber-200',
  '분기·막간': 'bg-sky-50 text-sky-700 border-sky-200',
  무승부: 'bg-slate-100 text-slate-700 border-slate-200',
  기타: 'bg-gray-100 text-gray-700 border-gray-200',
};

const PLAY_GROUP_LABEL: Record<string, string> = {
  FRIEND: '친구 모임',
  FAMILY: '가족',
  COUSIN: '사촌',
  SOLO: '솔로',
  BGA: 'BGA',
  STEAM: '스팀',
};

// --- 유틸리티 ---
function formatGameTitle(title: string): string {
  if (!title) return '';
  return title.replace(/\s*\(.*?\)/g, '').trim() || title;
}

function formatDuration(minutes: number | null | undefined): string {
  const total = Number(minutes) || 0;
  if (total <= 0) return '-';
  if (total < 60) return `${total}분`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
}

function formatNumberValue(val: number): string {
  return Number.isInteger(val)
    ? val.toLocaleString()
    : Number(val.toFixed(2)).toLocaleString();
}

function formatSignedDelta(val: number): string {
  const formatted = formatNumberValue(val);
  return val > 0 ? `+${formatted}` : formatted;
}

function formatDateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '기록된 날짜 없음';
  if (start && end && start !== end) return `${start} ~ ${end}`;
  return start || end || '-';
}

function toNumericRecord(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const num = Number(v);
    if (!Number.isNaN(num)) out[k] = num;
  }
  return out;
}

function formatRosterValue(val: unknown): string {
  if (val === null || val === undefined) return '-';
  if (typeof val === 'boolean') return val ? '예' : '아니오';
  if (typeof val === 'number') return formatNumberValue(val);
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val.map((item) => formatRosterValue(item)).join(', ') || '-';
  }
  if (typeof val === 'object') {
    return Object.entries(val as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${formatRosterValue(v)}`)
      .join(' · ');
  }
  return String(val);
}

function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case '승리':
      return <Trophy className="w-3.5 h-3.5" />;
    case '완료':
      return <CheckCircle2 className="w-3.5 h-3.5" />;
    case '패배':
      return <XCircle className="w-3.5 h-3.5" />;
    case '중단':
      return <PauseCircle className="w-3.5 h-3.5" />;
    case '진행중':
      return <Compass className="w-3.5 h-3.5" />;
    default:
      return <Clock className="w-3.5 h-3.5" />;
  }
}

export default function CampaignsPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // 현재 접속자
  const [currentUserId, setCurrentUserId] = useState('');
  const [currentUserNickname, setCurrentUserNickname] = useState('');

  // 캠페인 목록 & 필터
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState('');

  // 선택된 캠페인 & 타임라인
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(
    null
  );
  const [timelineLogs, setTimelineLogs] = useState<TimelineLog[]>([]);
  const [isTimelineLoading, setIsTimelineLoading] = useState(false);

  // 타임라인 보기 옵션 (재도전 이전 회차 펼침 관리)
  const [showAllAttempts, setShowAllAttempts] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>(
    {}
  );

  // 사진 라이트박스 모달
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // 1. 초기 데이터 로드 (현재 접속자 + 캠페인 요약 목록)
  useEffect(() => {
    const fetchInitial = async () => {
      setIsLoading(true);
      setErrorMsg('');

      const savedId = localStorage.getItem('gatan_current_user');
      if (savedId) {
        setCurrentUserId(savedId);
        const { data: accData } = await supabase
          .from('boardgame_accounts')
          .select('nickname')
          .eq('id', savedId)
          .single();
        if (accData?.nickname) setCurrentUserNickname(accData.nickname);
      }

      const { data, error } = await supabase
        .from('v_boardgame_campaign_summary')
        .select('*')
        .order('updated_at', { ascending: false });

      if (error) {
        setErrorMsg(`캠페인 목록을 불러오지 못했습니다: ${error.message}`);
        setCampaigns([]);
      } else {
        const normalized: CampaignSummary[] = (data || []).map((r: any) => ({
          ...r,
          run_number: Number(r.run_number) || 1,
          players: Array.isArray(r.players) ? r.players : [],
          party_roster: Array.isArray(r.party_roster) ? r.party_roster : [],
          initial_state: toNumericRecord(r.initial_state),
          campaign_state: toNumericRecord(r.campaign_state),
          campaign_notes: Array.isArray(r.campaign_notes)
            ? r.campaign_notes
            : [],
          total_entries: Number(r.total_entries) || 0,
          scenario_count: Number(r.scenario_count) || 0,
          interlude_count: Number(r.interlude_count) || 0,
          retry_count: Number(r.retry_count) || 0,
          linked_playlog_count: Number(r.linked_playlog_count) || 0,
          total_play_time_min: Number(r.total_play_time_min) || 0,
          image_urls: Array.isArray(r.image_urls) ? r.image_urls : [],
          tags: Array.isArray(r.tags) ? r.tags : [],
        }));

        // 진행중 캠페인이 가장 먼저 보이도록 정렬, 그 다음 최근 업데이트순
        const statusRank: Record<string, number> = {
          진행중: 0,
          준비중: 1,
          승리: 2,
          완료: 3,
          패배: 4,
          중단: 5,
        };
        normalized.sort((a, b) => {
          const ra = statusRank[a.status] ?? 99;
          const rb = statusRank[b.status] ?? 99;
          if (ra !== rb) return ra - rb;
          return (b.updated_at || '').localeCompare(a.updated_at || '');
        });

        setCampaigns(normalized);
      }

      setIsLoading(false);
    };

    if (supabaseUrl && supabaseKey) fetchInitial();
    else setIsLoading(false);
  }, []);

  // 2. 캠페인 선택 시 시나리오·막간 타임라인 로드
  useEffect(() => {
    if (!selectedCampaignId) {
      setTimelineLogs([]);
      setExpandedSteps({});
      setShowAllAttempts(false);
      setLightboxIndex(null);
      return;
    }

    const fetchTimeline = async () => {
      setIsTimelineLoading(true);
      const { data, error } = await supabase
        .from('v_boardgame_campaign_timeline')
        .select('*')
        .eq('campaign_id', selectedCampaignId)
        .order('step_order', { ascending: true })
        .order('attempt_no', { ascending: true });

      if (error) {
        setErrorMsg(`타임라인을 불러오지 못했습니다: ${error.message}`);
        setTimelineLogs([]);
      } else {
        const normalized: TimelineLog[] = (data || []).map((r: any) => ({
          ...r,
          step_order: Number(r.step_order) || 1,
          attempt_no: Number(r.attempt_no) || 1,
          total_attempts_for_step: Number(r.total_attempts_for_step) || 1,
          is_final_attempt: Boolean(r.is_final_attempt),
          include_in_state_sum: Boolean(r.include_in_state_sum),
          party_size:
            r.party_size !== null && r.party_size !== undefined
              ? Number(r.party_size)
              : null,
          play_time_min:
            r.play_time_min !== null && r.play_time_min !== undefined
              ? Number(r.play_time_min)
              : null,
          recorded_facts: Array.isArray(r.recorded_facts)
            ? r.recorded_facts
            : [],
          state_changes: toNumericRecord(r.state_changes),
        }));
        setTimelineLogs(normalized);
      }
      setIsTimelineLoading(false);
    };

    fetchTimeline();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [selectedCampaignId]);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) || null,
    [campaigns, selectedCampaignId]
  );

  // 라이트박스 키보드 제어 (ESC, 좌/우 화살표)
  useEffect(() => {
    if (lightboxIndex === null || !selectedCampaign) return;
    const total = selectedCampaign.image_urls.length;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + total) % total
        );
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % total
        );
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, selectedCampaign]);

  // 상태별 카운트
  const statusCounts = useMemo(() => {
    const map: Record<string, number> = {};
    campaigns.forEach((c) => {
      map[c.status] = (map[c.status] || 0) + 1;
    });
    return map;
  }, [campaigns]);

  // 목록 필터링
  const filteredCampaigns = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      const pool = [
        c.game_title,
        c.campaign_name,
        c.status,
        c.difficulty || '',
        c.summary || '',
        c.last_scenario_name || '',
        ...c.players,
        ...c.tags,
        ...c.campaign_notes,
      ];
      return pool.some((txt) => txt.toLowerCase().includes(q));
    });
  }, [campaigns, statusFilter, searchInput]);

  // 타임라인을 step_order 기준으로 그룹화 (최종 시도 vs 재도전 이전 시도 분리)
  const stepGroups = useMemo<StepGroup[]>(() => {
    const map = new Map<number, TimelineLog[]>();
    for (const log of timelineLogs) {
      if (!map.has(log.step_order)) map.set(log.step_order, []);
      map.get(log.step_order)!.push(log);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a - b)
      .map(([stepOrder, attempts]) => {
        const sorted = [...attempts].sort(
          (a, b) => a.attempt_no - b.attempt_no
        );
        const finalLog =
          sorted.find((a) => a.is_final_attempt) || sorted[sorted.length - 1];
        const otherAttempts = sorted.filter(
          (a) => a.log_id !== finalLog.log_id
        );
        return {
          stepOrder,
          finalLog,
          otherAttempts,
          allAttempts: sorted,
        };
      });
  }, [timelineLogs]);

  const hasAnyRetries = useMemo(
    () => stepGroups.some((g) => g.otherAttempts.length > 0),
    [stepGroups]
  );

  const toggleStepAttempts = (stepOrder: number) => {
    setExpandedSteps((prev) => ({ ...prev, [stepOrder]: !prev[stepOrder] }));
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center font-bold text-gray-500">
        캠페인 기록을 불러오는 중입니다...
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 p-4 sm:p-6 md:p-12 pb-24">
      {/* 반응형 공통 헤더 (gatan-web 통일 디자인) */}
      <header className="max-w-5xl mx-auto mb-6 md:mb-10">
        <div className="relative flex items-center justify-between gap-2">
          {selectedCampaign ? (
            <button
              type="button"
              onClick={() => setSelectedCampaignId(null)}
              className="flex items-center gap-1.5 text-sm md:text-base text-gray-500 hover:text-gray-900 font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 md:w-5 md:h-5 shrink-0" /> 캠페인
              목록
            </button>
          ) : (
            <Link
              href="/"
              className="flex items-center gap-1.5 text-sm md:text-base text-gray-500 hover:text-gray-900 font-bold transition-colors whitespace-nowrap"
            >
              <Home className="w-4 h-4 md:w-5 md:h-5 shrink-0" /> 메인으로
            </Link>
          )}

          {/* PC 전용 중앙 타이틀 */}
          <h1 className="hidden md:flex items-center gap-2 text-3xl font-extrabold text-gray-900 md:absolute md:left-1/2 md:-translate-x-1/2 whitespace-nowrap">
            <Compass className="w-7 h-7 text-rose-500" />
            캠페인 기록
          </h1>

          {/* 현재 접속자 배지 */}
          <div className="bg-white px-3 py-1.5 md:px-4 md:py-2 rounded-xl shadow-sm border border-gray-200 flex items-center gap-1.5 md:gap-2 whitespace-nowrap">
            <UserCheck className="w-3.5 h-3.5 md:w-4 md:h-4 text-indigo-600 shrink-0" />
            <span className="text-xs md:text-sm font-bold text-gray-600">
              현재 접속자 :
            </span>
            {currentUserId && currentUserNickname ? (
              <span className="text-xs md:text-sm font-extrabold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                {currentUserNickname}
              </span>
            ) : (
              <span className="text-xs md:text-sm font-bold text-gray-400">
                미로그인
              </span>
            )}
          </div>
        </div>

        {/* 모바일 전용 분리 타이틀 */}
        <h1 className="md:hidden flex items-center justify-center gap-2 text-2xl sm:text-3xl font-extrabold text-gray-900 text-center mt-5">
          <Compass className="w-6 h-6 text-rose-500" />
          캠페인 기록
        </h1>
      </header>

      <div className="max-w-5xl mx-auto">
        {errorMsg && (
          <div className="mb-6 flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-700 text-sm font-bold px-4 py-3 rounded-2xl">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* =========================================================
         * VIEW 1: 캠페인 목록 화면
         * ========================================================= */}
        {!selectedCampaign ? (
          <div className="space-y-6">
            {/* 상단 요약 + 상태 필터 + 검색 */}
            <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('ALL')}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold border transition-colors cursor-pointer ${
                      statusFilter === 'ALL'
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    전체 ({campaigns.length})
                  </button>
                  {CAMPAIGN_STATUSES.map((st) => {
                    const count = statusCounts[st] || 0;
                    const active = statusFilter === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 rounded-full text-xs font-extrabold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-rose-500 text-white border-rose-500'
                            : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {st} ({count})
                      </button>
                    );
                  })}
                </div>

                {/* 검색창 */}
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="게임명, 캠페인명, 플레이어, 태그..."
                    className="w-full bg-gray-50 border border-gray-200 focus:bg-white focus:border-rose-400 rounded-xl pl-9 pr-8 py-2 text-xs sm:text-sm font-medium text-gray-800 outline-none transition-colors"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* 캠페인 카드 그리드 */}
            {filteredCampaigns.length === 0 ? (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-200 py-20 px-6 text-center space-y-2">
                <Compass className="w-10 h-10 text-gray-300 mx-auto" />
                <p className="text-gray-500 font-bold text-sm sm:text-base">
                  {campaigns.length === 0
                    ? '아직 등록된 레거시 · 캠페인 기록이 없습니다.'
                    : '조건에 일치하는 캠페인이 없습니다.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredCampaigns.map((camp) => {
                  const st =
                    STATUS_STYLE[camp.status] || STATUS_STYLE['진행중'];
                  const stateEntries = Object.entries(camp.campaign_state);

                  return (
                    <article
                      key={camp.id}
                      onClick={() => setSelectedCampaignId(camp.id)}
                      className={`bg-white rounded-2xl shadow-sm border border-gray-200 border-l-4 ${st.border} hover:shadow-md hover:border-gray-300 transition-all p-5 flex flex-col justify-between gap-4 cursor-pointer group`}
                    >
                      <div className="space-y-3">
                        {/* 상단 상태 / 회차 / 난이도 */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${st.badge}`}
                            >
                              <StatusIcon status={camp.status} />
                              {camp.status}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                              {camp.run_number}회차
                            </span>
                            {camp.difficulty && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                                {camp.difficulty}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-bold text-rose-500 opacity-80 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all">
                            기록지 보기 →
                          </span>
                        </div>

                        {/* 게임명 & 캠페인명 */}
                        <div>
                          <div className="text-xs font-bold text-gray-500">
                            {formatGameTitle(camp.game_title)}
                          </div>
                          <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 group-hover:text-rose-600 transition-colors mt-0.5 break-keep">
                            {camp.campaign_name}
                          </h2>
                        </div>

                        {/* 진행 통계 */}
                        <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 text-center border border-slate-100">
                          <div>
                            <div className="text-[11px] font-bold text-gray-400">
                              시나리오
                            </div>
                            <div className="text-sm font-extrabold text-gray-800 mt-0.5">
                              {camp.scenario_count}개
                              {camp.interlude_count > 0 && (
                                <span className="text-[11px] font-bold text-gray-400 ml-0.5">
                                  (+막간 {camp.interlude_count})
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="border-x border-slate-200">
                            <div className="text-[11px] font-bold text-gray-400">
                              누적 시간
                            </div>
                            <div className="text-sm font-extrabold text-gray-800 mt-0.5">
                              {formatDuration(camp.total_play_time_min)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] font-bold text-gray-400">
                              재도전
                            </div>
                            <div className="text-sm font-extrabold text-gray-800 mt-0.5">
                              {camp.retry_count}회
                            </div>
                          </div>
                        </div>

                        {/* 최근 진행 시나리오 */}
                        {camp.last_scenario_name && (
                          <div className="rounded-xl bg-rose-50/60 border border-rose-100 px-3 py-2 text-xs text-gray-700">
                            <span className="font-extrabold text-rose-600 mr-1.5">
                              최근 기록
                            </span>
                            <span className="font-bold text-gray-900">
                              {camp.last_scenario_code
                                ? `${camp.last_scenario_code} · `
                                : ''}
                              {camp.last_scenario_name}
                            </span>
                            {camp.last_attempt_no && camp.last_attempt_no > 1 && (
                              <span className="ml-1 text-[11px] font-bold text-amber-700">
                                ({camp.last_attempt_no}트)
                              </span>
                            )}
                            {camp.last_resolution && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-white border border-rose-200 text-[11px] font-bold text-rose-700">
                                {camp.last_resolution}
                              </span>
                            )}
                          </div>
                        )}

                        {/* 자동 합산 주요 수치 미리보기 */}
                        {stateEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {stateEntries.slice(0, 4).map(([k, v]) => (
                              <span
                                key={k}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-100 text-xs font-bold text-indigo-800"
                              >
                                <span className="text-indigo-500">{k}</span>
                                <span>{formatNumberValue(v)}</span>
                              </span>
                            ))}
                            {stateEntries.length > 4 && (
                              <span className="text-[11px] font-bold text-gray-400 self-center">
                                +{stateEntries.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* 하단 플레이어 · 기간 · 태그 */}
                      <div className="pt-3 border-t border-gray-100 space-y-2 text-xs text-gray-500">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-bold text-gray-700">
                            <Users className="w-3.5 h-3.5 text-gray-400" />
                            {camp.players.length > 0
                              ? camp.players.join(', ')
                              : '참여자 미기록'}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-gray-400">
                            <Calendar className="w-3.5 h-3.5" />
                            {formatDateRange(
                              camp.first_play_date,
                              camp.last_play_date
                            )}
                          </span>
                        </div>

                        {camp.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {camp.tags.map((t) => (
                              <span
                                key={t}
                                className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[11px] font-semibold"
                              >
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* =========================================================
           * VIEW 2: 캠페인 상세 여정 & 시나리오 타임라인 화면
           * ========================================================= */
          <div className="space-y-6">
            {/* 1. 캠페인 개요 헤더 카드 */}
            <section
              className={`bg-white rounded-2xl shadow-sm border border-gray-200 border-t-4 ${
                (STATUS_STYLE[selectedCampaign.status] || STATUS_STYLE['진행중'])
                  .border.replace('border-l-', 'border-t-')
              } p-5 sm:p-7 space-y-5`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold border ${
                        (
                          STATUS_STYLE[selectedCampaign.status] ||
                          STATUS_STYLE['진행중']
                        ).badge
                      }`}
                    >
                      <StatusIcon status={selectedCampaign.status} />
                      {selectedCampaign.status}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                      {selectedCampaign.run_number}회차 여정
                    </span>
                    {selectedCampaign.difficulty && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
                        난이도: {selectedCampaign.difficulty}
                      </span>
                    )}
                  </div>

                  <div className="text-sm font-bold text-gray-500">
                    {selectedCampaign.game_title}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 break-keep">
                    {selectedCampaign.campaign_name}
                  </h2>
                </div>

                {/* 우측 핵심 수치 요약 */}
                <div className="grid grid-cols-2 sm:grid-cols-2 gap-2.5 shrink-0 min-w-[220px]">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    <div className="text-[11px] font-bold text-gray-400 flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5" /> 진행 현황
                    </div>
                    <div className="text-sm font-extrabold text-gray-900 mt-0.5">
                      시나리오 {selectedCampaign.scenario_count}
                      {selectedCampaign.interlude_count > 0 &&
                        ` · 막간 ${selectedCampaign.interlude_count}`}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    <div className="text-[11px] font-bold text-gray-400 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> 총 플레이타임
                    </div>
                    <div className="text-sm font-extrabold text-gray-900 mt-0.5">
                      {formatDuration(selectedCampaign.total_play_time_min)}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    <div className="text-[11px] font-bold text-gray-400 flex items-center gap-1">
                      <RotateCw className="w-3.5 h-3.5" /> 재도전 횟수
                    </div>
                    <div className="text-sm font-extrabold text-gray-900 mt-0.5">
                      {selectedCampaign.retry_count}회
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                    <div className="text-[11px] font-bold text-gray-400 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" /> 플레이 기간
                    </div>
                    <div className="text-xs font-extrabold text-gray-900 mt-1 font-mono">
                      {formatDateRange(
                        selectedCampaign.first_play_date,
                        selectedCampaign.last_play_date
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 참여 플레이어 & 태그 */}
              <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-gray-100 text-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 mr-1">
                    <Users className="w-4 h-4 text-indigo-500" /> 참여 모임원
                  </span>
                  {selectedCampaign.players.length > 0 ? (
                    selectedCampaign.players.map((p) => (
                      <span
                        key={p}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-extrabold"
                      >
                        {p}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-gray-400">미기록</span>
                  )}
                </div>

                {selectedCampaign.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-gray-400" />
                    {selectedCampaign.tags.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-xs font-semibold"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 캠페인 총평 · 규칙 메모 */}
              {selectedCampaign.summary?.trim() && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <div className="text-xs font-extrabold text-slate-600 mb-1.5 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-slate-500" /> 캠페인 총평
                    · 규칙 메모
                  </div>
                  <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap break-words">
                    {selectedCampaign.summary}
                  </p>
                </div>
              )}
            </section>

            {/* 2. 자동 합산 누적 지표 (campaign_state) */}
            {Object.keys(selectedCampaign.campaign_state).length > 0 && (
              <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h3 className="text-base sm:text-lg font-extrabold text-gray-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-indigo-500" /> 캠페인 누적
                    지표
                  </h3>
                  <span className="text-xs font-medium text-gray-400">
                    초기값과 합산 포함 회차의 증감이 자동 집계됩니다
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {Object.entries(selectedCampaign.campaign_state).map(
                    ([statKey, totalVal]) => {
                      const initVal = selectedCampaign.initial_state[statKey];
                      return (
                        <div
                          key={statKey}
                          className="rounded-xl bg-gradient-to-br from-indigo-50/70 to-white border border-indigo-100 p-3.5"
                        >
                          <div className="text-xs font-bold text-indigo-600 truncate">
                            {statKey}
                          </div>
                          <div className="text-2xl font-extrabold text-gray-900 mt-1 font-mono">
                            {formatNumberValue(totalVal)}
                          </div>
                          {initVal !== undefined && initVal !== 0 && (
                            <div className="text-[11px] font-medium text-gray-400 mt-1">
                              초기/보정값: {formatSignedDelta(initVal)}
                            </div>
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              </section>
            )}

            {/* 3. 파티 · 캐릭터 로스터 (party_roster JSONB) */}
            {selectedCampaign.party_roster.length > 0 && (
              <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5 sm:p-6">
                <h3 className="text-base sm:text-lg font-extrabold text-gray-900 mb-4 flex items-center gap-2">
                  <Users className="w-5 h-5 text-rose-500" /> 파티 · 캐릭터 상태
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {selectedCampaign.party_roster.map((entry, idx) => {
                    if (
                      entry &&
                      typeof entry === 'object' &&
                      !Array.isArray(entry)
                    ) {
                      const obj = entry as Record<string, unknown>;
                      const titleKey = [
                        'character',
                        'investigator',
                        'name',
                        '캐릭터',
                        '조사자',
                        '이름',
                      ].find((k) => typeof obj[k] === 'string' && obj[k]);
                      const playerKey = ['player', '플레이어', '담당'].find(
                        (k) => typeof obj[k] === 'string' && obj[k]
                      );
                      const roleKey = ['class', 'role', '직업', '역할'].find(
                        (k) => typeof obj[k] === 'string' && obj[k]
                      );

                      const consumed = new Set(
                        [titleKey, playerKey, roleKey].filter(Boolean)
                      );
                      const restEntries = Object.entries(obj).filter(
                        ([k]) => !consumed.has(k)
                      );

                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-gray-200 bg-slate-50/70 p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-200">
                            <div className="font-extrabold text-gray-900 text-base">
                              {titleKey
                                ? String(obj[titleKey])
                                : `캐릭터 #${idx + 1}`}
                            </div>
                            <div className="flex items-center gap-1.5">
                              {roleKey && (
                                <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold">
                                  {String(obj[roleKey])}
                                </span>
                              )}
                              {playerKey && (
                                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold">
                                  {String(obj[playerKey])}
                                </span>
                              )}
                            </div>
                          </div>

                          {restEntries.length > 0 && (
                            <dl className="space-y-1.5 text-xs">
                              {restEntries.map(([k, v]) => (
                                <div
                                  key={k}
                                  className="grid grid-cols-[96px_1fr] gap-2 items-start"
                                >
                                  <dt className="font-bold text-gray-500 break-words">
                                    {k}
                                  </dt>
                                  <dd className="text-gray-800 font-medium break-words">
                                    {formatRosterValue(v)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-gray-200 bg-slate-50 p-3.5 text-sm font-bold text-gray-800"
                      >
                        {formatRosterValue(entry)}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 4. 캠페인 기록지 누적 플래그 (campaign_notes) */}
            {selectedCampaign.campaign_notes.length > 0 && (
              <section className="bg-amber-50/55 rounded-2xl shadow-sm border border-amber-200/80 p-5 sm:p-6">
                <h3 className="text-base sm:text-lg font-extrabold text-amber-950 mb-3 flex items-center gap-2">
                  <Flag className="w-5 h-5 text-amber-600" /> 캠페인 기록지 누적
                  기록 ({selectedCampaign.campaign_notes.length})
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedCampaign.campaign_notes.map((note, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 bg-white/90 border border-amber-200/70 rounded-xl px-3.5 py-2.5 text-sm font-medium text-gray-800"
                    >
                      <span className="text-amber-500 font-extrabold mt-0.5 shrink-0">
                        •
                      </span>
                      <span className="break-words leading-relaxed">{note}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 5. 기록지 · 세팅 사진 갤러리 (image_urls) */}
            {selectedCampaign.image_urls.length > 0 && (
              <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5 sm:p-6">
                <h3 className="text-base sm:text-lg font-extrabold text-gray-900 mb-4 flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-emerald-600" /> 기록지 ·
                  세팅 사진 ({selectedCampaign.image_urls.length})
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {selectedCampaign.image_urls.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className="aspect-[4/3] rounded-xl overflow-hidden border border-gray-200 bg-gray-100 hover:ring-2 hover:ring-rose-400 transition-all cursor-pointer group"
                    >
                      <img
                        src={url}
                        alt={`${selectedCampaign.campaign_name} 사진 ${idx + 1}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* 6. 시나리오 · 막간 타임라인 */}
            <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
                <div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-gray-900 flex items-center gap-2">
                    <ScrollText className="w-5 h-5 text-rose-500" /> 여정
                    타임라인
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    총 {stepGroups.length}개 단계 · 전체 기록{' '}
                    {timelineLogs.length}건
                  </p>
                </div>

                {hasAnyRetries && (
                  <button
                    type="button"
                    onClick={() => setShowAllAttempts((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer ${
                      showAllAttempts
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    {showAllAttempts
                      ? '이전 재도전 기록 접기'
                      : '모든 재도전 시도 펼치기'}
                  </button>
                )}
              </div>

              {isTimelineLoading ? (
                <div className="py-16 text-center text-sm font-bold text-gray-400">
                  시나리오 기록을 불러오는 중입니다...
                </div>
              ) : stepGroups.length === 0 ? (
                <div className="py-16 text-center text-sm font-bold text-gray-400">
                  아직 등록된 시나리오 · 막간 기록이 없습니다.
                </div>
              ) : (
                <div className="relative pl-5 sm:pl-7 space-y-6 before:content-[''] before:absolute before:left-2 sm:before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-gray-200">
                  {stepGroups.map((group) => {
                    const isExpanded =
                      showAllAttempts || Boolean(expandedSteps[group.stepOrder]);
                    const hasRetries = group.otherAttempts.length > 0;

                    return (
                      <div key={group.stepOrder} className="relative space-y-3">
                        {/* 타임라인 노드 점 */}
                        <span className="absolute -left-[22px] sm:-left-[27px] top-5 w-4 h-4 rounded-full bg-rose-500 border-4 border-white shadow-sm ring-1 ring-rose-200" />

                        {/* 최종 확정 회차 카드 */}
                        <TimelineLogCard
                          log={group.finalLog}
                          isPrimary={true}
                          retryToggle={
                            hasRetries ? (
                              <button
                                type="button"
                                onClick={() =>
                                  toggleStepAttempts(group.stepOrder)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-extrabold transition-colors cursor-pointer"
                              >
                                <RotateCw className="w-3 h-3" />
                                이전 시도 {group.otherAttempts.length}건
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            ) : null
                          }
                        />

                        {/* 재도전 이전 시도 목록 (접기/펼치기) */}
                        {hasRetries && isExpanded && (
                          <div className="pl-3 sm:pl-5 border-l-2 border-dashed border-amber-300 space-y-3">
                            {group.otherAttempts.map((attempt) => (
                              <TimelineLogCard
                                key={attempt.log_id}
                                log={attempt}
                                isPrimary={false}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* 사진 확대 라이트박스 모달 */}
      {lightboxIndex !== null &&
        selectedCampaign &&
        selectedCampaign.image_urls[lightboxIndex] && (
          <div
            onClick={() => setLightboxIndex(null)}
            className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="닫기"
            >
              <X className="w-6 h-6" />
            </button>

            {selectedCampaign.image_urls.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const total = selectedCampaign.image_urls.length;
                    setLightboxIndex((lightboxIndex - 1 + total) % total);
                  }}
                  className="absolute left-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  aria-label="이전 사진"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const total = selectedCampaign.image_urls.length;
                    setLightboxIndex((lightboxIndex + 1) % total);
                  }}
                  className="absolute right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  aria-label="다음 사진"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}

            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-4xl max-h-[88vh] flex flex-col items-center gap-3"
            >
              <img
                src={selectedCampaign.image_urls[lightboxIndex]}
                alt={`기록지 사진 ${lightboxIndex + 1}`}
                className="max-w-full max-h-[80vh] rounded-xl object-contain shadow-2xl"
              />
              <span className="text-xs font-mono font-bold text-white/80">
                {lightboxIndex + 1} / {selectedCampaign.image_urls.length}
              </span>
            </div>
          </div>
        )}
    </main>
  );
}

/* =========================================================
 * 개별 타임라인 로그 카드 (시나리오 / 막간 / 재도전)
 * ========================================================= */
function TimelineLogCard({
  log,
  isPrimary,
  retryToggle,
}: {
  log: TimelineLog;
  isPrimary: boolean;
  retryToggle?: React.ReactNode;
}) {
  const entryBadge =
    ENTRY_TYPE_STYLE[log.entry_type] || ENTRY_TYPE_STYLE['기타'];
  const outcomeBadge = log.outcome
    ? OUTCOME_STYLE[log.outcome] || OUTCOME_STYLE['기타']
    : '';
  const deltaEntries = Object.entries(log.state_changes);

  return (
    <article
      className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 ${
        isPrimary
          ? 'bg-slate-50/60 border-gray-200'
          : 'bg-amber-50/40 border-amber-200/80'
      }`}
    >
      {/* 상단 메타 헤더 */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs font-extrabold text-gray-400">
              #{log.step_order}
            </span>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${entryBadge}`}
            >
              {log.entry_type}
            </span>
            {log.scenario_code && (
              <span className="px-2 py-0.5 rounded-md bg-white border border-gray-200 text-gray-700 text-[11px] font-bold">
                {log.scenario_code}
              </span>
            )}
            {log.total_attempts_for_step > 1 && (
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${
                  log.is_final_attempt
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-100 text-amber-800 border-amber-300'
                }`}
              >
                {log.attempt_no}트{log.is_final_attempt ? ' · 최종 확정' : ''}
              </span>
            )}
            {log.outcome && (
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${outcomeBadge}`}
              >
                {log.outcome}
              </span>
            )}
            {log.resolution && (
              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white text-[11px] font-bold">
                {log.resolution}
              </span>
            )}
          </div>

          <h4 className="text-base sm:text-lg font-extrabold text-gray-900 break-keep">
            {log.scenario_name}
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {retryToggle}
        </div>
      </div>

      {/* 연결된 플레이로그 메타 (일자 · 인원 · 시간 · 그룹) */}
      {(log.play_date || log.party_size || log.play_time_min) && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 font-medium">
          {log.play_date && (
            <span className="inline-flex items-center gap-1 font-mono">
              <Calendar className="w-3.5 h-3.5 text-gray-400" />
              {log.play_date}
            </span>
          )}
          {log.party_size && (
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-gray-400" />
              {log.party_size}명
            </span>
          )}
          {log.play_time_min !== null && log.play_time_min > 0 && (
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-gray-400" />
              {formatDuration(log.play_time_min)}
            </span>
          )}
          {log.play_group && (
            <span className="px-2 py-0.5 rounded bg-white border border-gray-200 text-[11px] font-bold text-gray-600">
              {PLAY_GROUP_LABEL[log.play_group] || log.play_group}
            </span>
          )}
        </div>
      )}

      {/* 재도전 사유 */}
      {log.retry_reason?.trim() && (
        <div className="rounded-xl bg-amber-100/70 border border-amber-200 px-3.5 py-2 text-xs font-bold text-amber-900 flex items-start gap-1.5">
          <RotateCw className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>재도전 사유: {log.retry_reason}</span>
        </div>
      )}

      {/* 기록지 원문 내용 */}
      <div className="bg-white rounded-xl border border-gray-200/80 p-3.5 sm:p-4">
        <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap break-words">
          {log.content}
        </p>
      </div>

      {/* 이번 회차에 기록지에 추가된 사건 · 선택지 */}
      {log.recorded_facts.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-extrabold text-gray-500">
            이번 회차 기록된 사건 · 선택지
          </div>
          <ul className="space-y-1">
            {log.recorded_facts.map((fact, idx) => (
              <li
                key={idx}
                className="flex items-start gap-1.5 text-xs font-semibold text-gray-700"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                <span className="break-words">{fact}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 수치 증감 (state_changes) */}
      {deltaEntries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {deltaEntries.map(([k, v]) => {
            const colorCls = !log.include_in_state_sum
              ? 'bg-gray-100 text-gray-500 border-gray-200 line-through'
              : v > 0
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : v < 0
              ? 'bg-rose-50 text-rose-700 border-rose-200'
              : 'bg-slate-100 text-slate-600 border-slate-200';
            return (
              <span
                key={k}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-xs font-extrabold ${colorCls}`}
              >
                <span>{k}</span>
                <span className="font-mono">{formatSignedDelta(v)}</span>
              </span>
            );
          })}
          {!log.include_in_state_sum && (
            <span className="text-[11px] font-bold text-gray-400 ml-1">
              (누적 합산 제외)
            </span>
          )}
        </div>
      )}

      {/* 플레이 감상 · 다음 회차 준비 메모 */}
      {log.memo?.trim() && (
        <div className="rounded-xl bg-indigo-50/55 border border-indigo-100 px-3.5 py-2.5 text-xs text-indigo-950 flex items-start gap-2">
          <StickyNote className="w-3.5 h-3.5 text-indigo-500 mt-0.5 shrink-0" />
          <p className="whitespace-pre-wrap break-words leading-relaxed">
            {log.memo}
          </p>
        </div>
      )}
    </article>
  );
}