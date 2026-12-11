alter table public.agent_logs add column if not exists model_id text;

notify pgrst, 'reload schema';
