export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type MachineStatus = "pending" | "in_production" | "finished" | "shipped" | "on_hold";

export type Database = {
  public: {
    Tables: {
      clients: {
        Row: {
          id: string;
          name: string;
          magic_link_token: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          magic_link_token?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          magic_link_token?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      client_link_aliases: {
        Row: {
          token: string;
          client_id: string;
          created_at: string;
        };
        Insert: {
          token: string;
          client_id: string;
          created_at?: string;
        };
        Update: {
          token?: string;
          client_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      colors: {
        Row: {
          id: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      equipment_catalog: {
        Row: {
          id: string;
          code: string;
          name: string;
          line: string | null;
          default_price_cop: number | null;
          /** Fracción de la venta para mano de obra (0.3 = 30%). null = usa settings.labor_factor. */
          labor_factor: number | null;
          is_custom: boolean;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          name: string;
          line?: string | null;
          default_price_cop?: number | null;
          labor_factor?: number | null;
          is_custom?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          code?: string;
          name?: string;
          line?: string | null;
          default_price_cop?: number | null;
          labor_factor?: number | null;
          is_custom?: boolean;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      equipment_previos: {
        Row: {
          id: string;
          equipment_id: string;
          previo_catalog_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          equipment_id: string;
          previo_catalog_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          equipment_id?: string;
          previo_catalog_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      connectivity_events: {
        Row: {
          id: number;
          device_id: string;
          device: string;
          kind: "offline" | "fetch_failed" | "slow_request" | "slow_load" | "gap" | "waiting";
          started_at: string;
          duration_ms: number | null;
          path: string | null;
          detail: string | null;
          user_agent: string | null;
          created_at: string;
        };
        Insert: {
          device_id: string;
          device: string;
          kind: "offline" | "fetch_failed" | "slow_request" | "slow_load" | "gap" | "waiting";
          started_at: string;
          duration_ms?: number | null;
          path?: string | null;
          detail?: string | null;
          user_agent?: string | null;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      floor_commands: {
        Row: {
          id: string;
          device_id: string;
          seq: number;
          worker_id: string | null;
          type: string;
          payload: Json;
          occurred_at: string;
          device_at: string;
          clock_offset_ms: number;
          status: "processing" | "applied" | "applied_flagged" | "rejected";
          flags: string[];
          error: string | null;
          claimed_at: string;
          received_at: string;
          finished_at: string | null;
          reviewed_at: string | null;
          attempts: number;
        };
        Insert: {
          id: string;
          device_id: string;
          seq: number;
          worker_id?: string | null;
          type: string;
          payload: Json;
          occurred_at: string;
          device_at: string;
          clock_offset_ms?: number;
          status: "processing" | "applied" | "applied_flagged" | "rejected";
          flags?: string[];
          error?: string | null;
          claimed_at?: string;
          received_at?: string;
          finished_at?: string | null;
          reviewed_at?: string | null;
          attempts?: number;
        };
        Update: {
          status?: "processing" | "applied" | "applied_flagged" | "rejected";
          attempts?: number;
          flags?: string[];
          error?: string | null;
          claimed_at?: string;
          finished_at?: string | null;
          reviewed_at?: string | null;
        };
        Relationships: [];
      };
      floor_devices: {
        Row: {
          device_id: string;
          device: string;
          user_agent: string | null;
          app_version: string | null;
          sw_supported: boolean | null;
          pending_count: number;
          last_sync_at: string;
        };
        Insert: {
          device_id: string;
          device: string;
          user_agent?: string | null;
          app_version?: string | null;
          sw_supported?: boolean | null;
          pending_count?: number;
          last_sync_at?: string;
        };
        Update: {
          device?: string;
          user_agent?: string | null;
          app_version?: string | null;
          sw_supported?: boolean | null;
          pending_count?: number;
          last_sync_at?: string;
        };
        Relationships: [];
      };
      holidays: {
        Row: {
          date: string;
          name: string;
          is_custom: boolean;
        };
        Insert: {
          date: string;
          name: string;
          is_custom?: boolean;
        };
        Update: {
          date?: string;
          name?: string;
          is_custom?: boolean;
        };
        Relationships: [];
      };
      shift_extensions: {
        Row: {
          id: string;
          work_date: string;
          worker_id: string | null;
          extra_minutes: number;
          created_at: string;
          cancelled_at: string | null;
        };
        Insert: {
          id?: string;
          work_date: string;
          worker_id?: string | null;
          extra_minutes: number;
          created_at?: string;
          cancelled_at?: string | null;
        };
        Update: {
          extra_minutes?: number;
          cancelled_at?: string | null;
        };
        Relationships: [];
      };
      machine_stages: {
        Row: {
          id: string;
          machine_id: string;
          stage_id: number;
          completion: number;
          last_worker_id: string | null;
          last_updated_at: string | null;
        };
        Insert: {
          id?: string;
          machine_id: string;
          stage_id: number;
          completion?: number;
          last_worker_id?: string | null;
          last_updated_at?: string | null;
        };
        Update: {
          id?: string;
          machine_id?: string;
          stage_id?: number;
          completion?: number;
          last_worker_id?: string | null;
          last_updated_at?: string | null;
        };
        Relationships: [];
      };
      machine_previo_events: {
        Row: {
          id: string;
          machine_previo_id: string | null;
          machine_id: string;
          previo_catalog_id: string;
          event_type: "ordered_checked" | "ordered_unchecked" | "received_checked" | "received_unchecked";
          actor_profile_id: string | null;
          created_at: string;
          command_id: string | null;
        };
        Insert: {
          id?: string;
          machine_previo_id?: string | null;
          machine_id: string;
          previo_catalog_id: string;
          event_type: "ordered_checked" | "ordered_unchecked" | "received_checked" | "received_unchecked";
          actor_profile_id?: string | null;
          created_at?: string;
          command_id?: string | null;
        };
        Update: {
          id?: string;
          machine_previo_id?: string | null;
          machine_id?: string;
          previo_catalog_id?: string;
          event_type?: "ordered_checked" | "ordered_unchecked" | "received_checked" | "received_unchecked";
          actor_profile_id?: string | null;
          created_at?: string;
          command_id?: string | null;
        };
        Relationships: [];
      };
      machine_previos: {
        Row: {
          id: string;
          machine_id: string;
          previo_catalog_id: string;
          ordered: boolean;
          ordered_at: string | null;
          ordered_by: string | null;
          received: boolean;
          received_at: string | null;
          received_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          machine_id: string;
          previo_catalog_id: string;
          ordered?: boolean;
          ordered_at?: string | null;
          ordered_by?: string | null;
          received?: boolean;
          received_at?: string | null;
          received_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          machine_id?: string;
          previo_catalog_id?: string;
          ordered?: boolean;
          ordered_at?: string | null;
          ordered_by?: string | null;
          received?: boolean;
          received_at?: string | null;
          received_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      machines: {
        Row: {
          id: string;
          serial_number: number;
          client_id: string;
          equipment_id: string | null;
          custom_equipment_name: string | null;
          color_id: string | null;
          city: string | null;
          line_override: string | null;
          sale_price_cop: number;
          assigned_to: string | null;
          promised_date: string;
          reestimated_date: string | null;
          order_position: number;
          status: MachineStatus;
          shipped_at: string | null;
          production_started_at: string | null;
          completed_at: string | null;
          is_reproceso: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          serial_number: number;
          client_id: string;
          equipment_id?: string | null;
          custom_equipment_name?: string | null;
          color_id?: string | null;
          city?: string | null;
          line_override?: string | null;
          sale_price_cop: number;
          assigned_to?: string | null;
          promised_date: string;
          reestimated_date?: string | null;
          order_position: number;
          status?: MachineStatus;
          shipped_at?: string | null;
          production_started_at?: string | null;
          completed_at?: string | null;
          is_reproceso?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          serial_number?: number;
          client_id?: string;
          equipment_id?: string | null;
          custom_equipment_name?: string | null;
          color_id?: string | null;
          city?: string | null;
          line_override?: string | null;
          sale_price_cop?: number;
          assigned_to?: string | null;
          promised_date?: string;
          reestimated_date?: string | null;
          order_position?: number;
          status?: MachineStatus;
          shipped_at?: string | null;
          production_started_at?: string | null;
          completed_at?: string | null;
          is_reproceso?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      machine_warranty_events: {
        Row: {
          id: string;
          machine_id: string;
          serial_number: number;
          message: string;
          actor_profile_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          machine_id: string;
          serial_number: number;
          message: string;
          actor_profile_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          machine_id?: string;
          serial_number?: number;
          message?: string;
          actor_profile_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      previo_catalog: {
        Row: {
          id: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          role: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          role?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          role?: string;
        };
        Relationships: [];
      };
      data_version: {
        Row: {
          id: number;
          version: number;
          changed_at: string;
        };
        Insert: {
          id?: number;
          version?: number;
          changed_at?: string;
        };
        Update: {
          id?: number;
          version?: number;
          changed_at?: string;
        };
        Relationships: [];
      };
      settings: {
        Row: {
          id: number;
          factory_password_hash: string;
          hourly_cost_per_worker_cop: number;
          labor_factor: number;
          daily_hours_mon_fri: number;
          daily_hours_fri: number;
          daily_hours_sat: number;
          daily_hours_sun: number;
          active_workers_count: number;
          client_buffer_days: number;
          shipped_retention_days: number;
          shift_start: string;
          shift_end_mon_thu: string;
          shift_end_fri: string;
          shift_end_sat: string | null;
          shift_breaks: Json;
          updated_at: string;
        };
        Insert: {
          id?: number;
          factory_password_hash: string;
          hourly_cost_per_worker_cop?: number;
          labor_factor?: number;
          daily_hours_mon_fri?: number;
          daily_hours_fri?: number;
          daily_hours_sat?: number;
          daily_hours_sun?: number;
          active_workers_count?: number;
          client_buffer_days?: number;
          shipped_retention_days?: number;
          shift_start?: string;
          shift_end_mon_thu?: string;
          shift_end_fri?: string;
          shift_end_sat?: string | null;
          shift_breaks?: Json;
          updated_at?: string;
        };
        Update: {
          id?: number;
          factory_password_hash?: string;
          hourly_cost_per_worker_cop?: number;
          labor_factor?: number;
          daily_hours_mon_fri?: number;
          daily_hours_fri?: number;
          daily_hours_sat?: number;
          daily_hours_sun?: number;
          active_workers_count?: number;
          client_buffer_days?: number;
          shipped_retention_days?: number;
          shift_start?: string;
          shift_end_mon_thu?: string;
          shift_end_fri?: string;
          shift_end_sat?: string | null;
          shift_breaks?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
      stage_logs: {
        Row: {
          id: string;
          machine_id: string;
          stage_id: number;
          worker_id: string;
          previous_completion: number;
          new_completion: number;
          is_reprocess: boolean;
          is_undone: boolean;
          created_at: string;
          command_id: string | null;
        };
        Insert: {
          id?: string;
          machine_id: string;
          stage_id: number;
          worker_id: string;
          previous_completion: number;
          new_completion: number;
          is_reprocess?: boolean;
          is_undone?: boolean;
          created_at?: string;
          command_id?: string | null;
        };
        Update: {
          id?: string;
          machine_id?: string;
          stage_id?: number;
          worker_id?: string;
          previous_completion?: number;
          new_completion?: number;
          is_reprocess?: boolean;
          is_undone?: boolean;
          created_at?: string;
          command_id?: string | null;
        };
        Relationships: [];
      };
      stages: {
        Row: {
          id: number;
          name: string;
          completion_percentage: number;
          display_order: number;
        };
        Insert: {
          id: number;
          name: string;
          completion_percentage: number;
          display_order: number;
        };
        Update: {
          id?: number;
          name?: string;
          completion_percentage?: number;
          display_order?: number;
        };
        Relationships: [];
      };
      work_sessions: {
        Row: {
          id: string;
          worker_id: string;
          /** Chains the segments of one logical activity (pausar/reanudar). */
          activity_id: string;
          kind: "stage" | "other";
          stage_id: number | null;
          note: string | null;
          is_reprocess: boolean;
          started_at: string;
          ended_at: string | null;
          end_reason: "completed" | "paused" | null;
          /** «Registrar tiempo»: se cuenta completo, sin recortar a la jornada. */
          is_manual: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          worker_id: string;
          activity_id?: string;
          kind: "stage" | "other";
          stage_id?: number | null;
          note?: string | null;
          is_reprocess?: boolean;
          started_at?: string;
          ended_at?: string | null;
          end_reason?: "completed" | "paused" | null;
          is_manual?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          worker_id?: string;
          activity_id?: string;
          kind?: "stage" | "other";
          stage_id?: number | null;
          note?: string | null;
          is_reprocess?: boolean;
          started_at?: string;
          ended_at?: string | null;
          end_reason?: "completed" | "paused" | null;
          is_manual?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      work_session_machines: {
        Row: {
          session_id: string;
          machine_id: string;
        };
        Insert: {
          session_id: string;
          machine_id: string;
        };
        Update: {
          session_id?: string;
          machine_id?: string;
        };
        Relationships: [];
      };
      activity_types: {
        Row: {
          id: string;
          name: string;
          /** Texto corto que la tablet muestra bajo el nombre. */
          description: string | null;
          sort_order: number;
          /** Whether the activity can be tied to machines (repairs, installs). */
          allows_machine: boolean;
          is_active: boolean;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          sort_order?: number;
          allows_machine?: boolean;
          is_active?: boolean;
          created_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          description?: string | null;
          sort_order?: number;
          allows_machine?: boolean;
          is_active?: boolean;
          created_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      work_session_activity_types: {
        Row: {
          session_id: string;
          activity_type_id: string;
        };
        Insert: {
          session_id: string;
          activity_type_id: string;
        };
        Update: {
          session_id?: string;
          activity_type_id?: string;
        };
        Relationships: [];
      };
      workers: {
        Row: {
          id: string;
          full_name: string;
          role: string;
          hourly_cost_cop: number | null;
          is_active: boolean;
          display_color: string | null;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          full_name: string;
          role: string;
          hourly_cost_cop?: number | null;
          is_active?: boolean;
          display_color?: string | null;
          created_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          id?: string;
          full_name?: string;
          role?: string;
          hourly_cost_cop?: number | null;
          is_active?: boolean;
          display_color?: string | null;
          created_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      merge_clients: {
        Args: {
          source_client_id: string;
          target_client_id: string;
        };
        Returns: {
          id: string;
          name: string;
          magic_link_token: string;
          created_at: string;
        };
      };
      /** 0031: order_position + reestimated_date en una sola transacción. */
      reorder_production_queue: {
        Args: {
          ordered_machine_ids: string[];
          /** { "<machine uuid>": "yyyy-MM-dd" } */
          reestimated_dates: Json;
        };
        Returns: void;
      };
      /** 0030: mueve las horas de una actividad a otra y borra la de origen. */
      merge_activity_type: {
        Args: {
          source_activity_type_id: string;
          target_activity_type_id: string;
        };
        Returns: void;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
