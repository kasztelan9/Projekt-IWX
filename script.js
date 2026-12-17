(() => {
  'use strict';


  const GRADE_CONFIG = {
    MIN: 1,
    MAX: 6,
    PLUS_MODIFIER: 0.5,   // np. 4+ => 4.5
    MINUS_MODIFIER: 0.25, // np. 5- => 4.75
  };

  const STORAGE_KEYS = {
    EXAMS: 'szkolny_asystent_exams_v1',
    GRADES: 'szkolny_asystent_grades_v1',
  };

  const PRIORITY_WEIGHT = {
    high: 3,
    medium: 2,
    low: 1,
  };

  const PRIORITY_LABELS = {
    high: 'Wysoki',
    medium: 'Średni',
    low: 'Niski',
  };

  // Stan aplikacji
  const state = {
    exams: loadFromStorage(STORAGE_KEYS.EXAMS, []),
    grades: loadFromStorage(STORAGE_KEYS.GRADES, []),
    examFilterStatus: 'all',
    examSort: 'date',
    examSearch: '',
    gradeFilterSubject: 'all',
  };

  // Referencje do elementów DOM (uzupełniane przy starcie)
  const dom = {};
  let toastTimeoutId = null;

  /* =========================================================================
   * INICJALIZACJA
   * ========================================================================= */

  function init() {
    cacheDomElements();
    bindEvents();
    renderAll();
  }

  function cacheDomElements() {
    const ids = {
      // Planer sprawdzianów
      examForm: 'exam-form',
      examSubject: 'exam-subject',
      examTitle: 'exam-title',
      examDate: 'exam-date',
      examPriority: 'exam-priority',
      examFilterStatus: 'exam-filter-status',
      examSort: 'exam-sort',
      examSearch: 'exam-search',
      examList: 'exam-list',
      examUpcomingCount: 'exam-upcoming-count',
      examCompletedCount: 'exam-completed-count',
      examClearCompleted: 'exam-clear-completed',

      // Kalkulator ocen
      gradeForm: 'grade-form',
      gradeSubject: 'grade-subject',
      gradeValue: 'grade-value',
      gradeWeight: 'grade-weight',
      gradeDescription: 'grade-description',
      gradeFilterSubject: 'grade-filter-subject',
      gradeList: 'grade-list',
      overallAverage: 'overall-average',
      subjectAveragesList: 'subject-averages-list',
      gradeCount: 'grade-count',
      gradeClearAll: 'grade-clear-all',

      // Komunikaty
      toastMessage: 'toast-message',
    };

    for (const [key, id] of Object.entries(ids)) {
      dom[key] = document.getElementById(id);
    }
  }

  function bindEvents() {
    // --- Planer sprawdzianów ---
    if (dom.examForm) {
      dom.examForm.addEventListener('submit', handleAddExam);
    }

    if (dom.examFilterStatus) {
      dom.examFilterStatus.addEventListener('change', (e) => {
        state.examFilterStatus = e.target.value;
        renderExams();
      });
    }

    if (dom.examSort) {
      dom.examSort.addEventListener('change', (e) => {
        state.examSort = e.target.value;
        renderExams();
      });
    }

    if (dom.examSearch) {
      dom.examSearch.addEventListener('input', (e) => {
        state.examSearch = e.target.value.trim().toLowerCase();
        renderExams();
      });
    }

    if (dom.examClearCompleted) {
      dom.examClearCompleted.addEventListener('click', handleClearCompletedExams);
    }

    if (dom.examList) {
      dom.examList.addEventListener('click', handleExamListClick);
    }

    // --- Kalkulator ocen ---
    if (dom.gradeForm) {
      dom.gradeForm.addEventListener('submit', handleAddGrade);
    }

    if (dom.gradeFilterSubject) {
      dom.gradeFilterSubject.addEventListener('change', (e) => {
        state.gradeFilterSubject = e.target.value;
        renderGrades();
      });
    }

    if (dom.gradeClearAll) {
      dom.gradeClearAll.addEventListener('click', handleClearAllGrades);
    }

    if (dom.gradeList) {
      dom.gradeList.addEventListener('click', handleGradeListClick);
    }
  }

  /* =========================================================================
   * OBSŁUGA ZDARZEŃ — PLANER SPRAWDZIANÓW
   * ========================================================================= */

  function handleAddExam(event) {
    event.preventDefault();

    const subject = dom.examSubject ? dom.examSubject.value.trim() : '';
    const title = dom.examTitle ? dom.examTitle.value.trim() : '';
    const date = dom.examDate ? dom.examDate.value.trim() : '';
    const priority = normalizePriority(dom.examPriority ? dom.examPriority.value : 'medium');

    if (!subject) {
      showToast('Podaj przedmiot sprawdzianu.', 'error');
      dom.examSubject?.focus();
      return;
    }

    if (!title) {
      showToast('Podaj temat lub zakres sprawdzianu.', 'error');
      dom.examTitle?.focus();
      return;
    }

    if (!parseLocalDate(date)) {
      showToast('Wybierz poprawną datę sprawdzianu.', 'error');
      dom.examDate?.focus();
      return;
    }

    const newExam = {
      id: generateId(),
      subject,
      title,
      date,
      priority,
      completed: false,
      createdAt: Date.now(),
    };

    state.exams.push(newExam);
    saveToStorage(STORAGE_KEYS.EXAMS, state.exams);

    dom.examForm.reset();
    if (dom.examPriority) {
      dom.examPriority.value = 'medium';
    }

    renderExams();
    showToast(`Dodano sprawdzian: ${subject} (${formatDatePL(date)}).`, 'success');
  }

  function handleExamListClick(event) {
    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) return;

    const itemEl = actionBtn.closest('[data-id]');
    if (!itemEl) return;

    const examId = itemEl.dataset.id;
    const action = actionBtn.dataset.action;

    if (action === 'toggle-exam') {
      toggleExamStatus(examId);
    } else if (action === 'delete-exam') {
      deleteExam(examId);
    }
  }

  function toggleExamStatus(examId) {
    const exam = state.exams.find((item) => item.id === examId);
    if (!exam) return;

    exam.completed = !exam.completed;
    saveToStorage(STORAGE_KEYS.EXAMS, state.exams);
    renderExams();
  }

  function deleteExam(examId) {
    const initialLength = state.exams.length;
    state.exams = state.exams.filter((item) => item.id !== examId);

    if (state.exams.length === initialLength) return;

    saveToStorage(STORAGE_KEYS.EXAMS, state.exams);
    renderExams();
    showToast('Usunięto sprawdzian z planera.', 'info');
  }

  function handleClearCompletedExams() {
    const completedCount = state.exams.filter((exam) => exam.completed).length;
    if (completedCount === 0) {
      showToast('Brak zaliczonych sprawdzianów do usunięcia.', 'info');
      return;
    }

    state.exams = state.exams.filter((exam) => !exam.completed);
    saveToStorage(STORAGE_KEYS.EXAMS, state.exams);
    renderExams();
    showToast(`Usunięto zaliczone sprawdziany (${completedCount}).`, 'info');
  }

  /* =========================================================================
   * OBSŁUGA ZDARZEŃ — KALKULATOR OCEN
   * ========================================================================= */

  function handleAddGrade(event) {
    event.preventDefault();

    const subject = dom.gradeSubject ? dom.gradeSubject.value.trim() : '';
    const rawValue = dom.gradeValue ? dom.gradeValue.value.trim() : '';
    const rawWeight = dom.gradeWeight ? dom.gradeWeight.value.trim() : '1';
    const description = dom.gradeDescription ? dom.gradeDescription.value.trim() : '';

    if (!subject) {
      showToast('Podaj przedmiot dla oceny.', 'error');
      dom.gradeSubject?.focus();
      return;
    }

    const parsedGrade = parsePolishGrade(rawValue);
    if (!parsedGrade) {
      showToast('Podaj poprawną ocenę w skali 1–6 (np. 5, 4+, 3-, 4.5).', 'error');
      dom.gradeValue?.focus();
      return;
    }

    const weight = parseWeight(rawWeight);
    if (weight === null) {
      showToast('Waga oceny musi być liczbą większą od 0.', 'error');
      dom.gradeWeight?.focus();
      return;
    }

    const newGrade = {
      id: generateId(),
      subject,
      label: parsedGrade.label,
      numericValue: parsedGrade.numericValue,
      weight,
      description,
      createdAt: Date.now(),
    };

    state.grades.push(newGrade);
    saveToStorage(STORAGE_KEYS.GRADES, state.grades);

    dom.gradeForm.reset();
    if (dom.gradeWeight && dom.gradeWeight.tagName === 'INPUT') {
      dom.gradeWeight.value = '1';
    }

    renderGrades();
    showToast(`Dodano ocenę ${parsedGrade.label} (waga ${formatNumber(weight)}) z: ${subject}.`, 'success');
  }

  function handleGradeListClick(event) {
    const deleteBtn = event.target.closest('[data-action="delete-grade"]');
    if (!deleteBtn) return;

    const itemEl = deleteBtn.closest('[data-id]');
    if (!itemEl) return;

    deleteGrade(itemEl.dataset.id);
  }

  function deleteGrade(gradeId) {
    const initialLength = state.grades.length;
    state.grades = state.grades.filter((grade) => grade.id !== gradeId);

    if (state.grades.length === initialLength) return;

    saveToStorage(STORAGE_KEYS.GRADES, state.grades);
    renderGrades();
    showToast('Usunięto ocenę.', 'info');
  }

  function handleClearAllGrades() {
    if (state.grades.length === 0) {
      showToast('Lista ocen jest już pusta.', 'info');
      return;
    }

    state.grades = [];
    state.gradeFilterSubject = 'all';
    saveToStorage(STORAGE_KEYS.GRADES, state.grades);
    renderGrades();
    showToast('Wyczyszczono wszystkie oceny.', 'info');
  }

  /* =========================================================================
   * RENDEROWANIE WIDOKU
   * ========================================================================= */

  function renderAll() {
    renderExams();
    renderGrades();
  }

  function renderExams() {
    updateExamCounters();

    if (!dom.examList) return;

    const visibleExams = getFilteredAndSortedExams();
    dom.examList.replaceChildren();

    if (visibleExams.length === 0) {
      dom.examList.appendChild(createEmptyState('Brak sprawdzianów spełniających wybrane kryteria.'));
      return;
    }

    const fragment = document.createDocumentFragment();
    visibleExams.forEach((exam) => {
      fragment.appendChild(createExamElement(exam));
    });
    dom.examList.appendChild(fragment);
  }

  function updateExamCounters() {
    const upcomingCount = state.exams.filter((exam) => !exam.completed).length;
    const completedCount = state.exams.length - upcomingCount;

    if (dom.examUpcomingCount) {
      dom.examUpcomingCount.textContent = String(upcomingCount);
    }
    if (dom.examCompletedCount) {
      dom.examCompletedCount.textContent = String(completedCount);
    }
  }

  function getFilteredAndSortedExams() {
    const filtered = state.exams.filter((exam) => {
      if (state.examFilterStatus === 'pending' && exam.completed) return false;
      if (state.examFilterStatus === 'completed' && !exam.completed) return false;

      if (state.examSearch) {
        const haystack = `${exam.subject} ${exam.title}`.toLowerCase();
        if (!haystack.includes(state.examSearch)) return false;
      }

      return true;
    });

    return filtered.sort((a, b) => {
      // Niezaliczone zawsze przed zaliczonymi
      if (a.completed !== b.completed) {
        return a.completed ? 1 : -1;
      }

      if (state.examSort === 'priority') {
        const priorityDiff = (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
        if (priorityDiff !== 0) return priorityDiff;
      }

      return a.date.localeCompare(b.date);
    });
  }

  function createExamElement(exam) {
    const daysLeft = getDaysUntil(exam.date);
    const countdown = formatCountdown(daysLeft, exam.completed);

    const li = document.createElement('li');
    li.className = `exam-item priority-${exam.priority}`;
    if (exam.completed) li.classList.add('exam-completed');
    if (!exam.completed && daysLeft !== null && daysLeft <= 2 && daysLeft >= 0) {
      li.classList.add('exam-urgent');
    }
    if (!exam.completed && daysLeft !== null && daysLeft < 0) {
      li.classList.add('exam-overdue');
    }
    li.dataset.id = exam.id;

    const info = document.createElement('div');
    info.className = 'exam-info';

    const header = document.createElement('div');
    header.className = 'exam-header';

    const subjectSpan = document.createElement('span');
    subjectSpan.className = 'exam-subject';
    subjectSpan.textContent = exam.subject;

    const priorityBadge = document.createElement('span');
    priorityBadge.className = `badge priority-badge priority-${exam.priority}`;
    priorityBadge.textContent = `Priorytet: ${PRIORITY_LABELS[exam.priority] || exam.priority}`;

    header.append(subjectSpan, priorityBadge);

    const titleEl = document.createElement('p');
    titleEl.className = 'exam-title';
    titleEl.textContent = exam.title;

    const meta = document.createElement('div');
    meta.className = 'exam-meta';

    const dateSpan = document.createElement('span');
    dateSpan.className = 'exam-date';
    dateSpan.textContent = `Data: ${formatDatePL(exam.date)}`;

    const countdownSpan = document.createElement('span');
    countdownSpan.className = `exam-countdown ${countdown.className}`;
    countdownSpan.textContent = countdown.text;

    meta.append(dateSpan, countdownSpan);
    info.append(header, titleEl, meta);

    const actions = document.createElement('div');
    actions.className = 'exam-actions';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn-toggle-exam';
    toggleBtn.dataset.action = 'toggle-exam';
    toggleBtn.textContent = exam.completed ? 'Cofnij zaliczenie' : 'Zaliczony';

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-delete-exam';
    deleteBtn.dataset.action = 'delete-exam';
    deleteBtn.textContent = 'Usuń';

    actions.append(toggleBtn, deleteBtn);
    li.append(info, actions);

    return li;
  }

  function renderGrades() {
    updateSubjectFilterOptions();
    renderAverages();

    if (dom.gradeCount) {
      dom.gradeCount.textContent = String(state.grades.length);
    }

    if (!dom.gradeList) return;

    const visibleGrades = getFilteredGrades();
    dom.gradeList.replaceChildren();

    if (visibleGrades.length === 0) {
      dom.gradeList.appendChild(createEmptyState('Brak ocen do wyświetlenia.'));
      return;
    }

    const fragment = document.createDocumentFragment();
    visibleGrades.forEach((grade) => {
      fragment.appendChild(createGradeElement(grade));
    });
    dom.gradeList.appendChild(fragment);
  }

  function updateSubjectFilterOptions() {
    if (!dom.gradeFilterSubject) return;

    const subjectsMap = new Map();
    state.grades.forEach((grade) => {
      const key = normalizeSubjectKey(grade.subject);
      if (!subjectsMap.has(key)) {
        subjectsMap.set(key, grade.subject);
      }
    });

    const previousValue = state.gradeFilterSubject;
    dom.gradeFilterSubject.replaceChildren();

    const allOption = document.createElement('option');
    allOption.value = 'all';
    allOption.textContent = 'Wszystkie przedmioty';
    dom.gradeFilterSubject.appendChild(allOption);

    Array.from(subjectsMap.entries())
      .sort((a, b) => a[1].localeCompare(b[1], 'pl'))
      .forEach(([key, label]) => {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = label;
        dom.gradeFilterSubject.appendChild(option);
      });

    if (previousValue !== 'all' && !subjectsMap.has(previousValue)) {
      state.gradeFilterSubject = 'all';
    }
    dom.gradeFilterSubject.value = state.gradeFilterSubject;
  }

  function getFilteredGrades() {
    const filtered = state.grades.filter((grade) => {
      if (state.gradeFilterSubject === 'all') return true;
      return normalizeSubjectKey(grade.subject) === state.gradeFilterSubject;
    });

    // Najnowsze oceny na górze
    return filtered.sort((a, b) => b.createdAt - a.createdAt);
  }

  function renderAverages() {
    const overall = calculateWeightedAverage(state.grades);

    if (dom.overallAverage) {
      dom.overallAverage.textContent = overall === null ? '—' : overall.toFixed(2);
    }

    if (!dom.subjectAveragesList) return;

    dom.subjectAveragesList.replaceChildren();

    if (state.grades.length === 0) {
      dom.subjectAveragesList.appendChild(createEmptyState('Dodaj oceny, aby zobaczyć średnie z przedmiotów.'));
      return;
    }

    const grouped = groupGradesBySubject(state.grades);
    const fragment = document.createDocumentFragment();

    grouped
      .sort((a, b) => a.subject.localeCompare(b.subject, 'pl'))
      .forEach((group) => {
        const avg = calculateWeightedAverage(group.grades);
        const li = document.createElement('li');
        li.className = `subject-avg-item ${getAverageToneClass(avg)}`;

        const nameSpan = document.createElement('span');
        nameSpan.className = 'subject-avg-name';
        nameSpan.textContent = `${group.subject} (${group.grades.length})`;

        const valueSpan = document.createElement('strong');
        valueSpan.className = 'subject-avg-value';
        valueSpan.textContent = avg === null ? '—' : avg.toFixed(2);

        li.append(nameSpan, valueSpan);
        fragment.appendChild(li);
      });

    dom.subjectAveragesList.appendChild(fragment);
  }

  function createGradeElement(grade) {
    const li = document.createElement('li');
    li.className = `grade-item ${getAverageToneClass(grade.numericValue)}`;
    li.dataset.id = grade.id;

    const info = document.createElement('div');
    info.className = 'grade-info';

    const valueBadge = document.createElement('span');
    valueBadge.className = 'grade-value-badge';
    valueBadge.textContent = grade.label;

    const details = document.createElement('div');
    details.className = 'grade-details';

    const subjectEl = document.createElement('span');
    subjectEl.className = 'grade-subject';
    subjectEl.textContent = grade.subject;

    const metaEl = document.createElement('span');
    metaEl.className = 'grade-meta';
    const descPart = grade.description ? ` • ${grade.description}` : '';
    metaEl.textContent = `Waga: ${formatNumber(grade.weight)} (${grade.numericValue.toFixed(2)})${descPart}`;

    details.append(subjectEl, metaEl);
    info.append(valueBadge, details);

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-delete-grade';
    deleteBtn.dataset.action = 'delete-grade';
    deleteBtn.textContent = 'Usuń';

    li.append(info, deleteBtn);
    return li;
  }

  function createEmptyState(message) {
    const li = document.createElement('li');
    li.className = 'empty-state';
    li.textContent = message;
    return li;
  }

  /* =========================================================================
   * OBLICZENIA I WALIDACJA
   * ========================================================================= */

  /**
   * Parsuje ocenę w skali 1-6 z opcjonalnym "+" lub "-" albo w formacie dziesiętnym.
   * Przykłady: "5", "4+", "5-", "4.5", "3,75".
   */
  function parsePolishGrade(raw) {
    if (!raw) return null;
    const normalized = raw.replace(',', '.').replace(/\s+/g, '');

    // Format z + lub - (np. 4+, 5-)
    const signMatch = /^([1-6])([+-])$/.exec(normalized);
    if (signMatch) {
      const base = Number(signMatch[1]);
      const sign = signMatch[2];

      if (base === 6 && sign === '+') return null;
      if (base === 1 && sign === '-') return null;

      const numericValue =
        sign === '+' ? base + GRADE_CONFIG.PLUS_MODIFIER : base - GRADE_CONFIG.MINUS_MODIFIER;

      return {
        label: `${base}${sign}`,
        numericValue,
      };
    }

    // Format liczbowy (np. 1, 4.5, 6)
    if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
    const numericValue = Number(normalized);

    if (
      !Number.isFinite(numericValue) ||
      numericValue < GRADE_CONFIG.MIN ||
      numericValue > GRADE_CONFIG.MAX
    ) {
      return null;
    }

    return {
      label: formatNumber(numericValue),
      numericValue,
    };
  }

  function parseWeight(raw) {
    const normalized = (raw || '1').replace(',', '.');
    const weight = Number(normalized);
    if (!Number.isFinite(weight) || weight <= 0) return null;
    return weight;
  }

  function calculateWeightedAverage(grades) {
    if (!Array.isArray(grades) || grades.length === 0) return null;

    let weightedSum = 0;
    let totalWeight = 0;

    grades.forEach((grade) => {
      const value = Number(grade.numericValue);
      const weight = Number(grade.weight);
      if (Number.isFinite(value) && Number.isFinite(weight) && weight > 0) {
        weightedSum += value * weight;
        totalWeight += weight;
      }
    });

    if (totalWeight === 0) return null;
    return weightedSum / totalWeight;
  }

  function groupGradesBySubject(grades) {
    const groups = new Map();

    grades.forEach((grade) => {
      const key = normalizeSubjectKey(grade.subject);
      if (!groups.has(key)) {
        groups.set(key, {
          subject: grade.subject,
          grades: [],
        });
      }
      groups.get(key).grades.push(grade);
    });

    return Array.from(groups.values());
  }

  function getAverageToneClass(value) {
    if (value === null || !Number.isFinite(value)) return 'tone-neutral';
    if (value >= 4.75) return 'tone-high';
    if (value >= 3.0) return 'tone-mid';
    return 'tone-low';
  }

  /* =========================================================================
   * POMOCNIKI DAT, TEKSTU I PAMIĘCI
   * ========================================================================= */

  function parseLocalDate(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    const [year, month, day] = dateStr.split('-').map(Number);
    const date = new Date(year, month - 1, day);

    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    return date;
  }

  function getDaysUntil(dateStr) {
    const target = parseLocalDate(dateStr);
    if (!target) return null;

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffMs = target.getTime() - today.getTime();
    return Math.round(diffMs / (1000 * 60 * 60 * 24));
  }

  function formatCountdown(daysLeft, isCompleted) {
    if (isCompleted) {
      return { text: 'Zaliczony', className: 'countdown-completed' };
    }
    if (daysLeft === null) {
      return { text: '', className: '' };
    }
    if (daysLeft < -1) {
      return { text: `Po terminie (${Math.abs(daysLeft)} dni temu)`, className: 'countdown-overdue' };
    }
    if (daysLeft === -1) {
      return { text: 'Po terminie (wczoraj)', className: 'countdown-overdue' };
    }
    if (daysLeft === 0) {
      return { text: 'Dzisiaj!', className: 'countdown-today' };
    }
    if (daysLeft === 1) {
      return { text: 'Jutro', className: 'countdown-soon' };
    }
    if (daysLeft <= 3) {
      return { text: `Za ${daysLeft} dni`, className: 'countdown-soon' };
    }
    return { text: `Za ${daysLeft} dni`, className: 'countdown-normal' };
  }

  function formatDatePL(dateStr) {
    const date = parseLocalDate(dateStr);
    if (!date) return dateStr;
    return date.toLocaleDateString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  function normalizePriority(priority) {
    return Object.prototype.hasOwnProperty.call(PRIORITY_WEIGHT, priority) ? priority : 'medium';
  }

  function normalizeSubjectKey(subject) {
    return subject.trim().toLocaleLowerCase('pl-PL');
  }

  function formatNumber(num) {
    return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function loadFromStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function saveToStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      showToast('Nie udało się zapisać danych w przeglądarce.', 'error');
    }
  }

  function showToast(message, type = 'info') {
    if (!dom.toastMessage) return;

    dom.toastMessage.textContent = message;
    dom.toastMessage.className = `toast toast-${type} toast-visible`;

    if (toastTimeoutId) {
      clearTimeout(toastTimeoutId);
    }

    toastTimeoutId = setTimeout(() => {
      dom.toastMessage.classList.remove('toast-visible');
    }, 3200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
