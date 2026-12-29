-- A suggestion can change the PS proof too; accepting it copies suggested_proof_id with the text.
alter table drafts add column suggested_proof_id text references proof_bank(proof_id);
