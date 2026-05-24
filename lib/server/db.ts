import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { DB_PATH, PHOTO_DIR, STORAGE_DIR, THUMB_DIR } from "./config";

let database: DatabaseSync | undefined;
const PHOTO_METADATA_COLUMNS = [
  { name: "title", sql: "ALTER TABLE photos ADD COLUMN title TEXT NOT NULL DEFAULT ''" },
  {
    name: "description",
    sql: "ALTER TABLE photos ADD COLUMN description TEXT NOT NULL DEFAULT ''",
  },
  {
    name: "tags_json",
    sql: "ALTER TABLE photos ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'",
  },
  { name: "captured_at", sql: "ALTER TABLE photos ADD COLUMN captured_at TEXT" },
  { name: "location", sql: "ALTER TABLE photos ADD COLUMN location TEXT NOT NULL DEFAULT ''" },
  {
    name: "auto_tags_json",
    sql: "ALTER TABLE photos ADD COLUMN auto_tags_json TEXT NOT NULL DEFAULT '[]'",
  },
  {
    name: "auto_tag_status",
    sql: "ALTER TABLE photos ADD COLUMN auto_tag_status TEXT NOT NULL DEFAULT 'idle'",
  },
] as const;

export function getDb(): DatabaseSync {
  if (database) {
    return database;
  }

  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  fs.mkdirSync(PHOTO_DIR, { recursive: true });
  fs.mkdirSync(THUMB_DIR, { recursive: true });

  database = new DatabaseSync(DB_PATH);
  database.exec(`
    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      sha256 TEXT NOT NULL UNIQUE,
      storage_path TEXT NOT NULL,
      thumb_path TEXT NOT NULL,
      embedding_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_photos_created_at
      ON photos (created_at DESC);
  `);
  ensurePhotoMetadataColumns(database);

  return database;
}

export function resetDbForTests() {
  database?.close();
  database = undefined;
  fs.rmSync(STORAGE_DIR, { recursive: true, force: true });
}

function ensurePhotoMetadataColumns(db: DatabaseSync) {
  const rows = db
    .prepare("PRAGMA table_info(photos)")
    .all() as Array<{ name: string }>;
  const existing = new Set(rows.map((row) => row.name));

  for (const column of PHOTO_METADATA_COLUMNS) {
    if (!existing.has(column.name)) {
      db.exec(column.sql);
    }
  }
}
