-- Trace / Lost & Found Detective — Supabase migration starter
-- Apply after enabling Supabase Auth. Private ownership evidence is intentionally
-- stored outside the publicly readable listings table.

create extension if not exists pgcrypto;

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('lost', 'found')),
  title text not null check (char_length(title) between 2 and 80),
  category text not null,
  description text not null check (char_length(description) between 2 and 450),
  location text not null,
  occurred_at date not null,
  photo_path text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists items_open_type_date_idx
  on public.items (type, occurred_at desc) where status = 'open';
create index if not exists items_reporter_idx on public.items (reporter_id, created_at desc);

create table if not exists public.item_private_details (
  item_id uuid primary key references public.items(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  proof_clue text,
  contact_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  claimant_id uuid not null references auth.users(id) on delete cascade,
  private_details text not null check (char_length(private_details) between 3 and 280),
  contact_email text,
  status text not null default 'review' check (status in ('review', 'promising', 'approved', 'returned')),
  matched_lost_item_id uuid references public.items(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists claims_item_created_idx on public.claims (item_id, created_at desc);
create index if not exists claims_claimant_idx on public.claims (claimant_id, created_at desc);

-- Public listings contain no contact information or ownership clue.
alter table public.items enable row level security;
alter table public.item_private_details enable row level security;
alter table public.claims enable row level security;

drop policy if exists "Open listings are visible to the community" on public.items;
create policy "Open listings are visible to the community"
  on public.items for select to anon, authenticated
  using (status = 'open' or reporter_id = auth.uid());

drop policy if exists "Members create their own listings" on public.items;
create policy "Members create their own listings"
  on public.items for insert to authenticated
  with check (reporter_id = auth.uid());

drop policy if exists "Members update their own listings" on public.items;
create policy "Members update their own listings"
  on public.items for update to authenticated
  using (reporter_id = auth.uid()) with check (reporter_id = auth.uid());

drop policy if exists "Members remove their own listings" on public.items;
create policy "Members remove their own listings"
  on public.items for delete to authenticated
  using (reporter_id = auth.uid());

drop policy if exists "Owners manage their private details" on public.item_private_details;
create policy "Owners manage their private details"
  on public.item_private_details for all to authenticated
  using (owner_id = auth.uid()) with check (
    owner_id = auth.uid() and exists (
      select 1 from public.items i where i.id = item_id and i.reporter_id = auth.uid()
    )
  );

drop policy if exists "Claimants and item owners can read claim reviews" on public.claims;
create policy "Claimants and item owners can read claim reviews"
  on public.claims for select to authenticated
  using (
    claimant_id = auth.uid() or exists (
      select 1 from public.items i where i.id = item_id and i.reporter_id = auth.uid()
    )
  );

drop policy if exists "Signed-in members can submit claims" on public.claims;
create policy "Signed-in members can submit claims"
  on public.claims for insert to authenticated
  with check (claimant_id = auth.uid());

drop policy if exists "Claimants can withdraw claims" on public.claims;
create policy "Claimants can withdraw claims"
  on public.claims for delete to authenticated
  using (claimant_id = auth.uid());

-- Optional image storage. The bucket is public for listing thumbnails; private
-- evidence and contact details must never be uploaded to this bucket.
insert into storage.buckets (id, name, public)
values ('trace-item-photos', 'trace-item-photos', true)
on conflict (id) do nothing;

drop policy if exists "Community can view item photos" on storage.objects;
create policy "Community can view item photos"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'trace-item-photos');

drop policy if exists "Members upload photos to their own folder" on storage.objects;
create policy "Members upload photos to their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'trace-item-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Members update their own item photos" on storage.objects;
create policy "Members update their own item photos"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'trace-item-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Members delete their own item photos" on storage.objects;
create policy "Members delete their own item photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'trace-item-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
