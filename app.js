(() => {
  const STORAGE_KEY = "zachetka_calculator_v1";
  const RING_CIRCUMFERENCE = 2 * Math.PI * 52; // 326.7256...

  const clamp = (val, min, max) => Math.min(max, Math.max(min, val));
  const round2 = (num) => Math.round((num + 1e-9) * 100) / 100;
  const fmt = (num) => round2(num).toFixed(2);

  function createSubject(name = "Новый предмет", type = "exam") {
    const cleanName = name.trim() || "Новый предмет";
    return {
      id: "subj_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      name: cleanName,
      type: type === "credit" ? "credit" : "exam",
      modulesMode: /биолог/i.test(cleanName) ? "biology" : "standard",
      missed: 0,
      late: 0,
      classGrades: [],
      moduleGrades: [],
      bioModuleCount: 3,
      bioTheories: [null, null, null],
      bioPractice: [],
      exam: null,
    };
  }

  function getSubjectType(subj) {
    return subj.type === "credit" ? "credit" : "exam";
  }

  function getModulesMode(subj) {
    return subj.modulesMode === "biology" ? "biology" : "standard";
  }

  function ensureBioTheories(subj) {
    const count = clamp(Math.floor(Number(subj.bioModuleCount) || 3), 1, 12);
    subj.bioModuleCount = count;
    if (!Array.isArray(subj.bioTheories)) {
      subj.bioTheories = [
        parseOptionalScore(subj.bioTheory1),
        parseOptionalScore(subj.bioTheory2),
        parseOptionalScore(subj.bioTheory3),
      ];
    }
    while (subj.bioTheories.length < count) {
      subj.bioTheories.push(null);
    }
    return subj.bioTheories.slice(0, count).map((v) => parseOptionalScore(v));
  }

  function pluralize(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function parseOptionalScore(val, max = 100) {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    return Number.isFinite(num) ? clamp(num, 0, max) : null;
  }

  function getGradeVerdict(total) {
    const score = round2(total);
    if (score >= 90) return { label: "Отлично", cls: "grade-excellent" };
    if (score >= 80) return { label: "Хорошо", cls: "grade-good" };
    if (score >= 70) return { label: "Удовлетворительно", cls: "grade-satisfactory" };
    return { label: "Неудовлетворительно", cls: "grade-fail" };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.subjects) && parsed.subjects.length > 0) {
          return {
            subjects: parsed.subjects,
            activeId: parsed.activeId || parsed.subjects[0].id,
            theme: parsed.theme === "dark" ? "dark" : "light",
            customTarget: Number.isFinite(parsed.customTarget) ? clamp(parsed.customTarget, 0, 100) : 80,
          };
        }
      }
    } catch {
      // Ignore storage errors and fall back to defaults
    }

    const defaultSubj = createSubject("Математический анализ");
    return {
      subjects: [defaultSubj],
      activeId: defaultSubj.id,
      theme: "light",
      customTarget: 80,
    };
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }

  function getActiveSubject() {
    let found = state.subjects.find((s) => s.id === state.activeId);
    if (!found) {
      found = state.subjects[0];
      state.activeId = found.id;
    }
    return found;
  }

  function calcScores(subj) {
    const type = getSubjectType(subj);
    const isCredit = type === "credit";
    const modulesMode = getModulesMode(subj);
    const moduleMaxWeight = isCredit ? 80 : 35;

    const missed = Math.max(0, Math.floor(Number(subj.missed) || 0));
    const late = Math.max(0, Math.floor(Number(subj.late) || 0));
    const attendanceRaw = Math.max(0, 100 - missed * 10 - late * 5);
    const attendanceWeighted = round2(attendanceRaw * 0.1);

    const classGrades = Array.isArray(subj.classGrades) ? subj.classGrades : [];
    const classesAvg =
      classGrades.length > 0
        ? classGrades.reduce((sum, g) => sum + clamp(Number(g) || 0, 0, 10), 0) / classGrades.length
        : 0;
    const classesWeighted = round2(classesAvg);

    const moduleGrades = Array.isArray(subj.moduleGrades) ? subj.moduleGrades : [];
    const bioPractice = Array.isArray(subj.bioPractice) ? subj.bioPractice : [];
    const bioPracticeAvg =
      bioPractice.length > 0
        ? bioPractice.reduce((sum, g) => sum + clamp(Number(g) || 0, 0, 100), 0) / bioPractice.length
        : 0;
    const bioTheories = ensureBioTheories(subj);
    const bioModuleCount = bioTheories.length;
    const bioTheoriesSum = bioTheories.reduce((sum, v) => sum + (v ?? 0), 0);

    const modulesAvg =
      modulesMode === "biology"
        ? (bioTheoriesSum + bioPracticeAvg) / (bioModuleCount + 1)
        : moduleGrades.length > 0
          ? moduleGrades.reduce((sum, g) => sum + clamp(Number(g) || 0, 0, 100), 0) / moduleGrades.length
          : 0;
    const modulesWeighted = round2(modulesAvg * (moduleMaxWeight / 100));

    const examRaw = !isCredit ? parseOptionalScore(subj.exam) : null;
    const examWeighted = isCredit ? 0 : round2((examRaw ?? 0) * 0.45);

    const preExam = round2(attendanceWeighted + classesWeighted + modulesWeighted);
    const total = round2(preExam + examWeighted);
    const maxPossible = isCredit ? preExam : round2(preExam + 45);

    return {
      type,
      isCredit,
      modulesMode,
      moduleMaxWeight,
      missed,
      late,
      attendanceRaw,
      attendanceWeighted,
      classesAvg,
      classesWeighted,
      modulesAvg,
      modulesWeighted,
      bioModuleCount,
      bioTheories,
      bioPractice,
      bioPracticeAvg,
      examRaw,
      examWeighted,
      preExam,
      total,
      maxPossible,
      verdict: getGradeVerdict(total),
    };
  }

  // DOM Elements
  const els = {
    headerSubtitle: document.getElementById("headerSubtitle"),
    themeToggle: document.getElementById("themeToggle"),
    overallAverage: document.getElementById("overallAverage"),
    addSubjectBtn: document.getElementById("addSubjectBtn"),
    addSubjectForm: document.getElementById("addSubjectForm"),
    newSubjectName: document.getElementById("newSubjectName"),
    cancelAddSubject: document.getElementById("cancelAddSubject"),
    subjectList: document.getElementById("subjectList"),

    subjectNameInput: document.getElementById("subjectNameInput"),
    typeBtnExam: document.getElementById("typeBtnExam"),
    typeBtnCredit: document.getElementById("typeBtnCredit"),
    resetSubjectBtn: document.getElementById("resetSubjectBtn"),
    deleteSubjectBtn: document.getElementById("deleteSubjectBtn"),

    totalScoreRing: document.getElementById("totalScoreRing"),
    totalScoreValue: document.getElementById("totalScoreValue"),
    gradeVerdictValue: document.getElementById("gradeVerdictValue"),
    preExamBox: document.getElementById("preExamBox"),
    preExamScore: document.getElementById("preExamScore"),
    preExamBar: document.getElementById("preExamBar"),
    examContribBox: document.getElementById("examContribBox"),
    examContribution: document.getElementById("examContribution"),
    examContribBar: document.getElementById("examContribBar"),
    creditModulesBox: document.getElementById("creditModulesBox"),
    creditModulesContribution: document.getElementById("creditModulesContribution"),
    creditModulesBar: document.getElementById("creditModulesBar"),
    maxPossibleBox: document.getElementById("maxPossibleBox"),
    maxPossibleScore: document.getElementById("maxPossibleScore"),

    segAttendance: document.getElementById("segAttendance"),
    segClasses: document.getElementById("segClasses"),
    segModules: document.getElementById("segModules"),
    segExam: document.getElementById("segExam"),
    legAttendance: document.getElementById("legAttendance"),
    legClasses: document.getElementById("legClasses"),
    legModules: document.getElementById("legModules"),
    legModulesMax: document.getElementById("legModulesMax"),
    legExamWrap: document.getElementById("legExamWrap"),
    legExam: document.getElementById("legExam"),

    attendanceRawScore: document.getElementById("attendanceRawScore"),
    missedMinus: document.getElementById("missedMinus"),
    missedInput: document.getElementById("missedInput"),
    missedPlus: document.getElementById("missedPlus"),
    lateMinus: document.getElementById("lateMinus"),
    lateInput: document.getElementById("lateInput"),
    latePlus: document.getElementById("latePlus"),
    attendanceWeighted: document.getElementById("attendanceWeighted"),

    classesAvgScore: document.getElementById("classesAvgScore"),
    classGradeForm: document.getElementById("classGradeForm"),
    classGradeInput: document.getElementById("classGradeInput"),
    classGradesList: document.getElementById("classGradesList"),
    classesWeighted: document.getElementById("classesWeighted"),

    modulesWeightBadge: document.getElementById("modulesWeightBadge"),
    modulesAvgScore: document.getElementById("modulesAvgScore"),
    modulesModeStandardBtn: document.getElementById("modulesModeStandardBtn"),
    modulesModeBioBtn: document.getElementById("modulesModeBioBtn"),
    modulesDesc: document.getElementById("modulesDesc"),
    modulesStandardPane: document.getElementById("modulesStandardPane"),
    moduleGradeForm: document.getElementById("moduleGradeForm"),
    moduleGradeInput: document.getElementById("moduleGradeInput"),
    moduleGradesList: document.getElementById("moduleGradesList"),
    modulesBiologyPane: document.getElementById("modulesBiologyPane"),
    bioCountMinus: document.getElementById("bioCountMinus"),
    bioCountInput: document.getElementById("bioCountInput"),
    bioCountPlus: document.getElementById("bioCountPlus"),
    bioTheoryGrid: document.getElementById("bioTheoryGrid"),
    bioPracticeAvg: document.getElementById("bioPracticeAvg"),
    bioPracticeForm: document.getElementById("bioPracticeForm"),
    bioPracticeInput: document.getElementById("bioPracticeInput"),
    bioPracticeList: document.getElementById("bioPracticeList"),
    modulesWeighted: document.getElementById("modulesWeighted"),

    examCard: document.getElementById("examCard"),
    examRawScore: document.getElementById("examRawScore"),
    examInput: document.getElementById("examInput"),
    clearExamBtn: document.getElementById("clearExamBtn"),
    examSlider: document.getElementById("examSlider"),
    examWeighted: document.getElementById("examWeighted"),

    plannerCard: document.getElementById("plannerCard"),
    plannerPreExam: document.getElementById("plannerPreExam"),
    customTargetInput: document.getElementById("customTargetInput"),
    targetsGrid: document.getElementById("targetsGrid"),
  };

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
  }

  function renderSubjectsList() {
    els.subjectList.innerHTML = "";
    let totalAll = 0;

    state.subjects.forEach((subj) => {
      const scores = calcScores(subj);
      totalAll += scores.total;

      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "subject-item" + (subj.id === state.activeId ? " active" : "");

      const mainWrap = document.createElement("div");
      mainWrap.className = "subject-item-main";

      const nameSpan = document.createElement("span");
      nameSpan.className = "subject-item-name";
      nameSpan.textContent = subj.name;

      const typeSpan = document.createElement("span");
      typeSpan.className = "subject-type-tag";
      typeSpan.textContent = scores.isCredit ? "Зачет с оценкой" : "Экзамен";

      mainWrap.appendChild(nameSpan);
      mainWrap.appendChild(typeSpan);

      const scoreSpan = document.createElement("span");
      scoreSpan.className = "subject-item-score";
      scoreSpan.textContent = fmt(scores.total);

      btn.appendChild(mainWrap);
      btn.appendChild(scoreSpan);
      btn.addEventListener("click", () => {
        state.activeId = subj.id;
        saveState();
        render();
      });

      li.appendChild(btn);
      els.subjectList.appendChild(li);
    });

    const avgAll = state.subjects.length > 0 ? totalAll / state.subjects.length : 0;
    els.overallAverage.textContent = fmt(avgAll);
  }

  function renderChips(container, grades, onRemove) {
    container.innerHTML = "";
    if (grades.length === 0) {
      const empty = document.createElement("span");
      empty.className = "chips-empty";
      empty.textContent = "Пока нет оценок";
      container.appendChild(empty);
      return;
    }

    grades.forEach((grade, idx) => {
      const chip = document.createElement("span");
      chip.className = "grade-chip";

      const val = document.createElement("span");
      val.textContent = Number.isInteger(grade) ? String(grade) : grade.toFixed(1);

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "chip-remove";
      removeBtn.setAttribute("aria-label", `Удалить оценку ${grade}`);
      removeBtn.textContent = "×";
      removeBtn.addEventListener("click", () => onRemove(idx));

      chip.appendChild(val);
      chip.appendChild(removeBtn);
      container.appendChild(chip);
    });
  }

  function renderTargets(preExam) {
    const presets = [
      { label: "Цель 70 баллов", target: 70 },
      { label: "Цель 80 баллов", target: 80 },
      { label: "Цель 90 баллов", target: 90 },
      { label: `Своя цель (${state.customTarget})`, target: state.customTarget },
    ];

    els.targetsGrid.innerHTML = "";
    presets.forEach(({ label, target }) => {
      const needed = (target - preExam) / 0.45;
      const box = document.createElement("div");
      box.className = "target-box";

      const title = document.createElement("span");
      title.className = "target-title";
      title.textContent = label;

      const neededEl = document.createElement("span");
      neededEl.className = "target-needed";

      const statusEl = document.createElement("span");
      statusEl.className = "target-status";

      if (needed <= 0) {
        box.classList.add("achieved");
        neededEl.textContent = "0 баллов";
        statusEl.textContent = "Цель уже достигнута до экзамена";
      } else if (needed > 100) {
        box.classList.add("impossible");
        neededEl.textContent = "Недостижимо";
        statusEl.textContent = `Макс. возможный итог: ${fmt(preExam + 45)}`;
      } else {
        neededEl.textContent = `${round2(needed).toFixed(1)} из 100`;
        statusEl.textContent = `Нужно на экзамене для итога ${target}`;
      }

      box.appendChild(title);
      box.appendChild(neededEl);
      box.appendChild(statusEl);
      els.targetsGrid.appendChild(box);
    });
  }

  function renderActiveSubject() {
    const subj = getActiveSubject();
    const s = calcScores(subj);

    els.subjectNameInput.value = subj.name;
    els.headerSubtitle.textContent = s.isCredit
      ? "Зачет с оценкой: 10% посещаемость · 10% оценки · 80% модули"
      : "Экзамен: 10% посещаемость · 10% оценки · 35% модули · 45% экзамен";

    els.typeBtnExam.classList.toggle("active", !s.isCredit);
    els.typeBtnCredit.classList.toggle("active", s.isCredit);

    // Ring & Hero
    els.totalScoreValue.textContent = fmt(s.total);
    const offset = RING_CIRCUMFERENCE * (1 - clamp(s.total, 0, 100) / 100);
    els.totalScoreRing.style.strokeDashoffset = String(offset);

    els.gradeVerdictValue.textContent = s.verdict.label;
    els.gradeVerdictValue.className = `grade-verdict ${s.verdict.cls}`;

    els.preExamBox.classList.toggle("hidden", s.isCredit);
    els.examContribBox.classList.toggle("hidden", s.isCredit);
    els.maxPossibleBox.classList.toggle("hidden", s.isCredit);
    els.creditModulesBox.classList.toggle("hidden", !s.isCredit);
    els.examCard.classList.toggle("hidden", s.isCredit);
    els.plannerCard.classList.toggle("hidden", s.isCredit);
    els.segExam.classList.toggle("hidden", s.isCredit);
    els.legExamWrap.classList.toggle("hidden", s.isCredit);

    els.preExamScore.innerHTML = `${fmt(s.preExam)} <small>/ 55</small>`;
    els.preExamBar.style.width = `${clamp((s.preExam / 55) * 100, 0, 100)}%`;

    els.examContribution.innerHTML = `${fmt(s.examWeighted)} <small>/ 45</small>`;
    els.examContribBar.style.width = `${clamp((s.examWeighted / 45) * 100, 0, 100)}%`;

    els.creditModulesContribution.innerHTML = `${fmt(s.modulesWeighted)} <small>/ 80</small>`;
    els.creditModulesBar.style.width = `${clamp((s.modulesWeighted / 80) * 100, 0, 100)}%`;

    els.maxPossibleScore.innerHTML = `${fmt(s.maxPossible)} <small>/ 100</small>`;

    // Breakdown strip
    els.segAttendance.style.width = `${s.attendanceWeighted}%`;
    els.segClasses.style.width = `${s.classesWeighted}%`;
    els.segModules.style.width = `${s.modulesWeighted}%`;
    els.segExam.style.width = `${s.examWeighted}%`;

    els.legAttendance.textContent = fmt(s.attendanceWeighted);
    els.legClasses.textContent = fmt(s.classesWeighted);
    els.legModules.textContent = fmt(s.modulesWeighted);
    els.legModulesMax.textContent = String(s.moduleMaxWeight);
    els.legExam.textContent = fmt(s.examWeighted);

    // 1. Attendance
    els.attendanceRawScore.textContent = `${s.attendanceRaw} / 100`;
    els.missedInput.value = String(s.missed);
    els.lateInput.value = String(s.late);
    els.attendanceWeighted.textContent = `${fmt(s.attendanceWeighted)} / 10`;

    // 2. Class grades
    els.classesAvgScore.textContent = `${fmt(s.classesAvg)} / 10`;
    els.classesWeighted.textContent = `${fmt(s.classesWeighted)} / 10`;
    renderChips(els.classGradesList, subj.classGrades, (idx) => {
      subj.classGrades.splice(idx, 1);
      saveState();
      render();
    });

    // 3. Modules
    const isBio = s.modulesMode === "biology";
    els.modulesWeightBadge.textContent = `${s.moduleMaxWeight}%`;
    els.modulesAvgScore.textContent = `${fmt(s.modulesAvg)} / 100`;
    els.modulesWeighted.textContent = `${fmt(s.modulesWeighted)} / ${s.moduleMaxWeight}`;
    els.modulesModeStandardBtn.classList.toggle("active", !isBio);
    els.modulesModeBioBtn.classList.toggle("active", isBio);
    if (isBio) {
      const totalParts = s.bioModuleCount + 1;
      const partsWord = pluralize(totalParts, "оценка", "оценки", "оценок");
      const modWord = pluralize(s.bioModuleCount, "модуль", "модуля", "модулей");
      els.modulesDesc.textContent = `${totalParts} ${partsWord} (0–100): теория за ${s.bioModuleCount} ${modWord} и средняя за практику всех модулей.`;
    } else {
      els.modulesDesc.textContent = "Среднее арифметическое всех оценок за модули (от 0 до 100).";
    }
    els.modulesStandardPane.classList.toggle("hidden", isBio);
    els.modulesBiologyPane.classList.toggle("hidden", !isBio);

    if (isBio) {
      els.bioCountInput.value = String(s.bioModuleCount);
      renderBioTheoryInputs(subj, s.bioTheories);
      els.bioPracticeAvg.textContent = fmt(s.bioPracticeAvg);
      if (!Array.isArray(subj.bioPractice)) subj.bioPractice = [];
      renderChips(els.bioPracticeList, subj.bioPractice, (idx) => {
        subj.bioPractice.splice(idx, 1);
        saveState();
        render();
      });
    } else {
      renderChips(els.moduleGradesList, subj.moduleGrades, (idx) => {
        subj.moduleGrades.splice(idx, 1);
        saveState();
        render();
      });
    }

    // 4. Exam
    if (!s.isCredit) {
      els.examRawScore.textContent = s.examRaw !== null ? `${round2(s.examRaw)} / 100` : "— / 100";
      if (document.activeElement !== els.examInput) {
        els.examInput.value = s.examRaw !== null ? String(s.examRaw) : "";
      }
      els.examSlider.value = s.examRaw !== null ? String(Math.round(s.examRaw)) : "0";
      els.examWeighted.textContent = `${fmt(s.examWeighted)} / 45`;

      // Planner
      els.plannerPreExam.textContent = fmt(s.preExam);
      els.customTargetInput.value = String(state.customTarget);
      renderTargets(s.preExam);
    }
  }

  function render() {
    applyTheme();
    renderSubjectsList();
    renderActiveSubject();
  }

  // Event Listeners
  els.themeToggle.addEventListener("click", () => {
    state.theme = state.theme === "light" ? "dark" : "light";
    saveState();
    applyTheme();
  });

  els.addSubjectBtn.addEventListener("click", () => {
    els.addSubjectForm.classList.remove("hidden");
    els.newSubjectName.value = "";
    const defaultRadio = els.addSubjectForm.querySelector('input[name="newSubjectType"][value="exam"]');
    if (defaultRadio) defaultRadio.checked = true;
    els.newSubjectName.focus();
  });

  els.cancelAddSubject.addEventListener("click", () => {
    els.addSubjectForm.classList.add("hidden");
  });

  els.addSubjectForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = els.newSubjectName.value.trim();
    if (!name) return;
    const selectedType = els.addSubjectForm.querySelector('input[name="newSubjectType"]:checked')?.value || "exam";
    const subj = createSubject(name, selectedType);
    state.subjects.push(subj);
    state.activeId = subj.id;
    els.addSubjectForm.classList.add("hidden");
    saveState();
    render();
  });

  function setActiveSubjectType(type) {
    const subj = getActiveSubject();
    subj.type = type === "credit" ? "credit" : "exam";
    saveState();
    render();
  }

  els.typeBtnExam.addEventListener("click", () => setActiveSubjectType("exam"));
  els.typeBtnCredit.addEventListener("click", () => setActiveSubjectType("credit"));

  els.subjectNameInput.addEventListener("input", () => {
    const subj = getActiveSubject();
    subj.name = els.subjectNameInput.value;
    saveState();
    renderSubjectsList();
  });

  els.subjectNameInput.addEventListener("blur", () => {
    const subj = getActiveSubject();
    if (!subj.name.trim()) {
      subj.name = "Без названия";
      saveState();
      render();
    }
  });

  els.resetSubjectBtn.addEventListener("click", () => {
    const subj = getActiveSubject();
    subj.missed = 0;
    subj.late = 0;
    subj.classGrades = [];
    subj.moduleGrades = [];
    const count = clamp(Math.floor(Number(subj.bioModuleCount) || 3), 1, 12);
    subj.bioTheories = Array(count).fill(null);
    subj.bioPractice = [];
    subj.exam = null;
    saveState();
    render();
  });

  els.deleteSubjectBtn.addEventListener("click", () => {
    if (state.subjects.length <= 1) {
      const subj = getActiveSubject();
      subj.name = "Новый предмет";
      subj.type = "exam";
      subj.modulesMode = "standard";
      subj.missed = 0;
      subj.late = 0;
      subj.classGrades = [];
      subj.moduleGrades = [];
      subj.bioModuleCount = 3;
      subj.bioTheories = [null, null, null];
      subj.bioPractice = [];
      subj.exam = null;
      saveState();
      render();
      return;
    }
    state.subjects = state.subjects.filter((s) => s.id !== state.activeId);
    state.activeId = state.subjects[0].id;
    saveState();
    render();
  });

  // Attendance controls
  function bindStepper(minusEl, plusEl, inputEl, field) {
    minusEl.addEventListener("click", () => {
      const subj = getActiveSubject();
      subj[field] = Math.max(0, (subj[field] || 0) - 1);
      saveState();
      render();
    });

    plusEl.addEventListener("click", () => {
      const subj = getActiveSubject();
      subj[field] = Math.min(50, (subj[field] || 0) + 1);
      saveState();
      render();
    });

    inputEl.addEventListener("input", () => {
      const subj = getActiveSubject();
      const val = parseInt(inputEl.value, 10);
      subj[field] = Number.isFinite(val) ? clamp(val, 0, 50) : 0;
      saveState();
      render();
    });
  }

  bindStepper(els.missedMinus, els.missedPlus, els.missedInput, "missed");
  bindStepper(els.lateMinus, els.latePlus, els.lateInput, "late");

  // Class grades
  els.classGradeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = parseFloat(els.classGradeInput.value);
    if (!Number.isFinite(val)) return;
    const subj = getActiveSubject();
    subj.classGrades.push(round2(clamp(val, 0, 10)));
    els.classGradeInput.value = "";
    els.classGradeInput.focus();
    saveState();
    render();
  });

  // Module grades
  function setModulesMode(mode) {
    const subj = getActiveSubject();
    subj.modulesMode = mode === "biology" ? "biology" : "standard";
    saveState();
    render();
  }

  els.modulesModeStandardBtn.addEventListener("click", () => setModulesMode("standard"));
  els.modulesModeBioBtn.addEventListener("click", () => setModulesMode("biology"));

  els.moduleGradeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = parseFloat(els.moduleGradeInput.value);
    if (!Number.isFinite(val)) return;
    const subj = getActiveSubject();
    subj.moduleGrades.push(round2(clamp(val, 0, 100)));
    els.moduleGradeInput.value = "";
    els.moduleGradeInput.focus();
    saveState();
    render();
  });

  function renderBioTheoryInputs(subj, theories) {
    const count = theories.length;
    const existingInputs = els.bioTheoryGrid.querySelectorAll("input[data-bio-idx]");

    if (existingInputs.length !== count) {
      els.bioTheoryGrid.innerHTML = "";
      for (let i = 0; i < count; i++) {
        const label = document.createElement("label");
        label.className = "bio-field";
        label.title = `${i + 1} модуль (теория)`;

        const span = document.createElement("span");
        span.textContent = `Теория ${i + 1}`;

        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = "100";
        input.step = "0.1";
        input.placeholder = "0–100";
        input.dataset.bioIdx = String(i);
        input.setAttribute("aria-label", `${i + 1} модуль (теория)`);
        input.value = theories[i] !== null ? String(theories[i]) : "";

        input.addEventListener("input", () => {
          const active = getActiveSubject();
          ensureBioTheories(active);
          const raw = input.value.trim();
          if (raw === "") {
            active.bioTheories[i] = null;
          } else {
            const val = parseFloat(raw);
            active.bioTheories[i] = Number.isFinite(val) ? round2(clamp(val, 0, 100)) : null;
          }
          saveState();
          render();
        });

        label.appendChild(span);
        label.appendChild(input);
        els.bioTheoryGrid.appendChild(label);
      }
    } else {
      existingInputs.forEach((input, i) => {
        if (document.activeElement !== input) {
          input.value = theories[i] !== null ? String(theories[i]) : "";
        }
      });
    }
  }

  function setBioModuleCount(newCount) {
    const subj = getActiveSubject();
    const count = clamp(Math.floor(newCount), 1, 12);
    subj.bioModuleCount = count;
    ensureBioTheories(subj);
    saveState();
    render();
  }

  els.bioCountMinus.addEventListener("click", () => {
    const subj = getActiveSubject();
    setBioModuleCount((subj.bioModuleCount || 3) - 1);
  });

  els.bioCountPlus.addEventListener("click", () => {
    const subj = getActiveSubject();
    setBioModuleCount((subj.bioModuleCount || 3) + 1);
  });

  els.bioCountInput.addEventListener("input", () => {
    const val = parseInt(els.bioCountInput.value, 10);
    if (Number.isFinite(val)) {
      setBioModuleCount(val);
    }
  });

  els.bioPracticeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = parseFloat(els.bioPracticeInput.value);
    if (!Number.isFinite(val)) return;
    const subj = getActiveSubject();
    if (!Array.isArray(subj.bioPractice)) subj.bioPractice = [];
    subj.bioPractice.push(round2(clamp(val, 0, 100)));
    els.bioPracticeInput.value = "";
    els.bioPracticeInput.focus();
    saveState();
    render();
  });

  // Exam controls
  els.examInput.addEventListener("input", () => {
    const subj = getActiveSubject();
    const raw = els.examInput.value.trim();
    if (raw === "") {
      subj.exam = null;
    } else {
      const val = parseFloat(raw);
      subj.exam = Number.isFinite(val) ? round2(clamp(val, 0, 100)) : null;
    }
    saveState();
    render();
  });

  els.examSlider.addEventListener("input", () => {
    const subj = getActiveSubject();
    subj.exam = Number(els.examSlider.value);
    els.examInput.value = String(subj.exam);
    saveState();
    render();
  });

  els.clearExamBtn.addEventListener("click", () => {
    const subj = getActiveSubject();
    subj.exam = null;
    els.examInput.value = "";
    saveState();
    render();
  });

  // Custom target
  els.customTargetInput.addEventListener("input", () => {
    const val = parseFloat(els.customTargetInput.value);
    if (Number.isFinite(val)) {
      state.customTarget = round2(clamp(val, 0, 100));
      saveState();
      const s = calcScores(getActiveSubject());
      renderTargets(s.preExam);
    }
  });

  render();

  // PWA: Service Worker & Install Prompt
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // Ignore registration errors when opened via file://
      });
    });
  }

  let deferredInstallPrompt = null;
  const installAppBtn = document.getElementById("installAppBtn");

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installAppBtn) {
      installAppBtn.classList.remove("hidden");
    }
  });

  if (installAppBtn) {
    installAppBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installAppBtn.classList.add("hidden");
    });
  }

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (installAppBtn) {
      installAppBtn.classList.add("hidden");
    }
  });
})();
