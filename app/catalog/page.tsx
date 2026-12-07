'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Home, Search, FileText, BookOpen, Paperclip, X, Heart } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
);

// --- 타입 정의 ---
type Boardgame = {
  id: string;
  title: string;
  game_type: string[];
  best_player: number[];
  min_play_time_min: number;
  max_play_time_min: number;
  weight: number;
  is_expansion: boolean;
};

type CollectionGame = {
  id: string;
  boardgame_id: string;
  catalog_tags: string[];
  boardgame: Boardgame;
  last_play_date: string | null;
};

export default function CatalogPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  
  const [allGames, setAllGames] = useState<CollectionGame[]>([]);
  const [filteredGames, setFilteredGames] = useState<CollectionGame[]>([]);
  
  const [availableRulebooks, setAvailableRulebooks] = useState<Set<string>>(new Set());
  const [availableSummaries, setAvailableSummaries] = useState<Set<string>>(new Set());
  const [availableAppendices, setAvailableAppendices] = useState<Set<string>>(new Set());
  
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [sortOption, setSortOption] = useState('genre');

  // 1. 데이터 로드
  useEffect(() => {
    const fetchCatalogData = async () => {
      try {
        const savedUserId = localStorage.getItem('gatan_current_user');
        if (savedUserId) setCurrentUserId(savedUserId);

        // collect_type이 'COLLECT'이고 catalog_tags가 NULL이 아닌 항목 조회
        const { data: collectionData, error: collectionError } = await supabase
          .from('boardgame_collection')
          .select(`
            id, 
            boardgame_id, 
            catalog_tags,
            boardgame (
              id, title, game_type, best_player, weight, min_play_time_min, max_play_time_min, is_expansion
            )
          `)
          .eq('collect_type', 'COLLECT')
          .not('catalog_tags', 'is', null);

        if (collectionError) console.error("❌ 카탈로그 조인 에러:", collectionError);

        if (!collectionData) {
          setIsLoading(false);
          return;
        }

        // catalog_tags가 빈 배열({})인 경우 제외
        const validCollections = collectionData.filter((c: any) => {
          const validTags = Array.isArray(c.catalog_tags)
            ? c.catalog_tags.filter((tag: string) => tag && tag.trim() !== '')
            : [];
          const bg = Array.isArray(c.boardgame) ? c.boardgame[0] : c.boardgame;
          return validTags.length > 0 && Boolean(bg);
        });

        const { data: playlogData } = await supabase
          .from('boardgame_playlog')
          .select('boardgame_id, play_date');

        const playDateMap: Record<string, string> = {};
        if (playlogData) {
          playlogData.forEach(log => {
            const currentMax = playDateMap[log.boardgame_id];
            if (!currentMax || new Date(log.play_date) > new Date(currentMax)) {
              playDateMap[log.boardgame_id] = log.play_date;
            }
          });
        }

        // 스토리지 폴더별 파일 목록 병렬 조회 (룰북, 룰정리, 부록)
        const [
          { data: officialFiles },
          { data: summaryFiles },
          { data: appendixFiles },
        ] = await Promise.all([
          supabase.storage.from('gatan-web-storage').list('rule_official', { limit: 1000 }),
          supabase.storage.from('gatan-web-storage').list('rule_summary', { limit: 1000 }),
          supabase.storage.from('gatan-web-storage').list('appendix', { limit: 1000 }),
        ]);
        
        const offSet = new Set(officialFiles?.map(f => f.name.split('.')[0]) || []);
        const sumSet = new Set(summaryFiles?.map(f => f.name.split('.')[0]) || []);
        const appSet = new Set(appendixFiles?.map(f => f.name.split('.')[0]) || []);
        setAvailableRulebooks(offSet);
        setAvailableSummaries(sumSet);
        setAvailableAppendices(appSet);

        const combined: CollectionGame[] = validCollections.map((c: any) => ({
          id: c.id,
          boardgame_id: c.boardgame_id,
          catalog_tags: c.catalog_tags.filter((tag: string) => tag && tag.trim() !== ''),
          boardgame: Array.isArray(c.boardgame) ? c.boardgame[0] : c.boardgame,
          last_play_date: playDateMap[c.boardgame_id] || null,
        }));

        setAllGames(combined);
      } catch (err) {
        console.error("❌ 데이터 로드 에러:", err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchCatalogData();
  }, []);

  // 2. 검색, 태그 필터링, 정렬 적용
  useEffect(() => {
    let result = [...allGames];

    if (selectedTag) {
      result = result.filter(g => g.catalog_tags?.includes(selectedTag));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(g => 
        g.boardgame.title.toLowerCase().includes(q) || 
        g.catalog_tags?.some(tag => tag.toLowerCase().includes(q))
      );
    }

    // 플레이 날짜 정렬 시 NULL 데이터 일시적 제외
    if (sortOption === 'recent' || sortOption === 'oldest') {
      result = result.filter(g => g.last_play_date !== null);
    }

    // 2차 정렬 기준(이름순) 반영
    result.sort((a, b) => {
      const titleA = a.boardgame.title;
      const titleB = b.boardgame.title;

      if (sortOption === 'genre') {
        const genreA = a.boardgame.game_type?.[0] || '';
        const genreB = b.boardgame.game_type?.[0] || '';
        if (genreA === genreB) return titleA.localeCompare(titleB);
        return genreA.localeCompare(genreB);
      } 
      else if (sortOption === 'best_player') {
        const bpA = a.boardgame.best_player?.[0] || 999;
        const bpB = b.boardgame.best_player?.[0] || 999;
        if (bpA === bpB) return titleA.localeCompare(titleB);
        return bpA - bpB;
      }
      else if (sortOption === 'recent') {
        return new Date(b.last_play_date!).getTime() - new Date(a.last_play_date!).getTime();
      }
      else if (sortOption === 'oldest') {
        return new Date(a.last_play_date!).getTime() - new Date(b.last_play_date!).getTime();
      }
      return 0;
    });

    setFilteredGames(result);
  }, [allGames, searchQuery, selectedTag, sortOption]);

  const handleAddWish = async (boardgameId: string, title: string) => {
    if (!currentUserId) {
      alert("로그인이 필요합니다.");
      return;
    }
    const { error } = await supabase
      .from('gatan_plan_wishlist')
      .insert({ boardgame_id: boardgameId, account_id: currentUserId });

    if (error) {
      if (error.code === '23505') {
        alert(`'${title}' 은(는) 이미 위시리스트에 담겨 있습니다!`);
      } else {
        alert("오류가 발생했습니다.");
      }
    } else {
      alert(`'${title}' 이(가) 위시리스트에 추가되었습니다!`);
    }
  };

  const formatTitle = (title: string) => title.replace(/\s*\(.*?\)/g, '').trim();

  /*
  const getStorageUrl = (folder: string, id: string, ext: string = 'webp') => {
    return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/gatan-web-storage/${folder}/${id}.${ext}`;
  };
  */

  const getStorageUrl = (folder: string, id: string, ext: string = 'webp') => {
    return `/files/${folder}/${id}.${ext}`;
  };

  if (isLoading) return <div className="min-h-screen flex items-center justify-center font-bold text-gray-500">카탈로그를 불러오는 중입니다...</div>;

  return (
    <main className="min-h-screen bg-[#f8f9fa] p-6 md:p-12 pb-24">
      {/* 반응형 헤더: 모바일에서는 상단 '메인으로' + 하단 중앙 타이틀 분리, PC에서는 1줄 중앙 정렬 유지 */}
      <header className="max-w-6xl mx-auto mb-6 md:mb-8">
        <div className="relative flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-1.5 text-sm md:text-base text-gray-500 hover:text-gray-900 font-bold transition-colors whitespace-nowrap"
          >
            <Home className="w-4 h-4 md:w-5 md:h-5 shrink-0" /> 메인으로
          </Link>

          {/* PC 전용 중앙 타이틀 */}
          <h1 className="hidden md:block text-3xl font-extrabold text-gray-900 tracking-tight md:absolute md:left-1/2 md:-translate-x-1/2 whitespace-nowrap">
            보드게임 카탈로그
          </h1>

          {/* PC 우측 밸런스용 여백 */}
          <div className="hidden md:block w-20" />
        </div>

        {/* 모바일 전용 분리 타이틀 */}
        <h1 className="md:hidden text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight text-center mt-4">
          보드게임 카탈로그
        </h1>
      </header>

      <div className="max-w-6xl mx-auto space-y-6">
        <div className="bg-[#1c2331] rounded-2xl p-2 flex flex-col md:flex-row gap-2 shadow-lg">
          <select 
            className="bg-[#2a3447] text-white px-4 py-3 rounded-xl font-bold outline-none cursor-pointer border border-transparent focus:border-indigo-400"
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value)}
          >
            <option value="genre">장르순</option>
            <option value="best_player">베스트 인원순</option>
            <option value="recent">최근 플레이순</option>
            <option value="oldest">오래된 플레이순</option>
          </select>

          <div className="flex-1 flex bg-white rounded-xl overflow-hidden focus-within:ring-2 ring-indigo-500 transition-shadow relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input 
              type="text"
              placeholder="게임 이름이나 태그를 입력하세요"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full py-3 pl-12 pr-4 font-medium text-gray-800 outline-none"
            />
          </div>

          <button className="bg-[#00c885] hover:bg-[#00a86f] text-white font-bold px-8 py-3 rounded-xl transition-colors">
            검색
          </button>
        </div>

        {/* 필터 상태 및 현재 조회된 게임 건수 표시 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {selectedTag && (
              <div className="flex items-center gap-2 bg-indigo-100 text-indigo-800 px-4 py-1.5 rounded-lg w-max font-bold text-sm">
                <span>태그 필터: #{selectedTag}</span>
                <button
                  onClick={() => setSelectedTag('')}
                  className="p-1 hover:bg-indigo-200 rounded-full"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="ml-auto text-sm md:text-base font-bold text-gray-600 pr-1">
            {filteredGames.length !== allGames.length ? (
              <>
                조회 결과{' '}
                <span className="text-indigo-600 font-extrabold">
                  {filteredGames.length}
                </span>
                개{' '}
                <span className="text-xs text-gray-400 font-medium">
                  (전체 {allGames.length}개)
                </span>
              </>
            ) : (
              <>
                총{' '}
                <span className="text-indigo-600 font-extrabold">
                  {filteredGames.length}
                </span>
                개의 게임
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredGames.map((item) => {
            const game = item.boardgame;
            const mainGenre = game.game_type?.[0];
            const bestPlayerList = game.best_player || [];
            
            let bestPlayerText = '';
            if (bestPlayerList.length > 0) {
              const min = bestPlayerList[0];
              const max = bestPlayerList[bestPlayerList.length - 1];
              bestPlayerText = min === max ? `${min}인` : `${min}-${max}인`;
            }

            const minTime = game.min_play_time_min;
            const maxTime = game.max_play_time_min;
            let playTimeText = '?';
            if (minTime && maxTime) {
              playTimeText = minTime === maxTime ? `${minTime}` : `${minTime}-${maxTime}`;
            } else if (minTime || maxTime) {
              playTimeText = `${minTime || maxTime}`;
            }

            return (
              <div key={item.id} className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden flex flex-col transition-all hover:shadow-md hover:border-indigo-200 group">
                
                <div className="flex justify-between items-center p-4 pb-2">
                  <div className="flex gap-1.5">
                    {mainGenre && (
                      <span className="bg-[#ff7a00] text-white text-[11px] font-bold px-2 py-1 rounded">
                        {mainGenre}
                      </span>
                    )}
                    {game.is_expansion && (
                      <span className="bg-[#475569] text-white text-[11px] font-bold px-2 py-1 rounded">
                        확장
                      </span>
                    )}
                  </div>
                  <button 
                    onClick={() => handleAddWish(game.id, formatTitle(game.title))}
                    className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 border border-indigo-200 hover:bg-indigo-50 px-2 py-1 rounded transition-colors"
                  >
                    <Heart className="w-3 h-3" /> Play Wish
                  </button>
                </div>

                {/* 모든 게임 카드의 이미지 세로 높이를 h-52(208px)로 통일 */}
                <div className="relative w-full h-52 bg-slate-50/80 border-y border-gray-100 flex items-center justify-center p-4">
                  <img 
                    src={getStorageUrl('images', game.id, 'webp')} 
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (!target.src.endsWith('.png')) {
                        target.src = getStorageUrl('images', game.id, 'png');
                      }
                    }}
                    alt={game.title}
                    className="object-contain max-w-full max-h-full drop-shadow-md group-hover:scale-105 transition-transform duration-300"
                  />
                </div>

                <div className="p-5 flex flex-col flex-1 text-center">
                  <h3 className="text-lg font-extrabold text-gray-900 mb-1 leading-snug">
                    {formatTitle(game.title)}
                  </h3>
                  
                  {bestPlayerText && (
                    <div className="text-sm font-bold text-gray-400 mb-3">
                      추천 {bestPlayerText}
                    </div>
                  )}
                  
                  {/* 추천 인원 바로 아래에 일정한 간격으로 태그 배치 */}
                  <div className="flex flex-wrap justify-center gap-1.5 mb-4 mt-1">
                    {item.catalog_tags?.map(tag => (
                      <button 
                        key={tag}
                        onClick={() => setSelectedTag(tag)}
                        className="text-[11px] font-bold text-[#00c885] bg-[#e6f9f2] px-2 py-1 rounded hover:bg-[#00c885] hover:text-white transition-colors"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>

                  {/* 하단 시간/웨이트 바를 카드 바닥으로 정렬 */}
                  <div className="mt-auto flex justify-between items-center text-xs font-bold text-gray-500 pt-3 border-t border-gray-100">
                    <span>시간: {playTimeText}분</span>
                    <span>웨이트: {game.weight}</span>
                  </div>
                </div>

                {/* 하단 3버튼: 룰북 / 룰정리 / 부록 */}
                <div className="grid grid-cols-3 bg-[#1e293b] text-white">
                  <button 
                    disabled={!availableRulebooks.has(game.id)}
                    onClick={() => window.open(getStorageUrl('rule_official', game.id, 'pdf'))}
                    className="flex items-center justify-center gap-1.5 py-3 text-[11px] font-bold border-r border-gray-600 disabled:opacity-30 hover:bg-slate-700 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" /> 룰북
                  </button>
                  <button 
                    disabled={!availableSummaries.has(game.id)}
                    onClick={() => window.open(getStorageUrl('rule_summary', game.id, 'pdf'))}
                    className="flex items-center justify-center gap-1.5 py-3 text-[11px] font-bold border-r border-gray-600 disabled:opacity-30 hover:bg-slate-700 transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5" /> 룰정리
                  </button>
                  <button 
                    disabled={!availableAppendices.has(game.id)}
                    onClick={() => window.open(getStorageUrl('appendix', game.id, 'pdf'))}
                    className="flex items-center justify-center gap-1.5 py-3 text-[11px] font-bold disabled:opacity-30 hover:bg-slate-700 transition-colors"
                  >
                    <Paperclip className="w-3.5 h-3.5" /> 부록
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {filteredGames.length === 0 && !isLoading && (
          <div className="text-center py-20 text-gray-400 font-bold text-lg">
            조건에 맞는 게임이 없습니다.
          </div>
        )}
      </div>
    </main>
  );
}