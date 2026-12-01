"""Shared strict server-side input validation rules matching static/js/validators.js."""

import calendar
import re
import unicodedata
from datetime import date

BLOOD_GROUPS = {"A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"}
DATE_RE = re.compile(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$|^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$")
HAS_DIGIT_RE = re.compile(r"\d")
CODE_CHARS_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9\s\-/_.]*$")
CLASS_SEC_RE = re.compile(
    r"^(?:p\.?g\.?|play(?:\s*group)?|nursery|nrs|l\.?k\.?g\.?|u\.?k\.?g\.?|k\.?g\.?|prep|"
    r"(?:class\s*)?(?:1[0-2]|[1-9])(?:st|nd|rd|th)?|"
    r"(?:class\s*)?(?:xii|xi|ix|viii|vii|vi|iv|v|iii|ii|i))"
    r"(?:\s*[-/\s()]+\s*[a-z](?:\d)?\)?)?$",
    re.IGNORECASE,
)
ROMAN_TO_GRADE = {
    "I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6,
    "VII": 7, "VIII": 8, "IX": 9, "X": 10, "XI": 11, "XII": 12,
}


def _count_letters(s: str) -> int:
    return sum(1 for ch in s if unicodedata.category(ch).startswith("L"))


def _has_digits(s: str) -> bool:
    return bool(HAS_DIGIT_RE.search(s)) or any(unicodedata.category(ch).startswith("N") for ch in s)


def _is_valid_name_chars(s: str) -> bool:
    if not s or not unicodedata.category(s[0]).startswith("L"):
        return False
    for ch in s:
        cat = unicodedata.category(ch)
        if cat.startswith("L") or cat.startswith("M") or ch in " .'&()/-":
            continue
        return False
    return True


def parse_calendar_date(val: str):
    m = DATE_RE.match((val or "").strip())
    if not m:
        return None
    if m.group(1):
        day, month, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
    else:
        year, month, day = int(m.group(4)), int(m.group(5)), int(m.group(6))
    if not (1900 <= year <= 2100 and 1 <= month <= 12):
        return None
    max_day = calendar.monthrange(year, month)[1]
    if not (1 <= day <= max_day):
        return None
    return date(year, month, day)


def extract_school_grade(class_sec: str):
    txt = (class_sec or "").strip().lower()
    if not txt:
        return None
    if re.search(r"\b(play|pg|p\.g|nursery|nrs|lkg|ukg|kg|prep)\b", txt):
        return 0
    m_num = re.match(r"^(?:class\s*)?(1[0-2]|[1-9])(?:st|nd|rd|th)?(?:\b|[-/\s(]|$)", txt)
    if m_num:
        return int(m_num.group(1))
    m_rom = re.match(r"^(?:class\s*)?(xii|xi|ix|viii|vii|vi|iv|v|iii|ii|i)\b", txt, re.IGNORECASE)
    if m_rom:
        return ROMAN_TO_GRADE.get(m_rom.group(1).upper())
    return None


def classify_field_rule(key: str, label: str = "") -> str:
    k = (key or "").strip().lower()
    lbl = (label or "").strip().lower()
    combined = f"{k} {lbl}"

    if k in ("full_name", "father_name", "mother_name", "guardian_name", "student_name", "employee_name", "org", "designation", "department", "role"):
        return "name"
    if any(t in combined for t in ("father", "mother", "guardian", "student name", "employee name", "full name", "designation", "department")):
        return "name"
    if "name" in k and not any(x in k for x in ("user", "file")):
        return "name"

    if k in ("mobile", "phone", "emergency_no", "helpline", "org_phone") or any(t in combined for t in ("mobile", "phone", "emergency", "helpline", "whatsapp", "contact")):
        return "phone"

    if "blood" in combined:
        return "blood_group"

    if k in ("dob", "joining_date", "doj") or any(t in combined for t in ("d.o.b", "dob", "birth", "joining date", "doj")):
        return "date"

    if k == "class_sec" or "class / sec" in combined or "class/sec" in combined:
        return "class_sec"

    if k in ("roll_no", "roll", "age", "pincode", "pin_code", "aadhar_last4") or any(t in combined for t in ("roll no", "roll number", "pincode", "pin code", "aadhar")):
        return "number"

    if k in ("card_code", "emp_id", "enroll_no", "admission_no") or any(t in combined for t in ("emp id", "employee id", "enroll", "admission", "card code")):
        return "code"

    if k == "bus_route" or "bus route" in combined:
        return "route"

    if k == "address" or "address" in combined:
        return "address"

    if k in ("course", "zone", "year_sem") or any(t in combined for t in ("course", "access zone", "year / sem")):
        return "letters_needed"

    return "text"


def validate_value(rule: str, value: str, label: str = "Field", required: bool = False, key: str = "") -> str:
    """Return '' if valid, otherwise a clear error message."""
    val = (value or "").strip()
    if not val:
        return f"{label} is required." if required else ""

    if rule == "name":
        if _has_digits(val):
            return f"{label}: Yahan sirf naam/spelling aayega — numbers (0-9) allowed nahi hain."
        if not _is_valid_name_chars(val):
            return f"{label}: Yahan sirf sahi naam/spelling (letters A–Z) likhein."
        if _count_letters(val) < 2:
            return f"{label}: Kam se kam 2 letters likhein."
        if re.search(r"([a-zA-Z])\1{3,}", val):
            return f"{label}: Sahi spelling likhein (ek hi letter bar-bar nahi)."
        return ""

    if rule == "phone":
        if _count_letters(val) > 0:
            return f"{label}: Yahan sirf numbers (0-9) aayenge — alphabets allowed nahi hain."
        if not re.match(r"^[+\d\s\-()]+$", val):
            return f"{label}: Yahan sirf 10-digit number aayega (jaise 9876543210)."
        digits = re.sub(r"\D", "", val)
        if len(digits) < 10 or len(digits) > 13:
            return f"{label}: 10-digit valid mobile number dalein."
        if len(set(digits[-10:])) == 1 or digits[-10:] in ("1234567890", "0123456789"):
            return f"{label}: Galat number hai — sahi 10-digit mobile number dalein."
        if len(digits) == 10 and digits[0] not in "6789":
            return f"{label}: Mobile number 6, 7, 8 ya 9 se start hona chahiye."
        return ""

    if rule == "number":
        if not val.isdigit():
            return f"{label}: Yahan sirf numbers (0-9) aayenge — letters ya galat value allowed nahi hai."
        n = int(val)
        if key in ("roll_no", "roll") and not (1 <= n <= 99999):
            return f"{label}: Roll No 1 se 99999 ke beech hona chahiye."
        if key == "age" and not (2 <= n <= 100):
            return f"{label}: Age 2 se 100 saal ke beech honi chahiye."
        if key == "aadhar_last4" and len(val) != 4:
            return f"{label}: Exact 4 digits likhein."
        if "pin" in (key or "").lower() and len(val) != 6:
            return f"{label}: 6-digit pincode likhein."
        return ""

    if rule == "class_sec":
        if not CLASS_SEC_RE.match(val):
            return f"{label}: Class galat hai, please check it — yahan Nursery, LKG, UKG ya 1st se 12th tak likhein (jaise 8-A, 12-B)."
        return ""

    if rule == "blood_group":
        if val.upper() not in BLOOD_GROUPS:
            return f"{label}: Blood Group galat hai — sirf A+, A-, B+, B-, AB+, AB-, O+, O- likhein."
        return ""

    if rule == "date":
        dt = parse_calendar_date(val)
        if not dt:
            return f"{label}: Tumhari {label} galat hai, please check it — sahi date DD-MM-YYYY me dalein (jaise 14-05-2012)."
        today = date.today()
        if dt > today:
            return f"{label}: Tumhari {label} ({dt.year}) galat hai, please check it — abhi {today.year} chal raha hai, aane wali (future) date nahi dal sakte."
        if dt.year < 1935:
            return f"{label}: Tumhari {label} galat hai, please check it — year 1935 se kam nahi ho sakti."
        is_dob = "birth" in (label or "").lower() or key in ("dob",) or "dob" in (label or "").lower().replace(".", "")
        if is_dob:
            age = today.year - dt.year - ((today.month, today.day) < (dt.month, dt.day))
            if age < 2:
                return f"{label}: Tumhari {label} ({dt.year}) galat hai, please check it — ID card ke liye kam se kam 2 saal age honi chahiye."
        return ""

    if rule == "code":
        if not CODE_CHARS_RE.match(val):
            return f"{label}: Yahan letters, numbers, '-', '/' allowed hain."
        return ""

    if rule == "route":
        if len(val) < 2 or _count_letters(val) < 2:
            return f"{label}: Yahan words me likhein (jaise Route 3 ya Self) — sirf numbers allowed nahi."
        return ""

    if rule == "address":
        if len(val) < 4 or _count_letters(val) < 3:
            return f"{label}: Poora address words me likhein — sirf numbers allowed nahi hain."
        return ""

    if rule == "letters_needed":
        if _count_letters(val) < 2:
            return f"{label}: Yahan words/letters likhein — sirf number allowed nahi hai."
        return ""

    return ""


def validate_cross_fields(project: dict, fields_dict: dict) -> list:
    """Validate logical consistency across fields, e.g. Class vs D.O.B age."""
    errors = []
    if not isinstance(fields_dict, dict):
        return errors

    dob_val = str(fields_dict.get("dob") or "").strip()
    if not dob_val:
        return errors
    dt = parse_calendar_date(dob_val)
    if not dt:
        return errors

    today = date.today()
    if dt > today:
        return errors

    age = today.year - dt.year - ((today.month, today.day) < (dt.month, dt.day))
    cat = (project.get("category") or "school").lower()

    if cat in ("college", "company") and age < 14:
        errors.append(
            f"D.O.B ({dob_val}): {cat.title()} ID card ke liye age {age} saal valid nahi hai (kam se kam 14 saal / {today.year - 14} ya pehle honi chahiye)."
        )

    class_val = str(fields_dict.get("class_sec") or "").strip()
    if class_val:
        grade = extract_school_grade(class_val)
        if grade is not None:
            if grade == 0:
                if age < 2 or age > 8:
                    errors.append(
                        f"Class ({class_val}) ke hisab se D.O.B {dt.year} (age {age}) match nahi karti (2–8 saal honi chahiye)."
                    )
            else:
                min_age = grade + 3
                max_age = grade + 10
                if age < min_age or age > max_age:
                    max_birth_year = today.year - min_age
                    errors.append(
                        f"D.O.B ({dob_val}): Tumhari Date of Birth galat hai, please check it — Class {class_val} ke liye age {age} saal match nahi karti (birth year {max_birth_year} ya pehle honi chahiye)."
                    )
    return errors


def validate_card_payload(project: dict, payload: dict, partial: bool = False, enforce_required: bool = False) -> list:
    """Validate card payload against project's field definitions and cross-field rules."""
    errors = []

    if not partial or "full_name" in payload:
        err = validate_value("name", payload.get("full_name", ""), "Full Name", required=True, key="full_name")
        if err:
            errors.append(err)

    if (not partial or "card_code" in payload) and str(payload.get("card_code", "") or "").strip():
        err = validate_value("code", payload.get("card_code", ""), "ID / Code", required=False, key="card_code")
        if err:
            errors.append(err)

    if not partial or "fields" in payload:
        fields_dict = payload.get("fields") or {}
        if isinstance(fields_dict, dict):
            seen = set()
            all_defs = []
            for f in (project.get("fields") or []) + (project.get("back_fields") or []):
                k = f.get("key")
                if k and k not in seen:
                    seen.add(k)
                    all_defs.append(f)

            for f in all_defs:
                k = f.get("key")
                lbl = f.get("label") or k
                req = bool(f.get("required")) if enforce_required else False
                val = str(fields_dict.get(k, "") or "")
                rule = classify_field_rule(k, lbl)
                err = validate_value(rule, val, lbl, required=req, key=k)
                if err:
                    errors.append(err)

            errors.extend(validate_cross_fields(project, fields_dict))

    return errors
