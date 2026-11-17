"""LLMEngine — the AI service class from the LIRES class diagram (Report §4.3).

Primary engine: a local Llama 3 model served by Ollama (structured JSON output via `format`).
Fallback engine: a deterministic heuristic analyser, used when Ollama is unreachable so the
system keeps working in demos/tests (configurable with LLM_FALLBACK).

All LLM output is validated and normalised before it is stored (Report §5.1.2), and the final
suitability score is always recomputed by the backend from rubric weights (Report §5.2.4).
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
import time
from dataclasses import dataclass

import requests

from .skills_catalog import canonicalize, find_skills, implied_hits, keyword_hits

log = logging.getLogger("lires.llm")

EDU_LEVELS = ["none", "diploma", "bachelor", "master", "phd"]
EDU_SCORE = {"none": 30, "diploma": 55, "bachelor": 75, "master": 90, "phd": 100}
MAX_CHARS = 12000

# --------------------------------------------------------------------------------------
# JSON schemas handed to Ollama's structured-output `format` parameter
# --------------------------------------------------------------------------------------
PROFILE_SCHEMA = {
    "type": "object",
    "properties": {
        "name": {"type": "string"},
        "location": {"type": "string"},
        "current_title": {"type": "string"},
        "years_experience": {"type": "number"},
        "highest_education_level": {"type": "string", "enum": EDU_LEVELS},
        "education": {"type": "array", "items": {"type": "object", "properties": {
            "degree": {"type": "string"}, "field": {"type": "string"},
            "institution": {"type": "string"}, "year": {"type": "string"}}}},
        "experience": {"type": "array", "items": {"type": "object", "properties": {
            "title": {"type": "string"}, "company": {"type": "string"}, "period": {"type": "string"},
            "years": {"type": "number"}, "highlights": {"type": "array", "items": {"type": "string"}}}}},
        "skills": {"type": "array", "items": {"type": "object", "properties": {
            "name": {"type": "string"}, "proficiency": {"type": "number"}, "years": {"type": "number"}},
            "required": ["name", "proficiency"]}},
        "certifications": {"type": "array", "items": {"type": "string"}},
        "languages": {"type": "array", "items": {"type": "string"}},
        "expected_salary_bhd": {"type": "number"},  # 0 = not stated (union types are not portable across Ollama versions)
        "summary": {"type": "string"},
    },
    "required": ["name", "current_title", "years_experience", "highest_education_level", "skills", "summary"],
}

EVAL_SCHEMA = {
    "type": "object",
    "properties": {
        "criteria": {"type": "array", "items": {"type": "object", "properties": {
            "name": {"type": "string"}, "score": {"type": "number"}, "evidence": {"type": "string"},
            "matched": {"type": "array", "items": {"type": "string"}},
            "missing": {"type": "array", "items": {"type": "string"}}},
            "required": ["name", "score", "evidence"]}},
        "strengths": {"type": "array", "items": {"type": "object", "properties": {
            "title": {"type": "string"}, "detail": {"type": "string"}}}},
        "gaps": {"type": "array", "items": {"type": "object", "properties": {
            "skill": {"type": "string"}, "impact": {"type": "string", "enum": ["low", "medium", "high"]},
            "detail": {"type": "string"}}}},
        "summary": {"type": "string"},
        "interview_questions": {"type": "array", "items": {"type": "object", "properties": {
            "topic": {"type": "string"}, "question": {"type": "string"}}}},
    },
    "required": ["criteria", "strengths", "gaps", "summary"],
}

SYSTEM_PROMPT = (
    "You are LIRES, an impartial recruitment evaluation assistant. You analyse resumes semantically "
    "(meaning, not just keywords) and return ONLY valid JSON matching the requested schema. "
    "Never infer or use protected attributes (gender, age, nationality, religion, marital status, ethnicity). "
    "Base every judgement on evidence written in the resume. Your output is advisory; humans make hiring decisions."
)


# --------------------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------------------
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE_RE = re.compile(r"(\+?\d[\d\s().-]{7,}\d)")
CITIES = ["Manama", "Riffa", "Muharraq", "Isa Town", "Hamad Town", "Sitra", "Juffair", "Seef", "Al Hidd",
          "Budaiya", "Saar", "Zallaq", "Dubai", "Abu Dhabi", "Riyadh", "Jeddah", "Dammam", "Al Khobar",
          "Doha", "Kuwait City", "Muscat", "Cairo", "Amman", "London"]


def redact(text: str) -> str:
    """Data minimisation (Report §5.2.8): strip direct identifiers before text leaves the backend."""
    text = EMAIL_RE.sub("[email]", text)
    return PHONE_RE.sub(lambda m: "[phone]" if sum(c.isdigit() for c in m.group()) >= 8 else m.group(), text)


def extract_contacts(text: str) -> dict:
    email = EMAIL_RE.search(text)
    phone = None
    for m in PHONE_RE.finditer(text):
        if sum(c.isdigit() for c in m.group()) >= 8 and not re.fullmatch(r"\d{4}\s*[-–]\s*\d{4}", m.group().strip()):
            phone = re.sub(r"\s+", " ", m.group()).strip()
            break
    return {"email": email.group().rstrip(".") if email else None, "phone": phone}


def clamp(v, lo=0.0, hi=100.0):
    try:
        return max(lo, min(hi, float(v)))
    except (TypeError, ValueError):
        return lo


def criterion_kind(c: dict) -> str:
    if c.get("type"):
        return c["type"]
    n = (c.get("name") or "").lower()
    if "experience" in n or "seniority" in n or "tenure" in n:
        return "experience"
    if "education" in n or "degree" in n or "qualification" in n or "certif" in n:
        return "education"
    if any(k in n for k in ("soft", "communication", "leadership", "team", "culture")):
        return "soft"
    return "skills"


def tier_for(score: float | None) -> str:
    if score is None:
        return "—"
    for cut, label in ((90, "A+"), (85, "A"), (80, "B+"), (75, "B"), (65, "C"), (50, "D")):
        if score >= cut:
            return label
    return "E"


def recommendation_for(score: float, threshold: float) -> dict:
    if score >= max(85, threshold):
        return {"verdict": "Strong Hire", "action": "Fast-track to technical interview", "level": "strong"}
    if score >= threshold:
        return {"verdict": "Recommended", "action": "Proceed to interview round", "level": "recommended"}
    if score >= 60:
        return {"verdict": "Consider", "action": "Hold in talent pool / manual review", "level": "consider"}
    return {"verdict": "Not Recommended", "action": "Does not meet core requirements for this role",
            "level": "decline"}


# --------------------------------------------------------------------------------------
# Ollama client
# --------------------------------------------------------------------------------------
class LLMUnavailable(Exception):
    pass


class OllamaClient:
    def __init__(self, url: str, model: str, timeout: int = 180, temperature: float = 0.2):
        self.url, self.model, self.timeout, self.temperature = url, model, timeout, temperature

    def status(self) -> dict:
        try:
            r = requests.get(f"{self.url}/api/tags", timeout=3)
            r.raise_for_status()
            models = [m.get("name") for m in r.json().get("models", [])]
            base = self.model.split(":")[0]
            present = any(m == self.model or m.split(":")[0] == base for m in models)
            return {"reachable": True, "model": self.model, "model_available": present, "models": models}
        except Exception as exc:  # noqa: BLE001
            return {"reachable": False, "model": self.model, "model_available": False, "models": [],
                    "error": exc.__class__.__name__}

    def chat_json(self, user_prompt: str, schema: dict) -> tuple[dict, dict]:
        """Returns (parsed_json, usage). Usage is returned per call — the client is shared by worker threads."""
        payload = {
            "model": self.model, "stream": False, "format": schema,
            "messages": [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user_prompt}],
            "options": {"temperature": self.temperature, "num_ctx": 8192},
        }
        try:
            r = requests.post(f"{self.url}/api/chat", json=payload, timeout=self.timeout)
            if r.status_code == 400:  # older Ollama without JSON-schema support → plain JSON mode
                payload["format"] = "json"
                r = requests.post(f"{self.url}/api/chat", json=payload, timeout=self.timeout)
            r.raise_for_status()
        except requests.RequestException as exc:
            raise LLMUnavailable(str(exc)) from exc
        body = r.json()
        usage = {"prompt_tokens": body.get("prompt_eval_count"), "output_tokens": body.get("eval_count")}
        content = body.get("message", {}).get("content", "")
        try:
            return json.loads(content), usage
        except json.JSONDecodeError:
            m = re.search(r"\{.*\}", content, re.S)
            if m:
                return json.loads(m.group()), usage
            raise ValueError("LLM returned non-JSON output")


# --------------------------------------------------------------------------------------
# Heuristic engine (deterministic fallback)
# --------------------------------------------------------------------------------------
class HeuristicEngine:
    name = "LIRES Heuristic Engine v1"

    # ---- resume parsing ----
    def parse_resume(self, text: str) -> dict:
        lines = [l.strip() for l in text.splitlines() if l.strip()]
        contacts = extract_contacts(text)
        skills_found = find_skills(text)
        years = self._years(text)
        edu_level, edu_lines = self._education(text)
        return {
            "name": self._name(lines),
            "location": self._location(text),
            "current_title": self._title(lines),
            "years_experience": years,
            "highest_education_level": edu_level,
            "education": [{"degree": l, "field": "", "institution": "", "year": ""} for l in edu_lines[:3]],
            "experience": self._experience(lines),
            "skills": [
                {"name": s, "proficiency": round(min(95, 48 + 11 * n + min(years, 10) * 1.5), 0),
                 "years": None}
                for s, n in sorted(skills_found.items(), key=lambda kv: -kv[1])
            ],
            "certifications": [l for l in lines if re.search(r"certif|certified|AWS Certified|PMP", l, re.I)][:5],
            "languages": [l for l in ("Arabic", "English", "French", "Hindi", "Urdu") if re.search(l, text, re.I)],
            "expected_salary_bhd": self._salary(text),
            "summary": self._summary(lines),
            **contacts,
        }

    @staticmethod
    def _name(lines):
        for l in lines[:6]:
            clean = re.sub(r"^(name|candidate)\s*[:\-]\s*", "", l, flags=re.I)
            words = clean.split()
            if 2 <= len(words) <= 5 and all(re.fullmatch(r"[A-Za-z][A-Za-z'.\-]*", w) for w in words) \
                    and not re.search(r"resume|curriculum|vitae|profile|engineer|developer", clean, re.I):
                return clean.title() if clean.isupper() else clean
        return "Unknown Candidate"

    @staticmethod
    def _title(lines):
        pat = re.compile(r"(engineer|developer|architect|manager|analyst|designer|specialist|scientist|"
                         r"consultant|lead|officer|administrator|recruiter|accountant|intern|partner|coordinator|generalist|"
                         r"programmer|technician|head|director|scientist)", re.I)
        for l in lines[1:12]:
            if pat.search(l) and len(l) < 90 and "@" not in l:
                return re.sub(r"^(title|position|role)\s*[:\-]\s*", "", l, flags=re.I).strip(" |•-")
        return ""

    @staticmethod
    def _location(text):
        m = re.search(r"(?:location|address|based in)\s*[:\-]?\s*([^\n|•]{3,60})", text, re.I)
        if m:
            return m.group(1).strip(" ,.")
        for c in CITIES:
            if re.search(r"\b" + re.escape(c) + r"\b", text):
                return c + (", Bahrain" if c in CITIES[:12] else "")
        return "Bahrain" if re.search(r"\bBahrain\b", text) else ""

    @staticmethod
    def _years(text):
        explicit = [float(m.group(1)) for m in re.finditer(r"(\d{1,2}(?:\.\d)?)\+?\s*(?:years|yrs)", text, re.I)]
        explicit = [y for y in explicit if y <= 40]
        if explicit:
            return max(explicit)
        spans, now = [], time.gmtime().tm_year
        for m in re.finditer(r"((?:19|20)\d{2})\s*[-–—to]+\s*((?:19|20)\d{2}|present|current|now)", text, re.I):
            start = int(m.group(1))
            end = now if not m.group(2)[:1].isdigit() else int(m.group(2))
            if start <= end:
                spans.append((start, end))
        if not spans:
            return 0.0
        spans.sort()
        total, (cs, ce) = 0, spans[0]
        for s, e in spans[1:]:
            if s <= ce:
                ce = max(ce, e)
            else:
                total += ce - cs
                cs, ce = s, e
        total += ce - cs
        return float(min(total, 40))

    @staticmethod
    def _education(text):
        level = "none"
        lines = []
        rules = [("phd", r"\b(ph\.?d|doctorate|doctor of philosophy)\b"),
                 ("master", r"\b(master|m\.?sc|msc|m\.?s\.|mba|m\.?eng)\b"),
                 ("bachelor", r"\b(bachelor|b\.?sc|bsc|b\.?s\.|b\.?a\.|b\.?eng|beng|undergraduate degree)\b"),
                 ("diploma", r"\b(diploma|associate degree|hnd)\b")]
        for lvl, pat in rules:
            for l in text.splitlines():
                if re.search(pat, l, re.I):
                    lines.append(l.strip())
                    if EDU_LEVELS.index(lvl) > EDU_LEVELS.index(level):
                        level = lvl
        return level, list(dict.fromkeys(lines))

    @staticmethod
    def _salary(text):
        m = re.search(r"(?:expected|desired|target)\s+(?:monthly\s+)?(?:salary|compensation)[^\d]{0,25}([\d,]{3,7})",
                      text, re.I)
        if not m:
            m = re.search(r"([\d,]{3,7})\s*(?:BHD|BD)\b", text)
        if m:
            val = float(m.group(1).replace(",", ""))
            if val > 20000:  # annual figure → monthly
                val = val / 12
            return round(val, 0) if 150 <= val <= 20000 else None
        return None

    @staticmethod
    def _experience(lines):
        out = []
        for i, l in enumerate(lines):
            m = re.search(r"((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2}|present|current)", l, re.I)
            if m:
                head = re.sub(r"\(?\s*((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2}|present|current)\s*\)?", "",
                              l, flags=re.I).strip(" |,-–")
                title, _, company = head.partition(" at ")
                if not company and "@" in head:
                    title, _, company = head.partition("@")
                if not company and " - " in head:
                    title, _, company = head.partition(" - ")
                highlights = [x.lstrip("•-* ") for x in lines[i + 1:i + 4] if x[:1] in "•-*"]
                out.append({"title": title.strip() or head, "company": company.strip(), "period": m.group(0),
                            "years": None, "highlights": highlights})
        return out[:6]

    @staticmethod
    def _summary(lines):
        for i, l in enumerate(lines):
            if re.match(r"(professional\s+)?(summary|profile|objective|about)\b", l, re.I):
                body = " ".join(lines[i + 1:i + 4])
                return body[:500]
        long = [l for l in lines if len(l) > 80]
        return (long[0] if long else " ".join(lines[1:4]))[:500]

    # ---- evaluation ----
    def evaluate(self, profile: dict, text: str, job: dict) -> dict:
        crit_out = []
        years = float(profile.get("years_experience") or 0)
        edu = profile.get("highest_education_level") or "none"
        min_exp = float(job.get("min_experience") or 0)
        req_edu = job.get("education_level") or "bachelor"
        seed = int(hashlib.sha1(text[:2000].encode()).hexdigest(), 16)

        for idx, c in enumerate(job.get("criteria") or []):
            kws = c.get("keywords") or []
            kind = criterion_kind(c)
            direct = keyword_hits(text, kws)
            implied = implied_hits(text, kws, direct)
            matched = direct + implied
            missing = [k for k in kws if k not in matched]
            coverage = (len(direct) + 0.7 * len(implied)) / len(kws) if kws else 0.5
            depth = sum(find_skills(text).get(canonicalize(k), 0) for k in matched)
            jitter = ((seed >> (idx * 3)) % 7) - 3  # ±3 deterministic spread for realism

            if kind == "experience":
                ratio = years / min_exp if min_exp else min(1.0, years / 5)
                score = 30 + 60 * min(ratio, 1.25) / 1.25 + (8 * coverage if kws else 5)
                evidence = f"{years:g} years of relevant experience against a {min_exp:g}-year requirement."
            elif kind == "education":
                gap = EDU_LEVELS.index(edu) - EDU_LEVELS.index(req_edu) if req_edu in EDU_LEVELS else 0
                score = EDU_SCORE.get(edu, 30) + (8 if gap >= 0 else -10) + 10 * coverage
                evidence = f"Highest qualification detected: {edu}; role requires {req_edu}."
            else:
                score = 32 + 58 * coverage + min(10, 1.5 * max(0, depth - len(matched)))
                evidence = (f"Demonstrates {', '.join(direct[:5])}." if direct
                            else "No direct evidence of the required competencies was found.")
                if implied:
                    evidence += f" Working knowledge of {', '.join(implied[:3])} is implied by related experience."
                if missing:
                    evidence += f" Not evidenced: {', '.join(missing[:4])}."
            crit_out.append({"name": c.get("name"), "score": round(clamp(score + jitter), 1),
                             "evidence": evidence, "matched": matched, "missing": missing})

        strengths, gaps = [], []
        for c in sorted(crit_out, key=lambda x: -x["score"]):
            if c["score"] >= 78 and len(strengths) < 3:
                strengths.append({"title": c["name"],
                                  "detail": c["evidence"].split(" Not evidenced")[0]})
        weights = {c.get("name"): float(c.get("weight") or 0) for c in job.get("criteria") or []}
        for c in sorted(crit_out, key=lambda x: x["score"]):
            for m in c["missing"][:2]:
                w = weights.get(c["name"], 10)
                impact = "high" if (w >= 20 and c["score"] < 60) else "medium" if c["score"] < 75 else "low"
                gaps.append({"skill": m, "impact": impact,
                             "detail": f"Required under '{c['name']}' (weight {w:g}%) but not evidenced in the resume."})
        gaps = gaps[:5]
        if years < min_exp:
            gaps.insert(0, {"skill": "Experience depth", "impact": "high" if min_exp - years > 2 else "medium",
                            "detail": f"{years:g} years versus the {min_exp:g}-year minimum."})

        name = profile.get("name") or "The candidate"
        top = ", ".join(s["title"] for s in strengths[:2]) or "a partial set of the role requirements"
        summary = (f"{name} brings {years:g} years of experience"
                   f"{' as ' + profile['current_title'] if profile.get('current_title') else ''} "
                   f"with {edu if edu != 'none' else 'unspecified'}-level education. "
                   f"The strongest alignment with '{job.get('title')}' is in {top}. ")
        if gaps:
            summary += f"Main gaps to validate: {', '.join(g['skill'] for g in gaps[:3])}."
        questions = [{"topic": g["skill"],
                      "question": f"Describe a recent project where you applied {g['skill']}. "
                                  f"What was your role and what trade-offs did you make?"} for g in gaps[:3]]
        if strengths:
            questions.append({"topic": strengths[0]["title"],
                              "question": f"Walk us through your most complex work in {strengths[0]['title']} "
                                          f"and how you measured its impact."})
        return {"criteria": crit_out, "strengths": strengths, "gaps": gaps, "summary": summary,
                "interview_questions": questions}


# --------------------------------------------------------------------------------------
# Facade used by the pipeline
# --------------------------------------------------------------------------------------
@dataclass
class EngineResult:
    data: dict
    engine: str
    usage: dict


class LLMEngine:
    def __init__(self, cfg):
        self.ollama = OllamaClient(cfg["OLLAMA_URL"], cfg["OLLAMA_MODEL"], cfg["OLLAMA_TIMEOUT"],
                                   cfg["LLM_TEMPERATURE"])
        self.fallback_enabled = cfg["LLM_FALLBACK"]
        self.heuristic = HeuristicEngine()
        self._down_until = 0.0  # circuit breaker so a dead Ollama doesn't slow every request

    @property
    def model_label(self):
        return f"Ollama · {self.ollama.model}"

    def status(self) -> dict:
        s = self.ollama.status()
        s["fallback_enabled"] = self.fallback_enabled
        s["active_engine"] = self.model_label if s["reachable"] and s["model_available"] else (
            self.heuristic.name if self.fallback_enabled else "unavailable")
        return s

    def _call(self, prompt: str, schema: dict) -> tuple[dict, dict]:
        if time.time() < self._down_until:
            raise LLMUnavailable("circuit open")
        try:
            return self.ollama.chat_json(prompt, schema)
        except LLMUnavailable:
            self._down_until = time.time() + 30
            raise

    # ---- FR-02 semantic resume parsing ----
    def parse_resume(self, text: str) -> EngineResult:
        contacts = extract_contacts(text)
        heur = self.heuristic.parse_resume(text)
        prompt = (
            "Extract a structured candidate profile from the resume below. Rules: skills must be concrete "
            "competencies inferred semantically (e.g. 'led migration to AWS' implies AWS, Leadership, "
            "System Architecture); proficiency is 0-100 based on depth of evidence; years_experience is total "
            "professional years; expected_salary_bhd is the monthly expected salary in Bahraini Dinar if stated, "
            "else 0.\n\nRESUME:\n" + redact(text)[:MAX_CHARS]
        )
        try:
            raw, usage = self._call(prompt, PROFILE_SCHEMA)
            profile = self._validate_profile(raw, heur)
            return EngineResult({**profile, **contacts}, self.model_label, usage)
        except Exception as exc:  # noqa: BLE001
            if not self.fallback_enabled:
                raise
            log.info("parse_resume fallback to heuristic: %s", exc)
            return EngineResult(heur, self.heuristic.name, {})

    # ---- FR-04 semantic suitability evaluation ----
    def evaluate(self, profile: dict, text: str, job: dict) -> EngineResult:
        heur = self.heuristic.evaluate(profile, text, job)
        rubric = "\n".join(
            f"- {c['name']} (weight {c.get('weight', 0)}%): {c.get('description', '')} "
            f"Key signals: {', '.join(c.get('keywords') or [])}"
            for c in job.get("criteria") or []
        )
        prompt = (
            f"JOB: {job.get('title')} ({job.get('department') or ''})\n"
            f"Minimum experience: {job.get('min_experience') or 0} years. Required education: "
            f"{job.get('education_level')}.\nRequirements: {job.get('requirements') or ''}\n\n"
            f"RUBRIC (score EVERY criterion 0-100, by its exact name):\n{rubric}\n\n"
            f"CANDIDATE PROFILE (parsed): {json.dumps({k: profile.get(k) for k in ('current_title', 'years_experience', 'highest_education_level', 'skills', 'certifications')})}\n\n"
            "Evaluate semantically: credit equivalent or transferable experience, not only exact keywords. "
            "For each criterion give evidence quoted or paraphrased from the resume, matched signals and missing "
            "signals. List up to 3 strengths, up to 5 skill gaps with impact, a 3-4 sentence executive summary "
            "and 3 probing interview questions targeting the gaps.\n\nRESUME:\n" + redact(text)[:MAX_CHARS]
        )
        try:
            raw, usage = self._call(prompt, EVAL_SCHEMA)
            return EngineResult(self._validate_eval(raw, heur, job), self.model_label, usage)
        except Exception as exc:  # noqa: BLE001
            if not self.fallback_enabled:
                raise
            log.info("evaluate fallback to heuristic: %s", exc)
            return EngineResult(heur, self.heuristic.name, {})

    # ---- Class-diagram method: computeCostToAbilityRatio() ----
    @staticmethod
    def compute_cost_to_ability_ratio(expected_salary: float | None, suitability: float | None) -> float | None:
        """Cost-to-Ability Ratio = Expected Salary (BHD) ÷ Weighted Suitability Score (0–100). Lower is better."""
        if not expected_salary or not suitability or suitability <= 0:
            return None
        return round(float(expected_salary) / float(suitability), 2)

    # ---- validation of LLM output ----
    @staticmethod
    def _validate_profile(raw: dict, heur: dict) -> dict:
        if not isinstance(raw, dict):
            raise ValueError("profile is not an object")
        out = dict(heur)
        for key in ("name", "location", "current_title", "summary"):
            v = raw.get(key)
            if isinstance(v, str) and v.strip() and v.strip().lower() not in {"unknown", "n/a", "[email]"}:
                out[key] = v.strip()[:500]
        try:
            y = float(raw.get("years_experience"))
            if 0 <= y <= 50:
                out["years_experience"] = round(y, 1)
        except (TypeError, ValueError):
            pass
        if raw.get("highest_education_level") in EDU_LEVELS:
            out["highest_education_level"] = raw["highest_education_level"]
        for key in ("education", "experience", "certifications", "languages"):
            if isinstance(raw.get(key), list) and raw[key]:
                out[key] = raw[key][:10]
        skills = {}
        for s in raw.get("skills") or []:
            if isinstance(s, dict) and s.get("name"):
                nm = canonicalize(str(s["name"]))
                skills[nm] = {"name": nm, "proficiency": round(clamp(s.get("proficiency", 60)), 0),
                              "years": s.get("years") if isinstance(s.get("years"), (int, float)) else None}
        for s in heur.get("skills", []):  # keep keyword-detected skills the model may have skipped
            skills.setdefault(s["name"], s)
        out["skills"] = list(skills.values())[:40]
        sal = raw.get("expected_salary_bhd")
        if isinstance(sal, (int, float)) and 150 <= sal <= 20000:
            out["expected_salary_bhd"] = float(sal)
        return out

    @staticmethod
    def _validate_eval(raw: dict, heur: dict, job: dict) -> dict:
        if not isinstance(raw, dict) or not isinstance(raw.get("criteria"), list):
            raise ValueError("evaluation missing criteria")
        by_name = {str(c.get("name", "")).strip().lower(): c for c in raw["criteria"] if isinstance(c, dict)}
        heur_by = {c["name"]: c for c in heur["criteria"]}
        criteria = []
        for rc in job.get("criteria") or []:
            got = by_name.get(rc["name"].strip().lower())
            if got is None:  # model skipped a rubric line → heuristic value keeps rubric complete
                criteria.append({**heur_by[rc["name"]], "source": "heuristic"})
                continue
            criteria.append({
                "name": rc["name"], "score": round(clamp(got.get("score")), 1),
                "evidence": str(got.get("evidence") or "")[:600],
                "matched": [str(x) for x in (got.get("matched") or [])][:10],
                "missing": [str(x) for x in (got.get("missing") or [])][:10],
                "source": "llm",
            })
        gaps = [g for g in raw.get("gaps") or [] if isinstance(g, dict) and g.get("skill")]
        for g in gaps:
            g["impact"] = g.get("impact") if g.get("impact") in ("low", "medium", "high") else "medium"
        return {
            "criteria": criteria,
            "strengths": [s for s in raw.get("strengths") or [] if isinstance(s, dict) and s.get("title")][:3]
            or heur["strengths"],
            "gaps": gaps[:5] or heur["gaps"],
            "summary": str(raw.get("summary") or heur["summary"])[:1500],
            "interview_questions": [q for q in raw.get("interview_questions") or []
                                    if isinstance(q, dict) and q.get("question")][:4] or heur["interview_questions"],
        }
