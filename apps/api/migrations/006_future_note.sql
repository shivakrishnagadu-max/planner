-- A short note from "future me" on a goal: why it matters, written as if it's already done.
-- Shown on the goal card and opened like a letter when the goal is marked achieved.
ALTER TABLE goals ADD COLUMN future_note text CHECK (char_length(future_note) <= 1000);
