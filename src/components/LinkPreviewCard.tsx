import { useState, type MouseEvent } from 'react';
import { alpha, Box, IconButton, Tooltip, Typography, useTheme } from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import type { LinkPreview } from '../types';
import { domainOf } from '../lib/url';

interface LinkPreviewCardProps {
  link: LinkPreview;
  /** Called when the saved URL is opened, for on-device usage learning. */
  onOpen?: () => void;
  /** Opens the preview panel again to edit the components. */
  onEdit?: () => void;
}

function safeHref(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return /^(https?|mailto|tel):$/i.test(parsed.protocol)
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Rich preview for a note tagged `link`: banner image, domain, title and
 * description, in the style of a social link card. Previews are saved when the
 * tag is added and can be adjusted later in the link preview panel.
 */
export default function LinkPreviewCard({
  link,
  onOpen,
  onEdit,
}: LinkPreviewCardProps) {
  const theme = useTheme();
  const [imageFailed, setImageFailed] = useState(false);
  const href = safeHref(link.url);
  const domain = domainOf(link.url) || link.siteName;
  const title = link.title.trim() || link.url;
  const showImage = Boolean(link.image) && !imageFailed;

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    onOpen?.();
  };

  const handleEdit = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onEdit?.();
  };

  const content = (
    <>
      {showImage ? (
        <Box
          component="img"
          src={link.image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          sx={{
            display: 'block',
            width: '100%',
            aspectRatio: '1.91 / 1',
            objectFit: 'cover',
            bgcolor: alpha(theme.palette.text.primary, 0.06),
          }}
        />
      ) : null}

      <Box sx={{ px: 1.6, py: 1.25 }}>
        {domain ? (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{
              display: 'block',
              mb: 0.3,
              fontSize: 11.5,
              lineHeight: 1.3,
              overflowWrap: 'anywhere',
            }}
          >
            {domain}
          </Typography>
        ) : null}

        <Typography
          component="div"
          sx={{
            color: 'text.primary',
            fontWeight: 700,
            fontSize: { xs: 14.5, sm: 15.5 },
            lineHeight: 1.35,
            letterSpacing: '-0.01em',
            overflowWrap: 'anywhere',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {title}
        </Typography>

        {link.description ? (
          <Typography
            component="div"
            color="text.secondary"
            sx={{
              mt: 0.55,
              fontSize: 12.5,
              lineHeight: 1.45,
              overflowWrap: 'anywhere',
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {link.description}
          </Typography>
        ) : null}
      </Box>
    </>
  );

  const surfaceSx = {
    position: 'relative',
    display: 'block',
    overflow: 'hidden',
    borderRadius: 1.5,
    border: `1px solid ${theme.palette.divider}`,
    bgcolor:
      theme.palette.mode === 'dark'
        ? alpha(theme.palette.common.white, 0.035)
        : alpha(theme.palette.common.black, 0.022),
    color: 'inherit',
    textDecoration: 'none',
    transition: 'border-color 140ms ease, background-color 140ms ease',
    '&:hover': {
      borderColor: alpha(theme.palette.primary.main, 0.5),
      bgcolor:
        theme.palette.mode === 'dark'
          ? alpha(theme.palette.common.white, 0.06)
          : alpha(theme.palette.common.black, 0.04),
    },
  } as const;

  return (
    <Box className="note-link-preview" sx={surfaceSx}>
      {href ? (
        <Box
          component="a"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleClick}
          sx={{ display: 'block', color: 'inherit', textDecoration: 'none' }}
        >
          {content}
        </Box>
      ) : (
        <Box>{content}</Box>
      )}

      {onEdit ? (
        <Tooltip title="Edit link preview">
          <IconButton
            aria-label="Edit link preview"
            size="small"
            onClick={handleEdit}
            sx={{
              position: 'absolute',
              top: 6,
              right: 6,
              zIndex: 3,
              width: 28,
              height: 28,
              pointerEvents: 'auto',
              color: 'text.secondary',
              bgcolor: alpha(theme.palette.background.paper, 0.88),
              backdropFilter: 'blur(6px)',
              border: `1px solid ${alpha(theme.palette.divider, 0.8)}`,
              '&:hover': {
                color: 'primary.main',
                bgcolor: 'background.paper',
              },
            }}
          >
            <EditOutlinedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      ) : null}
    </Box>
  );
}
