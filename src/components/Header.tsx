import {
  AppBar,
  alpha,
  Badge,
  Box,
  Button,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  Tooltip,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded';
import ChecklistRoundedIcon from '@mui/icons-material/ChecklistRounded';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import LightModeRoundedIcon from '@mui/icons-material/LightModeRounded';
import DarkModeRoundedIcon from '@mui/icons-material/DarkModeRounded';
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import StickyNote2RoundedIcon from '@mui/icons-material/StickyNote2Rounded';
import { useState, type RefObject } from 'react';
import { useThemeMode } from '../theme-mode';
import SearchBar from './SearchBar';

interface HeaderProps {
  query: string;
  onQueryChange: (value: string) => void;
  totalCount: number;
  filteredCount: number;
  onOpenSettings: () => void;
  onNewNote: () => void;
  onNewChecklist: () => void;
  onNewPhotoNote: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
  online: boolean;
  doneView: boolean;
  onToggleDoneView: () => void;
  onOpenCalendar: () => void;
  reminderCount: number;
  onOpenReminders: () => void;
}

export default function Header({
  query,
  onQueryChange,
  totalCount,
  filteredCount,
  onOpenSettings,
  onNewNote,
  onNewChecklist,
  onNewPhotoNote,
  searchRef,
  online,
  doneView,
  onToggleDoneView,
  onOpenCalendar,
  reminderCount,
  onOpenReminders,
}: HeaderProps) {
  const theme = useTheme();
  const { resolved, toggle } = useThemeMode();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const closeMenu = () => setMenuAnchor(null);
  const [createAnchor, setCreateAnchor] = useState<HTMLElement | null>(null);
  const closeCreateMenu = () => setCreateAnchor(null);

  const filtered = filteredCount !== totalCount;
  const countLabel = filtered
    ? `${filteredCount} of ${totalCount} notes`
    : `${totalCount} note${totalCount === 1 ? '' : 's'}`;

  return (
    <AppBar
      position="sticky"
      elevation={0}
      sx={{
        bgcolor: alpha(theme.palette.background.default, 0.94),
        backdropFilter: 'blur(16px)',
        borderBottom: `1px solid ${theme.palette.divider}`,
        color: 'text.primary',
      }}
    >
      <Toolbar
        sx={{
          gap: { xs: 1, md: 2 },
          rowGap: 1,
          minHeight: { xs: 64, md: 64 },
          px: { xs: 1.5, sm: 2.5, md: 4 },
          flexWrap: 'wrap',
          py: { xs: 1.25, md: 1 },
        }}
      >
        <Tooltip title={`My Workspace · ${countLabel}`}>
          <Box
            aria-label={`My Workspace, ${countLabel}`}
            sx={{
              width: { xs: 40, md: 42 },
              height: { xs: 40, md: 42 },
              borderRadius: '12px',
              bgcolor: 'primaryContainer',
              color: 'onPrimaryContainer',
              display: 'grid',
              placeItems: 'center',
              flex: '0 0 auto',
              order: 1,
            }}
          >
            <StickyNote2RoundedIcon sx={{ fontSize: { xs: 23, md: 25 } }} />
          </Box>
        </Tooltip>

        <Box
          sx={{
            flex: '1 1 320px',
            maxWidth: { xs: '100%', md: 620 },
            order: { xs: 3, md: 2 },
            minWidth: { xs: '100%', md: 220 },
          }}
        >
          <SearchBar value={query} onChange={onQueryChange} inputRef={searchRef} />
        </Box>

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 0, sm: 0.25 },
            ml: 'auto',
            order: 2,
          }}
        >
          <Tooltip
            title={
              online
                ? 'Online. Notes are still saved locally first.'
                : 'Offline. Everything you change is saved on this device.'
            }
          >
            <Box
              component="span"
              role="img"
              aria-label={online ? 'Online' : 'Offline'}
              sx={{
                width: 8,
                height: 8,
                flex: '0 0 auto',
                mr: 0.75,
                borderRadius: '50%',
                bgcolor: online ? 'success.main' : 'warning.main',
                boxShadow: `0 0 0 3px ${alpha(
                  online
                    ? theme.palette.success.main
                    : theme.palette.warning.main,
                  0.16,
                )}`,
              }}
            />
          </Tooltip>

          <Tooltip title="Coming up">
            <IconButton aria-label="Coming up" onClick={onOpenReminders}>
              <Badge
                color="error"
                badgeContent={reminderCount}
                max={9}
                invisible={reminderCount === 0}
                overlap="circular"
                sx={{
                  '& .MuiBadge-badge': {
                    fontSize: 10,
                    height: 16,
                    minWidth: 16,
                    px: 0.5,
                  },
                }}
              >
                <NotificationsNoneRoundedIcon />
              </Badge>
            </IconButton>
          </Tooltip>

          <Tooltip title="Calendar">
            <IconButton aria-label="Open calendar" onClick={onOpenCalendar}>
              <CalendarMonthOutlinedIcon />
            </IconButton>
          </Tooltip>

          <Tooltip title={doneView ? 'Back to the board' : 'Done notes'}>
            <IconButton
              aria-label={doneView ? 'Back to the board' : 'Open done notes'}
              aria-pressed={doneView}
              onClick={onToggleDoneView}
              sx={{
                color: doneView ? 'primary.main' : 'text.primary',
                bgcolor: doneView
                  ? alpha(theme.palette.primary.main, 0.14)
                  : 'transparent',
                '&:hover': {
                  bgcolor: alpha(
                    theme.palette.primary.main,
                    doneView ? 0.2 : 0.08,
                  ),
                },
              }}
            >
              {doneView ? (
                <Inventory2RoundedIcon />
              ) : (
                <Inventory2OutlinedIcon />
              )}
            </IconButton>
          </Tooltip>

          <Tooltip title="More actions">
            <IconButton
              aria-label="More actions"
              aria-haspopup="menu"
              aria-expanded={Boolean(menuAnchor)}
              aria-controls={menuAnchor ? 'header-more-menu' : undefined}
              onClick={(event) => setMenuAnchor(event.currentTarget)}
            >
              <MoreVertRoundedIcon />
            </IconButton>
          </Tooltip>
          <Menu
            id="header-more-menu"
            anchorEl={menuAnchor}
            open={Boolean(menuAnchor)}
            onClose={closeMenu}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{
              paper: { sx: { minWidth: 248 } },
            }}
          >
            <MenuItem
              onClick={() => {
                closeMenu();
                toggle();
              }}
            >
              <ListItemIcon>
                {resolved === 'dark' ? (
                  <LightModeRoundedIcon fontSize="small" />
                ) : (
                  <DarkModeRoundedIcon fontSize="small" />
                )}
              </ListItemIcon>
              <ListItemText
                primary={
                  resolved === 'dark'
                    ? 'Switch to light mode'
                    : 'Switch to dark mode'
                }
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                closeMenu();
                onOpenSettings();
              }}
            >
              <ListItemIcon>
                <SettingsOutlinedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="Settings"
                secondary="Backup, import and appearance"
              />
            </MenuItem>
          </Menu>

          <Tooltip title="New note, checklist or photo">
            <Button
              variant="contained"
              color="primary"
              aria-label="New note, checklist or photo"
              aria-haspopup="menu"
              aria-expanded={Boolean(createAnchor)}
              aria-controls={createAnchor ? 'header-create-menu' : undefined}
              startIcon={<AddRoundedIcon />}
              onClick={(event) => setCreateAnchor(event.currentTarget)}
              sx={{
                ml: { xs: 0.5, sm: 1 },
                display: { xs: 'none', sm: 'inline-flex' },
                px: 2.5,
                py: 1,
              }}
            >
              New
            </Button>
          </Tooltip>
          <Tooltip title="New note, checklist or photo">
            <IconButton
              aria-label="New note, checklist or photo"
              aria-haspopup="menu"
              aria-expanded={Boolean(createAnchor)}
              aria-controls={createAnchor ? 'header-create-menu' : undefined}
              onClick={(event) => setCreateAnchor(event.currentTarget)}
              sx={{
                display: { xs: 'inline-flex', sm: 'none' },
                bgcolor: 'primary.main',
                color: 'primary.contrastText',
                borderRadius: '16px',
                ml: 0.5,
                '&:hover': {
                  bgcolor: 'primary.dark',
                },
              }}
            >
              <AddRoundedIcon />
            </IconButton>
          </Tooltip>
          <Menu
            id="header-create-menu"
            anchorEl={createAnchor}
            open={Boolean(createAnchor)}
            onClose={closeCreateMenu}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{
              paper: { sx: { minWidth: 272, mt: 0.75 } },
            }}
          >
            <MenuItem
              onClick={() => {
                closeCreateMenu();
                onNewNote();
              }}
            >
              <ListItemIcon>
                <StickyNote2RoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="New note"
                secondary="Rich note with text, images and checklists"
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                closeCreateMenu();
                onNewChecklist();
              }}
            >
              <ListItemIcon>
                <ChecklistRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="New checklist"
                secondary="Roomier checklist-only editor"
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                closeCreateMenu();
                onNewPhotoNote();
              }}
            >
              <ListItemIcon>
                <PhotoCameraRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="Photo note"
                secondary="Take or choose a photo"
              />
            </MenuItem>
          </Menu>
        </Box>
      </Toolbar>
    </AppBar>
  );
}
