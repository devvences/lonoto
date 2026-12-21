import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import TextFieldsRoundedIcon from '@mui/icons-material/TextFieldsRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded';
import ZoomInRoundedIcon from '@mui/icons-material/ZoomInRounded';
import ZoomOutRoundedIcon from '@mui/icons-material/ZoomOutRounded';
import FitScreenRoundedIcon from '@mui/icons-material/FitScreenRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import InfoHint from './InfoHint';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';

interface ImageAnnotatorDialogProps {
  open: boolean;
  src: string | null;
  alt?: string;
  onClose: () => void;
  /** Receives the flattened image as a data URL. */
  onSave: (src: string) => void;
}

type Tool = 'draw' | 'text';

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  color: string;
  width: number;
  points: Point[];
}

interface TextMark {
  x: number;
  y: number;
  value: string;
  color: string;
  size: number;
}

type Mark =
  | { type: 'stroke'; stroke: Stroke }
  | { type: 'text'; text: TextMark };

interface TextDraft {
  x: number;
  y: number;
  value: string;
}

const COLORS = [
  '#ff5a5f',
  '#ffb020',
  '#22c55e',
  '#38bdf8',
  '#a855f7',
  '#ffffff',
  '#111827',
];

const MAX_OUTPUT_DIMENSION = 2000;
const TEXT_FONT =
  'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

function paintStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const points = stroke.points;
  if (points.length === 0) return;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const middleX = (previous.x + current.x) / 2;
    const middleY = (previous.y + current.y) / 2;
    ctx.quadraticCurveTo(previous.x, previous.y, middleX, middleY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function paintText(ctx: CanvasRenderingContext2D, text: TextMark) {
  ctx.fillStyle = text.color;
  ctx.font = `600 ${text.size}px ${TEXT_FONT}`;
  ctx.textBaseline = 'top';
  ctx.fillText(text.value, text.x, text.y);
}

function paintMark(ctx: CanvasRenderingContext2D, mark: Mark) {
  if (mark.type === 'stroke') paintStroke(ctx, mark.stroke);
  else paintText(ctx, mark.text);
}

export default function ImageAnnotatorDialog({
  open,
  src,
  alt = '',
  onClose,
  onSave,
}: ImageAnnotatorDialogProps) {
  const theme = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const sourceImageRef = useRef<HTMLImageElement | null>(null);
  const marksRef = useRef<Mark[]>([]);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const textDraftRef = useRef<TextDraft | null>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  // Active touches, used to pan the zoomed image with two fingers. A single
  // finger keeps drawing (or placing text), which is the expected behaviour.
  const touchPointsRef = useRef(new Map<number, Point>());
  const panRef = useRef<{ lastX: number; lastY: number } | null>(null);
  const suppressDrawRef = useRef(false);

  const [imageSize, setImageSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [tool, setTool] = useState<Tool>('draw');
  const [color, setColor] = useState(COLORS[0]);
  const [brush, setBrush] = useState(6);
  const [fontSize, setFontSize] = useState(36);
  const [zoom, setZoom] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [revision, setRevision] = useState(0);
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  // Tick state used only to re-render the canvas after marks change.

  // Load the image once per opening so the canvas knows its natural size.
  useEffect(() => {
    if (!open || !src) return;
    let active = true;
    marksRef.current = [];
    currentStrokeRef.current = null;
    textDraftRef.current = null;
    sourceImageRef.current = null;
    touchPointsRef.current.clear();
    panRef.current = null;
    suppressDrawRef.current = false;
    setTextDraft(null);
    setImageSize(null);
    setLoaded(false);
    setError('');
    setSaving(false);
    setTool('draw');
    setColor(COLORS[0]);
    setBrush(6);
    setZoom(1);
    setFitScale(1);
    setRevision((value) => value + 1);

    const image = new Image();
    image.onload = () => {
      if (!active) return;
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      if (!width || !height) {
        setError('This image could not be opened for annotation.');
        return;
      }
      const availableWidth = Math.max(
        240,
        Math.min(window.innerWidth - 96, 1120),
      );
      const availableHeight = Math.max(240, window.innerHeight * 0.6);
      const fit = Math.max(
        0.05,
        Math.min(1, availableWidth / width, availableHeight / height),
      );

      sourceImageRef.current = image;
      setImageSize({ width, height });
      setFitScale(fit);
      setZoom(fit);
      setFontSize(Math.max(18, Math.round(Math.min(width, height) * 0.04)));
      setLoaded(true);
    };
    image.onerror = () => {
      if (active) setError('This image could not be opened for annotation.');
    };
    image.src = src;

    return () => {
      active = false;
      image.onload = null;
      image.onerror = null;
      if (sourceImageRef.current === image) sourceImageRef.current = null;
    };
  }, [open, src]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageSize) return;
    // MUI's Box does not forward the canvas width/height attributes, so set the
    // backing store here. Without this, annotations are drawn at 300×150 and
    // stretched to the image's aspect ratio.
    if (canvas.width !== imageSize.width) canvas.width = imageSize.width;
    if (canvas.height !== imageSize.height) canvas.height = imageSize.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const mark of marksRef.current) paintMark(ctx, mark);
    if (currentStrokeRef.current) paintStroke(ctx, currentStrokeRef.current);
  }, [imageSize]);

  useEffect(() => {
    redraw();
  }, [redraw, revision]);

  const textDraftOpen = textDraft !== null;

  useEffect(() => {
    if (!textDraftOpen) return;
    // Focus only when the draft first appears. Re-selecting on every keystroke
    // would select the text again and make the next key replace it.
    textInputRef.current?.focus();
  }, [textDraftOpen]);

  // Ctrl/⌘ + scroll zooms while a plain scroll pans the image. The dialog
  // content mounts after the first render, so attach from a callback ref.
  const handleWheel = useCallback((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const factor = Math.min(
      1.25,
      Math.max(0.8, Math.exp(-event.deltaY * 0.0015)),
    );
    setZoom((value) => Math.min(8, Math.max(0.05, value * factor)));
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

  const pointFromEvent = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ): Point | null => {
    if (!imageSize) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.min(
        imageSize.width,
        Math.max(0, ((event.clientX - rect.left) / rect.width) * imageSize.width),
      ),
      y: Math.min(
        imageSize.height,
        Math.max(
          0,
          ((event.clientY - rect.top) / rect.height) * imageSize.height,
        ),
      ),
    };
  };

  const commitTextDraft = useCallback(() => {
    const draft = textDraftRef.current;
    if (!draft) return;
    textDraftRef.current = null;
    setTextDraft(null);
    const value = draft.value.trim();
    if (!value) return;
    marksRef.current.push({
      type: 'text',
      text: { x: draft.x, y: draft.y, value, color, size: fontSize },
    });
    setRevision((value) => value + 1);
  }, [color, fontSize]);

  const handlePointerDown = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    const point = pointFromEvent(event);
    if (!point || !imageSize) return;
    event.preventDefault();

    if (event.pointerType === 'touch') {
      touchPointsRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
      if (touchPointsRef.current.size >= 2) {
        // A second finger turns the gesture into a pan, so discard the stroke
        // that the first finger had started.
        currentStrokeRef.current = null;
        redraw();
        suppressDrawRef.current = true;
        const points = Array.from(touchPointsRef.current.values());
        let x = 0;
        let y = 0;
        for (const item of points) {
          x += item.x;
          y += item.y;
        }
        panRef.current = { lastX: x / points.length, lastY: y / points.length };
        return;
      }
      if (suppressDrawRef.current) return;
    }

    if (tool === 'text') {
      if (textDraftRef.current) {
        commitTextDraft();
        return;
      }
      const draft = { ...point, value: '' };
      textDraftRef.current = draft;
      setTextDraft(draft);
      return;
    }

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or non-capturable pointers can still draw; capture is only
      // a convenience for strokes that leave the canvas.
    }
    currentStrokeRef.current = { color, width: brush, points: [point] };
    redraw();
  };

  const handlePointerMove = (
    event: ReactPointerEvent<HTMLCanvasElement>,
  ) => {
    if (event.pointerType === 'touch') {
      const tracked = touchPointsRef.current.get(event.pointerId);
      if (tracked) {
        touchPointsRef.current.set(event.pointerId, {
          x: event.clientX,
          y: event.clientY,
        });
      }
    }

    const pan = panRef.current;
    if (pan && touchPointsRef.current.size >= 2) {
      const points = Array.from(touchPointsRef.current.values());
      let x = 0;
      let y = 0;
      for (const item of points) {
        x += item.x;
        y += item.y;
      }
      const midX = x / points.length;
      const midY = y / points.length;
      const viewport = viewportRef.current;
      if (viewport) {
        viewport.scrollLeft -= midX - pan.lastX;
        viewport.scrollTop -= midY - pan.lastY;
      }
      panRef.current = { lastX: midX, lastY: midY };
      return;
    }

    if (suppressDrawRef.current) return;
    const stroke = currentStrokeRef.current;
    if (!stroke) return;
    const point = pointFromEvent(event);
    if (!point) return;
    const previous = stroke.points[stroke.points.length - 1];
    if (
      previous &&
      Math.hypot(point.x - previous.x, point.y - previous.y) < 0.6
    ) {
      return;
    }
    stroke.points.push(point);
    redraw();
  };

  const finishStroke = () => {
    const stroke = currentStrokeRef.current;
    if (!stroke) return;
    currentStrokeRef.current = null;
    if (stroke.points.length > 0) {
      marksRef.current.push({ type: 'stroke', stroke });
      setRevision((value) => value + 1);
    } else {
      redraw();
    }
  };

  const releasePointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'touch') {
      touchPointsRef.current.delete(event.pointerId);
      if (touchPointsRef.current.size < 2) panRef.current = null;
      // Resume drawing only once every finger has left the canvas, otherwise
      // the remaining finger would start an accidental stroke.
      if (touchPointsRef.current.size === 0) suppressDrawRef.current = false;
    }
    finishStroke();
  };

  const undo = () => {
    if (textDraftRef.current) {
      textDraftRef.current = null;
      setTextDraft(null);
      return;
    }
    if (marksRef.current.length === 0) return;
    marksRef.current.pop();
    setRevision((value) => value + 1);
  };

  const clearAll = () => {
    marksRef.current = [];
    currentStrokeRef.current = null;
    textDraftRef.current = null;
    setTextDraft(null);
    setRevision((value) => value + 1);
  };

  const zoomBy = (factor: number) => {
    setZoom((value) => Math.min(8, Math.max(0.05, value * factor)));
  };

  const handleSave = () => {
    if (!loaded || !src || saving) return;
    const image = sourceImageRef.current;
    if (!image || !imageSize) return;

    if (textDraftRef.current) commitTextDraft();

    // With no new marks there is nothing to flatten.
    if (marksRef.current.length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    setError('');
    try {
      const scale = Math.min(
        1,
        MAX_OUTPUT_DIMENSION / Math.max(imageSize.width, imageSize.height),
      );
      const output = document.createElement('canvas');
      output.width = Math.max(1, Math.round(imageSize.width * scale));
      output.height = Math.max(1, Math.round(imageSize.height * scale));
      const ctx = output.getContext('2d');
      if (!ctx) throw new Error('Canvas is unavailable.');
      ctx.drawImage(image, 0, 0, output.width, output.height);
      ctx.save();
      ctx.scale(scale, scale);
      for (const mark of marksRef.current) paintMark(ctx, mark);
      ctx.restore();

      let next = output.toDataURL('image/webp', 0.9);
      if (!next.startsWith('data:image/webp')) {
        next = output.toDataURL('image/jpeg', 0.9);
      }
      onSave(next);
      onClose();
    } catch (saveError) {
      console.error('Could not save the annotated image', saveError);
      setError(
        'Could not save the annotated image. If it came from another site, try a local copy.',
      );
    } finally {
      setSaving(false);
    }
  };

  const zoomPercent =
    fitScale > 0 ? Math.round((zoom / fitScale) * 100) : 100;
  const showTextSize = tool === 'text';
  const markCount = marksRef.current.length;

  return (
    <Dialog
      open={open && Boolean(src)}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      aria-labelledby="annotate-image-title"
    >
      <DialogTitle
        id="annotate-image-title"
        sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1 }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" alignItems="center" spacing={0.25}>
            <Typography variant="h6" sx={{ fontWeight: 500, lineHeight: 1.2 }}>
              Annotate image
            </Typography>
            <InfoHint label="About annotating images" title="Annotate image">
              <p>
                Draw or write directly on the image, then save the flattened
                copy.
              </p>
              <p>
                {tool === 'draw'
                  ? 'Drag on the image to draw.'
                  : 'Click the image, type, then press Enter.'}{' '}
                Use Ctrl/⌘ + scroll or the zoom buttons to zoom; scroll to pan.
                On a touch screen, drag with two fingers to pan.
              </p>
            </InfoHint>
          </Stack>
        </Box>
        <IconButton aria-label="Close image annotation" onClick={onClose}>
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ p: { xs: 1.5, sm: 2 } }}>
        <Stack
          direction="row"
          flexWrap="wrap"
          alignItems="center"
          gap={1.2}
          sx={{ mb: 1.5 }}
        >
          <ToggleButtonGroup
            exclusive
            size="small"
            value={tool}
            onChange={(_, value: Tool | null) => {
              if (!value) return;
              if (textDraftRef.current) commitTextDraft();
              setTool(value);
            }}
            aria-label="Annotation tool"
          >
            <ToggleButton value="draw" aria-label="Draw with a brush">
              <BrushRoundedIcon fontSize="small" sx={{ mr: 0.6 }} />
              Draw
            </ToggleButton>
            <ToggleButton value="text" aria-label="Write text">
              <TextFieldsRoundedIcon fontSize="small" sx={{ mr: 0.6 }} />
              Text
            </ToggleButton>
          </ToggleButtonGroup>

          <Divider orientation="vertical" flexItem />

          <Stack direction="row" spacing={0.4} alignItems="center">
            {COLORS.map((value) => (
              <IconButton
                key={value}
                size="small"
                aria-label={`Use ${value}`}
                aria-pressed={color === value}
                onClick={() => setColor(value)}
                sx={{
                  width: 28,
                  height: 28,
                  p: 0.35,
                  border: '2px solid',
                  borderColor: color === value ? 'primary.main' : 'transparent',
                }}
              >
                <Box
                  sx={{
                    width: 17,
                    height: 17,
                    borderRadius: '50%',
                    bgcolor: value,
                    border: '1px solid rgba(0, 0, 0, 0.22)',
                  }}
                />
              </IconButton>
            ))}
          </Stack>

          <Stack
            direction="row"
            alignItems="center"
            spacing={1}
            sx={{ flex: '1 1 170px', minWidth: 150 }}
          >
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ whiteSpace: 'nowrap', minWidth: 62 }}
            >
              {showTextSize ? `Text ${fontSize}px` : `Brush ${brush}px`}
            </Typography>
            <Slider
              size="small"
              min={showTextSize ? 12 : 1}
              max={showTextSize ? 120 : 30}
              value={showTextSize ? fontSize : brush}
              onChange={(_, value) => {
                if (typeof value !== 'number') return;
                if (showTextSize) setFontSize(value);
                else setBrush(value);
              }}
              aria-label={showTextSize ? 'Text size' : 'Brush size'}
            />
          </Stack>

          <Stack direction="row" spacing={0.3} alignItems="center">
            <Tooltip title="Undo last mark">
              <span>
                <IconButton
                  size="small"
                  aria-label="Undo last mark"
                  onClick={undo}
                  disabled={markCount === 0 && !textDraft}
                >
                  <UndoRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="Clear all marks">
              <span>
                <IconButton
                  size="small"
                  aria-label="Clear all marks"
                  onClick={clearAll}
                  disabled={markCount === 0 && !textDraft}
                >
                  <DeleteSweepRoundedIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>

          <Stack
            direction="row"
            spacing={0.3}
            alignItems="center"
            sx={{ ml: 'auto' }}
          >
            <Tooltip title="Zoom out">
              <IconButton
                size="small"
                aria-label="Zoom out"
                onClick={() => zoomBy(0.8)}
              >
                <ZoomOutRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Typography
              variant="caption"
              sx={{
                minWidth: 42,
                textAlign: 'center',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {zoomPercent}%
            </Typography>
            <Tooltip title="Zoom in">
              <IconButton
                size="small"
                aria-label="Zoom in"
                onClick={() => zoomBy(1.25)}
              >
                <ZoomInRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Fit image to the window">
              <IconButton
                size="small"
                aria-label="Fit image to the window"
                onClick={() => setZoom(fitScale)}
              >
                <FitScreenRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>

        {error ? (
          <Alert severity="error" sx={{ mb: 1.5 }}>
            {error}
          </Alert>
        ) : null}

        <Box
          ref={setViewport}
          sx={{
            position: 'relative',
            display: 'flex',
            overflow: 'auto',
            minHeight: 260,
            maxHeight: '62vh',
            p: 1.5,
            borderRadius: '16px',
            border: 1,
            borderColor: 'outlineVariant',
            bgcolor: theme.palette.mode === 'dark' ? '#0e0e0f' : '#1f1f1f',
            backgroundImage:
              'linear-gradient(45deg, rgba(255,255,255,0.035) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.035) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.035) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.035) 75%)',
            backgroundSize: '20px 20px',
            backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
          }}
        >
          {!loaded && !error ? (
            <Box
              sx={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <CircularProgress size={28} />
            </Box>
          ) : null}

          {imageSize ? (
            <Box
              sx={{
                position: 'relative',
                flex: '0 0 auto',
                m: 'auto',
                width: imageSize.width * zoom,
                height: imageSize.height * zoom,
                boxShadow: '0 18px 50px rgba(0, 0, 0, 0.38)',
              }}
            >
              <Box
                component="img"
                src={src ?? ''}
                alt={alt || 'Image to annotate'}
                draggable={false}
                sx={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  userSelect: 'none',
                  pointerEvents: 'none',
                  bgcolor: '#fff',
                }}
              />
              <Box
                component="canvas"
                ref={canvasRef}
                width={imageSize.width}
                height={imageSize.height}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={releasePointer}
                onPointerCancel={releasePointer}
                onLostPointerCapture={releasePointer}
                sx={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  touchAction: 'none',
                  cursor: tool === 'draw' ? 'crosshair' : 'text',
                }}
              />
              {textDraft ? (
                <Box
                  component="input"
                  ref={textInputRef}
                  value={textDraft.value}
                  onChange={(event) => {
                    const draft = textDraftRef.current;
                    if (!draft) return;
                    const next = { ...draft, value: event.target.value };
                    textDraftRef.current = next;
                    setTextDraft(next);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      textDraftRef.current = null;
                      setTextDraft(null);
                      return;
                    }
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      commitTextDraft();
                    }
                  }}
                  onBlur={commitTextDraft}
                  placeholder="Type…"
                  aria-label="Text to add to the image"
                  sx={{
                    position: 'absolute',
                    left: textDraft.x * zoom,
                    top: textDraft.y * zoom,
                    zIndex: 2,
                    minWidth: 150,
                    maxWidth: 320,
                    px: 0.75,
                    py: 0.4,
                    border: '2px solid',
                    borderColor: 'primary.main',
                    borderRadius: '8px',
                    bgcolor: 'rgba(14, 14, 15, 0.88)',
                    color,
                    fontFamily: TEXT_FONT,
                    fontSize: Math.max(13, fontSize * zoom),
                    fontWeight: 500,
                    outline: 'none',
                  }}
                />
              ) : null}
            </Box>
          ) : null}
        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={!loaded || Boolean(error) || saving}
          startIcon={saving ? undefined : <SaveRoundedIcon />}
        >
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
