-- PunchDash: floorplan names (run once in phpMyAdmin: select the punchdash-db database, open the SQL tab, paste, Go)
-- Adds an optional name to each floorplan. Existing floorplans keep showing "Floorplan 1", "Floorplan 2", ...
ALTER TABLE `floorplans`
  ADD COLUMN `name` varchar(100) DEFAULT NULL AFTER `pid`;
