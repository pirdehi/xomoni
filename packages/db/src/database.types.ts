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
