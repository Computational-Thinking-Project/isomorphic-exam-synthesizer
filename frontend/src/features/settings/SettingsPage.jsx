import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  FileCode2,
  FileText,
  FileType2,
  Layers,
  Pencil,
  SlidersHorizontal,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuthStore } from '../auth/authStore.js';
import { googleAvatarUrl } from '../auth/googleAvatarUrl.js';
import UserAvatar from '../auth/UserAvatar.jsx';
import ExamMetadataForm from './ExamMetadataForm.jsx';
import ProfileSectionSidebar from './ProfileSectionSidebar.jsx';
import { examSettingsClient } from '../../services/examSettingsService.js';
import {
  readDefaultNumVersions,
  SYSTEM_DEFAULT_NUM_VERSIONS,
  writeDefaultNumVersions,
} from './defaultVersionsPreference.js';
import {
  readDefaultOutputFormat,
  SUPPORTED_OUTPUT_FORMATS,
  SYSTEM_DEFAULT_OUTPUT_FORMAT,
  writeDefaultOutputFormat,
} from './defaultOutputFormatPreference.js';
import {
  readDefaultShufflePreferences,
  SYSTEM_DEFAULT_SHUFFLE_PREFERENCES,
  writeDefaultShufflePreferences,
} from './defaultShufflePreferences.js';

const MISSING = 'Chưa có thông tin';
const DISPLAY_NAME_PREFIX = 'exam-mirror.profile.display-name.v1:';
const SIDEBAR_OPEN_PREFIX = 'exam-mirror.profile.sidebar-open.v1:';

const joinDateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});

const FORMAT_ICONS = {
  pdf: FileText,
  tex: FileCode2,
  md: FileType2,
};

function profileValue(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function formatJoinDate(value) {
  const time = Date.parse(profileValue(value));
  return Number.isFinite(time) ? joinDateFormat.format(time) : MISSING;
}

function readLocalDisplayName(userId) {
  if (!userId) return '';
  try {
    return profileValue(window.localStorage.getItem(DISPLAY_NAME_PREFIX + userId));
  } catch {
    return '';
  }
}

function writeLocalDisplayName(userId, nextName) {
  if (!userId) return false;
  try {
    window.localStorage.setItem(DISPLAY_NAME_PREFIX + userId, nextName);
    return true;
  } catch {
    return false;
  }
}

function readSidebarOpen(userId) {
  if (!userId) return true;
  try {
    const raw = window.localStorage.getItem(SIDEBAR_OPEN_PREFIX + userId);
    return raw === '0' ? false : true;
  } catch {
    return true;
  }
}

function writeSidebarOpen(userId, open) {
  if (!userId) return;
  try {
    window.localStorage.setItem(SIDEBAR_OPEN_PREFIX + userId, open ? '1' : '0');
  } catch {
    // Ignore storage denial for optional layout preference.
  }
}

function getSheetStyle(index, count) {
  const offset = index - (count - 1) / 2;
  return {
    '--base-x': `${offset * 3.5}px`,
    '--base-rot': `${offset * 4}deg`,
    '--fan-x': `${offset * 7.5}px`,
    '--fan-rot': `${offset * 9}deg`,
    zIndex: index + 1,
  };
}

function SettingsContent({ profile, authUser, metadataClient, sessionVersion }) {
  const [savedName, setSavedName] = useState(
    () => readLocalDisplayName(profile.id) || profileValue(profile.name),
  );
  const [editingTarget, setEditingTarget] = useState(null);
  const [nameDraft, setNameDraft] = useState('');
  const [nameError, setNameError] = useState('');
  const [nameNotice, setNameNotice] = useState('');

  const [savedLocalPrefs, setSavedLocalPrefs] = useState(() => {
    const savedShuffle = readDefaultShufflePreferences(profile.id) ?? SYSTEM_DEFAULT_SHUFFLE_PREFERENCES;
    return {
      outputFormat: readDefaultOutputFormat(profile.id) ?? SYSTEM_DEFAULT_OUTPUT_FORMAT,
      numVersions: readDefaultNumVersions(profile.id) ?? SYSTEM_DEFAULT_NUM_VERSIONS,
      shuffleQuestions: savedShuffle.shuffle_questions,
      shuffleOptions: savedShuffle.shuffle_options,
    };
  });
  const [draftLocalPrefs, setDraftLocalPrefs] = useState(savedLocalPrefs);
  const [localFeedback, setLocalFeedback] = useState(null);

  const [metadataDirty, setMetadataDirty] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => readSidebarOpen(profile.id));
  const [activeSectionId, setActiveSectionId] = useState('profile-overview');
  const scrollLockTimerRef = useRef(null);
  const scrollingLockedRef = useRef(false);

  const [eduSummary, setEduSummary] = useState({
    grade: '',
    localClass: '',
    school: '',
  });

  const handleSummaryChange = useCallback((summary) => {
    setEduSummary(summary);
  }, []);

  const handleDirtyChange = useCallback((isDirty) => {
    setMetadataDirty(Boolean(isDirty));
  }, []);

  const email = profileValue(profile.email);
  const effectiveName = savedName;
  const displayName = effectiveName || email || 'Tài khoản';
  const avatar = googleAvatarUrl(profile.id, authUser);

  const activeFormatObj = SUPPORTED_OUTPUT_FORMATS.find(
    (fmt) => fmt.id === savedLocalPrefs.outputFormat,
  ) ?? SUPPORTED_OUTPUT_FORMATS[0];

  const k12SummaryParts = [
    eduSummary.grade ? `Khối ${eduSummary.grade}` : null,
    eduSummary.localClass ? `Lớp ${eduSummary.localClass}` : null,
  ].filter(Boolean);

  const hasLocalChanges = Object.keys(draftLocalPrefs).some(
    (key) => draftLocalPrefs[key] !== savedLocalPrefs[key],
  );

  const tocSections = useMemo(() => [
    { id: 'profile-overview', label: 'Tổng quan hồ sơ', icon: User, hasUnsaved: Boolean(editingTarget) },
    { id: 'profile-account', label: 'Thông tin tài khoản', icon: UserCheck, hasUnsaved: false },
    { id: 'profile-school', label: 'Thông tin trường học & Lớp', icon: Building2, hasUnsaved: metadataDirty },
    { id: 'profile-exam-structure', label: 'Cấu trúc đề', icon: Layers, hasUnsaved: false },
    { id: 'profile-exam-schedule', label: 'Lịch kiểm tra', icon: Calendar, hasUnsaved: false },
    { id: 'profile-defaults', label: 'Tùy chọn mặc định', icon: SlidersHorizontal, hasUnsaved: hasLocalChanges },
  ], [editingTarget, hasLocalChanges, metadataDirty]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const ids = [
      'profile-overview',
      'profile-account',
      'profile-school',
      'profile-exam-structure',
      'profile-exam-schedule',
      'profile-defaults',
    ];
    const elements = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (elements.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (scrollingLockedRef.current) return;
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0 },
    );

    const handleScrollBottom = () => {
      if (scrollingLockedRef.current) return;
      const doc = document.documentElement;
      if (window.innerHeight + window.scrollY >= doc.scrollHeight - 24) {
        setActiveSectionId('profile-defaults');
      }
    };

    elements.forEach((el) => observer.observe(el));
    window.addEventListener('scroll', handleScrollBottom, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', handleScrollBottom);
      if (scrollLockTimerRef.current) {
        clearTimeout(scrollLockTimerRef.current);
      }
    };
  }, []);

  function handleSelectSection(id) {
    setActiveSectionId(id);
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    scrollingLockedRef.current = true;
    if (scrollLockTimerRef.current) clearTimeout(scrollLockTimerRef.current);
    scrollLockTimerRef.current = setTimeout(() => {
      scrollingLockedRef.current = false;
    }, 700);

    const prefersReduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = prefersReduced ? 'auto' : 'smooth';

    const scrollTarget = () => {
      const target = document.getElementById(id);
      if (!target) return;

      const header = document.querySelector('header');
      const isStickyHeader = header && typeof window.getComputedStyle === 'function'
        && window.getComputedStyle(header).position === 'sticky';
      const headerHeight = isStickyHeader ? Math.ceil(header.getBoundingClientRect().height) : 0;

      if (typeof window.scrollTo === 'function' && typeof target.getBoundingClientRect === 'function') {
        const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - headerHeight - 16);
        window.scrollTo({ top, behavior });
      } else if (typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior, block: 'start' });
      }
    };

    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(scrollTarget);
    } else {
      scrollTarget();
    }
  }

  function toggleSidebarOpen() {
    setSidebarOpen((prev) => {
      const next = !prev;
      writeSidebarOpen(profile.id, next);
      return next;
    });
  }

  function startEditName(target) {
    setEditingTarget(target);
    setNameDraft(savedName);
    setNameError('');
    setNameNotice('');
  }

  function cancelNameEdit() {
    setEditingTarget(null);
    setNameDraft(savedName);
    setNameError('');
  }

  function commitNameEdit() {
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameError('Họ và tên không được để trống.');
      return;
    }

    writeLocalDisplayName(profile.id, trimmed);
    setSavedName(trimmed);
    useAuthStore.setState((state) => (
      state.user?.id === profile.id
        ? { user: { ...state.user, name: trimmed } }
        : state
    ));
    setEditingTarget(null);
    setNameError('');
    setNameNotice('Đã cập nhật tên hiển thị.');
  }

  function handleNameKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitNameEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelNameEdit();
    }
  }

  function updateLocalPref(key, nextValue) {
    if (draftLocalPrefs[key] === nextValue) return;
    setDraftLocalPrefs((prev) => ({ ...prev, [key]: nextValue }));
    setLocalFeedback(null);
  }

  function saveLocalPreferences(event) {
    event.preventDefault();
    if (!hasLocalChanges) return;

    let nextSavedOutputFormat = savedLocalPrefs.outputFormat;
    let nextSavedNumVersions = savedLocalPrefs.numVersions;

    if (draftLocalPrefs.outputFormat !== savedLocalPrefs.outputFormat) {
      if (!writeDefaultOutputFormat(profile.id, draftLocalPrefs.outputFormat)) {
        setLocalFeedback('error');
        return;
      }
      nextSavedOutputFormat = draftLocalPrefs.outputFormat;
    }

    if (draftLocalPrefs.numVersions !== savedLocalPrefs.numVersions) {
      if (!writeDefaultNumVersions(profile.id, draftLocalPrefs.numVersions)) {
        setSavedLocalPrefs({
          ...savedLocalPrefs,
          outputFormat: nextSavedOutputFormat,
          numVersions: nextSavedNumVersions,
        });
        setLocalFeedback('error');
        return;
      }
      nextSavedNumVersions = draftLocalPrefs.numVersions;
    }

    if (
      draftLocalPrefs.shuffleQuestions !== savedLocalPrefs.shuffleQuestions
      || draftLocalPrefs.shuffleOptions !== savedLocalPrefs.shuffleOptions
    ) {
      if (
        !writeDefaultShufflePreferences(profile.id, {
          shuffle_questions: draftLocalPrefs.shuffleQuestions,
          shuffle_options: draftLocalPrefs.shuffleOptions,
        })
      ) {
        setSavedLocalPrefs({
          ...savedLocalPrefs,
          outputFormat: nextSavedOutputFormat,
          numVersions: nextSavedNumVersions,
        });
        setLocalFeedback('error');
        return;
      }
    }

    setSavedLocalPrefs(draftLocalPrefs);
    setLocalFeedback('saved');
  }

  return (
    <div className="ws-canvas min-h-full">
      <main className="w-full">
        {/* Section A — Profile Overview (Deep Walnut Asymmetric Studio Spread) */}
        <section
          id="profile-overview"
          data-profile-section="true"
          aria-label="Tổng quan hồ sơ cá nhân"
          className="ws-band-walnut scroll-mt-28"
        >
          <div className="mx-auto max-w-[1480px] px-4 pb-12 pt-8 sm:px-6 sm:pb-16 sm:pt-10 lg:px-8 xl:px-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="ws-eyebrow ws-eyebrow--light">Hồ sơ cá nhân</h1>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#e6ad5c]/30 bg-white/5 px-3 py-1 text-xs font-semibold text-[#fbf7ee]/90">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#e6ad5c]" />
                Tài khoản Google
              </span>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-center">
              <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-7">
                <div className="ws-portrait-ring">
                  <UserAvatar key={avatar} src={avatar} name={displayName} size="lg" />
                </div>
                <div className="min-w-0 flex-1">
                  {editingTarget === 'overview' ? (
                    <div className="max-w-md space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label="Chỉnh sửa tên hiển thị"
                          data-testid="overview-name-input"
                          value={nameDraft}
                          autoFocus
                          onChange={(event) => {
                            setNameDraft(event.target.value);
                            if (nameError) setNameError('');
                          }}
                          onKeyDown={handleNameKeyDown}
                          className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[#e6ad5c]/60 bg-[#2a1c12] px-3.5 py-2 text-base font-bold text-[#fbf7ee] placeholder-[#fbf7ee]/45 focus:border-[#e6ad5c] focus:outline-none focus:ring-2 focus:ring-[#e6ad5c]/30"
                        />
                        <button
                          type="button"
                          aria-label="Lưu tên"
                          data-testid="overview-name-save"
                          onClick={commitNameEdit}
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e6ad5c] text-[#1d1813] transition-colors hover:bg-[#f0be74]"
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Hủy chỉnh sửa tên"
                          data-testid="overview-name-cancel"
                          onClick={cancelNameEdit}
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#e6ad5c]/35 bg-white/5 text-[#fbf7ee] transition-colors hover:bg-white/15"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      {nameError && (
                        <p role="alert" className="text-xs font-semibold text-[#fecdd3]">
                          {nameError}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <p
                        data-testid="overview-display-name"
                        className="break-words text-[clamp(1.85rem,3.6vw,2.7rem)] font-extrabold leading-[1.1] tracking-tight text-[#fbf7ee]"
                      >
                        {displayName}
                      </p>
                      <button
                        type="button"
                        aria-label="Chỉnh sửa tên hiển thị"
                        data-testid="overview-name-edit-btn"
                        onClick={() => startEditName('overview')}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e6ad5c]/35 bg-white/5 text-[#e6ad5c] transition-colors hover:bg-white/15 hover:text-[#fbf7ee]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {email && email !== displayName && (
                    <p className="mt-2 break-all text-sm font-medium text-[#fbf7ee]/75">
                      {email}
                    </p>
                  )}

                  {nameNotice && editingTarget === null && (
                    <p role="status" className="mt-2 text-xs font-semibold text-[#b7d8c1]">
                      {nameNotice}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#e6ad5c]/25 bg-[#2a1c12]/65 p-4 text-[#fbf7ee]">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#e6ad5c]/90">
                  Đang áp dụng mặc định
                </p>
                <ul className="mt-2.5 space-y-1.5 text-sm">
                  <li className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-[#fbf7ee]/70">Ngữ cảnh lớp</span>
                    <span className="truncate font-semibold text-[#fbf7ee]">
                      {k12SummaryParts.length > 0 ? k12SummaryParts.join(' · ') : 'Chưa thiết lập'}
                    </span>
                  </li>
                  {eduSummary.school && (
                    <li className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-[#fbf7ee]/70">Trường</span>
                      <span className="truncate font-semibold text-[#fbf7ee]">
                        {eduSummary.school}
                      </span>
                    </li>
                  )}
                  <li className="flex items-baseline justify-between gap-2 border-t border-[#e6ad5c]/15 pt-1.5">
                    <span className="text-xs text-[#fbf7ee]/70">Xuất &amp; Sinh đề</span>
                    <span className="font-semibold text-[#e6ad5c]">
                      {activeFormatObj.label} · {savedLocalPrefs.numVersions} mã đề
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Body Shell: Collapsible Left Section Sidebar + Adaptive Right Content */}
        <div className="mx-auto max-w-[1480px] px-4 pb-14 pt-5 sm:px-6 lg:px-8 lg:pt-0 xl:px-10">
          <div className={`ws-profile-shell ${sidebarOpen ? '' : 'ws-profile-shell--collapsed'}`}>
            <div className="lg:pt-8">
              <ProfileSectionSidebar
                sections={tocSections}
                activeId={activeSectionId}
                onSelect={handleSelectSection}
                isOpen={sidebarOpen}
                onToggleOpen={toggleSidebarOpen}
              />
            </div>

            <div data-testid="profile-main-column" className="ws-profile-main min-w-0 space-y-10">
              {/* Section B — Personal Information (Floating Editorial Dossier Strip) */}
              <section
                id="profile-account"
                data-profile-section="true"
                aria-labelledby="settings-account-heading"
                className="scroll-mt-28 lg:-mt-8"
              >
                <div className="ws-dossier-bar p-5 sm:px-7 sm:py-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#8c5828]/15 pb-3.5">
                    <h2 id="settings-account-heading" className="text-sm font-extrabold uppercase tracking-[0.12em] text-[#3d291a]">
                      Thông tin tài khoản
                    </h2>
                    <span className="text-xs font-medium text-[#5b5145]">
                      Hồ sơ cá nhân
                    </span>
                  </div>

                  <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-0">
                    <div className="sm:pr-6">
                      <dt className="text-xs font-bold uppercase tracking-[0.12em] text-[#9a5b13]">
                        Họ và tên
                      </dt>
                      <dd className="mt-1 break-words text-sm font-semibold text-[#1d1813] sm:text-base">
                        {editingTarget === 'account' ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                aria-label="Chỉnh sửa họ và tên"
                                data-testid="account-name-input"
                                value={nameDraft}
                                autoFocus
                                onChange={(event) => {
                                  setNameDraft(event.target.value);
                                  if (nameError) setNameError('');
                                }}
                                onKeyDown={handleNameKeyDown}
                                className="ws-input !min-h-[38px] !py-1.5 text-sm font-semibold"
                              />
                              <button
                                type="button"
                                aria-label="Lưu họ và tên"
                                data-testid="account-name-save"
                                onClick={commitNameEdit}
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#3d291a] text-[#fbf7ee] transition-colors hover:bg-[#2a1c12]"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label="Hủy chỉnh sửa họ và tên"
                                data-testid="account-name-cancel"
                                onClick={cancelNameEdit}
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#8c5828]/30 bg-[#f7f3e8] text-[#5b5145] transition-colors hover:bg-[#efe8d9]"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            {nameError && (
                              <p role="alert" className="text-xs font-semibold text-[#a32b32]">
                                {nameError}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span data-testid="account-display-name">
                              {effectiveName || MISSING}
                            </span>
                            <button
                              type="button"
                              aria-label="Chỉnh sửa họ và tên"
                              data-testid="account-name-edit-btn"
                              onClick={() => startEditName('account')}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#9a5b13] transition-colors hover:bg-[#efe8d9] hover:text-[#3d291a]"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </dd>
                    </div>

                    <div className="sm:border-l sm:border-[#8c5828]/15 sm:px-6">
                      <dt className="text-xs font-bold uppercase tracking-[0.12em] text-[#9a5b13]">
                        Email
                      </dt>
                      <dd className="mt-1 break-words text-sm font-semibold text-[#1d1813] sm:text-base">
                        {email || MISSING}
                      </dd>
                    </div>

                    <div className="sm:border-l sm:border-[#8c5828]/15 sm:pl-6">
                      <dt className="text-xs font-bold uppercase tracking-[0.12em] text-[#9a5b13]">
                        Ngày tham gia
                      </dt>
                      <dd className="mt-1 break-words text-sm font-semibold text-[#1d1813] sm:text-base">
                        {formatJoinDate(profile.created_at)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </section>

              {/* Phần 1 — Thông tin trường học, Cấu trúc đề & Lịch kiểm tra */}
              <ExamMetadataForm
                client={metadataClient}
                accountId={profile.id}
                sessionVersion={sessionVersion}
                onSummaryChange={handleSummaryChange}
                onDirtyChange={handleDirtyChange}
              />

              {/* Phần 2 — Tùy chọn mặc định (1 nút Lưu duy nhất ở cuối) */}
              <section
                id="profile-defaults"
                data-profile-section="true"
                aria-labelledby="settings-generation-heading"
                className="ws-arch-band-linen scroll-mt-28 rounded-[28px] border border-[#8c5828]/25 px-5 py-9 sm:px-8 sm:py-11"
              >
                <div className="grid grid-cols-1 gap-8 xl:grid-cols-[210px_minmax(0,1fr)] xl:gap-9">
                  <div className="xl:sticky xl:top-24 xl:self-start">
                    <span aria-hidden="true" className="ws-chapter-numeral">02</span>
                    <p className="mt-1 text-xs font-bold uppercase tracking-[0.14em] text-[#9a5b13]">
                      Phần 2 · Tùy chọn mặc định
                    </p>
                    <h2 id="settings-generation-heading" className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#1d1813]">
                      Cấu hình Export &amp; Sinh đề
                    </h2>
                    <div className="mt-3">
                      <span className="ws-scope-pill ws-scope-pill--local">Lưu trên trình duyệt này</span>
                    </div>
                    <p id="settings-versions-hint" className="mt-3 text-sm leading-relaxed text-[#5b5145]">
                      Nếu chưa lưu, phiên mới dùng 2 mã đề. Bạn vẫn có thể đổi ở bước Cấu hình và sinh đề.
                    </p>

                    <div className="mt-5">
                      <span
                        data-testid="local-prefs-sync-status"
                        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
                          hasLocalChanges
                            ? 'border-[#c8832b]/45 bg-[#fff6e7] text-[#9a5b13]'
                            : 'border-[#b7d8c1] bg-[#eaf5ed] text-[#255c3b]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 rounded-full ${hasLocalChanges ? 'bg-[#c8832b]' : 'bg-[#255c3b]'}`}
                        />
                        {hasLocalChanges ? 'Có thay đổi chưa lưu' : 'Đã lưu trên trình duyệt này'}
                      </span>
                    </div>
                  </div>

                  <form id="settings-local-versions" onSubmit={saveLocalPreferences} className="space-y-9">
                    {/* Module 2A: Default Output Format */}
                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#9a5b13]">
                          Định dạng Export mặc định
                        </h3>
                        <span className="text-xs font-medium text-[#5b5145]">
                          Có thể đổi tự do khi Export
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-[#5b5145]">
                        Chọn định dạng khởi tạo khi mở màn Xuất tài liệu. Các lần xuất cụ thể vẫn có thể đổi sang định dạng khác mà không bị khóa.
                      </p>

                      <div
                        role="radiogroup"
                        aria-label="Định dạng xuất mặc định"
                        className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
                      >
                        {SUPPORTED_OUTPUT_FORMATS.map((fmt) => {
                          const isSelected = draftLocalPrefs.outputFormat === fmt.id;
                          const isSavedChoice = savedLocalPrefs.outputFormat === fmt.id;
                          const Icon = FORMAT_ICONS[fmt.id] || FileText;
                          return (
                            <button
                              key={fmt.id}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              onClick={() => updateLocalPref('outputFormat', fmt.id)}
                              className={`ws-format-card ${isSelected ? 'ws-format-card--active' : ''}`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#8c5828]/20 bg-[#f7f3e8] text-[#3d291a]">
                                  <Icon className="h-4 w-4" aria-hidden="true" />
                                </span>
                                {isSavedChoice ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-[#b7d8c1] bg-[#eaf5ed] px-2 py-0.5 text-[11px] font-bold text-[#255c3b]">
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                    Đang dùng
                                  </span>
                                ) : (
                                  <span className="rounded-full border border-[#8c5828]/20 bg-[#f7f3e8] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#5b5145]">
                                    {fmt.ext}
                                  </span>
                                )}
                              </div>

                              <div>
                                <div className="flex items-baseline gap-2">
                                  <span className="text-base font-extrabold text-[#1d1813]">
                                    {fmt.label}
                                  </span>
                                  <span className="text-xs font-medium text-[#9a5b13]">
                                    {fmt.badge}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-[#5b5145]">
                                  {fmt.summary}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Module 2B: Số mã đề mặc định */}
                    <fieldset aria-describedby="settings-versions-hint" className="border-t border-[#8c5828]/20 pt-8">
                      <legend className="text-xs font-bold uppercase tracking-[0.14em] text-[#9a5b13]">
                        Số mã đề mặc định
                      </legend>
                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                        {[1, 2, 3, 4].map((count) => {
                          const isSelected = draftLocalPrefs.numVersions === count;
                          const isSavedChoice = savedLocalPrefs.numVersions === count;
                          return (
                            <label
                              key={count}
                              className={`ws-stack-tile ${isSelected ? 'ws-stack-tile--active' : ''}`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <input
                                  type="radio"
                                  name="default-versions"
                                  value={count}
                                  checked={isSelected}
                                  onChange={() => updateLocalPref('numVersions', count)}
                                  className="h-4 min-h-0 w-4 shrink-0 accent-[#9a5b13] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#304c9d]"
                                />
                                {isSavedChoice ? (
                                  <span className="rounded-full border border-[#b7d8c1] bg-[#eaf5ed] px-2 py-0.5 text-[11px] font-bold text-[#255c3b]">
                                    Đang lưu
                                  </span>
                                ) : (
                                  <span className="font-mono text-xs font-semibold text-[#5b5145]/75">
                                    0{count}
                                  </span>
                                )}
                              </div>

                              <div aria-hidden="true" className="ws-paper-fan my-1">
                                {Array.from({ length: count }, (_, idx) => (
                                  <span
                                    key={idx}
                                    className="ws-paper-sheet-mini"
                                    style={getSheetStyle(idx, count)}
                                  />
                                ))}
                              </div>

                              <div className="flex items-baseline justify-between gap-1.5 border-t border-[#8c5828]/15 pt-2.5">
                                <span className="ws-serif-italic text-2xl tabular-nums leading-none text-[#3d291a]">
                                  0{count}
                                </span>
                                <span className="text-sm font-bold text-[#1d1813]">
                                  {count} mã đề
                                </span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>

                    {/* Module 2C: Tùy chọn xáo trộn mặc định */}
                    <div className="border-t border-[#8c5828]/20 pt-8">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#9a5b13]">
                          Tùy chọn xáo trộn mặc định
                        </h3>
                        <span className="text-xs font-medium text-[#5b5145]">
                          Áp dụng cho lần tạo đề tiếp theo
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm text-[#5b5145]">
                        Thiết lập trạng thái bật/tắt mặc định khi khởi tạo phiên sinh đề mới. Không áp dụng ngược lại cho các đề đã tạo trước đó.
                      </p>

                      <div className="mt-4 divide-y divide-[#8c5828]/15 overflow-hidden rounded-2xl border border-[#8c5828]/25 bg-[#fbf7ee]">
                        {[
                          {
                            key: 'shuffleQuestions',
                            id: 'default-shuffle-questions',
                            label: 'Xáo trộn câu hỏi',
                            description: 'Thay đổi thứ tự các câu hỏi giữa các mã đề khi tạo đề mới.',
                          },
                          {
                            key: 'shuffleOptions',
                            id: 'default-shuffle-options',
                            label: 'Xáo trộn câu trả lời',
                            description: 'Đảo thứ tự các phương án trả lời (A, B, C, D) trong từng câu hỏi.',
                          },
                        ].map((item) => {
                          const enabled = Boolean(draftLocalPrefs[item.key]);
                          const isSaved = Boolean(savedLocalPrefs[item.key]);
                          return (
                            <div
                              key={item.key}
                              className="flex min-h-[68px] items-center justify-between gap-4 px-4 py-3.5 sm:px-5"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <label
                                    htmlFor={item.id}
                                    className="cursor-pointer text-sm font-bold text-[#1d1813]"
                                  >
                                    {item.label}
                                  </label>
                                  {isSaved && (
                                    <span className="rounded-full border border-[#f0d26b] bg-[#fef7dd] px-2 py-0.5 text-[11px] font-bold text-[#5e4a12]">
                                      Đang bật mặc định
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs leading-relaxed text-[#5b5145]">
                                  {item.description}
                                </p>
                              </div>

                              <div className="flex shrink-0 items-center gap-2.5 self-center">
                                <span
                                  aria-hidden="true"
                                  className={`w-6 text-right font-mono text-xs font-semibold ${
                                    enabled ? 'text-[#9a5b13]' : 'text-[#5b5145]'
                                  }`}
                                >
                                  {enabled ? 'Bật' : 'Tắt'}
                                </span>
                                <button
                                  id={item.id}
                                  type="button"
                                  role="switch"
                                  aria-checked={enabled}
                                  aria-label={item.label}
                                  onClick={() => updateLocalPref(item.key, !enabled)}
                                  className={`relative inline-flex h-5 w-9 !min-h-0 !min-w-0 shrink-0 cursor-pointer items-center rounded-full border p-[1px] transition-colors duration-150 ease-out focus-visible:!outline focus-visible:!outline-2 focus-visible:!outline-offset-2 focus-visible:!outline-[#9a5b13] ${
                                    enabled
                                      ? 'border-[#9a5b13]/70 bg-[#c8832b] hover:bg-[#b57423]'
                                      : 'border-[#8c5828]/30 bg-[#d6cfc2] hover:bg-[#c9c0b1]'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`inline-block h-4 w-4 rounded-full bg-[#fbf7ee] shadow-[0_1px_2px_rgba(29,24,19,0.22)] transition-transform duration-150 ease-out ${
                                      enabled ? 'translate-x-4' : 'translate-x-0'
                                    }`}
                                  />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Một nút Lưu duy nhất ở cuối Phần 2 cho toàn bộ tùy chọn */}
                    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-3 border-t border-[#8c5828]/20 pt-5">
                      {localFeedback === 'saved' && (
                        <p role="status" className="me-auto rounded-full border border-[#b7d8c1] bg-[#eaf5ed] px-3.5 py-1.5 text-sm font-semibold text-[#255c3b]">
                          Đã lưu cài đặt trên trình duyệt này.
                        </p>
                      )}
                      {localFeedback === 'error' && (
                        <p role="alert" className="me-auto rounded-full border border-[#a32b32]/25 bg-[#fff1f2] px-3.5 py-1.5 text-sm font-semibold text-[#a32b32]">
                          Chưa lưu được. Hãy kiểm tra quyền lưu dữ liệu của trình duyệt rồi thử lại.
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={!hasLocalChanges}
                        className="ws-pill-btn ws-pill-btn--primary"
                      >
                        Lưu tùy chọn mặc định trên trình duyệt này
                      </button>
                    </div>
                  </form>
                </div>
              </section>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function SettingsPage({ metadataClient = examSettingsClient }) {
  const profile = useAuthStore((state) => state.user);
  const authUser = useAuthStore((state) => state.session?.user);
  const sessionVersion = useAuthStore((state) => state.sessionVersion);

  return profile?.id ? (
    <SettingsContent
      key={`${profile.id}:${sessionVersion}`}
      profile={profile}
      authUser={authUser}
      metadataClient={metadataClient}
      sessionVersion={sessionVersion}
    />
  ) : null;
}
