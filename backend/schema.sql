-- Saman Nirou private RFQ records; run only in Cloudflare D1
CREATE TABLE IF NOT EXISTS rfq_requests (
 id TEXT PRIMARY KEY NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 requester TEXT,
 contact TEXT,
 item TEXT NOT NULL,
 equipment TEXT,
 part_number TEXT,
 quantity INTEGER NOT NULL,
 city TEXT,
 details TEXT,
 status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','quoted','closed','spam')),
 notification_state TEXT NOT NULL DEFAULT 'pending' CHECK (notification_state IN ('pending','sent','failed','not_configured')),
 consent INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_rfq_created ON rfq_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rfq_status ON rfq_requests(status,created_at DESC);
CREATE TABLE IF NOT EXISTS rfq_rate_limit (
 visitor_hash TEXT PRIMARY KEY NOT NULL,
 window_start INTEGER NOT NULL,
 count INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_rfq_rate_window ON rfq_rate_limit(window_start);
