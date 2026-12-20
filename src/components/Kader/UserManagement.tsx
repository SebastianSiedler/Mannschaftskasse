import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PersonOutlineIcon from '@mui/icons-material/PersonOutlined';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Skeleton from '@mui/material/Skeleton';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  changeUserRoleFn,
  usersListQueryOptions,
} from '@/server/functions/user';

interface PendingRoleChange {
  userId: string;
  name: string;
  makeAdmin: boolean;
}

function getInitials(name: string | null | undefined, email: string | null) {
  const source = name?.trim() || email?.trim() || '?';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

const UserManagement: React.FC = () => {
  const allUsersQuery = useQuery(usersListQueryOptions());
  const [pendingChange, setPendingChange] = useState<PendingRoleChange | null>(
    null,
  );

  const changeUserPermission = useMutation({
    mutationFn: (input: { userId: string; admin: boolean }) =>
      changeUserRoleFn({ data: input }),
    onSuccess: () => {
      setPendingChange(null);
      allUsersQuery.refetch();
      toast.success('Rolle geändert');
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const users = allUsersQuery.data ?? [];

  return (
    <div className="mx-auto max-w-2xl px-3 pt-4 pb-20 space-y-3">
      <header className="flex items-center gap-2.5 px-1">
        <Link
          to="/kader"
          aria-label="Zurück zum Kader"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs transition hover:bg-slate-50"
        >
          <ArrowBackIcon sx={{ fontSize: 18 }} />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Accounts & Rollen
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {allUsersQuery.isSuccess
              ? `${users.length} weitere${users.length === 1 ? 'r Account' : ' Accounts'}`
              : 'Admin-Rechte verwalten'}
          </p>
        </div>
      </header>

      {allUsersQuery.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white px-3 py-3"
            >
              <Skeleton variant="circular" width={44} height={44} />
              <div className="flex-1 min-w-0">
                <Skeleton variant="text" width="45%" height={22} />
                <Skeleton variant="text" width="65%" height={18} />
              </div>
              <Skeleton variant="rounded" width={88} height={32} />
            </div>
          ))}
        </div>
      )}

      {allUsersQuery.isSuccess && users.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-slate-200/70 text-slate-500">
            <PersonOutlineIcon fontSize="small" />
          </div>
          <p className="text-sm font-semibold text-slate-800">
            Keine weiteren Accounts
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Sobald sich weitere Personen anmelden, erscheinen sie hier.
          </p>
        </div>
      )}

      {allUsersQuery.isSuccess && users.length > 0 && (
        <div className="space-y-2">
          {users.map((item) => {
            const isAdmin = item.role === 'ADMIN';
            return (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-xl border border-slate-200/90 bg-white px-3 py-2.5 shadow-2xs"
              >
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-slate-100">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name ?? 'User'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-blue-100 text-xs font-bold text-blue-700">
                      {getInitials(item.name, item.email)}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {item.name || 'Unbenannt'}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                        isAdmin
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isAdmin && (
                        <AdminPanelSettingsOutlinedIcon sx={{ fontSize: 12 }} />
                      )}
                      {isAdmin ? 'Admin' : 'User'}
                    </span>
                  </div>
                  <div className="truncate text-xs text-slate-500 mt-0.5">
                    {item.email || 'Keine E-Mail'}
                  </div>
                </div>

                <Button
                  size="small"
                  variant={isAdmin ? 'outlined' : 'contained'}
                  color={isAdmin ? 'inherit' : 'primary'}
                  onClick={() =>
                    setPendingChange({
                      userId: item.id,
                      name: item.name || item.email || 'Account',
                      makeAdmin: !isAdmin,
                    })
                  }
                  sx={{
                    borderRadius: 2,
                    textTransform: 'none',
                    flexShrink: 0,
                  }}
                >
                  {isAdmin ? 'Entziehen' : 'Zu Admin'}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        open={!!pendingChange}
        onClose={() => {
          if (!changeUserPermission.isPending) setPendingChange(null);
        }}
        fullWidth
        maxWidth="xs"
        slotProps={{ paper: { sx: { borderRadius: 3 } } }}
      >
        <DialogTitle className="font-bold text-slate-900">
          Rolle ändern?
        </DialogTitle>
        <DialogContent>
          <p className="text-sm text-slate-600 leading-relaxed">
            Möchtest du{' '}
            <span className="font-semibold text-slate-900">
              {pendingChange?.name}
            </span>{' '}
            wirklich die Rolle{' '}
            <span className="font-semibold text-slate-900">
              {pendingChange?.makeAdmin ? 'Admin' : 'User'}
            </span>{' '}
            zuweisen?
          </p>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button
            color="inherit"
            disabled={changeUserPermission.isPending}
            onClick={() => setPendingChange(null)}
            sx={{ borderRadius: 2, textTransform: 'none' }}
          >
            Abbrechen
          </Button>
          <Button
            variant="contained"
            disabled={changeUserPermission.isPending}
            onClick={() => {
              if (!pendingChange) return;
              changeUserPermission.mutate({
                userId: pendingChange.userId,
                admin: pendingChange.makeAdmin,
              });
            }}
            sx={{ borderRadius: 2, textTransform: 'none', px: 3 }}
          >
            {changeUserPermission.isPending ? 'Speichert...' : 'Bestätigen'}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};

export default UserManagement;
