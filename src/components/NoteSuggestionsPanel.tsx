import { Box, Chip, Typography, alpha } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import type { TagSuggestion } from '../lib/noteModel';

interface NoteSuggestionsPanelProps {
  suggestions: TagSuggestion[];
  onAddTag: (tag: string) => void;
}

/**
 * A compact row of tag suggestions shown while writing. The model learns which
 * tags you add together, so picking one tag surfaces the others you usually
 * use with it. Nothing is applied without a click.
 */
export default function NoteSuggestionsPanel({
  suggestions,
  onAddTag,
}: NoteSuggestionsPanelProps) {
  if (suggestions.length === 0) return null;

  return (
    <Box
      component="section"
      aria-label="Suggested tags"
      sx={{
        mt: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 0.6,
        flexWrap: 'wrap',
      }}
    >
      <Typography variant="caption" color="text.secondary" sx={{ mr: 0.2 }}>
        Suggested tags
      </Typography>
      {suggestions.map((suggestion) => (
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
            border: (theme) => `1px solid ${theme.palette.outlineVariant}`,
            bgcolor: 'transparent',
            color: 'text.secondary',
            '&:hover': {
              bgcolor: (theme) => alpha(theme.palette.primary.main, 0.08),
              borderColor: 'primary.main',
              color: 'primary.main',
            },
          }}
        />
      ))}
    </Box>
  );
}
