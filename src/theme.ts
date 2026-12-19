import { alpha, createTheme, type Theme } from '@mui/material/styles';

export type ResolvedMode = 'light' | 'dark';

declare module '@mui/material/styles' {
  interface Palette {
    onSurface: string;
    onSurfaceVariant: string;
    onErrorContainer: string;
    primaryContainer: string;
    onPrimaryContainer: string;
    secondaryContainer: string;
    onSecondaryContainer: string;
    surfaceContainerLowest: string;
    surfaceContainerLow: string;
    surfaceContainer: string;
    surfaceContainerHigh: string;
    surfaceContainerHighest: string;
    outline: string;
    outlineVariant: string;
  }
  interface PaletteOptions {
    onSurface?: string;
    onSurfaceVariant?: string;
    onErrorContainer?: string;
    primaryContainer?: string;
    onPrimaryContainer?: string;
    secondaryContainer?: string;
    onSecondaryContainer?: string;
    surfaceContainerLowest?: string;
    surfaceContainerLow?: string;
    surfaceContainer?: string;
    surfaceContainerHigh?: string;
    surfaceContainerHighest?: string;
    outline?: string;
    outlineVariant?: string;
  }
}

// Roboto is Google's Material typeface. The fallbacks keep the app readable
// while the web font is loading or when the PWA is used offline.
const fontFamily = [
  'Roboto',
  'ui-sans-serif',
  'system-ui',
  '-apple-system',
  'BlinkMacSystemFont',
  '"Segoe UI"',
  '"Helvetica Neue"',
  'Arial',
  'sans-serif',
].join(',');

export const monoFontFamily = [
  '"Roboto Mono"',
  'ui-monospace',
  'SFMono-Regular',
  'Menlo',
  'Consolas',
  '"Liberation Mono"',
  'monospace',
].join(',');

const lightTokens = {
  primary: '#0b57d0',
  primaryContainer: '#d3e3fd',
  onPrimaryContainer: '#041e49',
  onPrimary: '#ffffff',
  secondary: '#00639b',
  secondaryContainer: '#c2e7ff',
  onSecondaryContainer: '#001d35',
  background: '#f8fafd',
  surfacePaper: '#ffffff',
  surfaceLowest: '#ffffff',
  surfaceLow: '#f3f6fc',
  surface: '#eef2f9',
  surfaceHigh: '#e8edf5',
  surfaceHighest: '#e2e7ef',
  onSurface: '#1f1f1f',
  onSurfaceVariant: '#444746',
  outline: '#747775',
  outlineVariant: '#c4c7c5',
  success: '#146c2e',
  warning: '#b06000',
  error: '#b3261e',
};

const darkTokens = {
  primary: '#a8c7fa',
  primaryContainer: '#0842a0',
  onPrimaryContainer: '#d3e3fd',
  onPrimary: '#062e6f',
  secondary: '#7fc8ff',
  secondaryContainer: '#004a77',
  onSecondaryContainer: '#c2e7ff',
  background: '#131314',
  surfacePaper: '#1e1f20',
  surfaceLowest: '#0e0e0f',
  surfaceLow: '#1b1b1c',
  surface: '#1e1f20',
  surfaceHigh: '#282a2c',
  surfaceHighest: '#333537',
  onSurface: '#e3e3e3',
  onSurfaceVariant: '#c4c7c5',
  outline: '#8e918f',
  outlineVariant: '#444746',
  success: '#6dd58c',
  warning: '#f8b26a',
  error: '#f2b8b5',
};

export function buildTheme(mode: ResolvedMode): Theme {
  const dark = mode === 'dark';
  const c = dark ? darkTokens : lightTokens;

  // Material 3 elevation tokens (shadow approximations) for light and dark.
  const elevation1 = dark
    ? '0 1px 2px rgba(0,0,0,0.30), 0 1px 3px 1px rgba(0,0,0,0.15)'
    : '0 1px 2px rgba(60,64,67,0.18), 0 1px 3px 1px rgba(60,64,67,0.08)';
  const elevation2 = dark
    ? '0 1px 2px rgba(0,0,0,0.30), 0 2px 6px 2px rgba(0,0,0,0.15)'
    : '0 1px 2px rgba(60,64,67,0.18), 0 2px 6px 2px rgba(60,64,67,0.10)';
  const elevation3 = dark
    ? '0 4px 8px 3px rgba(0,0,0,0.15), 0 1px 3px rgba(0,0,0,0.30)'
    : '0 4px 8px 3px rgba(60,64,67,0.10), 0 1px 3px rgba(60,64,67,0.18)';

  const theme = createTheme({
    palette: {
      mode,
      primary: {
        main: c.primary,
        light: dark ? '#c2d7fb' : '#4285f4',
        dark: dark ? '#7a9bd4' : '#0842a0',
        contrastText: c.onPrimary,
      },
      secondary: {
        main: c.secondary,
        light: dark ? '#a8dcff' : '#4c8dba',
        dark: dark ? '#4b92c4' : '#004a75',
        contrastText: dark ? '#00344f' : '#ffffff',
      },
      background: {
        default: c.background,
        paper: c.surfacePaper,
      },
      text: {
        primary: c.onSurface,
        secondary: c.onSurfaceVariant,
        disabled: alpha(c.onSurface, 0.38),
      },
      divider: c.outlineVariant,
      success: { main: c.success },
      warning: { main: c.warning },
      error: { main: c.error },
      info: { main: c.secondary },
      action: {
        hover: alpha(c.onSurface, 0.08),
        selected: alpha(c.primary, 0.12),
        disabled: alpha(c.onSurface, 0.38),
      },
      onSurface: c.onSurface,
      onSurfaceVariant: c.onSurfaceVariant,
      onErrorContainer: dark ? '#f9dedc' : '#410e0b',
      primaryContainer: c.primaryContainer,
      onPrimaryContainer: c.onPrimaryContainer,
      secondaryContainer: c.secondaryContainer,
      onSecondaryContainer: c.onSecondaryContainer,
      surfaceContainerLowest: c.surfaceLowest,
      surfaceContainerLow: c.surfaceLow,
      surfaceContainer: c.surface,
      surfaceContainerHigh: c.surfaceHigh,
      surfaceContainerHighest: c.surfaceHighest,
      outline: c.outline,
      outlineVariant: c.outlineVariant,
    },
    // Material 3 shape scale.
    shape: { borderRadius: 12 },
    typography: {
      fontFamily,
      h1: { fontWeight: 500, letterSpacing: '-0.015em', lineHeight: 1.2 },
      h2: { fontWeight: 500, letterSpacing: '-0.01em', lineHeight: 1.25 },
      h3: { fontWeight: 500, letterSpacing: 0, lineHeight: 1.3 },
      h4: { fontWeight: 500, letterSpacing: 0, lineHeight: 1.3 },
      h5: { fontWeight: 500, letterSpacing: 0, lineHeight: 1.35 },
      h6: { fontWeight: 500, letterSpacing: '0.005em', lineHeight: 1.4 },
      subtitle1: { fontWeight: 500, letterSpacing: '0.009em' },
      subtitle2: { fontWeight: 500, letterSpacing: '0.006em' },
      button: {
        textTransform: 'none',
        fontWeight: 500,
        letterSpacing: '0.01em',
      },
      body1: { lineHeight: 1.6, letterSpacing: '0.009em' },
      body2: { lineHeight: 1.55, letterSpacing: '0.01em' },
      caption: { letterSpacing: '0.025em' },
      overline: { fontWeight: 500, letterSpacing: '0.08em' },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          ':root': {
            '--m3-primary': c.primary,
            '--m3-on-primary': c.onPrimary,
            '--m3-primary-container': c.primaryContainer,
            '--m3-on-primary-container': c.onPrimaryContainer,
            '--m3-secondary': c.secondary,
            '--m3-secondary-container': c.secondaryContainer,
            '--m3-on-secondary-container': c.onSecondaryContainer,
            '--m3-surface': c.background,
            '--m3-surface-container-lowest': c.surfaceLowest,
            '--m3-surface-container-low': c.surfaceLow,
            '--m3-surface-container': c.surface,
            '--m3-surface-container-high': c.surfaceHigh,
            '--m3-surface-container-highest': c.surfaceHighest,
            '--m3-on-surface': c.onSurface,
            '--m3-on-surface-variant': c.onSurfaceVariant,
            '--m3-outline': c.outline,
            '--m3-outline-variant': c.outlineVariant,
            '--note-code-bg': c.surfaceHigh,
            '--note-code-fg': c.onSurface,
            '--note-code-border': c.outlineVariant,
            '--note-check-border': c.outline,
            '--code-comment': dark ? '#9aa0a6' : '#5f6368',
            '--code-punctuation': dark ? '#9aa0a6' : '#5f6368',
            '--code-keyword': dark ? '#8ab4f8' : '#1967d2',
            '--code-string': dark ? '#81c995' : '#188038',
            '--code-number': dark ? '#fdd663' : '#b06000',
            '--code-function': dark ? '#d7aefb' : '#9334e6',
            '--code-tag': dark ? '#f28b82' : '#c5221f',
            '--code-operator': dark ? '#e8eaed' : '#3c4043',
          },
          html: { WebkitTextSizeAdjust: '100%' },
          body: {
            minHeight: '100dvh',
            backgroundColor: c.background,
            backgroundImage: 'none',
            color: c.onSurface,
            fontFamily,
            WebkitFontSmoothing: 'antialiased',
            MozOsxFontSmoothing: 'grayscale',
          },
          '::selection': {
            backgroundColor: alpha(c.primary, 0.24),
          },
          '*::-webkit-scrollbar': { width: 10, height: 10 },
          '*::-webkit-scrollbar-track': { background: 'transparent' },
          '*::-webkit-scrollbar-thumb': {
            backgroundColor: alpha(c.onSurface, 0.20),
            borderRadius: 999,
            border: '2px solid transparent',
            backgroundClip: 'content-box',
          },
          '*::-webkit-scrollbar-thumb:hover': {
            backgroundColor: alpha(c.onSurface, 0.32),
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: 'none' },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            borderRadius: 16,
            backgroundImage: 'none',
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 999,
            minHeight: 40,
            paddingInline: 20,
            textTransform: 'none',
            fontWeight: 500,
            letterSpacing: '0.01em',
            '&.MuiButton-sizeSmall': {
              minHeight: 32,
              paddingInline: 14,
              fontSize: '0.8125rem',
            },
            '&.MuiButton-contained': {
              boxShadow: 'none',
              '&:hover': { boxShadow: elevation1 },
            },
            '&.MuiButton-outlinedPrimary': {
              borderColor: c.outline,
              '&:hover': {
                borderColor: c.outline,
                backgroundColor: alpha(c.primary, 0.08),
              },
            },
            '&.MuiButton-outlinedError': {
              borderColor: alpha(c.error, 0.5),
              '&:hover': {
                backgroundColor: alpha(c.error, 0.08),
              },
            },
            '&.MuiButton-text': {
              '&:hover': { backgroundColor: alpha(c.primary, 0.08) },
            },
            '&.MuiButton-textInherit': {
              '&:hover': { backgroundColor: alpha(c.onSurface, 0.08) },
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: 999,
            color: c.onSurfaceVariant,
            '&:hover': { backgroundColor: alpha(c.onSurface, 0.08) },
          },
        },
      },
      MuiFab: {
        styleOverrides: {
          root: {
            borderRadius: 16,
            textTransform: 'none',
            fontWeight: 500,
            boxShadow: elevation3,
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            fontWeight: 500,
            letterSpacing: '0.01em',
            fontSize: '0.8125rem',
            height: 32,
          },
          sizeSmall: { height: 26, fontSize: '0.75rem' },
          label: { paddingInline: 10 },
          labelSmall: { paddingInline: 8 },
          icon: { marginLeft: 8, marginRight: -3 },
          deleteIcon: { marginRight: 6, marginLeft: -4 },
          outlined: { borderColor: c.outlineVariant },
        },
      },
      MuiTooltip: {
        defaultProps: { arrow: true, enterDelay: 500 },
        styleOverrides: {
          tooltip: {
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: '0.02em',
            borderRadius: 4,
            padding: '6px 10px',
            backgroundColor: dark ? '#e3e3e3' : '#303030',
            color: dark ? '#1f1f1f' : '#ffffff',
            '& .MuiTooltip-arrow': {
              color: dark ? '#e3e3e3' : '#303030',
            },
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 28,
            border: 'none',
            backgroundImage: 'none',
            backgroundColor: c.surfaceHigh,
            boxShadow: dark
              ? '0 8px 12px 6px rgba(0,0,0,0.30), 0 4px 8px rgba(0,0,0,0.44)'
              : '0 8px 12px 6px rgba(0,0,0,0.15), 0 4px 8px rgba(0,0,0,0.30)',
          },
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: {
            padding: '24px 24px 0',
            fontSize: '1.375rem',
            fontWeight: 500,
            lineHeight: 1.35,
            letterSpacing: 0,
          },
        },
      },
      MuiDialogContent: {
        styleOverrides: {
          root: { padding: '16px 24px 24px' },
        },
      },
      MuiDialogActions: {
        styleOverrides: {
          root: {
            padding: '0 24px 24px',
            gap: 8,
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            color: c.onSurface,
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: c.outlineVariant,
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: c.outline,
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: c.primary,
              borderWidth: 2,
            },
          },
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          root: { fontSize: '0.95rem' },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 8,
            marginTop: 4,
            border: `1px solid ${alpha(c.outlineVariant, 0.7)}`,
            backgroundColor: c.surfaceHigh,
            boxShadow: elevation2,
          },
          list: { paddingBlock: 6 },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            minHeight: 40,
            marginInline: 6,
            borderRadius: 4,
            fontSize: '0.875rem',
            '&:hover': { backgroundColor: alpha(c.onSurface, 0.08) },
            '&.Mui-selected': {
              backgroundColor: alpha(c.primary, 0.12),
              '&:hover': { backgroundColor: alpha(c.primary, 0.16) },
            },
            '& .MuiListItemIcon-root': {
              minWidth: 36,
              color: c.onSurfaceVariant,
            },
          },
        },
      },
      MuiAutocomplete: {
        styleOverrides: {
          paper: {
            borderRadius: 8,
            marginTop: 4,
            border: `1px solid ${alpha(c.outlineVariant, 0.7)}`,
            backgroundColor: c.surfaceHigh,
            boxShadow: elevation2,
          },
          option: {
            minHeight: 38,
            fontSize: '0.875rem',
            borderRadius: 4,
            marginInline: 4,
            '&.Mui-focused': { backgroundColor: alpha(c.onSurface, 0.08) },
            '&[aria-selected="true"]': {
              backgroundColor: alpha(c.primary, 0.12),
            },
          },
          popper: { zIndex: 1400 },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            alignItems: 'center',
          },
        },
      },
      MuiSnackbarContent: {
        styleOverrides: {
          root: { borderRadius: 8 },
        },
      },
      MuiSkeleton: {
        styleOverrides: {
          root: {
            backgroundColor: alpha(c.onSurface, dark ? 0.10 : 0.06),
            borderRadius: 8,
          },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: {
            height: 4,
            borderRadius: 999,
            backgroundColor: alpha(c.primary, 0.16),
          },
          bar: { borderRadius: 999 },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 500,
            fontSize: '0.8125rem',
            borderColor: c.outlineVariant,
            color: c.onSurfaceVariant,
            '&.Mui-selected': {
              backgroundColor: c.secondaryContainer,
              color: c.onSecondaryContainer,
              borderColor: 'transparent',
              '&:hover': { backgroundColor: c.secondaryContainer },
            },
            '&:hover': { backgroundColor: alpha(c.onSurface, 0.06) },
          },
        },
      },
      MuiToggleButtonGroup: {
        styleOverrides: {
          firstButton: {
            borderTopLeftRadius: 999,
            borderBottomLeftRadius: 999,
          },
          lastButton: {
            borderTopRightRadius: 999,
            borderBottomRightRadius: 999,
          },
          grouped: {
            '&:not(:first-of-type)': {
              borderLeftColor: c.outlineVariant,
            },
          },
        },
      },
      MuiSwitch: {
        styleOverrides: {
          root: {
            '& .MuiSwitch-switchBase.Mui-checked': {
              color: c.primary,
            },
            '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
              backgroundColor: c.primary,
            },
          },
        },
      },
    },
  });

  return theme;
}
