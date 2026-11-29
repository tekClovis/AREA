CREATE TABLE users (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email      VARCHAR(255) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE linked_identities (
  id       BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id  BIGINT UNSIGNED NOT NULL,
  provider VARCHAR(64) NOT NULL,
  subject  VARCHAR(255) NOT NULL,
  UNIQUE KEY uq_identity (provider, subject),
  CONSTRAINT fk_identity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE workflows (
  id      BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  name    VARCHAR(255) NOT NULL,
  config  JSON NOT NULL,
  CONSTRAINT fk_workflow_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE hook_events (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  workflow_id  BIGINT UNSIGNED NOT NULL,
  occurrence   VARCHAR(255) NOT NULL,            -- published key of the occurrence
  payload      JSON NOT NULL,
  status       ENUM('pending','running','done') NOT NULL DEFAULT 'pending',
  UNIQUE KEY uq_occurrence (workflow_id, occurrence),
  CONSTRAINT fk_event_workflow FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
) ENGINE=InnoDB;
