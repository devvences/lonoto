import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Box,
  Dialog,
  IconButton,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded';
import ZoomOutRoundedIcon from '@mui/icons-material/ZoomOutRounded';
import FitScreenRoundedIcon from '@mui/icons-material/FitScreenRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import { copyText } from '../lib/clipboard';

export interface LightboxImage {
  src: string;
  alt: string;
  occurrence: number;
}

export type LightboxMedia =
  | { type: 'image'; images: LightboxImage[]; index: number }
  | { type: 'code'; html: string; text: string; language?: string };

interface NoteLightboxProps {
  media: LightboxMedia | null;
  onClose: () => void;
  /** Opens the annotator for the displayed image. */
  onAnnotate?: (media: LightboxImage) => void;
  /** Moves to another image when the note contains several. */
  onNavigate?: (index: number) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const SWIPE_NAV_DISTANCE = 56;
const SWIPE_FLICK_DISTANCE = 24;
const SWIPE_FLICK_MS = 320;

interface Point {
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export default function NoteLightbox({
  media,
  onClose,
  onAnnotate,
  onNavigate,
}: NoteLightboxProps) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [swipeOffset, setSwipeOffset] = useState(0);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    id: number;
    x: number;
    y: number;
    panX: number;
    panY: number;
  } | null>(null);
  const touchRef = useRef(new Map<number, Point>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const swipeRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    startedAt: number;
  } | null>(null);
  const suppressDragRef = useRef(false);

  const images = media?.type === 'image' ? media.images : [];
  const imageIndex = media?.type === 'image' ? media.index : 0;
  const currentImage =
    media?.type === 'image' ? (images[imageIndex] ?? null) : null;
  const isImage = Boolean(currentImage);

  useEffect(() => {
    if (!media) setCopied(false);
  }, [media]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // Every newly opened image starts fitted to the window.
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDragging(false);
    setImageReady(false);
    setSwipeOffset(0);
    dragRef.current = null;
    touchRef.current.clear();
    pinchRef.current = null;
    swipeRef.current = null;
    suppressDragRef.current = false;
  }, [media]);

  // Keep the pan inside the scaled image whenever the zoom changes.
  useEffect(() => {
    if (!isImage) return;
    if (zoom <= MIN_ZOOM) {
      setPan((value) =>
        value.x === 0 && value.y === 0 ? value : { x: 0, y: 0 },
      );
      return;
    }
    if (!imageReady) return;
    const viewport = viewportRef.current;
    const image = imageRef.current;
    if (!viewport || !image) return;
    const limitX = Math.max(
      0,
      (image.offsetWidth * zoom - viewport.clientWidth) / 2,
    );
    const limitY = Math.max(
      0,
      (image.offsetHeight * zoom - viewport.clientHeight) / 2,
    );
    setPan((value) => {
      const x = clamp(value.x, -limitX, limitX);
      const y = clamp(value.y, -limitY, limitY);
      return x === value.x && y === value.y ? value : { x, y };
    });
  }, [zoom, isImage, imageReady]);

  // Left/right arrows step through the images in the note.
  useEffect(() => {
    if (media?.type !== 'image' || media.images.length <= 1) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' && media.index > 0) {
        event.preventDefault();
        onNavigate?.(media.index - 1);
      } else if (
        event.key === 'ArrowRight' &&
        media.index < media.images.length - 1
      ) {
        event.preventDefault();
        onNavigate?.(media.index + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [media, onNavigate]);

  // Wheel zooming needs a native listener so the page behind the modal does
  // not scroll while the pointer is over the viewer. The dialog content mounts
  // after the first render, so the listener is attached from a callback ref.
  const handleWheel = useCallback((event: WheelEvent) => {
    event.preventDefault();
    // Scale with the wheel delta so trackpads (many small deltas) do not race
    // to the maximum zoom while a mouse wheel still moves in useful steps.
    const factor = clamp(Math.exp(-event.deltaY * 0.0015), 0.8, 1.25);
    setZoom((value) => clamp(value * factor, MIN_ZOOM, MAX_ZOOM));
  }, []);

  const setViewport = useCallback(
    (node: HTMLDivElement | null) => {
      if (viewportRef.current) {
        viewportRef.current.removeEventListener('wheel', handleWheel);
      }
      viewportRef.current = node;
      if (node) node.addEventListener('wheel', handleWheel, { passive: false });
    },
    [handleWheel],
  );

  const zoomBy = useCallback((factor: number) => {
    setZoom((value) => clamp(value * factor, MIN_ZOOM, MAX_ZOOM));
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isImage) return;

    if (event.pointerType === 'touch') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic pointers cannot always be captured; gestures still work.
      }
      touchRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      if (touchRef.current.size >= 2) {
        const [first, second] = Array.from(touchRef.current.values());
        pinchRef.current = {
          distance: Math.max(1, distance(first, second)),
          zoom,
        };
        dragRef.current = null;
        swipeRef.current = null;
        setSwipeOffset(0);
        setDragging(false);
        suppressDragRef.current = true;
        return;
      }
      if (suppressDragRef.current) return;
    }

    if (zoom <= MIN_ZOOM) {
      if (images.length > 1 && onNavigate) {
        if (event.pointerType !== 'touch') {
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // Without capture the swipe still works inside the viewport.
          }
        }
        swipeRef.current = {
          id: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startedAt: performance.now(),
        };
      }
      return;
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Dragging still works while the pointer stays over the image.
    }
    dragRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' && touchRef.current.has(event.pointerId)) {
      touchRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
    }

    const pinch = pinchRef.current;
    if (pinch && touchRef.current.size >= 2) {
      const [first, second] = Array.from(touchRef.current.values());
      const ratio = distance(first, second) / pinch.distance;
      setZoom(clamp(pinch.zoom * ratio, MIN_ZOOM, MAX_ZOOM));
      return;
    }

    const swipe = swipeRef.current;
    if (swipe && swipe.id === event.pointerId) {
      const dx = event.clientX - swipe.startX;
      const dy = event.clientY - swipe.startY;
      const canMove =
        (dx < 0 && imageIndex < images.length - 1) ||
        (dx > 0 && imageIndex > 0);
      if (Math.abs(dx) > Math.abs(dy) && canMove) {
        // Let the image follow the finger a little, with resistance at the
        // edges, before deciding whether the swipe should switch images.
        setSwipeOffset(clamp(dx * 0.8, -140, 140));
      } else {
        setSwipeOffset(0);
      }
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const viewport = viewportRef.current;
    const image = imageRef.current;
    if (!viewport || !image) return;
    const limitX = Math.max(
      0,
      (image.offsetWidth * zoom - viewport.clientWidth) / 2,
    );
    const limitY = Math.max(
      0,
      (image.offsetHeight * zoom - viewport.clientHeight) / 2,
    );
    setPan({
      x: clamp(drag.panX + (event.clientX - drag.x), -limitX, limitX),
      y: clamp(drag.panY + (event.clientY - drag.y), -limitY, limitY),
    });
  };

  const releasePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const swipe =
      swipeRef.current?.id === event.pointerId ? swipeRef.current : null;
    if (swipe) {
      swipeRef.current = null;
      setSwipeOffset(0);
      if (event.type === 'pointerup') {
        const dx = event.clientX - swipe.startX;
        const dy = event.clientY - swipe.startY;
        const elapsed = performance.now() - swipe.startedAt;
        const horizontal = Math.abs(dx) > Math.abs(dy) * 1.4;
        const farEnough =
          Math.abs(dx) >= SWIPE_NAV_DISTANCE ||
          (Math.abs(dx) >= SWIPE_FLICK_DISTANCE && elapsed <= SWIPE_FLICK_MS);
        if (horizontal && farEnough) {
          if (dx < 0 && imageIndex < images.length - 1) {
            onNavigate?.(imageIndex + 1);
          } else if (dx > 0 && imageIndex > 0) {
            onNavigate?.(imageIndex - 1);
          }
        }
      }
    }
    if (event.pointerType === 'touch') {
      touchRef.current.delete(event.pointerId);
      if (touchRef.current.size < 2) pinchRef.current = null;
      if (touchRef.current.size === 0) suppressDragRef.current = false;
    }
    if (dragRef.current?.id === event.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  };

  const toggleZoom = () => {
    if (zoom > MIN_ZOOM) {
      resetZoom();
    } else {
      setZoom(2);
    }
  };

  const canGoBack = imageIndex > 0;
  const canGoNext = imageIndex < images.length - 1;
  const showNav = media?.type === 'image' && images.length > 1;

  const copyCode = async () => {
    if (media?.type !== 'code') return;
    const copied = await copyText(media.text);
    // Clipboard access can be denied; the code stays selectable either way.
    if (copied) setCopied(true);
  };

  const language =
    media?.type === 'code' && media.language && media.language !== 'plain'
      ? media.language.toUpperCase()
      : 'CODE';

  return (
    <Dialog
      open={Boolean(media)}
      onClose={onClose}
      maxWidth={media?.type === 'code' ? 'md' : false}
      fullWidth={media?.type === 'code'}
      aria-label={media?.type === 'code' ? 'Code preview' : 'Image preview'}
      slotProps={{
        paper: {
          'aria-label':
            media?.type === 'code' ? 'Code preview' : 'Image preview',
          sx:
            media?.type === 'image'
              ? {
                  bgcolor: 'transparent',
                  backgroundImage: 'none',
                  boxShadow: 'none',
                  overflow: 'visible',
                  m: 2,
                }
              : {
                  bgcolor: theme.palette.surfaceContainerHigh,
                  backgroundImage: 'none',
                  borderRadius: '24px',
                  overflow: 'hidden',
                },
        },
      }}
    >
      {media?.type === 'image' && currentImage ? (
        <>
          <Stack
            direction="row"
            spacing={1}
            sx={{ position: 'fixed', top: 16, right: 16, zIndex: 1 }}
          >
            {onAnnotate ? (
              <Tooltip title="Annotate image">
                <IconButton
                  aria-label="Annotate image"
                  onClick={() => {
                    onAnnotate(currentImage);
                  }}
                  sx={{
                    color: '#fff',
                    bgcolor: 'rgba(8, 12, 20, 0.62)',
                    '&:hover': { bgcolor: 'rgba(8, 12, 20, 0.85)' },
                  }}
                >
                  <EditRoundedIcon />
                </IconButton>
              </Tooltip>
            ) : null}
            <IconButton
              aria-label="Close image preview"
              onClick={onClose}
              sx={{
                color: '#fff',
                bgcolor: 'rgba(8, 12, 20, 0.62)',
                '&:hover': { bgcolor: 'rgba(8, 12, 20, 0.85)' },
              }}
            >
              <CloseRoundedIcon />
            </IconButton>
          </Stack>

          {showNav ? (
            <>
              <Tooltip title="Previous image">
                <span>
                  <IconButton
                    aria-label="Previous image"
                    onClick={() => onNavigate?.(imageIndex - 1)}
                    disabled={!canGoBack}
                    sx={{
                      position: 'fixed',
                      left: { xs: 8, sm: 24 },
                      top: '50%',
                      transform: 'translateY(-50%)',
                      zIndex: 2,
                      color: '#fff',
                      bgcolor: 'rgba(8, 12, 20, 0.62)',
                      '&:hover': { bgcolor: 'rgba(8, 12, 20, 0.85)' },
                      '&.Mui-disabled': {
                        color: 'rgba(255, 255, 255, 0.3)',
                        bgcolor: 'rgba(8, 12, 20, 0.32)',
                      },
                    }}
                  >
                    <ChevronLeftRoundedIcon />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Next image">
                <span>
                  <IconButton
                    aria-label="Next image"
                    onClick={() => onNavigate?.(imageIndex + 1)}
                    disabled={!canGoNext}
                    sx={{
                      position: 'fixed',
                      right: { xs: 8, sm: 24 },
                      top: '50%',
                      transform: 'translateY(-50%)',
                      zIndex: 2,
                      color: '#fff',
                      bgcolor: 'rgba(8, 12, 20, 0.62)',
                      '&:hover': { bgcolor: 'rgba(8, 12, 20, 0.85)' },
                      '&.Mui-disabled': {
                        color: 'rgba(255, 255, 255, 0.3)',
                        bgcolor: 'rgba(8, 12, 20, 0.32)',
                      },
                    }}
                  >
                    <ChevronRightRoundedIcon />
                  </IconButton>
                </span>
              </Tooltip>
            </>
          ) : null}

          <Box
            ref={setViewport}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={releasePointer}
            onPointerCancel={releasePointer}
            onLostPointerCapture={releasePointer}
            onDoubleClick={toggleZoom}
            aria-label="Zoomable image viewer"
            sx={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 'min(90vw, 1600px)',
              height: '86vh',
              overflow: 'hidden',
              touchAction: 'none',
              userSelect: 'none',
              cursor:
                zoom > MIN_ZOOM
                  ? dragging
                    ? 'grabbing'
                    : 'grab'
                  : 'zoom-in',
            }}
          >
            <Box
              component="img"
              ref={imageRef}
              src={currentImage.src}
              alt={currentImage.alt || 'Note image'}
              draggable={false}
              onLoad={() => setImageReady(true)}
              sx={{
                display: 'block',
                maxWidth: '100%',
                maxHeight: '100%',
                width: 'auto',
                height: 'auto',
                objectFit: 'contain',
                borderRadius: '12px',
                bgcolor: 'background.paper',
                boxShadow: '0 28px 90px rgba(0, 0, 0, 0.6)',
                pointerEvents: 'none',
                transform: `translate(${pan.x + (zoom <= MIN_ZOOM ? swipeOffset : 0)}px, ${pan.y}px) scale(${zoom})`,
                opacity:
                  zoom <= MIN_ZOOM
                    ? Math.max(0.55, 1 - Math.abs(swipeOffset) / 360)
                    : 1,
                willChange: 'transform, opacity',
              }}
            />
          </Box>

          <Stack
            direction="row"
            spacing={0.5}
            alignItems="center"
            sx={{
              position: 'fixed',
              bottom: 16,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 1,
              px: 0.75,
              py: 0.25,
              borderRadius: 999,
              color: '#fff',
              bgcolor: 'rgba(8, 12, 20, 0.72)',
              backdropFilter: 'blur(10px)',
              '& .MuiIconButton-root': {
                color: '#fff',
                '&.Mui-disabled': { color: 'rgba(255, 255, 255, 0.35)' },
              },
            }}
          >
            {showNav ? (
              <Typography
                variant="caption"
                sx={{
                  minWidth: 36,
                  textAlign: 'center',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {imageIndex + 1} / {images.length}
              </Typography>
            ) : null}
            <Tooltip title="Zoom out">
              <span>
                <IconButton
                  size="small"
                  aria-label="Zoom out"
                  onClick={() => zoomBy(0.8)}
                  disabled={zoom <= MIN_ZOOM}
                >
                  <ZoomOutRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Typography
              variant="caption"
              sx={{
                minWidth: 42,
                textAlign: 'center',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {Math.round(zoom * 100)}%
            </Typography>
            <Tooltip title="Zoom in">
              <span>
                <IconButton
                  size="small"
                  aria-label="Zoom in"
                  onClick={() => zoomBy(1.25)}
                  disabled={zoom >= MAX_ZOOM}
                >
                  <ZoomInRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Fit image to the window">
              <span>
                <IconButton
                  size="small"
                  aria-label="Reset zoom"
                  onClick={resetZoom}
                  disabled={zoom <= MIN_ZOOM}
                >
                  <FitScreenRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        </>
      ) : media?.type === 'code' ? (
        <Box>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{
              px: 2,
              py: 1.1,
              borderBottom: 1,
              borderColor: 'divider',
            }}
          >
            <Typography
              variant="subtitle2"
              sx={{ fontWeight: 500, letterSpacing: '0.08em' }}
            >
              {language}
            </Typography>
            <Stack direction="row" spacing={0.5}>
              <Tooltip title={copied ? 'Copied' : 'Copy code'}>
                <IconButton
                  size="small"
                  aria-label="Copy code"
                  onClick={() => void copyCode()}
                >
                  {copied ? (
                    <CheckRoundedIcon fontSize="small" />
                  ) : (
                    <ContentCopyRoundedIcon fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
              <IconButton
                size="small"
                aria-label="Close code preview"
                onClick={onClose}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Stack>
          <Box
            className="note-content"
            sx={{
              p: 2,
              maxHeight: '72vh',
              overflow: 'auto',
              '& .editor-code': {
                m: 0,
                maxHeight: 'none',
                overflow: 'visible',
                fontSize: 13.5,
              },
            }}
          >
            <code
              className="editor-code"
              dangerouslySetInnerHTML={{ __html: media.html }}
            />
          </Box>
        </Box>
      ) : null}
    </Dialog>
  );
}
