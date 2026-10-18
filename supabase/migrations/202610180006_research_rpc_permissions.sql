-- Supabase default function grants must be revoked by the restricted function owner.
-- Restore the original postgres role membership after this transaction.
BEGIN;
GRANT mmc_research_ingest TO postgres WITH INHERIT FALSE, SET TRUE;
SET LOCAL ROLE mmc_research_ingest;
REVOKE ALL ON FUNCTION public.mmc_research_deliver(text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mmc_research_deliver(text,text,text,jsonb) TO service_role;
RESET ROLE;
REVOKE mmc_research_ingest FROM postgres GRANTED BY CURRENT_USER;
COMMIT;
