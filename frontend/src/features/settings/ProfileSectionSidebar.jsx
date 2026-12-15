import { useState } from 'react';
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

export default function ProfileSectionSidebar({
  sections,
  activeId,
  onSelect,
  isOpen = true,
  onToggleOpen,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const activeSection = sections.find((item) => item.id === activeId) ?? sections[0];
  const hasAnyUnsaved = sections.some((item) => item.hasUnsaved);

  function handleSelect(id) {
    setMobileOpen(false);
    onSelect?.(id);
  }

  return (
    <>
      {/* Mobile / Tablet Collapsible Table of Contents */}
      <div className="lg:hidden">
        <div className="relative">
          <button
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="profile-mobile-toc-menu"
            data-testid="profile-mobile-toc-toggle"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] px-4 py-2.5 text-left text-sm font-semibold text-[var(--atelier-ink-strong)] shadow-[var(--atelier-shadow-sm)] transition-colors hover:bg-[var(--atelier-canvas-band)]"
          >
            <span className="flex min-w-0 items-center gap-2">
              {mobileOpen ? (
                <PanelLeftClose className="h-4 w-4 shrink-0 text-[var(--atelier-ochre)]" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="h-4 w-4 shrink-0 text-[var(--atelier-ochre)]" aria-hidden="true" />
              )}
              <span className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--atelier-ochre)]">
                Mục lục
              </span>
              <span aria-hidden="true" className="text-[var(--atelier-seam-heavy)]">—</span>
              <span className="truncate">{activeSection?.label}</span>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--atelier-ink-muted)] transition-transform ${mobileOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {mobileOpen && (
            <nav
              id="profile-mobile-toc-menu"
              aria-label="Mục lục trang thông tin cá nhân"
              className="mt-2 space-y-1 rounded-[12px] border border-[var(--atelier-seam-medium)] bg-[var(--atelier-paper)] p-2 shadow-[var(--atelier-shadow-paper)]"
            >
              {sections.map((section) => {
                const Icon = section.icon;
                const isActive = section.id === activeId;
                return (
                  <button
                    key={section.id}
                    type="button"
                    aria-current={isActive ? 'location' : undefined}
                    onClick={() => handleSelect(section.id)}
                    className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition-colors ${
                      isActive
                        ? 'bg-[var(--atelier-canvas-band)] font-bold text-[var(--atelier-structural)]'
                        : 'font-medium text-[var(--atelier-ink-muted)] hover:bg-[var(--atelier-canvas)] hover:text-[var(--atelier-ink-strong)]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                      <span className="truncate">{section.label}</span>
                    </span>
                    {section.hasUnsaved && (
                      <span
                        aria-label="Có thay đổi chưa lưu"
                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--atelier-amber)]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      </div>

      {/* Desktop Sticky Left Navigation Rail (Collapsible) */}
      <aside className="hidden lg:block lg:sticky lg:top-24 lg:self-start">
        {isOpen ? (
          <nav aria-label="Mục lục trang thông tin cá nhân" data-testid="profile-section-sidebar">
            <div className="mb-3 flex items-center justify-between gap-2 pl-2.5">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--atelier-ochre)]">
                Mục lục
              </p>
              <button
                type="button"
                onClick={onToggleOpen}
                aria-label="Ẩn mục lục"
                title="Ẩn mục lục"
                aria-expanded="true"
                data-testid="sidebar-collapse-btn"
                className="ws-sidebar-toggle"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <ul className="space-y-1 border-l border-[var(--atelier-seam)]">
              {sections.map((section) => {
                const Icon = section.icon;
                const isActive = section.id === activeId;
                return (
                  <li key={section.id}>
                    <button
                      type="button"
                      aria-current={isActive ? 'location' : undefined}
                      onClick={() => handleSelect(section.id)}
                      className={`ws-toc-item ${isActive ? 'ws-toc-item--active' : ''}`}
                    >
                      {Icon && (
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? 'text-[var(--atelier-ochre)]' : 'text-[var(--atelier-ink-muted)]'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate">{section.label}</span>
                      {section.hasUnsaved && (
                        <span
                          title="Có thay đổi chưa lưu"
                          aria-label="Có thay đổi chưa lưu"
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--atelier-amber)]"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={onToggleOpen}
              aria-label="Hiện mục lục"
              title="Hiện mục lục"
              aria-expanded="false"
              data-testid="sidebar-expand-btn"
              className="ws-sidebar-toggle shadow-sm"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
            {hasAnyUnsaved && (
              <span
                title="Có thay đổi chưa lưu"
                aria-label="Có thay đổi chưa lưu"
                className="h-1.5 w-1.5 rounded-full bg-[var(--atelier-amber)]"
              />
            )}
          </div>
        )}
      </aside>
    </>
  );
}
