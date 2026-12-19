import { useEffect, useRef, useState } from 'react';
import {
  alpha,
  Box,
  Button,
  Divider,
  Paper,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import ClearAllRoundedIcon from '@mui/icons-material/ClearAllRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import type { TagMatchMode } from '../types';
import type { TagStat } from '../lib/tags';
import { usePinnedTags } from '../hooks/usePinnedTags';
import TagChip from './TagChip';

interface TagDockProps {
  stats: TagStat[];
  selected: string[];
  mode: TagMatchMode;
  totalCount: number;
  filteredCount: number;
  onToggle: (tag: string) => void;
  onClear: () => void;
  onModeChange: (mode: TagMatchMode) => void;
}

export default function TagDock({
  stats,
  selected,
  mode,
  totalCount,
  filteredCount,
  onToggle,
  onClear,
  onModeChange,
}: TagDockProps) {
  const theme = useTheme();
  const { pinnedTags, togglePinnedTag } = usePinnedTags();
  const selectedSet = new Set(selected);
  const pinnedSet = new Set(pinnedTags);
  const known = new Set(stats.map((stat) => stat.tag));
  const allTags: TagStat[] = [
    ...stats,
    ...selected
      .filter((tag) => !known.has(tag))
      .map((tag) => ({ tag, count: 0 })),
  ];
  const byTag = new Map(allTags.map((stat) => [stat.tag, stat]));
  // Favourites keep their pin order and sit at the front of the dock, so they
  // stay visible in the two-row layout without expanding it.
  const display: TagStat[] = [
    ...pinnedTags
      .map((tag) => byTag.get(tag))
      .filter((stat): stat is TagStat => Boolean(stat)),
    ...allTags.filter((stat) => !pinnedSet.has(stat.tag)),
  ];

  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const tagSignature = display
    .map((stat) => `${stat.tag}:${stat.count}`)
    .join('|');

  // The dock floats over the board, so the board reserves room for it. Publish
  // its real height (which changes with the number of rows, the safe-area
  // inset and the expanded state) instead of guessing one value.
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return;
    const publish = () => {
      document.documentElement.style.setProperty(
        '--tag-dock-height',
        `${paper.offsetHeight}px`,
      );
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(paper);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--tag-dock-height');
    };
  }, []);

  // Only offer the "show all" control when the two rows really hide tags.
  useEffect(() => {
    const row = rowRef.current;
    if (!row || expanded) return;

    const measure = () =>
      setOverflowing(
        row.scrollHeight > row.clientHeight + 1 ||
          row.scrollWidth > row.clientWidth + 1,
      );
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [expanded, tagSignature]);

  const canExpand = overflowing || expanded;

  const chips =
    display.length === 0 ? (
      <Typography variant="caption" color="text.secondary">
        Add tags to a note and they will show up here.
      </Typography>
    ) : (
      display.map((stat) => (
        <Box key={stat.tag} sx={{ flex: '0 0 auto' }}>
          <TagChip
            tag={stat.tag}
            count={stat.count}
            selected={selectedSet.has(stat.tag)}
            onClick={() => onToggle(stat.tag)}
            pinned={pinnedSet.has(stat.tag)}
            onTogglePin={() => togglePinnedTag(stat.tag)}
          />
        </Box>
      ))
    );

  return (
    <Paper
      ref={paperRef}
      square
      elevation={0}
      sx={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: theme.zIndex.appBar,
        borderTop: `1px solid ${theme.palette.outlineVariant}`,
        bgcolor: theme.palette.surfaceContainer,
        backdropFilter: 'blur(12px)',
        pb: 'env(safe-area-inset-bottom)',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: expanded ? 'wrap' : 'nowrap',
          alignItems: 'center',
          columnGap: { xs: 0.75, sm: 1.25 },
          rowGap: 0.75,
          px: { xs: 1.25, sm: 2.5, md: 4 },
          py: { xs: 0.5, sm: 1.1 },
          minHeight: { xs: 44, sm: 58 },
        }}
      >
        {canExpand ? (
          <Tooltip
            title={
              expanded ? 'Show the tag row again' : 'Show every tag at once'
            }
          >
            <Button
              size="small"
              variant="text"
              aria-expanded={expanded}
              aria-controls="tag-dock-list"
              aria-label={`Tags (${stats.length}), ${
                expanded ? 'show less' : 'show all'
              }`}
              onClick={() => setExpanded((value) => !value)}
              startIcon={<LocalOfferOutlinedIcon sx={{ fontSize: 18 }} />}
              endIcon={
                expanded ? (
                  <KeyboardArrowDownRoundedIcon sx={{ fontSize: 18 }} />
                ) : (
                  <KeyboardArrowUpRoundedIcon sx={{ fontSize: 18 }} />
                )
              }
              sx={{
                flex: '0 0 auto',
                whiteSpace: 'nowrap',
                fontSize: 12,
                fontWeight: 500,
                px: 1,
                py: 0.25,
                minWidth: 0,
                color: 'text.secondary',
                '&:hover': {
                  color: 'text.primary',
                  bgcolor: alpha(theme.palette.onSurface, 0.08),
                },
                '& .MuiButton-startIcon': { mr: 0.5 },
                '& .MuiButton-endIcon': { ml: 0.25 },
              }}
            >
              Tags
              <Box
                component="span"
                sx={{ display: { xs: 'none', sm: 'inline' } }}
              >
                {' '}
                ({stats.length})
              </Box>
            </Button>
          </Tooltip>
        ) : (
          <Stack
            direction="row"
            alignItems="center"
            spacing={0.75}
            sx={{ flex: '0 0 auto', color: 'text.secondary' }}
          >
            <LocalOfferOutlinedIcon sx={{ fontSize: 18 }} />
            <Typography
              variant="caption"
              sx={{ fontWeight: 500, whiteSpace: 'nowrap' }}
            >
              Tags
              <Box
                component="span"
                sx={{ display: { xs: 'none', sm: 'inline' } }}
              >
                {' '}
                ({stats.length})
              </Box>
            </Typography>
          </Stack>
        )}

        {expanded ? <Box sx={{ flex: 1 }} /> : null}

        {!expanded ? (
          <Box
            sx={{
              position: 'relative',
              flex: 1,
              minWidth: 0,
              display: 'flex',
            }}
          >
            <Box
              ref={rowRef}
              id="tag-dock-list"
              className="hide-scrollbar"
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                alignContent: 'flex-start',
                gap: 0.75,
                flex: 1,
                minWidth: 0,
                py: { xs: 0, sm: 0.4 },
                // Show up to two rows of chips at every size. Phones used to
                // scroll sideways, which hid most tags behind the left edge;
                // wrapping keeps the pinned and most-used tags in view. More
                // tags than fit are revealed by the "Tags" expand control.
                maxHeight: 61,
                overflow: 'hidden',
              }}
            >
              {chips}
            </Box>
          </Box>
        ) : null}

        {selected.length > 1 ? (
          <Tooltip
            title={
              mode === 'all'
                ? 'Showing notes that have every selected tag. Click to match any tag.'
                : 'Showing notes that have at least one selected tag. Click to match all tags.'
            }
          >
            <Button
              size="small"
              variant="text"
              onClick={() => onModeChange(mode === 'all' ? 'any' : 'all')}
              sx={{
                flex: '0 0 auto',
                whiteSpace: 'nowrap',
                fontSize: 12,
                px: 1,
                minWidth: 0,
                color: 'text.secondary',
              }}
            >
              Match {mode === 'all' ? 'all' : 'any'}
            </Button>
          </Tooltip>
        ) : null}

        {selected.length > 0 ? (
          <>
            <Divider orientation="vertical" flexItem sx={{ my: 0.75 }} />
            <Stack
              direction="row"
              alignItems="center"
              spacing={0.5}
              sx={{ flex: '0 0 auto' }}
            >
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ whiteSpace: 'nowrap', display: { xs: 'none', sm: 'block' } }}
              >
                {filteredCount} of {totalCount}
              </Typography>
              <Tooltip title="Clear tag filters">
                <Button
                  size="small"
                  startIcon={<ClearAllRoundedIcon sx={{ fontSize: 17 }} />}
                  onClick={onClear}
                  sx={{ whiteSpace: 'nowrap', minWidth: 0, px: 1.25 }}
                >
                  Clear
                </Button>
              </Tooltip>
            </Stack>
          </>
        ) : null}

        {expanded ? (
          <Box
            sx={{
              flexBasis: '100%',
              width: '100%',
              minWidth: 0,
              display: 'flex',
              pt: 0.2,
            }}
          >
            <Box
              ref={rowRef}
              id="tag-dock-list"
              className="tag-dock-expanded hide-scrollbar"
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                alignContent: 'flex-start',
                gap: 0.75,
                flex: 1,
                minWidth: 0,
                maxHeight: '34vh',
                overflowY: 'auto',
                pr: 0.5,
              }}
            >
              {chips}
            </Box>
          </Box>
        ) : null}
      </Box>
    </Paper>
  );
}
