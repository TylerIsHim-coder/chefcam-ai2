export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          age: number | null;
          height_cm: number | null;
          weight_kg: number | null;
          activity_level: string | null;
          calorie_goal: number;
          onboarding_completed: boolean;
          updated_at: string | null;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          age?: number | null;
          height_cm?: number | null;
          weight_kg?: number | null;
          activity_level?: string | null;
          calorie_goal?: number;
          onboarding_completed?: boolean;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          display_name?: string | null;
          age?: number | null;
          height_cm?: number | null;
          weight_kg?: number | null;
          activity_level?: string | null;
          calorie_goal?: number;
          onboarding_completed?: boolean;
          updated_at?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
