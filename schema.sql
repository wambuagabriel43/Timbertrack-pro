-- DELIVERABLE 1: Database Schema (PostgreSQL)

-- Users & Roles (RBAC)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) CHECK (role IN ('Admin', 'ProjectManager', 'Staff', 'Contractor', 'Client')),
    hourly_cost DECIMAL(10, 2) DEFAULT 0.00, -- Internal cost tracking
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Projects
CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    client_name VARCHAR(100),
    status VARCHAR(50) DEFAULT 'Estimating',
    start_date DATE,
    due_date DATE,
    agreed_value DECIMAL(12, 2) DEFAULT 0.00, -- Revenue
    overhead_percent DECIMAL(5, 2) DEFAULT 15.00, -- e.g., 15% shop overhead
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Project Lifecycle Images (Visual Documentation)
CREATE TABLE project_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    uploader_id UUID REFERENCES users(id),
    image_url TEXT NOT NULL,
    phase_tag VARCHAR(50) CHECK (phase_tag IN ('Before', 'Design', 'During', 'After')),
    description TEXT,
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Materials (Granular Costing)
CREATE TABLE materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    category VARCHAR(50) CHECK (category IN ('Timber', 'Sheet Goods', 'Hardware', 'Finish')),
    item_name VARCHAR(150) NOT NULL,
    quantity DECIMAL(10, 3) NOT NULL,
    unit VARCHAR(20) NOT NULL, -- 'bd_ft', 'sheet', 'ea', 'liter'
    unit_cost DECIMAL(10, 2) NOT NULL,
    waste_factor DECIMAL(4, 3) DEFAULT 0.00, -- 0.20 = 20% waste
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Labor Logs (Time Tracking)
CREATE TABLE labor_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    task_description VARCHAR(200),
    hours_logged DECIMAL(6, 2) NOT NULL,
    hourly_rate_snapshot DECIMAL(10, 2) NOT NULL, -- Capture rate at time of work
    work_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Contractor Ledgers (Financial Management)
CREATE TABLE contractor_ledgers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    contractor_id UUID REFERENCES users(id),
    description VARCHAR(200) NOT NULL,
    amount DECIMAL(12, 2) NOT NULL,
    status VARCHAR(50) DEFAULT 'Pending', -- 'Pending', 'Approved', 'Paid'
    due_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_project_images_phase ON project_images(project_id, phase_tag);
CREATE INDEX idx_labor_logs_project ON labor_logs(project_id);
