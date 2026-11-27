import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

export type Role = 'admin' | 'teamleiter' | 'partner';
export interface Me { id: number; name: string; email: string; role: Role; team_id: number | null; ledTeamIds: number[] }
export interface UserRef { id: number; name: string; role: Role; team_id: number | null; active: number }
export interface TeamRef { id: number; name: string; leader_id: number | null }
export interface Stage { id: number; key: string; name: string; sort_order: number; kind: 'open' | 'won' | 'lost'; marks_application: number; active: number }
export interface Meta {
  app: { name: string; tagline: string; mode: string };
  user: Me;
  users: UserRef[];
  teams: TeamRef[];
  stages: Stage[];
}

interface Ctx {
  meta: Meta | null;
  status: 'loading' | 'anon' | 'ready';
  reload: () => Promise<void>;
  logout: () => Promise<void>;
}
const MetaCtx = createContext<Ctx>(null as unknown as Ctx);

export function MetaProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [status, setStatus] = useState<Ctx['status']>('loading');
  const reload = useCallback(async () => {
    try {
      const m = await api.get<Meta>('/meta');
      setMeta(m);
      setStatus('ready');
      document.title = m.app.name;
    } catch {
      setMeta(null);
      setStatus('anon');
    }
  }, []);
  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setMeta(null);
    setStatus('anon');
  }, []);
  useEffect(() => {
    reload();
    const onUnauth = () => (setMeta(null), setStatus('anon'));
    window.addEventListener('sc:unauthorized', onUnauth);
    return () => window.removeEventListener('sc:unauthorized', onUnauth);
  }, [reload]);
  return <MetaCtx.Provider value={{ meta, status, reload, logout }}>{children}</MetaCtx.Provider>;
}

export const useMetaCtx = () => useContext(MetaCtx);
/** Nur innerhalb geschützter Seiten verwenden. */
export const useMeta = () => useContext(MetaCtx).meta!;

export const canManageTeam = (m: Meta) => m.user.role === 'admin' || (m.user.role === 'teamleiter' && m.user.ledTeamIds.length > 0);
export const userName = (m: Meta, id: number | null | undefined) => m.users.find((u) => u.id === id)?.name ?? '–';
export const activeStages = (m: Meta) => m.stages.filter((s) => s.active).sort((a, b) => a.sort_order - b.sort_order);
