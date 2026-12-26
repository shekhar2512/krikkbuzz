'use client';

import { useCallback, useEffect, useState } from 'react';
import { AskTab } from '@/components/AskTab';
import { AuthModal } from '@/components/AuthModal';
import { ChatTab } from '@/components/ChatTab';
import { LiveFeedTab } from '@/components/LiveFeedTab';
import { PredictTab } from '@/components/PredictTab';
import { ScoreboardHeader } from '@/components/ScoreboardHeader';
import { useMatchSocket } from '@/hooks/useMatchSocket';
import {
  fetchChatMessages,
  fetchLeaderboard,
  fetchMatches,
  fetchMe,
  fetchMyPredictions,
  simulateMatch,
} from '@/lib/api';
import type {
  AuthUser,
  BallEvent,
  ChatItem,
  LeaderboardEntry,
  MatchInfo,
  PredictionItem,
} from '@/lib/types';

type TabKey = 'feed' | 'predict' | 'chat' | 'ask';

const TABS: { key: TabKey; label: string; shortLabel: string }[] = [
  { key: 'feed', label: 'Live Feed', shortLabel: 'Live' },
  { key: 'predict', label: 'Predict & Board', shortLabel: 'Predict' },
  { key: 'chat', label: 'Fan Chat', shortLabel: 'Chat' },
  { key: 'ask', label: 'Ask AI', shortLabel: 'Ask AI' },
];

const MATCH_ID = 'demo';
const TOKEN_KEY = 'krikbuzz_token';

export default function MatchCentrePage() {
  const [activeTab, setActiveTab] = useState<TabKey>('feed');
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionItem[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [simulating, setSimulating] = useState(false);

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
      const [matchRes, chatRes, lbRes] = await Promise.all([
        fetchMatches(),
        fetchChatMessages(MATCH_ID),
        fetchLeaderboard(MATCH_ID),
      ]);
      const demo = matchRes.matches.find((m) => m._id === MATCH_ID) ?? matchRes.matches[0] ?? null;
      setMatch(demo);
      setChatMessages(chatRes.messages);
      setLeaderboard(lbRes.leaderboard);
    } catch {
      setFeedError('Could not connect to Krikbuzz server. Make sure the backend is running.');
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
    const saved = typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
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
  }, [loadInitialData, refreshLeaderboardAndPredictions]);

  const handleBall = useCallback(
    (ball: BallEvent) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [ball, ...prev].slice(0, 120);
      });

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
    [refreshLeaderboardAndPredictions, token]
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

  const { status: connectionStatus } = useMatchSocket({
    matchId: MATCH_ID,
    initialSince: 0,
    onBall: handleBall,
    onCommentaryUpdate: handleCommentaryUpdate,
    onChatMessage: handleChatMessage,
    onPredictionScored: handlePredictionScored,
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

  const latestBall = balls[0] ?? null;

  return (
    <div className="min-h-screen flex flex-col pb-20 sm:pb-8">
      <ScoreboardHeader
        match={match}
        latestBall={latestBall}
        recentBalls={balls}
        connectionStatus={connectionStatus}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onSimulateStep={handleSimulateStep}
        onTogglePause={handleTogglePause}
        simulating={simulating}
      />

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
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-4">
        <div role="tabpanel" aria-label={TABS.find((t) => t.key === activeTab)?.label}>
          {activeTab === 'feed' && (
            <LiveFeedTab
              balls={balls}
              loading={loadingInitial}
              error={feedError}
              onRetry={loadInitialData}
            />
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
        <div className="grid grid-cols-4" role="tablist">
          {TABS.map((t) => {
            const selected = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(t.key)}
                className={`py-3 text-xs font-bold border-t-2 transition ${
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
