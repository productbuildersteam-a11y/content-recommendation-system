CREATE TABLE IF NOT EXISTS tbl_content_sources (
 id INT AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(150) NOT NULL,
 slug VARCHAR(160) NOT NULL UNIQUE,
 source_type VARCHAR(40) NOT NULL,
 website_url TEXT,
 feed_url TEXT,
 description TEXT,
 license_name VARCHAR(200),
 license_url TEXT,
 reuse_permission ENUM('unknown','permitted','restricted','link_only') NOT NULL DEFAULT 'unknown',
 attribution_text TEXT,
 status BOOLEAN NOT NULL DEFAULT 1,
 created_by INT,
 FOREIGN KEY(created_by) REFERENCES tbl_admins(id) ON DELETE SET NULL, updated_at DATETIME DEFAULT UTC_TIMESTAMP(),
 INDEX(status),
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_media_library (
 id INT AUTO_INCREMENT PRIMARY KEY,
 original_filename VARCHAR(200),
 filename VARCHAR(80) UNIQUE NOT NULL,
 mime_type VARCHAR(60),
 file_type VARCHAR(15),
 file_size INT,
 width INT,
 height INT,
 alt_text VARCHAR(250),
 title VARCHAR(200),
 description TEXT,
 source_url TEXT,
 uploaded_by INT,
 FOREIGN KEY(uploaded_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 updated_at DATETIME DEFAULT UTC_TIMESTAMP(),
 INDEX(file_type),
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_contents (
 id INT AUTO_INCREMENT PRIMARY KEY,
 title VARCHAR(300) NOT NULL,
 normalized_title VARCHAR(320) NOT NULL,
 slug VARCHAR(190) UNIQUE NOT NULL,
 excerpt TEXT,
 content MEDIUMTEXT,
 body_input MEDIUMTEXT,
 plain_text MEDIUMTEXT,
content_type_id INT NOT NULL,
 language_id INT NOT NULL,
 source_id INT NOT NULL,
 external_id VARCHAR(190),
 source_url TEXT,
 canonical_url TEXT,
 canonical_hash CHAR(64) UNIQUE,
 author_name VARCHAR(150),
 thumbnail_media_id INT,
 content_format VARCHAR(30),
 metadata JSON,
meta_title VARCHAR(200),
 meta_description TEXT,
 reading_time INT,
 word_count INT,
 content_hash CHAR(64) UNIQUE,
status ENUM('draft','pending_review','approved','rejected','scheduled','published','archived') NOT NULL DEFAULT 'draft',
 visibility ENUM('private','public') NOT NULL DEFAULT 'private',
 is_featured BOOLEAN DEFAULT 0,
 is_editor_pick BOOLEAN DEFAULT 0,
published_at DATETIME,
 scheduled_at DATETIME,
 reviewed_by INT,
 reviewed_at DATETIME,
 created_by INT,
 updated_by INT,
 updated_at DATETIME DEFAULT UTC_TIMESTAMP(),
 deleted_at DATETIME,
 retry_at DATETIME,
 attempts INT DEFAULT 0,
 last_failure VARCHAR(255),
UNIQUE(source_id,external_id),
 INDEX(normalized_title),
 INDEX(status,scheduled_at),
 INDEX(status,visibility,published_at),
 INDEX(published_at),
 INDEX(deleted_at),
FOREIGN KEY(content_type_id) REFERENCES tbl_content_types(id),
 FOREIGN KEY(language_id) REFERENCES tbl_languages(id),
 FOREIGN KEY(source_id) REFERENCES tbl_content_sources(id),
 FOREIGN KEY(thumbnail_media_id) REFERENCES tbl_media_library(id),
FOREIGN KEY(created_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 FOREIGN KEY(reviewed_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 FOREIGN KEY(updated_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_content_categories (
 id INT AUTO_INCREMENT PRIMARY KEY,
 content_id INT NOT NULL,
 category_id INT NOT NULL,
 is_primary BOOLEAN NOT NULL DEFAULT 0,
UNIQUE(content_id,category_id),
 FOREIGN KEY(content_id) REFERENCES tbl_contents(id),
 FOREIGN KEY(category_id) REFERENCES tbl_categories(id),
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_content_subcategories (
 id INT AUTO_INCREMENT PRIMARY KEY,
 content_id INT NOT NULL,
 subcategory_id INT NOT NULL,
UNIQUE(content_id,subcategory_id),
 FOREIGN KEY(content_id) REFERENCES tbl_contents(id),
 FOREIGN KEY(subcategory_id) REFERENCES tbl_subcategories(id),
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_content_interests (
 id INT AUTO_INCREMENT PRIMARY KEY,
 content_id INT NOT NULL,
 interest_id INT NOT NULL,
 relevance_weight DECIMAL(8,7) NOT NULL CHECK(relevance_weight BETWEEN 0 AND 1),
UNIQUE(content_id,interest_id),
 FOREIGN KEY(content_id) REFERENCES tbl_contents(id),
 FOREIGN KEY(interest_id) REFERENCES tbl_interests(id),
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_content_professions (
 id INT AUTO_INCREMENT PRIMARY KEY,
 content_id INT NOT NULL,
 profession_id INT NOT NULL,
 relevance_weight DECIMAL(8,7) NOT NULL CHECK(relevance_weight BETWEEN 0 AND 1),
UNIQUE(content_id,profession_id),
 FOREIGN KEY(content_id) REFERENCES tbl_contents(id),
 FOREIGN KEY(profession_id) REFERENCES tbl_professions(id),
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_content_tags (
 id INT AUTO_INCREMENT PRIMARY KEY,
 content_id INT NOT NULL,
 tag_id INT NOT NULL,
UNIQUE(content_id,tag_id),
 FOREIGN KEY(content_id) REFERENCES tbl_contents(id),
 FOREIGN KEY(tag_id) REFERENCES tbl_tags(id),
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_content_media (
 id INT AUTO_INCREMENT PRIMARY KEY,
 content_id INT NOT NULL,
 media_id INT NOT NULL,
 media_role VARCHAR(30),
 sort_order INT DEFAULT 0,
UNIQUE(content_id,media_id),
 FOREIGN KEY(content_id) REFERENCES tbl_contents(id),
 FOREIGN KEY(media_id) REFERENCES tbl_media_library(id),
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_content_revisions (
 id INT AUTO_INCREMENT PRIMARY KEY,
 content_id INT NOT NULL,
 revision_number INT NOT NULL,
 snapshot_json JSON NOT NULL,
 created_by INT,
 UNIQUE(content_id,revision_number),
 FOREIGN KEY(content_id) REFERENCES tbl_contents(id),
 FOREIGN KEY(created_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tbl_content_status_history (
 id INT AUTO_INCREMENT PRIMARY KEY,
 content_id INT NOT NULL,
 previous_status VARCHAR(24),
 new_status VARCHAR(24),
 remark TEXT,
 changed_by INT,
 FOREIGN KEY(content_id) REFERENCES tbl_contents(id),
 FOREIGN KEY(changed_by) REFERENCES tbl_admins(id) ON DELETE SET NULL,
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;