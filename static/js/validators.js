/* Shared strict input, date, age/class consistency & spreadsheet validation rules for ZeroInk */
(function (global) {
  const BLOOD_GROUPS = new Set(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]);
  const DATE_RE = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$|^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;
  const HAS_DIGIT_RE = /\d/;
  const HAS_LETTER_RE = /\p{L}/u;
  const NAME_CHARS_RE = /^[\p{L}][\p{L}\p{M}\s.'&()/\-]*$/u;
  const CODE_CHARS_RE = /^[A-Za-z0-9][A-Za-z0-9\s\-/_.]*$/;
  const CLASS_SEC_RE =
    /^(?:p\.?g\.?|play(?:\s*group)?|nursery|nrs|l\.?k\.?g\.?|u\.?k\.?g\.?|k\.?g\.?|prep|(?:class\s*)?(?:1[0-2]|[1-9])(?:st|nd|rd|th)?|(?:class\s*)?(?:xii|xi|ix|viii|vii|vi|iv|v|iii|ii|i))(?:\s*[-/\s()]+\s*[a-z](?:\d)?\)?)?$/i;
  const ROMAN_TO_GRADE = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };

  function countLetters(s) {
    return (String(s || "").match(/\p{L}/gu) || []).length;
  }

  function parseCalendarDate(val) {
    const m = DATE_RE.exec(String(val || "").trim());
    if (!m) return null;
    const day = m[1] ? Number(m[1]) : Number(m[6]);
    const month = m[1] ? Number(m[2]) : Number(m[5]);
    const year = m[1] ? Number(m[3]) : Number(m[4]);
    if (year < 1900 || year > 2100 || month < 1 || month > 12) return null;
    const dt = new Date(year, month - 1, day);
    if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
      return null;
    }
    return dt;
  }

  function calcAge(dt) {
    const today = new Date();
    let age = today.getFullYear() - dt.getFullYear();
    const mDiff = today.getMonth() - dt.getMonth();
    if (mDiff < 0 || (mDiff === 0 && today.getDate() < dt.getDate())) age--;
    return age;
  }

  function extractSchoolGrade(classSec) {
    const txt = String(classSec || "").trim().toLowerCase();
    if (!txt) return null;
    if (/\b(play|pg|p\.g|nursery|nrs|lkg|ukg|kg|prep)\b/.test(txt)) return 0;
    const mNum = /^(?:class\s*)?(1[0-2]|[1-9])(?:st|nd|rd|th)?(?:\b|[-/\s(]|$)/.exec(txt);
    if (mNum) return Number(mNum[1]);
    const mRom = /^(?:class\s*)?(xii|xi|ix|viii|vii|vi|iv|v|iii|ii|i)\b/i.exec(txt);
    if (mRom) return ROMAN_TO_GRADE[mRom[1].toUpperCase()] ?? null;
    return null;
  }

  function classifyFieldRule(key, label = "") {
    const k = String(key || "").trim().toLowerCase();
    const lbl = String(label || "").trim().toLowerCase();
    const combined = `${k} ${lbl}`;

    if (
      ["full_name", "father_name", "mother_name", "guardian_name", "student_name", "employee_name", "org", "designation", "department", "role"].includes(k) ||
      /father|mother|guardian|student name|employee name|full name|designation|department/.test(combined) ||
      (k.includes("name") && !k.includes("user") && !k.includes("file"))
    ) {
      return "name";
    }
    if (["mobile", "phone", "emergency_no", "helpline", "org_phone"].includes(k) || /mobile|phone|emergency|helpline|whatsapp|contact/.test(combined)) {
      return "phone";
    }
    if (combined.includes("blood")) {
      return "blood_group";
    }
    if (["dob", "joining_date", "doj"].includes(k) || /d\.o\.b|dob|birth|joining date|\bdoj\b/.test(combined)) {
      return "date";
    }
    if (k === "class_sec" || combined.includes("class / sec") || combined.includes("class/sec")) {
      return "class_sec";
    }
    if (["roll_no", "roll", "age", "pincode", "pin_code", "aadhar_last4"].includes(k) || /roll no|roll number|pincode|pin code|aadhar/.test(combined)) {
      return "number";
    }
    if (["card_code", "emp_id", "enroll_no", "admission_no"].includes(k) || /emp id|employee id|enroll|admission|card code/.test(combined)) {
      return "code";
    }
    if (k === "bus_route" || combined.includes("bus route")) {
      return "route";
    }
    if (k === "address" || combined.includes("address")) {
      return "address";
    }
    if (["course", "zone", "year_sem"].includes(k) || /course|access zone|year \/ sem/.test(combined)) {
      return "letters_needed";
    }
    return "text";
  }

  function ruleHintPlaceholder(rule, label) {
    if (rule === "name") return `${label} (Letters/spellings only — no numbers)`;
    if (rule === "phone") return `${label} (10-digit mobile number)`;
    if (rule === "number") return `${label} (Numbers only, e.g. 01)`;
    if (rule === "class_sec") return `e.g. Nursery, 8-A, 12-B`;
    if (rule === "blood_group") return `e.g. A+, B+, O+, AB-`;
    if (rule === "date") return `DD-MM-YYYY (e.g. 14-05-2012)`;
    if (rule === "code") return `e.g. SPS-101`;
    if (rule === "route") return `e.g. Route 3 or Self`;
    if (rule === "address") return `e.g. 42 Civil Lines, Jaipur`;
    if (rule === "letters_needed") return `${label} (e.g. B.Tech CSE)`;
    return label;
  }

  function validateValue(rule, value, label = "Field", required = false, key = "") {
    const val = String(value || "").trim();
    if (!val) {
      return required ? `${label} is required.` : "";
    }

    if (rule === "name") {
      if (HAS_DIGIT_RE.test(val) || /\p{N}/u.test(val)) {
        return `${label}: Yahan sirf naam/spelling aayega — aapne number dala hai, numbers (0-9) allowed nahi hain.`;
      }
      if (!HAS_LETTER_RE.test(val) || !NAME_CHARS_RE.test(val)) {
        return `${label}: Yahan sirf sahi naam/spelling (letters A–Z) likhein.`;
      }
      if (countLetters(val) < 2) {
        return `${label}: Kam se kam 2 letters likhein.`;
      }
      if (/([a-zA-Z])\1{3,}/.test(val)) {
        return `${label}: Sahi spelling likhein (ek hi letter bar-bar repeat nahi).`;
      }
      return "";
    }

    if (rule === "phone") {
      if (HAS_LETTER_RE.test(val)) {
        return `${label}: Yahan sirf numbers (0-9) aayenge — alphabets allowed nahi hain.`;
      }
      if (!/^[+\d\s\-()]+$/.test(val)) {
        return `${label}: Yahan sirf 10-digit mobile number aayega (jaise 9876543210).`;
      }
      const digits = val.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 13) {
        return `${label}: 10-digit valid mobile number dalein.`;
      }
      const last10 = digits.slice(-10);
      if (new Set(last10).size === 1 || last10 === "1234567890" || last10 === "0123456789") {
        return `${label}: Galat number hai — sahi 10-digit mobile number dalein.`;
      }
      if (digits.length === 10 && !"6789".includes(digits[0])) {
        return `${label}: Mobile number 6, 7, 8 ya 9 se start hona chahiye.`;
      }
      return "";
    }

    if (rule === "number") {
      if (!/^\d+$/.test(val)) {
        return `${label}: Yahan sirf numbers (0-9) aayenge — letters ya galat value allowed nahi hai.`;
      }
      const n = Number(val);
      if ((key === "roll_no" || key === "roll") && (n < 1 || n > 99999)) {
        return `${label}: Roll No 1 se 99999 ke beech hona chahiye.`;
      }
      if (key === "age" && (n < 2 || n > 100)) {
        return `${label}: Age 2 se 100 saal ke beech honi chahiye.`;
      }
      if (key === "aadhar_last4" && val.length !== 4) {
        return `${label}: Exact 4 digits likhein.`;
      }
      if (String(key || "").toLowerCase().includes("pin") && val.length !== 6) {
        return `${label}: 6-digit pincode likhein.`;
      }
      return "";
    }

    if (rule === "class_sec") {
      if (!CLASS_SEC_RE.test(val)) {
        return `${label}: Class galat hai, please check it — yahan Nursery, LKG, UKG ya 1st se 12th tak likhein (jaise 8-A, 12-B).`;
      }
      return "";
    }

    if (rule === "blood_group") {
      if (!BLOOD_GROUPS.has(val.toUpperCase())) {
        return `${label}: Blood Group galat hai — sirf A+, A-, B+, B-, AB+, AB-, O+, O- me se likhein.`;
      }
      return "";
    }

    if (rule === "date") {
      const dt = parseCalendarDate(val);
      if (!dt) {
        return `${label}: Tumhari Date of Birth galat hai, please check it — sahi date DD-MM-YYYY me dalein (jaise 14-05-2012).`;
      }
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      if (dt > today) {
        return `${label}: Tumhari Date of Birth (${dt.getFullYear()}) galat hai, please check it — abhi ${new Date().getFullYear()} chal raha hai, aane wali date nahi dal sakte.`;
      }
      if (dt.getFullYear() < 1935) {
        return `${label}: Tumhari Date of Birth galat hai, please check it — year 1935 se kam nahi ho sakti.`;
      }
      const isDob =
        String(key || "") === "dob" ||
        String(label || "").toLowerCase().includes("birth") ||
        String(label || "").toLowerCase().replace(/\./g, "").includes("dob");
      if (isDob && calcAge(dt) < 2) {
        return `${label}: Tumhari Date of Birth (${dt.getFullYear()}) galat hai, please check it — kam se kam 2 saal age honi chahiye.`;
      }
      return "";
    }

    if (rule === "code") {
      if (!CODE_CHARS_RE.test(val)) {
        return `${label}: Yahan letters, numbers, '-', '/' allowed hain.`;
      }
      return "";
    }

    if (rule === "route") {
      if (val.length < 2 || countLetters(val) < 2) {
        return `${label}: Yahan words me likhein (jaise Route 3 ya Self) — sirf numbers allowed nahi.`;
      }
      return "";
    }

    if (rule === "address") {
      if (val.length < 4 || countLetters(val) < 3) {
        return `${label}: Poora address words me likhein — sirf numbers allowed nahi hain.`;
      }
      return "";
    }

    if (rule === "letters_needed") {
      if (countLetters(val) < 2) {
        return `${label}: Yahan words/letters likhein — sirf number allowed nahi hai.`;
      }
      return "";
    }

    return "";
  }

  function validateCrossFields(project, fieldsDict) {
    const errors = [];
    if (!fieldsDict || typeof fieldsDict !== "object") return errors;
    const dobVal = String(fieldsDict.dob || "").trim();
    if (!dobVal) return errors;
    const dt = parseCalendarDate(dobVal);
    if (!dt) return errors;
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (dt > today) return errors;

    const age = calcAge(dt);
    const curYear = new Date().getFullYear();
    const cat = String((project && project.category) || "school").toLowerCase();

    if ((cat === "college" || cat === "company") && age < 14) {
      errors.push({
        key: "dob",
        message: `D.O.B (${dobVal}): ${cat === "college" ? "College" : "Staff"} ID card ke liye age ${age} saal valid nahi hai (kam se kam 14 saal honi chahiye).`,
      });
    }

    const classVal = String(fieldsDict.class_sec || "").trim();
    if (classVal) {
      const grade = extractSchoolGrade(classVal);
      if (grade !== null) {
        if (grade === 0) {
          if (age < 2 || age > 8) {
            errors.push({
              key: "dob",
              message: `Class (${classVal}) ke hisab se D.O.B ${dt.getFullYear()} (age ${age}) galat hai (2–8 saal honi chahiye).`,
            });
          }
        } else {
          const minAge = grade + 3;
          const maxAge = grade + 10;
          if (age < minAge || age > maxAge) {
            const maxBirthYear = curYear - minAge;
            errors.push({
              key: "dob",
              message: `Tumhara Date of Birth galat hai, please check it — Class ${classVal} ke hisab se birth year ${dt.getFullYear()} (age ${age}) match nahi karti (${maxBirthYear} ya pehle honi chahiye).`,
            });
          }
        }
      }
    }
    return errors;
  }

  function showInputError(inputEl, message) {
    if (!inputEl) return;
    const parent = inputEl.closest(".field") || inputEl.parentElement;
    if (!parent) return;
    let errEl = parent.querySelector(".field-err-msg");
    if (message) {
      inputEl.classList.add("input-invalid");
      inputEl.setAttribute("aria-invalid", "true");
      if (!errEl) {
        errEl = document.createElement("div");
        errEl.className = "field-err-msg";
        parent.appendChild(errEl);
      }
      errEl.textContent = message;
    } else {
      inputEl.classList.remove("input-invalid");
      inputEl.removeAttribute("aria-invalid");
      if (errEl) errEl.remove();
    }
  }

  function clearContainerErrors(container) {
    if (!container) return;
    container.querySelectorAll(".input-invalid").forEach((el) => {
      el.classList.remove("input-invalid");
      el.removeAttribute("aria-invalid");
    });
    container.querySelectorAll(".field-err-msg").forEach((el) => el.remove());
  }

  function checkSiblingCrossRules(inputEl, getProject) {
    const scope = inputEl.closest("form, .modal-body, .card-box, .tab-panel") || document;
    const dobInp = scope.querySelector('input[data-key="dob"]');
    const clsInp = scope.querySelector('input[data-key="class_sec"]');
    if (!dobInp) return;
    const proj = typeof getProject === "function" ? getProject() : { category: "school" };
    // Only apply cross check if single-field check on DOB itself passed
    const dobBasic = validateValue("date", dobInp.value, dobInp.dataset.valLabel || "D.O.B", dobInp.dataset.valReq === "1", "dob");
    if (dobBasic) return;
    const cross = validateCrossFields(proj, {
      dob: dobInp.value,
      class_sec: clsInp ? clsInp.value : "",
    });
    const dobErr = cross.find((x) => x.key === "dob");
    showInputError(dobInp, dobErr ? dobErr.message : "");
  }

  function bindInputRule(inputEl, opts) {
    if (!inputEl) return;
    const rule = opts.rule || classifyFieldRule(opts.key, opts.label);
    const label = opts.label || "Field";
    const required = Boolean(opts.required);
    const key = opts.key || "";

    inputEl.dataset.valRule = rule;
    inputEl.dataset.valLabel = label;
    inputEl.dataset.valReq = required ? "1" : "0";
    if (rule === "number") inputEl.inputMode = "numeric";
    else if (rule === "phone") inputEl.inputMode = "tel";
    if (!inputEl.placeholder) inputEl.placeholder = ruleHintPlaceholder(rule, label);

    const runCheck = () => {
      const msg = validateValue(rule, inputEl.value, label, required && inputEl.dataset.touched === "1", key);
      showInputError(inputEl, msg);
      if (key === "dob" || key === "class_sec") {
        checkSiblingCrossRules(inputEl, opts.getProject);
      }
      return msg;
    };

    inputEl.addEventListener("input", () => {
      inputEl.dataset.touched = "1";
      runCheck();
    });
    inputEl.addEventListener("blur", () => {
      inputEl.dataset.touched = "1";
      runCheck();
    });
  }

  function validateFormInputs(inputSpecs, project = { category: "school" }) {
    const errors = [];
    let firstBad = null;
    const fieldValues = {};
    let dobEl = null;

    inputSpecs.forEach(({ el, rule, label, required, key }) => {
      if (!el) return;
      const r = rule || el.dataset.valRule || classifyFieldRule(key, label);
      const lbl = label || el.dataset.valLabel || "Field";
      const req = required !== undefined ? Boolean(required) : el.dataset.valReq === "1";
      const k = key || el.dataset.key || "";
      if (k) fieldValues[k] = el.value;
      if (k === "dob") dobEl = el;
      const msg = validateValue(r, el.value, lbl, req, k);
      showInputError(el, msg);
      if (msg) {
        errors.push(msg);
        if (!firstBad) firstBad = el;
      }
    });

    const cross = validateCrossFields(project, fieldValues);
    cross.forEach((c) => {
      errors.push(c.message);
      if (c.key === "dob" && dobEl && !dobEl.classList.contains("input-invalid")) {
        showInputError(dobEl, c.message);
        if (!firstBad) firstBad = dobEl;
      }
    });

    return { ok: errors.length === 0, errors, firstBad };
  }

  function validateCardObject(project, cardObj, enforceRequired = false) {
    const errors = [];
    const nameErr = validateValue("name", cardObj.full_name, "Full Name", true, "full_name");
    if (nameErr) errors.push(nameErr);

    if (cardObj.card_code && String(cardObj.card_code).trim()) {
      const codeErr = validateValue("code", cardObj.card_code, "ID / Code", false, "card_code");
      if (codeErr) errors.push(codeErr);
    }

    const seen = new Set();
    const allDefs = [...((project && project.fields) || []), ...((project && project.back_fields) || [])].filter((f) => {
      if (!f || !f.key || seen.has(f.key)) return false;
      seen.add(f.key);
      return true;
    });
    const fvals = cardObj.fields || {};
    allDefs.forEach((f) => {
      const rule = classifyFieldRule(f.key, f.label);
      const req = enforceRequired ? Boolean(f.required) : false;
      const err = validateValue(rule, fvals[f.key] || "", f.label || f.key, req, f.key);
      if (err) errors.push(err);
    });

    const cross = validateCrossFields(project, fvals);
    cross.forEach((c) => errors.push(c.message));

    return { ok: errors.length === 0, errors };
  }

  global.FieldRules = {
    classifyFieldRule,
    ruleHintPlaceholder,
    validateValue,
    validateCrossFields,
    showInputError,
    clearContainerErrors,
    bindInputRule,
    validateFormInputs,
    validateCardObject,
  };
})(window);
