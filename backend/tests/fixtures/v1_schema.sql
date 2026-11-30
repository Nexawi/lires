CREATE TABLE users (
	user_id INTEGER NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	email VARCHAR(160) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	role VARCHAR(20) NOT NULL, 
	title VARCHAR(120), 
	department VARCHAR(120), 
	is_active BOOLEAN NOT NULL, 
	last_login DATETIME, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (user_id)
);
CREATE UNIQUE INDEX ix_users_email ON users (email);
CREATE TABLE candidates (
	candidate_id INTEGER NOT NULL, 
	name VARCHAR(160) NOT NULL, 
	email VARCHAR(160), 
	phone VARCHAR(60), 
	location VARCHAR(120), 
	current_title VARCHAR(160), 
	years_experience FLOAT, 
	education VARCHAR(200), 
	expected_salary FLOAT, 
	resume_path VARCHAR(400), 
	resume_filename VARCHAR(255), 
	storage_object VARCHAR(400), 
	resume_text TEXT, 
	parsed_data_json JSON, 
	verified BOOLEAN, 
	consent BOOLEAN, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (candidate_id)
);
CREATE INDEX ix_candidates_email ON candidates (email);
CREATE TABLE market_benchmarks (
	benchmark_id INTEGER NOT NULL, 
	job_title VARCHAR(160) NOT NULL, 
	skill_name VARCHAR(120), 
	market_avg_score FLOAT, 
	avg_salary FLOAT, 
	p25_salary FLOAT, 
	p75_salary FLOAT, 
	prevalence FLOAT, 
	source_api VARCHAR(80), 
	fetched_at DATETIME NOT NULL, 
	PRIMARY KEY (benchmark_id)
);
CREATE INDEX ix_market_benchmarks_job_title ON market_benchmarks (job_title);
CREATE INDEX ix_market_benchmarks_skill_name ON market_benchmarks (skill_name);
CREATE TABLE system_settings (
	"key" VARCHAR(60) NOT NULL, 
	value JSON, 
	updated_at DATETIME, 
	PRIMARY KEY ("key")
);
CREATE TABLE job_postings (
	job_id INTEGER NOT NULL, 
	code VARCHAR(40) NOT NULL, 
	title VARCHAR(160) NOT NULL, 
	department VARCHAR(120), 
	location VARCHAR(120), 
	employment_type VARCHAR(40), 
	description TEXT, 
	requirements TEXT, 
	criteria_json JSON NOT NULL, 
	min_experience FLOAT, 
	education_level VARCHAR(40), 
	salary_min FLOAT, 
	salary_max FLOAT, 
	threshold FLOAT, 
	status VARCHAR(20), 
	rubric_locked BOOLEAN, 
	created_by INTEGER, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME, 
	PRIMARY KEY (job_id), 
	UNIQUE (code), 
	FOREIGN KEY(created_by) REFERENCES users (user_id)
);
CREATE TABLE skill_profiles (
	skill_id INTEGER NOT NULL, 
	candidate_id INTEGER NOT NULL, 
	skill_name VARCHAR(120) NOT NULL, 
	proficiency_level FLOAT, 
	years FLOAT, 
	source VARCHAR(30), 
	PRIMARY KEY (skill_id), 
	FOREIGN KEY(candidate_id) REFERENCES candidates (candidate_id) ON DELETE CASCADE
);
CREATE TABLE audit_logs (
	audit_id INTEGER NOT NULL, 
	user_id INTEGER, 
	action VARCHAR(60) NOT NULL, 
	entity VARCHAR(40), 
	entity_id INTEGER, 
	details JSON, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (audit_id), 
	FOREIGN KEY(user_id) REFERENCES users (user_id) ON DELETE SET NULL
);
CREATE INDEX ix_audit_logs_created_at ON audit_logs (created_at);
CREATE TABLE applications (
	application_id INTEGER NOT NULL, 
	candidate_id INTEGER NOT NULL, 
	job_id INTEGER NOT NULL, 
	suitability_score FLOAT, 
	cost_to_ability_ratio FLOAT, 
	salary_used FLOAT, 
	salary_source VARCHAR(20), 
	rank INTEGER, 
	status VARCHAR(20) NOT NULL, 
	hold_status VARCHAR(20), 
	stage_note VARCHAR(255), 
	evaluation_json JSON, 
	engine VARCHAR(60), 
	processing_ms INTEGER, 
	error TEXT, 
	notes TEXT, 
	finalized BOOLEAN, 
	source VARCHAR(20), 
	tracking_code VARCHAR(20), 
	uploaded_by INTEGER, 
	submitted_at DATETIME NOT NULL, 
	evaluated_at DATETIME, 
	PRIMARY KEY (application_id), 
	CONSTRAINT uq_candidate_job UNIQUE (candidate_id, job_id), 
	FOREIGN KEY(candidate_id) REFERENCES candidates (candidate_id) ON DELETE CASCADE, 
	FOREIGN KEY(job_id) REFERENCES job_postings (job_id) ON DELETE CASCADE, 
	UNIQUE (tracking_code), 
	FOREIGN KEY(uploaded_by) REFERENCES users (user_id)
);
CREATE TABLE evaluation_reports (
	report_id INTEGER NOT NULL, 
	application_id INTEGER NOT NULL, 
	report_json JSON NOT NULL, 
	content_hash VARCHAR(64), 
	generated_at DATETIME NOT NULL, 
	generated_by INTEGER, 
	PRIMARY KEY (report_id), 
	UNIQUE (application_id), 
	FOREIGN KEY(application_id) REFERENCES applications (application_id) ON DELETE CASCADE, 
	FOREIGN KEY(generated_by) REFERENCES users (user_id)
);
