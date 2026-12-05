import {
  Box,
  Button,
  Chip,
  Stack,
  Typography,
  alpha,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import type {
  DraftSuggestions,
  RelatedNoteSuggestion,
} from '../lib/noteModel';
import type { OutlineItem } from '../lib/outline';
import { isDateTag } from '../lib/calendar';
import { isDoneTag } from '../lib/tags';

interface NoteSuggestionsPanelProps {
  suggestions: DraftSuggestions;
  onAddTag: (tag: string) => void;
  onUseTitle: (title: string) => void;
  onUseTags: (tags: string[]) => void;
  onUseOutline: (items: OutlineItem[], source: RelatedNoteSuggestion) => void;
}

/**
 * Compact, local-only "smart fill" panel shown while writing. It learns from
 * the notes already in this browser and suggests tags, a title completion, or
 * a reusable outline. Nothing is applied without a click.
 */
export default function NoteSuggestionsPanel({
  suggestions,
  onAddTag,
  onUseTitle,
  onUseTags,
  onUseOutline,
}: NoteSuggestionsPanelProps) {
  const theme = useTheme();
  const accent = theme.palette.primary.main;
  const hasContent =
    suggestions.tags.length > 0 ||
    Boolean(suggestions.title) ||
    suggestions.related.length > 0;
  if (!hasContent) return null;

  return (
    <Box
      component="section"
      aria-label="On-device suggestions"
      sx={{
        mt: 2,
        p: { xs: 1.5, sm: 1.75 },
        borderRadius: 2.5,
        border: `1px solid ${alpha(accent, 0.22)}`,
        background: `linear-gradient(135deg, ${alpha(
          accent,
          0.07,
        )} 0%, transparent 75%)`,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <Box
          aria-hidden
          sx={{
            width: 28,
            height: 28,
            flex: '0 0 auto',
            borderRadius: 1.5,
            display: 'grid',
            placeItems: 'center',
            color: 'primary.main',
            bgcolor: alpha(accent, 0.15),
          }}
        >
          <AutoAwesomeOutlinedIcon sx={{ fontSize: 17 }} />
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
            Smart fill
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Learned from your notes on this device
          </Typography>
        </Box>
      </Box>

      {suggestions.title ? (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            flexWrap: 'wrap',
            mb: suggestions.tags.length > 0 || suggestions.related.length > 0 ? 1 : 0,
          }}
        >
          <Typography variant="caption" color="text.secondary">
            Suggested title
          </Typography>
          <Chip
            size="small"
            clickable
            label={suggestions.title.title}
            title={suggestions.title.reason}
            onClick={() => onUseTitle(suggestions.title?.title ?? '')}
            sx={{
              maxWidth: '100%',
              bgcolor: alpha(accent, 0.12),
              color: 'primary.main',
              fontWeight: 650,
            }}
          />
          <Typography variant="caption" color="text.secondary" sx={{ minWidth: 0 }}>
            {suggestions.title.reason}
          </Typography>
        </Box>
      ) : null}

      {suggestions.tags.length > 0 ? (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.6,
            flexWrap: 'wrap',
            mb: suggestions.related.length > 0 ? 1 : 0,
          }}
        >
          <Typography variant="caption" color="text.secondary">
            Add tags
          </Typography>
          {suggestions.tags.map((suggestion) => (
            <Chip
              key={suggestion.tag}
              size="small"
              icon={<AddRoundedIcon sx={{ fontSize: 14 }} />}
              label={suggestion.tag}
              title={suggestion.reason}
              onClick={() => onAddTag(suggestion.tag)}
              sx={{
                height: 24,
                fontSize: 11.5,
                border: `1px dashed ${alpha(accent, 0.34)}`,
                bgcolor: 'transparent',
                color: 'text.secondary',
                '&:hover': {
                  bgcolor: alpha(accent, 0.1),
                  color: 'primary.main',
                },
              }}
            />
          ))}
        </Box>
      ) : null}

      {suggestions.related.length > 0 ? (
        <Box sx={{ mt: 0.5 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', mb: 0.6 }}
          >
            {suggestions.blank
              ? 'Start from a note you use often'
              : 'Related notes you can reuse'}
          </Typography>
          <Stack spacing={0.75}>
            {suggestions.related.map((related) => {
              const title = related.note.title.trim() || 'Untitled note';
              const reusableTags = (
                related.sharedTags.length
                  ? related.sharedTags
                  : related.note.tags
              )
                .filter((tag) => !isDoneTag(tag) && !isDateTag(tag))
                .slice(0, 3);
              return (
                <Box
                  key={related.note.id}
                  sx={{
                    display: 'flex',
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    gap: 1,
                    flexDirection: { xs: 'column', sm: 'row' },
                    p: 1,
                    borderRadius: 2,
                    border: `1px solid ${theme.palette.divider}`,
                    bgcolor: alpha(theme.palette.background.paper, 0.7),
                  }}
                >
                  <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
                    <Typography
                      variant="body2"
                      sx={{ fontWeight: 700, lineHeight: 1.3 }}
                      noWrap
                    >
                      {title}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block' }}
                      noWrap
                    >
                      {related.reason}
                      {related.outline.length > 0
                        ? ` · ${related.outline.length} outline items`
                        : ''}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={0.5} sx={{ flex: '0 0 auto' }}>
                    {reusableTags.length > 0 ? (
                      <Button
                        size="small"
                        variant="text"
                        onClick={() => onUseTags(reusableTags)}
                        sx={{ whiteSpace: 'nowrap', minWidth: 0 }}
                      >
                        Add tags
                      </Button>
                    ) : null}
                    {related.outline.length > 0 ? (
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => onUseOutline(related.outline, related)}
                        sx={{ whiteSpace: 'nowrap', minWidth: 0 }}
                      >
                        Use outline
                      </Button>
                    ) : null}
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        </Box>
      ) : null}
    </Box>
  );
}
