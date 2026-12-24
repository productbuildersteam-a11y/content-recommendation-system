CREATE TABLE IF NOT EXISTS tbl_data_connectors (
 id INT PRIMARY KEY AUTO_INCREMENT,
 content_source_id INT,
 FOREIGN KEY (content_source_id) REFERENCES tbl_content_sources(id),
 name VARCHAR(150),
 slug VARCHAR(160) UNIQUE,
 connector_type VARCHAR(30),
 configuration_json JSON NOT NULL,
 credential_reference VARCHAR(50),
 status VARCHAR(35) DEFAULT 'active',
 last_sync_at DATETIME,
 next_sync_at DATETIME,
 validators JSON,
 created_by INT,
 FOREIGN KEY(created_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 updated_by INT,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_datasets (
 id INT PRIMARY KEY AUTO_INCREMENT,
 connector_id INT,
 FOREIGN KEY (connector_id) REFERENCES tbl_data_connectors(id),
 content_source_id INT,
 FOREIGN KEY (content_source_id) REFERENCES tbl_content_sources(id),
 name VARCHAR(200),
 description TEXT,
 dataset_type VARCHAR(40),
 source_identifier TEXT,
 source_revision VARCHAR(200),
 source_url TEXT,
 license_name VARCHAR(200),
 license_url TEXT,
 reuse_permission VARCHAR(30),
 file_format VARCHAR(20),
 file_size INT,
 record_count INT,
 column_count INT,
 raw_file_path TEXT,
 checksum CHAR(64),
 settings JSON,
 status VARCHAR(35) DEFAULT 'active',
 created_by INT,
 FOREIGN KEY(created_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_dataset_files (
 id INT PRIMARY KEY AUTO_INCREMENT,
 dataset_id INT,
 FOREIGN KEY (dataset_id) REFERENCES tbl_datasets(id),filename VARCHAR(100),
 original_filename VARCHAR(255),
 relative_path VARCHAR(255),
 file_format VARCHAR(20),
 file_size INT,
 checksum CHAR(64),
 record_count INT,
 status VARCHAR(35) DEFAULT 'active',
 UNIQUE(dataset_id,filename),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_dataset_column_mappings (
 id INT PRIMARY KEY AUTO_INCREMENT,
 dataset_id INT,
 FOREIGN KEY (dataset_id) REFERENCES tbl_datasets(id),source_column VARCHAR(200),target_field VARCHAR(60),default_value TEXT,transform_rule VARCHAR(30),
 is_required BOOLEAN,
 UNIQUE(dataset_id,target_field),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_import_jobs (
 id INT PRIMARY KEY AUTO_INCREMENT,
 dataset_id INT,
 FOREIGN KEY (dataset_id) REFERENCES tbl_datasets(id),connector_id INT,
 FOREIGN KEY (connector_id) REFERENCES tbl_data_connectors(id),job_type VARCHAR(30),status ENUM('pending','running','paused','completed','completed_with_errors','failed','cancelled') DEFAULT 'pending',
 total_records INT DEFAULT 0,processed_records INT DEFAULT 0,valid_records INT DEFAULT 0,invalid_records INT DEFAULT 0,duplicate_records INT DEFAULT 0,imported_records INT DEFAULT 0,failed_records INT DEFAULT 0,skipped_records INT DEFAULT 0,
 started_at DATETIME,completed_at DATETIME,attempts INT DEFAULT 0,
 available_at DATETIME DEFAULT UTC_TIMESTAMP(),last_error TEXT,created_by INT,
 FOREIGN KEY(created_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 INDEX(status,available_at),
 active_connector INT AS (IF(status IN ('pending','running','paused'),connector_id,NULL)) PERSISTENT UNIQUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_import_staging (
 id INT PRIMARY KEY AUTO_INCREMENT,
 import_job_id INT,
 FOREIGN KEY (import_job_id) REFERENCES tbl_import_jobs(id),dataset_id INT,
 FOREIGN KEY (dataset_id) REFERENCES tbl_datasets(id),source_record_key CHAR(64),
 row_number INT,raw_data_json JSON,normalized_data_json JSON,classification_json JSON,validation_status VARCHAR(30),duplicate_status VARCHAR(30),
 review_status VARCHAR(30),error_message TEXT,
 UNIQUE(dataset_id,row_number),
 INDEX(source_record_key),INDEX(review_status),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_import_logs (
 id INT PRIMARY KEY AUTO_INCREMENT,
 import_job_id INT,
 FOREIGN KEY (import_job_id) REFERENCES tbl_import_jobs(id),staging_id INT,
 FOREIGN KEY (staging_id) REFERENCES tbl_import_staging(id),
 log_level VARCHAR(15),event_code VARCHAR(40),message TEXT,details_json JSON,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_imported_content_records (
 id INT PRIMARY KEY AUTO_INCREMENT,
 import_job_id INT,
 FOREIGN KEY (import_job_id) REFERENCES tbl_import_jobs(id),dataset_id INT,
 FOREIGN KEY (dataset_id) REFERENCES tbl_datasets(id),staging_id INT,
 FOREIGN KEY (staging_id) REFERENCES tbl_import_staging(id),
 content_id INT,
 FOREIGN KEY (content_id) REFERENCES tbl_contents(id),
 source_record_key CHAR(64) UNIQUE,
 source_revision VARCHAR(200),content_hash CHAR(64) UNIQUE,
 UNIQUE(staging_id),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_import_schedules (
 id INT PRIMARY KEY AUTO_INCREMENT,
 connector_id INT,
 FOREIGN KEY (connector_id) REFERENCES tbl_data_connectors(id),
 UNIQUE(connector_id),
 frequency VARCHAR(30),schedule_expression INT,timezone VARCHAR(40) DEFAULT 'UTC',next_run_at DATETIME,last_run_at DATETIME,status VARCHAR(35) DEFAULT 'active',created_by INT,
 FOREIGN KEY(created_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,INDEX(status,next_run_at),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_classification_rules (
 id INT PRIMARY KEY AUTO_INCREMENT,
 name VARCHAR(150) UNIQUE,
 category_id INT,
 FOREIGN KEY (category_id) REFERENCES tbl_categories(id),subcategory_id INT,
 FOREIGN KEY (subcategory_id) REFERENCES tbl_subcategories(id),interest_id INT,
 FOREIGN KEY (interest_id) REFERENCES tbl_interests(id),
 keyword VARCHAR(250),language_id INT,
 FOREIGN KEY (language_id) REFERENCES tbl_languages(id),
 match_type VARCHAR(20),weight DOUBLE,priority INT,status VARCHAR(35) DEFAULT 'active',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS tbl_dataset_exports (
 id INT PRIMARY KEY AUTO_INCREMENT,
 purpose VARCHAR(40),manifest JSON,filename VARCHAR(100),created_by INT,
 FOREIGN KEY(created_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;