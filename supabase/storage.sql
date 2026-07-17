-- 可选：如果希望管理员在线更换 Logo 或教学楼图片，再执行本文件。
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'campus-assets',
  'campus-assets',
  true,
  5242880,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "public read campus assets"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'campus-assets');

-- 不开放匿名上传。图片请在 Dashboard 上传，或由管理员后端使用安全密钥上传。
