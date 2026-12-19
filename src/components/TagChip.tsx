import { Box, Chip, alpha, useTheme } from '@mui/material';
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
  /** Display text when it should differ from the raw tag. */
  label?: string;
  /** Draw the chip in the primary colour, used for notes coming up soon. */
  emphasis?: boolean;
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
  label,
  emphasis = false,
  pinned = false,
  onTogglePin,
  size = 'small',
}: TagChipProps) {
  const theme = useTheme();
  const color = emphasis ? theme.palette.primary.main : tagColor(tag);
  const text = label ?? tag;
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
          text
        ) : (
          <>
            {text}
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
        borderColor: selected
          ? 'transparent'
          : emphasis
            ? alpha(color, 0.5)
            : theme.palette.outlineVariant,
        bgcolor: selected
          ? theme.palette.secondaryContainer
          : emphasis
            ? alpha(color, 0.12)
            : 'transparent',
        color: selected
          ? theme.palette.onSecondaryContainer
          : 'text.primary',
        fontWeight: selected || emphasis ? 500 : 400,
        transition:
          'background-color 120ms ease, border-color 120ms ease',
        '& .MuiChip-icon': {
          color: selected
            ? theme.palette.onSecondaryContainer
            : color,
        },
        '& .MuiChip-deleteIcon': {
          color: selected
            ? theme.palette.onSecondaryContainer
            : pinned
              ? color
              : 'text.secondary',
          '&:hover': {
            color: selected
              ? theme.palette.onSecondaryContainer
              : pinned
                ? color
                : 'text.primary',
          },
        },
        '&:hover': {
          bgcolor: selected
            ? theme.palette.secondaryContainer
            : alpha(color, 0.12),
          borderColor: selected ? 'transparent' : color,
        },
      }}
    />
  );
}
