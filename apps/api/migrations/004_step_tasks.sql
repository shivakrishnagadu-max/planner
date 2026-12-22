-- A goal's next step can be planned as a task. Finishing the task finishes the step (and the
-- other way round). Deleting either keeps the other.
ALTER TABLE tasks ADD COLUMN milestone_id uuid REFERENCES goal_milestones(id) ON DELETE SET NULL;
CREATE INDEX tasks_milestone ON tasks (milestone_id) WHERE milestone_id IS NOT NULL;
