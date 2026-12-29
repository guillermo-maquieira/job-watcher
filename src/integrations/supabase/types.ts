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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      companies: {
        Row: {
          careers_url: string | null
          created_at: string
          id: string
          last_check_matched: number | null
          last_check_message: string | null
          last_check_source: string | null
          last_check_status: string | null
          last_check_total: number | null
          last_checked_at: string | null
          linkedin_url: string | null
          name: string
          notes: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          careers_url?: string | null
          created_at?: string
          id?: string
          last_check_matched?: number | null
          last_check_message?: string | null
          last_check_source?: string | null
          last_check_status?: string | null
          last_check_total?: number | null
          last_checked_at?: string | null
          linkedin_url?: string | null
          name: string
          notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          careers_url?: string | null
          created_at?: string
          id?: string
          last_check_matched?: number | null
          last_check_message?: string | null
          last_check_source?: string | null
          last_check_status?: string | null
          last_check_total?: number | null
          last_checked_at?: string | null
          linkedin_url?: string | null
          name?: string
          notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      company_candidates: {
        Row: {
          careers_url: string
          checked_at: string | null
          country: string
          created_at: string
          id: string
          name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          careers_url: string
          checked_at?: string | null
          country: string
          created_at?: string
          id?: string
          name: string
          status?: string
        }
        Update: {
          careers_url?: string
          checked_at?: string | null
          country?: string
          created_at?: string
          id?: string
          name?: string
          status?: string
        }
        Relationships: []
      }
      discovery_runs: {
        Row: {
          candidates: number
          country: string
          id: string
          message: string | null
          started_at: string
          status: string
          week: string
        }
        ComputedFields: never
        Insert: {
          candidates?: number
          country: string
          id?: string
          message?: string | null
          started_at?: string
          status?: string
          week: string
        }
        Update: {
          candidates?: number
          country?: string
          id?: string
          message?: string | null
          started_at?: string
          status?: string
          week?: string
        }
        Relationships: []
      }
      job_marks: {
        Row: {
          created_at: string
          job_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job_id: string
          status: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          job_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_marks_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          cities: string[]
          city: string | null
          company_id: string
          company_name: string
          countries: string[]
          country: string | null
          created_at: string
          employment_type: string | null
          first_seen_at: string
          id: string
          location: string
          posted_at: string | null
          role: string | null
          source: string | null
          status: string
          title: string
          updated_at: string
          url: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cities?: string[]
          city?: string | null
          company_id: string
          company_name: string
          countries?: string[]
          country?: string | null
          created_at?: string
          employment_type?: string | null
          first_seen_at?: string
          id?: string
          location?: string
          posted_at?: string | null
          role?: string | null
          source?: string | null
          status?: string
          title: string
          updated_at?: string
          url: string
          user_id?: string
        }
        Update: {
          cities?: string[]
          city?: string | null
          company_id?: string
          company_name?: string
          countries?: string[]
          country?: string | null
          created_at?: string
          employment_type?: string | null
          first_seen_at?: string
          id?: string
          location?: string
          posted_at?: string | null
          role?: string | null
          source?: string | null
          status?: string
          title?: string
          updated_at?: string
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      watches: {
        Row: {
          company_ids: string[]
          created_at: string
          id: string
          include_remote: boolean
          keywords: string
          last_checked_at: string | null
          location: string
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_ids?: string[]
          created_at?: string
          id?: string
          include_remote?: boolean
          keywords?: string
          last_checked_at?: string | null
          location?: string
          name: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          company_ids?: string[]
          created_at?: string
          id?: string
          include_remote?: boolean
          keywords?: string
          last_checked_at?: string | null
          location?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      job_company_counts: {
        Row: {
          city: string | null
          company_id: string | null
          country: string | null
          offers: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      job_facets: {
        Row: {
          city: string | null
          country: string | null
          fresh: number | null
          offers: number | null
          role: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      job_place_counts: {
        Row: {
          country: string | null
          kind: string | null
          offers: number | null
          value: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
