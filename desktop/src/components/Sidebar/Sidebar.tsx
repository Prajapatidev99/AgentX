import React from 'react';
import {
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
  phase?: string;
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'browser-workspace', label: 'Browser', icon: Compass },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'ai-research', label: 'AI Research', icon: Sparkles, phase: 'P4' },
  { id: 'multi-browser', label: 'Multi-Browser', icon: Layers, phase: 'P7' },
  { id: 'task-history', label: 'History', icon: History },
  { id: 'saved-research', label: 'Saved Research', icon: FolderKanban, phase: 'P8' },
  { id: 'reports', label: 'Reports', icon: FileBarChart2, phase: 'P8' },
  { id: 'automation-library', label: 'Automations', icon: Workflow, phase: 'P10' },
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
  const initials =
    preferences.profileName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'AX';

  return (
    <aside className="sidebar" aria-label="Primary Navigation">
      <div className="sidebar-top">
        <div className="brand-row">
          <div className="brand-identity">
            <div className="brand-logo" aria-hidden="true">
              <AgentXLogoSvg size={17} />
            </div>
            {!collapsed && (
              <div className="brand-text">
                <span className="brand-name">AgentX</span>
                <span className="brand-subtitle">AI Desktop Browser</span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen size={15} strokeWidth={1.65} />
            ) : (
              <PanelLeftClose size={15} strokeWidth={1.65} />
            )}
          </button>
        </div>

        <button
          type="button"
          className="new-task-btn"
          onClick={onNewTask}
          title="Open new browser / AI tab (Ctrl+T)"
        >
          <Plus size={15} strokeWidth={1.8} />
          {!collapsed && <span>New Tab</span>}
        </button>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? 'active' : ''}`}
                onClick={() => onSelectSection(item.id)}
                title={item.label}
              >
                <Icon size={15} strokeWidth={1.65} />
                {!collapsed && (
                  <>
                    <span className="nav-item-label">{item.label}</span>
                    {item.phase && <span className="nav-badge">{item.phase}</span>}
                  </>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="sidebar-bottom">
        {!collapsed && (
          <div className="status-mini-card">
            <div className="status-mini-row">
              <span className="status-mini-label">
                <span className={`status-dot ${backendConnected ? 'success' : 'warning'}`} />
                AI Provider
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                {preferences.aiProvider === 'nvidia-nim' ? 'NVIDIA NIM' : preferences.aiProvider}
              </span>
            </div>
            <div className="status-mini-row">
              <span className="status-mini-label">
                <span className="status-dot success" />
                Browser
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: 11, textTransform: 'capitalize' }}>
                {preferences.defaultBrowserEngine}
              </span>
            </div>
          </div>
        )}

        <div className="profile-row">
          <div className="profile-chip" title={preferences.profileName}>
            <div className="profile-avatar">{initials}</div>
            {!collapsed && (
              <div className="profile-meta">
                <span className="profile-name">{preferences.profileName}</span>
                <span className="profile-role">Phase 2 Browser</span>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => onSelectSection('settings')}
              title="Open Settings"
              aria-label="Open Settings"
            >
              <Settings size={14} strokeWidth={1.65} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
