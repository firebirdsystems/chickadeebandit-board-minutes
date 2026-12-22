SELECT
  -- One row per motion, so the LIMIT can never cut a tally in half, and the
  -- motions voted on last come first.
  motion_id,
  SUM(CASE WHEN vote = 'yea' THEN 1 ELSE 0 END) AS yea,
  SUM(CASE WHEN vote = 'nay' THEN 1 ELSE 0 END) AS nay,
  SUM(CASE WHEN vote = 'abstain' THEN 1 ELSE 0 END) AS abstain
FROM app_board_minutes__votes
GROUP BY motion_id
ORDER BY MAX(created_at) DESC, motion_id ASC
LIMIT 1000
