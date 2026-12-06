export type ReviewStatus = "unreviewed" | "confirmed" | "false_positive" | "repaired";
export type SizeClass = "small" | "medium" | "large" | "very_large" | "unknown";
export type SuggestedStatus = "confirmed" | "repaired" | "not_a_pothole";
export type Origin = "rpi_live" | "db_import" | "manual_report" | "demo";

export interface PotholeEvent {
  id: number;
  event_uuid: string;
  schema_version: number;
  created_at_utc: string;
  received_at_utc: string;
  origin: Origin | string;
  device_id: string | null;
  session_id: string | null;
  track_id: number | null;
  class_name: string;
  confidence: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  frame_width: number | null;
  frame_height: number | null;
  bbox_width_px: number | null;
  bbox_height_px: number | null;
  bbox_area_px: number | null;
  bbox_area_ratio: number | null;
  bbox_anomaly: boolean;
  bbox_anomaly_flags: string;
  size_class: SizeClass | string;
  size_rank: number;
  source_name: string | null;
  frame_index: number | null;
  latitude: number | null;
  longitude: number | null;
  gps_fix_type: number | null;
  gps_accuracy_m: number | null;
  gps_age_ms: number | null;
  gps_source: string;
  speed_kmh: number | null;
  speed_source: string;
  speed_clean_kmh: number | null;
  speed_anomaly: boolean;
  speed_anomaly_reason: string | null;
  model_name: string | null;
  model_version: string | null;
  conf_threshold: number | null;
  iou_threshold: number | null;
  first_seen_at_utc: string | null;
  last_seen_at_utc: string | null;
  frame_count: number | null;
  detection_count: number | null;
  review_status: ReviewStatus | string;
  has_missed_pothole: boolean;
  review_notes: string | null;
  reviewed_at_utc: string | null;
  reviewed_by: string | null;
  suggestions_pending: number;
  suggestions_accepted: number;
  suggestions_rejected: number;
}

export interface Stats {
  total: number;
  by_status: Record<string, number>;
  with_gps: number;
  without_gps: number;
  avg_confidence: number | null;
  avg_speed_kmh?: number | null;
  max_speed_kmh?: number | null;
  speed_anomalies_count?: number;
  last_30_days: number;
  last_24_hours: number;
  latest_event_at: string | null;
}

export interface Suggestion {
  id: number;
  event_uuid: string;
  suggested_status: SuggestedStatus | string;
  note: string | null;
  created_at_utc: string;
  status: "pending" | "accepted" | "rejected" | string;
  moderated_at_utc: string | null;
  moderated_by: string | null;
}

export interface Health {
  status: string;
  db: string;
  events_count: number;
}

export interface BatchResult {
  inserted: number;
  skipped_existing: number;
  skipped_no_gps: number;
  errors: { event_uuid: string; reason: string }[];
}

export type ConnectionStatus = "loading" | "live" | "offline" | "demo";
