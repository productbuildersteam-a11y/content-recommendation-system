CREATE TABLE IF NOT EXISTS tbl_users (
 id INT PRIMARY KEY AUTO_INCREMENT,
 name VARCHAR(90) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE,
 password_hash VARCHAR(100) NOT NULL, bio VARCHAR(400) NOT NULL DEFAULT '',
 profession_id INT, FOREIGN KEY(profession_id) REFERENCES tbl_professions(id),
 theme ENUM('system','light','dark') DEFAULT 'system' NOT NULL,
 personalized BOOLEAN NOT NULL DEFAULT 0,
 onboarded BOOLEAN NOT NULL DEFAULT 0, status BOOLEAN NOT NULL DEFAULT 1,
 created_at DATETIME NOT NULL DEFAULT UTC_TIMESTAMP(), INDEX(status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tbl_user_sessions (
 token_hash CHAR(64) PRIMARY KEY, user_id INT NOT NULL, FOREIGN KEY(user_id) REFERENCES tbl_users(id),
 expires_at DATETIME NOT NULL, INDEX(expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tbl_user_interests (
 user_id INT NOT NULL, interest_id INT NOT NULL,
 created_at DATETIME(6) DEFAULT UTC_TIMESTAMP(6) NOT NULL,
 PRIMARY KEY(user_id,interest_id), INDEX(interest_id,created_at), INDEX(user_id,created_at),
 FOREIGN KEY(user_id) REFERENCES tbl_users(id), FOREIGN KEY(interest_id) REFERENCES tbl_interests(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tbl_user_follows (
 user_id INT NOT NULL, category_id INT NOT NULL,
 created_at DATETIME(6) DEFAULT UTC_TIMESTAMP(6) NOT NULL,
 PRIMARY KEY(user_id,category_id), INDEX(category_id,created_at), INDEX(user_id,created_at),
 FOREIGN KEY(user_id) REFERENCES tbl_users(id), FOREIGN KEY(category_id) REFERENCES tbl_categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tbl_user_topic_follows (
 user_id INT NOT NULL, subcategory_id INT NOT NULL,
 created_at DATETIME(6) DEFAULT UTC_TIMESTAMP(6) NOT NULL,
 PRIMARY KEY(user_id,subcategory_id), INDEX(subcategory_id,created_at), INDEX(user_id,created_at),
 FOREIGN KEY(user_id) REFERENCES tbl_users(id), FOREIGN KEY(subcategory_id) REFERENCES tbl_subcategories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tbl_user_likes (
 user_id INT NOT NULL, content_id INT NOT NULL,
 created_at DATETIME(6) DEFAULT UTC_TIMESTAMP(6) NOT NULL,
 PRIMARY KEY(user_id,content_id), INDEX(content_id,created_at), INDEX(user_id,created_at),
 FOREIGN KEY(user_id) REFERENCES tbl_users(id), FOREIGN KEY(content_id) REFERENCES tbl_contents(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS tbl_user_saves (
 user_id INT NOT NULL, content_id INT NOT NULL,
 created_at DATETIME(6) DEFAULT UTC_TIMESTAMP(6) NOT NULL,
 PRIMARY KEY(user_id,content_id), INDEX(content_id,created_at), INDEX(user_id,created_at),
 FOREIGN KEY(user_id) REFERENCES tbl_users(id), FOREIGN KEY(content_id) REFERENCES tbl_contents(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
