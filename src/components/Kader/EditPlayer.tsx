import AddIcon from '@mui/icons-material/Add';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutlined';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import HighlightOffOutlined from '@mui/icons-material/HighlightOffOutlined';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  deleteSpielerFn,
  type SpielerWithCount,
  upsertSpielerFn,
} from '@/server/functions/spieler';

interface Props {
  player: SpielerWithCount;
  open: boolean;
  handleClose: () => void;
}

const EditPlayer: React.FC<Props> = ({ player, open, handleClose }) => {
  const isNew = player.id === '-1';
  const canDelete = !isNew && player.einsatzCount === 0;
  const queryClient = useQueryClient();

  const [primaryName, setPrimaryName] = useState(player.names[0] ?? '');
  const [aliases, setAliases] = useState<string[]>(player.names.slice(1));
  const [forceActive, setForceActive] = useState(player.forceActive);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPrimaryName(player.names[0] ?? '');
    setAliases(player.names.slice(1));
    setForceActive(player.forceActive);
    setConfirmDeleteOpen(false);
  }, [player, open]);

  const upsertPlayer = useMutation({
    mutationFn: (input: {
      names: string[];
      spielerId?: string;
      forceActive?: boolean;
    }) => upsertSpielerFn({ data: input }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['spieler'] }),
        queryClient.invalidateQueries({ queryKey: ['einsatz'] }),
        queryClient.invalidateQueries({ queryKey: ['stats'] }),
      ]);
      handleClose();
      toast.success(isNew ? 'Spieler erstellt' : 'Spieler gespeichert');
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const deletePlayer = useMutation({
    mutationFn: (spielerId: string) => deleteSpielerFn({ data: { spielerId } }),
    onSuccess: async () => {
      setConfirmDeleteOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['spieler'] }),
        queryClient.invalidateQueries({ queryKey: ['einsatz'] }),
        queryClient.invalidateQueries({ queryKey: ['stats'] }),
      ]);
      handleClose();
      toast.success('Spieler gelöscht');
    },
    onError: (err: Error) => {
      setConfirmDeleteOpen(false);
      toast.error(err.message);
    },
  });

  const isBusy = upsertPlayer.isPending || deletePlayer.isPending;

  const cleanedPrimary = primaryName.trim();
  const cleanedAliases = aliases.map((a) => a.trim()).filter(Boolean);
  const cleanedNames = cleanedPrimary
    ? [cleanedPrimary, ...cleanedAliases]
    : cleanedAliases;

  const initialNames = (player.names || [])
    .map((n) => n.trim())
    .filter(Boolean);
  const hasValidPrimary = cleanedPrimary.length >= 2;
  const isTooShortAlias = cleanedAliases.some((a) => a.length < 2);
  const hasDuplicates = cleanedNames.length !== new Set(cleanedNames).size;

  const isDirty = isNew
    ? cleanedNames.length > 0
    : forceActive !== player.forceActive ||
      cleanedNames.length !== initialNames.length ||
      cleanedNames.some((n, i) => n !== initialNames[i]);

  const canSave =
    isDirty && hasValidPrimary && !isTooShortAlias && !hasDuplicates && !isBusy;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    upsertPlayer.mutate({
      names: cleanedNames,
      spielerId: player.id,
      ...(isNew ? {} : { forceActive }),
    });
  };

  const displayName = player.names[0] || 'Spieler';

  return (
    <>
      <Dialog
        open={open}
        onClose={isBusy ? undefined : handleClose}
        fullWidth
        maxWidth="xs"
        slotProps={{
          paper: {
            sx: { borderRadius: 3 },
          },
        }}
      >
        <form onSubmit={handleSubmit}>
          <DialogTitle className="flex items-center justify-between pb-1">
            <div className="min-w-0">
              <div className="text-lg font-bold text-slate-900 truncate">
                {isNew
                  ? 'Neuer Spieler'
                  : player.names[0] || 'Spieler bearbeiten'}
              </div>
              <div className="text-xs font-normal text-slate-500">
                {isNew
                  ? 'Name und optionale Spitznamen anlegen'
                  : 'Stammdaten und Aliase bearbeiten'}
              </div>
            </div>
            <IconButton
              onClick={handleClose}
              size="small"
              aria-label="Schließen"
              className="text-slate-400"
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </DialogTitle>

          <DialogContent className="flex flex-col gap-3.5 pt-3">
            {!isNew &&
              (player.einsatzCount === 0 ? (
                <div className="flex items-start gap-2.5 w-full rounded-xl border border-blue-200 bg-blue-50/70 text-blue-900 px-3.5 py-3">
                  <CheckCircleOutline color="primary" sx={{ mt: 0.2 }} />
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">Aktiv (Neu)</div>
                    <div className="text-xs opacity-80 mt-0.5">
                      Noch kein Spiel absolviert – kann gelöscht oder einem
                      Spiel hinzugefügt werden.
                    </div>
                  </div>
                </div>
              ) : player.recentEinsatzCount > 0 && !player.forceActive ? (
                <div className="flex items-start gap-2.5 w-full rounded-xl border border-emerald-200 bg-emerald-50/80 text-emerald-900 px-3.5 py-3">
                  <CheckCircleOutline color="success" sx={{ mt: 0.2 }} />
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">Aktiv</div>
                    <div className="text-xs opacity-80 mt-0.5">
                      {player.recentEinsatzCount}{' '}
                      {player.recentEinsatzCount === 1 ? 'Spiel' : 'Spiele'} in
                      den letzten 2 Saisons
                      {player.einsatzCount > player.recentEinsatzCount
                        ? ` (${player.einsatzCount} gesamt)`
                        : ''}
                      .
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setForceActive((prev) => !prev)}
                  className={`flex items-center justify-between gap-2 w-full rounded-xl border px-3.5 py-3 text-left transition ${
                    forceActive
                      ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                      : 'border-slate-200 bg-slate-100/80 text-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {forceActive ? (
                      <CheckCircleOutline color="success" sx={{ mt: 0.2 }} />
                    ) : (
                      <HighlightOffOutlined
                        className="text-slate-500"
                        sx={{ mt: 0.2 }}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-sm">
                        {forceActive ? 'Aktiv (Manuell)' : 'Inaktiv'}
                      </div>
                      <div className="text-xs opacity-80 mt-0.5">
                        {forceActive
                          ? player.recentEinsatzCount > 0
                            ? 'Manuelle Aktivierung gesetzt – zum Zurücksetzen umschalten.'
                            : 'Manuell aktiviert (z. B. nach Pause/Verletzung) – erscheint in der Spielauswahl.'
                          : `Kein Spiel in den letzten 2 Saisons (${player.einsatzCount} gesamt) – zum Aktivieren umschalten.`}
                      </div>
                    </div>
                  </div>
                  <Switch
                    checked={forceActive}
                    color="success"
                    onChange={(e) => setForceActive(e.target.checked)}
                    onClick={(e) => e.stopPropagation()}
                  />
                </button>
              ))}

            <TextField
              label="Anzeigename"
              placeholder="z. B. Max Mustermann"
              value={primaryName}
              onChange={(e) => setPrimaryName(e.target.value)}
              fullWidth
              size="small"
              autoFocus={isNew}
              error={cleanedPrimary.length > 0 && cleanedPrimary.length < 2}
              helperText={
                cleanedPrimary.length > 0 && cleanedPrimary.length < 2
                  ? 'Mindestens 2 Zeichen'
                  : undefined
              }
            />

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Spitznamen / Aliase
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Für den automatischen Chat-/WhatsApp-Import
                  </div>
                </div>
                <Button
                  type="button"
                  size="small"
                  startIcon={<AddIcon fontSize="small" />}
                  onClick={() => setAliases((prev) => [...prev, ''])}
                  sx={{ textTransform: 'none', borderRadius: 2, flexShrink: 0 }}
                >
                  Alias
                </Button>
              </div>

              {aliases.length === 0 ? (
                <p className="text-xs text-slate-400 py-1">
                  Noch keine Aliase hinzugefügt.
                </p>
              ) : (
                <div className="space-y-2 pt-1">
                  {aliases.map((alias, index) => {
                    const trimmed = alias.trim();
                    const isShort = trimmed.length > 0 && trimmed.length < 2;
                    return (
                      <div key={index} className="flex items-start gap-1.5">
                        {!isNew && player.einsatzCount > 0 && (
                          <p className="text-xs text-slate-500 px-1">
                            {player.einsatzCount}{' '}
                            {player.einsatzCount === 1 ? 'Spiel' : 'Spiele'}{' '}
                            absolviert – Löschen ist nicht möglich. Nutze
                            stattdessen „Inaktiv“.
                          </p>
                        )}

                        <TextField
                          label={`Alias ${index + 1}`}
                          placeholder="z. B. Maxi"
                          value={alias}
                          onChange={(e) =>
                            setAliases((prev) => {
                              const next = [...prev];
                              next[index] = e.target.value;
                              return next;
                            })
                          }
                          fullWidth
                          size="small"
                          error={isShort}
                          helperText={
                            isShort ? 'Mindestens 2 Zeichen' : undefined
                          }
                          sx={{ bgcolor: 'background.paper', borderRadius: 1 }}
                        />
                        <IconButton
                          type="button"
                          size="small"
                          aria-label={`Alias ${index + 1} entfernen`}
                          onClick={() =>
                            setAliases((prev) =>
                              prev.filter((_, idx) => idx !== index),
                            )
                          }
                          sx={{ mt: 0.5, color: 'text.secondary' }}
                        >
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </div>
                    );
                  })}
                </div>
              )}

              {hasDuplicates && (
                <p className="text-xs font-medium text-rose-600">
                  Namen enthalten Duplikate!
                </p>
              )}
            </div>
          </DialogContent>

          <DialogActions
            sx={{
              px: 3,
              pb: 2.5,
              pt: 1,
              gap: 1,
              justifyContent: canDelete ? 'space-between' : 'flex-end',
            }}
          >
            {canDelete && (
              <Button
                type="button"
                color="error"
                disabled={isBusy}
                startIcon={<DeleteOutlineIcon fontSize="small" />}
                onClick={() => setConfirmDeleteOpen(true)}
                sx={{ borderRadius: 2, textTransform: 'none', ml: -1 }}
              >
                Löschen
              </Button>
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                color="inherit"
                disabled={isBusy}
                onClick={handleClose}
                sx={{ borderRadius: 2, textTransform: 'none' }}
              >
                Abbrechen
              </Button>
              <Button
                type="submit"
                variant="contained"
                disabled={!canSave}
                sx={{ borderRadius: 2, textTransform: 'none', px: 3 }}
              >
                {upsertPlayer.isPending
                  ? 'Wird gespeichert...'
                  : isNew
                    ? 'Erstellen'
                    : 'Speichern'}
              </Button>
            </div>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog
        open={confirmDeleteOpen}
        onClose={
          deletePlayer.isPending ? undefined : () => setConfirmDeleteOpen(false)
        }
        fullWidth
        maxWidth="xs"
        slotProps={{
          paper: {
            sx: { borderRadius: 3 },
          },
        }}
      >
        <DialogTitle className="text-lg font-bold text-slate-900 pb-1">
          Spieler löschen?
        </DialogTitle>
        <DialogContent className="pt-2">
          <p className="text-sm text-slate-600">
            Möchtest du{' '}
            <span className="font-semibold text-slate-900">
              „{displayName}“
            </span>{' '}
            wirklich endgültig löschen? Der Spieler hat noch in keinem Spiel
            gespielt.
          </p>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button
            color="inherit"
            disabled={deletePlayer.isPending}
            onClick={() => setConfirmDeleteOpen(false)}
            sx={{ borderRadius: 2, textTransform: 'none' }}
          >
            Abbrechen
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={deletePlayer.isPending}
            onClick={() => deletePlayer.mutate(player.id)}
            sx={{ borderRadius: 2, textTransform: 'none', px: 3 }}
          >
            {deletePlayer.isPending ? 'Löscht...' : 'Endgültig löschen'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default EditPlayer;
