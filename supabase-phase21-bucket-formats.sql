-- Allow any drawing format (PDF, STEP, DWG, DXF, STL and more) up to 50 MB per file.
update storage.buckets set allowed_mime_types = null, file_size_limit = 52428800 where id in ('order-drawings','private-drawings');
select id, public, allowed_mime_types, file_size_limit from storage.buckets where id in ('order-drawings','private-drawings');
