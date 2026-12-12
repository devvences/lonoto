import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  alpha,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Stack,
  TextField,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import PhotoCameraOutlinedIcon from '@mui/icons-material/PhotoCameraOutlined';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import type { LinkPreview } from '../types';
import { fetchLinkMetadata, fetchLinkScreenshot } from '../lib/paste';
import { prepareImage } from '../lib/image';
import { domainOf, normalizeUrl } from '../lib/url';

interface LinkPreviewDialogProps {
  open: boolean;
  initialUrl: string;
  initialPreview?: LinkPreview | null;
  onClose: () => void;
  onSave: (preview: LinkPreview) => Promise<void> | void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function httpUrl(value: string): string | null {
  const url = normalizeUrl(value);
  return url && /^https?:/i.test(url) ? url : null;
}

/**
 * Builds (or edits) the rich preview attached to a `link` note. Nothing is
 * saved until the user confirms, so a note never shows a preview that was
 * guessed from a URL without being asked for.
 */
export default function LinkPreviewDialog({
  open,
  initialUrl,
  initialPreview,
  onClose,
  onSave,
}: LinkPreviewDialogProps) {
  const theme = useTheme();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [siteName, setSiteName] = useState('');
  const [image, setImage] = useState('');
  const [loading, setLoading] = useState(false);
  const [screenshotting, setScreenshotting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const autoFetchRef = useRef('');
  const uploadRef = useRef<HTMLInputElement>(null);

  // Reset the form every time the panel opens.
  useEffect(() => {
    if (!open) {
      autoFetchRef.current = '';
      return;
    }
    setUrl(initialPreview?.url || initialUrl || '');
    setTitle(initialPreview?.title ?? '');
    setDescription(initialPreview?.description ?? '');
    setSiteName(initialPreview?.siteName ?? '');
    setImage(initialPreview?.image ?? '');
    setError('');
    setLoading(false);
    setScreenshotting(false);
    setSaving(false);
    autoFetchRef.current = '';
    // Only the values at open time matter; edits are local to the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const loadDetails = async (rawUrl: string, fallbackTitle = '') => {
    const target = httpUrl(rawUrl);
    if (!target) {
      setError('Enter a valid http(s) link first.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const metadata = await fetchLinkMetadata(target, fallbackTitle);
      setUrl(metadata.url);
      setTitle(metadata.title);
      setDescription(metadata.description);
      setSiteName(metadata.siteName);
      setImage(metadata.image ?? '');
      if (!metadata.title && !metadata.description && !metadata.image) {
        setError(
          'The page could not be read. You can still fill in the preview details yourself.',
        );
      }
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  };

  // Generate the preview as soon as the panel opens for a newly created link.
  useEffect(() => {
    if (!open) return;
    const target = httpUrl(initialPreview?.url || initialUrl || '');
    if (!target || initialPreview) return;
    if (autoFetchRef.current === target) return;
    autoFetchRef.current = target;
    void loadDetails(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleScreenshot = async () => {
    const target = httpUrl(url);
    if (!target) {
      setError('Enter a valid http(s) link first.');
      return;
    }
    setScreenshotting(true);
    setError('');
    try {
      const shot = await fetchLinkScreenshot(target);
      if (!shot) {
        setError('Could not capture a screenshot of that page.');
        return;
      }
      setImage(shot);
    } finally {
      setScreenshotting(false);
    }
  };

  const handleUpload = async (file: File | null) => {
    if (!file) return;
    setError('');
    try {
      const prepared = await prepareImage(file);
      setImage(prepared.src);
    } catch (uploadError) {
      setError(errorMessage(uploadError));
    }
  };

  const handleSave = async () => {
    const target = httpUrl(url);
    if (!target) {
      setError('Enter a valid http(s) link before adding a preview.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const preview: LinkPreview = {
        url: target,
        title: title.trim().slice(0, 300),
        description: description.trim().slice(0, 500),
        siteName: siteName.trim().slice(0, 120) || domainOf(target),
        image: image.trim() || undefined,
      };
      await onSave(preview);
      onClose();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="sm"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: 3 } } }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <LinkRoundedIcon color="primary" />
        <Box sx={{ flex: 1, minWidth: 0 }}>Link preview</Box>
        <IconButton
          aria-label="Close link preview"
          onClick={onClose}
          size="small"
          disabled={saving}
        >
          <CloseRoundedIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent sx={{ pb: 1 }}>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          <Box
            component="form"
            onSubmit={(event) => {
              event.preventDefault();
              void loadDetails(url, title);
            }}
            sx={{ display: 'flex', gap: 1, alignItems: 'center' }}
          >
            <TextField
              autoFocus
              size="small"
              label="Link URL"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              fullWidth
              slotProps={{ htmlInput: { 'aria-label': 'Link URL' } }}
            />
            <Button
              type="submit"
              variant="contained"
              startIcon={
                loading ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <RefreshRoundedIcon />
                )
              }
              disabled={!url.trim() || loading}
              sx={{ flex: '0 0 auto', minHeight: 40, whiteSpace: 'nowrap' }}
            >
              {loading ? 'Reading…' : 'Read page'}
            </Button>
          </Box>

          {error ? (
            <Alert severity="warning" variant="outlined" sx={{ borderRadius: 2 }}>
              {error}
            </Alert>
          ) : null}

          {loading ? (
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ py: 2, color: 'text.secondary' }}
            >
              <CircularProgress size={20} />
              <Typography variant="body2">
                Reading the page and its image…
              </Typography>
            </Stack>
          ) : null}

          <Divider textAlign="left">
            <Typography variant="caption" color="text.secondary">
              Preview components
            </Typography>
          </Divider>

          <TextField
            size="small"
            label="Title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            fullWidth
          />

          <TextField
            size="small"
            label="Description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            fullWidth
            multiline
            minRows={2}
            maxRows={5}
          />

          <TextField
            size="small"
            label="Site name"
            value={siteName}
            onChange={(event) => setSiteName(event.target.value)}
            placeholder={httpUrl(url) ? domainOf(httpUrl(url) ?? '') : ''}
            fullWidth
          />

          <Box>
            <Typography variant="caption" color="text.secondary">
              Banner image
            </Typography>
            {image ? (
              <Box
                sx={{
                  position: 'relative',
                  mt: 0.75,
                  borderRadius: 2,
                  overflow: 'hidden',
                  border: `1px solid ${theme.palette.divider}`,
                  bgcolor: alpha(theme.palette.text.primary, 0.04),
                }}
              >
                <Box
                  component="img"
                  src={image}
                  alt=""
                  referrerPolicy="no-referrer"
                  sx={{
                    display: 'block',
                    width: '100%',
                    aspectRatio: '1.91 / 1',
                    objectFit: 'cover',
                  }}
                />
                <IconButton
                  aria-label="Remove preview image"
                  size="small"
                  onClick={() => setImage('')}
                  sx={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    bgcolor: alpha(theme.palette.background.paper, 0.9),
                    '&:hover': { bgcolor: 'background.paper' },
                  }}
                >
                  <DeleteOutlineRoundedIcon fontSize="small" />
                </IconButton>
              </Box>
            ) : (
              <Box
                sx={{
                  mt: 0.75,
                  borderRadius: 2,
                  border: `1px dashed ${theme.palette.divider}`,
                  bgcolor: alpha(theme.palette.text.primary, 0.02),
                  px: 2,
                  py: 2.5,
                  textAlign: 'center',
                  color: 'text.secondary',
                }}
              >
                <Typography variant="body2">
                  No page image yet. Use a screenshot, upload one, or paste an
                  image URL.
                </Typography>
              </Box>
            )}

            <TextField
              size="small"
              label="Image URL"
              value={image.startsWith('data:') ? '' : image}
              onChange={(event) => setImage(event.target.value)}
              placeholder="https://…/banner.jpg"
              fullWidth
              sx={{ mt: 1 }}
              helperText={
                image.startsWith('data:')
                  ? 'Using an image uploaded from this device.'
                  : 'Leave empty to show the card without a banner.'
              }
            />

            <Stack
              direction="row"
              spacing={1}
              flexWrap="wrap"
              useFlexGap
              sx={{ mt: 1 }}
            >
              <Button
                size="small"
                variant="outlined"
                startIcon={
                  screenshotting ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    <PhotoCameraOutlinedIcon />
                  )
                }
                onClick={() => void handleScreenshot()}
                disabled={screenshotting || !url.trim()}
              >
                {screenshotting ? 'Capturing…' : 'Page screenshot'}
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<UploadFileRoundedIcon />}
                onClick={() => uploadRef.current?.click()}
              >
                Upload image
              </Button>
              <input
                ref={uploadRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  void handleUpload(event.target.files?.[0] ?? null);
                  event.target.value = '';
                }}
              />
            </Stack>
          </Box>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button
          variant="contained"
          onClick={() => void handleSave()}
          disabled={!url.trim() || saving}
          startIcon={
            saving ? <CircularProgress size={16} color="inherit" /> : undefined
          }
        >
          {saving ? 'Saving…' : initialPreview ? 'Save preview' : 'Add preview'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
