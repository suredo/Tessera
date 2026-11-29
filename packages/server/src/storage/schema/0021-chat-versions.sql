-- The version a reply of Tessera's made (A107): its number in the workspace's history, so the
-- conversation and History link to each other. Messages from before have none. Only a workspace's
-- chat has versions; the empty screen's has none.
ALTER TABLE chat_messages ADD COLUMN version INTEGER CHECK (version IS NULL OR version >= 1);
