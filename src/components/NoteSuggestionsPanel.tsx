import { useEffect, useState } from 'react';
import {
  alpha,
  Box,
  Button,
  Chip,
  IconButton,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import type { TagSuggestion } from '../lib/noteModel';

interface NoteSuggestionsPanelProps {
  suggestions: TagSuggestion[];
  onAddTag: (tag: string) => void;
}

/**
 * A compact row of tag suggestions shown while writing. The model learns which
 * tags you add together, so picking one tag surfaces the others you usually
 * use with it. Nothing is applied without a click.
 *
 * On phones the chips start collapsed behind a single small button so the note
 * keeps the focus; tapping it reveals the same suggestion chips.
 */
export default function NoteSuggestionsPanel({
  suggestions,
  onAddTag,
}: NoteSuggestionsPanelProps) {
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down('sm'));
  const [expanded, setExpanded] = useState(!compact);

  useEffect(() => {
    setExpanded(!compact);
  }, [compact]);

  if (suggestions.length === 0) return null;

  if (compact && !expanded) {
    return (
      <Box
        component="section"
        aria-label="Suggested tags"
        sx={{ display: 'flex', alignItems: 'center', alignSelf: 'center' }}
      >
        <Button
          size="small"
          variant="text"
          aria-expanded={false}
          startIcon={<AutoAwesomeOutlinedIcon sx={{ fontSize: 16 }} />}
          endIcon={<ExpandMoreRoundedIcon sx={{ fontSize: 18 }} />}
          onClick={() => setExpanded(true)}
          sx={{
            minHeight: 28,
            py: 0.25,
            px: 1,
            color: 'text.secondary',
            fontSize: 12,
            '& .MuiButton-startIcon': { mr: 0.5 },
            '& .MuiButton-endIcon': { ml: 0.25 },
          }}
        >
          {suggestions.length} suggested{' '}
          {suggestions.length === 1 ? 'tag' : 'tags'}
        </Button>
      </Box>
    );
  }

  return (
    <Box
      component="section"
      aria-label="Suggested tags"
      sx={{
        alignSelf: 'center',
        maxWidth: '100%',
        minWidth: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 0.6,
        flexWrap: 'wrap',
      }}
    >
      {compact ? null : (
        <Typography variant="caption" color="text.secondary" sx={{ mr: 0.2 }}>
          Suggested tags
        </Typography>
      )}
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
      {compact ? (
        <IconButton
          size="small"
          aria-label="Hide suggested tags"
          aria-expanded
          onClick={() => setExpanded(false)}
          sx={{ p: 0.25 }}
        >
          <ExpandLessRoundedIcon sx={{ fontSize: 18 }} />
        </IconButton>
      ) : null}
    </Box>
  );
}
