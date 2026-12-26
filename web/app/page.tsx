'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AskTab } from '@/components/AskTab';
import { AuthModal } from '@/components/AuthModal';
import { ChatTab } from '@/components/ChatTab';
import { LiveFeedTab } from '@/components/LiveFeedTab';
import { PredictTab } from '@/components/PredictTab';
import { ScoreboardHeader } from '@/components/ScoreboardHeader';
import { ScorecardTab } from '@/components/ScorecardTab';
import { useMatchSocket } from '@/hooks/useMatchSocket';
import {
  fetchChatMessages,
  fetchLeaderboard,
  fetchMatches,
  fetchMe,
  fetchMyPredictions,
  fetchScorecard,
  simulateMatch,
} from '@/lib/api';
import type {
  AuthUser,
  BallEvent,
  ChatItem,
  InningsSummary,
  LeaderboardEntry,
  MatchInfo,
  MatchScorecard,
  PredictionItem,
} from '@/lib/types';

type TabKey = 'feed' | 'scorecard' | 'predict' | 'chat' | 'ask';

const TABS: { key: TabKey; label: string; shortLabel: string }[] = [
  { key: 'feed', label: 'Live Feed', shortLabel: 'Live' },
  { key: 'scorecard', label: 'Scorecard & XI', shortLabel: 'Score' },
  { key: 'predict', label: 'Predict & Board', shortLabel: 'Predict' },
  { key: 'chat', label: 'Fan Chat', shortLabel: 'Chat' },
  { key: 'ask', label: 'Ask AI', shortLabel: 'Ask AI' },
];

const MATCH_ID = 'demo';
const TOKEN_KEY = 'krikbuzz_token';
const OFFLINE_CACHE_KEY = 'krikbuzz_offline_snapshot';
const WICKET_ALERTS_KEY = 'krikbuzz_wicket_alerts';

interface OfflineSnapshot {
  match: MatchInfo | null;
  scorecard: MatchScorecard | null;
  balls: BallEvent[];
  savedAt: string;
}

const emptySubscribe = () => () => {};

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

export default function MatchCentrePage() {
  const [activeTab, setActiveTab] = useState<TabKey>('feed');
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionItem[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    () => navigator.onLine,
    () => true
  );
  const notificationsSupported = useSyncExternalStore(
    emptySubscribe,
    () => 'Notification' in window,
    () => false
  );
  const [offlineCachedAt, setOfflineCachedAt] = useState<string | null>(null);
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);
  const [wicketBanner, setWicketBanner] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const scorecardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleScorecardRefresh = useCallback(() => {
    if (scorecardTimerRef.current) clearTimeout(scorecardTimerRef.current);
    scorecardTimerRef.current = setTimeout(() => {
      fetchScorecard(MATCH_ID)
        .then((res) => setScorecard(res.scorecard))
        .catch(() => undefined);
    }, 150);
  }, []);

  const refreshLeaderboardAndPredictions = useCallback(
    async (activeToken: string | null) => {
      try {
        const lb = await fetchLeaderboard(MATCH_ID);
        setLeaderboard(lb.leaderboard);
      } catch {
        // Non-fatal
      }

      if (activeToken) {
        try {
          const mine = await fetchMyPredictions(MATCH_ID, activeToken);
          setMyPredictions(mine.predictions);
        } catch {
          // Non-fatal
        }
      } else {
        setMyPredictions([]);
      }
    },
    []
  );

  const loadInitialData = useCallback(async () => {
    setLoadingInitial(true);
    setFeedError(null);
    try {
      const [matchRes, scorecardRes, chatRes, lbRes] = await Promise.all([
        fetchMatches(),
        fetchScorecard(MATCH_ID),
        fetchChatMessages(MATCH_ID),
        fetchLeaderboard(MATCH_ID),
      ]);
      const demo = matchRes.matches.find((m) => m._id === MATCH_ID) ?? matchRes.matches[0] ?? null;
      setMatch(demo);
      setScorecard(scorecardRes.scorecard);
      setChatMessages(chatRes.messages);
      setLeaderboard(lbRes.leaderboard);
      setOfflineCachedAt(null);
    } catch {
      const cachedRaw =
        typeof window !== 'undefined' ? localStorage.getItem(OFFLINE_CACHE_KEY) : null;
      if (cachedRaw) {
        try {
          const cached = JSON.parse(cachedRaw) as OfflineSnapshot;
          if (cached.match) setMatch(cached.match);
          if (cached.scorecard) setScorecard(cached.scorecard);
          if (Array.isArray(cached.balls)) setBalls(cached.balls);
          setOfflineCachedAt(cached.savedAt);
          return;
        } catch {
          // Fall through to error message
        }
      }
      setFeedError('Could not connect to Krikbuzz server. Make sure the backend is running.');
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    const handleOnline = () => {
      void loadInitialData();
    };
    window.addEventListener('online', handleOnline);

    const bootTimer = setTimeout(() => {
      const pref = localStorage.getItem(WICKET_ALERTS_KEY) === 'true';
      if (pref && 'Notification' in window && Notification.permission === 'granted') {
        setWicketAlertsEnabled(true);
      }
      void loadInitialData();
      const saved = localStorage.getItem(TOKEN_KEY);
      if (saved) {
        setToken(saved);
        fetchMe(saved)
          .then((res) => {
            setUser(res.user);
            refreshLeaderboardAndPredictions(saved);
          })
          .catch(() => {
            localStorage.removeItem(TOKEN_KEY);
            setToken(null);
            setUser(null);
          });
      }
    }, 0);

    return () => {
      clearTimeout(bootTimer);
      window.removeEventListener('online', handleOnline);
    };
  }, [loadInitialData, refreshLeaderboardAndPredictions]);

  useEffect(() => {
    if (typeof window === 'undefined' || !match) return;
    const snapshot: OfflineSnapshot = {
      match,
      scorecard,
      balls: balls.slice(0, 30),
      savedAt: new Date().toLocaleTimeString(),
    };
    try {
      localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  }, [match, scorecard, balls]);

  const notifyWicket = useCallback(
    async (ball: BallEvent) => {
      const ageMs = Date.now() - new Date(ball.createdAt).getTime();
      // Only fire notifications for live wickets, not historical replay on load
      if (ageMs > 20000) return;

      const title = `WICKET! ${ball.batter} OUT`;
      const body = `${ball.bowler} strikes (${ball.wicketType ?? 'out'}) · ${ball.scorecard.battingTeam} ${ball.scorecard.runs}/${ball.scorecard.wickets} (${ball.scorecard.overs} ov)`;

      setWicketBanner(`${title} — ${body}`);
      setTimeout(() => setWicketBanner(null), 4500);

      if (!wicketAlertsEnabled || typeof window === 'undefined' || !('Notification' in window)) {
        return;
      }
      if (Notification.permission !== 'granted') return;

      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification(title, {
            body,
            icon: '/icon.svg',
            tag: `wicket-${ball.seq}`,
          });
          return;
        }
      } catch {
        // Fallback to window Notification
      }
      new Notification(title, { body, icon: '/icon.svg', tag: `wicket-${ball.seq}` });
    },
    [wicketAlertsEnabled]
  );

  const handleBall = useCallback(
    (ball: BallEvent) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [ball, ...prev].slice(0, 120);
      });

      if (ball.isWicket) {
        void notifyWicket(ball);
      }
      scheduleScorecardRefresh();

      setMatch((prev) => {
        if (!prev) return prev;
        const cycleChanged = prev.cycle !== ball.cycle;
        if (cycleChanged) {
          refreshLeaderboardAndPredictions(token);
        }
        return {
          ...prev,
          cycle: ball.cycle,
          lastSeq: Math.max(prev.lastSeq, ball.seq),
          currentInnings: ball.scorecard.innings,
          battingTeamIndex: ball.scorecard.innings === 1 ? 0 : 1,
          status: ball.scorecard.status as MatchInfo['status'],
          inningsSummaries: cycleChanged ? [] : prev.inningsSummaries,
          target: ball.scorecard.target,
          resultText: ball.scorecard.resultText,
          currentScore: {
            runs: ball.scorecard.runs,
            wickets: ball.scorecard.wickets,
            legalBalls: ball.scorecard.legalBalls,
            overs: ball.scorecard.overs,
            runRate: ball.scorecard.runRate,
          },
        };
      });
    },
    [notifyWicket, refreshLeaderboardAndPredictions, scheduleScorecardRefresh, token]
  );

  const handleCommentaryUpdate = useCallback((seq: number, commentary: string) => {
    setBalls((prev) =>
      prev.map((b) => (b.seq === seq ? { ...b, commentary } : b))
    );
  }, []);

  const handleChatMessage = useCallback((msg: ChatItem) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m._id === msg._id)) return prev;
      return [...prev, msg].slice(-100);
    });
  }, []);

  const handlePredictionScored = useCallback(() => {
    refreshLeaderboardAndPredictions(token);
  }, [refreshLeaderboardAndPredictions, token]);

  const handleInningsSummary = useCallback((summary: InningsSummary) => {
    setMatch((prev) => {
      if (!prev) return prev;
      const existing = prev.inningsSummaries ?? [];
      if (existing.some((s) => s.innings === summary.innings)) return prev;
      return { ...prev, inningsSummaries: [...existing, summary] };
    });
  }, []);

  const { status: connectionStatus } = useMatchSocket({
    matchId: MATCH_ID,
    initialSince: 0,
    onBall: handleBall,
    onCommentaryUpdate: handleCommentaryUpdate,
    onChatMessage: handleChatMessage,
    onPredictionScored: handlePredictionScored,
    onInningsSummary: handleInningsSummary,
  });

  function handleAuthSuccess(newToken: string, newUser: AuthUser) {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
    refreshLeaderboardAndPredictions(newToken);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setMyPredictions([]);
  }

  async function handleSimulateStep() {
    if (!token) return;
    setSimulating(true);
    try {
      await simulateMatch(MATCH_ID, token, { action: 'step' });
    } finally {
      setSimulating(false);
    }
  }

  async function handleTogglePause() {
    if (!token || !match) return;
    const action = match.paused ? 'resume' : 'pause';
    const res = await simulateMatch(MATCH_ID, token, { action });
    setMatch(res.match);
  }

  async function handleToggleWicketAlerts() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (wicketAlertsEnabled) {
      localStorage.setItem(WICKET_ALERTS_KEY, 'false');
      setWicketAlertsEnabled(false);
      return;
    }

    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (perm === 'granted') {
      localStorage.setItem(WICKET_ALERTS_KEY, 'true');
      setWicketAlertsEnabled(true);
    }
  }

  const latestBall = balls[0] ?? null;

  return (
    <div className="min-h-dvh flex flex-col pb-16 sm:pb-8 overflow-x-hidden">
      <ScoreboardHeader
        match={match}
        scorecard={scorecard}
        latestBall={latestBall}
        recentBalls={balls}
        connectionStatus={connectionStatus}
        isOnline={isOnline}
        wicketAlertsEnabled={wicketAlertsEnabled}
        notificationsSupported={notificationsSupported}
        onToggleWicketAlerts={handleToggleWicketAlerts}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onSimulateStep={handleSimulateStep}
        onTogglePause={handleTogglePause}
        simulating={simulating}
      />

      {(!isOnline || offlineCachedAt) && (
        <div
          role="status"
          className="bg-amber-100 border-b border-amber-300 text-amber-900 text-xs font-medium text-center px-4 py-1.5"
        >
          Offline PWA mode — showing cached scorecard
          {offlineCachedAt ? ` (saved at ${offlineCachedAt})` : ''}.
        </div>
      )}

      {wicketBanner && (
        <div
          role="alert"
          className="bg-rose-600 text-white text-xs sm:text-sm font-bold text-center px-4 py-2 shadow-md"
        >
          {wicketBanner}
        </div>
      )}

      {/* Desktop / Tablet Tab Bar */}
      <nav
        aria-label="Match sections"
        className="hidden sm:block bg-white border-b border-slate-200 sticky top-[124px] z-20"
      >
        <div className="max-w-3xl mx-auto px-4 flex gap-1" role="tablist">
          {TABS.map((t) => {
            const selected = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(t.key)}
                className={`px-4 py-3 text-sm font-bold border-b-2 transition ${
                  selected
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-4 py-3 sm:py-4">
        <div role="tabpanel" aria-label={TABS.find((t) => t.key === activeTab)?.label}>
          {activeTab === 'feed' && (
            <LiveFeedTab
              balls={balls}
              inningsSummaries={match?.inningsSummaries ?? []}
              loading={loadingInitial}
              error={feedError}
              onRetry={loadInitialData}
            />
          )}

          {activeTab === 'scorecard' && (
            <ScorecardTab scorecard={scorecard} loading={loadingInitial} />
          )}

          {activeTab === 'predict' && (
            <PredictTab
              match={match}
              user={user}
              token={token}
              myPredictions={myPredictions}
              leaderboard={leaderboard}
              loading={loadingInitial}
              onOpenAuth={() => setAuthModalOpen(true)}
              onPredictionCreated={() => refreshLeaderboardAndPredictions(token)}
            />
          )}

          {activeTab === 'chat' && (
            <ChatTab
              matchId={MATCH_ID}
              messages={chatMessages}
              loading={loadingInitial}
              user={user}
              token={token}
              onOpenAuth={() => setAuthModalOpen(true)}
              onMessageSent={handleChatMessage}
            />
          )}

          {activeTab === 'ask' && <AskTab matchId={MATCH_ID} />}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 shadow-lg"
      >
        <div className="grid grid-cols-5" role="tablist">
          {TABS.map((t) => {
            const selected = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(t.key)}
                className={`py-2.5 text-[11px] font-bold border-t-2 transition ${
                  selected
                    ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                    : 'border-transparent text-slate-500'
                }`}
              >
                {t.shortLabel}
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
