export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      admin_audit: {
        Row: {
          action: string;
          actor: string | null;
          created_at: string;
          detail: Json;
          id: number;
          target: string | null;
        };
        Insert: {
          action: string;
          actor?: string | null;
          created_at?: string;
          detail?: Json;
          id?: never;
          target?: string | null;
        };
        Update: {
          action?: string;
          actor?: string | null;
          created_at?: string;
          detail?: Json;
          id?: never;
          target?: string | null;
        };
        Relationships: [];
      };
      app_admins: {
        Row: {
          created_at: string;
          role: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          role: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      billing_events: {
        Row: {
          received_at: string;
          result: string;
          type: string;
          webhook_id: string;
        };
        Insert: {
          received_at?: string;
          result: string;
          type: string;
          webhook_id: string;
        };
        Update: {
          received_at?: string;
          result?: string;
          type?: string;
          webhook_id?: string;
        };
        Relationships: [];
      };
      billing_settings: {
        Row: {
          changed_at: string;
          id: boolean;
          live: boolean;
        };
        Insert: {
          changed_at?: string;
          id?: boolean;
          live?: boolean;
        };
        Update: {
          changed_at?: string;
          id?: boolean;
          live?: boolean;
        };
        Relationships: [];
      };
      brand_ai_usage: {
        Row: {
          created_at: string;
          id: number;
          model: string;
          ms: number;
          ok: boolean;
          purpose: string;
          tokens_in: number;
          tokens_out: number;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: never;
          model: string;
          ms: number;
          ok: boolean;
          purpose: string;
          tokens_in: number;
          tokens_out: number;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          model?: string;
          ms?: number;
          ok?: boolean;
          purpose?: string;
          tokens_in?: number;
          tokens_out?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      brand_analyses: {
        Row: {
          content: Json;
          created_at: string;
          id: string;
          inputs: Json;
          kind: string;
          model: string;
          prompt_version: number;
          user_id: string;
        };
        Insert: {
          content: Json;
          created_at?: string;
          id?: string;
          inputs: Json;
          kind: string;
          model: string;
          prompt_version: number;
          user_id: string;
        };
        Update: {
          content?: Json;
          created_at?: string;
          id?: string;
          inputs?: Json;
          kind?: string;
          model?: string;
          prompt_version?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      brand_book_sections_jobs: {
        Row: {
          attempts: number;
          book_id: string;
          error: string | null;
          section: Json | null;
          section_key: string;
          status: string;
          updated_at: string;
        };
        Insert: {
          attempts?: number;
          book_id: string;
          error?: string | null;
          section?: Json | null;
          section_key: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          book_id?: string;
          error?: string | null;
          section?: Json | null;
          section_key?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_book_sections_jobs_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'brand_books';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_book_versions: {
        Row: {
          book_id: string;
          created_at: string;
          id: string;
          sections: Json;
          source: string;
        };
        Insert: {
          book_id: string;
          created_at?: string;
          id?: string;
          sections: Json;
          source: string;
        };
        Update: {
          book_id?: string;
          created_at?: string;
          id?: string;
          sections?: Json;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_book_versions_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'brand_books';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_books: {
        Row: {
          created_at: string;
          current_version_id: string | null;
          id: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          current_version_id?: string | null;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          current_version_id?: string | null;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_books_current_version_id_fkey';
            columns: ['current_version_id'];
            isOneToOne: false;
            referencedRelation: 'brand_book_versions';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_coach_conversations: {
        Row: {
          created_at: string;
          id: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          title: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      brand_coach_messages: {
        Row: {
          content: string;
          conversation_id: string | null;
          created_at: string;
          id: string;
          in_domain: boolean | null;
          role: string;
          user_id: string;
        };
        Insert: {
          content: string;
          conversation_id?: string | null;
          created_at?: string;
          id?: string;
          in_domain?: boolean | null;
          role: string;
          user_id?: string;
        };
        Update: {
          content?: string;
          conversation_id?: string | null;
          created_at?: string;
          id?: string;
          in_domain?: boolean | null;
          role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_coach_messages_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'brand_coach_conversations';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_consents: {
        Row: {
          adult: boolean;
          end_reason: string | null;
          ended_at: string | null;
          given_at: string;
          id: string;
          scope: string;
          user_id: string;
          version: string;
        };
        Insert: {
          adult: boolean;
          end_reason?: string | null;
          ended_at?: string | null;
          given_at?: string;
          id?: string;
          scope: string;
          user_id: string;
          version: string;
        };
        Update: {
          adult?: boolean;
          end_reason?: string | null;
          ended_at?: string | null;
          given_at?: string;
          id?: string;
          scope?: string;
          user_id?: string;
          version?: string;
        };
        Relationships: [];
      };
      brand_events: {
        Row: {
          created_at: string;
          detail: Json;
          id: number;
          kind: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          detail?: Json;
          id?: never;
          kind: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          detail?: Json;
          id?: never;
          kind?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      brand_instruments: {
        Row: {
          active: boolean;
          definition: Json;
          id: number;
          key: string;
          kind: string;
          schema_version: number;
          updated_at: string;
          version: number;
        };
        Insert: {
          active?: boolean;
          definition: Json;
          id?: never;
          key: string;
          kind: string;
          schema_version?: number;
          updated_at?: string;
          version: number;
        };
        Update: {
          active?: boolean;
          definition?: Json;
          id?: never;
          key?: string;
          kind?: string;
          schema_version?: number;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      brand_interview_turns: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          role: string;
          user_id: string;
        };
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          role: string;
          user_id?: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      brand_kb_entries: {
        Row: {
          body: string;
          fts: unknown;
          id: number;
          slug: string;
          sources: Json;
          tags: string[];
          title: string;
          updated_at: string;
          version: number;
        };
        Insert: {
          body: string;
          fts?: unknown;
          id?: never;
          slug: string;
          sources: Json;
          tags: string[];
          title: string;
          updated_at?: string;
          version: number;
        };
        Update: {
          body?: string;
          fts?: unknown;
          id?: never;
          slug?: string;
          sources?: Json;
          tags?: string[];
          title?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      brand_profiles: {
        Row: {
          career_stage: string | null;
          consent_at: string | null;
          consent_version: string | null;
          goal: string | null;
          role: string | null;
          stage: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          career_stage?: string | null;
          consent_at?: string | null;
          consent_version?: string | null;
          goal?: string | null;
          role?: string | null;
          stage?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          career_stage?: string | null;
          consent_at?: string | null;
          consent_version?: string | null;
          goal?: string | null;
          role?: string | null;
          stage?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      brand_prompts: {
        Row: {
          active: boolean;
          body: string;
          id: number;
          key: string;
          updated_at: string;
          version: number;
        };
        Insert: {
          active?: boolean;
          body: string;
          id?: never;
          key: string;
          updated_at?: string;
          version: number;
        };
        Update: {
          active?: boolean;
          body?: string;
          id?: never;
          key?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      brand_rater_forms: {
        Row: {
          active: boolean;
          definition: Json;
          id: number;
          key: string;
          updated_at: string;
          version: number;
        };
        Insert: {
          active?: boolean;
          definition: Json;
          id?: never;
          key: string;
          updated_at?: string;
          version: number;
        };
        Update: {
          active?: boolean;
          definition?: Json;
          id?: never;
          key?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      brand_rater_invites: {
        Row: {
          closed_at: string | null;
          created_at: string;
          expires_at: string;
          form_id: number;
          id: string;
          label: string | null;
          made_seq: number;
          round_id: string;
          shown_name: string;
          status: string;
          token_hash: string;
          user_id: string;
        };
        Insert: {
          closed_at?: string | null;
          created_at?: string;
          expires_at: string;
          form_id: number;
          id?: string;
          label?: string | null;
          made_seq?: never;
          round_id: string;
          shown_name: string;
          status?: string;
          token_hash: string;
          user_id: string;
        };
        Update: {
          closed_at?: string | null;
          created_at?: string;
          expires_at?: string;
          form_id?: number;
          id?: string;
          label?: string | null;
          made_seq?: never;
          round_id?: string;
          shown_name?: string;
          status?: string;
          token_hash?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_rater_invites_form_id_fkey';
            columns: ['form_id'];
            isOneToOne: false;
            referencedRelation: 'brand_rater_forms';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'brand_rater_invites_round_id_fkey';
            columns: ['round_id'];
            isOneToOne: false;
            referencedRelation: 'brand_rater_rounds';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_rater_responses: {
        Row: {
          answers: Json;
          created_at: string;
          invite_id: string;
          user_id: string;
        };
        Insert: {
          answers: Json;
          created_at?: string;
          invite_id: string;
          user_id: string;
        };
        Update: {
          answers?: Json;
          created_at?: string;
          invite_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_rater_responses_invite_id_fkey';
            columns: ['invite_id'];
            isOneToOne: true;
            referencedRelation: 'brand_rater_invites';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_rater_rounds: {
        Row: {
          closed_at: string | null;
          id: string;
          opened_at: string;
          seq: number;
          user_id: string;
        };
        Insert: {
          closed_at?: string | null;
          id?: string;
          opened_at?: string;
          seq?: never;
          user_id: string;
        };
        Update: {
          closed_at?: string | null;
          id?: string;
          opened_at?: string;
          seq?: never;
          user_id?: string;
        };
        Relationships: [];
      };
      brand_report_narratives: {
        Row: {
          content: Json;
          created_at: string;
          facts_digest: string;
          level: string;
          model: string;
          prompt_version: number;
          session_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          content: Json;
          created_at?: string;
          facts_digest: string;
          level: string;
          model: string;
          prompt_version: number;
          session_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          content?: Json;
          created_at?: string;
          facts_digest?: string;
          level?: string;
          model?: string;
          prompt_version?: number;
          session_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_report_narratives_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'brand_test_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_test_answers: {
        Row: {
          answered_at: string;
          item_key: string;
          session_id: string;
          value: Json;
        };
        Insert: {
          answered_at?: string;
          item_key: string;
          session_id: string;
          value: Json;
        };
        Update: {
          answered_at?: string;
          item_key?: string;
          session_id?: string;
          value?: Json;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_test_answers_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: false;
            referencedRelation: 'brand_test_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_test_results: {
        Row: {
          computed_at: string;
          scores: Json;
          session_id: string;
        };
        Insert: {
          computed_at?: string;
          scores: Json;
          session_id: string;
        };
        Update: {
          computed_at?: string;
          scores?: Json;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_test_results_session_id_fkey';
            columns: ['session_id'];
            isOneToOne: true;
            referencedRelation: 'brand_test_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      brand_test_sessions: {
        Row: {
          completed_at: string | null;
          id: string;
          instrument_id: number;
          level: string;
          started_at: string;
          status: string;
          user_id: string;
        };
        Insert: {
          completed_at?: string | null;
          id?: string;
          instrument_id: number;
          level?: string;
          started_at?: string;
          status?: string;
          user_id: string;
        };
        Update: {
          completed_at?: string | null;
          id?: string;
          instrument_id?: number;
          level?: string;
          started_at?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'brand_test_sessions_instrument_id_fkey';
            columns: ['instrument_id'];
            isOneToOne: false;
            referencedRelation: 'brand_instruments';
            referencedColumns: ['id'];
          },
        ];
      };
      daily_stats: {
        Row: {
          day: string;
          followers: number | null;
          following: number | null;
          likes_total: number | null;
          observed_posts: number;
          posted_posts: number;
          posted_quotes: number;
          posted_replies: number;
          posted_reposts: number;
          posts_total: number | null;
          posts_with_likes: number;
          received_likes: number;
          received_quotes: number;
          received_replies: number;
          received_reposts: number;
          received_views: number;
          removed_likes: number;
          removed_posts: number;
          removed_replies: number;
          removed_reposts: number;
          replies_with_likes: number;
          updated_at: string;
          user_id: string;
          x_handle: string;
        };
        Insert: {
          day: string;
          followers?: number | null;
          following?: number | null;
          likes_total?: number | null;
          observed_posts?: number;
          posted_posts?: number;
          posted_quotes?: number;
          posted_replies?: number;
          posted_reposts?: number;
          posts_total?: number | null;
          posts_with_likes?: number;
          received_likes?: number;
          received_quotes?: number;
          received_replies?: number;
          received_reposts?: number;
          received_views?: number;
          removed_likes?: number;
          removed_posts?: number;
          removed_replies?: number;
          removed_reposts?: number;
          replies_with_likes?: number;
          updated_at?: string;
          user_id: string;
          x_handle: string;
        };
        Update: {
          day?: string;
          followers?: number | null;
          following?: number | null;
          likes_total?: number | null;
          observed_posts?: number;
          posted_posts?: number;
          posted_quotes?: number;
          posted_replies?: number;
          posted_reposts?: number;
          posts_total?: number | null;
          posts_with_likes?: number;
          received_likes?: number;
          received_quotes?: number;
          received_replies?: number;
          received_reposts?: number;
          received_views?: number;
          removed_likes?: number;
          removed_posts?: number;
          removed_replies?: number;
          removed_reposts?: number;
          replies_with_likes?: number;
          updated_at?: string;
          user_id?: string;
          x_handle?: string;
        };
        Relationships: [];
      };
      daily_stats_choices: {
        Row: {
          changed_at: string;
          enabled: boolean;
          user_id: string;
        };
        Insert: {
          changed_at?: string;
          enabled?: boolean;
          user_id: string;
        };
        Update: {
          changed_at?: string;
          enabled?: boolean;
          user_id?: string;
        };
        Relationships: [];
      };
      device_pairings: {
        Row: {
          code_hash: string;
          expires_at: string;
          user_id: string;
        };
        Insert: {
          code_hash: string;
          expires_at: string;
          user_id: string;
        };
        Update: {
          code_hash?: string;
          expires_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      device_tokens: {
        Row: {
          device_id: string;
          last_used_at: string;
          token_hash: string;
        };
        Insert: {
          device_id: string;
          last_used_at?: string;
          token_hash: string;
        };
        Update: {
          device_id?: string;
          last_used_at?: string;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'device_tokens_device_id_fkey';
            columns: ['device_id'];
            isOneToOne: true;
            referencedRelation: 'devices';
            referencedColumns: ['id'];
          },
        ];
      };
      devices: {
        Row: {
          created_at: string;
          extension_version: string;
          id: string;
          last_seen_at: string;
          name: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          extension_version: string;
          id?: string;
          last_seen_at?: string;
          name: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          extension_version?: string;
          id?: string;
          last_seen_at?: string;
          name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      entitlements: {
        Row: {
          cancel_at_period_end: boolean;
          event_at: string;
          founding: boolean;
          polar_customer_id: string | null;
          polar_subscription_id: string | null;
          source: string;
          status: string;
          tier: string;
          updated_at: string;
          user_id: string;
          valid_until: string | null;
        };
        Insert: {
          cancel_at_period_end?: boolean;
          event_at: string;
          founding?: boolean;
          polar_customer_id?: string | null;
          polar_subscription_id?: string | null;
          source: string;
          status: string;
          tier: string;
          updated_at?: string;
          user_id: string;
          valid_until?: string | null;
        };
        Update: {
          cancel_at_period_end?: boolean;
          event_at?: string;
          founding?: boolean;
          polar_customer_id?: string | null;
          polar_subscription_id?: string | null;
          source?: string;
          status?: string;
          tier?: string;
          updated_at?: string;
          user_id?: string;
          valid_until?: string | null;
        };
        Relationships: [];
      };
      extension_releases: {
        Row: {
          published_at: string;
          security: boolean;
          version: string;
        };
        Insert: {
          published_at?: string;
          security?: boolean;
          version: string;
        };
        Update: {
          published_at?: string;
          security?: boolean;
          version?: string;
        };
        Relationships: [];
      };
      health_alert_levels: {
        Row: {
          alerted_at: string | null;
          alerted_level: number | null;
          level: number;
          user_id: string;
          x_handle: string;
        };
        Insert: {
          alerted_at?: string | null;
          alerted_level?: number | null;
          level: number;
          user_id: string;
          x_handle: string;
        };
        Update: {
          alerted_at?: string | null;
          alerted_level?: number | null;
          level?: number;
          user_id?: string;
          x_handle?: string;
        };
        Relationships: [];
      };
      health_alert_queue: {
        Row: {
          dropped_at: string | null;
          id: number;
          level: number;
          request_id: number | null;
          risen_at: string;
          sent_at: string | null;
          user_id: string;
          x_handle: string;
        };
        Insert: {
          dropped_at?: string | null;
          id?: never;
          level: number;
          request_id?: number | null;
          risen_at: string;
          sent_at?: string | null;
          user_id: string;
          x_handle: string;
        };
        Update: {
          dropped_at?: string | null;
          id?: never;
          level?: number;
          request_id?: number | null;
          risen_at?: string;
          sent_at?: string | null;
          user_id?: string;
          x_handle?: string;
        };
        Relationships: [];
      };
      health_alerts: {
        Row: {
          changed_at: string;
          enabled: boolean;
          last_sent_at: string | null;
          stop_token: string;
          user_id: string;
        };
        Insert: {
          changed_at?: string;
          enabled?: boolean;
          last_sent_at?: string | null;
          stop_token?: string;
          user_id: string;
        };
        Update: {
          changed_at?: string;
          enabled?: boolean;
          last_sent_at?: string | null;
          stop_token?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      jobs: {
        Row: {
          created_at: string;
          device_id: string;
          done: number;
          failed: number;
          finished_at: string | null;
          id: string;
          kind: string;
          local_id: string;
          matched: number;
          phase: string;
          risk_level: number | null;
          scanned: number;
          skipped: number;
          started_at: string | null;
          state: string;
          state_reason: string;
          title: string;
          updated_at: string;
          user_id: string;
          x_handle: string;
        };
        Insert: {
          created_at?: string;
          device_id: string;
          done?: number;
          failed?: number;
          finished_at?: string | null;
          id?: string;
          kind: string;
          local_id: string;
          matched?: number;
          phase?: string;
          risk_level?: number | null;
          scanned?: number;
          skipped?: number;
          started_at?: string | null;
          state: string;
          state_reason?: string;
          title: string;
          updated_at?: string;
          user_id?: string;
          x_handle: string;
        };
        Update: {
          created_at?: string;
          device_id?: string;
          done?: number;
          failed?: number;
          finished_at?: string | null;
          id?: string;
          kind?: string;
          local_id?: string;
          matched?: number;
          phase?: string;
          risk_level?: number | null;
          scanned?: number;
          skipped?: number;
          started_at?: string | null;
          state?: string;
          state_reason?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
          x_handle?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'jobs_device_id_fkey';
            columns: ['device_id'];
            isOneToOne: false;
            referencedRelation: 'devices';
            referencedColumns: ['id'];
          },
        ];
      };
      my_cloud_sessions: {
        Row: {
          created_at: string;
          key_version: number;
          sealed: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          key_version: number;
          sealed: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          key_version?: number;
          sealed?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      my_cloud_unlocks: {
        Row: {
          at: string;
          id: number;
          user_id: string;
        };
        Insert: {
          at?: string;
          id?: never;
          user_id: string;
        };
        Update: {
          at?: string;
          id?: never;
          user_id?: string;
        };
        Relationships: [];
      };
      product_document_publications: {
        Row: {
          published_at: string;
          slug: string;
        };
        Insert: {
          published_at?: string;
          slug: string;
        };
        Update: {
          published_at?: string;
          slug?: string;
        };
        Relationships: [];
      };
      product_documents: {
        Row: {
          created_at: string;
          created_by: string | null;
          html: string;
          id: number;
          slug: string;
          title: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          html: string;
          id?: never;
          slug: string;
          title: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          html?: string;
          id?: never;
          slug?: string;
          title?: string;
        };
        Relationships: [];
      };
      product_plan: {
        Row: {
          data: Json;
          id: boolean;
          updated_at: string;
        };
        Insert: {
          data: Json;
          id?: boolean;
          updated_at?: string;
        };
        Update: {
          data?: Json;
          id?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      weekly_emails: {
        Row: {
          changed_at: string;
          enabled: boolean;
          last_sent_at: string | null;
          stop_token: string;
          user_id: string;
        };
        Insert: {
          changed_at?: string;
          enabled?: boolean;
          last_sent_at?: string | null;
          stop_token?: string;
          user_id: string;
        };
        Update: {
          changed_at?: string;
          enabled?: boolean;
          last_sent_at?: string | null;
          stop_token?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_audit_log: { Args: { page_size?: number }; Returns: Json };
      admin_brand_answers: { Args: { session_id: string }; Returns: Json };
      admin_brand_funnel: { Args: never; Returns: Json };
      admin_brand_raters: { Args: { target: string }; Returns: Json };
      admin_brand_user: { Args: { target: string }; Returns: Json };
      admin_brand_users: {
        Args: {
          page_index?: number;
          page_size?: number;
          search?: string;
          stage?: string;
        };
        Returns: Json;
      };
      admin_delete_user: { Args: { target: string }; Returns: undefined };
      admin_overview: { Args: never; Returns: Json };
      admin_set_banned: {
        Args: { banned: boolean; target: string };
        Returns: undefined;
      };
      admin_sign_out_user: { Args: { target: string }; Returns: number };
      admin_user: { Args: { target: string }; Returns: Json };
      admin_users: {
        Args: {
          descending?: boolean;
          page_index?: number;
          page_size?: number;
          search?: string;
          sort?: string;
          stage?: string;
        };
        Returns: Json;
      };
      apply_billing_event: {
        Args: {
          cancel_at_period_end?: boolean;
          event_at: string;
          event_type: string;
          founding?: boolean;
          polar_customer_id?: string;
          polar_subscription_id?: string;
          source: string;
          status: string;
          tier: string;
          user_id: string;
          valid_until: string;
          webhook_id: string;
        };
        Returns: string;
      };
      billing_live: { Args: never; Returns: boolean };
      brand_active_instruments: { Args: never; Returns: Json };
      brand_advanced_access: { Args: { target: string }; Returns: string };
      brand_ai_calls_today: { Args: never; Returns: number };
      brand_book_fonts: { Args: never; Returns: string[] };
      brand_book_section_keys: { Args: never; Returns: string[] };
      brand_caller: { Args: never; Returns: string };
      brand_complete_test: { Args: { session_id: string }; Returns: Json };
      brand_complete_test_v2: { Args: { session_id: string }; Returns: string };
      brand_consent_active: {
        Args: { scope: string; target: string };
        Returns: boolean;
      };
      brand_consent_scope_ok: { Args: { scope: string }; Returns: boolean };
      brand_continue_advanced: {
        Args: { session_id: string };
        Returns: undefined;
      };
      brand_delete_my_data: { Args: never; Returns: undefined };
      brand_end_consents: {
        Args: {
          prefix?: string;
          reason: string;
          scope?: string;
          target: string;
        };
        Returns: undefined;
      };
      brand_event_stage: { Args: { kind: string }; Returns: string };
      brand_export_my_data: { Args: never; Returns: Json };
      brand_finish_book: { Args: { book_id: string }; Returns: string };
      brand_give_consent: {
        Args: { adult: boolean; scope: string; version: string };
        Returns: string;
      };
      brand_instrument: { Args: { key: string }; Returns: Json };
      brand_kb_search: {
        Args: { max_entries?: number; query?: string; tags?: string[] };
        Returns: Json;
      };
      brand_last_activity: { Args: { target: string }; Returns: string };
      brand_log_ai_usage: {
        Args: {
          model: string;
          ms: number;
          ok: boolean;
          purpose: string;
          tokens_in: number;
          tokens_out: number;
        };
        Returns: number;
      };
      brand_log_event: {
        Args: { detail?: Json; kind: string; target: string };
        Returns: string;
      };
      brand_my_consents: { Args: never; Returns: Json };
      brand_my_test_v2: { Args: { key: string }; Returns: Json };
      brand_own_book: {
        Args: { book: string; caller: string };
        Returns: undefined;
      };
      brand_prompt: { Args: { key: string }; Returns: Json };
      brand_public_instrument: { Args: { definition: Json }; Returns: Json };
      brand_public_instrument_v2: { Args: { definition: Json }; Returns: Json };
      brand_public_part_v2: {
        Args: { parent_level: string; part: Json };
        Returns: Json;
      };
      brand_queue_book: { Args: { book_id: string }; Returns: undefined };
      brand_rater_aggregate: { Args: { target: string }; Returns: Json };
      brand_rater_answers_problem: {
        Args: { answers: Json; form: Json };
        Returns: string;
      };
      brand_rater_close_round: { Args: never; Returns: Json };
      brand_rater_closed_round: { Args: { target: string }; Returns: string };
      brand_rater_int: {
        Args: { high: number; low: number; value: Json };
        Returns: boolean;
      };
      brand_rater_invite: {
        Args: { how_many: number; labels?: string[]; shown_name: string };
        Returns: Json;
      };
      brand_rater_invite_by_token: {
        Args: { token: string };
        Returns: {
          closed_at: string | null;
          created_at: string;
          expires_at: string;
          form_id: number;
          id: string;
          label: string | null;
          made_seq: number;
          round_id: string;
          shown_name: string;
          status: string;
          token_hash: string;
          user_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'brand_rater_invites';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      brand_rater_links: { Args: { target: string }; Returns: Json };
      brand_rater_minimum: { Args: never; Returns: number };
      brand_rater_only_keys: {
        Args: { allowed: string[]; obj: Json };
        Returns: boolean;
      };
      brand_rater_open: { Args: { token: string }; Returns: Json };
      brand_rater_open_round: { Args: { target: string }; Returns: string };
      brand_rater_overview: { Args: never; Returns: Json };
      brand_rater_pool: { Args: { target: string }; Returns: Json[] };
      brand_rater_public_form: { Args: { definition: Json }; Returns: Json };
      brand_rater_results: { Args: never; Returns: Json };
      brand_rater_revoke: { Args: { invite_id: string }; Returns: undefined };
      brand_rater_round_answers: { Args: { round_id: string }; Returns: number };
      brand_rater_round_links: { Args: { round_id: string }; Returns: Json };
      brand_rater_state: {
        Args: { expires_at: string; status: string };
        Returns: string;
      };
      brand_rater_submit: {
        Args: { adult: boolean; answers: Json; token: string };
        Returns: undefined;
      };
      brand_rater_text: {
        Args: { high: number; low: number; value: Json };
        Returns: boolean;
      };
      brand_rater_valid_options: {
        Args: { high: number; low: number; options: Json };
        Returns: boolean;
      };
      brand_rater_valid_scale: { Args: { scale: Json }; Returns: boolean };
      brand_rater_withdraw: { Args: { token: string }; Returns: boolean };
      brand_record_event: {
        Args: { detail?: Json; kind: string };
        Returns: string;
      };
      brand_restore_book_version: {
        Args: { version_id: string };
        Returns: string;
      };
      brand_result_input_v2: { Args: { key: string }; Returns: Json };
      brand_save_analysis: {
        Args: {
          content: Json;
          inputs: Json;
          kind: string;
          model: string;
          prompt_version: number;
        };
        Returns: string;
      };
      brand_save_book_version: {
        Args: { book_id: string; sections: Json };
        Returns: string;
      };
      brand_save_report_narrative: {
        Args: {
          content: Json;
          facts_digest: string;
          level: string;
          model: string;
          prompt_version: number;
          session_id: string;
        };
        Returns: undefined;
      };
      brand_score_session: { Args: { target_session: string }; Returns: Json };
      brand_stage_rank: { Args: { stage: string }; Returns: number };
      brand_stages: { Args: never; Returns: string[] };
      brand_start: {
        Args: {
          career_stage: string;
          consent_version: string;
          goal: string;
          role: string;
        };
        Returns: string;
      };
      brand_start_test: { Args: { key: string }; Returns: string };
      brand_start_test_v2: { Args: { key: string }; Returns: string };
      brand_test_session: { Args: { session_id: string }; Returns: Json };
      brand_tests_v2: { Args: never; Returns: Json };
      brand_update_section_job: {
        Args: {
          book_id: string;
          error?: string;
          section?: Json;
          section_key: string;
          status: string;
        };
        Returns: undefined;
      };
      brand_v2_asked: { Args: { level: string; own: string }; Returns: boolean };
      brand_v2_checked_answer: {
        Args: {
          answer_key: string;
          answers: Json;
          definition: Json;
          level: string;
          value: Json;
        };
        Returns: Json;
      };
      brand_v2_checked_item: {
        Args: {
          answer_key: string;
          answers: Json;
          level: string;
          located: Json;
          value: Json;
        };
        Returns: Json;
      };
      brand_v2_checked_rank: {
        Args: {
          answers: Json;
          level: string;
          own: string;
          part: Json;
          value: Json;
        };
        Returns: Json;
      };
      brand_v2_done: {
        Args: {
          answer_key: string;
          answers: Json;
          definition: Json;
          level: string;
        };
        Returns: boolean;
      };
      brand_v2_entries: { Args: { part: Json }; Returns: Json };
      brand_v2_gate_open: {
        Args: { answers: Json; gated: Json; need_mood: boolean };
        Returns: boolean;
      };
      brand_v2_gated_keys: {
        Args: { definition: Json; section_key?: string };
        Returns: string[];
      };
      brand_v2_key_words: {
        Args: { answer_key: string; definition: Json };
        Returns: Json;
      };
      brand_v2_level_keys: {
        Args: { definition: Json; level: string };
        Returns: string[];
      };
      brand_v2_locate: {
        Args: { answer_key: string; definition: Json };
        Returns: Json;
      };
      brand_v2_object_keys: { Args: { value: Json }; Returns: string[] };
      brand_v2_on_scale: {
        Args: { scale: Json; unknown_allowed?: boolean; value: Json };
        Returns: boolean;
      };
      brand_v2_rank_count: {
        Args: { level: string; part: Json };
        Returns: number;
      };
      brand_v2_refuse: { Args: { hint: string }; Returns: undefined };
      brand_v2_simple_keys: {
        Args: { level: string; parent_level: string; part: Json };
        Returns: string[];
      };
      brand_v2_withheld: {
        Args: { answer_key: string; definition: Json; value: Json };
        Returns: string;
      };
      brand_valid_book: { Args: { sections: Json }; Returns: boolean };
      brand_valid_instrument_v2: {
        Args: { definition: Json; key: string; version: number };
        Returns: boolean;
      };
      brand_valid_part_v2: {
        Args: { nested: boolean; part: Json };
        Returns: boolean;
      };
      brand_valid_rater_form: { Args: { definition: Json }; Returns: boolean };
      brand_valid_section: {
        Args: { expected?: string; section: Json };
        Returns: boolean;
      };
      brand_valid_text: { Args: { value: Json }; Returns: boolean };
      brand_withdraw_consent: { Args: { scope: string }; Returns: boolean };
      choose_daily_stats: {
        Args: { enabled: boolean; owner: string };
        Returns: boolean;
      };
      create_pairing_code: {
        Args: never;
        Returns: {
          code: string;
          expires_at: string;
        }[];
      };
      daily_stats_columns: { Args: never; Returns: string[] };
      delete_account: { Args: never; Returns: undefined };
      device_for_token: {
        Args: { token: string };
        Returns: {
          created_at: string;
          extension_version: string;
          id: string;
          last_seen_at: string;
          name: string;
          user_id: string;
        };
        SetofOptions: {
          from: '*';
          to: 'devices';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      device_report: {
        Args: { jobs?: Json; token: string; version: string };
        Returns: Json;
      };
      device_report_stats: {
        Args: { rows: Json; token: string };
        Returns: number;
      };
      device_set_daily_stats: {
        Args: { enabled: boolean; token: string };
        Returns: boolean;
      };
      entitlement_of: { Args: { owner: string }; Returns: Json };
      forget_health_alert: { Args: { owner: string }; Returns: undefined };
      health_account_level: {
        Args: { at_time: string; handle: string; owner: string };
        Returns: number;
      };
      health_alert_content: {
        Args: { alerts?: Json; owner: string };
        Returns: Json;
      };
      health_alert_line: {
        Args: { handle: string; level: number; risen_at: string };
        Returns: string;
      };
      health_alert_most: { Args: never; Returns: number };
      health_alert_status: {
        Args: never;
        Returns: {
          can_send: boolean;
          enabled: boolean;
        }[];
      };
      health_alert_time: { Args: { at_time: string }; Returns: string };
      is_superadmin: { Args: never; Returns: boolean };
      mask_email: { Args: { email: string }; Returns: string };
      mfa_satisfied: { Args: never; Returns: boolean };
      my_cloud_take_unlock: { Args: never; Returns: boolean };
      my_entitlement: { Args: never; Returns: Json };
      normalize_pairing_code: { Args: { code: string }; Returns: string };
      pair_device: {
        Args: { code: string; name: string; version: string };
        Returns: {
          account: string;
          device_id: string;
          token: string;
        }[];
      };
      public_product_document: {
        Args: { p_slug: string };
        Returns: {
          created_at: string;
          html: string;
          id: number;
          slug: string;
          title: string;
        }[];
      };
      release_rank: { Args: { version: string }; Returns: number[] };
      require_second_factor: { Args: never; Returns: undefined };
      send_health_alerts: { Args: { at_time?: string }; Returns: number };
      send_weekly_emails: { Args: { at_time?: string }; Returns: number };
      set_daily_stats: { Args: { enabled: boolean }; Returns: boolean };
      set_health_alert: { Args: { enabled: boolean }; Returns: boolean };
      set_weekly_email: { Args: { enabled: boolean }; Returns: boolean };
      stop_health_alert: { Args: { token: string }; Returns: boolean };
      stop_weekly_email: { Args: { token: string }; Returns: boolean };
      unpair_device: { Args: { token: string }; Returns: undefined };
      weekly_change: {
        Args: { previous: number; value: number };
        Returns: string;
      };
      weekly_count: { Args: { n: number }; Returns: string };
      weekly_email_content: {
        Args: { last_day: string; owner: string };
        Returns: Json;
      };
      weekly_numbers: {
        Args: { first_day: string; last_day: string; owner: string };
        Returns: {
          days: number;
          followers: number;
          likes_received: number;
          posts: number;
          removed: number;
          replies: number;
          replies_received: number;
          views: number;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema['Tables'] & DefaultSchema['Views']) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
