START TRANSACTION;
INSERT INTO users (email) VALUES ('demo@area.local');
SET @uid = LAST_INSERT_ID();
INSERT INTO linked_identities (user_id, provider, subject) VALUES (@uid, 'github', 'gh-42');
INSERT INTO workflows (user_id, name, config)
  VALUES (@uid, 'demo', JSON_OBJECT('trigger', 'github.push', 'params', JSON_OBJECT('repo', 'area')));
SET @wid = LAST_INSERT_ID();
COMMIT;

INSERT INTO hook_events (workflow_id, occurrence, payload)
  VALUES (@wid, 'push-abc123', JSON_OBJECT('sha', 'abc123'))
  ON DUPLICATE KEY UPDATE id = id;
INSERT INTO hook_events (workflow_id, occurrence, payload)
  VALUES (@wid, 'push-abc123', JSON_OBJECT('sha', 'abc123'))
  ON DUPLICATE KEY UPDATE id = id;
SELECT COUNT(*) AS occurrences_stored FROM hook_events;

START TRANSACTION;
SELECT id FROM hook_events WHERE status = 'pending' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED;
UPDATE hook_events SET status = 'running' WHERE status = 'pending' ORDER BY id LIMIT 1;
COMMIT;

SELECT name, config->>'$.trigger' AS trigger_name FROM workflows;
