-- 执行前先在项目的 Integrations -> Cron（或 Database -> Extensions）中启用 pg_cron。
-- Supabase 提示将扩展安装到 pg_catalog 属于正常配置，可以确认。
create extension if not exists pg_cron;

-- 每天中国时间 03:15（UTC 19:15）删除30天以前的分钟人数记录。
select cron.schedule(
  'cleanup-occupancy-samples-after-30-days',
  '15 19 * * *',
  $$
    delete from public.occupancy_samples
    where observed_at < now() - interval '30 days';
  $$
);
