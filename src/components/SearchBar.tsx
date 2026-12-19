import {
  IconButton,
  InputAdornment,
  TextField,
  useTheme,
} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import type { RefObject } from 'react';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  placeholder?: string;
  autoFocus?: boolean;
}

export default function SearchBar({
  value,
  onChange,
  inputRef,
  placeholder = 'Search title, description, tags…',
  autoFocus,
}: SearchBarProps) {
  const theme = useTheme();
  const searchBg = theme.palette.surfaceContainerHigh;
  const searchHoverBg = theme.palette.surfaceContainerHighest;

  return (
    <TextField
      inputRef={inputRef}
      value={value}
      autoFocus={autoFocus}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          onChange('');
          (event.target as HTMLInputElement).blur();
        }
      }}
      placeholder={placeholder}
      size="small"
      fullWidth
      slotProps={{ htmlInput: { 'aria-label': 'Search notes' } }}
      sx={{
        '& .MuiOutlinedInput-root': {
          borderRadius: '999px',
          height: 48,
          bgcolor: searchBg,
          pl: 1,
          transition:
            'background-color 140ms ease, box-shadow 140ms ease',
          '& fieldset': {
            border: 'none',
          },
          '&:hover': {
            bgcolor: searchHoverBg,
          },
          '&:hover fieldset': {
            border: 'none',
          },
          '&.Mui-focused': {
            bgcolor: theme.palette.surfaceContainerLowest,
            boxShadow:
              theme.palette.mode === 'dark'
                ? '0 1px 3px rgba(0,0,0,0.4)'
                : '0 1px 3px rgba(60,64,67,0.24)',
          },
          '&.Mui-focused fieldset': {
            border: 'none',
          },
        },
        '& .MuiInputBase-input': {
          py: 1.1,
          fontSize: 15,
          letterSpacing: '0.01em',
        },
      }}
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">
            <SearchRoundedIcon
              sx={{ fontSize: 21, color: 'text.secondary' }}
            />
          </InputAdornment>
        ),
        endAdornment: (
          <InputAdornment position="end">
            {value ? (
              <IconButton
                size="small"
                aria-label="Clear search"
                onClick={() => onChange('')}
                edge="end"
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            ) : (
              <kbd
                style={{
                  fontFamily: 'inherit',
                  fontSize: 11,
                  padding: '2px 7px',
                  borderRadius: 4,
                  border: `1px solid ${theme.palette.outlineVariant}`,
                  color: theme.palette.text.secondary,
                  lineHeight: 1.5,
                }}
              >
                /
              </kbd>
            )}
          </InputAdornment>
        ),
      }}
    />
  );
}
