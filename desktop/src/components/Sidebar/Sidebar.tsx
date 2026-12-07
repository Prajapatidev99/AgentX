import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronRight,
  Compass,
  FileBarChart2,
  FolderKanban,
  History,
  Layers,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Sparkles,
  Workflow,
} from 'lucide-react';
import type { NavSectionId, UserPreferences } from '@shared/types/agentx';
import { AgentXLogoSvg } from '@/components/Common/Icons';
import { AvatarStack, TEAM } from '@/components/ui/xevrion-avatar-stack';
import { cn } from '@/lib/utils';

interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  onNewTask: () => void;
  preferences: UserPreferences;
  onToggleCollapse: () => void;
  backendConnected: boolean;
}

interface NavItemConfig {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'browser-workspace', label: 'Browser', icon: Compass },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'ai-research', label: 'AI Search', icon: Sparkles },
  { id: 'multi-browser', label: 'Web Sessions', icon: Layers },
  { id: 'task-history', label: 'History', icon: History },
  { id: 'saved-research', label: 'Saved Pages', icon: FolderKanban },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'automation-library', label: 'Automations', icon: Workflow },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  onNewTask,
  preferences,
  onToggleCollapse,
  backendConnected,
}) => {
  const collapsed = preferences.sidebarCollapsed;
  const displayName =
    preferences.profileName && preferences.profileName !== 'Local Researcher'
      ? preferences.profileName
      : 'Dev';
  const primaryAvatar = TEAM[0]?.avatar;
  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'AX';

  return (
    <aside
      className={cn('sidebar', collapsed && 'is-collapsed')}
      aria-label="Primary Navigation"
    >
      <div className="sidebar-top">
        {/* Production-grade Brand / Slide-In Logo Header */}
        <div className={cn('brand-row', collapsed && 'justify-center px-0')}>
          {collapsed ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand AgentX Sidebar"
              aria-label="Expand AgentX Sidebar"
              className="brand-slide-logo-btn group"
            >
              <motion.div
                initial={{ scale: 0.9, opacity: 0.8 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="brand-slide-logo-inner"
              >
                <span className="brand-slide-logo-mark">
                  <AgentXLogoSvg size={19} />
                </span>
                <span className="brand-slide-expand-mark" aria-hidden="true">
                  <PanelLeftOpen size={17} strokeWidth={1.75} />
                </span>
              </motion.div>
              <span className="brand-slide-chevron" aria-hidden="true">
                <ChevronRight size={10} strokeWidth={2.4} />
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                className="brand-identity brand-identity-btn"
                onClick={() => onSelectSection('browser-workspace')}
                title="AgentX Workspace"
              >
                <motion.div layout className="brand-logo" aria-hidden="true">
                  <AgentXLogoSvg size={17} />
                </motion.div>
                <AnimatePresence initial={false}>
                  <motion.div
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -6 }}
                    transition={{ duration: 0.18 }}
                    className="brand-text"
                  >
                    <span className="brand-name">AgentX</span>
                    <span className="brand-subtitle">AI Web Browser</span>
                  </motion.div>
                </AnimatePresence>
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={onToggleCollapse}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose size={15} strokeWidth={1.65} />
              </button>
            </>
          )}
        </div>

        {/* Primary Action */}
        <button
          type="button"
          className={cn('new-task-btn', collapsed && 'is-collapsed')}
          onClick={onNewTask}
          title="Open new browser tab (Ctrl+T)"
          aria-label="New Tab"
        >
          <Plus size={15} strokeWidth={1.9} />
          {!collapsed && <span>New Tab</span>}
        </button>

        {/* Navigation Links */}
        <nav className="nav-list" aria-label="Workspace Sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={cn('nav-item', isActive && 'active', collapsed && 'is-collapsed')}
                onClick={() => onSelectSection(item.id)}
                title={item.label}
                aria-current={isActive ? 'page' : undefined}
              >
                {isActive && (
                  <motion.span
                    layoutId="sidebar-active-indicator"
                    className="nav-active-rail"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <span className="nav-item-icon">
                  <Icon size={15} strokeWidth={isActive ? 1.9 : 1.65} />
                </span>
                {!collapsed && <span className="nav-item-label">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer: Clean User Profile + Provided Avatar Stack */}
      <div className={cn('sidebar-bottom', collapsed && 'is-collapsed')}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              className="profile-avatar-btn"
              onClick={() => onSelectSection('settings')}
              title={`${displayName} • Open Settings`}
              aria-label="Open Settings"
            >
              <div className="profile-avatar overflow-hidden">
                {primaryAvatar ? (
                  <img
                    src={primaryAvatar}
                    alt={displayName}
                    className="size-full rounded-full bg-[oklch(0.97_0_0)] object-cover"
                  />
                ) : (
                  initials
                )}
              </div>
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <AvatarStack people={TEAM} max={4} size={28} label="Team members" />
              <span
                className={cn('status-dot shrink-0', backendConnected ? 'success' : 'warning')}
                title={backendConnected ? 'Connected' : 'Connecting'}
              />
            </div>

            <div className="profile-row">
              <div className="profile-chip" title={displayName}>
                <div className="profile-avatar overflow-hidden">
                  {primaryAvatar ? (
                    <img
                      src={primaryAvatar}
                      alt={displayName}
                      className="size-full rounded-full bg-[oklch(0.97_0_0)] object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="profile-meta">
                  <span className="profile-name">{displayName}</span>
                  <span className="profile-role">Workspace</span>
                </div>
              </div>

              <button
                type="button"
                className="icon-btn"
                onClick={() => onSelectSection('settings')}
                title="Open Settings"
                aria-label="Open Settings"
              >
                <Settings size={14} strokeWidth={1.65} />
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
