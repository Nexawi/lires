"""Demo data + CLI commands.

    flask --app wsgi seed            # users, 3 job postings, ~26 synthetic resumes evaluated end-to-end
    flask --app wsgi create-admin    # interactive admin creation
    flask --app wsgi make-samples    # writes sample PDF/DOCX resumes to ../samples for upload testing

All candidates are fictional; resumes are synthetic (Report §1.6: artificial data for testing).
"""
from __future__ import annotations

import random
from datetime import timedelta
from pathlib import Path

import click

from .extensions import db
from .models import Application, Candidate, Company, Interview, JobPosting, User, utcnow

PASSWORD = "Lires@2026"

COMPANIES = [
    dict(key="gt", name="Gulf Tech Solutions", industry="Information Technology", location="Manama, Bahrain",
         size="201-500", website="https://gulftech.example.bh", status="approved",
         description="Software and AI products for GCC enterprises."),
    dict(key="fs", name="Bahrain FinServe", industry="Financial Services", location="Seef, Bahrain",
         size="51-200", website="https://finserve.example.bh", status="approved",
         description="Digital payments and analytics for regional banks."),
    dict(key="ps", name="Pending Startup W.L.L.", industry="E-commerce", location="Muharraq, Bahrain",
         size="1-10", status="pending", description="Early-stage marketplace awaiting platform approval."),
]

# (name, email, role, title, department, company key | None)
USERS = [
    ("System Administrator", "admin@lires.bh", "admin", "Platform Administrator", "IT", None),
    ("Dr. Noura Al-Doseri", "manager@lires.bh", "manager", "Head of Talent Acquisition", "Human Resources", "gt"),
    ("Reem Al-Khalifa", "recruiter@lires.bh", "recruiter", "HR Recruiter", "Human Resources", "gt"),
    ("Hussain Al-Aali", "h.aali@lires.bh", "recruiter", "Technical Recruiter", "Human Resources", "gt"),
    ("Maryam Al-Qassab", "manager@finserve.bh", "manager", "HR Manager", "Human Resources", "fs"),
    ("Yaqoob Al-Shaikh", "owner@pendingstartup.bh", "manager", "Founder", "Management", "ps"),
]

# Registered candidate accounts: (name, email, phone, title, years, edu, salary, skills-lines, applies-to codes)
CANDIDATE_ACCOUNTS = [
    ("Yousef Al-Mansoori", "candidate@lires.bh", "+973 3300 1122", "Full Stack Developer", 6,
     "B.Sc. Computer Science, University of Bahrain", 1300,
     ["React, TypeScript and JavaScript single-page apps", "Python Flask REST API design; SQLAlchemy ORM",
      "PostgreSQL and SQL data modelling; Power BI dashboards", "Docker, AWS, CI/CD; led a team of 3"],
     ["CSC-2026-ENG", "BIA-2026-002", "FIN-2026-DA1"]),
    ("Fatima Ali", "candidate2@lires.bh", "+973 3300 3344", "Data Analyst", 3,
     "B.Sc. Information Systems, AUBH", 900,
     ["SQL and PostgreSQL queries", "Python and Pandas analysis", "Power BI and Tableau dashboards",
      "Stakeholder communication"], []),
]

FINSERVE_JOB = dict(code="FIN-2026-DA1", title="Data Analyst", department="Analytics", location="Seef, Bahrain",
                    description="Analyse payments data and build dashboards for bank partners.",
                    requirements="2+ years analytics; SQL; Python/Pandas; Power BI or Tableau.",
                    min_experience=2, education_level="bachelor", salary_min=750, salary_max=1100, threshold=70)

JOBS = [
    dict(code="CSC-2026-ENG", title="Senior Full Stack Engineer", department="Engineering",
         description="Build and scale the LIRES-style AI recruitment products: React 18 front-ends, Python REST APIs, "
                     "PostgreSQL data models and LLM integrations deployed with Docker on AWS.",
         requirements="5+ years full-stack experience; React 18 & TypeScript; Python (Flask/Django/FastAPI); "
                      "PostgreSQL; REST API design; Docker & AWS; exposure to LLM APIs is a strong plus.",
         min_experience=5, education_level="bachelor", salary_min=1200, salary_max=1700, threshold=75,
         criteria=[
             {"name": "Frontend Architecture & React 18", "weight": 25, "type": "skills",
              "keywords": ["React", "TypeScript", "JavaScript", "HTML/CSS"],
              "description": "Component architecture, state management, modern React."},
             {"name": "Backend Engineering (Python)", "weight": 25, "type": "skills",
              "keywords": ["Python", "Flask", "Django", "FastAPI", "REST API Design"],
              "description": "Python services, REST API design, authentication."},
             {"name": "Database & Storage", "weight": 15, "type": "skills",
              "keywords": ["PostgreSQL", "SQL", "Redis", "SQLAlchemy/ORM"],
              "description": "Relational modelling, JSON fields, query performance."},
             {"name": "AI & LLM Integration", "weight": 15, "type": "skills",
              "keywords": ["LLM Integration", "NLP", "Machine Learning"],
              "description": "OpenAI / Llama integration, prompt design, structured outputs."},
             {"name": "Cloud Native & DevOps", "weight": 10, "type": "skills",
              "keywords": ["Docker", "AWS", "CI/CD", "Kubernetes"],
              "description": "Containers, cloud deployment, pipelines."},
             {"name": "Relevant Experience & Leadership", "weight": 10, "type": "experience",
              "keywords": ["Leadership", "System Architecture"],
              "description": "Seniority, mentoring and architectural ownership."},
         ]),
    dict(code="BIA-2026-002", title="Data Analyst (Business Intelligence)", department="Business Intelligence",
         description="Turn recruitment and operations data into dashboards and insight for leadership.",
         requirements="3+ years analytics; SQL; Python with Pandas; Power BI or Tableau; stakeholder communication.",
         min_experience=3, education_level="bachelor", salary_min=800, salary_max=1150, threshold=72,
         criteria=[
             {"name": "SQL & Data Modelling", "weight": 30, "type": "skills",
              "keywords": ["SQL", "PostgreSQL", "MySQL"], "description": "Querying and modelling."},
             {"name": "Python Analytics", "weight": 25, "type": "skills",
              "keywords": ["Python", "Pandas/NumPy", "Machine Learning"], "description": "Analysis in Python."},
             {"name": "BI & Visualisation", "weight": 20, "type": "skills",
              "keywords": ["Data Analysis"], "description": "Power BI / Tableau / Excel dashboards."},
             {"name": "Relevant Experience", "weight": 15, "type": "experience", "keywords": [],
              "description": "Years in analytics roles."},
             {"name": "Communication & Stakeholders", "weight": 10, "type": "soft",
              "keywords": ["Communication", "Agile/Scrum"], "description": "Presenting insight."},
         ]),
    dict(code="HRM-2026-003", title="Talent Acquisition Specialist", department="Human Resources",
         description="Own end-to-end hiring for technology roles using data-driven, bias-aware practices.",
         requirements="2+ years recruitment; ATS usage; interviewing; HR analytics; Arabic & English.",
         min_experience=2, education_level="bachelor", salary_min=650, salary_max=950, threshold=70,
         criteria=[
             {"name": "Recruitment Operations", "weight": 35, "type": "skills",
              "keywords": ["Recruitment", "HR Analytics"], "description": "Sourcing, ATS, interviewing."},
             {"name": "Relevant Experience", "weight": 25, "type": "experience", "keywords": [],
              "description": "Years in talent acquisition."},
             {"name": "Communication & Languages", "weight": 25, "type": "soft",
              "keywords": ["Communication", "Arabic", "English"], "description": "Candidate experience."},
             {"name": "Education", "weight": 15, "type": "education", "keywords": [],
              "description": "HR / business degree, CIPD/SHRM a plus."},
         ]),
]

# name, title, years, education, salary, location, [(title, company, start, end, [highlights])], jobs, status
C = [
    ("Tariq Mansoor", "Senior Platform Engineer", 8, "B.Sc. Software Engineering, University of Bahrain", 1350,
     "Manama", [("Senior Platform Engineer", "Batelco Fintech", 2021, "Present",
                 ["Led migration of a banking portal to React 18 and TypeScript micro-frontends, cutting latency 42%",
                  "Built Python FastAPI and Flask REST API services on PostgreSQL with Redis caching",
                  "Integrated OpenAI GPT-4o and Llama 3 via Ollama for RAG document search (LLM, NLP)",
                  "Docker, AWS ECS, GitHub Actions CI/CD; mentored 5 engineers (leadership)"]),
                ("Full Stack Developer", "Gulf Air Systems", 2018, 2021,
                 ["Django and React dashboards; SQL reporting; system architecture reviews"])],
     ["CSC-2026-ENG"], "interview"),
    ("Layla Al-Hashimi", "Senior Full Stack Architect", 7, "M.Sc. Computer Science, Bahrain Polytechnic", 1480,
     "Muharraq", [("Full Stack Architect", "Beyon Innovations", 2020, "Present",
                   ["System architecture for Next.js / React and Django REST platforms",
                    "PostgreSQL 15 JSON schemas, SQLAlchemy ORM, Supabase row level security",
                    "Docker and AWS deployment; agile scrum; team lead for 4 developers",
                    "Prototype LLM integration with OpenAI API"]),
                  ("Software Engineer", "NBB Digital", 2018, 2020, ["Python Flask APIs, JavaScript, HTML/CSS"])],
     ["CSC-2026-ENG"], "shortlisted"),
    ("Zaid Al-Kawari", "Full Stack Cloud Engineer", 6, "B.Sc. Computer Engineering, University of Bahrain", 1400,
     "Riffa", [("Cloud Engineer", "CloudDev BH", 2020, "Present",
                ["Node.js and React applications on AWS Lambda, S3, RDS", "Docker, Kubernetes, CI/CD pipelines",
                 "Python scripts and REST API integration; PostgreSQL"]),
               ("Developer", "Tamkeen", 2019, 2020, ["JavaScript, HTML/CSS, Git"])],
     ["CSC-2026-ENG"], "evaluated"),
    ("Fatima Al-Sadeq", "Senior Frontend / TypeScript Specialist", 6, "B.Sc. Information Systems, AUBH", 1200,
     "Isa Town", [("Senior Frontend Engineer", "TechMail ME", 2019, "Present",
                   ["React 18, TypeScript, Redux, Tailwind CSS design systems", "Jest unit testing (TDD)",
                    "REST API consumption; Git; agile"])], ["CSC-2026-ENG"], "evaluated"),
    ("Omar Khalid", "Backend Developer", 5, "B.Sc. Computer Science, University of Bahrain", 1600,
     "Sitra", [("Backend Developer", "DevWorks", 2020, "Present",
                ["Go and Python services; PostgreSQL and SQL tuning; Redis", "Docker; Linux; REST API design"])],
     ["CSC-2026-ENG"], "evaluated"),
    ("Zainab Al-Mahmood", "Lead Full Stack Developer", 8, "M.Sc. Computer Science, University of Bahrain", 1350,
     "Manama", [("Lead Full Stack Developer", "Bahrain FinTech Bay", 2019, "Present",
                 ["Led a team of 6; system architecture of microservices", "React, TypeScript and Python Django",
                  "PostgreSQL, Redis, SQLAlchemy ORM", "LLM integration with OpenAI and LangChain; NLP with spaCy",
                  "Docker, AWS, CI/CD, Kubernetes"]),
                ("Software Engineer", "Zain Bahrain", 2017, 2019, ["Flask REST APIs, JavaScript"])],
     ["CSC-2026-ENG"], "interview"),
    ("Ahmed Salman", "Principal Platform Engineer", 11, "Ph.D. Computer Science, University of Leeds", 2250,
     "Al Hidd", [("Principal Engineer", "Arab Banking Corp", 2016, "Present",
                  ["Distributed systems and system architecture leadership", "Python, FastAPI, Django, PostgreSQL",
                   "React and TypeScript front-ends", "Machine learning and LLM platforms; NLP",
                   "AWS, Docker, Kubernetes, CI/CD"]),
                 ("Senior Engineer", "Ericsson", 2013, 2016, ["Java and Python; SQL"])],
     ["CSC-2026-ENG"], "evaluated"),
    ("Fahad Al-Amer", "Full Stack & AI Systems Engineer", 6, "B.Sc. Computer Science, University of Bahrain", 1300,
     "Isa Town", [("AI Systems Engineer", "Ebdaa Labs", 2020, "Present",
                   ["LangChain, OpenAI and Ollama LLM integration; prompt engineering", "React 18 and Python Flask",
                    "PostgreSQL with pgvector; Docker"])], ["CSC-2026-ENG", "BIA-2026-002"], "evaluated"),
    ("Khalid Al-Kooheji", "Software Engineer", 4, "B.Sc. Computer Science, AMA University", 1250,
     "Hamad Town", [("Software Engineer", "Infonas", 2021, "Present",
                     ["Java Spring and JavaScript", "MySQL; Git; agile scrum"])], ["CSC-2026-ENG"], "evaluated"),
    ("Fatima Yousif", "Web Developer", 3, "Diploma in IT, Bahrain Polytechnic", 900, "Saar",
     [("Web Developer", "Studio 973", 2022, "Present", ["HTML/CSS, JavaScript, Vue", "PHP and MySQL"])],
     ["CSC-2026-ENG"], "rejected"),
    ("Layla Hasan", "Full Stack Web Developer", 5, "B.Sc. Computer Science, University of Bahrain", 1150,
     "Muharraq", [("Full Stack Developer", "Beyon Innovations", 2020, "Present",
                   ["React and Django specialist; REST API design", "PostgreSQL; Docker; AWS S3",
                    "Python, JavaScript, TypeScript"])], ["CSC-2026-ENG"], "shortlisted"),
    ("Yousif Al-Nasser", "DevOps Engineer", 7, "B.Sc. Computer Engineering, University of Bahrain", 1550,
     "Juffair", [("DevOps Engineer", "Ooredoo", 2018, "Present",
                  ["Kubernetes, Helm, Docker, AWS and Azure", "CI/CD with GitLab CI and Jenkins", "Python, Linux, bash"])],
     ["CSC-2026-ENG"], "hold"),
    ("Mariam Al-Sayed", "Junior Developer", 1, "B.Sc. Computer Science, University of Bahrain", 650, "Budaiya",
     [("Graduate Developer", "Tamkeen Graduate Program", 2025, "Present", ["Python and JavaScript projects; Git"])],
     ["CSC-2026-ENG"], "rejected"),
    ("Hassan Al-Mulla", "Senior Software Engineer", 9, "M.Sc. Software Engineering, RCSI Bahrain", 1700,
     "Seef", [("Senior Software Engineer", "Investcorp Tech", 2017, "Present",
               ["Python, Django, FastAPI; REST API design", "React and TypeScript", "PostgreSQL, Redis",
                "Docker, AWS, CI/CD; system architecture; mentored engineers"])], ["CSC-2026-ENG"], "evaluated"),
    # Data analyst batch
    ("Noor Al-Jishi", "BI Analyst", 4, "B.Sc. Statistics, University of Bahrain", 950, "Manama",
     [("BI Analyst", "Batelco", 2021, "Present", ["SQL and PostgreSQL data models", "Power BI and Tableau dashboards",
                                                 "Python Pandas analysis; stakeholder communication"])],
     ["BIA-2026-002"], "interview"),
    ("Ali Hubail", "Data Analyst", 3, "B.Sc. Information Systems, AUBH", 850, "Riffa",
     [("Data Analyst", "Alba", 2022, "Present", ["SQL, Excel, Power BI", "Python and Pandas; presentation"])],
     ["BIA-2026-002"], "evaluated"),
    ("Sara Al-Binali", "Data Scientist", 5, "M.Sc. Data Science, University of Edinburgh", 1250, "Saar",
     [("Data Scientist", "GFH", 2020, "Present", ["Python, Pandas, NumPy, scikit-learn machine learning",
                                                  "SQL and PostgreSQL; Tableau; communication with executives"])],
     ["BIA-2026-002"], "shortlisted"),
    ("Jassim Fakhro", "Reporting Analyst", 2, "Diploma in Business, Bahrain Polytechnic", 700, "Sitra",
     [("Reporting Analyst", "Nass Group", 2023, "Present", ["Excel reporting and data analysis", "MySQL queries"])],
     ["BIA-2026-002"], "evaluated"),
    ("Dana Matar", "Analytics Engineer", 4, "B.Sc. Computer Science, University of Bahrain", 1000, "Seef",
     [("Analytics Engineer", "Bapco Energies", 2021, "Present", ["SQL, PostgreSQL, dbt", "Python, Pandas",
                                                                  "Power BI; agile; communication"])],
     ["BIA-2026-002"], "evaluated"),
    # HR batch
    ("Huda Al-Arrayed", "Talent Acquisition Partner", 5, "B.A. Human Resource Management, University of Bahrain",
     900, "Manama", [("Talent Acquisition Partner", "KPMG Bahrain", 2020, "Present",
                      ["End-to-end recruitment and sourcing for tech roles", "ATS administration and interviewing",
                       "HR analytics dashboards; Arabic and English communication"])], ["HRM-2026-003"], "interview"),
    ("Mohamed Janahi", "HR Coordinator", 2, "B.Sc. Business Administration, AUBH", 650, "Riffa",
     [("HR Coordinator", "Gulf Hotel", 2023, "Present", ["Onboarding and recruitment support", "English, Arabic"])],
     ["HRM-2026-003"], "evaluated"),
    ("Aisha Buali", "Recruitment Specialist", 3, "B.A. Psychology, Ahlia University", 780, "Muharraq",
     [("Recruitment Specialist", "Tamkeen", 2022, "Present", ["Talent acquisition, interviewing, sourcing",
                                                              "Workforce planning and people analytics",
                                                              "Fluent Arabic and English; presentation skills"])],
     ["HRM-2026-003"], "shortlisted"),
    ("Ebrahim Radhi", "HR Generalist", 6, "MBA, University of Strathclyde", 1050, "Isa Town",
     [("HR Generalist", "Arcapita", 2019, "Present", ["Recruitment, onboarding, HR policies",
                                                       "Communication with stakeholders; English"])],
     ["HRM-2026-003", "BIA-2026-002"], "evaluated"),
]


def resume_text(spec) -> str:
    name, title, years, edu, salary, loc, exp, *_ = spec
    first = name.split()[0].lower()
    last = name.split()[-1].lower().replace("al-", "")
    lines = [name, title, f"{loc}, Bahrain | {first}.{last}@example.bh | +973 3{random.randint(100, 999)} "
                          f"{random.randint(1000, 9999)}", "",
             "PROFESSIONAL SUMMARY",
             f"{title} with {years} years of professional experience delivering production systems in the GCC.",
             "", "EXPERIENCE"]
    for t, comp, s, e, hl in exp:
        lines.append(f"{t} at {comp} ({s} - {e})")
        lines += [f"• {h}" for h in hl]
        lines.append("")
    lines += ["EDUCATION", edu, "", "LANGUAGES", "Arabic (native), English (fluent)", "",
              f"Expected monthly salary: {salary:,} BHD"]
    return "\n".join(lines)


def write_pdf(text: str, path: Path):
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    c = canvas.Canvas(str(path), pagesize=A4)
    y = 800
    for i, line in enumerate(text.splitlines()):
        c.setFont("Helvetica-Bold" if i == 0 or line.isupper() else "Helvetica", 15 if i == 0 else 10)
        for chunk in [line[j:j + 105] for j in range(0, max(1, len(line)), 105)]:
            c.drawString(50, y, chunk)
            y -= 15
            if y < 50:
                c.showPage()
                y = 800
    c.save()


def write_docx(text: str, path: Path):
    import docx
    d = docx.Document()
    for i, line in enumerate(text.splitlines()):
        if i == 0:
            d.add_heading(line, level=1)
        else:
            d.add_paragraph(line)
    d.save(str(path))


def _process(app_row, final_status=None):
    from .services.pipeline import process_application
    process_application(app_row.application_id)
    if final_status:
        app_row.status = final_status
    db.session.commit()


def seed_all(app, reset: bool = False):
    random.seed(2026)
    if reset:
        db.drop_all()
        db.create_all()
    if User.query.count():
        click.echo("Database already seeded (use --reset to rebuild).")
        return
    companies = {}
    for spec in COMPANIES:
        spec = dict(spec)
        key = spec.pop("key")
        c = Company(**spec, approved_at=utcnow() if spec["status"] == "approved" else None)
        db.session.add(c)
        companies[key] = c
    db.session.flush()

    users = {}
    for name, email, role, title, dept, ckey in USERS:
        u = User(name=name, email=email, role=role, title=title, department=dept, email_verified=True,
                 company_id=companies[ckey].company_id if ckey else None)
        u.set_password(PASSWORD)
        db.session.add(u)
        users[email] = u
    db.session.commit()
    gt, fs = companies["gt"], companies["fs"]
    gt_manager, gt_recruiter, fs_manager = users["manager@lires.bh"], users["recruiter@lires.bh"], users["manager@finserve.bh"]

    jobs = {}
    for j in JOBS:
        spec = dict(j)
        criteria = spec.pop("criteria")
        job = JobPosting(**spec, criteria_json=criteria, created_by=gt_manager.user_id, status="open",
                         rubric_locked=spec["code"] == "CSC-2026-ENG", company_id=gt.company_id)
        db.session.add(job)
        jobs[j["code"]] = job
    bi_criteria = next(j["criteria"] for j in JOBS if j["code"] == "BIA-2026-002")
    jobs[FINSERVE_JOB["code"]] = JobPosting(**FINSERVE_JOB, criteria_json=bi_criteria, created_by=fs_manager.user_id,
                                            status="open", company_id=fs.company_id)
    db.session.add(jobs[FINSERVE_JOB["code"]])
    db.session.add(JobPosting(code="PSW-2026-001", title="Operations Associate", department="Operations",
                              description="Help run our marketplace operations.", criteria_json=bi_criteria,
                              created_by=users["owner@pendingstartup.bh"].user_id, status="draft",
                              company_id=companies["ps"].company_id))
    db.session.commit()

    # Seeding uses the deterministic engine so it is fast and reproducible; live uploads use the LLM.
    engine = app.extensions["lires"]["engine"]
    engine._down_until = float("inf")
    prev_fallback, engine.fallback_enabled = engine.fallback_enabled, True
    upload_dir = Path(app.config["UPLOAD_DIR"])
    upload_dir.mkdir(parents=True, exist_ok=True)
    try:
        # company-uploaded CVs (v1 behaviour): Gulf Tech's 3 jobs, and FinServe's own applicants
        for idx, spec in enumerate(C):
            text = resume_text(spec)
            ext = "docx" if idx % 4 == 1 else "pdf"
            fname = f"{spec[0].replace(' ', '_')}_CV_2026.{ext}"
            path = upload_dir / f"seed_{idx:02d}_{fname}"
            (write_docx if ext == "docx" else write_pdf)(text, path)
            cand = None
            for code in spec[7]:
                if cand is None:
                    cand = Candidate(name=spec[0], resume_path=str(path), resume_filename=fname,
                                     company_id=gt.company_id)
                    db.session.add(cand)
                    db.session.flush()
                row = Application(candidate_id=cand.candidate_id, job_id=jobs[code].job_id,
                                  uploaded_by=gt_recruiter.user_id, status="received")
                db.session.add(row)
                db.session.commit()
                _process(row, spec[8] if code == spec[7][0] else "evaluated")
                click.echo(f"  ✓ {spec[0]:<22} → {code}  score={row.suitability_score}")
            if spec[7] and spec[7][0] == "BIA-2026-002":  # the same people also applied at FinServe
                fpath = upload_dir / f"seed_fs_{idx:02d}_{fname}"
                (write_docx if ext == "docx" else write_pdf)(text, fpath)
                fc = Candidate(name=spec[0], resume_path=str(fpath), resume_filename=fname, company_id=fs.company_id)
                db.session.add(fc)
                db.session.flush()
                row = Application(candidate_id=fc.candidate_id, job_id=jobs["FIN-2026-DA1"].job_id,
                                  uploaded_by=fs_manager.user_id, status="received")
                db.session.add(row)
                db.session.commit()
                _process(row, "evaluated")

        # registered candidate accounts (v2): CV stored at registration, AI runs only for their applications
        for name, email, phone, title, years, edu, salary, lines, codes in CANDIDATE_ACCOUNTS:
            u = User(name=name, email=email, role="candidate", phone=phone, email_verified=True)
            u.set_password(PASSWORD)
            db.session.add(u)
            db.session.flush()
            text = resume_text((name, title, years, edu, salary, "Manama",
                                [(title, "Bahrain Digital Co.", 2026 - years, "Present", lines)]))
            fname = f"{name.replace(' ', '_')}_CV.pdf"
            path = upload_dir / f"acct_{u.user_id}_{fname}"
            write_pdf(text, path)
            cand = Candidate(name=name, email=email, phone=phone, user_id=u.user_id, consent=True,
                             resume_path=str(path), resume_filename=fname, resume_text=None, cv_version=1,
                             cv_uploaded_at=utcnow(), expected_salary=salary)
            db.session.add(cand)
            db.session.flush()
            from .services.text_extraction import extract_text
            cand.resume_text = extract_text(str(path))
            db.session.commit()
            for i, code in enumerate(codes):
                row = Application(candidate_id=cand.candidate_id, job_id=jobs[code].job_id, source="platform",
                                  status="received")
                db.session.add(row)
                db.session.commit()
                from .services.events import record_event
                record_event(row, "received", commit=True)
                _process(row, "interview" if i == 0 else None)
                if i == 0:
                    record_event(row, "interview", gt_manager.user_id, commit=True)
                    when = (utcnow() + timedelta(days=3)).replace(hour=7, minute=0, second=0, microsecond=0)
                    db.session.add(Interview(application_id=row.application_id, scheduled_at=when, duration_min=45,
                                             mode="onsite", location="Gulf Tech Solutions, Bahrain WTC, 21st floor",
                                             interviewers="Dr. Noura Al-Doseri", created_by=gt_manager.user_id,
                                             notes_to_candidate="Please bring a copy of your CV and your CPR."))
                    db.session.commit()
    finally:
        engine._down_until = 0
        engine.fallback_enabled = prev_fallback
    # regenerate every report now that all batches are complete, then finalize one as an example (NFR-08)
    from .services.reports import upsert_report
    for a in Application.query.all():
        if a.suitability_score is not None:
            upsert_report(a)
    jobs["CSC-2026-ENG"].applications[0].finalized = True
    db.session.commit()
    click.echo(f"Seeded {Company.query.count()} companies, {User.query.count()} users, "
               f"{JobPosting.query.count()} jobs, {Application.query.count()} applications. "
               f"Password for all demo users: {PASSWORD}")


SAMPLES = [
    ("Rashid Al-Zayani", "Senior Python Engineer", 7, "B.Sc. Computer Science, University of Bahrain", 1450,
     "Manama", [("Senior Python Engineer", "Bahrain Bourse", 2019, "Present",
                 ["Flask and FastAPI REST API design; SQLAlchemy ORM; PostgreSQL",
                  "React and TypeScript admin portals", "Built an LLM resume classifier with Ollama Llama 3",
                  "Docker, AWS, GitHub Actions CI/CD; led a team of 3"])], [], ""),
    ("Nadia Kanoo", "Frontend Developer", 3, "B.Sc. Multimedia, University of Bahrain", 900, "Riffa",
     [("Frontend Developer", "Agency 17", 2022, "Present", ["React, JavaScript, HTML/CSS, Figma UI/UX"])], [], ""),
    ("Salman Al-Khalifa", "Talent Acquisition Lead", 8, "MBA, University of Bahrain", 1200, "Seef",
     [("Talent Acquisition Lead", "Gulf International Bank", 2018, "Present",
       ["Recruitment strategy, sourcing and interviewing", "HR analytics and workforce planning",
        "Arabic and English stakeholder communication; mentored 4 recruiters"])], [], ""),
]


def make_samples(out_dir: Path):
    out_dir.mkdir(parents=True, exist_ok=True)
    random.seed(7)
    for i, spec in enumerate(SAMPLES):
        text = resume_text(spec)
        base = out_dir / f"{spec[0].replace(' ', '_')}_CV"
        if i == 1:
            write_docx(text, base.with_suffix(".docx"))
        else:
            write_pdf(text, base.with_suffix(".pdf"))
    click.echo(f"Wrote {len(SAMPLES)} sample resumes to {out_dir}")


def register_cli(app):
    @app.cli.command("seed")
    @click.option("--reset", is_flag=True, help="Drop and recreate all tables first")
    def _seed(reset):
        seed_all(app, reset)

    @app.cli.command("make-samples")
    def _samples():
        make_samples(Path(app.root_path).parent.parent / "samples")

    @app.cli.command("bootstrap-admin")
    def _bootstrap():
        """Create the first admin from ADMIN_EMAIL / ADMIN_PASSWORD when the database has no users."""
        import os
        if User.query.count():
            return
        email, pw = os.getenv("ADMIN_EMAIL", "").strip().lower(), os.getenv("ADMIN_PASSWORD", "")
        if not email or len(pw) < 10:
            click.echo("No users yet: set ADMIN_EMAIL and ADMIN_PASSWORD (10+ chars) or SEED_DEMO=true.")
            return
        u = User(name=os.getenv("ADMIN_NAME", "System Administrator"), email=email, role="admin", email_verified=True,
                 title="System Administrator")
        u.set_password(pw)
        db.session.add(u)
        db.session.commit()
        click.echo(f"Admin {email} created")

    @app.cli.command("create-admin")
    @click.option("--name", prompt=True)
    @click.option("--email", prompt=True)
    @click.password_option()
    def _admin(name, email, password):
        u = User(name=name, email=email.lower(), role="admin", title="System Administrator", email_verified=True)
        u.set_password(password)
        db.session.add(u)
        db.session.commit()
        click.echo(f"Admin {email} created")
