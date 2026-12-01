import { Box, Chip, alpha } from '@mui/material';
import PushPinOutlinedIcon from '@mui/icons-material/PushPinOutlined';
import PushPinRoundedIcon from '@mui/icons-material/PushPinRounded';
import type { KeyboardEvent, MouseEvent, SyntheticEvent } from 'react';
import TagIcon from './TagIcon';
import { tagColor } from '../lib/tags';

interface TagChipProps {
  tag: string;
  count?: number;
  selected?: boolean;
  className?: string;
  title?: string;
  onClick?: (event: MouseEvent) => void;
  onDelete?: (event: SyntheticEvent) => void;
  /** Show a pin control and mark the chip as a favourite. */
  pinned?: boolean;
  onTogglePin?: (event: SyntheticEvent) => void;
  size?: 'small' | 'medium';
}

export default function TagChip({
  tag,
  count,
  selected = false,
  className,
  title,
  onClick,
  onDelete,
  pinned = false,
  onTogglePin,
  size = 'small',
}: TagChipProps) {
  const color = tagColor(tag);
  const pinning = Boolean(onTogglePin);
  const classes = [
    className,
    pinning ? 'tag-dock-chip' : null,
    pinned ? 'is-pinned' : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Chip
      className={classes}
      title={title}
      size={size}
      clickable={Boolean(onClick)}
      onClick={onClick}
      onDelete={
        pinning
          ? (event: SyntheticEvent) => {
              // MUI also calls onDelete for the Delete/Backspace keys. In the
              // dock the control pins the tag, so only react to pointer clicks.
              if (event.type === 'click') onTogglePin?.(event);
            }
          : onDelete
      }
      deleteIcon={
        pinning ? (
          <Box
            component="span"
            title={pinned ? `Unpin ${tag}` : `Pin ${tag}`}
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 16,
              height: 16,
            }}
          >
            {pinned ? (
              <PushPinRoundedIcon sx={{ fontSize: 14 }} />
            ) : (
              <PushPinOutlinedIcon sx={{ fontSize: 14 }} />
            )}
          </Box>
        ) : undefined
      }
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (!onDelete || pinning) return;
        if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault();
          event.stopPropagation();
          onDelete(event);
        }
      }}
      icon={<TagIcon tag={tag} sx={{ fontSize: size === 'small' ? 15 : 17 }} />}
      label={
        count === undefined ? (
          tag
        ) : (
          <>
            {tag}
            <Box
              component="span"
              className="tag-dock-count"
              sx={{ display: { xs: 'none', sm: 'inline' } }}
            >
              {' '}
              ({count})
            </Box>
          </>
        )
      }
      aria-pressed={onClick ? selected : undefined}
      sx={{
        border: '1px solid',
        borderColor: selected ? color : alpha(color, 0.3),
        bgcolor: selected ? color : alpha(color, 0.08),
        color: selected ? '#221607' : 'text.primary',
        fontWeight: selected ? 700 : 550,
        transition: 'background-color 120ms ease, border-color 120ms ease',
        '& .MuiChip-icon': {
          color: selected ? '#221607' : color,
        },
        '& .MuiChip-deleteIcon': {
          color: selected
            ? 'rgba(34,22,7,0.65)'
            : pinned
              ? color
              : 'text.secondary',
          '&:hover': {
            color: selected ? '#221607' : pinned ? color : 'text.primary',
          },
        },
        '&:hover': {
          bgcolor: selected ? color : alpha(color, 0.16),
          borderColor: color,
        },
      }}
    />
  );
}
