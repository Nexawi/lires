import re

SKILLS: dict[str, list[str]] = {
    "React": ["react", "react.js", "reactjs", "react 18", "react hooks", "redux", "next.js", "nextjs"],
    "TypeScript": ["typescript", "ts"],
    "JavaScript": ["javascript", "es6", "node.js", "nodejs", "node"],
    "HTML/CSS": ["html", "css", "tailwind", "sass", "scss"],
    "Vue": ["vue", "vue.js", "nuxt"],
    "Angular": ["angular"],
    "Python": ["python", "python3", "python 3"],
    "Flask": ["flask"],
    "Django": ["django", "django rest framework", "drf"],
    "FastAPI": ["fastapi"],
    "REST API Design": ["rest", "restful", "rest api", "openapi", "api design", "swagger"],
    "GraphQL": ["graphql", "apollo"],
    "Java": ["java", "spring", "spring boot"],
    "C#/.NET": ["c#", ".net", "asp.net", "dotnet"],
    "Go": ["golang", "go lang"],
    "PostgreSQL": ["postgresql", "postgres", "psql", "pgvector"],
    "Supabase": ["supabase"],
    "MySQL": ["mysql", "mariadb"],
    "MongoDB": ["mongodb", "mongo"],
    "Redis": ["redis"],
    "SQL": ["sql", "t-sql", "pl/sql"],
    "SQLAlchemy/ORM": ["sqlalchemy", "orm", "django orm", "prisma", "entity framework"],
    "Pandas/NumPy": ["pandas", "numpy"],
    "Data Analysis": ["data analysis", "data analytics", "power bi", "tableau", "excel"],
    "LLM Integration": ["llm", "large language model", "openai", "gpt", "gpt-4o", "llama", "ollama",
                        "langchain", "prompt engineering", "rag", "retrieval augmented"],
    "Machine Learning": ["machine learning", "scikit-learn", "sklearn", "tensorflow", "pytorch", "ml"],
    "NLP": ["nlp", "natural language processing", "spacy", "nltk", "transformers", "bert"],
    "Docker": ["docker", "docker compose", "containers", "containerization"],
    "Kubernetes": ["kubernetes", "k8s", "helm"],
    "AWS": ["aws", "amazon web services", "ec2", "s3", "rds", "lambda", "ecs", "fargate"],
    "Azure": ["azure"],
    "GCP": ["gcp", "google cloud"],
    "CI/CD": ["ci/cd", "cicd", "github actions", "gitlab ci", "jenkins", "pipelines"],
    "Linux": ["linux", "ubuntu", "bash"],
    "Git": ["git", "github", "gitlab", "version control"],
    "Testing/TDD": ["tdd", "unit testing", "pytest", "jest", "test driven", "integration testing"],
    "System Architecture": ["system architecture", "system design", "microservices", "distributed systems",
                            "architecture", "event-driven", "scalability"],
    "Security": ["security", "oauth", "jwt", "owasp", "encryption", "rbac"],
    "Leadership": ["led", "lead", "leadership", "managed a team", "mentored", "mentorship", "head of",
                   "team lead", "supervised"],
    "Communication": ["communication", "presentation", "stakeholder", "documentation", "public speaking"],
    "Agile/Scrum": ["agile", "scrum", "kanban", "sprint", "jira"],
    "Project Management": ["project management", "pmp", "roadmap", "delivery management"],
    "Recruitment": ["recruitment", "talent acquisition", "sourcing", "ats", "interviewing", "onboarding"],
    "HR Analytics": ["hr analytics", "people analytics", "workforce planning"],
    "UI/UX Design": ["ui/ux", "ux", "figma", "user research", "wireframing", "prototyping"],
    "Financial Analysis": ["financial analysis", "financial modelling", "financial modeling", "ifrs", "accounting"],
    "Arabic": ["arabic"],
    "English": ["english", "ielts", "toefl"],
}

IMPLIES: dict[str, list[str]] = {
    "React": ["JavaScript", "HTML/CSS"], "Vue": ["JavaScript", "HTML/CSS"], "Angular": ["TypeScript", "JavaScript"],
    "TypeScript": ["JavaScript"], "Flask": ["Python", "REST API Design"], "Django": ["Python", "REST API Design"],
    "FastAPI": ["Python", "REST API Design"], "PostgreSQL": ["SQL"], "MySQL": ["SQL"], "Supabase": ["PostgreSQL", "SQL"],
    "SQLAlchemy/ORM": ["SQL"], "Kubernetes": ["Docker"], "LLM Integration": ["NLP", "Machine Learning"],
    "NLP": ["Machine Learning"], "Pandas/NumPy": ["Python", "Data Analysis"], "System Architecture": ["REST API Design"],
    "Recruitment": ["Communication"], "HR Analytics": ["Data Analysis"], "AWS": ["Linux"],
}

SOFT_SKILLS = {"Leadership", "Communication", "Agile/Scrum", "Project Management", "Arabic", "English"}

_PATTERNS: dict[str, re.Pattern] = {}
for canonical, forms in SKILLS.items():
    alts = sorted({canonical.lower(), *[f.lower() for f in forms]}, key=len, reverse=True)
    _PATTERNS[canonical] = re.compile(
        r"(?<![\w.+#])(" + "|".join(re.escape(a) for a in alts) + r")(?![\w+#])", re.IGNORECASE
    )


def find_skills(text: str) -> dict[str, int]:
    found: dict[str, int] = {}
    for canonical, pat in _PATTERNS.items():
        hits = pat.findall(text or "")
        if canonical == "Go":
            hits = [h for h in hits if h.lower() != "go"]
        if hits:
            found[canonical] = len(hits)
    return found


def canonicalize(name: str) -> str:
    n = (name or "").strip()
    low = n.lower()
    for canonical, forms in SKILLS.items():
        if low == canonical.lower() or low in (f.lower() for f in forms):
            return canonical
    return n[:120]


def implied_hits(text: str, keywords: list[str], direct: list[str]) -> list[str]:
    present = set(find_skills(text))
    implied_pool = {imp for s in present for imp in IMPLIES.get(s, [])}
    return [k for k in keywords if k not in direct and canonicalize(k) in implied_pool]


def keyword_hits(text: str, keywords: list[str]) -> list[str]:
    hits = []
    low = (text or "").lower()
    for kw in keywords or []:
        kw_c = canonicalize(kw)
        pat = _PATTERNS.get(kw_c)
        if pat is not None:
            if pat.search(text or ""):
                hits.append(kw)
        elif re.search(r"(?<!\w)" + re.escape(kw.lower()) + r"(?!\w)", low):
            hits.append(kw)
    return hits
