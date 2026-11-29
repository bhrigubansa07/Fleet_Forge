-- ==============================================================================
-- FleetForge — Initial Schema Migration: Vehicles & Telemetry Events
-- Target Database: PostgreSQL 15+ (Supabase)
-- ==============================================================================

-- Enable UUID Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- Table: vehicles (Authoritative Asset Registry)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id VARCHAR(30) NOT NULL UNIQUE,
    vehicle_type VARCHAR(50) NOT NULL,
    registration_number VARCHAR(50) NOT NULL UNIQUE,
    make VARCHAR(50) NOT NULL,
    model VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'IDLE',
    current_speed DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    heading DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    assigned_driver VARCHAR(100),
    assigned_delivery VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    -- Physical constraint validations
    CONSTRAINT chk_vehicles_speed CHECK (current_speed >= 0.0),
    CONSTRAINT chk_vehicles_heading CHECK (heading >= 0.0 AND heading < 360.0),
    CONSTRAINT chk_vehicles_status CHECK (status IN ('MOVING', 'STOPPED', 'IDLE', 'WARNING', 'CRITICAL', 'MAINTENANCE'))
);

-- Indexes on vehicles
CREATE INDEX IF NOT EXISTS idx_vehicles_vehicle_id ON vehicles (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_registration ON vehicles (registration_number);
CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles (status);
CREATE INDEX IF NOT EXISTS idx_vehicles_coords ON vehicles (latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_vehicles_status_speed ON vehicles (status, current_speed);

-- ==============================================================================
-- Table: telemetry_events (Append-Only Time-Series Telemetry Store)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS telemetry_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL,
    vehicle_id VARCHAR(30) NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    speed_kmh DOUBLE PRECISION NOT NULL,
    heading DOUBLE PRECISION NOT NULL,
    battery_soc DOUBLE PRECISION,
    fuel_level DOUBLE PRECISION,
    engine_temperature_c DOUBLE PRECISION,
    tire_pressure_psi DOUBLE PRECISION,
    anomaly_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    source VARCHAR(50) NOT NULL DEFAULT 'simulated-edge',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    -- Uniqueness & Deduplication Constraints
    CONSTRAINT uq_telemetry_event_id UNIQUE (event_id),
    CONSTRAINT uq_telemetry_vehicle_timestamp UNIQUE (vehicle_id, timestamp),

    -- Sensor Bounds Validation
    CONSTRAINT chk_telemetry_speed CHECK (speed_kmh >= 0.0),
    CONSTRAINT chk_telemetry_heading CHECK (heading >= 0.0 AND heading < 360.0),
    CONSTRAINT chk_telemetry_battery CHECK (battery_soc IS NULL OR (battery_soc >= 0.0 AND battery_soc <= 100.0)),
    CONSTRAINT chk_telemetry_fuel CHECK (fuel_level IS NULL OR (fuel_level >= 0.0 AND fuel_level <= 100.0)),
    CONSTRAINT chk_telemetry_anomaly CHECK (anomaly_score >= 0.0 AND anomaly_score <= 1.0)
);

-- Indexes on telemetry_events
CREATE INDEX IF NOT EXISTS idx_telemetry_vehicle_time ON telemetry_events (vehicle_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_timestamp ON telemetry_events (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_event_id ON telemetry_events (event_id);

-- ==============================================================================
-- Supabase Row Level Security (RLS) Configuration
-- ==============================================================================
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE telemetry_events ENABLE ROW LEVEL SECURITY;

-- Deny public anonymous access; service role bypasses RLS
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'vehicles' AND policyname = 'Deny anonymous access to vehicles'
    ) THEN
        CREATE POLICY "Deny anonymous access to vehicles" ON vehicles FOR ALL TO anon USING (false);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'telemetry_events' AND policyname = 'Deny anonymous access to telemetry_events'
    ) THEN
        CREATE POLICY "Deny anonymous access to telemetry_events" ON telemetry_events FOR ALL TO anon USING (false);
    END IF;
END $$;
