const HIERARCHY_STORE_PREFIX = 'exam-mirror.settings.school-hierarchy.v1:';
const LEGACY_CLASS_PREFIX = 'exam-mirror.settings.local-class.v1:';
const LEGACY_CUSTOM_SCHOOLS_PREFIX = 'exam-mirror.settings.custom-options.v1:';

export const EDUCATION_LEVELS = [
  { id: 'tieu_hoc', label: 'Tiểu học', rangeLabel: 'Khối 1–5', grades: [1, 2, 3, 4, 5] },
  { id: 'thcs', label: 'THCS', rangeLabel: 'Khối 6–9', grades: [6, 7, 8, 9] },
  { id: 'thpt', label: 'THPT', rangeLabel: 'Khối 10–12', grades: [10, 11, 12] },
];

const LEVEL_MAP = Object.fromEntries(EDUCATION_LEVELS.map((lvl) => [lvl.id, lvl]));

const SEED_SCHOOLS = [
  {
    id: 'seed-thpt-lhp',
    name: 'THPT Chuyên Lê Hồng Phong',
    levels: ['thpt'],
    grades: {
      10: ['10A1', '10A2', '10 Chuyên Toán'],
      11: ['11A1', '11A2'],
      12: ['12A1', '12A2', '12A3', '12 Chuyên Toán'],
    },
    custom: false,
  },
  {
    id: 'seed-thpt-nth',
    name: 'THPT Nguyễn Thượng Hiền',
    levels: ['thpt'],
    grades: {
      10: ['10A1', '10A2'],
      11: ['11A1', '11A2'],
      12: ['12A1', '12A2'],
    },
    custom: false,
  },
  {
    id: 'seed-thpt-gd',
    name: 'THPT Gia Định',
    levels: ['thpt'],
    grades: {
      10: ['10A1', '10B1'],
      11: ['11A1', '11B1'],
      12: ['12A1', '12B1'],
    },
    custom: false,
  },
  {
    id: 'seed-thcs-nd',
    name: 'THCS Nguyễn Du',
    levels: ['thcs'],
    grades: {
      6: ['6A1', '6A2'],
      7: ['7A1', '7A2'],
      8: ['8A1', '8A2', '8A3'],
      9: ['9A1', '9A2'],
    },
    custom: false,
  },
  {
    id: 'seed-thcs-colette',
    name: 'THCS Colette',
    levels: ['thcs'],
    grades: {
      6: ['6A1', '6A2'],
      7: ['7A1', '7A2'],
      8: ['8A1', '8A2'],
      9: ['9A1', '9A2'],
    },
    custom: false,
  },
  {
    id: 'seed-th-nbk',
    name: 'Tiểu học Nguyễn Bỉnh Khiêm',
    levels: ['tieu_hoc'],
    grades: {
      1: ['1A1', '1A2'],
      2: ['2A1', '2A2'],
      3: ['3A1'],
      4: ['4A1'],
      5: ['5A1', '5A2'],
    },
    custom: false,
  },
  {
    id: 'seed-liencap-lqd',
    name: 'Trường Liên cấp THCS & THPT Lê Quý Đôn',
    levels: ['thcs', 'thpt'],
    grades: {
      6: ['6A1'],
      7: ['7A1'],
      8: ['8A1'],
      9: ['9A1'],
      10: ['10A1'],
      11: ['11A1'],
      12: ['12A1'],
    },
    custom: false,
  },
];

export function normalizeSearchText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function inferLevelsFromSchoolName(name) {
  const norm = normalizeSearchText(name);
  if (!norm) return [];

  const matched = [];
  if (norm.includes('tieu hoc') || /\bth\b/.test(norm)) {
    matched.push('tieu_hoc');
  }
  if (norm.includes('thcs') || norm.includes('trung hoc co so')) {
    matched.push('thcs');
  }
  if (norm.includes('thpt') || norm.includes('trung hoc pho thong')) {
    matched.push('thpt');
  }
  return matched;
}

export function normalizeLevels(levels) {
  if (!Array.isArray(levels)) return [];
  const valid = levels.filter((id) => Boolean(LEVEL_MAP[id]));
  return EDUCATION_LEVELS.map((lvl) => lvl.id).filter((id) => valid.includes(id));
}

export function getAllowedGradesForLevels(levels) {
  const normalized = normalizeLevels(levels);
  const set = new Set();
  for (const levelId of normalized) {
    for (const g of LEVEL_MAP[levelId].grades) {
      set.add(g);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function getAllowedGradesForSchool(school) {
  if (!school) return [];
  return getAllowedGradesForLevels(school.levels);
}

export function formatLevelsSummary(levels) {
  const normalized = normalizeLevels(levels);
  if (normalized.length === 0) return '';
  const labels = normalized.map((id) => LEVEL_MAP[id].label).join(', ');
  const grades = getAllowedGradesForLevels(normalized);
  if (grades.length === 0) return labels;
  return `${labels} · Khối ${grades[0]}–${grades[grades.length - 1]}`;
}

function cloneSchool(school) {
  const grades = {};
  for (const [gradeKey, classes] of Object.entries(school.grades ?? {})) {
    if (Array.isArray(classes)) {
      grades[String(gradeKey)] = [...classes];
    }
  }
  return {
    id: school.id,
    name: school.name,
    levels: normalizeLevels(school.levels),
    grades,
    custom: Boolean(school.custom),
  };
}

function buildSeedRegistry() {
  const schools = {};
  for (const seed of SEED_SCHOOLS) {
    schools[normalizeSearchText(seed.name)] = cloneSchool(seed);
  }
  return { schools, selectedClass: '' };
}

export function findSchoolByName(registry, schoolName) {
  const norm = normalizeSearchText(schoolName);
  if (!norm || !registry?.schools) return null;
  return registry.schools[norm] ?? null;
}

export function resolveSchoolConstraint(registry, schoolName) {
  const registered = findSchoolByName(registry, schoolName);
  if (registered) return registered;
  const inferred = inferLevelsFromSchoolName(schoolName);
  if (inferred.length > 0) {
    return {
      id: `inferred:${normalizeSearchText(schoolName)}`,
      name: String(schoolName ?? '').trim(),
      levels: inferred,
      grades: {},
      custom: false,
      inferred: true,
    };
  }
  return null;
}

export function isGradeAllowedForSchool(gradeValue, school) {
  const trimmed = String(gradeValue ?? '').trim();
  if (!/^[0-9]+$/.test(trimmed)) return false;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > 12) return false;
  if (!school) return false;
  const allowed = getAllowedGradesForSchool(school);
  return allowed.includes(num);
}

export function isClassMatchingGrade(className, gradeValue) {
  const trimmedClass = String(className ?? '').trim();
  const trimmedGrade = String(gradeValue ?? '').trim();
  if (!trimmedClass || !/^(?:[1-9]|1[0-2])$/.test(trimmedGrade)) return false;
  const pattern = new RegExp(`^${trimmedGrade}(?![0-9])`);
  return pattern.test(trimmedClass);
}

export function getClassesForSchoolAndGrade(school, gradeValue) {
  const trimmedGrade = String(gradeValue ?? '').trim();
  if (!school || !isGradeAllowedForSchool(trimmedGrade, school)) return [];
  const rawList = school.grades?.[trimmedGrade];
  if (!Array.isArray(rawList)) return [];
  return rawList.filter((cls) => isClassMatchingGrade(cls, trimmedGrade));
}

export function reconcileOnSchoolChange({ nextSchool, currentGrade, currentClass }) {
  const trimmedGrade = String(currentGrade ?? '').trim();
  const trimmedClass = String(currentClass ?? '').trim();

  if (!nextSchool) {
    return {
      grade: '',
      className: '',
      clearedGrade: Boolean(trimmedGrade),
      clearedClass: Boolean(trimmedClass),
    };
  }

  const gradeAllowed = trimmedGrade && isGradeAllowedForSchool(trimmedGrade, nextSchool);
  const nextGrade = gradeAllowed ? trimmedGrade : '';
  const clearedGrade = Boolean(trimmedGrade && !gradeAllowed);

  const allowedClasses = nextGrade ? getClassesForSchoolAndGrade(nextSchool, nextGrade) : [];
  const classExistsInNextSchool = Boolean(
    trimmedClass
    && nextGrade
    && allowedClasses.some((cls) => normalizeSearchText(cls) === normalizeSearchText(trimmedClass)),
  );
  const nextClass = classExistsInNextSchool ? trimmedClass : '';
  const clearedClass = Boolean(trimmedClass && !classExistsInNextSchool);

  return { grade: nextGrade, className: nextClass, clearedGrade, clearedClass };
}

export function reconcileOnGradeChange({ school, nextGrade, currentClass }) {
  const trimmedGrade = String(nextGrade ?? '').trim();
  const trimmedClass = String(currentClass ?? '').trim();

  if (!trimmedGrade) {
    return { className: '', clearedClass: Boolean(trimmedClass) };
  }

  if (!trimmedClass) {
    return { className: '', clearedClass: false };
  }

  const matchesGrade = isClassMatchingGrade(trimmedClass, trimmedGrade);
  if (!matchesGrade) {
    return { className: '', clearedClass: true };
  }

  if (school && !school.inferred) {
    const allowedClasses = getClassesForSchoolAndGrade(school, trimmedGrade);
    const existsInSchool = allowedClasses.some(
      (cls) => normalizeSearchText(cls) === normalizeSearchText(trimmedClass),
    );
    if (!existsInSchool) {
      return { className: '', clearedClass: true };
    }
  }

  return { className: trimmedClass, clearedClass: false };
}

export function validateSchoolGradeClass({
  schoolName,
  gradeValue,
  className,
  registry,
  editedFields = [],
  baselineSchool = null,
}) {
  const errors = {};
  const trimmedSchool = String(schoolName ?? '').trim();
  const trimmedGrade = String(gradeValue ?? '').trim();
  const trimmedClass = String(className ?? '').trim();
  const baselineWasRegistered = Boolean(findSchoolByName(registry, baselineSchool));

  if (!trimmedSchool) {
    if (trimmedGrade && (editedFields.includes('grade') || baselineWasRegistered)) {
      errors.grade = 'Vui lòng chọn Trường học trước khi chọn Khối lớp.';
    }
    if (trimmedClass) {
      errors.local_class = 'Vui lòng chọn Trường học và Khối lớp trước khi chọn Lớp học.';
    }
    return { valid: Object.keys(errors).length === 0, errors };
  }

  const schoolConstraint = resolveSchoolConstraint(registry, trimmedSchool);
  if (schoolConstraint && trimmedGrade && !isGradeAllowedForSchool(trimmedGrade, schoolConstraint)) {
    const summary = formatLevelsSummary(schoolConstraint.levels);
    errors.grade = `Khối ${trimmedGrade} không thuộc cấp học của ${trimmedSchool} (chỉ hỗ trợ ${summary}).`;
  }

  if (trimmedClass) {
    if (!trimmedGrade) {
      errors.local_class = 'Vui lòng chọn Khối lớp trước khi chọn Lớp học.';
    } else if (!errors.grade && !isClassMatchingGrade(trimmedClass, trimmedGrade)) {
      errors.local_class = `Lớp "${trimmedClass}" không thuộc Khối ${trimmedGrade}. Tên lớp phải bắt đầu bằng số ${trimmedGrade} (ví dụ: ${trimmedGrade}A1).`;
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function upsertSchoolInRegistry(registry, { name, levels }) {
  const trimmedName = String(name ?? '').trim();
  const normalizedLevels = normalizeLevels(levels);
  if (!trimmedName || normalizedLevels.length === 0) {
    return { registry, school: null };
  }

  const key = normalizeSearchText(trimmedName);
  const existing = registry?.schools?.[key];
  const allowedGrades = new Set(getAllowedGradesForLevels(normalizedLevels).map(String));
  const preservedGrades = {};

  for (const [gradeKey, classes] of Object.entries(existing?.grades ?? {})) {
    if (allowedGrades.has(gradeKey) && Array.isArray(classes)) {
      preservedGrades[gradeKey] = [...classes];
    }
  }

  const nextSchool = {
    id: existing?.id ?? `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: trimmedName,
    levels: normalizedLevels,
    grades: preservedGrades,
    custom: existing ? Boolean(existing.custom) : true,
  };

  return {
    school: nextSchool,
    registry: {
      ...(registry ?? buildSeedRegistry()),
      schools: {
        ...(registry?.schools ?? {}),
        [key]: nextSchool,
      },
    },
  };
}

export function registerClassInRegistry(registry, { schoolName, gradeValue, className }) {
  const trimmedSchool = String(schoolName ?? '').trim();
  const trimmedGrade = String(gradeValue ?? '').trim();
  const trimmedClass = String(className ?? '').trim();

  if (!trimmedSchool || !trimmedGrade || !trimmedClass) {
    return { registry, added: false };
  }
  if (!isClassMatchingGrade(trimmedClass, trimmedGrade)) {
    return { registry, added: false };
  }

  const key = normalizeSearchText(trimmedSchool);
  const school = registry?.schools?.[key];
  if (!school || !isGradeAllowedForSchool(trimmedGrade, school)) {
    return { registry, added: false };
  }

  const currentClasses = Array.isArray(school.grades?.[trimmedGrade]) ? school.grades[trimmedGrade] : [];
  if (currentClasses.some((item) => normalizeSearchText(item) === normalizeSearchText(trimmedClass))) {
    return { registry, added: false };
  }

  const updatedSchool = {
    ...school,
    grades: {
      ...(school.grades ?? {}),
      [trimmedGrade]: [...currentClasses, trimmedClass],
    },
  };

  return {
    added: true,
    registry: {
      ...registry,
      schools: {
        ...registry.schools,
        [key]: updatedSchool,
      },
    },
  };
}

function migrateLegacyHierarchy(userId, seedRegistry) {
  let next = seedRegistry;
  if (!userId || typeof window === 'undefined') return next;

  try {
    const rawSchools = window.localStorage.getItem(`${LEGACY_CUSTOM_SCHOOLS_PREFIX}${userId}:school`);
    if (rawSchools) {
      const parsed = JSON.parse(rawSchools);
      if (Array.isArray(parsed)) {
        for (const schoolName of parsed) {
          if (typeof schoolName !== 'string' || !schoolName.trim()) continue;
          const inferred = inferLevelsFromSchoolName(schoolName);
          if (inferred.length > 0 && !findSchoolByName(next, schoolName)) {
            next = upsertSchoolInRegistry(next, { name: schoolName, levels: inferred }).registry;
          }
        }
      }
    }

    const legacyClass = window.localStorage.getItem(LEGACY_CLASS_PREFIX + userId);
    if (typeof legacyClass === 'string' && legacyClass.trim()) {
      next = { ...next, selectedClass: legacyClass.trim() };
    }
  } catch {
    // Ignore unreadable legacy keys.
  }

  return next;
}

export function loadSchoolHierarchy(userId) {
  const seed = buildSeedRegistry();
  if (!userId) return seed;

  try {
    const raw = window.localStorage.getItem(HIERARCHY_STORE_PREFIX + userId);
    if (!raw) {
      return migrateLegacyHierarchy(userId, seed);
    }

    const parsed = JSON.parse(raw);
    const mergedSchools = { ...seed.schools };
    if (parsed?.schools && typeof parsed.schools === 'object') {
      for (const [key, entry] of Object.entries(parsed.schools)) {
        if (!entry || typeof entry.name !== 'string') continue;
        const levels = normalizeLevels(entry.levels);
        if (levels.length === 0) continue;
        const seedEntry = mergedSchools[key];
        const nextGrades = { ...(seedEntry?.grades ?? {}) };
        if (entry.grades && typeof entry.grades === 'object') {
          for (const [gKey, clsList] of Object.entries(entry.grades)) {
            if (!Array.isArray(clsList)) continue;
            const existing = Array.isArray(nextGrades[gKey]) ? nextGrades[gKey] : [];
            const combined = [...existing];
            for (const cls of clsList) {
              if (
                typeof cls === 'string'
                && cls.trim()
                && !combined.some((item) => normalizeSearchText(item) === normalizeSearchText(cls))
              ) {
                combined.push(cls.trim());
              }
            }
            nextGrades[gKey] = combined;
          }
        }

        mergedSchools[key] = {
          id: entry.id || seedEntry?.id || `school-${key}`,
          name: entry.name.trim(),
          levels,
          grades: nextGrades,
          custom: seedEntry ? false : Boolean(entry.custom),
        };
      }
    }

    return {
      schools: mergedSchools,
      selectedClass: typeof parsed?.selectedClass === 'string' ? parsed.selectedClass.trim() : '',
    };
  } catch {
    return seed;
  }
}

export function saveSchoolHierarchy(userId, store) {
  if (!userId || !store) return false;

  try {
    window.localStorage.setItem(HIERARCHY_STORE_PREFIX + userId, JSON.stringify({
      schools: store.schools ?? {},
      selectedClass: typeof store.selectedClass === 'string' ? store.selectedClass.trim() : '',
    }));
    return true;
  } catch {
    return false;
  }
}

export function writeSelectedClass(userId, store, className) {
  const nextStore = {
    ...(store ?? buildSeedRegistry()),
    selectedClass: String(className ?? '').trim(),
  };
  saveSchoolHierarchy(userId, nextStore);
  return nextStore;
}
