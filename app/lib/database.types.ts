export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_errors: {
        Row: {
          at: string
          detail: string | null
          error_id: number
          message: string
          path: string | null
          source: string
          user_email: string | null
        }
        Insert: {
          at?: string
          detail?: string | null
          error_id?: never
          message: string
          path?: string | null
          source: string
          user_email?: string | null
        }
        Update: {
          at?: string
          detail?: string | null
          error_id?: never
          message?: string
          path?: string | null
          source?: string
          user_email?: string | null
        }
        Relationships: []
      }
      app_users: {
        Row: {
          created_at: string
          created_by: string | null
          disabled_at: string | null
          email: string
          must_change_password: boolean
          name: string | null
          role: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          disabled_at?: string | null
          email: string
          must_change_password?: boolean
          name?: string | null
          role: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          disabled_at?: string | null
          email?: string
          must_change_password?: boolean
          name?: string | null
          role?: string
          user_id?: string | null
        }
        Relationships: []
      }
      campaign_companies: {
        Row: {
          archetype: string | null
          campaign_id: string
          company_id: string
          created_at: string
          priority_score: number
          status: string
          status_detail: string | null
          updated_at: string
        }
        Insert: {
          archetype?: string | null
          campaign_id: string
          company_id: string
          created_at?: string
          priority_score?: number
          status?: string
          status_detail?: string | null
          updated_at?: string
        }
        Update: {
          archetype?: string | null
          campaign_id?: string
          company_id?: string
          created_at?: string
          priority_score?: number
          status?: string
          status_detail?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_companies_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "campaign_companies_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "campaign_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
        ]
      }
      campaign_history: {
        Row: {
          campaign_id: string
          companies: number | null
          contacts: number | null
          cta_ladder: string | null
          list_source: string | null
          meetings: number | null
          name: string
          notes: string | null
          offer: string | null
          positive_replies: number | null
          proof_used: string | null
          replies: number | null
          sender: string | null
          sends: number | null
          status: string | null
          updated_at: string
        }
        Insert: {
          campaign_id: string
          companies?: number | null
          contacts?: number | null
          cta_ladder?: string | null
          list_source?: string | null
          meetings?: number | null
          name: string
          notes?: string | null
          offer?: string | null
          positive_replies?: number | null
          proof_used?: string | null
          replies?: number | null
          sender?: string | null
          sends?: number | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          companies?: number | null
          contacts?: number | null
          cta_ladder?: string | null
          list_source?: string | null
          meetings?: number | null
          name?: string
          notes?: string | null
          offer?: string | null
          positive_replies?: number | null
          proof_used?: string | null
          replies?: number | null
          sender?: string | null
          sends?: number | null
          status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      campaign_proof_approvals: {
        Row: {
          approved_at: string
          approved_by: string
          campaign_id: string
          proof_id: string
        }
        Insert: {
          approved_at?: string
          approved_by: string
          campaign_id: string
          proof_id: string
        }
        Update: {
          approved_at?: string
          approved_by?: string
          campaign_id?: string
          proof_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_proof_approvals_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "campaign_proof_approvals_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "campaign_proof_approvals_proof_id_fkey"
            columns: ["proof_id"]
            isOneToOne: false
            referencedRelation: "proof_bank"
            referencedColumns: ["proof_id"]
          },
        ]
      }
      campaigns: {
        Row: {
          campaign_id: string
          config: Json
          config_edited_at: string | null
          config_edited_by: string | null
          created_at: string
          name: string
          sender: string | null
          status: string
          updated_at: string
        }
        Insert: {
          campaign_id: string
          config?: Json
          config_edited_at?: string | null
          config_edited_by?: string | null
          created_at?: string
          name: string
          sender?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          config?: Json
          config_edited_at?: string | null
          config_edited_by?: string | null
          created_at?: string
          name?: string
          sender?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      client_files: {
        Row: {
          body: string
          name: string
          updated_at: string
        }
        Insert: {
          body: string
          name: string
          updated_at?: string
        }
        Update: {
          body?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          company_id: string
          domain: string
          first_seen_at: string
          hq_country: string | null
          name: string | null
          updated_at: string
        }
        Insert: {
          company_id?: string
          domain: string
          first_seen_at?: string
          hq_country?: string | null
          name?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          domain?: string
          first_seen_at?: string
          hq_country?: string | null
          name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          campaign_id: string
          company_id: string
          contact_id: string
          created_at: string
          email: string | null
          email_status: string | null
          full_name: string
          linkedin_url: string | null
          locked_batch_id: string | null
          persona: string | null
          removed_at: string | null
          removed_by: string | null
          removed_reason: string | null
          source: string
          title: string | null
          updated_at: string
        }
        Insert: {
          campaign_id: string
          company_id: string
          contact_id?: string
          created_at?: string
          email?: string | null
          email_status?: string | null
          full_name: string
          linkedin_url?: string | null
          locked_batch_id?: string | null
          persona?: string | null
          removed_at?: string | null
          removed_by?: string | null
          removed_reason?: string | null
          source?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          company_id?: string
          contact_id?: string
          created_at?: string
          email?: string | null
          email_status?: string | null
          full_name?: string
          linkedin_url?: string | null
          locked_batch_id?: string | null
          persona?: string | null
          removed_at?: string | null
          removed_by?: string | null
          removed_reason?: string | null
          source?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "contacts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "contacts_locked_batch_id_fkey"
            columns: ["locked_batch_id"]
            isOneToOne: false
            referencedRelation: "export_batches"
            referencedColumns: ["batch_id"]
          },
        ]
      }
      diagnoses: {
        Row: {
          campaign_id: string
          company_id: string
          context_modifiers: string[]
          created_at: string
          evidence_ids: string[]
          lead_persona: string | null
          model: string | null
          pain_id: number | null
          rationale: string | null
          score: number
          tier: string
          timing_score: number
          timing_signals: string[]
          unmatched_notes: string | null
          updated_at: string
        }
        Insert: {
          campaign_id: string
          company_id: string
          context_modifiers?: string[]
          created_at?: string
          evidence_ids?: string[]
          lead_persona?: string | null
          model?: string | null
          pain_id?: number | null
          rationale?: string | null
          score?: number
          tier: string
          timing_score?: number
          timing_signals?: string[]
          unmatched_notes?: string | null
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          company_id?: string
          context_modifiers?: string[]
          created_at?: string
          evidence_ids?: string[]
          lead_persona?: string | null
          model?: string | null
          pain_id?: number | null
          rationale?: string | null
          score?: number
          tier?: string
          timing_score?: number
          timing_signals?: string[]
          unmatched_notes?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnoses_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "diagnoses_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "diagnoses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "diagnoses_pain_id_fkey"
            columns: ["pain_id"]
            isOneToOne: false
            referencedRelation: "pain_library"
            referencedColumns: ["pain_id"]
          },
        ]
      }
      draft_revisions: {
        Row: {
          author: string
          body: string
          created_at: string
          draft_id: string
          kind: string
          revision_id: string
          subject: string | null
        }
        Insert: {
          author: string
          body: string
          created_at?: string
          draft_id: string
          kind: string
          revision_id?: string
          subject?: string | null
        }
        Update: {
          author?: string
          body?: string
          created_at?: string
          draft_id?: string
          kind?: string
          revision_id?: string
          subject?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "draft_revisions_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "drafts"
            referencedColumns: ["draft_id"]
          },
        ]
      }
      drafts: {
        Row: {
          approved: boolean
          approved_at: string | null
          approved_by: string | null
          body: string
          campaign_id: string
          channel: string
          company_id: string
          contact_id: string | null
          created_at: string
          draft_id: string
          human_edited: boolean
          proof_id: string | null
          qa_errors: string[]
          qa_passed: boolean | null
          recipe_hash: string | null
          step: number
          subject: string | null
          suggested_at: string | null
          suggested_body: string | null
          suggested_proof_id: string | null
          suggested_recipe_hash: string | null
          suggested_subject: string | null
          updated_at: string
          word_count: number | null
        }
        Insert: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          body: string
          campaign_id: string
          channel: string
          company_id: string
          contact_id?: string | null
          created_at?: string
          draft_id?: string
          human_edited?: boolean
          proof_id?: string | null
          qa_errors?: string[]
          qa_passed?: boolean | null
          recipe_hash?: string | null
          step: number
          subject?: string | null
          suggested_at?: string | null
          suggested_body?: string | null
          suggested_proof_id?: string | null
          suggested_recipe_hash?: string | null
          suggested_subject?: string | null
          updated_at?: string
          word_count?: number | null
        }
        Update: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          body?: string
          campaign_id?: string
          channel?: string
          company_id?: string
          contact_id?: string | null
          created_at?: string
          draft_id?: string
          human_edited?: boolean
          proof_id?: string | null
          qa_errors?: string[]
          qa_passed?: boolean | null
          recipe_hash?: string | null
          step?: number
          subject?: string | null
          suggested_at?: string | null
          suggested_body?: string | null
          suggested_proof_id?: string | null
          suggested_recipe_hash?: string | null
          suggested_subject?: string | null
          updated_at?: string
          word_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "drafts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "drafts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "drafts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "drafts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "drafts_proof_id_fkey"
            columns: ["proof_id"]
            isOneToOne: false
            referencedRelation: "proof_bank"
            referencedColumns: ["proof_id"]
          },
          {
            foreignKeyName: "drafts_suggested_proof_id_fkey"
            columns: ["suggested_proof_id"]
            isOneToOne: false
            referencedRelation: "proof_bank"
            referencedColumns: ["proof_id"]
          },
        ]
      }
      evidence: {
        Row: {
          campaign_id: string
          company_id: string
          created_at: string
          evidence_id: string
          pain_id: number
          quote: string
          signal_id: string
          snapshot_id: string | null
          url: string
          validated: boolean | null
          validated_at: string | null
          validation_note: string | null
          weight: string
        }
        Insert: {
          campaign_id: string
          company_id: string
          created_at?: string
          evidence_id?: string
          pain_id: number
          quote: string
          signal_id: string
          snapshot_id?: string | null
          url: string
          validated?: boolean | null
          validated_at?: string | null
          validation_note?: string | null
          weight: string
        }
        Update: {
          campaign_id?: string
          company_id?: string
          created_at?: string
          evidence_id?: string
          pain_id?: number
          quote?: string
          signal_id?: string
          snapshot_id?: string | null
          url?: string
          validated?: boolean | null
          validated_at?: string | null
          validation_note?: string | null
          weight?: string
        }
        Relationships: [
          {
            foreignKeyName: "evidence_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "evidence_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "evidence_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "evidence_pain_id_fkey"
            columns: ["pain_id"]
            isOneToOne: false
            referencedRelation: "pain_library"
            referencedColumns: ["pain_id"]
          },
          {
            foreignKeyName: "evidence_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "pain_signals"
            referencedColumns: ["signal_id"]
          },
          {
            foreignKeyName: "evidence_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "snapshots"
            referencedColumns: ["snapshot_id"]
          },
        ]
      }
      exclusions: {
        Row: {
          company: string
          domain: string
          reason: string
          scope: string
          verified: boolean
        }
        Insert: {
          company: string
          domain: string
          reason: string
          scope: string
          verified?: boolean
        }
        Update: {
          company?: string
          domain?: string
          reason?: string
          scope?: string
          verified?: boolean
        }
        Relationships: []
      }
      export_batches: {
        Row: {
          batch_id: string
          campaign_id: string
          created_at: string
          created_by: string
          destination: string
          left_out: Json
          row_count: number
          status: string
          target_id: string | null
          target_name: string | null
        }
        Insert: {
          batch_id?: string
          campaign_id: string
          created_at?: string
          created_by: string
          destination?: string
          left_out?: Json
          row_count: number
          status?: string
          target_id?: string | null
          target_name?: string | null
        }
        Update: {
          batch_id?: string
          campaign_id?: string
          created_at?: string
          created_by?: string
          destination?: string
          left_out?: Json
          row_count?: number
          status?: string
          target_id?: string | null
          target_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "export_batches_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "export_batches_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
        ]
      }
      export_rows: {
        Row: {
          batch_id: string
          contact_id: string | null
          draft_ids: string[]
          push_error: string | null
          remote_id: string | null
          row: Json
          row_id: string
        }
        Insert: {
          batch_id: string
          contact_id?: string | null
          draft_ids: string[]
          push_error?: string | null
          remote_id?: string | null
          row: Json
          row_id?: string
        }
        Update: {
          batch_id?: string
          contact_id?: string | null
          draft_ids?: string[]
          push_error?: string | null
          remote_id?: string | null
          row?: Json
          row_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "export_rows_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "export_batches"
            referencedColumns: ["batch_id"]
          },
          {
            foreignKeyName: "export_rows_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
        ]
      }
      fixed_costs: {
        Row: {
          monthly_usd: number
          note: string | null
          since: string
          tool: string
          until: string | null
        }
        Insert: {
          monthly_usd: number
          note?: string | null
          since: string
          tool: string
          until?: string | null
        }
        Update: {
          monthly_usd?: number
          note?: string | null
          since?: string
          tool?: string
          until?: string | null
        }
        Relationships: []
      }
      flags: {
        Row: {
          campaign_id: string
          company_id: string
          contact_id: string | null
          created_at: string
          created_by: string
          draft_id: string | null
          flag_id: string
          note: string
          resolution: string | null
          resolved_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          campaign_id: string
          company_id: string
          contact_id?: string | null
          created_at?: string
          created_by: string
          draft_id?: string | null
          flag_id?: string
          note: string
          resolution?: string | null
          resolved_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          company_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string
          draft_id?: string | null
          flag_id?: string
          note?: string
          resolution?: string | null
          resolved_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "flags_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "flags_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "flags_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "flags_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "flags_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "drafts"
            referencedColumns: ["draft_id"]
          },
        ]
      }
      historical_touches: {
        Row: {
          campaign_name: string
          company_name: string | null
          domain: string | null
          email: string | null
          first_name: string | null
          first_sent_at: string | null
          imported_at: string
          interested: boolean | null
          last_name: string | null
          last_sent_at: string | null
          lead_status: string | null
          linkedin_url: string | null
          replied: boolean | null
          sender: string | null
          source: string
          touch_id: string
        }
        Insert: {
          campaign_name: string
          company_name?: string | null
          domain?: string | null
          email?: string | null
          first_name?: string | null
          first_sent_at?: string | null
          imported_at?: string
          interested?: boolean | null
          last_name?: string | null
          last_sent_at?: string | null
          lead_status?: string | null
          linkedin_url?: string | null
          replied?: boolean | null
          sender?: string | null
          source?: string
          touch_id?: string
        }
        Update: {
          campaign_name?: string
          company_name?: string | null
          domain?: string | null
          email?: string | null
          first_name?: string | null
          first_sent_at?: string | null
          imported_at?: string
          interested?: boolean | null
          last_name?: string | null
          last_sent_at?: string | null
          lead_status?: string | null
          linkedin_url?: string | null
          replied?: boolean | null
          sender?: string | null
          source?: string
          touch_id?: string
        }
        Relationships: []
      }
      hubspot_links: {
        Row: {
          hash: string
          hubspot_id: string
          kind: string
          mud_key: string
          portal_id: string
          pushed_at: string
          pushed_by: string
        }
        Insert: {
          hash: string
          hubspot_id: string
          kind: string
          mud_key: string
          portal_id: string
          pushed_at?: string
          pushed_by: string
        }
        Update: {
          hash?: string
          hubspot_id?: string
          kind?: string
          mud_key?: string
          portal_id?: string
          pushed_at?: string
          pushed_by?: string
        }
        Relationships: []
      }
      integrations: {
        Row: {
          account_id: string
          account_name: string | null
          connected_at: string
          connected_by: string
          hint: string | null
          provider: string
          refresh_token: string
        }
        Insert: {
          account_id: string
          account_name?: string | null
          connected_at?: string
          connected_by: string
          hint?: string | null
          provider: string
          refresh_token: string
        }
        Update: {
          account_id?: string
          account_name?: string | null
          connected_at?: string
          connected_by?: string
          hint?: string | null
          provider?: string
          refresh_token?: string
        }
        Relationships: []
      }
      knowledge_pages: {
        Row: {
          body: Json
          slug: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          body: Json
          slug: string
          status: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: Json
          slug?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      learnings: {
        Row: {
          campaigns: string[]
          learning: string
          learning_id: string
          recorded_at: string
          scope: string
          status: string
        }
        Insert: {
          campaigns?: string[]
          learning: string
          learning_id: string
          recorded_at?: string
          scope: string
          status?: string
        }
        Update: {
          campaigns?: string[]
          learning?: string
          learning_id?: string
          recorded_at?: string
          scope?: string
          status?: string
        }
        Relationships: []
      }
      outcomes: {
        Row: {
          campaign_id: string
          company_id: string
          contact_id: string | null
          created_at: string
          draft_id: string | null
          meeting_booked: boolean
          notes: string | null
          outcome_id: string
          replied_at: string | null
          reply_type: string | null
          sent_at: string | null
          step: number | null
        }
        Insert: {
          campaign_id: string
          company_id: string
          contact_id?: string | null
          created_at?: string
          draft_id?: string | null
          meeting_booked?: boolean
          notes?: string | null
          outcome_id?: string
          replied_at?: string | null
          reply_type?: string | null
          sent_at?: string | null
          step?: number | null
        }
        Update: {
          campaign_id?: string
          company_id?: string
          contact_id?: string | null
          created_at?: string
          draft_id?: string | null
          meeting_booked?: boolean
          notes?: string | null
          outcome_id?: string
          replied_at?: string | null
          reply_type?: string | null
          sent_at?: string | null
          step?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "outcomes_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "outcomes_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "outcomes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "outcomes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["contact_id"]
          },
          {
            foreignKeyName: "outcomes_draft_id_fkey"
            columns: ["draft_id"]
            isOneToOne: false
            referencedRelation: "drafts"
            referencedColumns: ["draft_id"]
          },
        ]
      }
      pain_library: {
        Row: {
          active: boolean
          angle: string
          app_edited_at: string | null
          app_edited_by: string | null
          definition: string
          mechanism: string
          product_objects: string[]
          lead_personas: string[]
          name: string
          pain_id: number
          proof: string[]
          secondary_personas: string[]
          severity: number
          slug: string
        }
        Insert: {
          active?: boolean
          angle: string
          app_edited_at?: string | null
          app_edited_by?: string | null
          definition: string
          mechanism: string
          product_objects?: string[]
          lead_personas?: string[]
          name: string
          pain_id: number
          proof?: string[]
          secondary_personas?: string[]
          severity: number
          slug: string
        }
        Update: {
          active?: boolean
          angle?: string
          app_edited_at?: string | null
          app_edited_by?: string | null
          definition?: string
          mechanism?: string
          product_objects?: string[]
          lead_personas?: string[]
          name?: string
          pain_id?: number
          proof?: string[]
          secondary_personas?: string[]
          severity?: number
          slug?: string
        }
        Relationships: []
      }
      pain_signals: {
        Row: {
          active: boolean
          method: string
          pain_id: number
          requires: string[]
          signal: string
          signal_id: string
          source: string
          weight: string
        }
        Insert: {
          active?: boolean
          method: string
          pain_id: number
          requires?: string[]
          signal: string
          signal_id: string
          source: string
          weight: string
        }
        Update: {
          active?: boolean
          method?: string
          pain_id?: number
          requires?: string[]
          signal?: string
          signal_id?: string
          source?: string
          weight?: string
        }
        Relationships: [
          {
            foreignKeyName: "pain_signals_pain_id_fkey"
            columns: ["pain_id"]
            isOneToOne: false
            referencedRelation: "pain_library"
            referencedColumns: ["pain_id"]
          },
        ]
      }
      proof_bank: {
        Row: {
          customer: string
          is_fallback: boolean
          kind: string
          line: string
          pains: number[]
          proof_id: string
          reply_only: boolean
          scope: string[]
          source: string
          status: string
        }
        Insert: {
          customer: string
          is_fallback?: boolean
          kind?: string
          line: string
          pains?: number[]
          proof_id: string
          reply_only?: boolean
          scope?: string[]
          source: string
          status: string
        }
        Update: {
          customer?: string
          is_fallback?: boolean
          kind?: string
          line?: string
          pains?: number[]
          proof_id?: string
          reply_only?: boolean
          scope?: string[]
          source?: string
          status?: string
        }
        Relationships: []
      }
      provider_calls: {
        Row: {
          call_id: string
          called_at: string
          campaign_id: string | null
          company_id: string | null
          cost_usd: number
          endpoint: string
          error: string | null
          http_status: number | null
          ok: boolean
          provider: string
          provider_run_id: string | null
          served_by: string | null
          stage: string | null
        }
        Insert: {
          call_id?: string
          called_at?: string
          campaign_id?: string | null
          company_id?: string | null
          cost_usd?: number
          endpoint: string
          error?: string | null
          http_status?: number | null
          ok: boolean
          provider: string
          provider_run_id?: string | null
          served_by?: string | null
          stage?: string | null
        }
        Update: {
          call_id?: string
          called_at?: string
          campaign_id?: string | null
          company_id?: string | null
          cost_usd?: number
          endpoint?: string
          error?: string | null
          http_status?: number | null
          ok?: boolean
          provider?: string
          provider_run_id?: string | null
          served_by?: string | null
          stage?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_calls_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "provider_calls_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "provider_calls_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
        ]
      }
      run_items: {
        Row: {
          company_id: string
          cost_usd: number
          error: string | null
          finished_at: string | null
          outcome: string | null
          position: number
          run_id: string
          started_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          company_id: string
          cost_usd?: number
          error?: string | null
          finished_at?: string | null
          outcome?: string | null
          position: number
          run_id: string
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          cost_usd?: number
          error?: string | null
          finished_at?: string | null
          outcome?: string | null
          position?: number
          run_id?: string
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "run_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "runs"
            referencedColumns: ["run_id"]
          },
          {
            foreignKeyName: "run_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "v_cell_runs"
            referencedColumns: ["run_id"]
          },
        ]
      }
      runs: {
        Row: {
          campaign_id: string
          cost_usd: number
          created_at: string
          done: number
          failed: number
          finished_at: string | null
          model: string
          recipe_hash: string
          requested_by: string
          run_id: string
          scope_label: string
          status: string
          step: number
          stop_reason: string | null
          total: number
        }
        Insert: {
          campaign_id: string
          cost_usd?: number
          created_at?: string
          done?: number
          failed?: number
          finished_at?: string | null
          model: string
          recipe_hash: string
          requested_by: string
          run_id?: string
          scope_label: string
          status?: string
          step: number
          stop_reason?: string | null
          total: number
        }
        Update: {
          campaign_id?: string
          cost_usd?: number
          created_at?: string
          done?: number
          failed?: number
          finished_at?: string | null
          model?: string
          recipe_hash?: string
          requested_by?: string
          run_id?: string
          scope_label?: string
          status?: string
          step?: number
          stop_reason?: string | null
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "runs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "runs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
        ]
      }
      snapshots: {
        Row: {
          company_id: string
          content: string | null
          content_hash: string | null
          cost_usd: number | null
          error: string | null
          fetched_at: string
          ok: boolean
          provider: string
          provider_endpoint: string | null
          provider_run_id: string | null
          snapshot_id: string
          source: string
          url: string | null
        }
        Insert: {
          company_id: string
          content?: string | null
          content_hash?: string | null
          cost_usd?: number | null
          error?: string | null
          fetched_at?: string
          ok?: boolean
          provider: string
          provider_endpoint?: string | null
          provider_run_id?: string | null
          snapshot_id?: string
          source: string
          url?: string | null
        }
        Update: {
          company_id?: string
          content?: string | null
          content_hash?: string | null
          cost_usd?: number | null
          error?: string | null
          fetched_at?: string
          ok?: boolean
          provider?: string
          provider_endpoint?: string | null
          provider_run_id?: string | null
          snapshot_id?: string
          source?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
        ]
      }
      step_edits: {
        Row: {
          after: Json
          before: Json
          campaign_id: string
          edit_id: number
          edited_at: string
          edited_by: string
          step: number
        }
        Insert: {
          after: Json
          before: Json
          campaign_id: string
          edit_id?: never
          edited_at?: string
          edited_by: string
          step: number
        }
        Update: {
          after?: Json
          before?: Json
          campaign_id?: string
          edit_id?: never
          edited_at?: string
          edited_by?: string
          step?: number
        }
        Relationships: [
          {
            foreignKeyName: "step_edits_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "step_edits_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
        ]
      }
      table_views: {
        Row: {
          created_at: string
          created_by: string
          name: string
          state: Json
          table_key: string
          updated_at: string
          view_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          name: string
          state: Json
          table_key: string
          updated_at?: string
          view_id?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          name?: string
          state?: Json
          table_key?: string
          updated_at?: string
          view_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      v_campaign_board: {
        Row: {
          campaign_id: string | null
          companies: number | null
          status: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_companies_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "campaign_companies_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
        ]
      }
      v_campaign_cost: {
        Row: {
          campaign_id: string | null
          companies: number | null
          cost_per_contact_usd: number | null
          total_cost_usd: number | null
          verified_contacts: number | null
        }
        Relationships: []
      }
      v_campaign_cost_by_stage: {
        Row: {
          calls: number | null
          campaign_id: string | null
          cost_usd: number | null
          first_call_at: string | null
          ok_calls: number | null
          provider: string | null
          stage: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_calls_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "provider_calls_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
        ]
      }
      v_outreach: {
        Row: {
          campaign_name: string | null
          channel: string | null
          interested: number | null
          month: string | null
          people: number | null
          replied: number | null
        }
        Relationships: []
      }
      v_campaign_scoreboard: {
        Row: {
          campaign_id: string | null
          companies: number | null
          meetings: number | null
          name: string | null
          offer: string | null
          origin: string | null
          positive_replies: number | null
          replies: number | null
          sends: number | null
          status: string | null
        }
        Relationships: []
      }
      v_cell_runs: {
        Row: {
          campaign_id: string | null
          company_id: string | null
          error: string | null
          finished_at: string | null
          model: string | null
          outcome: string | null
          run_id: string | null
          status: string | null
          step: number | null
        }
        Relationships: [
          {
            foreignKeyName: "run_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["company_id"]
          },
          {
            foreignKeyName: "runs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "runs_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
        ]
      }
      v_cost_lines: {
        Row: {
          calls: number | null
          campaign_id: string | null
          cost_usd: number | null
          day: string | null
          empty_calls: number | null
          empty_cost_usd: number | null
          endpoint: string | null
          failed_cost_usd: number | null
          first_call_at: string | null
          last_call_at: string | null
          ok_calls: number | null
          provider: string | null
          stage: string | null
          stopped_calls: number | null
          stopped_cost_usd: number | null
          week: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_calls_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "provider_calls_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
        ]
      }
      v_pain_performance: {
        Row: {
          campaign_id: string | null
          companies_diagnosed: number | null
          companies_meetings: number | null
          companies_positive: number | null
          companies_replied: number | null
          companies_sent: number | null
          pain_id: number | null
          pain_name: string | null
          tier: string | null
        }
        Relationships: [
          {
            foreignKeyName: "diagnoses_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "diagnoses_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "diagnoses_pain_id_fkey"
            columns: ["pain_id"]
            isOneToOne: false
            referencedRelation: "pain_library"
            referencedColumns: ["pain_id"]
          },
        ]
      }
      v_provider_performance: {
        Row: {
          avg_cost_usd: number | null
          calls: number | null
          endpoint: string | null
          provider: string | null
          stage: string | null
          success_rate: number | null
          total_cost_usd: number | null
        }
        Relationships: []
      }
      v_recent_touches: {
        Row: {
          campaigns: string[] | null
          domain: string | null
          last_touched_at: string | null
          touches: number | null
        }
        Relationships: []
      }
      v_signal_hit_rate: {
        Row: {
          campaign_id: string | null
          failed_validation: number | null
          hits: number | null
          pain_id: number | null
          signal: string | null
          signal_id: string | null
          validated_hits: number | null
        }
        Relationships: [
          {
            foreignKeyName: "evidence_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "evidence_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "v_campaign_cost"
            referencedColumns: ["campaign_id"]
          },
          {
            foreignKeyName: "evidence_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "pain_signals"
            referencedColumns: ["signal_id"]
          },
          {
            foreignKeyName: "pain_signals_pain_id_fkey"
            columns: ["pain_id"]
            isOneToOne: false
            referencedRelation: "pain_library"
            referencedColumns: ["pain_id"]
          },
        ]
      }
    }
    Functions: {
      app_role: { Args: never; Returns: string }
      claim_run_item: {
        Args: never
        Returns: {
          claimed_company: string
          claimed_run: string
        }[]
      }
      client_product: { Args: never; Returns: string }
      export_batch: {
        Args: {
          p_by: string
          p_campaign: string
          p_destination: string
          p_left_out: Json
          p_rows: Json
          p_status: string
        }
        Returns: string
      }
      finish_push: {
        Args: {
          p_batch: string
          p_results: Json
          p_target_id: string
          p_target_name: string
        }
        Returns: undefined
      }
      finish_run_item: {
        Args: {
          p_company: string
          p_cost: number
          p_error: string
          p_outcome: string
          p_run: string
          p_status: string
        }
        Returns: undefined
      }
      linkedin_key: { Args: { url: string }; Returns: string }
      linkedin_keys_for_test: { Args: { p_urls: string[] }; Returns: string[] }
      linkedin_touches: {
        Args: { p_keys: string[] }
        Returns: {
          campaign_name: string
          email: string
          first_sent_at: string
          imported_at: string
          last_sent_at: string
          linkedin_url: string
        }[]
      }
      log_app_error: {
        Args: {
          p_detail: string
          p_message: string
          p_path: string
          p_source: string
          p_user: string
        }
        Returns: undefined
      }
      requeue_stale_run_items: { Args: { p_minutes: number }; Returns: number }
      save_pain_from_app: {
        Args: { p_by: string; p_pain: Json }
        Returns: number
      }
      save_step_from_app: {
        Args: {
          p_by: string
          p_campaign: string
          p_model: string
          p_step: number
          p_structure: string
          p_word_cap: number
        }
        Returns: undefined
      }
      stop_run: {
        Args: { p_reason: string; p_run: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
