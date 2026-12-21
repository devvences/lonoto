import { useState, type ReactNode } from 'react';
import { Box, IconButton, Popover, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';

interface InfoHintProps {
  /** Accessible name for the button, e.g. "About suggestions". */
  label: string;
  /** Optional heading shown at the top of the popover. */
  title?: string;
  children: ReactNode;
  sx?: SxProps<Theme>;
}

/**
 * Material information button: replaces inline explanatory copy with a small
 * info icon that reveals the text in an anchored popover on click or tap.
 * A popover works on touch screens where hover-only tooltips do not.
 */
export default function InfoHint({
  label,
  title,
  children,
  sx,
}: InfoHintProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  return (
    <>
      <IconButton
        size="small"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open || undefined}
        onClick={(event) => {
          event.stopPropagation();
          setAnchorEl(event.currentTarget);
        }}
        sx={{
          p: 0.5,
          color: 'text.secondary',
          flex: '0 0 auto',
          ...sx,
        }}
      >
        <InfoOutlinedIcon sx={{ fontSize: 18 }} />
      </IconButton>
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        marginThreshold={12}
        slotProps={{
          paper: {
            role: 'dialog',
            'aria-label': title ?? label,
            sx: {
              mt: 0.5,
              p: 1.75,
              width: 'max-content',
              maxWidth: 'min(320px, calc(100vw - 32px))',
              borderRadius: '12px',
              bgcolor: (theme) => theme.palette.surfaceContainerHigh,
              border: (theme) => `1px solid ${theme.palette.outlineVariant}`,
              boxShadow:
                '0 4px 12px 2px rgba(0,0,0,0.18), 0 1px 3px rgba(0,0,0,0.22)',
            },
          },
        }}
      >
        {title ? (
          <Typography
            variant="subtitle2"
            sx={{ fontWeight: 500, mb: 0.5 }}
          >
            {title}
          </Typography>
        ) : null}
        <Box
          sx={{
            typography: 'body2',
            color: 'text.secondary',
            overflowWrap: 'anywhere',
            '& p': { m: 0 },
            '& p + p': { mt: 1 },
          }}
        >
          {children}
        </Box>
      </Popover>
    </>
  );
}
