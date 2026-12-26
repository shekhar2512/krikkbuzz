import type {
  AuthUser,
  BallEvent,
  ChatItem,
  LeaderboardEntry,
  MatchInfo,
  MatchScorecard,
  PredictionItem,
  RunsBucket,
} from './types';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL?.replace(/\/$/, '') || 'ws://localhost:4000/ws';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: mergedHeaders,
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new ApiError(res.status, msg, data);
  }

  return data as T;
}

export function signup(payload: { name: string; email: string; password: string }) {
  return request<{ token: string; user: AuthUser }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function login(payload: { email: string; password: string }) {
  return request<{ token: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchMe(token: string) {
  return request<{ user: AuthUser }>('/api/auth/me', { token });
}

export function fetchMatches() {
  return request<{ matches: MatchInfo[] }>('/api/matches');
}

export function fetchScorecard(matchId: string) {
  return request<{ scorecard: MatchScorecard }>(`/api/matches/${matchId}/scorecard`);
}

export function fetchBallsSince(matchId: string, since = 0) {
  return request<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?since=${since}`);
}

export function submitPrediction(
  matchId: string,
  token: string,
  payload: { innings: number; over: number; bucket: RunsBucket }
) {
  return request<{ prediction: PredictionItem }>(`/api/matches/${matchId}/predictions`, {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
}

export function fetchMyPredictions(matchId: string, token: string) {
  return request<{ predictions: PredictionItem[] }>(
    `/api/matches/${matchId}/predictions/me`,
    { token }
  );
}

export function fetchLeaderboard(matchId: string) {
  return request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`);
}

export function fetchChatMessages(matchId: string) {
  return request<{ messages: ChatItem[] }>(`/api/matches/${matchId}/chat`);
}

export function sendChatMessage(matchId: string, token: string, text: string) {
  return request<{ message: ChatItem }>(`/api/matches/${matchId}/chat`, {
    method: 'POST',
    token,
    body: JSON.stringify({ text }),
  });
}

export function askMatch(matchId: string, question: string) {
  return request<{ answer: string }>(`/api/matches/${matchId}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}

export function simulateMatch(
  matchId: string,
  token: string,
  body: Record<string, unknown> = {}
) {
  return request<{ ball?: BallEvent; match: MatchInfo; status?: string }>(
    `/api/matches/${matchId}/simulate`,
    {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }
  );
}
