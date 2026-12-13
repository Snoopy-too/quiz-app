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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      achievements: {
        Row: {
          created_at: string | null
          description: string | null
          icon: string | null
          id: string
          name: string
          xp_reward: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name: string
          xp_reward?: number | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          name?: string
          xp_reward?: number | null
        }
        Relationships: []
      }
      assignment_answers: {
        Row: {
          answered_at: string | null
          assignment_id: string
          id: string
          is_correct: boolean | null
          points_earned: number | null
          question_id: string
          selected_option_index: number | null
          time_taken: number | null
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          assignment_id: string
          id?: string
          is_correct?: boolean | null
          points_earned?: number | null
          question_id: string
          selected_option_index?: number | null
          time_taken?: number | null
        }
        Update: {
          answered_at?: string | null
          assignment_id?: string
          id?: string
          is_correct?: boolean | null
          points_earned?: number | null
          question_id?: string
          selected_option_index?: number | null
          time_taken?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "assignment_answers_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "quiz_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      assignment_submissions: {
        Row: {
          assignment_id: string
          attempt_number: number | null
          completed_at: string | null
          created_at: string | null
          id: string
          score: number | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          attempt_number?: number | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          score?: number | null
          student_id: string
        }
        Update: {
          assignment_id?: string
          attempt_number?: number | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          score?: number | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_submissions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          allow_multiple_attempts: boolean | null
          created_at: string | null
          description: string | null
          due_date: string | null
          id: string
          is_published: boolean | null
          quiz_id: string
          show_correct_answers: boolean | null
          teacher_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          allow_multiple_attempts?: boolean | null
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_published?: boolean | null
          quiz_id: string
          show_correct_answers?: boolean | null
          teacher_id: string
          title: string
        }
        Update: {
          allow_multiple_attempts?: boolean | null
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          is_published?: boolean | null
          quiz_id?: string
          show_correct_answers?: boolean | null
          teacher_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      folder_items: {
        Row: {
          created_at: string | null
          folder_id: string
          id: string
          quiz_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          folder_id: string
          id?: string
          quiz_id: string
        }
        Update: {
          created_at?: string | null
          folder_id?: string
          id?: string
          quiz_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "folder_items_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folder_items_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      folders: {
        Row: {
          color: string | null
          created_at: string | null
          id: string
          name: string
          parent_folder_id: string | null
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string | null
          id?: string
          name: string
          parent_folder_id?: string | null
          teacher_id: string
        }
        Update: {
          color?: string | null
          created_at?: string | null
          id?: string
          name?: string
          parent_folder_id?: string | null
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "folders_parent_folder_id_fkey"
            columns: ["parent_folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folders_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      funny_nicknames: {
        Row: {
          adjective: string
          id: number
          noun: string
        }
        ComputedFields: never
        Insert: {
          adjective: string
          id?: number
          noun: string
        }
        Update: {
          adjective?: string
          id?: number
          noun?: string
        }
        Relationships: []
      }
      participants: {
        Row: {
          created_at: string | null
          id: string
          score: number | null
          session_id: string | null
          team: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          score?: number | null
          session_id?: string | null
          team?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          score?: number | null
          session_id?: string | null
          team?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          created_at: string | null
          gif_url: string | null
          id: string
          image_url: string | null
          options: Json | null
          order_index: number | null
          points: number | null
          question_text: string
          question_type: string | null
          quiz_id: string
          time_limit: number | null
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          gif_url?: string | null
          id?: string
          image_url?: string | null
          options?: Json | null
          order_index?: number | null
          points?: number | null
          question_text: string
          question_type?: string | null
          quiz_id: string
          time_limit?: number | null
          video_url?: string | null
        }
        Update: {
          created_at?: string | null
          gif_url?: string | null
          id?: string
          image_url?: string | null
          options?: Json | null
          order_index?: number | null
          points?: number | null
          question_text?: string
          question_type?: string | null
          quiz_id?: string
          time_limit?: number | null
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "questions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_answers: {
        Row: {
          answered_at: string | null
          id: string
          is_correct: boolean | null
          participant_id: string
          points_earned: number | null
          question_id: string
          selected_option_index: number | null
          session_id: string
          time_taken: number | null
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          id?: string
          is_correct?: boolean | null
          participant_id: string
          points_earned?: number | null
          question_id: string
          selected_option_index?: number | null
          session_id: string
          time_taken?: number | null
        }
        Update: {
          answered_at?: string | null
          id?: string
          is_correct?: boolean | null
          participant_id?: string
          points_earned?: number | null
          question_id?: string
          selected_option_index?: number | null
          session_id?: string
          time_taken?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_answers_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_answers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "quiz_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_assignments: {
        Row: {
          assigned_at: string | null
          completed_at: string | null
          correct_answers: number | null
          current_question_index: number | null
          deadline: string
          email_sent: boolean | null
          email_sent_at: string | null
          id: string
          question_order: string[] | null
          quiz_id: string
          score: number | null
          started_at: string | null
          status: string | null
          student_id: string
          teacher_id: string
          time_taken: number | null
          total_questions: number | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          completed_at?: string | null
          correct_answers?: number | null
          current_question_index?: number | null
          deadline: string
          email_sent?: boolean | null
          email_sent_at?: string | null
          id?: string
          question_order?: string[] | null
          quiz_id: string
          score?: number | null
          started_at?: string | null
          status?: string | null
          student_id: string
          teacher_id: string
          time_taken?: number | null
          total_questions?: number | null
        }
        Update: {
          assigned_at?: string | null
          completed_at?: string | null
          correct_answers?: number | null
          current_question_index?: number | null
          deadline?: string
          email_sent?: boolean | null
          email_sent_at?: string | null
          id?: string
          question_order?: string[] | null
          quiz_id?: string
          score?: number | null
          started_at?: string | null
          status?: string | null
          student_id?: string
          teacher_id?: string
          time_taken?: number | null
          total_questions?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_assignments_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_assignments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_assignments_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_folders: {
        Row: {
          color: string | null
          created_at: string | null
          created_by: string
          icon: string | null
          id: string
          name: string
          order_index: number | null
          parent_folder_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string | null
          created_by: string
          icon?: string | null
          id?: string
          name: string
          order_index?: number | null
          parent_folder_id?: string | null
          updated_at?: string | null
        }
        Update: {
          color?: string | null
          created_at?: string | null
          created_by?: string
          icon?: string | null
          id?: string
          name?: string
          order_index?: number | null
          parent_folder_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_folders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_folders_parent_folder_id_fkey"
            columns: ["parent_folder_id"]
            isOneToOne: false
            referencedRelation: "folder_tree_with_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_folders_parent_folder_id_fkey"
            columns: ["parent_folder_id"]
            isOneToOne: false
            referencedRelation: "quiz_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_results: {
        Row: {
          answers: Json | null
          completed: boolean | null
          created_at: string | null
          id: string
          quiz_id: string | null
          score: number | null
          total_questions: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          answers?: Json | null
          completed?: boolean | null
          created_at?: string | null
          id?: string
          quiz_id?: string | null
          score?: number | null
          total_questions?: number | null
          user_id?: string | null
        }
        Update: {
          answers?: Json | null
          completed?: boolean | null
          created_at?: string | null
          id?: string
          quiz_id?: string | null
          score?: number | null
          total_questions?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_results_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_results_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_sessions: {
        Row: {
          allow_shared_device: boolean | null
          bomb_exploded: boolean | null
          bomb_penalty_info: Json | null
          bomb_time_remaining: number | null
          bomb_total_time: number | null
          created_at: string | null
          current_question_index: number | null
          game_mode: string | null
          host_id: string
          id: string
          mode: string | null
          pin: string
          question_configurations: Json | null
          question_order: string[] | null
          question_started_at: string | null
          quiz_id: string
          randomize_answers: boolean | null
          status: string
          team_scoring_mode: string | null
          team_size: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          allow_shared_device?: boolean | null
          bomb_exploded?: boolean | null
          bomb_penalty_info?: Json | null
          bomb_time_remaining?: number | null
          bomb_total_time?: number | null
          created_at?: string | null
          current_question_index?: number | null
          game_mode?: string | null
          host_id: string
          id?: string
          mode?: string | null
          pin: string
          question_configurations?: Json | null
          question_order?: string[] | null
          question_started_at?: string | null
          quiz_id: string
          randomize_answers?: boolean | null
          status?: string
          team_scoring_mode?: string | null
          team_size?: number | null
          updated_at?: string | null
        }
        Update: {
          allow_shared_device?: boolean | null
          bomb_exploded?: boolean | null
          bomb_penalty_info?: Json | null
          bomb_time_remaining?: number | null
          bomb_total_time?: number | null
          created_at?: string | null
          current_question_index?: number | null
          game_mode?: string | null
          host_id?: string
          id?: string
          mode?: string | null
          pin?: string
          question_configurations?: Json | null
          question_order?: string[] | null
          question_started_at?: string | null
          quiz_id?: string
          randomize_answers?: boolean | null
          status?: string
          team_scoring_mode?: string | null
          team_size?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_sessions_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_sessions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_shares: {
        Row: {
          can_edit: boolean | null
          created_at: string | null
          id: string
          quiz_id: string
          shared_by: string
          shared_with: string
        }
        ComputedFields: never
        Insert: {
          can_edit?: boolean | null
          created_at?: string | null
          id?: string
          quiz_id: string
          shared_by: string
          shared_with: string
        }
        Update: {
          can_edit?: boolean | null
          created_at?: string | null
          id?: string
          quiz_id?: string
          shared_by?: string
          shared_with?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_shares_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_shares_shared_by_fkey"
            columns: ["shared_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_shares_shared_with_fkey"
            columns: ["shared_with"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      quizzes: {
        Row: {
          background_image_url: string | null
          category_id: string | null
          created_at: string
          created_by: string | null
          folder_id: string | null
          id: string
          imported_at: string | null
          is_course_material: boolean | null
          is_global: boolean | null
          is_public: boolean | null
          is_survey: boolean | null
          is_template: boolean | null
          randomize_answers: boolean | null
          randomize_questions: boolean | null
          source_quiz_id: string | null
          theme: string | null
          theme_id: string | null
          title: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          background_image_url?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          folder_id?: string | null
          id?: string
          imported_at?: string | null
          is_course_material?: boolean | null
          is_global?: boolean | null
          is_public?: boolean | null
          is_survey?: boolean | null
          is_template?: boolean | null
          randomize_answers?: boolean | null
          randomize_questions?: boolean | null
          source_quiz_id?: string | null
          theme?: string | null
          theme_id?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          background_image_url?: string | null
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          folder_id?: string | null
          id?: string
          imported_at?: string | null
          is_course_material?: boolean | null
          is_global?: boolean | null
          is_public?: boolean | null
          is_survey?: boolean | null
          is_template?: boolean | null
          randomize_answers?: boolean | null
          randomize_questions?: boolean | null
          source_quiz_id?: string | null
          theme?: string | null
          theme_id?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quizzes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folder_tree_with_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "quiz_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_source_quiz_id_fkey"
            columns: ["source_quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_theme_id_fkey"
            columns: ["theme_id"]
            isOneToOne: false
            referencedRelation: "themes"
            referencedColumns: ["id"]
          },
        ]
      }
      schools: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      session_participants: {
        Row: {
          current_streak: number | null
          id: string
          is_team_entry: boolean | null
          joined_at: string | null
          max_streak: number | null
          player_name: string | null
          score: number | null
          session_id: string
          streak_bonus_points: number | null
          team_id: string | null
          team_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          current_streak?: number | null
          id?: string
          is_team_entry?: boolean | null
          joined_at?: string | null
          max_streak?: number | null
          player_name?: string | null
          score?: number | null
          session_id: string
          streak_bonus_points?: number | null
          team_id?: string | null
          team_name?: string | null
          user_id: string
        }
        Update: {
          current_streak?: number | null
          id?: string
          is_team_entry?: boolean | null
          joined_at?: string | null
          max_streak?: number | null
          player_name?: string | null
          score?: number | null
          session_id?: string
          streak_bonus_points?: number | null
          team_id?: string | null
          team_name?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "quiz_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_participants_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          created_at: string | null
          current_question: number | null
          id: string
          is_team_mode: boolean | null
          pin: string
          quiz_id: string | null
          started: boolean | null
          teacher_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          current_question?: number | null
          id?: string
          is_team_mode?: boolean | null
          pin: string
          quiz_id?: string | null
          started?: boolean | null
          teacher_id?: string | null
        }
        Update: {
          created_at?: string | null
          current_question?: number | null
          id?: string
          is_team_mode?: boolean | null
          pin?: string
          quiz_id?: string | null
          started?: boolean | null
          teacher_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_battle_settings: {
        Row: {
          active_vocab_list_id: string | null
          defense_option_count: number
          game_mode: string
          mode_options: NonNullable<Json>
          ship_health: number
          teacher_id: string
          torpedo_travel_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_vocab_list_id?: string | null
          defense_option_count?: number
          game_mode?: string
          mode_options?: NonNullable<Json>
          ship_health?: number
          teacher_id: string
          torpedo_travel_seconds?: number
          updated_at?: string
        }
        Update: {
          active_vocab_list_id?: string | null
          defense_option_count?: number
          game_mode?: string
          mode_options?: NonNullable<Json>
          ship_health?: number
          teacher_id?: string
          torpedo_travel_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_battle_settings_active_vocab_list_id_fkey"
            columns: ["active_vocab_list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_battle_settings_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string | null
          id: string
          joined_at: string | null
          participant_id: string | null
          student_id: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          joined_at?: string | null
          participant_id?: string | null
          student_id?: string | null
          team_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          joined_at?: string | null
          participant_id?: string | null
          student_id?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "session_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          color: string | null
          created_at: string | null
          creator_id: string | null
          id: string
          is_shared_device: boolean | null
          name: string
          score: number | null
          session_id: string | null
          teacher_id: string | null
          team_code: string | null
          team_name: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string | null
          creator_id?: string | null
          id?: string
          is_shared_device?: boolean | null
          name: string
          score?: number | null
          session_id?: string | null
          teacher_id?: string | null
          team_code?: string | null
          team_name?: string | null
        }
        Update: {
          color?: string | null
          created_at?: string | null
          creator_id?: string | null
          id?: string
          is_shared_device?: boolean | null
          name?: string
          score?: number | null
          session_id?: string | null
          teacher_id?: string | null
          team_code?: string | null
          team_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teams_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "quiz_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      themes: {
        Row: {
          background_image_url: string | null
          created_at: string | null
          created_by: string | null
          id: string
          is_default: boolean | null
          name: string
          primary_color: string
          secondary_color: string
          text_color: string | null
        }
        ComputedFields: never
        Insert: {
          background_image_url?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          primary_color: string
          secondary_color: string
          text_color?: string | null
        }
        Update: {
          background_image_url?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          primary_color?: string
          secondary_color?: string
          text_color?: string | null
        }
        Relationships: []
      }
      user_achievements: {
        Row: {
          achievement_id: string
          earned_at: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          achievement_id: string
          earned_at?: string | null
          id?: string
          user_id: string
        }
        Update: {
          achievement_id?: string
          earned_at?: string | null
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_achievements_achievement_id_fkey"
            columns: ["achievement_id"]
            isOneToOne: false
            referencedRelation: "achievements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_achievements_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          approved: boolean | null
          avatar_url: string | null
          bio: string | null
          created_at: string
          email: string | null
          id: string
          level: number | null
          name: string | null
          nickname: string | null
          password: string | null
          role: string | null
          school_id: string | null
          student_id: string | null
          teacher_code: string | null
          teacher_id: string | null
          teacher_invite_code: string | null
          total_xp: number | null
          verified: boolean | null
        }
        ComputedFields: never
        Insert: {
          approved?: boolean | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          email?: string | null
          id?: string
          level?: number | null
          name?: string | null
          nickname?: string | null
          password?: string | null
          role?: string | null
          school_id?: string | null
          student_id?: string | null
          teacher_code?: string | null
          teacher_id?: string | null
          teacher_invite_code?: string | null
          total_xp?: number | null
          verified?: boolean | null
        }
        Update: {
          approved?: boolean | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          email?: string | null
          id?: string
          level?: number | null
          name?: string | null
          nickname?: string | null
          password?: string | null
          role?: string | null
          school_id?: string | null
          student_id?: string | null
          teacher_code?: string | null
          teacher_id?: string | null
          teacher_invite_code?: string | null
          total_xp?: number | null
          verified?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "users_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "users_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      vocab_battle_matches: {
        Row: {
          completed_at: string | null
          created_at: string
          game_mode: string
          guest_duds: number
          guest_hp_remaining: number | null
          guest_id: string | null
          guest_intercepts: number
          guest_name: string | null
          guest_shots_fired: number
          host_duds: number
          host_hp_remaining: number | null
          host_id: string
          host_intercepts: number
          host_name: string
          host_shots_fired: number
          id: string
          live_state: Json | null
          pin: string
          rematch_of_id: string | null
          school_id: string | null
          settings_snapshot: NonNullable<Json>
          started_at: string | null
          status: string
          teacher_id: string
          total_turns: number
          vocab_list_id: string | null
          vocab_list_title: string
          winner_id: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          game_mode?: string
          guest_duds?: number
          guest_hp_remaining?: number | null
          guest_id?: string | null
          guest_intercepts?: number
          guest_name?: string | null
          guest_shots_fired?: number
          host_duds?: number
          host_hp_remaining?: number | null
          host_id: string
          host_intercepts?: number
          host_name?: string
          host_shots_fired?: number
          id?: string
          live_state?: Json | null
          pin: string
          rematch_of_id?: string | null
          school_id?: string | null
          settings_snapshot: NonNullable<Json>
          started_at?: string | null
          status?: string
          teacher_id: string
          total_turns?: number
          vocab_list_id?: string | null
          vocab_list_title: string
          winner_id?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          game_mode?: string
          guest_duds?: number
          guest_hp_remaining?: number | null
          guest_id?: string | null
          guest_intercepts?: number
          guest_name?: string | null
          guest_shots_fired?: number
          host_duds?: number
          host_hp_remaining?: number | null
          host_id?: string
          host_intercepts?: number
          host_name?: string
          host_shots_fired?: number
          id?: string
          live_state?: Json | null
          pin?: string
          rematch_of_id?: string | null
          school_id?: string | null
          settings_snapshot?: NonNullable<Json>
          started_at?: string | null
          status?: string
          teacher_id?: string
          total_turns?: number
          vocab_list_id?: string | null
          vocab_list_title?: string
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vocab_battle_matches_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_matches_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_matches_rematch_of_id_fkey"
            columns: ["rematch_of_id"]
            isOneToOne: false
            referencedRelation: "vocab_battle_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_matches_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_matches_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_matches_vocab_list_id_fkey"
            columns: ["vocab_list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_matches_winner_id_fkey"
            columns: ["winner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      vocab_battle_missed_words: {
        Row: {
          attacker_id: string
          created_at: string
          defender_id: string
          dud_attempts: number
          en_text: string
          id: string
          ja_text: string
          match_id: string
          pair_id: string
          teacher_id: string
          vocab_list_id: string | null
        }
        ComputedFields: never
        Insert: {
          attacker_id: string
          created_at?: string
          defender_id: string
          dud_attempts?: number
          en_text: string
          id?: string
          ja_text: string
          match_id: string
          pair_id: string
          teacher_id: string
          vocab_list_id?: string | null
        }
        Update: {
          attacker_id?: string
          created_at?: string
          defender_id?: string
          dud_attempts?: number
          en_text?: string
          id?: string
          ja_text?: string
          match_id?: string
          pair_id?: string
          teacher_id?: string
          vocab_list_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vocab_battle_missed_words_attacker_id_fkey"
            columns: ["attacker_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_missed_words_defender_id_fkey"
            columns: ["defender_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_missed_words_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "vocab_battle_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_missed_words_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_battle_missed_words_vocab_list_id_fkey"
            columns: ["vocab_list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      vocab_lists: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_shared_school: boolean
          item_count: number | null
          items: NonNullable<Json>
          school_id: string | null
          source_list_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_shared_school?: boolean
          item_count?: never
          items: NonNullable<Json>
          school_id?: string | null
          source_list_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_shared_school?: boolean
          item_count?: never
          items?: NonNullable<Json>
          school_id?: string | null
          source_list_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vocab_lists_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_lists_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vocab_lists_source_list_id_fkey"
            columns: ["source_list_id"]
            isOneToOne: false
            referencedRelation: "vocab_lists"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      folder_tree_with_counts: {
        Row: {
          color: string | null
          created_at: string | null
          created_by: string | null
          icon: string | null
          id: string | null
          name: string | null
          order_index: number | null
          parent_folder_id: string | null
          quiz_count: number | null
          subfolder_count: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "quiz_folders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_folders_parent_folder_id_fkey"
            columns: ["parent_folder_id"]
            isOneToOne: false
            referencedRelation: "folder_tree_with_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_folders_parent_folder_id_fkey"
            columns: ["parent_folder_id"]
            isOneToOne: false
            referencedRelation: "quiz_folders"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      build_initial_battle_live_state: {
        Args: { p_attacker_role: string; p_items: Json; p_ship_health: number }
        Returns: Json
      }
      calculate_streak_bonus: { Args: { streak: number }; Returns: number }
      check_expired_assignments: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      check_registration_approved: {
        Args: { p_email: string }
        Returns: boolean
      }
      check_student_id_exists: {
        Args: { p_student_id: string; p_teacher_id: string }
        Returns: boolean
      }
      complete_assignment: {
        Args: { p_assignment_id: string; p_time_taken?: number }
        Returns: Json
      }
      create_vocab_battle_match: {
        Args: Record<PropertyKey, never>
        Returns: {
          completed_at: string | null
          created_at: string
          game_mode: string
          guest_duds: number
          guest_hp_remaining: number | null
          guest_id: string | null
          guest_intercepts: number
          guest_name: string | null
          guest_shots_fired: number
          host_duds: number
          host_hp_remaining: number | null
          host_id: string
          host_intercepts: number
          host_name: string
          host_shots_fired: number
          id: string
          live_state: Json | null
          pin: string
          rematch_of_id: string | null
          school_id: string | null
          settings_snapshot: NonNullable<Json>
          started_at: string | null
          status: string
          teacher_id: string
          total_turns: number
          vocab_list_id: string | null
          vocab_list_title: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "vocab_battle_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_vocab_battle_rematch: {
        Args: { p_previous_match_id: string }
        Returns: {
          completed_at: string | null
          created_at: string
          game_mode: string
          guest_duds: number
          guest_hp_remaining: number | null
          guest_id: string | null
          guest_intercepts: number
          guest_name: string | null
          guest_shots_fired: number
          host_duds: number
          host_hp_remaining: number | null
          host_id: string
          host_intercepts: number
          host_name: string
          host_shots_fired: number
          id: string
          live_state: Json | null
          pin: string
          rematch_of_id: string | null
          school_id: string | null
          settings_snapshot: NonNullable<Json>
          started_at: string | null
          status: string
          teacher_id: string
          total_turns: number
          vocab_list_id: string | null
          vocab_list_title: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "vocab_battle_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_student_account: {
        Args: { target_user_id: string }
        Returns: undefined
      }
      delete_user_account_admin: {
        Args: { p_target_user_id: string }
        Returns: undefined
      }
      finalize_vocab_battle_match: {
        Args: {
          p_guest_duds: number
          p_guest_hp: number
          p_guest_intercepts: number
          p_guest_shots: number
          p_host_duds: number
          p_host_hp: number
          p_host_intercepts: number
          p_host_shots: number
          p_match_id: string
          p_missed_words?: Json
          p_total_turns: number
          p_winner_id: string
        }
        Returns: {
          completed_at: string | null
          created_at: string
          game_mode: string
          guest_duds: number
          guest_hp_remaining: number | null
          guest_id: string | null
          guest_intercepts: number
          guest_name: string | null
          guest_shots_fired: number
          host_duds: number
          host_hp_remaining: number | null
          host_id: string
          host_intercepts: number
          host_name: string
          host_shots_fired: number
          id: string
          live_state: Json | null
          pin: string
          rematch_of_id: string | null
          school_id: string | null
          settings_snapshot: NonNullable<Json>
          started_at: string | null
          status: string
          teacher_id: string
          total_turns: number
          vocab_list_id: string | null
          vocab_list_title: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "vocab_battle_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      generate_teacher_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_vocab_battle_pin: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_my_role: { Args: Record<PropertyKey, never>; Returns: string }
      get_my_school_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_my_teacher_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_pending_assignment_count: {
        Args: { p_student_id: string }
        Returns: number
      }
      get_session_question_answer: {
        Args: { p_question_id: string; p_session_id: string }
        Returns: number
      }
      get_student_assignment_questions: {
        Args: { p_assignment_id: string }
        Returns: {
          gif_url: string
          id: string
          image_url: string
          options: Json
          order_index: number
          points: number
          question_text: string
          question_type: string
          quiz_id: string
          time_limit: number
          video_url: string
        }[]
      }
      get_student_session_questions: {
        Args: { p_session_id: string }
        Returns: {
          gif_url: string
          id: string
          image_url: string
          options: Json
          order_index: number
          points: number
          question_text: string
          question_type: string
          quiz_id: string
          time_limit: number
          video_url: string
        }[]
      }
      get_teacher_dashboard_summary: {
        Args: { p_teacher_id: string }
        Returns: Json
      }
      get_teacher_student_performance: {
        Args: { p_teacher_id: string }
        Returns: Json
      }
      increment_participant_score: {
        Args: { p_delta: number; p_participant_id: string }
        Returns: number
      }
      is_approved_teacher: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_session_host: { Args: { p_session_id: string }; Returns: boolean }
      is_session_participant: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_teacher_code_available: { Args: { p_code: string }; Returns: boolean }
      join_vocab_battle_match: {
        Args: { p_pin: string }
        Returns: {
          completed_at: string | null
          created_at: string
          game_mode: string
          guest_duds: number
          guest_hp_remaining: number | null
          guest_id: string | null
          guest_intercepts: number
          guest_name: string | null
          guest_shots_fired: number
          host_duds: number
          host_hp_remaining: number | null
          host_id: string
          host_intercepts: number
          host_name: string
          host_shots_fired: number
          id: string
          live_state: Json | null
          pin: string
          rematch_of_id: string | null
          school_id: string | null
          settings_snapshot: NonNullable<Json>
          started_at: string | null
          status: string
          teacher_id: string
          total_turns: number
          vocab_list_id: string | null
          vocab_list_title: string
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "vocab_battle_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      lookup_session_by_pin: {
        Args: { p_pin: string }
        Returns: {
          allow_shared_device: boolean | null
          bomb_exploded: boolean | null
          bomb_penalty_info: Json | null
          bomb_time_remaining: number | null
          bomb_total_time: number | null
          created_at: string | null
          current_question_index: number | null
          game_mode: string | null
          host_id: string
          id: string
          mode: string | null
          pin: string
          question_configurations: Json | null
          question_order: string[] | null
          question_started_at: string | null
          quiz_id: string
          randomize_answers: boolean | null
          status: string
          team_scoring_mode: string | null
          team_size: number | null
          updated_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "quiz_sessions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      reorder_quiz_questions: {
        Args: { p_question_ids: string[]; p_quiz_id: string }
        Returns: undefined
      }
      submit_assignment_answer: {
        Args: {
          p_assignment_id: string
          p_question_id: string
          p_selected_option_index: number
          p_time_taken?: number
        }
        Returns: Json
      }
      submit_live_answer: {
        Args: {
          p_participant_id: string
          p_question_id: string
          p_selected_option_index: number
          p_session_id: string
          p_time_taken?: number
        }
        Returns: Json
      }
      update_student_account: {
        Args: {
          new_name: string
          new_password?: string
          new_student_id: string
          target_user_id: string
        }
        Returns: undefined
      }
      validate_teacher_invite_code: {
        Args: { p_code: string }
        Returns: {
          school_id: string
          teacher_id: string
          teacher_name: string
        }[]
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
