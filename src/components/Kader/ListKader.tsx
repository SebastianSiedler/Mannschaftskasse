import AddIcon from '@mui/icons-material/Add';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import SearchIcon from '@mui/icons-material/Search';
import Fab from '@mui/material/Fab';
import IconButton from '@mui/material/IconButton';
import Skeleton from '@mui/material/Skeleton';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useSession } from '@/lib/auth-client';
import {
  type SpielerWithCount,
  spielerListQueryOptions,
} from '@/server/functions/spieler';
import EditPlayer from './EditPlayer';

type StatusFilter = 'all' | 'active' | 'inactive';

const EMPTY_PLAYER: SpielerWithCount = {
  id: '-1',
  names: [],
  active: true,
  forceActive: false,
  einsatzCount: 0,
  recentEinsatzCount: 0,
};

function formatEinsaetze(count: number): string {
  if (count === 0) return 'Noch kein Spiel';
  if (count === 1) return '1 Spiel';
  return `${count} Spiele`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

const ListKader: React.FC = () => {
  const { data: session } = useSession();
  const kaderQuery = useQuery(spielerListQueryOptions());

  const [open, setOpen] = useState(false);
  const [activePlayer, setActivePlayer] = useState<SpielerWithCount>({
    ...EMPTY_PLAYER,
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');

  const handleClose = () => {
    setOpen(false);
    kaderQuery.refetch();
  };

  const openEdit = (player: SpielerWithCount) => {
    setActivePlayer(player);
    setOpen(true);
  };

  const counts = useMemo(() => {
    const all = kaderQuery.data ?? [];
    const active = all.filter((p) => p.active).length;
    return {
      all: all.length,
      active,
      inactive: all.length - active,
    };
  }, [kaderQuery.data]);

  const filteredPlayers = useMemo(() => {
    const list = kaderQuery.data ?? [];
    const needle = search.trim().toLowerCase();

    return list.filter((player) => {
      if (statusFilter === 'active' && !player.active) return false;
      if (statusFilter === 'inactive' && player.active) return false;
      if (!needle) return true;
      return player.names.some((name) => name.toLowerCase().includes(needle));
    });
  }, [kaderQuery.data, search, statusFilter]);

  const filterOptions: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'active', label: 'Aktiv', count: counts.active },
    { key: 'inactive', label: 'Inaktiv', count: counts.inactive },
    { key: 'all', label: 'Alle', count: counts.all },
  ];

  return (
    <div className="mx-auto max-w-2xl px-3 pt-4 pb-24 space-y-3">
      <header className="flex items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Kader
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {kaderQuery.isSuccess
              ? `${counts.active} aktiv · ${counts.inactive} inaktiv`
              : 'Spieler & Aliase verwalten'}
          </p>
        </div>

        {session?.user.role === 'ADMIN' && (
          <Link
            to="/kader/accounts"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:border-slate-300 shrink-0"
          >
            <AdminPanelSettingsOutlinedIcon sx={{ fontSize: 16 }} />
            <span>Accounts</span>
          </Link>
        )}
      </header>

      <div className="sticky top-0 z-10 -mx-3 px-3 pt-2 pb-2 bg-white/90 backdrop-blur-sm space-y-2.5">
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            sx={{ fontSize: 18 }}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Spieler oder Alias suchen..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
          {search && (
            <IconButton
              size="small"
              aria-label="Suche leeren"
              onClick={() => setSearch('')}
              sx={{
                position: 'absolute',
                right: 6,
                top: '50%',
                transform: 'translateY(-50%)',
              }}
            >
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {filterOptions.map((opt) => {
            const selected = statusFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setStatusFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition shrink-0 ${
                  selected
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    selected
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-slate-500'
                  }`}
                >
                  {opt.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {kaderQuery.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white px-3 py-2.5"
            >
              <Skeleton variant="circular" width={40} height={40} />
              <div className="flex-1 min-w-0">
                <Skeleton
                  variant="text"
                  width={`${40 + ((i * 13) % 35)}%`}
                  height={22}
                />
                <Skeleton variant="text" width="30%" height={16} />
              </div>
              <Skeleton variant="rounded" width={48} height={20} />
            </div>
          ))}
        </div>
      )}

      {kaderQuery.isSuccess && filteredPlayers.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-slate-200/70 text-slate-500">
            <PersonOffOutlinedIcon fontSize="small" />
          </div>
          <p className="text-sm font-semibold text-slate-800">
            Keine Spieler gefunden
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {search.trim()
              ? `Kein Treffer für „${search.trim()}“.`
              : 'In diesem Filter sind aktuell keine Spieler.'}
          </p>
          {(search.trim() || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
              className="mt-3 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
            >
              Filter zurücksetzen
            </button>
          )}
        </div>
      )}

      {kaderQuery.isSuccess && filteredPlayers.length > 0 && (
        <div className="space-y-2">
          {filteredPlayers.map((player) => {
            const primaryName = player.names[0] ?? 'Unbenannt';
            const aliases = player.names.slice(1).filter((n) => n.trim());

            return (
              <button
                key={player.id}
                type="button"
                onClick={() => openEdit(player)}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.99] ${
                  player.active
                    ? 'border-slate-200/90 bg-white hover:border-blue-300 hover:bg-blue-50/30 shadow-2xs'
                    : 'border-slate-200/70 bg-slate-50/80 opacity-80 hover:opacity-100 hover:border-slate-300'
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold tracking-wide ${
                    player.active
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  {getInitials(primaryName)}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {primaryName}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">
                    {aliases.length > 0
                      ? `Alias: ${aliases.join(', ')} · ${formatEinsaetze(player.einsatzCount)}`
                      : formatEinsaetze(player.einsatzCount)}
                    {player.forceActive && player.recentEinsatzCount === 0
                      ? ' · manuell aktiv'
                      : ''}
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    player.einsatzCount === 0
                      ? 'bg-blue-50 text-blue-700 border border-blue-200/80'
                      : player.active
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                        : 'bg-slate-200/80 text-slate-600 border border-slate-300/70'
                  }`}
                >
                  {player.einsatzCount === 0
                    ? 'Neu'
                    : player.active
                      ? 'Aktiv'
                      : 'Inaktiv'}
                </span>

                <ChevronRightIcon
                  className="shrink-0 text-slate-300"
                  fontSize="small"
                />
              </button>
            );
          })}
        </div>
      )}

      <EditPlayer open={open} handleClose={handleClose} player={activePlayer} />

      <Fab
        color="primary"
        aria-label="Spieler hinzufügen"
        sx={{
          position: 'fixed',
          bottom: 72,
          right: 16,
          boxShadow: 4,
        }}
        onClick={() => openEdit({ ...EMPTY_PLAYER })}
      >
        <AddIcon />
      </Fab>
    </div>
  );
};

export default ListKader;
