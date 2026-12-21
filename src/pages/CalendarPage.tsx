import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  alpha,
  AppBar,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Snackbar,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { cleanupBlankNotes, createNote, db } from '../db/db';
import { isDoneNote } from '../lib/tags';
import { excerpt } from '../lib/text';
import InfoHint from '../components/InfoHint';
import {
  addMonths,
  collectDateEntries,
  dateKey,
  formatDayHeading,
  formatMonthYear,
  getMonthGrid,
  isSameMonth,
  isToday,
  startOfMonth,
} from '../lib/calendar';
import {
  detectHolidayRegion,
  holidaysForMonth,
  HOLIDAY_REGION_LABELS,
} from '../lib/holidays';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function CalendarPage() {
  const navigate = useNavigate();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('sm'));
  const notes = useLiveQuery(() => db.notes.toArray(), []);

  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const collection = useMemo(() => collectDateEntries(notes ?? []), [notes]);
  const weeks = useMemo(() => getMonthGrid(cursor), [cursor]);
  // Holidays are computed locally from the browser's region; no network call.
  const holidayRegion = useMemo(() => detectHolidayRegion(), []);
  const holidays = useMemo(() => {
    // Include the trailing/leading days from neighbouring months so holidays
    // on those cells are shown just like their dated notes.
    const byDay = new Map<string, string>();
    const months = new Set<string>();
    for (const day of weeks) {
      const year = day.getFullYear();
      const month = day.getMonth();
      const monthKey = `${year}-${month}`;
      if (months.has(monthKey)) continue;
      months.add(monthKey);
      for (const [key, name] of holidaysForMonth(
        year,
        month,
        holidayRegion,
      )) {
        byDay.set(key, name);
      }
    }
    return byDay;
  }, [weeks, holidayRegion]);
  const selectedHoliday = selectedDay
    ? holidays.get(dateKey(selectedDay))
    : undefined;

  const monthSummary = useMemo(() => {
    const noteIds = new Set<string>();
    let entries = 0;
    for (const day of weeks) {
      if (!isSameMonth(day, cursor)) continue;
      const dayEntries = collection.byDay.get(dateKey(day)) ?? [];
      entries += dayEntries.length;
      for (const entry of dayEntries) noteIds.add(entry.note.id);
    }
    return { notes: noteIds.size, entries };
  }, [collection.byDay, cursor, weeks]);

  const selectedEntries = selectedDay
    ? collection.byDay.get(dateKey(selectedDay)) ?? []
    : [];

  const openNote = useCallback(
    (id: string) => {
      setSelectedDay(null);
      navigate(`/n/${id}`, { state: { from: '/calendar' } });
    },
    [navigate],
  );

  const goToMonth = (delta: number) => {
    setCursor((current) => addMonths(current, delta));
  };

  const goToToday = () => {
    setCursor(startOfMonth(new Date()));
  };

  const createForDay = async () => {
    if (!selectedDay) return;
    try {
      await cleanupBlankNotes(0);
      const created = await createNote({ tags: [dateKey(selectedDay)] });
      setSelectedDay(null);
      navigate(`/n/${created.id}`, {
        state: { from: '/calendar', createdNoteId: created.id },
      });
    } catch (error) {
      console.error('Could not create a note for that day', error);
      setToast('Could not create a note for that day.');
    }
  };

  const loading = notes === undefined;
  const monthLabel = formatMonthYear(cursor);
  const datedNotesLabel =
    monthSummary.notes === 0
      ? 'No dated notes this month'
      : `${monthSummary.notes} dated ${
          monthSummary.notes === 1 ? 'note' : 'notes'
        }`;

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        pb: { xs: 1, sm: 1.5, md: 2 },
      }}
    >
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: alpha(theme.palette.background.default, 0.94),
          backdropFilter: 'blur(16px)',
          borderBottom: `1px solid ${theme.palette.divider}`,
          color: 'text.primary',
        }}
      >
        <Toolbar
          sx={{
            minHeight: 64,
            gap: { xs: 0.25, sm: 0.75 },
            px: { xs: 0.75, sm: 2 },
          }}
        >
          <Tooltip title="Back to board">
            <IconButton aria-label="Back to board" onClick={() => navigate('/')}>
              <ArrowBackRoundedIcon />
            </IconButton>
          </Tooltip>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', lineHeight: 1.1 }}
              noWrap
            >
              Calendar · {datedNotesLabel}
            </Typography>
            <Typography
              variant="body2"
              sx={{
                fontWeight: 600,
                lineHeight: 1.2,
                fontSize: { xs: 16, sm: 18 },
              }}
              noWrap
            >
              {monthLabel}
            </Typography>
          </Box>
          <Stack direction="row" alignItems="center" spacing={0.25}>
            <Tooltip title="Calendar information">
              <IconButton
                aria-label="Calendar information"
                size="small"
                onClick={() => setInfoOpen(true)}
              >
                <InfoOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Previous month">
              <IconButton
                aria-label="Previous month"
                size="small"
                onClick={() => goToMonth(-1)}
              >
                <ChevronLeftRoundedIcon />
              </IconButton>
            </Tooltip>
            <Button
              variant="outlined"
              size="small"
              onClick={goToToday}
              sx={{ minWidth: 0, px: { xs: 1.25, sm: 1.75 } }}
            >
              Today
            </Button>
            <Tooltip title="Next month">
              <IconButton
                aria-label="Next month"
                size="small"
                onClick={() => goToMonth(1)}
              >
                <ChevronRightRoundedIcon />
              </IconButton>
            </Tooltip>
          </Stack>
        </Toolbar>
      </AppBar>

      <Box
        component="main"
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          px: { xs: 0, sm: 2, md: 3 },
          pt: { xs: 1, sm: 1.5, md: 2.25 },
        }}
      >
        {loading ? (
          <Box sx={{ py: 14, display: 'grid', placeItems: 'center' }}>
            <CircularProgress />
          </Box>
        ) : (
          <>
            {collection.datedNotes === 0 ? (
              <Box
                sx={{
                  mb: 1.5,
                  mx: { xs: 1.5, sm: 0 },
                  display: 'flex',
                  justifyContent: 'flex-end',
                }}
              >
                <InfoHint
                  label="How to add dates"
                  title="No dated notes yet"
                >
                  Add a date tag to a note, for example{' '}
                  <code>2026-11-02</code>, <code>2026-11-02t17:00</code>, or{' '}
                  <code>2026-11-02..2026-11-05</code>, or use{' '}
                  <strong>Add date</strong> in the editor or on a card. Dated
                  notes appear here automatically.
                </InfoHint>
              </Box>
            ) : null}

            <Box
              sx={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                border: `1px solid ${theme.palette.outlineVariant}`,
                borderWidth: { xs: '1px 0', sm: 1 },
                borderRadius: { xs: 0, sm: '24px' },
                overflow: 'hidden',
                bgcolor: 'background.paper',
                boxShadow:
                  theme.palette.mode === 'dark'
                    ? '0 1px 2px rgba(0,0,0,0.3), 0 1px 3px 1px rgba(0,0,0,0.15)'
                    : '0 1px 2px rgba(60,64,67,0.18), 0 1px 3px 1px rgba(60,64,67,0.08)',
              }}
            >
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  bgcolor: theme.palette.surfaceContainerLow,
                  borderBottom: `1px solid ${theme.palette.outlineVariant}`,
                }}
              >
                {WEEKDAYS.map((weekday, index) => {
                  const weekend = index >= 5;
                  return (
                    <Typography
                      key={weekday}
                      variant="caption"
                      sx={{
                        py: { xs: 1, sm: 1.1 },
                        textAlign: 'center',
                        fontSize: { xs: 12, sm: 12.5 },
                        fontWeight: 600,
                        color: weekend ? 'secondary.main' : 'text.secondary',
                        bgcolor: 'transparent',
                      }}
                    >
                      {weekday}
                    </Typography>
                  );
                })}
              </Box>

              <Box
                sx={{
                  flex: 1,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  gridTemplateRows: {
                    xs: 'repeat(6, minmax(78px, auto))',
                    sm: 'repeat(6, minmax(96px, auto))',
                  },
                  alignContent: 'stretch',
                  gap: '1px',
                  bgcolor: theme.palette.outlineVariant,
                }}
              >
                {weeks.map((day) => {
                  const dayEntries = collection.byDay.get(dateKey(day)) ?? [];
                  const inMonth = isSameMonth(day, cursor);
                  const today = isToday(day);
                  const weekend = day.getDay() === 0 || day.getDay() === 6;
                  const holiday = holidays.get(dateKey(day));
                  // Weekend shading uses the cool secondary tone; holidays use
                  // the warm warning tone, so the two are easy to tell apart.
                  const cellBase = theme.palette.surfaceContainerLowest;
                  const cellBackground = today
                    ? theme.palette.primaryContainer
                    : holiday && inMonth
                      ? `color-mix(in srgb, ${theme.palette.warning.main} 10%, ${cellBase})`
                      : weekend && inMonth
                        ? `color-mix(in srgb, ${theme.palette.secondary.main} 7%, ${cellBase})`
                        : inMonth
                          ? cellBase
                          : theme.palette.surfaceContainerLow;

                  return (
                    <Tooltip
                      key={dateKey(day)}
                      arrow
                      placement="top"
                      title={
                        holiday
                          ? `${holiday} · ${HOLIDAY_REGION_LABELS[holidayRegion]} public holiday`
                          : ''
                      }
                    >
                      <Box
                        onClick={() => setSelectedDay(day)}
                        sx={{
                          minHeight: { xs: 78, sm: 96 },
                          p: { xs: 0.5, sm: 0.75 },
                          cursor: 'pointer',
                          bgcolor: cellBackground,
                          transition:
                            'background-color 120ms ease, background-image 120ms ease',
                          '&:hover': {
                            backgroundImage: `linear-gradient(${alpha(
                              theme.palette.primary.main,
                              today ? 0.16 : 0.08,
                            )}, ${alpha(
                              theme.palette.primary.main,
                              today ? 0.16 : 0.08,
                            )})`,
                          },
                        }}
                      >
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 0.5,
                            mb: 0.4,
                          }}
                        >
                          <ButtonBase
                            aria-label={`Open notes for ${formatDayHeading(day)}${
                              holiday ? `, ${holiday}` : ''
                            }`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedDay(day);
                            }}
                            sx={{
                              width: { xs: 26, sm: 28 },
                              height: { xs: 26, sm: 28 },
                              borderRadius: '50%',
                              bgcolor: today ? 'primary.main' : 'transparent',
                              color: today
                                ? 'primary.contrastText'
                                : !inMonth
                                  ? 'text.secondary'
                                  : holiday
                                    ? 'warning.main'
                                    : weekend
                                      ? 'secondary.main'
                                      : 'text.primary',
                              fontSize: { xs: 12.5, sm: 13.5 },
                              fontWeight: today ? 700 : 600,
                              opacity: inMonth ? 1 : 0.65,
                              '&:hover': {
                                bgcolor: today
                                  ? 'primary.main'
                                  : alpha(theme.palette.primary.main, 0.1),
                              },
                              '&:focus-visible': {
                                outline: `2px solid ${alpha(
                                  theme.palette.primary.main,
                                  0.7,
                                )}`,
                                outlineOffset: 2,
                              },
                            }}
                          >
                            {day.getDate()}
                          </ButtonBase>
                        </Box>

                        {holiday ? (
                          <Typography
                            variant="caption"
                            sx={{
                              display: 'block',
                              mb: 0.35,
                              px: '1px',
                              fontSize: { xs: 9.5, sm: 11 },
                              lineHeight: 1.25,
                              fontWeight: 600,
                              color: 'warning.main',
                              letterSpacing: 0,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'clip',
                            }}
                          >
                            {holiday}
                          </Typography>
                        ) : null}

                        {(() => {
                          // Leave room for the holiday line and for the "+N"
                          // row, so the names that fit are always readable.
                          const maxEntries = isDesktop
                            ? holiday
                              ? 3
                              : 4
                            : holiday
                              ? 1
                              : 2;
                          const visibleEntries = dayEntries.slice(
                            0,
                            maxEntries,
                          );
                          const hiddenCount =
                            dayEntries.length - visibleEntries.length;

                          return (
                            <Stack
                              spacing={{ xs: 0.1, sm: 0.2 }}
                              sx={{ minWidth: 0 }}
                            >
                              {visibleEntries.map((entry) => {
                                const done = isDoneNote(entry.note);
                                const accent = done
                                  ? theme.palette.success.main
                                  : theme.palette.secondary.main;
                                return (
                                  <ButtonBase
                                    key={entry.note.id}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      openNote(entry.note.id);
                                    }}
                                    sx={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'flex-start',
                                      gap: 0.45,
                                      width: '100%',
                                      minWidth: 0,
                                      px: { xs: 0.4, sm: 0.85 },
                                      py: { xs: 0.15, sm: 0.2 },
                                      borderRadius: '999px',
                                      bgcolor: alpha(accent, 0.12),
                                      boxShadow: `inset 0 0 0 1px ${alpha(accent, 0.18)}`,
                                      textAlign: 'left',
                                      transition:
                                        'background-color 120ms ease, box-shadow 120ms ease',
                                      '&:hover': {
                                        bgcolor: alpha(accent, 0.2),
                                        boxShadow: `inset 0 0 0 1px ${alpha(accent, 0.32)}`,
                                      },
                                    }}
                                  >
                                    <Box
                                      component="span"
                                      sx={{
                                        display: { xs: 'none', sm: 'block' },
                                        flex: '0 0 auto',
                                        width: 5,
                                        height: 5,
                                        borderRadius: '50%',
                                        bgcolor: accent,
                                      }}
                                    />
                                    {isDesktop && entry.info.hasTime ? (
                                      <Typography
                                        component="span"
                                        sx={{
                                          flex: '0 0 auto',
                                          fontSize: 11.5,
                                          fontWeight: 600,
                                          color: accent,
                                        }}
                                      >
                                        {entry.info.timeLabel}
                                      </Typography>
                                    ) : null}
                                    <Typography
                                      component="span"
                                      sx={{
                                        display: 'block',
                                        minWidth: 0,
                                        flex: '0 1 auto',
                                        fontSize: { xs: 10.5, sm: 12 },
                                        lineHeight: { xs: 1.25, sm: 1.35 },
                                        fontWeight: done ? 700 : 600,
                                        color: accent,
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'clip',
                                      }}
                                    >
                                      {entry.note.title || 'Untitled note'}
                                    </Typography>
                                    {done && isDesktop ? (
                                      <CheckCircleOutlineRoundedIcon
                                        sx={{
                                          flex: '0 0 auto',
                                          ml: 'auto',
                                          fontSize: 12,
                                          color: 'success.main',
                                        }}
                                      />
                                    ) : null}
                                  </ButtonBase>
                                );
                              })}
                              {hiddenCount > 0 ? (
                                <ButtonBase
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setSelectedDay(day);
                                  }}
                                  sx={{
                                    justifyContent: 'flex-start',
                                    width: '100%',
                                    px: '1px',
                                    py: { xs: 0.05, sm: 0.1 },
                                    borderRadius: '4px',
                                    fontSize: { xs: 10, sm: 11 },
                                    lineHeight: 1.25,
                                    fontWeight: 600,
                                    color: 'text.secondary',
                                    '&:hover': {
                                      color: 'secondary.main',
                                      bgcolor: alpha(
                                        theme.palette.secondary.main,
                                        0.08,
                                      ),
                                    },
                                  }}
                                >
                                  +{hiddenCount}
                                  {isDesktop ? ' more' : ''}
                                </ButtonBase>
                              ) : null}
                            </Stack>
                          );
                        })()}
                      </Box>
                    </Tooltip>
                  );
                })}
              </Box>
            </Box>
          </>
        )}
      </Box>

      <Dialog
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Calendar information</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            <Typography variant="body2" color="text.secondary">
              Dates come from tags like <code>2026-11-02</code> (all day),{' '}
              <code>2026-11-02t17:00</code> (with a time), or{' '}
              <code>2026-11-02..2026-11-05</code> (a period). Click a day to see
              everything on it; done notes keep a check mark.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Weekends are shaded blue. Public holidays from the{' '}
              {HOLIDAY_REGION_LABELS[holidayRegion]} calendar are marked in
              amber. Note names are listed in blue (green once done), with a{' '}
              <code>+N</code> when a day has more notes than fit.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setInfoOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(selectedDay)}
        onClose={() => setSelectedDay(null)}
        fullWidth
        fullScreen={!isDesktop}
        maxWidth="sm"
      >
        <DialogTitle>
          {selectedDay ? formatDayHeading(selectedDay) : ''}
          {selectedHoliday ? (
            <Typography
              variant="caption"
              component="span"
              sx={{
                display: 'block',
                mt: 0.25,
                color: 'warning.main',
                fontWeight: 500,
              }}
            >
              {selectedHoliday}
            </Typography>
          ) : null}
        </DialogTitle>
        <DialogContent dividers={selectedEntries.length > 0}>
          {selectedEntries.length === 0 ? (
            <Stack
              alignItems="center"
              spacing={1}
              sx={{ py: 4, textAlign: 'center' }}
            >
              <EventOutlinedIcon
                sx={{ fontSize: 40, color: 'text.secondary', opacity: 0.6 }}
              />
              <Typography color="text.secondary">
                No notes on this day yet.
              </Typography>
            </Stack>
          ) : (
            <Stack
              divider={<Divider flexItem />}
              sx={{ py: 0.25 }}
            >
              {selectedEntries.map((entry) => (
                <ButtonBase
                  key={entry.note.id}
                  onClick={() => openNote(entry.note.id)}
                  sx={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 1.25,
                    width: '100%',
                    px: 0.75,
                    py: 1.25,
                    borderRadius: '8px',
                    textAlign: 'left',
                    '&:hover': { bgcolor: 'action.hover' },
                  }}
                >
                  <Box
                    sx={{
                      flex: '0 0 auto',
                      minWidth: 58,
                      pt: 0.2,
                      fontSize: { xs: 13, sm: 12 },
                      fontWeight: 600,
                      color: entry.info.hasTime
                        ? 'primary.main'
                        : 'text.secondary',
                    }}
                  >
                    {entry.info.dayLabel}
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={0.75}
                    >
                      <Typography
                        noWrap
                        sx={{ fontWeight: 600, minWidth: 0 }}
                      >
                        {entry.note.title || 'Untitled note'}
                      </Typography>
                      {isDoneNote(entry.note) ? (
                        <CheckCircleOutlineRoundedIcon
                          sx={{ fontSize: 15, color: 'success.main' }}
                        />
                      ) : null}
                    </Stack>
                    {entry.note.plain.trim() ? (
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          mt: 0.25,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {excerpt(entry.note, 140)}
                      </Typography>
                    ) : null}
                    <Typography
                      variant="caption"
                      sx={{
                        display: 'block',
                        mt: 0.4,
                        fontFamily: '"Roboto Mono", monospace',
                        color: 'text.secondary',
                      }}
                    >
                      {entry.info.tag}
                    </Typography>
                    {entry.info.isPeriod && entry.info.periodDayCount ? (
                      <Typography
                        variant="caption"
                        sx={{ display: 'block', mt: 0.2, color: 'text.secondary' }}
                      >
                        {entry.info.periodLabel} · day{' '}
                        {entry.info.periodDayIndex} of{' '}
                        {entry.info.periodDayCount}
                      </Typography>
                    ) : null}
                  </Box>
                </ButtonBase>
              ))}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setSelectedDay(null)}>Close</Button>
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={() => void createForDay()}
            disabled={!selectedDay}
          >
            New note on this day
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity="error"
          variant="filled"
          onClose={() => setToast(null)}
          sx={{ borderRadius: '8px' }}
        >
          {toast}
        </Alert>
      </Snackbar>
    </Box>
  );
}
