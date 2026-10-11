// Shared DB abstraction + IPC handler logic.
//
// Single source of truth for the data layer. Both the Electron main process
// (better-sqlite3) and the browser test harness (sql.js shim) implement the
// DbLike interface, so the exact same handler + seed logic runs in both.
//
// Electron-only handlers (file system, dialogs, app metadata) are NOT here —
// they live in the main process and get browser stubs in the test harness.

import {
  finalizeSessionInventory,
  getSessionShootingSummary,
  listResourceLedger,
  listSessionEquipment,
  parseCompatibleAmmoIds,
  recordInitialStockLedger,
  reopenSessionInventory,
  saveSessionEquipment,
  sumPresentLiveAmmo,
  syncSessionAthleteShooting,
  updateSessionShootingDefaults,
} from './equipment-inventory';
import { athleteMatchesEventGender, isAthleteGenderKnown } from './selection-scoring/gender';
import { computeRanks, computeScoreSheet, effectivePass } from './selection-scoring/compute';
import {
  aggregateContentResults,
  maxScoreHintForTemplate,
  passThresholdForTemplate,
  type RawParticipantResultRow,
} from './selection-scoring/aggregate-results';
import { buildAthleteResultProfile, getLeaderboardRowForAthlete } from './selection-scoring/athlete-result-profile';
import { getTemplate, TEMPLATE_IDS } from './selection-scoring/registry';
import type { ScoringTemplateId } from './selection-scoring/types';
import { seedCompetitionEventsIfEmpty } from './selection-scoring/seed-events';
import { seedSelectionHierarchyIfEmpty } from './selection-scoring/seed-hierarchy';
import { normalizeSelectionAttempt } from './selection-scoring/analytics';
import {
  resolveTemplateTarget,
  resolveSppStageTargets,
  isTargetAssignmentKey,
  parseContentTargetOverrides,
  SIM_TARGETS_CONFIG_KEY,
  TARGET_ASSIGNMENT_KEYS,
  DEFAULT_TARGET_ASSIGNMENTS,
  type TargetAssignmentMap,
  type TargetDisplayNameMap,
} from './selection-target-assignments';
import { getSimulatedTarget, scoreShotOnTarget, SIMULATED_TARGETS } from './selection-scoring/simulated-targets';
import { buildAnalyticsAlerts, median, validateAlertSettings, type AnalyticsAlert, type AnalyticsSkillGroup, type AlertSettingsInput } from './athlete-analytics';
import { normalizeAthleteTagName, validateAthleteTagColor, validateAthleteTagName, validateTagIds } from './athlete-tags';
import { listGunFieldSuggestions, upsertGunFieldSuggestions } from './gun-field-suggestions';
import { parseWeekdays, serializeWeekdays, weekdayOccurrenceCount } from './date-utils';
import {
  athleteGunHasAnyField,
  athleteGunPayload,
  isAthleteGunDraftEmpty,
  type AthleteGunDraft,
} from './athlete-guns';
import type { AthleteEvaluationHistory, AthleteEvaluationHistoryInput, SelectionParticipantUpdateInput, SessionRecordRow } from './api-types';

export interface RunResult {
  lastInsertRowid: number;
  changes: number;
}

export interface StmtLike {
  all(...params: any[]): any[];
  get(...params: any[]): any;
  run(...params: any[]): RunResult;
}

export interface DbLike {
  prepare(sql: string): StmtLike;
  exec(sql: string): void;
  transaction<T extends (...args: any[]) => any>(fn: T): T;
}

export type HandlerMap = Record<string, (...args: any[]) => any>;

// ------------------------------------------------------------------
// Build the full data-layer handler map against a DbLike instance.
// ------------------------------------------------------------------
export function createHandlers(db: DbLike): HandlerMap {
  const h: HandlerMap = {};

  // Per-form / per-SPP-stage simulated target assignment + optional display names + soft-hide.
  let cachedAssignment: TargetAssignmentMap | null = null;
  let cachedDisplayNames: TargetDisplayNameMap | null = null;
  let cachedHiddenIds: string[] | null = null;
  let cachedFormDisplayNames: TargetDisplayNameMap | null = null;
  const assignmentMap = (): TargetAssignmentMap => {
    if (cachedAssignment) return cachedAssignment;
    const rows = db.prepare(`SELECT template, target_id FROM selection_target_assignments`).all() as { template: string; target_id: string }[];
    cachedAssignment = rows.reduce((m, r) => {
      if (isTargetAssignmentKey(r.template)) m[r.template] = r.target_id;
      return m;
    }, {} as TargetAssignmentMap);
    return cachedAssignment;
  };
  const displayNameMap = (): TargetDisplayNameMap => {
    if (cachedDisplayNames) return cachedDisplayNames;
    try {
      const rows = db.prepare(`SELECT target_id, name_vi FROM selection_target_display_names`).all() as { target_id: string; name_vi: string }[];
      cachedDisplayNames = rows.reduce((m, r) => {
        m[r.target_id] = r.name_vi;
        return m;
      }, {} as TargetDisplayNameMap);
    } catch {
      cachedDisplayNames = {};
    }
    return cachedDisplayNames;
  };
  const hiddenIdList = (): string[] => {
    if (cachedHiddenIds) return cachedHiddenIds;
    try {
      const rows = db.prepare(
        `SELECT target_id FROM selection_target_visibility WHERE hidden = 1`,
      ).all() as { target_id: string }[];
      cachedHiddenIds = rows.map((r) => r.target_id);
    } catch {
      cachedHiddenIds = [];
    }
    return cachedHiddenIds;
  };
  const assertTargetAssignable = (targetId: string) => {
    if (!getSimulatedTarget(targetId)) throw new Error('Bia không tồn tại');
    if (hiddenIdList().includes(targetId)) {
      throw new Error('Bia đang ẩn — hiện lại trước khi gán hoặc chọn bia khác');
    }
  };
  const usagesOfTarget = (targetId: string): string[] => {
    const labels: Record<string, string> = {
      APM: 'APM',
      SPP_S1: 'SPP giai đoạn 1',
      SPP_S2: 'SPP giai đoạn 2',
      STP: 'STP',
      RFP: 'RFP',
      PAIR: 'PAIR',
    };
    const usages: string[] = [];
    for (const [key, id] of Object.entries(assignmentMap())) {
      if (id === targetId && isTargetAssignmentKey(key)) {
        usages.push(`gán toàn cục ${labels[key] ?? key}`);
      }
    }
    const contents = db.prepare(`SELECT id, name, config_json FROM selection_contents`).all() as Array<{
      id: number;
      name: string;
      config_json: string;
    }>;
    for (const c of contents) {
      const overrides = parseContentTargetOverrides(c.config_json);
      for (const [key, id] of Object.entries(overrides)) {
        if (id === targetId && isTargetAssignmentKey(key)) {
          usages.push(`nội dung "${c.name}" (${labels[key] ?? key})`);
        }
      }
    }
    return usages;
  };
  const replacementForKey = (key: (typeof TARGET_ASSIGNMENT_KEYS)[number], excluding: string): string => {
    const def = DEFAULT_TARGET_ASSIGNMENTS[key];
    if (def !== excluding && !hiddenIdList().includes(def)) return def;
    const alt = SIMULATED_TARGETS.find((t) => t.id !== excluding && !hiddenIdList().includes(t.id));
    if (!alt) throw new Error('Không còn bia khác để thay thế — hiện lại một bia trước khi ẩn');
    return alt.id;
  };
  const reassignTargetUsages = (targetId: string) => {
    const upGlobal = db.prepare(`
      UPDATE selection_target_assignments
      SET target_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE template = ? AND target_id = ?
    `);
    for (const key of TARGET_ASSIGNMENT_KEYS) {
      if (assignmentMap()[key] === targetId) {
        upGlobal.run(replacementForKey(key, targetId), key, targetId);
      }
    }
    cachedAssignment = null;
    const contents = db.prepare(`SELECT id, config_json FROM selection_contents`).all() as Array<{
      id: number;
      config_json: string;
    }>;
    const upContent = db.prepare(`UPDATE selection_contents SET config_json = ? WHERE id = ?`);
    for (const c of contents) {
      const overrides = parseContentTargetOverrides(c.config_json);
      let changed = false;
      const next = { ...overrides };
      for (const key of TARGET_ASSIGNMENT_KEYS) {
        if (next[key] === targetId) {
          next[key] = replacementForKey(key, targetId);
          changed = true;
        }
      }
      if (!changed) continue;
      let cfg: Record<string, unknown> = {};
      try { cfg = JSON.parse(c.config_json || '{}'); } catch { /* giữ {} */ }
      cfg[SIM_TARGETS_CONFIG_KEY] = next;
      upContent.run(JSON.stringify(cfg), c.id);
    }
  };
  const formDisplayNameMap = (): TargetDisplayNameMap => {
    if (cachedFormDisplayNames) return cachedFormDisplayNames;
    try {
      const rows = db.prepare(`SELECT template, name_vi FROM selection_form_display_names`).all() as { template: string; name_vi: string }[];
      cachedFormDisplayNames = rows.reduce((m, r) => {
        m[r.template] = r.name_vi;
        return m;
      }, {} as TargetDisplayNameMap);
    } catch {
      cachedFormDisplayNames = {};
    }
    return cachedFormDisplayNames;
  };
  const assignedForTemplate = (templateId: 'APM' | 'STP' | 'RFP' | 'SPP') =>
    resolveTemplateTarget(templateId, assignmentMap());
  const assignedForNormalize = (templateId: string, configJson?: string | null) => {
    const merged: TargetAssignmentMap = {
      ...assignmentMap(),
      ...parseContentTargetOverrides(configJson),
    };
    if (templateId === 'SPP') return resolveSppStageTargets(merged);
    return resolveTemplateTarget(templateId as 'APM' | 'STP' | 'RFP' | 'SPP', merged);
  };

  type TagRow = { id: number; athlete_id: number; name: string; color: string; is_active: number };
  type EvaluationTagRow = { id: number; name: string; color: string; is_active: boolean };
  const positiveId = (raw: unknown, label: string) => {
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) throw new Error(`${label} không hợp lệ`);
    return id;
  };
  const tagOutput = (row: EvaluationTagRow): EvaluationTagRow => ({
    id: row.id,
    name: row.name,
    color: row.color,
    is_active: Boolean(row.is_active),
  });
  const loadTags = (source: 'selection' | 'training', sourceIds: number[]) => {
    const map = new Map<number, EvaluationTagRow[]>();
    if (!sourceIds.length) return map;
    const placeholders = sourceIds.map(() => '?').join(',');
    // Chỉ trả tag đúng owner — bỏ qua liên kết lệch VĐV (seed cũ / dữ liệu hỏng).
    const rows = source === 'selection'
      ? db.prepare(`
          SELECT l.participant_id AS source_id, t.id, t.name, t.color, t.is_active
          FROM selection_participant_tags l
          JOIN athlete_tags t ON t.id = l.tag_id
          JOIN selection_exam_participants sep ON sep.id = l.participant_id AND sep.athlete_id = t.athlete_id
          WHERE l.participant_id IN (${placeholders})
          ORDER BY l.participant_id, t.id
        `).all(...sourceIds) as Array<{ source_id: number } & EvaluationTagRow>
      : db.prepare(`
          SELECT l.session_record_id AS source_id, t.id, t.name, t.color, t.is_active
          FROM session_record_tags l
          JOIN athlete_tags t ON t.id = l.tag_id
          JOIN session_records sr ON sr.id = l.session_record_id AND sr.athlete_id = t.athlete_id
          WHERE l.session_record_id IN (${placeholders})
          ORDER BY l.session_record_id, t.id
        `).all(...sourceIds) as Array<{ source_id: number } & EvaluationTagRow>;
    for (const row of rows) {
      const tags = map.get(row.source_id) ?? [];
      tags.push(tagOutput(row));
      map.set(row.source_id, tags);
    }
    return map;
  };
  const purgeOrphanTagLinks = (
    table: 'selection_participant_tags' | 'session_record_tags',
    sourceColumn: 'participant_id' | 'session_record_id',
    sourceId: number,
    athleteId: number,
    tx: DbLike = db,
  ) => {
    const orphans = tx.prepare(`
      SELECT l.tag_id AS tag_id
      FROM ${table} l
      JOIN athlete_tags t ON t.id = l.tag_id
      WHERE l.${sourceColumn} = ? AND t.athlete_id <> ?
    `).all(sourceId, athleteId) as Array<{ tag_id: number }>;
    if (!orphans.length) return;
    const del = tx.prepare(`DELETE FROM ${table} WHERE ${sourceColumn} = ? AND tag_id = ?`);
    for (const row of orphans) del.run(sourceId, row.tag_id);
  };
  const assertAttachableOwnedTagIds = (athleteId: number, raw: unknown, currentLinkedIds: number[], tx: DbLike = db) => {
    const ids = validateTagIds(raw);
    if (!ids.length) return ids;
    const rows = tx.prepare(`SELECT id, athlete_id, is_active FROM athlete_tags WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as Array<{ id: number; athlete_id: number; is_active: number }>;
    const byId = new Map(rows.map((row) => [Number(row.id), row]));
    const current = new Set(currentLinkedIds.map(Number));
    const ownerId = Number(athleteId);
    for (const id of ids) {
      const row = byId.get(id);
      if (!row || Number(row.athlete_id) !== ownerId) throw new Error('Tag không thuộc VĐV');
      if (!row.is_active && !current.has(id)) throw new Error('Tag đã bị ẩn');
    }
    return ids;
  };
  const replaceTagIds = (tx: DbLike, table: 'selection_participant_tags' | 'session_record_tags', sourceColumn: 'participant_id' | 'session_record_id', sourceId: number, ids: number[]) => {
    tx.prepare(`DELETE FROM ${table} WHERE ${sourceColumn} = ?`).run(sourceId);
    const insert = tx.prepare(`INSERT INTO ${table} (${sourceColumn}, tag_id) VALUES (?, ?)`);
    for (const tagId of ids) insert.run(sourceId, tagId);
    return ids;
  };
  const replaceTags = (table: 'selection_participant_tags' | 'session_record_tags', sourceColumn: 'participant_id' | 'session_record_id', sourceId: number, athleteId: number, raw: unknown) => {
    const current = db.prepare(`SELECT tag_id FROM ${table} WHERE ${sourceColumn} = ?`).all(sourceId) as Array<{ tag_id: number }>;
    const ids = assertAttachableOwnedTagIds(athleteId, raw, current.map((row) => row.tag_id));
    return replaceTagIds(db, table, sourceColumn, sourceId, ids);
  };
  const replaceSelectionParticipantTags = (participantId: number, athleteId: number, raw: unknown) =>
    replaceTags('selection_participant_tags', 'participant_id', participantId, athleteId, raw);
  const replaceSessionRecordTags = (tx: DbLike, recordId: number, athleteId: number, raw: unknown) => {
    const current = tx.prepare(`SELECT tag_id FROM session_record_tags WHERE session_record_id = ?`).all(recordId) as Array<{ tag_id: number }>;
    const ids = assertAttachableOwnedTagIds(athleteId, raw, current.map((row) => row.tag_id), tx);
    return replaceTagIds(tx, 'session_record_tags', 'session_record_id', recordId, ids);
  };

  // ---- Generic CRUD builder ----
  function crud(entity: string, table: string, columns: string[]) {
    h[`${entity}:list`] = (filter?: Record<string, any>) => {
      let sql = `SELECT * FROM ${table}`;
      const where: string[] = [];
      const params: any[] = [];
      if (filter) {
        for (const [k, v] of Object.entries(filter)) {
          if (v === undefined || v === null) continue;
          where.push(`${k} = ?`);
          params.push(v);
        }
      }
      if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
      sql += ` ORDER BY id DESC`;
      return db.prepare(sql).all(...params);
    };

    h[`${entity}:get`] = (id: number) => {
      return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    };

    h[`${entity}:create`] = (payload: Record<string, any>) => {
      const cols = columns.filter((c) => c in payload);
      const placeholders = cols.map(() => '?').join(', ');
      const values = cols.map((c) => payload[c]);
      const info = db
        .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`)
        .run(...values);
      return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(info.lastInsertRowid);
    };

    h[`${entity}:update`] = (id: number, payload: Record<string, any>) => {
      const cols = columns.filter((c) => c in payload);
      if (!cols.length) return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
      const setClause = cols.map((c) => `${c} = ?`).join(', ');
      const values = cols.map((c) => payload[c]);
      db.prepare(`UPDATE ${table} SET ${setClause} WHERE id = ?`).run(...values, id);
      return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
    };

    h[`${entity}:delete`] = (id: number) => {
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      return { id };
    };
  }

  // ---- Simple CRUD entities ----
  crud('teams', 'teams', ['name', 'description', 'status', 'season_goals', 'coach_notes']);
  crud('athletes', 'athletes', [
    'full_name', 'dob', 'gender', 'phone',
    'avatar_path', 'join_date', 'status', 'notes',
    'athlete_code', 'ethnic_group', 'id_card', 'id_card_issue_date', 'id_card_issue_place', 'email',
    'address', 'temporary_address', 'dormitory', 'height_cm', 'weight_kg', 'skill_group',
    'gear_uniform_rifle', 'gear_shoes_shooting', 'gear_gloves_rifle', 'gear_belt_competition',
    'gear_glasses_shooting', 'gear_blinder', 'gear_ear_protection',
  ]);

  const normalizeAthleteSkillGroup = (payload: Record<string, unknown>) => {
    const g = payload.skill_group;
    if (g === 'group_1' || g === 'group_2' || g === 'group_3') {
      payload.skill_group = g;
    } else {
      payload.skill_group = 'unclassified';
    }
  };

  const athletesCreate = h['athletes:create'] as (payload: Record<string, unknown>) => unknown;
  h['athletes:create'] = (payload: Record<string, unknown>) => {
    if (!payload.gender || (payload.gender !== 'male' && payload.gender !== 'female')) {
      throw new Error('Giới tính là bắt buộc (Nam hoặc Nữ)');
    }
    normalizeAthleteSkillGroup(payload);
    return athletesCreate(payload);
  };
  const athletesUpdate = h['athletes:update'] as (id: number, payload: Record<string, unknown>) => unknown;
  h['athletes:update'] = (id: number, payload: Record<string, unknown>) => {
    if ('skill_group' in payload) normalizeAthleteSkillGroup(payload);
    return athletesUpdate(id, payload);
  };
  crud('disciplines', 'disciplines', [
    'team_id', 'name', 'distance_m', 'series_count',
    'shots_per_series', 'max_score', 'scoring_type', 'is_active',
  ]);
  crud('trainingYears', 'training_years', ['year']);
  const yearExists = (yearId: number) => db.prepare(`SELECT id FROM training_years WHERE id = ?`).get(yearId);
  const yearValue = (raw: unknown) => {
    const year = Number(raw);
    if (!Number.isInteger(year) || year < 1900 || year > 9999) throw new Error('Năm phải gồm 4 chữ số');
    return year;
  };
  const yearById = (raw: unknown) => {
    const id = Number(raw);
    if (!Number.isInteger(id) || !yearExists(id)) throw new Error('Không tìm thấy năm');
    return id;
  };

  h['trainingYears:listWithStats'] = () => db.prepare(`
    SELECT ty.*,
      (SELECT COUNT(*) FROM training_plans tp WHERE tp.year_id = ty.id) AS plan_count,
      (SELECT COUNT(*) FROM plan_competitions pc WHERE pc.year_id = ty.id) AS competition_count,
      (SELECT COUNT(*) FROM plans_period pp WHERE pp.year_id = ty.id) AS period_count
    FROM training_years ty ORDER BY ty.year DESC
  `).all();
  h['trainingYears:get'] = (id: number) => db.prepare(`SELECT * FROM training_years WHERE id = ?`).get(id) ?? null;
  const yearsCreate = h['trainingYears:create'] as (payload: Record<string, unknown>) => unknown;
  h['trainingYears:create'] = (payload: Record<string, unknown>) => {
    const year = yearValue(payload.year);
    if (db.prepare(`SELECT id FROM training_years WHERE year = ?`).get(year)) throw new Error(`Năm "${year}" đã tồn tại`);
    return yearsCreate({ year });
  };
  h['trainingYears:delete'] = (id: number) => {
    const yearId = yearById(id);
    const counts = db.prepare(`SELECT
      (SELECT COUNT(*) FROM training_plans WHERE year_id = ?) AS plans,
      (SELECT COUNT(*) FROM plan_competitions WHERE year_id = ?) AS competitions,
      (SELECT COUNT(*) FROM plans_period WHERE year_id = ?) AS periods
    `).get(yearId, yearId, yearId) as { plans: number; competitions: number; periods: number };
    if (counts.plans || counts.competitions || counts.periods) {
      throw new Error(`Không thể xóa năm: còn ${counts.plans} giáo án, ${counts.competitions} giải, ${counts.periods} kế hoạch`);
    }
    db.prepare(`DELETE FROM training_years WHERE id = ?`).run(yearId);
    return { id: yearId };
  };

  crud('trainingPlans', 'training_plans', [
    'year_id', 'team_id', 'title', 'content', 'discipline_id', 'tags',
  ]);
  const trainingPlansList = h['trainingPlans:list'];
  h['trainingPlans:list'] = (filter?: Record<string, unknown>) => {
    const year_id = filter?.year_id == null ? undefined : yearById(filter.year_id);
    return trainingPlansList(year_id == null ? undefined : { year_id });
  };
  const trainingPlansCreate = h['trainingPlans:create'];
  h['trainingPlans:create'] = (payload: Record<string, unknown>) => {
    if (!String(payload.title ?? '').trim()) throw new Error('Tiêu đề giáo án là bắt buộc');
    const normalized = { ...payload, year_id: yearById(payload.year_id) };
    if ('tags' in normalized) {
      const trimmed = String(normalized.tags ?? '').trim();
      normalized.tags = trimmed || null;
    }
    return trainingPlansCreate(normalized);
  };
  const trainingPlansUpdate = h['trainingPlans:update'];
  h['trainingPlans:update'] = (id: number, payload: Record<string, unknown>) => {
    const existing = db.prepare(`SELECT year_id FROM training_plans WHERE id = ?`).get(id) as { year_id: number } | undefined;
    if (!existing) throw new Error('Không tìm thấy giáo án');
    if ('year_id' in payload && yearById(payload.year_id) !== existing.year_id) throw new Error('Không thể đổi năm của giáo án');
    const { year_id: _ignored, ...safePayload } = payload;
    if ('tags' in safePayload) {
      const trimmed = String(safePayload.tags ?? '').trim();
      safePayload.tags = trimmed || null;
    }
    return trainingPlansUpdate(id, safePayload);
  };
  crud('plansPeriod', 'plans_period', [
    'year_id', 'team_id', 'period_type', 'period_start', 'period_end', 'title', 'content',
  ]);
  const plansPeriodCreate = h['plansPeriod:create'];
  h['plansPeriod:create'] = (payload: Record<string, unknown>) => plansPeriodCreate({ ...payload, year_id: yearById(payload.year_id) });
  const plansPeriodUpdate = h['plansPeriod:update'];
  h['plansPeriod:update'] = (id: number, payload: Record<string, unknown>) => {
    const existing = db.prepare(`SELECT year_id FROM plans_period WHERE id = ?`).get(id) as { year_id: number } | undefined;
    if (!existing) throw new Error('Không tìm thấy kế hoạch');
    if ('year_id' in payload && yearById(payload.year_id) !== existing.year_id) throw new Error('Không thể đổi năm của kế hoạch');
    const { year_id: _ignored, ...safePayload } = payload;
    return plansPeriodUpdate(id, safePayload);
  };

  // ---- Training plan file attachments (PDF/DOCX/XLSX) ----
  const PLAN_FILE_EXTS = new Set(['pdf', 'docx', 'xlsx']);
  const PLAN_FILE_MAX_BYTES = 25 * 1024 * 1024;
  const PLAN_FILE_MAX_COUNT = 20;

  const sanitizePlanFileName = (name: string) => {
    const base = String(name ?? '').split(/[/\\]/).pop() ?? 'file';
    return base.replace(/[^\w.\u00C0-\u024F\u1E00-\u1EFF ()_-]+/g, '_').slice(0, 180) || 'file';
  };
  const normalizePlanFileExt = (fileName: string, extHint?: string) => {
    const fromName = (fileName.split('.').pop() ?? '').toLowerCase();
    const e = (extHint ?? fromName).toLowerCase().replace(/^\./, '');
    return e;
  };
  const deletePlanFileBlobs = (planId: number) => {
    const rows = db.prepare(`SELECT storage_key FROM training_plan_files WHERE plan_id = ?`).all(planId) as { storage_key: string }[];
    const delBlob = db.prepare(`DELETE FROM training_plan_file_blobs WHERE storage_key = ?`);
    for (const r of rows) delBlob.run(r.storage_key);
  };

  const trainingPlansDelete = h['trainingPlans:delete'] as (id: number) => unknown;
  h['trainingPlans:delete'] = (id: number) => {
    deletePlanFileBlobs(id);
    return trainingPlansDelete(id);
  };

  h['planFiles:list'] = (planId: number) => {
    if (!planId) return [];
    return db.prepare(`
      SELECT id, plan_id, file_name, ext, mime, size_bytes, storage_key, sort_order, created_at
      FROM training_plan_files
      WHERE plan_id = ?
      ORDER BY sort_order ASC, id ASC
    `).all(planId);
  };

  h['planFiles:add'] = (payload: {
    planId: number;
    fileName: string;
    mime?: string | null;
    dataBase64: string;
  }) => {
    const planId = Number(payload.planId);
    if (!Number.isFinite(planId)) throw new Error('planId không hợp lệ');
    const plan = db.prepare(`SELECT id FROM training_plans WHERE id = ?`).get(planId);
    if (!plan) throw new Error('Không tìm thấy giáo án');

    const count = (db.prepare(`SELECT COUNT(*) AS n FROM training_plan_files WHERE plan_id = ?`).get(planId) as { n: number }).n;
    if (count >= PLAN_FILE_MAX_COUNT) throw new Error(`Tối đa ${PLAN_FILE_MAX_COUNT} file / giáo án`);

    const fileName = sanitizePlanFileName(payload.fileName);
    const ext = normalizePlanFileExt(fileName);
    if (!PLAN_FILE_EXTS.has(ext)) throw new Error('Chỉ hỗ trợ PDF, DOCX, XLSX');

    const dataBase64 = String(payload.dataBase64 ?? '');
    if (!dataBase64) throw new Error('File rỗng');
    // base64 length ≈ 4/3 of bytes
    const size_bytes = Math.floor((dataBase64.length * 3) / 4);
    if (size_bytes > PLAN_FILE_MAX_BYTES) throw new Error('File vượt quá 25MB');

    const storage_key = `plan-files/${planId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const max = db.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS m FROM training_plan_files WHERE plan_id = ?`).get(planId) as { m: number };
    const mime = payload.mime != null && String(payload.mime).trim() ? String(payload.mime).trim() : null;

    const run = db.transaction(() => {
      db.prepare(`INSERT INTO training_plan_file_blobs (storage_key, data_base64) VALUES (?, ?)`).run(storage_key, dataBase64);
      const info = db.prepare(`
        INSERT INTO training_plan_files (plan_id, file_name, ext, mime, size_bytes, storage_key, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(planId, fileName, ext, mime, size_bytes, storage_key, (max?.m ?? 0) + 1);
      return db.prepare(`
        SELECT id, plan_id, file_name, ext, mime, size_bytes, storage_key, sort_order, created_at
        FROM training_plan_files WHERE id = ?
      `).get(info.lastInsertRowid);
    });
    return run();
  };

  h['planFiles:delete'] = (fileId: number) => {
    const row = db.prepare(`SELECT * FROM training_plan_files WHERE id = ?`).get(fileId) as { storage_key: string } | undefined;
    if (!row) throw new Error('Không tìm thấy file');
    db.transaction(() => {
      db.prepare(`DELETE FROM training_plan_file_blobs WHERE storage_key = ?`).run(row.storage_key);
      db.prepare(`DELETE FROM training_plan_files WHERE id = ?`).run(fileId);
    })();
    return { id: fileId };
  };

  h['planFiles:read'] = (fileId: number) => {
    const row = db.prepare(`
      SELECT id, plan_id, file_name, ext, mime, size_bytes, storage_key
      FROM training_plan_files WHERE id = ?
    `).get(fileId) as Record<string, unknown> | undefined;
    if (!row) throw new Error('Không tìm thấy file');
    const blob = db.prepare(`SELECT data_base64 FROM training_plan_file_blobs WHERE storage_key = ?`)
      .get(row.storage_key) as { data_base64: string } | undefined;
    if (!blob?.data_base64) throw new Error('Dữ liệu file bị thiếu');
    return { ...row, dataBase64: blob.data_base64 };
  };

  h['trainingPlans:copyToYear'] = (rawPlanId: number, rawTargetYearId: number) => {
    const planId = Number(rawPlanId);
    const targetYearId = yearById(rawTargetYearId);
    const source = db.prepare(`SELECT * FROM training_plans WHERE id = ?`).get(planId) as Record<string, any> | undefined;
    if (!source) throw new Error('Không tìm thấy giáo án');
    if (Number(source.year_id) === targetYearId) throw new Error('Hãy chọn năm khác năm hiện tại');
    const files = db.prepare(`
      SELECT f.*, b.data_base64 FROM training_plan_files f
      JOIN training_plan_file_blobs b ON b.storage_key = f.storage_key
      WHERE f.plan_id = ? ORDER BY f.sort_order, f.id
    `).all(planId) as Array<Record<string, any>>;
    const run = db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO training_plans (year_id, team_id, title, content, discipline_id, tags)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(targetYearId, source.team_id, source.title, source.content, source.discipline_id, source.tags);
      const newPlanId = Number(info.lastInsertRowid);
      const insertBlob = db.prepare(`INSERT INTO training_plan_file_blobs (storage_key, data_base64) VALUES (?, ?)`);
      const insertFile = db.prepare(`
        INSERT INTO training_plan_files (plan_id, file_name, ext, mime, size_bytes, storage_key, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      files.forEach((file, i) => {
        const storageKey = `plan-files/${newPlanId}/${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 10)}.${file.ext}`;
        insertBlob.run(storageKey, file.data_base64);
        insertFile.run(newPlanId, file.file_name, file.ext, file.mime, file.size_bytes, storageKey, file.sort_order);
      });
      return db.prepare(`SELECT * FROM training_plans WHERE id = ?`).get(newPlanId);
    });
    return run();
  };

  // ---- Plan board: competition → stage → library plans ----
  const PLAN_SKILL_GROUPS = ['group_1', 'group_2', 'group_3', 'unclassified'] as const;
  const normalizePlanSkillGroup = (v: unknown): (typeof PLAN_SKILL_GROUPS)[number] => {
    if (v === 'group_1' || v === 'group_2' || v === 'group_3') return v;
    return 'unclassified';
  };

  h['planCompetitions:create'] = (payload: Record<string, unknown>) => {
    const name = String(payload.name ?? '').trim();
    if (!name) throw new Error('Tên giải là bắt buộc');
    const year_id = yearById(payload.year_id);
    const skill_group = normalizePlanSkillGroup(payload.skill_group);
    const note = payload.note != null && String(payload.note).trim() ? String(payload.note).trim() : null;
    const max = db.prepare(
      `SELECT COALESCE(MAX(sort_order), 0) AS m FROM plan_competitions WHERE year_id = ? AND skill_group = ?`,
    ).get(year_id, skill_group) as { m: number };
    const info = db.prepare(`
      INSERT INTO plan_competitions (year_id, skill_group, name, note, sort_order)
      VALUES (?, ?, ?, ?, ?)
    `).run(year_id, skill_group, name, note, (max?.m ?? 0) + 1);
    return db.prepare(`SELECT * FROM plan_competitions WHERE id = ?`).get(info.lastInsertRowid);
  };
  h['planCompetitions:update'] = (id: number, payload: Record<string, unknown>) => {
    const row = db.prepare(`SELECT * FROM plan_competitions WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!row) throw new Error('Không tìm thấy giải');
    const name = payload.name !== undefined ? String(payload.name).trim() : String(row.name);
    if (!name) throw new Error('Tên giải là bắt buộc');
    const note = payload.note !== undefined
      ? (payload.note != null && String(payload.note).trim() ? String(payload.note).trim() : null)
      : (row.note as string | null);
    const skill_group = payload.skill_group !== undefined
      ? normalizePlanSkillGroup(payload.skill_group)
      : String(row.skill_group);
    db.prepare(`UPDATE plan_competitions SET name = ?, note = ?, skill_group = ? WHERE id = ?`)
      .run(name, note, skill_group, id);
    return db.prepare(`SELECT * FROM plan_competitions WHERE id = ?`).get(id);
  };
  h['planCompetitions:delete'] = (id: number) => {
    db.prepare(`DELETE FROM plan_competitions WHERE id = ?`).run(id);
    return { id };
  };

  const isoDate = (raw: unknown, label: string): string => {
    const value = String(raw ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${label} không hợp lệ`);
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new Error(`${label} không hợp lệ`);
    }
    return value;
  };
  const inclusiveDays = (start: string, end: string) => {
    const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
    if (days < 1) throw new Error('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc');
    return days;
  };
  const weekCount = (start: string | null, end: string | null) =>
    start && end ? Math.ceil(inclusiveDays(start, end) / 7) : null;
  const normalizeWeekdays = (raw: unknown): string | null => {
    if (raw == null) return null;
    if (Array.isArray(raw)) return serializeWeekdays(raw as number[]);
    if (typeof raw === 'string') return serializeWeekdays(parseWeekdays(raw));
    return null;
  };
  const parseClock = (raw: unknown, label: string): string | null => {
    if (raw == null || raw === '') return null;
    const value = String(raw).trim();
    if (!/^\d{2}:\d{2}$/.test(value)) throw new Error(`${label} không hợp lệ (HH:MM)`);
    const [h, m] = value.split(':').map(Number);
    if (h < 0 || h > 23 || m < 0 || m > 59) throw new Error(`${label} không hợp lệ`);
    return value;
  };
  const validateClockRange = (startTime: string | null, endTime: string | null, startDate?: string, endDate?: string) => {
    if (!startTime && !endTime) return;
    if (!startTime || !endTime) throw new Error('Phải có đủ giờ bắt đầu và kết thúc');
    if (startDate && endDate && startDate < endDate) return;
    if (startTime >= endTime) throw new Error('Giờ kết thúc phải sau giờ bắt đầu');
  };
  const loadAmmoScheduleLines = (scheduleIds: number[]) => {
    if (!scheduleIds.length) return new Map<number, Array<{ id: number; resource_id: number; resource_name: string; quantity: number }>>();
    const placeholders = scheduleIds.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT l.id, l.schedule_id, l.resource_id, r.name AS resource_name, l.quantity
      FROM plan_stage_athlete_ammo_schedule_lines l
      JOIN resources r ON r.id = l.resource_id
      WHERE l.schedule_id IN (${placeholders})
      ORDER BY l.schedule_id, l.sort_order, l.id
    `).all(...scheduleIds) as Array<{ id: number; schedule_id: number; resource_id: number; resource_name: string; quantity: number }>;
    const map = new Map<number, typeof rows>();
    for (const row of rows) {
      const list = map.get(row.schedule_id) ?? [];
      list.push(row);
      map.set(row.schedule_id, list);
    }
    return map;
  };
  const loadAmmoTemplateLines = (templateIds: number[]) => {
    if (!templateIds.length) return new Map<number, Array<{ id: number; resource_id: number; resource_name: string; unit: string | null; quantity: number }>>();
    const placeholders = templateIds.map(() => '?').join(',');
    const rows = db.prepare(`
      SELECT l.id, l.template_id, l.resource_id, r.name AS resource_name, r.unit, l.quantity
      FROM ammo_plan_template_lines l
      JOIN resources r ON r.id = l.resource_id
      WHERE l.template_id IN (${placeholders})
      ORDER BY l.template_id, l.sort_order, l.id
    `).all(...templateIds) as Array<{ id: number; template_id: number; resource_id: number; resource_name: string; unit: string | null; quantity: number }>;
    const map = new Map<number, typeof rows>();
    for (const row of rows) {
      const list = map.get(row.template_id) ?? [];
      list.push(row);
      map.set(row.template_id, list);
    }
    return map;
  };
  const validateAmmoLines = (lines: unknown) => {
    if (!Array.isArray(lines) || lines.length === 0) throw new Error('Kế hoạch đạn phải có ít nhất một loại đạn');
    return lines.map((line, index) => {
      const resourceId = Number((line as { resource_id?: unknown }).resource_id);
      const qty = Number((line as { quantity?: unknown }).quantity);
      if (!Number.isInteger(resourceId) || resourceId <= 0) throw new Error(`Loại đạn dòng ${index + 1} không hợp lệ`);
      if (!Number.isInteger(qty) || qty <= 0) throw new Error(`Số lượng dòng ${index + 1} phải là số nguyên dương`);
      const resource = db.prepare(`SELECT id, resource_type FROM resources WHERE id = ?`).get(resourceId) as { id: number; resource_type: string } | undefined;
      if (!resource || resource.resource_type !== 'ammo') throw new Error(`Dòng ${index + 1}: resource phải là loại đạn`);
      return { resource_id: resource.id, quantity: qty };
    });
  };
  const stageMeta = (stageId: number) => db.prepare(`
    SELECT ps.*, pc.year_id, pc.skill_group, ty.year
    FROM plan_stages ps
    JOIN plan_competitions pc ON pc.id = ps.competition_id
    JOIN training_years ty ON ty.id = pc.year_id
    WHERE ps.id = ?
  `).get(stageId) as (Record<string, unknown> & { year_id: number; skill_group: string; year: number }) | undefined;
  // Year bound is not hard-blocked: UI confirms when stage dates leave the plan year.
  // Calendar items are still constrained to the stage via validateItemRange.
  const validateStageRange = (_stage: { year: number }, rawStart: unknown, rawEnd: unknown) => {
    const start = isoDate(rawStart, 'Ngày bắt đầu');
    const end = isoDate(rawEnd, 'Ngày kết thúc');
    if (start > end) throw new Error('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc');
    inclusiveDays(start, end);
    return { start, end };
  };
  const validateAthlete = (stage: { skill_group: string }, athleteId: number) => {
    const athlete = db.prepare(`SELECT id, status, skill_group, full_name FROM athletes WHERE id = ?`).get(athleteId) as
      { id: number; status: string; skill_group: string; full_name: string } | undefined;
    if (!athlete) throw new Error('Không tìm thấy VĐV');
    if (athlete.status !== 'active') throw new Error('VĐV không còn hoạt động');
    if (athlete.skill_group !== stage.skill_group) throw new Error('VĐV không thuộc nhóm của giai đoạn');
    return athlete;
  };
  const validateItemRange = (stage: { start_date: string; end_date: string }, start: string, end: string) => {
    if (start < stage.start_date || end > stage.end_date) throw new Error('Khoảng áp dụng vượt giai đoạn');
  };
  const checkStageOverlap = (competitionId: number, stageId: number | null, start: string, end: string) => {
    const conflict = db.prepare(`
      SELECT id, name, start_date, end_date FROM plan_stages
      WHERE competition_id = ? AND (? IS NULL OR id <> ?)
        AND start_date IS NOT NULL AND end_date IS NOT NULL
        AND start_date <= ? AND end_date >= ? LIMIT 1
    `).get(competitionId, stageId, stageId, end, start) as
      { id: number; name: string; start_date: string; end_date: string } | undefined;
    if (conflict) {
      const fmt = (iso: string) => {
        const [y, m, d] = iso.split('-');
        return y && m && d ? `${d}/${m}/${y}` : iso;
      };
      throw new Error(
        `Trùng ngày với giai đoạn "${conflict.name}" (${fmt(conflict.start_date)} → ${fmt(conflict.end_date)}). `
        + 'Trong cùng một giải, các giai đoạn không được chồng ngày.',
      );
    }
  };

  h['planStages:create'] = (payload: Record<string, unknown>) => {
    const competitionId = Number(payload.competition_id);
    if (!Number.isInteger(competitionId) || competitionId <= 0) throw new Error('competition_id không hợp lệ');
    const comp = db.prepare(`SELECT id, year_id FROM plan_competitions WHERE id = ?`).get(competitionId) as { id: number; year_id: number } | undefined;
    if (!comp) throw new Error('Không tìm thấy giải');
    const year = db.prepare(`SELECT year FROM training_years WHERE id = ?`).get(comp.year_id) as { year: number };
    const { start, end } = validateStageRange(year, payload.start_date, payload.end_date);
    checkStageOverlap(competitionId, null, start, end);
    const name = String(payload.name ?? '').trim();
    if (!name) throw new Error('Tên giai đoạn là bắt buộc');
    const note = payload.note != null && String(payload.note).trim() ? String(payload.note).trim() : null;
    const max = db.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS m FROM plan_stages WHERE competition_id = ?`).get(competitionId) as { m: number };
    const info = db.prepare(`
      INSERT INTO plan_stages (competition_id, name, note, sort_order, start_date, end_date)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(competitionId, name, note, (max?.m ?? 0) + 1, start, end);
    return db.prepare(`SELECT * FROM plan_stages WHERE id = ?`).get(info.lastInsertRowid);
  };
  h['planStages:update'] = (id: number, payload: Record<string, unknown>) => {
    const row = stageMeta(id);
    if (!row) throw new Error('Không tìm thấy giai đoạn');
    const name = payload.name !== undefined ? String(payload.name).trim() : String(row.name);
    if (!name) throw new Error('Tên giai đoạn là bắt buộc');
    const note = payload.note !== undefined
      ? (payload.note != null && String(payload.note).trim() ? String(payload.note).trim() : null)
      : (row.note as string | null);
    const hasDates = payload.start_date !== undefined || payload.end_date !== undefined;
    const rawStart = hasDates ? payload.start_date : row.start_date;
    const rawEnd = hasDates ? payload.end_date : row.end_date;
    // Normalize empty strings to null — empty-string dates slip past the null-pairing
    // check below and get persisted as '', which reads back falsy ("Chưa có ngày").
    const start = rawStart == null || String(rawStart).trim() === '' ? null : String(rawStart).trim();
    const end = rawEnd == null || String(rawEnd).trim() === '' ? null : String(rawEnd).trim();
    if ((start == null) !== (end == null)) throw new Error('Giai đoạn phải có đủ ngày bắt đầu và kết thúc');
    if (start && end) {
      const range = validateStageRange(row, start, end);
      checkStageOverlap(Number(row.competition_id), id, range.start, range.end);
      const items = db.prepare(`
        SELECT start_date, end_date FROM plan_stage_athlete_plans WHERE stage_id = ?
        UNION ALL SELECT start_date, end_date FROM plan_stage_athlete_ammo_schedules WHERE stage_id = ?
        UNION ALL SELECT start_date, end_date FROM plan_stage_athlete_ammo_plans WHERE stage_id = ?
      `).all(id, id, id) as Array<{ start_date: string | null; end_date: string | null }>;
      for (const item of items) if (item.start_date && item.end_date) validateItemRange({ start_date: range.start, end_date: range.end }, item.start_date, item.end_date);
    }
    db.transaction(() => {
      db.prepare(`UPDATE plan_stages SET name = ?, note = ?, start_date = ?, end_date = ? WHERE id = ?`)
        .run(name, note, start, end, id);
      if (start && end) db.prepare(`
        UPDATE plan_stage_athlete_plans SET start_date = ?, end_date = ?
        WHERE stage_id = ? AND (start_date IS NULL OR end_date IS NULL)
      `).run(start, end, id);
    })();
    return db.prepare(`SELECT * FROM plan_stages WHERE id = ?`).get(id);
  };
  h['planStages:delete'] = (id: number) => {
    db.prepare(`DELETE FROM plan_stages WHERE id = ?`).run(id);
    return { id };
  };
  h['planStageAthleteCalendar:get'] = (stageId: number, athleteId: number) => {
    const stage = stageMeta(stageId);
    if (!stage) throw new Error('Không tìm thấy giai đoạn');
    if (!stage.start_date || !stage.end_date) throw new Error('Giai đoạn chưa có ngày — hãy bổ sung ngày trước khi mở calendar');
    const athlete = validateAthlete(stage, athleteId);
    const plans = db.prepare(`
      SELECT psap.id, psap.plan_id, tp.title, psap.start_date, psap.end_date, psap.start_time, psap.end_time, psap.weekdays
      FROM plan_stage_athlete_plans psap JOIN training_plans tp ON tp.id = psap.plan_id
      WHERE psap.stage_id = ? AND psap.athlete_id = ? ORDER BY psap.start_date, psap.id
    `).all(stageId, athleteId) as Array<{ id: number; plan_id: number; title: string; start_date: string; end_date: string; start_time: string | null; end_time: string | null; weekdays: string | null }>;
    const ammoRows = db.prepare(`
      SELECT id, template_id, name, start_date, end_date, start_time, end_time, note, weekdays
      FROM plan_stage_athlete_ammo_schedules
      WHERE stage_id = ? AND athlete_id = ?
        AND start_date <= ? AND end_date >= ?
      ORDER BY start_date, id
    `).all(stageId, athleteId, stage.end_date, stage.start_date) as Array<{ id: number; template_id: number | null; name: string; start_date: string; end_date: string; start_time: string | null; end_time: string | null; note: string | null; weekdays: string | null }>;
    const lineMap = loadAmmoScheduleLines(ammoRows.map((r) => r.id));
    const ammoSchedules = ammoRows.map((row) => ({
      ...row,
      lines: (lineMap.get(row.id) ?? []).map((l) => ({
        id: l.id, resource_id: l.resource_id, resource_name: l.resource_name, quantity: l.quantity,
      })),
    }));
    const availablePlans = db.prepare(`
      SELECT id, title, tags FROM training_plans WHERE year_id = ? ORDER BY title COLLATE NOCASE, id
    `).all(stage.year_id);
    const templateRows = db.prepare(`
      SELECT id, year_id, name, description, sort_order FROM ammo_plan_templates
      WHERE year_id = ? ORDER BY sort_order, name COLLATE NOCASE, id
    `).all(stage.year_id) as Array<{ id: number; year_id: number; name: string; description: string | null; sort_order: number }>;
    const templateLineMap = loadAmmoTemplateLines(templateRows.map((t) => t.id));
    const ammoTemplates = templateRows.map((t) => ({
      ...t,
      lines: (templateLineMap.get(t.id) ?? []).map((l) => ({
        id: l.id, resource_id: l.resource_id, resource_name: l.resource_name, unit: l.unit, quantity: l.quantity,
      })),
    }));
    const ammoResources = db.prepare(`
      SELECT id, name, unit, current_qty FROM resources WHERE resource_type = 'ammo' ORDER BY name COLLATE NOCASE, id
    `).all();
    const peerAthletes = db.prepare(`
      SELECT id, full_name, athlete_code, avatar_path
      FROM athletes
      WHERE status = 'active' AND skill_group = ? AND id != ?
      ORDER BY full_name COLLATE NOCASE, id
    `).all(stage.skill_group, athleteId) as Array<{ id: number; full_name: string; athlete_code: string | null; avatar_path: string | null }>;
    const targetResultRows = db.prepare(`
      SELECT id, target_date, target_id, shots, total_score, inner_tens, notes, photo_path
      FROM plan_stage_athlete_target_results
      WHERE stage_id = ? AND athlete_id = ?
        AND target_date >= ? AND target_date <= ?
      ORDER BY target_date, id
    `).all(stageId, athleteId, stage.start_date, stage.end_date) as Array<{
      id: number; target_date: string; target_id: string; shots: string; total_score: number;
      inner_tens: number; notes: string | null; photo_path: string | null;
    }>;
    const targetResults = targetResultRows.map((r) => ({
      ...r,
      shots: JSON.parse(r.shots) as Array<{ id: string; nx: number; ny: number; score: number; innerTen: boolean }>,
      photo_path: r.photo_path ?? null,
    }));
    return {
      stage: { ...stage, week_count: weekCount(stage.start_date as string, stage.end_date as string) },
      athlete,
      plans,
      ammoSchedules,
      targetResults,
      availablePlans,
      ammoTemplates,
      ammoResources,
      peerAthletes,
    };
  };
  const calendarStage = (stageId: number, athleteId: number) => {
    const stage = stageMeta(stageId);
    if (!stage) throw new Error('Không tìm thấy giai đoạn');
    if (!stage.start_date || !stage.end_date) throw new Error('Giai đoạn chưa có ngày');
    validateAthlete(stage, athleteId);
    return stage as typeof stage & { start_date: string; end_date: string };
  };
  const validateCalendarRange = (stageId: number, athleteId: number, startRaw: unknown, endRaw: unknown) => {
    const stage = calendarStage(stageId, athleteId);
    const { start, end } = validateStageRange({ year: Number(stage.year) }, startRaw, endRaw);
    validateItemRange(stage, start, end);
    return { stage, start, end };
  };
  h['planStageAthletePlans:create'] = (stageId: number, athleteId: number, planId: number, startDate: unknown, endDate: unknown, startTime?: unknown, endTime?: unknown, weekdays?: unknown) => {
    const { stage, start, end } = validateCalendarRange(stageId, athleteId, startDate, endDate);
    const st = parseClock(startTime, 'Giờ bắt đầu');
    const et = parseClock(endTime, 'Giờ kết thúc');
    validateClockRange(st, et, start, end);
    const plan = db.prepare(`SELECT id, title, year_id FROM training_plans WHERE id = ?`).get(Number(planId)) as
      { id: number; title: string; year_id: number } | undefined;
    if (!plan) throw new Error('Không tìm thấy giáo án');
    if (plan.year_id !== stage.year_id) throw new Error('Giáo án và giai đoạn phải cùng năm');
    const existing = db.prepare(`SELECT id FROM plan_stage_athlete_plans WHERE stage_id = ? AND athlete_id = ? AND plan_id = ?`).get(stageId, athleteId, plan.id) as { id: number } | undefined;
    if (existing) return h['planStageAthletePlans:updateRange'](existing.id, startDate, endDate, startTime, endTime, weekdays);
    const wd = normalizeWeekdays(weekdays);
    const info = db.prepare(`INSERT INTO plan_stage_athlete_plans (stage_id, athlete_id, plan_id, sort_order, start_date, end_date, start_time, end_time, weekdays) VALUES (?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM plan_stage_athlete_plans WHERE stage_id = ? AND athlete_id = ?), 1), ?, ?, ?, ?, ?)`).run(stageId, athleteId, plan.id, stageId, athleteId, start, end, st, et, wd);
    return db.prepare(`SELECT psap.id, psap.plan_id, tp.title, psap.start_date, psap.end_date, psap.start_time, psap.end_time, psap.weekdays FROM plan_stage_athlete_plans psap JOIN training_plans tp ON tp.id = psap.plan_id WHERE psap.id = ?`).get(info.lastInsertRowid);
  };
  h['planStageAthletePlans:updateRange'] = (id: number, startDate: unknown, endDate: unknown, startTime?: unknown, endTime?: unknown, weekdays?: unknown) => {
    const row = db.prepare(`SELECT stage_id, athlete_id FROM plan_stage_athlete_plans WHERE id = ?`).get(id) as { stage_id: number; athlete_id: number } | undefined;
    if (!row) throw new Error('Không tìm thấy lịch giáo án');
    const { start, end } = validateCalendarRange(row.stage_id, row.athlete_id, startDate, endDate);
    let st: string | null = null;
    let et: string | null = null;
    let wd: string | null;
    if (startTime !== undefined || endTime !== undefined) {
      st = parseClock(startTime, 'Giờ bắt đầu');
      et = parseClock(endTime, 'Giờ kết thúc');
      validateClockRange(st, et, start, end);
    } else {
      const existing = db.prepare(`SELECT start_time, end_time FROM plan_stage_athlete_plans WHERE id = ?`).get(id) as { start_time: string | null; end_time: string | null };
      st = existing.start_time;
      et = existing.end_time;
    }
    if (weekdays !== undefined) wd = normalizeWeekdays(weekdays);
    else wd = (db.prepare(`SELECT weekdays FROM plan_stage_athlete_plans WHERE id = ?`).get(id) as { weekdays: string | null }).weekdays;
    db.prepare(`UPDATE plan_stage_athlete_plans SET start_date = ?, end_date = ?, start_time = ?, end_time = ?, weekdays = ? WHERE id = ?`).run(start, end, st, et, wd, id);
    return db.prepare(`SELECT psap.id, psap.plan_id, tp.title, psap.start_date, psap.end_date, psap.start_time, psap.end_time, psap.weekdays FROM plan_stage_athlete_plans psap JOIN training_plans tp ON tp.id = psap.plan_id WHERE psap.id = ?`).get(id);
  };
  h['planStageAthletePlans:delete'] = (id: number) => {
    const row = db.prepare(`SELECT stage_id, athlete_id FROM plan_stage_athlete_plans WHERE id = ?`).get(id) as { stage_id: number; athlete_id: number } | undefined;
    if (!row) return { id };
    calendarStage(row.stage_id, row.athlete_id);
    db.prepare(`DELETE FROM plan_stage_athlete_plans WHERE id = ?`).run(id);
    return { id };
  };
  h['planStageAthleteAmmoSchedules:create'] = (stageId: number, athleteId: number, payload: Record<string, unknown>) => {
    const stage = calendarStage(stageId, athleteId);
    const templateId = payload.template_id != null ? Number(payload.template_id) : null;
    const { start, end } = validateCalendarRange(stageId, athleteId, payload.start_date ?? payload.startDate, payload.end_date ?? payload.endDate);
    const st = parseClock(payload.start_time ?? payload.startTime, 'Giờ bắt đầu');
    const et = parseClock(payload.end_time ?? payload.endTime, 'Giờ kết thúc');
    validateClockRange(st, et, start, end);
    let name = payload.name != null ? String(payload.name).trim() : '';
    let lines = payload.lines != null ? validateAmmoLines(payload.lines) : null;
    if (templateId) {
      const template = db.prepare(`SELECT id, name, year_id FROM ammo_plan_templates WHERE id = ?`).get(templateId) as { id: number; name: string; year_id: number } | undefined;
      if (!template || template.year_id !== stage.year_id) throw new Error('Không tìm thấy mẫu kế hoạch đạn');
      if (!name) name = template.name;
      if (!lines) {
        const templateLines = db.prepare(`SELECT resource_id, quantity FROM ammo_plan_template_lines WHERE template_id = ? ORDER BY sort_order, id`).all(templateId) as Array<{ resource_id: number; quantity: number }>;
        if (!templateLines.length) throw new Error('Mẫu kế hoạch đạn chưa có loại đạn');
        lines = templateLines;
      }
    }
    if (!name) throw new Error('Tên kế hoạch đạn là bắt buộc');
    if (!lines) throw new Error('Kế hoạch đạn phải có ít nhất một loại đạn');
    const note = payload.note != null && String(payload.note).trim() ? String(payload.note).trim() : null;
    const wd = normalizeWeekdays(payload.weekdays ?? payload.weekDays);
    const tx = db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO plan_stage_athlete_ammo_schedules
          (stage_id, athlete_id, template_id, name, start_date, end_date, start_time, end_time, note, weekdays)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(stageId, athleteId, templateId, name, start, end, st, et, note, wd);
      const scheduleId = Number(info.lastInsertRowid);
      const ins = db.prepare(`INSERT INTO plan_stage_athlete_ammo_schedule_lines (schedule_id, resource_id, quantity, sort_order) VALUES (?, ?, ?, ?)`);
      lines!.forEach((line, index) => ins.run(scheduleId, line.resource_id, line.quantity, index + 1));
      return scheduleId;
    });
    const scheduleId = tx();
    const row = db.prepare(`SELECT id, template_id, name, start_date, end_date, start_time, end_time, note, weekdays FROM plan_stage_athlete_ammo_schedules WHERE id = ?`).get(scheduleId) as { id: number; template_id: number | null; name: string; start_date: string; end_date: string; start_time: string | null; end_time: string | null; note: string | null; weekdays: string | null };
    const lineMap = loadAmmoScheduleLines([scheduleId]);
    return { ...row, lines: (lineMap.get(scheduleId) ?? []).map((l) => ({ id: l.id, resource_id: l.resource_id, resource_name: l.resource_name, quantity: l.quantity })) };
  };
  h['planStageAthleteAmmoSchedules:update'] = (id: number, payload: Record<string, unknown>) => {
    const row = db.prepare(`SELECT stage_id, athlete_id FROM plan_stage_athlete_ammo_schedules WHERE id = ?`).get(id) as { stage_id: number; athlete_id: number } | undefined;
    if (!row) throw new Error('Không tìm thấy kế hoạch đạn');
    const { start, end } = validateCalendarRange(row.stage_id, row.athlete_id, payload.start_date ?? payload.startDate, payload.end_date ?? payload.endDate);
    const st = parseClock(payload.start_time ?? payload.startTime, 'Giờ bắt đầu');
    const et = parseClock(payload.end_time ?? payload.endTime, 'Giờ kết thúc');
    validateClockRange(st, et, start, end);
    const name = String(payload.name ?? '').trim();
    if (!name) throw new Error('Tên kế hoạch đạn là bắt buộc');
    const lines = validateAmmoLines(payload.lines);
    const note = payload.note != null && String(payload.note).trim() ? String(payload.note).trim() : null;
    let wd: string | null;
    if (payload.weekdays !== undefined || payload.weekDays !== undefined) wd = normalizeWeekdays(payload.weekdays ?? payload.weekDays);
    else wd = (db.prepare(`SELECT weekdays FROM plan_stage_athlete_ammo_schedules WHERE id = ?`).get(id) as { weekdays: string | null }).weekdays;
    db.transaction(() => {
      db.prepare(`
        UPDATE plan_stage_athlete_ammo_schedules
        SET name = ?, start_date = ?, end_date = ?, start_time = ?, end_time = ?, note = ?, weekdays = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(name, start, end, st, et, note, wd, id);
      db.prepare(`DELETE FROM plan_stage_athlete_ammo_schedule_lines WHERE schedule_id = ?`).run(id);
      const ins = db.prepare(`INSERT INTO plan_stage_athlete_ammo_schedule_lines (schedule_id, resource_id, quantity, sort_order) VALUES (?, ?, ?, ?)`);
      lines.forEach((line, index) => ins.run(id, line.resource_id, line.quantity, index + 1));
    })();
    const updated = db.prepare(`SELECT id, template_id, name, start_date, end_date, start_time, end_time, note, weekdays FROM plan_stage_athlete_ammo_schedules WHERE id = ?`).get(id) as { id: number; template_id: number | null; name: string; start_date: string; end_date: string; start_time: string | null; end_time: string | null; note: string | null; weekdays: string | null };
    const lineMap = loadAmmoScheduleLines([id]);
    return { ...updated, lines: (lineMap.get(id) ?? []).map((l) => ({ id: l.id, resource_id: l.resource_id, resource_name: l.resource_name, quantity: l.quantity })) };
  };
  h['planStageAthleteAmmoSchedules:delete'] = (id: number) => {
    const row = db.prepare(`SELECT stage_id, athlete_id FROM plan_stage_athlete_ammo_schedules WHERE id = ?`).get(id) as { stage_id: number; athlete_id: number } | undefined;
    if (!row) return { id };
    calendarStage(row.stage_id, row.athlete_id);
    db.prepare(`DELETE FROM plan_stage_athlete_ammo_schedules WHERE id = ?`).run(id);
    return { id };
  };
  // ---- Target results (bia đạn) ----
  const computeTargetScore = (targetId: string, shots: Array<{ nx: number; ny: number }>) => {
    const target = getSimulatedTarget(targetId);
    if (!target) throw new Error(`Loại bia không hợp lệ: ${targetId}`);
    let totalScore = 0;
    let innerTens = 0;
    for (const s of shots) {
      const { score, innerTen } = scoreShotOnTarget(target, s.nx, s.ny);
      totalScore += score;
      if (innerTen) innerTens++;
    }
    return { totalScore, innerTens };
  };
  const validateTargetDate = (stage: { start_date: string | null; end_date: string | null }, dateRaw: unknown) => {
    if (typeof dateRaw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) throw new Error('Ngày tập bắn không hợp lệ');
    if (stage.start_date && dateRaw < stage.start_date) throw new Error('Ngày nằm ngoài giai đoạn');
    if (stage.end_date && dateRaw > stage.end_date) throw new Error('Ngày nằm ngoài giai đoạn');
    return dateRaw;
  };
  const normalizeTargetPhotoPath = (raw: unknown): string | null => {
    if (raw == null) return null;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          if (!Array.isArray(parsed)) return trimmed;
          const list = parsed
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 3);
          return list.length ? JSON.stringify(list) : null;
        } catch {
          return trimmed;
        }
      }
      return trimmed;
    }
    if (Array.isArray(raw)) {
      const list = raw
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, 3);
      return list.length ? JSON.stringify(list) : null;
    }
    throw new Error('Ảnh bia không hợp lệ');
  };
  h['planStageAthleteTargetResult:create'] = (stageId: number, athleteId: number, payload: Record<string, unknown>) => {
    const stage = calendarStage(stageId, athleteId);
    const targetDate = validateTargetDate(stage, payload.target_date ?? payload.targetDate);
    const targetId = String(payload.target_id ?? payload.targetId ?? '');
    assertTargetAssignable(targetId);
    const shots = Array.isArray(payload.shots) ? payload.shots : [];
    const { totalScore, innerTens } = computeTargetScore(targetId, shots as Array<{ nx: number; ny: number }>);
    const notes = payload.notes != null && String(payload.notes).trim() ? String(payload.notes).trim() : null;
    const photoPath = normalizeTargetPhotoPath(payload.photo_path ?? payload.photoPath ?? payload.photos);
    const info = db.prepare(`
      INSERT INTO plan_stage_athlete_target_results
        (stage_id, athlete_id, target_date, target_id, shots, total_score, inner_tens, notes, photo_path)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(stageId, athleteId, targetDate, targetId, JSON.stringify(shots), totalScore, innerTens, notes, photoPath);
    const id = Number(info.lastInsertRowid);
    return {
      id, target_date: targetDate, target_id: targetId, shots,
      total_score: totalScore, inner_tens: innerTens, notes, photo_path: photoPath,
    };
  };
  h['planStageAthleteTargetResult:update'] = (id: number, payload: Record<string, unknown>) => {
    const row = db.prepare(`SELECT stage_id, athlete_id, target_id, shots, photo_path FROM plan_stage_athlete_target_results WHERE id = ?`).get(id) as {
      stage_id: number; athlete_id: number; target_id: string; shots: string; photo_path: string | null;
    } | undefined;
    if (!row) throw new Error('Không tìm thấy kết quả bia đạn');
    calendarStage(row.stage_id, row.athlete_id);
    const targetId = payload.target_id ?? payload.targetId != null ? String(payload.target_id ?? payload.targetId) : row.target_id;
    if (!getSimulatedTarget(targetId)) throw new Error('Loại bia không hợp lệ');
    if (targetId !== row.target_id) assertTargetAssignable(targetId);
    const shots = Array.isArray(payload.shots) ? payload.shots : JSON.parse(row.shots);
    const { totalScore, innerTens } = computeTargetScore(targetId, shots as Array<{ nx: number; ny: number }>);
    const notes = payload.notes !== undefined ? (payload.notes != null && String(payload.notes).trim() ? String(payload.notes).trim() : null) : undefined;
    const hasPhoto = payload.photo_path !== undefined || payload.photoPath !== undefined || payload.photos !== undefined;
    const photoPath = hasPhoto
      ? normalizeTargetPhotoPath(payload.photo_path ?? payload.photoPath ?? payload.photos)
      : undefined;
    const sets = [
      'target_id = ?',
      'shots = ?',
      'total_score = ?',
      'inner_tens = ?',
      ...(notes !== undefined ? ['notes = ?'] : []),
      ...(photoPath !== undefined ? ['photo_path = ?'] : []),
      'updated_at = CURRENT_TIMESTAMP',
    ];
    const args: unknown[] = [targetId, JSON.stringify(shots), totalScore, innerTens];
    if (notes !== undefined) args.push(notes);
    if (photoPath !== undefined) args.push(photoPath);
    args.push(id);
    db.prepare(`UPDATE plan_stage_athlete_target_results SET ${sets.join(', ')} WHERE id = ?`).run(...args);
    const updated = db.prepare(`
      SELECT id, target_date, target_id, shots, total_score, inner_tens, notes, photo_path
      FROM plan_stage_athlete_target_results WHERE id = ?
    `).get(id) as {
      id: number; target_date: string; target_id: string; shots: string; total_score: number;
      inner_tens: number; notes: string | null; photo_path: string | null;
    };
    return { ...updated, shots: JSON.parse(updated.shots), photo_path: updated.photo_path ?? null };
  };
  h['planStageAthleteTargetResult:delete'] = (id: number) => {
    const row = db.prepare(`SELECT stage_id, athlete_id FROM plan_stage_athlete_target_results WHERE id = ?`).get(id) as { stage_id: number; athlete_id: number } | undefined;
    if (!row) return { id };
    calendarStage(row.stage_id, row.athlete_id);
    db.prepare(`DELETE FROM plan_stage_athlete_target_results WHERE id = ?`).run(id);
    return { id };
  };
  h['planStageAthleteCalendar:copyFrom'] = (
    stageId: number,
    targetAthleteId: number,
    sourceAthleteId: number,
    options: Record<string, unknown> = {},
  ) => {
    if (targetAthleteId === sourceAthleteId) throw new Error('Không thể copy từ chính VĐV này');
    calendarStage(stageId, targetAthleteId);
    validateAthlete(stageMeta(stageId)!, sourceAthleteId);
    const copyLessons = options.copyLessons !== false;
    const copyAmmo = options.copyAmmo !== false;
    const copyTargets = options.copyTargets === true;
    const replaceLessonConflicts = options.replaceLessonConflicts === true;
    if (!copyLessons && !copyAmmo && !copyTargets) throw new Error('Chọn ít nhất một loại lịch cần copy');

    let copiedLessons = 0;
    let skippedLessons = 0;
    let copiedAmmo = 0;
    let copiedTargets = 0;

    db.transaction(() => {
      if (copyLessons) {
        const sourceLessons = db.prepare(`
          SELECT plan_id, sort_order, start_date, end_date, start_time, end_time, weekdays
          FROM plan_stage_athlete_plans WHERE stage_id = ? AND athlete_id = ?
          ORDER BY sort_order, id
        `).all(stageId, sourceAthleteId) as Array<{
          plan_id: number; sort_order: number; start_date: string; end_date: string;
          start_time: string | null; end_time: string | null; weekdays: string | null;
        }>;
        const insertLesson = db.prepare(`
          INSERT INTO plan_stage_athlete_plans
            (stage_id, athlete_id, plan_id, sort_order, start_date, end_date, start_time, end_time, weekdays)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const src of sourceLessons) {
          const existing = db.prepare(`
            SELECT id FROM plan_stage_athlete_plans
            WHERE stage_id = ? AND athlete_id = ? AND plan_id = ?
          `).get(stageId, targetAthleteId, src.plan_id) as { id: number } | undefined;
          if (existing) {
            if (replaceLessonConflicts) {
              db.prepare(`DELETE FROM plan_stage_athlete_plans WHERE id = ?`).run(existing.id);
            } else {
              skippedLessons += 1;
              continue;
            }
          }
          insertLesson.run(
            stageId, targetAthleteId, src.plan_id, src.sort_order,
            src.start_date, src.end_date, src.start_time, src.end_time, src.weekdays,
          );
          copiedLessons += 1;
        }
      }
      if (copyAmmo) {
        const sourceAmmo = db.prepare(`
          SELECT id, template_id, name, start_date, end_date, start_time, end_time, note, weekdays
          FROM plan_stage_athlete_ammo_schedules
          WHERE stage_id = ? AND athlete_id = ?
          ORDER BY start_date, id
        `).all(stageId, sourceAthleteId) as Array<{
          id: number; template_id: number | null; name: string;
          start_date: string; end_date: string;
          start_time: string | null; end_time: string | null; note: string | null; weekdays: string | null;
        }>;
        const lineMap = loadAmmoScheduleLines(sourceAmmo.map((row) => row.id));
        const insertSchedule = db.prepare(`
          INSERT INTO plan_stage_athlete_ammo_schedules
            (stage_id, athlete_id, template_id, name, start_date, end_date, start_time, end_time, note, weekdays)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const insertLine = db.prepare(`
          INSERT INTO plan_stage_athlete_ammo_schedule_lines
            (schedule_id, resource_id, quantity, sort_order)
          VALUES (?, ?, ?, ?)
        `);
        for (const src of sourceAmmo) {
          const info = insertSchedule.run(
            stageId, targetAthleteId, src.template_id, src.name,
            src.start_date, src.end_date, src.start_time, src.end_time, src.note, src.weekdays,
          );
          const scheduleId = Number(info.lastInsertRowid);
          const lines = lineMap.get(src.id) ?? [];
          lines.forEach((line, index) => insertLine.run(scheduleId, line.resource_id, line.quantity, index + 1));
          copiedAmmo += 1;
        }
      }
      if (copyTargets) {
        const sourceTargets = db.prepare(`
          SELECT target_date, target_id, shots, total_score, inner_tens, notes, photo_path
          FROM plan_stage_athlete_target_results
          WHERE stage_id = ? AND athlete_id = ?
          ORDER BY target_date, id
        `).all(stageId, sourceAthleteId) as Array<{
          target_date: string; target_id: string; shots: string; total_score: number;
          inner_tens: number; notes: string | null; photo_path: string | null;
        }>;
        const insertTarget = db.prepare(`
          INSERT INTO plan_stage_athlete_target_results
            (stage_id, athlete_id, target_date, target_id, shots, total_score, inner_tens, notes, photo_path)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const src of sourceTargets) {
          insertTarget.run(
            stageId, targetAthleteId, src.target_date, src.target_id,
            src.shots, src.total_score, src.inner_tens, src.notes, src.photo_path ?? null,
          );
          copiedTargets += 1;
        }
      }
    })();

    return { copiedLessons, skippedLessons, copiedAmmo, copiedTargets };
  };
  h['ammoPlanTemplates:list'] = (rawYearId: number) => {
    const yearId = yearById(rawYearId);
    const templates = db.prepare(`
      SELECT id, year_id, name, description, sort_order FROM ammo_plan_templates
      WHERE year_id = ? ORDER BY sort_order, name COLLATE NOCASE, id
    `).all(yearId) as Array<{ id: number; year_id: number; name: string; description: string | null; sort_order: number }>;
    const lineMap = loadAmmoTemplateLines(templates.map((t) => t.id));
    return templates.map((t) => ({
      ...t,
      lines: (lineMap.get(t.id) ?? []).map((l) => ({
        id: l.id, resource_id: l.resource_id, resource_name: l.resource_name, unit: l.unit, quantity: l.quantity,
      })),
    }));
  };
  h['ammoPlanTemplates:create'] = (rawYearId: number, payload: Record<string, unknown>) => {
    const yearId = yearById(rawYearId);
    const name = String(payload.name ?? '').trim();
    if (!name) throw new Error('Tên mẫu kế hoạch đạn là bắt buộc');
    const description = payload.description != null && String(payload.description).trim() ? String(payload.description).trim() : null;
    const lines = validateAmmoLines(payload.lines);
    const max = db.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS m FROM ammo_plan_templates WHERE year_id = ?`).get(yearId) as { m: number };
    const tx = db.transaction(() => {
      const info = db.prepare(`INSERT INTO ammo_plan_templates (year_id, name, description, sort_order) VALUES (?, ?, ?, ?)`).run(yearId, name, description, (max?.m ?? 0) + 1);
      const templateId = Number(info.lastInsertRowid);
      const ins = db.prepare(`INSERT INTO ammo_plan_template_lines (template_id, resource_id, quantity, sort_order) VALUES (?, ?, ?, ?)`);
      lines.forEach((line, index) => ins.run(templateId, line.resource_id, line.quantity, index + 1));
      return templateId;
    });
    const templateId = tx();
    return h['ammoPlanTemplates:list'](yearId).find((t: { id: number }) => t.id === templateId);
  };
  h['ammoPlanTemplates:update'] = (id: number, payload: Record<string, unknown>) => {
    const row = db.prepare(`SELECT id, year_id FROM ammo_plan_templates WHERE id = ?`).get(id) as { id: number; year_id: number } | undefined;
    if (!row) throw new Error('Không tìm thấy mẫu kế hoạch đạn');
    const name = String(payload.name ?? '').trim();
    if (!name) throw new Error('Tên mẫu kế hoạch đạn là bắt buộc');
    const description = payload.description != null && String(payload.description).trim() ? String(payload.description).trim() : null;
    const lines = validateAmmoLines(payload.lines);
    db.transaction(() => {
      db.prepare(`UPDATE ammo_plan_templates SET name = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(name, description, id);
      db.prepare(`DELETE FROM ammo_plan_template_lines WHERE template_id = ?`).run(id);
      const ins = db.prepare(`INSERT INTO ammo_plan_template_lines (template_id, resource_id, quantity, sort_order) VALUES (?, ?, ?, ?)`);
      lines.forEach((line, index) => ins.run(id, line.resource_id, line.quantity, index + 1));
    })();
    return h['ammoPlanTemplates:list'](row.year_id).find((t: { id: number }) => t.id === id);
  };
  h['ammoPlanTemplates:delete'] = (id: number) => {
    db.prepare(`DELETE FROM ammo_plan_templates WHERE id = ?`).run(id);
    return { id };
  };
  h['resources:listAmmo'] = () => db.prepare(`SELECT id, name, unit, current_qty FROM resources WHERE resource_type = 'ammo' ORDER BY name COLLATE NOCASE, id`).all();

  h['planStageAthletes:setPlans'] = (stageId: number, athleteId: number, planIds: unknown) => {
    const stage = db.prepare(`
      SELECT ps.id, pc.year_id, pc.skill_group FROM plan_stages ps
      JOIN plan_competitions pc ON pc.id = ps.competition_id WHERE ps.id = ?
    `).get(stageId) as { id: number; year_id: number; skill_group: string } | undefined;
    if (!stage) throw new Error('Không tìm thấy giai đoạn');
    const athlete = db.prepare(`SELECT id, status, skill_group FROM athletes WHERE id = ?`).get(athleteId) as
      { id: number; status: string; skill_group: string } | undefined;
    if (!athlete) throw new Error('Không tìm thấy VĐV');
    if (athlete.status !== 'active') throw new Error('VĐV không còn hoạt động');
    if (athlete.skill_group !== stage.skill_group) throw new Error('VĐV không thuộc nhóm của giai đoạn');
    if (!Array.isArray(planIds)) throw new Error('Danh sách giáo án không hợp lệ');
    const rawIds = planIds.map((value) => Number(value));
    if (rawIds.some((id) => !Number.isInteger(id) || id <= 0)) throw new Error('Không tìm thấy giáo án');
    const ids = [...new Set(rawIds)];
    const plans = ids.map((planId) => db.prepare(`SELECT id, year_id, title FROM training_plans WHERE id = ?`).get(planId) as
      { id: number; year_id: number; title: string } | undefined);
    if (plans.some((plan) => !plan)) throw new Error('Không tìm thấy giáo án');
    const validPlans = plans as { id: number; year_id: number; title: string }[];
    if (validPlans.some((plan) => plan.year_id !== stage.year_id)) throw new Error('Giáo án và giai đoạn phải cùng năm');
    const run = db.transaction(() => {
      db.prepare(`DELETE FROM plan_stage_athlete_plans WHERE stage_id = ? AND athlete_id = ?`).run(stageId, athleteId);
      const insert = db.prepare(`
        INSERT INTO plan_stage_athlete_plans (stage_id, athlete_id, plan_id, sort_order) VALUES (?, ?, ?, ?)
      `);
      validPlans.forEach((plan, index) => insert.run(stageId, athleteId, plan.id, index + 1));
    });
    run();
    return validPlans.map((plan, index) => ({ id: plan.id, title: plan.title, sort_order: index + 1 }));
  };

  h['planBoard:tree'] = (rawYearId: number) => {
    const yearId = yearById(rawYearId);
    const competitions = db.prepare(`
      SELECT * FROM plan_competitions WHERE year_id = ?
      ORDER BY skill_group, sort_order, id
    `).all(yearId) as Array<{
      id: number; year_id: number; skill_group: string; name: string; note: string | null;
      sort_order: number; created_at: string;
    }>;
    const competitionIds = new Set(competitions.map((competition) => competition.id));
    const stages = (db.prepare(`SELECT * FROM plan_stages ORDER BY competition_id, sort_order, id`).all() as Array<{
      id: number; competition_id: number; name: string; note: string | null;
      sort_order: number; start_date: string | null; end_date: string | null; created_at: string;
    }>).filter((stage) => competitionIds.has(stage.competition_id));
    const stageIds = new Set(stages.map((stage) => stage.id));
    const links = (db.prepare(`
      SELECT psap.stage_id, psap.athlete_id, tp.id, tp.title, psap.sort_order
      FROM plan_stage_athlete_plans psap
      JOIN plan_stages ps ON ps.id = psap.stage_id
      JOIN plan_competitions pc ON pc.id = ps.competition_id
      JOIN training_plans tp ON tp.id = psap.plan_id AND tp.year_id = pc.year_id
      WHERE pc.year_id = ?
      ORDER BY psap.stage_id, psap.athlete_id, psap.sort_order, tp.id
    `).all(yearId) as Array<{ stage_id: number; athlete_id: number; id: number; title: string; sort_order: number }>)
      .filter((link) => stageIds.has(link.stage_id));
    const athletes = db.prepare(`
      SELECT id, full_name, athlete_code, avatar_path, skill_group
      FROM athletes WHERE status = 'active'
      ORDER BY full_name COLLATE NOCASE ASC, id ASC
    `).all() as Array<{
      id: number; full_name: string; athlete_code: string | null; avatar_path: string | null; skill_group: string;
    }>;

    const plansByStageAthlete = new Map<string, Array<{ id: number; title: string; sort_order: number }>>();
    for (const link of links) {
      const key = `${link.stage_id}:${link.athlete_id}`;
      const list = plansByStageAthlete.get(key) ?? [];
      list.push({ id: link.id, title: link.title, sort_order: link.sort_order });
      plansByStageAthlete.set(key, list);
    }
    const stagesByCompetition = new Map<number, Array<Record<string, unknown>>>();
    for (const competition of competitions) {
      const competitionStages = stages.filter((stage) => stage.competition_id === competition.id).map((stage) => ({
        ...stage,
        week_count: weekCount(stage.start_date, stage.end_date),
        athletes: athletes.filter((athlete) => athlete.skill_group === competition.skill_group).map((athlete) => ({
          id: athlete.id,
          full_name: athlete.full_name,
          athlete_code: athlete.athlete_code,
          avatar_path: athlete.avatar_path,
          plans: plansByStageAthlete.get(`${stage.id}:${athlete.id}`) ?? [],
        })),
      }));
      stagesByCompetition.set(competition.id, competitionStages);
    }

    return PLAN_SKILL_GROUPS.map((skill_group) => ({
      skill_group,
      competitions: competitions.filter((competition) => competition.skill_group === skill_group).map((competition) => ({
        ...competition,
        stages: stagesByCompetition.get(competition.id) ?? [],
      })),
    }));
  };

  crud('scheduleEvents', 'schedule_events', [
    'team_id', 'event_type', 'title', 'start_datetime', 'end_datetime',
    'location', 'plan_id', 'discipline_id', 'session_id', 'color', 'note',
  ]);
  h['scheduleEvents:listWithAttendance'] = () => db.prepare(`
    SELECT se.*,
      COALESCE((
        SELECT CASE WHEN COUNT(sr.id) > 0 THEN 1 ELSE 0 END
        FROM sessions s
        LEFT JOIN session_records sr ON sr.session_id = s.id
        WHERE (
          s.id = se.session_id
          OR (
            se.session_id IS NULL
            AND s.team_id = se.team_id
            AND s.session_date = substr(se.start_datetime, 1, 10)
            AND (s.discipline_id = se.discipline_id OR s.discipline_id IS NULL OR se.discipline_id IS NULL)
          )
        )
      ), 0) AS has_attendance,
      COALESCE((
        SELECT COUNT(cj.id)
        FROM sessions s
        LEFT JOIN coach_journal cj ON cj.session_id = s.id
        WHERE (
          s.id = se.session_id
          OR (
            se.session_id IS NULL
            AND s.team_id = se.team_id
            AND s.session_date = substr(se.start_datetime, 1, 10)
            AND (s.discipline_id = se.discipline_id OR s.discipline_id IS NULL OR se.discipline_id IS NULL)
          )
        )
      ), 0) AS comment_count
    FROM schedule_events se
    ORDER BY se.id DESC
  `).all();
  crud('technicalErrors', 'technical_errors', [
    'name', 'category', 'description', 'is_active',
  ]);
  crud('resources', 'resources', [
    'team_id', 'name', 'resource_type', 'unit', 'current_qty', 'min_qty', 'compatible_ammo_ids', 'note',
  ]);

  function assertGunHasCompatibleAmmo(payload: Record<string, unknown>) {
    if (payload.resource_type !== 'gun') return;
    const raw = payload.compatible_ammo_ids;
    const ids = typeof raw === 'string'
      ? parseCompatibleAmmoIds(raw)
      : Array.isArray(raw) ? raw.map(Number).filter((n) => n > 0) : [];
    if (!ids.length) throw new Error('Súng phải chọn ít nhất một loại đạn phù hợp');
  }

  const resourcesCreate = h['resources:create'] as (payload: Record<string, unknown>) => Record<string, unknown>;
  h['resources:create'] = (payload: Record<string, unknown>) => {
    assertGunHasCompatibleAmmo(payload);
    const openingQty = Number(payload.current_qty ?? 0);
    const result = resourcesCreate(payload) as Record<string, unknown> & { id: number };
    if (openingQty > 0 && result?.id) {
      recordInitialStockLedger(db, result.id, openingQty);
    }
    return result;
  };

  const resourcesUpdate = h['resources:update'] as (id: number, payload: Record<string, unknown>) => unknown;
  h['resources:update'] = (id: number, payload: Record<string, unknown>) => {
    if ('resource_type' in payload || 'compatible_ammo_ids' in payload) {
      const existing = db.prepare(`SELECT resource_type, compatible_ammo_ids FROM resources WHERE id = ?`).get(id) as
        { resource_type: string; compatible_ammo_ids: string | null } | undefined;
      assertGunHasCompatibleAmmo({
        resource_type: payload.resource_type ?? existing?.resource_type,
        compatible_ammo_ids: payload.compatible_ammo_ids ?? existing?.compatible_ammo_ids,
      });
    }
    return resourcesUpdate(id, payload);
  };

  h['gunFieldSuggestions:list'] = () => listGunFieldSuggestions(db);
  crud('coachJournal', 'coach_journal', [
    'session_id', 'journal_date', 'content', 'mood', 'tags',
  ]);
  crud('scoreForms', 'score_forms', [
    'team_id', 'title', 'note',
  ]);
  crud('teamScoreColumns', 'team_score_columns', [
    'form_id', 'team_id', 'name', 'max_score', 'display_order',
  ]);
  crud('athleteScores', 'athlete_scores', [
    'column_id', 'athlete_id', 'score', 'coach_note', 'period_start', 'period_end',
  ]);

  // ---- Selection / competition scoring (Phase 1 + Phase 2 hierarchy) ----
  seedCompetitionEventsIfEmpty(db);
  seedSelectionHierarchyIfEmpty(db);

  crud('competitionEvents', 'competition_events', [
    'discipline_id', 'code', 'name', 'gender', 'age_category', 'scoring_template', 'config_json', 'is_active',
  ]);

  crud('selectionPool', 'selection_pool', ['athlete_id', 'note']);
  crud('selectionSeasons', 'selection_seasons', ['gender', 'year', 'note']);
  crud('selectionCompetitions', 'selection_competitions', ['season_id', 'name', 'sort_order', 'is_active']);
  crud('selectionContents', 'selection_contents', [
    'competition_id', 'legacy_event_id', 'code', 'name', 'scoring_template', 'config_json', 'is_active',
  ]);

  crud('selectionExams', 'selection_exams', [
    'name', 'competition_event_id', 'content_id', 'exam_date', 'team_id', 'location', 'coach_name', 'note', 'exam_type',
  ]);

  interface ExamScoringMeta {
    id: number;
    competition_event_id: number | null;
    content_id: number | null;
    team_id: number | null;
    event_name: string;
    event_gender: string;
    scoring_template: string;
    config_json: string;
    competition_name?: string | null;
    season_year?: number | null;
    season_gender?: string | null;
  }

  function getExamEvent(examId: number): ExamScoringMeta | undefined {
    return db.prepare(`
      SELECT se.id, se.competition_event_id, se.content_id, se.team_id,
        COALESCE(sc.name, ce.name) AS event_name,
        COALESCE(ss.gender, ce.gender) AS event_gender,
        COALESCE(sc.scoring_template, ce.scoring_template) AS scoring_template,
        COALESCE(sc.config_json, ce.config_json) AS config_json,
        scomp.name AS competition_name,
        ss.year AS season_year,
        ss.gender AS season_gender
      FROM selection_exams se
      LEFT JOIN selection_contents sc ON sc.id = se.content_id
      LEFT JOIN selection_competitions scomp ON scomp.id = sc.competition_id
      LEFT JOIN selection_seasons ss ON ss.id = scomp.season_id
      LEFT JOIN competition_events ce ON ce.id = se.competition_event_id
      WHERE se.id = ?
    `).get(examId) as ExamScoringMeta | undefined;
  }

  function getContentMeta(contentId: number) {
    return db.prepare(`
      SELECT sc.*, scomp.name AS competition_name, ss.gender, ss.year
      FROM selection_contents sc
      JOIN selection_competitions scomp ON scomp.id = sc.competition_id
      JOIN selection_seasons ss ON ss.id = scomp.season_id
      WHERE sc.id = ?
    `).get(contentId) as {
      id: number;
      name: string;
      scoring_template: string;
      config_json: string;
      gender: string;
      year: number;
      competition_name: string;
    } | undefined;
  }

  /** Avoid duplicate exam names on same content — append (2), (3), … when needed. */
  function resolveUniqueSelectionExamName(contentId: number, baseName: string): string {
    const taken = new Set(
      (db.prepare(`SELECT name FROM selection_exams WHERE content_id = ?`).all(contentId) as { name: string }[])
        .map((r) => r.name),
    );
    if (!taken.has(baseName)) return baseName;
    let n = 2;
    while (taken.has(`${baseName} (${n})`)) n += 1;
    return `${baseName} (${n})`;
  }

  function listPoolAthleteIds(gender: 'male' | 'female'): number[] {
    return (db.prepare(`
      SELECT sp.athlete_id
      FROM selection_pool sp
      JOIN athletes a ON a.id = sp.athlete_id
      WHERE a.gender = ?
      ORDER BY a.full_name ASC
    `).all(gender) as { athlete_id: number }[]).map((r) => r.athlete_id);
  }

  function recalculateExamRanks(examId: number) {
    const meta = getExamEvent(examId);
    if (!meta) return;
    const tpl = getTemplate(meta.scoring_template);
    const rows = db.prepare(`
      SELECT id, attendance_status, score_payload_json, score_computed_json, pass_override
      FROM selection_exam_participants WHERE exam_id = ?
    `).all(examId) as {
      id: number;
      attendance_status: string;
      score_payload_json: string | null;
      score_computed_json: string | null;
      pass_override: number | null;
    }[];

    const candidates = rows.map((r) => {
      let computed: Record<string, unknown> = {};
      if (tpl && r.score_payload_json) {
        try {
          const raw = JSON.parse(r.score_payload_json);
          computed = computeScoreSheet(meta.scoring_template, raw, meta.config_json);
        } catch { /* fall back */ }
      }
      if (!Object.keys(computed).length && r.score_computed_json) {
        try { computed = JSON.parse(r.score_computed_json); } catch { /* ignore */ }
      }
      return { participantId: r.id, attendance_status: r.attendance_status, computed };
    });

    const rankMap = computeRanks(meta.scoring_template, candidates);
    const upd = db.prepare(`UPDATE selection_exam_participants SET rank = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`);
    for (const [pid, rank] of rankMap) {
      upd.run(rank, pid);
    }
  }

  function saveParticipantScore(
    participantId: number,
    payload: unknown,
    passOverride?: { pass_override?: boolean | null; pass_override_reason?: string | null },
    row?: { exam_id: number; pass_override: number | null; pass_override_reason: string | null },
  ) {
    const participant = row ?? db.prepare(`
      SELECT exam_id, pass_override, pass_override_reason
      FROM selection_exam_participants WHERE id = ?
    `).get(participantId) as typeof row;
    if (!participant) throw new Error('Không tìm thấy phiếu điểm');

    const meta = getExamEvent(participant.exam_id);
    if (!meta) throw new Error('Không tìm thấy kỳ thi');
    const tpl = getTemplate(meta.scoring_template);
    if (!tpl) throw new Error('Template chấm điểm không hợp lệ');

    const normalized = tpl.normalizePayload(
      payload,
      meta.config_json,
      assignedForNormalize(meta.scoring_template, meta.config_json),
    );
    const computed = computeScoreSheet(meta.scoring_template, normalized, meta.config_json);
    if (passOverride?.pass_override !== undefined
      && passOverride.pass_override !== null
      && typeof passOverride.pass_override !== 'boolean') {
      throw new Error('pass_override phải là boolean hoặc null');
    }
    const nextOverride = passOverride?.pass_override !== undefined
      ? passOverride.pass_override
      : participant.pass_override === null ? null : participant.pass_override === 1;
    const nextReason = nextOverride === null
      ? null
      : passOverride?.pass_override_reason !== undefined
        ? String(passOverride.pass_override_reason ?? '').trim()
        : participant.pass_override_reason;
    if (nextOverride !== null && !nextReason) throw new Error('Lý do điều chỉnh là bắt buộc');
    const computedOut = {
      ...computed,
      pass_effective: effectivePass(computed, { pass_override: nextOverride, pass_override_reason: nextReason }),
    };

    db.prepare(`
      UPDATE selection_exam_participants
      SET score_payload_json = ?, score_computed_json = ?,
          pass_override = ?, pass_override_reason = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      JSON.stringify(normalized), JSON.stringify(computedOut),
      nextOverride === null ? null : nextOverride ? 1 : 0, nextReason, participantId,
    );
    return { examId: participant.exam_id };
  }

  h['competitionEvents:listActive'] = () => {
    return db.prepare(`
      SELECT * FROM competition_events WHERE is_active = 1 ORDER BY scoring_template, gender, name
    `).all();
  };

  h['selectionPool:listDetailed'] = (filter?: { gender?: 'male' | 'female' | 'all' }) => {
    let sql = `
      SELECT sp.*,
        a.full_name, a.gender, a.athlete_code, a.avatar_path, a.dob, a.status
      FROM selection_pool sp
      JOIN athletes a ON a.id = sp.athlete_id
    `;
    const params: string[] = [];
    if (filter?.gender && filter.gender !== 'all') {
      sql += ` WHERE a.gender = ?`;
      params.push(filter.gender);
    }
    sql += ` ORDER BY a.full_name ASC`;
    return db.prepare(sql).all(...params);
  };

  h['selectionPool:addAthletes'] = (athleteIds: number[], note?: string | null) => {
    if (!athleteIds?.length) return [];
    const ins = db.prepare(`
      INSERT OR IGNORE INTO selection_pool (athlete_id, note) VALUES (?, ?)
    `);
    return db.transaction(() => {
      for (const athleteId of athleteIds) {
        const athlete = db.prepare(`SELECT id, gender FROM athletes WHERE id = ?`).get(athleteId) as
          { id: number; gender: string | null } | undefined;
        if (!athlete) throw new Error(`VĐV #${athleteId} không tồn tại`);
        if (!isAthleteGenderKnown(athlete.gender)) {
          throw new Error(`${athleteId}: VĐV chưa phân loại giới tính — không thể thêm vào pool thi tuyển`);
        }
        ins.run(athleteId, note ?? null);
      }
      return h['selectionPool:listDetailed']();
    })();
  };

  h['selectionSeasons:listWithStats'] = () => {
    return db.prepare(`
      SELECT ss.*,
        (SELECT COUNT(*) FROM selection_competitions c WHERE c.season_id = ss.id) AS competition_count
      FROM selection_seasons ss
      ORDER BY ss.year DESC, ss.gender ASC
    `).all();
  };

  const seasonsCreate = h['selectionSeasons:create'] as (payload: Record<string, unknown>) => { id: number; gender: string; year: number };
  h['selectionSeasons:create'] = (payload: Record<string, unknown>) => {
    const gender = payload.gender as string;
    const year = Number(payload.year);
    if (!gender || !Number.isFinite(year)) {
      throw new Error('Chuyên môn và năm là bắt buộc');
    }

    const existing = db.prepare(`
      SELECT id FROM selection_seasons WHERE gender = ? AND year = ?
    `).get(gender, year) as { id: number } | undefined;
    if (existing) {
      throw new Error(`Năm "${year}" đã tồn tại`);
    }

    return db.transaction(() => {
      const season = seasonsCreate(payload);
      const cnt = db.prepare(`SELECT COUNT(*) AS n FROM selection_competitions WHERE season_id = ?`).get(season.id) as { n: number };
      if ((cnt?.n ?? 0) === 0) {
        db.prepare(`INSERT INTO selection_competitions (season_id, name, sort_order, is_active) VALUES (?, ?, 0, 1)`).run(season.id, 'Giải mặc định');
      }
      return season;
    })();
  };

  h['selectionNav:getContextLabels'] = (ctx: {
    seasonId?: number | null;
    competitionId?: number | null;
    contentId?: number | null;
  }) => {
    const labels: {
      season?: { gender: string; year: number } | null;
      competition?: { name: string } | null;
      content?: { name: string; scoring_template: string } | null;
    } = {};

    if (ctx.contentId) {
      const row = db.prepare(`
        SELECT sc.name, sc.scoring_template, scomp.name AS competition_name, scomp.id AS competition_id,
          ss.gender, ss.year, ss.id AS season_id
        FROM selection_contents sc
        JOIN selection_competitions scomp ON scomp.id = sc.competition_id
        JOIN selection_seasons ss ON ss.id = scomp.season_id
        WHERE sc.id = ?
      `).get(ctx.contentId) as {
        name: string; scoring_template: string; competition_name: string; competition_id: number;
        gender: string; year: number; season_id: number;
      } | undefined;
      if (row) {
        labels.content = { name: row.name, scoring_template: row.scoring_template };
        labels.competition = { name: row.competition_name };
        labels.season = { gender: row.gender, year: row.year };
      }
      return labels;
    }

    if (ctx.competitionId) {
      const row = db.prepare(`
        SELECT scomp.name, ss.gender, ss.year
        FROM selection_competitions scomp
        JOIN selection_seasons ss ON ss.id = scomp.season_id
        WHERE scomp.id = ?
      `).get(ctx.competitionId) as { name: string; gender: string; year: number } | undefined;
      if (row) {
        labels.competition = { name: row.name };
        labels.season = { gender: row.gender, year: row.year };
      }
      return labels;
    }

    if (ctx.seasonId) {
      const row = db.prepare(`SELECT gender, year FROM selection_seasons WHERE id = ?`).get(ctx.seasonId) as
        { gender: string; year: number } | undefined;
      if (row) labels.season = row;
    }

    return labels;
  };

  h['selectionNav:getTree'] = () => {
    const seasons = db.prepare(`
      SELECT ss.*,
        (SELECT COUNT(*) FROM selection_competitions c WHERE c.season_id = ss.id) AS competition_count
      FROM selection_seasons ss
      ORDER BY ss.gender ASC, ss.year DESC
    `).all();
    const competitions = db.prepare(`
      SELECT sc.*,
        (SELECT COUNT(*) FROM selection_contents ct WHERE ct.competition_id = sc.id) AS content_count
      FROM selection_competitions sc
      ORDER BY sc.season_id ASC, sc.sort_order ASC, sc.name ASC
    `).all();
    const contents = db.prepare(`
      SELECT id, competition_id, name, code, scoring_template, is_active
      FROM selection_contents
      ORDER BY scoring_template ASC, name ASC
    `).all();
    return { seasons, competitions, contents };
  };

  h['selectionCompetitions:listBySeason'] = (seasonId: number) => {
    return db.prepare(`
      SELECT sc.*,
        (SELECT COUNT(*) FROM selection_contents ct WHERE ct.competition_id = sc.id) AS content_count,
        (SELECT COUNT(*) FROM selection_exams e
          JOIN selection_contents ct ON ct.id = e.content_id
          WHERE ct.competition_id = sc.id) AS exam_count
      FROM selection_competitions sc
      WHERE sc.season_id = ?
      ORDER BY sc.sort_order ASC, sc.name ASC
    `).all(seasonId);
  };

  h['selectionContents:listByCompetition'] = (competitionId: number) => {
    return db.prepare(`
      SELECT sc.*,
        (SELECT COUNT(*) FROM selection_exams e WHERE e.content_id = sc.id) AS exam_count
      FROM selection_contents sc
      WHERE sc.competition_id = ?
      ORDER BY scoring_template, name
    `).all(competitionId);
  };

  h['selectionContents:getWithContext'] = (contentId: number) => {
    const row = db.prepare(`
      SELECT sc.*,
        scomp.name AS competition_name, scomp.id AS competition_id,
        ss.gender, ss.year, ss.id AS season_id
      FROM selection_contents sc
      JOIN selection_competitions scomp ON scomp.id = sc.competition_id
      JOIN selection_seasons ss ON ss.id = scomp.season_id
      WHERE sc.id = ?
    `).get(contentId);
    return row ?? null;
  };

  const competitionsDelete = h['selectionCompetitions:delete'] as (id: number) => { id: number };
  h['selectionCompetitions:delete'] = (competitionId: number) => {
    return db.transaction(() => {
      const comp = db.prepare(`SELECT id, name FROM selection_competitions WHERE id = ?`).get(competitionId) as
        { id: number; name: string } | undefined;
      if (!comp) throw new Error('Không tìm thấy giải');

      const contentIds = db.prepare(`SELECT id FROM selection_contents WHERE competition_id = ?`).all(competitionId) as
        { id: number }[];
      for (const { id } of contentIds) {
        db.prepare(`DELETE FROM selection_exams WHERE content_id = ?`).run(id);
      }
      competitionsDelete(competitionId);
      return { id: competitionId, name: comp.name };
    })();
  };

  const contentsDelete = h['selectionContents:delete'] as (id: number) => { id: number };
  h['selectionContents:delete'] = (contentId: number) => {
    return db.transaction(() => {
      const row = db.prepare(`SELECT id, name FROM selection_contents WHERE id = ?`).get(contentId) as
        { id: number; name: string } | undefined;
      if (!row) throw new Error('Không tìm thấy nội dung');

      db.prepare(`DELETE FROM selection_exams WHERE content_id = ?`).run(contentId);
      contentsDelete(contentId);
      return { id: contentId, name: row.name };
    })();
  };

  h['athleteTags:list'] = (payload: { athlete_id: number; include_inactive?: boolean }) => {
    const athleteId = positiveId(payload?.athlete_id, 'athlete_id');
    const includeInactive = payload?.include_inactive === true;
    if (!db.prepare(`SELECT id FROM athletes WHERE id = ?`).get(athleteId)) throw new Error('Không tìm thấy VĐV');
    const rows = db.prepare(`
      SELECT t.id, t.athlete_id, t.name, t.color, t.is_active,
        COALESCE(u.usage_count, 0) AS usage_count, u.last_used_at
      FROM athlete_tags t
      LEFT JOIN (
        SELECT tag_id, COUNT(*) AS usage_count, MAX(used_at) AS last_used_at
        FROM (
          SELECT spt.tag_id, se.exam_date AS used_at
          FROM selection_participant_tags spt JOIN selection_exam_participants sep ON sep.id = spt.participant_id
          JOIN selection_exams se ON se.id = sep.exam_id
          WHERE sep.athlete_id = ?
          UNION ALL
          SELECT srt.tag_id, s.session_date AS used_at
          FROM session_record_tags srt JOIN session_records sr ON sr.id = srt.session_record_id
          JOIN sessions s ON s.id = sr.session_id
          WHERE sr.athlete_id = ?
        ) usage GROUP BY tag_id
      ) u ON u.tag_id = t.id
      WHERE t.athlete_id = ? ${includeInactive ? '' : 'AND t.is_active = 1'}
      ORDER BY (u.last_used_at IS NULL), u.last_used_at DESC, t.id ASC
    `).all(athleteId, athleteId, athleteId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({ ...row, is_active: Boolean(row.is_active) }));
  };

  const tagWithUsage = (tagId: number) => {
    const row = db.prepare(`SELECT athlete_id FROM athlete_tags WHERE id = ?`).get(tagId) as { athlete_id: number } | undefined;
    if (!row) return null;
    return (h['athleteTags:list']({ athlete_id: row.athlete_id, include_inactive: true }) as Array<Record<string, unknown>>)
      .find((tag) => Number(tag.id) === tagId) ?? null;
  };

  h['athleteTags:create'] = (payload: { athlete_id: number; name: string; color: string }) => {
    const athleteId = positiveId(payload?.athlete_id, 'athlete_id');
    if (!db.prepare(`SELECT id FROM athletes WHERE id = ?`).get(athleteId)) throw new Error('Không tìm thấy VĐV');
    const { name, normalized_name } = normalizeAthleteTagName(payload?.name);
    validateAthleteTagName(name);
    const color = validateAthleteTagColor(payload?.color);
    return db.transaction(() => {
      db.prepare(`
        INSERT INTO athlete_tags (athlete_id, name, normalized_name, color)
        VALUES (?, ?, ?, ?) ON CONFLICT (athlete_id, normalized_name) DO NOTHING
      `).run(athleteId, name, normalized_name, color);
      const existing = db.prepare(`SELECT * FROM athlete_tags WHERE athlete_id = ? AND normalized_name = ?`).get(athleteId, normalized_name) as TagRow;
      if (!existing.is_active) {
        db.prepare(`UPDATE athlete_tags SET name = ?, color = ?, is_active = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(name, color, existing.id);
      }
      return tagWithUsage(existing.id);
    })();
  };

  h['athleteTags:update'] = (payload: { tag_id: number; name: string; color: string }) => {
    const tagId = positiveId(payload?.tag_id, 'tag_id');
    const { name, normalized_name } = normalizeAthleteTagName(payload?.name);
    validateAthleteTagName(name);
    const color = validateAthleteTagColor(payload?.color);
    const row = db.prepare(`SELECT id, athlete_id FROM athlete_tags WHERE id = ?`).get(tagId) as { id: number; athlete_id: number } | undefined;
    if (!row) throw new Error('Không tìm thấy tag');
    if (db.prepare(`SELECT id FROM athlete_tags WHERE athlete_id = ? AND normalized_name = ? AND id <> ?`).get(row.athlete_id, normalized_name, tagId)) {
      throw new Error('Tên tag đã tồn tại');
    }
    db.prepare(`UPDATE athlete_tags SET name = ?, normalized_name = ?, color = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(name, normalized_name, color, tagId);
    return tagWithUsage(tagId);
  };

  h['athleteTags:archive'] = (payload: { tag_id: number }) => {
    const tagId = positiveId(payload?.tag_id, 'tag_id');
    const row = db.prepare(`SELECT id FROM athlete_tags WHERE id = ?`).get(tagId);
    if (!row) throw new Error('Không tìm thấy tag');
    db.prepare(`UPDATE athlete_tags SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(tagId);
    const archived = db.prepare(`SELECT *, 0 AS usage_count, NULL AS last_used_at FROM athlete_tags WHERE id = ?`).get(tagId) as TagRow & { usage_count: number; last_used_at: string | null };
    return { ...archived, is_active: Boolean(archived.is_active) };
  };

  h['athleteTags:summary'] = (payload: { athlete_id: number; tag_id?: number }) => {
    const athleteId = positiveId(payload?.athlete_id, 'athlete_id');
    const tagId = payload?.tag_id == null ? null : positiveId(payload.tag_id, 'tag_id');
    if (!db.prepare(`SELECT id FROM athletes WHERE id = ?`).get(athleteId)) throw new Error('Không tìm thấy VĐV');
    if (tagId != null) {
      const owned = db.prepare(`SELECT id FROM athlete_tags WHERE id = ? AND athlete_id = ?`).get(tagId, athleteId);
      if (!owned) throw new Error('Tag không thuộc VĐV');
    }
    const filter = tagId == null ? '' : 'AND t.id = ?';
    const params = tagId == null ? [athleteId] : [athleteId, tagId];
    return db.prepare(`
      SELECT t.id, t.name, t.color,
        COALESCE(s.selection_usage_count, 0) + COALESCE(tr.training_usage_count, 0) AS usage_count,
        COALESCE(s.selection_usage_count, 0) AS selection_usage_count,
        COALESCE(tr.training_usage_count, 0) AS training_usage_count,
        CASE WHEN COALESCE(s.last_selection_date, '') >= COALESCE(tr.last_training_date, '') THEN NULLIF(s.last_selection_date, '') ELSE NULLIF(tr.last_training_date, '') END AS last_used_at
      FROM athlete_tags t
      LEFT JOIN (
        SELECT spt.tag_id, COUNT(*) AS selection_usage_count, MAX(se.exam_date) AS last_selection_date
        FROM selection_participant_tags spt JOIN selection_exam_participants sep ON sep.id = spt.participant_id
        JOIN selection_exams se ON se.id = sep.exam_id
        WHERE sep.athlete_id = ? AND (? IS NULL OR spt.tag_id = ?)
        GROUP BY spt.tag_id
      ) s ON s.tag_id = t.id
      LEFT JOIN (
        SELECT srt.tag_id, COUNT(*) AS training_usage_count, MAX(s.session_date) AS last_training_date
        FROM session_record_tags srt JOIN session_records sr ON sr.id = srt.session_record_id
        JOIN sessions s ON s.id = sr.session_id
        WHERE sr.athlete_id = ? AND (? IS NULL OR srt.tag_id = ?)
        GROUP BY srt.tag_id
      ) tr ON tr.tag_id = t.id

      WHERE t.athlete_id = ? AND t.is_active = 1 ${filter}
        AND (COALESCE(s.selection_usage_count, 0) + COALESCE(tr.training_usage_count, 0)) > 0
      ORDER BY last_used_at DESC, t.id ASC
    `).all(athleteId, tagId, tagId, athleteId, tagId, tagId, ...params);
  };

  h['athletes:evaluationHistory'] = (payload: AthleteEvaluationHistoryInput): AthleteEvaluationHistory => {
    const athleteId = positiveId(payload?.athlete_id, 'athlete_id');
    const tagId = payload?.tag_id == null ? null : positiveId(payload.tag_id, 'tag_id');
    if (!db.prepare(`SELECT id FROM athletes WHERE id = ?`).get(athleteId)) throw new Error('Không tìm thấy VĐV');
    if (tagId != null && !db.prepare(`SELECT id FROM athlete_tags WHERE id = ? AND athlete_id = ?`).get(tagId, athleteId)) {
      throw new Error('Tag không thuộc VĐV');
    }

    const selectionJoin = tagId == null ? '' : 'JOIN selection_participant_tags spt ON spt.participant_id = sep.id AND spt.tag_id = ?';
    const selectionParams = tagId == null ? [athleteId] : [tagId, athleteId];
    const selectionRows = db.prepare(`
      SELECT sep.id AS participant_id, se.id AS exam_id, se.exam_date, se.name AS exam_name,
        COALESCE(sc.name, ce.name, '') AS content_name, sep.score_computed_json, sep.note
      FROM selection_exam_participants sep
      JOIN selection_exams se ON se.id = sep.exam_id
      LEFT JOIN selection_contents sc ON sc.id = se.content_id
      LEFT JOIN competition_events ce ON ce.id = se.competition_event_id
      ${selectionJoin}
      WHERE sep.athlete_id = ?
      ORDER BY se.exam_date DESC, sep.id DESC
    `).all(...selectionParams) as Array<Record<string, unknown>>;
    const selectionTags = loadTags('selection', selectionRows.map((row) => Number(row.participant_id)));

    const trainingJoin = tagId == null ? '' : 'JOIN session_record_tags srt ON srt.session_record_id = sr.id AND srt.tag_id = ?';
    const trainingParams = tagId == null ? [athleteId] : [tagId, athleteId];
    const trainingRows = db.prepare(`
      SELECT sr.id AS session_record_id, s.id AS session_id, s.session_date,
        COALESCE(d.name, '') AS discipline_name, sr.performance_score, sr.coach_comment
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      LEFT JOIN disciplines d ON d.id = s.discipline_id
      ${trainingJoin}
      WHERE sr.athlete_id = ?
      ORDER BY s.session_date DESC, sr.id DESC
    `).all(...trainingParams) as Array<Record<string, unknown>>;
    const trainingTags = loadTags('training', trainingRows.map((row) => Number(row.session_record_id)));

    return {
      selection: selectionRows.map((row) => ({
        ...row,
        tags: selectionTags.get(Number(row.participant_id)) ?? [],
      })) as AthleteEvaluationHistory['selection'],
      training: trainingRows.map((row) => ({
        ...row,
        tags: trainingTags.get(Number(row.session_record_id)) ?? [],
      })) as AthleteEvaluationHistory['training'],
    };
  };

  h['selectionExams:listDetailed'] = (filter?: { team_id?: number; content_id?: number }) => {
    let sql = `
      SELECT se.*,
        t.name AS team_name,
        COALESCE(sc.name, ce.name) AS event_name,
        COALESCE(ss.gender, ce.gender) AS event_gender,
        COALESCE(sc.scoring_template, ce.scoring_template) AS scoring_template,
        scomp.name AS competition_name,
        ss.year AS season_year,
        (SELECT COUNT(*) FROM selection_exam_participants p WHERE p.exam_id = se.id) AS participant_count
      FROM selection_exams se
      LEFT JOIN teams t ON t.id = se.team_id
      LEFT JOIN selection_contents sc ON sc.id = se.content_id
      LEFT JOIN selection_competitions scomp ON scomp.id = sc.competition_id
      LEFT JOIN selection_seasons ss ON ss.id = scomp.season_id
      LEFT JOIN competition_events ce ON ce.id = se.competition_event_id
    `;
    const where: string[] = [];
    const params: number[] = [];
    if (filter?.team_id) {
      where.push(`se.team_id = ?`);
      params.push(filter.team_id);
    }
    if (filter?.content_id) {
      where.push(`se.content_id = ?`);
      params.push(filter.content_id);
    }
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    sql += ` ORDER BY se.exam_date DESC, se.id DESC`;
    return db.prepare(sql).all(...params);
  };

  h['selectionResults:aggregateByContent'] = (contentId: number) => {
    if (!contentId) throw new Error('content_id là bắt buộc');
    const content = getContentMeta(contentId);
    if (!content) throw new Error('Nội dung thi không tồn tại');

    const examCount = db.prepare(`
      SELECT COUNT(*) AS n FROM selection_exams WHERE content_id = ?
    `).get(contentId) as { n: number };

    const rows = db.prepare(`
      SELECT
        sep.id AS participant_id,
        sep.exam_id,
        se.name AS exam_name,
        se.exam_date,
        sep.athlete_id,
        a.full_name,
        a.gender,
        a.athlete_code,
        a.avatar_path,
        sep.rank,
        sep.attendance_status,
        sep.score_payload_json,
        sep.score_computed_json,
        sep.pass_override,
        sep.pass_override_reason
      FROM selection_exam_participants sep
      JOIN selection_exams se ON se.id = sep.exam_id
      JOIN athletes a ON a.id = sep.athlete_id
      WHERE se.content_id = ?
      ORDER BY se.exam_date DESC, a.full_name ASC
    `).all(contentId);

    return aggregateContentResults(
      content.scoring_template,
      content.config_json,
      { id: content.id, name: content.name },
      examCount.n,
      rows as RawParticipantResultRow[],
    );
  };

  h['selectionResults:getAthleteProfile'] = (contentId: number, athleteId: number) => {
    if (!contentId || !athleteId) throw new Error('content_id và athlete_id là bắt buộc');
    const content = getContentMeta(contentId);
    if (!content) throw new Error('Nội dung thi không tồn tại');

    const examCount = db.prepare(`
      SELECT COUNT(*) AS n FROM selection_exams WHERE content_id = ?
    `).get(contentId) as { n: number };

    const allRows = db.prepare(`
      SELECT
        sep.id AS participant_id,
        sep.exam_id,
        se.name AS exam_name,
        se.exam_date,
        sep.athlete_id,
        a.full_name,
        a.gender,
        a.athlete_code,
        a.avatar_path,
        sep.rank,
        sep.attendance_status,
        sep.score_payload_json,
        sep.score_computed_json,
        sep.pass_override,
        sep.pass_override_reason
      FROM selection_exam_participants sep
      JOIN selection_exams se ON se.id = sep.exam_id
      JOIN athletes a ON a.id = sep.athlete_id
      WHERE se.content_id = ?
      ORDER BY se.exam_date DESC
    `).all(contentId) as RawParticipantResultRow[];

    const athleteRows = allRows.filter((r) => r.athlete_id === athleteId);
    const passThreshold = passThresholdForTemplate(content.scoring_template, content.config_json);
    const maxHint = maxScoreHintForTemplate(content.scoring_template, content.config_json);
    const lbRow = getLeaderboardRowForAthlete(
      contentId,
      content.scoring_template,
      content.config_json,
      content.name,
      examCount.n,
      allRows,
      athleteId,
    );

    return buildAthleteResultProfile(
      content.scoring_template,
      content.config_json,
      { id: content.id, name: content.name, pass_threshold: passThreshold, max_score_hint: maxHint },
      athleteRows,
      lbRow,
    );
  };

  h['selectionExams:getDetail'] = (examId: number) => {
    const exam = db.prepare(`
      SELECT se.*,
        t.name AS team_name,
        COALESCE(sc.name, ce.name) AS event_name,
        COALESCE(ss.gender, ce.gender) AS event_gender,
        COALESCE(sc.scoring_template, ce.scoring_template) AS scoring_template,
        COALESCE(sc.config_json, ce.config_json) AS config_json,
        ce.age_category,
        scomp.name AS competition_name,
        ss.year AS season_year,
        ss.gender AS season_gender,
        sc.id AS content_id_resolved
      FROM selection_exams se
      LEFT JOIN teams t ON t.id = se.team_id
      LEFT JOIN selection_contents sc ON sc.id = se.content_id
      LEFT JOIN selection_competitions scomp ON scomp.id = sc.competition_id
      LEFT JOIN selection_seasons ss ON ss.id = scomp.season_id
      LEFT JOIN competition_events ce ON ce.id = se.competition_event_id
      WHERE se.id = ?
    `).get(examId);
    if (!exam) return null;

    const participants = db.prepare(`
      SELECT sep.*,
        a.full_name, a.gender, a.athlete_code, a.avatar_path
      FROM selection_exam_participants sep
      JOIN athletes a ON a.id = sep.athlete_id
      WHERE sep.exam_id = ?
      ORDER BY (sep.rank IS NULL), sep.rank ASC, a.full_name ASC
    `).all(examId) as Array<Record<string, unknown>>;
    const tagsByParticipantId = loadTags('selection', participants.map((row) => Number(row.id)));

    return {
      exam,
      participants: participants.map((row) => ({ ...row, tags: tagsByParticipantId.get(Number(row.id)) ?? [] })),
    };
  };

  h['selectionExams:createForContent'] = (payload: {
    content_id: number;
    exam_date: string;
    name?: string | null;
    location?: string | null;
    note?: string | null;
    athlete_ids?: number[];
  }) => {
    if (!payload.content_id) throw new Error('Nội dung thi là bắt buộc');
    if (!payload.exam_date) throw new Error('Ngày thi là bắt buộc');

    const content = getContentMeta(payload.content_id);
    if (!content) throw new Error('Nội dung thi không tồn tại');

    const tpl = getTemplate(content.scoring_template);
    const emptyPayload = tpl ? tpl.emptyPayload(content.config_json) : {};
    const defaultName = `${content.competition_name} · ${content.name} · ${payload.exam_date}`;
    const baseName = payload.name?.trim() || defaultName;
    const examName = resolveUniqueSelectionExamName(payload.content_id, baseName);

    return db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO selection_exams (name, content_id, exam_date, location, note)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        examName,
        payload.content_id,
        payload.exam_date,
        payload.location ?? null,
        payload.note ?? null,
      );
      const examId = info.lastInsertRowid as number;

      let athleteIds = payload.athlete_ids;
      if (!athleteIds?.length) {
        athleteIds = listPoolAthleteIds(content.gender as 'male' | 'female');
      }

      const ins = db.prepare(`
        INSERT INTO selection_exam_participants (exam_id, athlete_id, score_payload_json)
        VALUES (?, ?, ?)
      `);

      for (const athleteId of athleteIds) {
        const athlete = db.prepare(`SELECT id, gender FROM athletes WHERE id = ?`).get(athleteId) as
          { id: number; gender: string | null } | undefined;
        if (!athlete) throw new Error(`VĐV #${athleteId} không tồn tại`);
        if (!isAthleteGenderKnown(athlete.gender)) {
          throw new Error(`VĐV chưa phân loại giới tính — không thể đăng ký thi`);
        }
        if (!athleteMatchesEventGender(athlete.gender, content.gender as 'male' | 'female')) {
          throw new Error(`Giới tính VĐV không khớp nội dung thi`);
        }
        try {
          ins.run(examId, athleteId, JSON.stringify(emptyPayload));
        } catch {
          // UNIQUE — skip duplicate athlete in same session
        }
      }

      return h['selectionExams:getDetail'](examId);
    })();
  };

  h['selectionExams:createWithParticipants'] = (payload: {
    name: string;
    competition_event_id?: number;
    content_id?: number;
    exam_date: string;
    team_id?: number | null;
    location?: string | null;
    coach_name?: string | null;
    note?: string | null;
    athlete_ids?: number[];
  }) => {
    if (payload.content_id) {
      return h['selectionExams:createForContent']({
        content_id: payload.content_id,
        exam_date: payload.exam_date,
        name: payload.name,
        location: payload.location,
        note: payload.note,
        athlete_ids: payload.athlete_ids,
      });
    }

    if (!payload.name?.trim()) throw new Error('Tên kỳ thi là bắt buộc');
    if (!payload.competition_event_id) throw new Error('Nội dung bắn là bắt buộc');
    if (!payload.exam_date) throw new Error('Ngày thi là bắt buộc');

    const event = db.prepare(`SELECT * FROM competition_events WHERE id = ?`).get(payload.competition_event_id) as
      { id: number; gender: string; scoring_template: string; config_json: string } | undefined;
    if (!event) throw new Error('Nội dung thi không tồn tại');

    const tpl = getTemplate(event.scoring_template);
    const emptyPayload = tpl ? tpl.emptyPayload(event.config_json) : {};

    return db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO selection_exams (name, competition_event_id, exam_date, team_id, location, coach_name, note)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        payload.name.trim(),
        payload.competition_event_id,
        payload.exam_date,
        payload.team_id ?? null,
        payload.location ?? null,
        payload.coach_name ?? null,
        payload.note ?? null,
      );
      const examId = info.lastInsertRowid as number;

      let athleteIds = payload.athlete_ids;
      if (!athleteIds?.length && payload.team_id) {
        athleteIds = (db.prepare(`
          SELECT tm.athlete_id
          FROM team_members tm
          JOIN athletes a ON a.id = tm.athlete_id
          WHERE tm.team_id = ? AND a.gender = ?
        `).all(payload.team_id, event.gender) as { athlete_id: number }[]).map((r) => r.athlete_id);
      }

      const ins = db.prepare(`
        INSERT INTO selection_exam_participants (exam_id, athlete_id, score_payload_json)
        VALUES (?, ?, ?)
      `);

      for (const athleteId of athleteIds ?? []) {
        const athlete = db.prepare(`SELECT id, gender FROM athletes WHERE id = ?`).get(athleteId) as
          { id: number; gender: string | null } | undefined;
        if (!athlete) throw new Error(`VĐV #${athleteId} không tồn tại`);
        if (!isAthleteGenderKnown(athlete.gender)) {
          throw new Error(`VĐV chưa phân loại giới tính — không thể đăng ký thi`);
        }
        if (!athleteMatchesEventGender(athlete.gender, event.gender as 'male' | 'female')) {
          throw new Error(`Giới tính VĐV không khớp nội dung thi`);
        }
        ins.run(examId, athleteId, JSON.stringify(emptyPayload));
      }

      return h['selectionExams:getDetail'](examId);
    })();
  };

  h['selectionExams:delete'] = (examId: number) => {
    db.prepare(`DELETE FROM selection_exams WHERE id = ?`).run(examId);
    return { id: examId };
  };

  h['selectionExamParticipants:update'] = (participantId: number, payload: SelectionParticipantUpdateInput) => {
    const existing = db.prepare(`SELECT * FROM selection_exam_participants WHERE id = ?`).get(participantId) as
      (Record<string, unknown> & { athlete_id: number; exam_id: number; pass_override: number | null; pass_override_reason: string | null; score_payload_json: string }) | undefined;
    if (!existing) throw new Error('Không tìm thấy phiếu');

    const affectsRanking = 'attendance_status' in payload || 'score_payload' in payload || 'pass_override' in payload;
    return db.transaction(() => {
      purgeOrphanTagLinks('selection_participant_tags', 'participant_id', participantId, existing.athlete_id);
      if (Object.prototype.hasOwnProperty.call(payload, 'tag_ids')) replaceSelectionParticipantTags(participantId, existing.athlete_id, payload.tag_ids);
      if ('attendance_status' in payload) {
        const status = payload.attendance_status;
        if (typeof status !== 'string' || !['pending', 'present', 'absent', 'excused', 'incomplete', 'disqualified'].includes(status)) {
          throw new Error('Trạng thái điểm danh không hợp lệ');
        }
        db.prepare(`UPDATE selection_exam_participants SET attendance_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(status, participantId);
      }
      if ('note' in payload) {
        if (payload.note !== null && typeof payload.note !== 'string') throw new Error('Ghi chú không hợp lệ');
        db.prepare(`UPDATE selection_exam_participants SET note = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(payload.note ?? null, participantId);
      }

      let parsed: unknown = null;
      if ('score_payload' in payload || 'score_payload_json' in payload) {
        const raw = payload.score_payload ?? payload.score_payload_json;
        parsed = raw;
        if (typeof raw === 'string') {
          try { parsed = JSON.parse(raw); } catch { throw new Error('Payload điểm không hợp lệ'); }
        }
      } else if ('pass_override' in payload || 'pass_override_reason' in payload) {
        try { parsed = JSON.parse(existing.score_payload_json || '{}'); } catch { parsed = {}; }
      }
      if (parsed !== null) {
        saveParticipantScore(participantId, parsed, ('pass_override' in payload || 'pass_override_reason' in payload) ? {
          pass_override: payload.pass_override as boolean | null | undefined,
          pass_override_reason: payload.pass_override_reason as string | null | undefined,
        } : undefined, existing);
      }
      if (affectsRanking) recalculateExamRanks(existing.exam_id);
      const row = db.prepare(`SELECT * FROM selection_exam_participants WHERE id = ?`).get(participantId) as Record<string, unknown>;
      return { ...row, tags: loadTags('selection', [participantId]).get(participantId) ?? [] };
    })();
  };

  h['selectionExamParticipants:addAthletes'] = (examId: number, athleteIds: number[]) => {
    const meta = getExamEvent(examId);
    if (!meta) throw new Error('Không tìm thấy kỳ thi');
    const tpl = getTemplate(meta.scoring_template);
    const emptyPayload = tpl ? tpl.emptyPayload(meta.config_json) : {};
    const ins = db.prepare(`
      INSERT INTO selection_exam_participants (exam_id, athlete_id, score_payload_json)
      VALUES (?, ?, ?)
    `);

    return db.transaction(() => {
      for (const athleteId of athleteIds) {
        const athlete = db.prepare(`SELECT id, gender FROM athletes WHERE id = ?`).get(athleteId) as
          { id: number; gender: string | null } | undefined;
        if (!athlete) throw new Error(`VĐV #${athleteId} không tồn tại`);
        if (!isAthleteGenderKnown(athlete.gender)) {
          throw new Error('VĐV chưa phân loại giới tính');
        }
        if (!athleteMatchesEventGender(athlete.gender, meta.event_gender as 'male' | 'female')) {
          throw new Error('Giới tính VĐV không khớp nội dung thi');
        }
        try {
          ins.run(examId, athleteId, JSON.stringify(emptyPayload));
        } catch {
          // UNIQUE constraint — skip duplicate
        }
      }
      return h['selectionExams:getDetail'](examId);
    })();
  };

  h['selectionExamParticipants:remove'] = (participantId: number) => {
    const row = db.prepare(`SELECT exam_id FROM selection_exam_participants WHERE id = ?`).get(participantId) as
      { exam_id: number } | undefined;
    if (!row) return { id: participantId };
    db.prepare(`DELETE FROM selection_exam_participants WHERE id = ?`).run(participantId);
    recalculateExamRanks(row.exam_id);
    return { id: participantId };
  };

  // ---- Score form sheet data ----
  h['scoreForms:listDetailed'] = () => {
    return db.prepare(`
      SELECT sf.*,
        t.name AS team_name,
        (SELECT COUNT(*) FROM team_score_columns c WHERE c.form_id = sf.id) AS column_count,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = sf.team_id) AS athlete_count
      FROM score_forms sf
      LEFT JOIN teams t ON t.id = sf.team_id
      ORDER BY sf.id DESC
    `).all();
  };

  h['scoreForms:getDetail'] = (formId: number) => {
    return db.prepare(`
      SELECT sf.*, t.name AS team_name
      FROM score_forms sf
      LEFT JOIN teams t ON t.id = sf.team_id
      WHERE sf.id = ?
    `).get(formId);
  };

  h['scoreForms:columns'] = (formId: number) => {
    return db.prepare(`
      SELECT * FROM team_score_columns
      WHERE form_id = ?
      ORDER BY display_order ASC, id ASC
    `).all(formId);
  };

  crud('athletePsychology', 'athlete_psychology', [
    'athlete_id', 'assessed_at', 'confidence', 'anxiety', 'focus', 'motivation', 'note',
  ]);
  crud('athleteHealth', 'athlete_health', [
    'athlete_id', 'recorded_at', 'height', 'weight', 'resting_hr',
    'vision_left', 'vision_right', 'injury_status', 'health_note',
  ]);
  crud('athleteFitness', 'athlete_fitness', [
    'athlete_id', 'assessed_at', 'endurance', 'strength', 'speed',
    'flexibility', 'balance', 'note',
  ]);
  crud('sessions', 'sessions', [
    'team_id', 'discipline_id', 'plan_id', 'session_date', 'location', 'title', 'note', 'score_columns_json',
  ]);

  h['sessions:get'] = (id: number) => {
    return db.prepare(`
      SELECT s.*, sev.start_datetime, sev.end_datetime, sev.color
      FROM sessions s
      LEFT JOIN schedule_events sev ON sev.session_id = s.id
      WHERE s.id = ?
    `).get(id);
  };

  // ---- Sessions with nested records ----
  h['sessionRecords:listBySession'] = (sessionId: number) => {
    const rows = db.prepare(`
      SELECT sr.*, a.full_name AS athlete_name
      FROM session_records sr
      JOIN athletes a ON a.id = sr.athlete_id
      WHERE sr.session_id = ?
      ORDER BY a.full_name
    `).all(sessionId) as Array<Record<string, unknown>>;
    const tagsByRecordId = loadTags('training', rows.map((row) => Number(row.id)));
    return rows.map((row) => ({ ...row, tags: tagsByRecordId.get(Number(row.id)) ?? [] }));
  };

  type ValidatedSessionRecord = {
    id: number | null;
    session_id: number;
    athlete_id: number;
    attendance_status: string;
    late_minutes: number | null;
    performance_score: number | null;
    score_detail_json: string | null;
    live_ammo: number | null;
    dry_fire: number | null;
    confirm_photo_path: string | null;
    coach_comment: string | null;
    errors?: Array<{ error_id: number; severity: string; note: string | null }>;
    tag_ids?: number[];
    existing_tag_ids: number[];
  };

  const validateNullableString = (raw: unknown, label: string): string | null => {
    if (raw == null) return null;
    if (typeof raw !== 'string') throw new Error(`${label} không hợp lệ`);
    return raw;
  };
  const validateNonNegativeInteger = (raw: unknown, label: string, fallback: number | null): number | null => {
    if (raw == null) return fallback;
    if (!Number.isInteger(raw) || Number(raw) < 0) throw new Error(`${label} không hợp lệ`);
    return Number(raw);
  };
  const validateSessionRecordPayload = (raw: unknown): ValidatedSessionRecord => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Bản ghi đánh giá không hợp lệ');
    const p = raw as Record<string, unknown>;
    const id = p.id == null ? null : positiveId(p.id, 'id');
    const sessionId = positiveId(p.session_id, 'session_id');
    const athleteId = positiveId(p.athlete_id, 'athlete_id');
    const attendanceStatus = p.attendance_status == null ? 'present' : p.attendance_status;
    if (typeof attendanceStatus !== 'string' || !['present', 'late', 'absent', 'excused'].includes(attendanceStatus)) {
      throw new Error('Trạng thái điểm danh không hợp lệ');
    }
    const lateMinutes = validateNonNegativeInteger(p.late_minutes, 'Số phút đi trễ', 0);
    const performanceScore = p.performance_score == null ? null : p.performance_score;
    if (performanceScore !== null && (typeof performanceScore !== 'number' || !Number.isFinite(performanceScore))) throw new Error('Điểm đánh giá không hợp lệ');
    const liveAmmo = validateNonNegativeInteger(p.live_ammo, 'Đạn thật', 0);
    const scoreDetailJson = validateNullableString(p.score_detail_json, 'Chi tiết điểm');
    const confirmPhotoPath = validateNullableString(p.confirm_photo_path, 'Ảnh xác nhận');
    const coachComment = validateNullableString(p.coach_comment, 'Nhận xét');

    let errors: ValidatedSessionRecord['errors'];
    if (p.errors !== undefined) {
      if (!Array.isArray(p.errors)) throw new Error('Danh sách lỗi kỹ thuật không hợp lệ');
      errors = p.errors.map((rawError) => {
        if (!rawError || typeof rawError !== 'object' || Array.isArray(rawError)) throw new Error('Lỗi kỹ thuật không hợp lệ');
        const error = rawError as Record<string, unknown>;
        const errorId = positiveId(error.error_id, 'error_id');
        const severity = error.severity == null ? 'medium' : error.severity;
        if (typeof severity !== 'string') throw new Error('Mức độ lỗi không hợp lệ');
        const note = validateNullableString(error.note, 'Ghi chú lỗi');
        if (!db.prepare(`SELECT id FROM technical_errors WHERE id = ?`).get(errorId)) throw new Error('Không tìm thấy lỗi kỹ thuật');
        return { error_id: errorId, severity, note };
      });
    }

    let trustedSessionId = sessionId;
    let trustedAthleteId = athleteId;
    let existingTagIds: number[] = [];
    if (id !== null) {
      const existing = db.prepare(`SELECT session_id, athlete_id FROM session_records WHERE id = ?`).get(id) as
        { session_id: number; athlete_id: number } | undefined;
      if (!existing) throw new Error('Không tìm thấy bản ghi tập luyện');
      if (existing.session_id !== sessionId) throw new Error('session_id không khớp bản ghi');
      if (existing.athlete_id !== athleteId) throw new Error('athlete_id không khớp bản ghi');
      trustedSessionId = existing.session_id;
      trustedAthleteId = existing.athlete_id;
      existingTagIds = (db.prepare(`SELECT tag_id FROM session_record_tags WHERE session_record_id = ?`).all(id) as Array<{ tag_id: number }>).map((row) => row.tag_id);
    } else {
      if (!db.prepare(`SELECT id FROM sessions WHERE id = ?`).get(sessionId)) throw new Error('Không tìm thấy buổi tập');
      if (!db.prepare(`SELECT id FROM athletes WHERE id = ?`).get(athleteId)) throw new Error('Không tìm thấy VĐV');
    }
    const tagIds = p.tag_ids === undefined ? undefined : assertAttachableOwnedTagIds(trustedAthleteId, p.tag_ids, existingTagIds);
    return {
      id,
      session_id: trustedSessionId,
      athlete_id: trustedAthleteId,
      attendance_status: attendanceStatus,
      late_minutes: lateMinutes,
      performance_score: performanceScore,
      score_detail_json: scoreDetailJson,
      live_ammo: liveAmmo,
      dry_fire: 0,
      confirm_photo_path: confirmPhotoPath,
      coach_comment: coachComment,
      ...(errors === undefined ? {} : { errors }),
      ...(tagIds === undefined ? {} : { tag_ids: tagIds }),
      existing_tag_ids: existingTagIds,
    };
  };

  const saveValidatedSessionRecord = (tx: DbLike, payload: ValidatedSessionRecord): SessionRecordRow => {
    let recordId = payload.id;
    if (recordId !== null) {
      tx.prepare(`
        UPDATE session_records SET
          attendance_status = ?, late_minutes = ?, performance_score = ?,
          score_detail_json = ?, live_ammo = ?, dry_fire = ?,
          confirm_photo_path = ?, coach_comment = ?
        WHERE id = ?
      `).run(
        payload.attendance_status, payload.late_minutes, payload.performance_score,
        payload.score_detail_json, payload.live_ammo, payload.dry_fire,
        payload.confirm_photo_path, payload.coach_comment, recordId,
      );
    } else {
      const info = tx.prepare(`
        INSERT INTO session_records
          (session_id, athlete_id, attendance_status, late_minutes,
           performance_score, score_detail_json, live_ammo, dry_fire,
           confirm_photo_path, coach_comment)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        payload.session_id, payload.athlete_id, payload.attendance_status,
        payload.late_minutes, payload.performance_score, payload.score_detail_json,
        payload.live_ammo, payload.dry_fire, payload.confirm_photo_path, payload.coach_comment,
      );
      recordId = Number(info.lastInsertRowid);
    }
    if (payload.errors !== undefined) {
      tx.prepare(`DELETE FROM record_errors WHERE session_record_id = ?`).run(recordId);
      const ins = tx.prepare(`INSERT INTO record_errors (session_record_id, error_id, severity, note) VALUES (?, ?, ?, ?)`);
      for (const error of payload.errors) ins.run(recordId, error.error_id, error.severity, error.note);
    }
    if (payload.tag_ids !== undefined) replaceSessionRecordTags(tx, recordId, payload.athlete_id, payload.tag_ids);
    return tx.prepare(`SELECT * FROM session_records WHERE id = ?`).get(recordId) as SessionRecordRow;
  };

  h['sessionRecords:saveBatch'] = (raw: unknown) => {
    if (!Array.isArray(raw) || raw.length === 0) throw new Error('Danh sách đánh giá không hợp lệ');
    const payloads = raw.map((entry, index) => {
      try {
        return validateSessionRecordPayload(entry);
      } catch (cause) {
        const athleteId = entry && typeof entry === 'object' ? Number((entry as Record<string, unknown>).athlete_id) : 0;
        const athlete = athleteId > 0 ? db.prepare(`SELECT full_name FROM athletes WHERE id = ?`).get(athleteId) as { full_name: string } | undefined : undefined;
        const message = cause instanceof Error ? cause.message : 'Dữ liệu đánh giá không hợp lệ';
        throw new Error(`${athlete?.full_name ?? `Dòng ${index + 1}`}: ${message}`);
      }
    });
    const rows = db.transaction(() => payloads.map((payload) => {
      try {
        return saveValidatedSessionRecord(db, payload);
      } catch (cause) {
        const athlete = db.prepare(`SELECT full_name FROM athletes WHERE id = ?`).get(payload.athlete_id) as { full_name: string } | undefined;
        const message = cause instanceof Error ? cause.message : 'Không lưu được đánh giá';
        throw new Error(`${athlete?.full_name ?? `VĐV #${payload.athlete_id}`}: ${message}`);
      }
    }))();
    const tagsByRecordId = loadTags('training', rows.map((row) => Number(row.id)));
    return rows.map((row) => ({ ...row, tags: tagsByRecordId.get(Number(row.id)) ?? [] }));
  };

  h['sessionRecords:save'] = (raw: unknown) => {
    const payload = validateSessionRecordPayload(raw);
    const row = db.transaction(() => saveValidatedSessionRecord(db, payload))();
    return { ...row, tags: loadTags('training', [Number(row.id)]).get(Number(row.id)) ?? [] };
  };

  h['sessionRecords:errors'] = (recordId: number) => {
    return db.prepare(`
      SELECT re.*, te.name AS error_name
      FROM record_errors re
      JOIN technical_errors te ON te.id = re.error_id
      WHERE re.session_record_id = ?
    `).all(recordId);
  };

  // ---- Resource transactions (inventory in/out) ----
  h['resourceTxn:list'] = (resourceId?: number) => {
    if (resourceId) return listResourceLedger(db, resourceId);
    return db.prepare(`
      SELECT rt.*,
        r.name AS resource_name,
        s.session_date,
        s.title AS session_title,
        t.name AS team_name
      FROM resource_transactions rt
      JOIN resources r ON r.id = rt.resource_id
      LEFT JOIN sessions s ON s.id = rt.session_id
      LEFT JOIN teams t ON t.id = s.team_id
      ORDER BY rt.id DESC
    `).all();
  };

  h['resourceTxn:ledger'] = (resourceId: number) => listResourceLedger(db, resourceId);

  h['resourceTxn:create'] = (payload: Record<string, any>) => {
    const tx = db.transaction((p: Record<string, any>) => {
      const info = db.prepare(`
        INSERT INTO resource_transactions (resource_id, txn_type, quantity, session_id, note)
        VALUES (?, ?, ?, ?, ?)
      `).run(p.resource_id, p.txn_type, p.quantity, p.session_id ?? null, p.note ?? null);
      const delta = p.txn_type === 'out' ? -Math.abs(p.quantity)
        : p.txn_type === 'in' ? Math.abs(p.quantity)
        : p.quantity;
      db.prepare(`UPDATE resources SET current_qty = current_qty + ? WHERE id = ?`)
        .run(delta, p.resource_id);
      return db.prepare(`SELECT * FROM resource_transactions WHERE id = ?`)
        .get(info.lastInsertRowid);
    });
    return tx(payload);
  };

  h['sessions:equipmentList'] = (sessionId: number) => listSessionEquipment(db, sessionId);

  h['sessions:equipmentSave'] = (sessionId: number, lines: Record<string, unknown>[]) => {
    return saveSessionEquipment(db, sessionId, lines as Parameters<typeof saveSessionEquipment>[2]);
  };

  h['sessions:liveAmmoTotal'] = (sessionId: number) => ({
    total: sumPresentLiveAmmo(db, sessionId),
  });

  h['sessions:shootingSummary'] = (sessionId: number) => getSessionShootingSummary(db, sessionId);

  h['sessions:saveShootingConfig'] = (
    sessionId: number,
    payload: { default_live_ammo_per_athlete: number },
  ) => updateSessionShootingDefaults(db, sessionId, payload);

  h['sessions:syncAthleteShooting'] = (sessionId: number) => syncSessionAthleteShooting(db, sessionId);

  h['sessions:finalizeInventory'] = (
    sessionId: number,
    confirmLines?: { resource_id: number; line_kind: string; qty: number; ammo_resource_id?: number | null }[],
  ) => finalizeSessionInventory(db, sessionId, confirmLines);

  h['sessions:reopenInventory'] = (sessionId: number) => reopenSessionInventory(db, sessionId);

  // ---- Error → plan links ----
  h['errorPlanLinks:byError'] = (errorId: number) => {
    return db.prepare(`
      SELECT epl.*, tp.title AS plan_title
      FROM error_plan_links epl
      JOIN training_plans tp ON tp.id = epl.plan_id
      WHERE epl.error_id = ?
    `).all(errorId);
  };

  h['errorPlanLinks:link'] = (errorId: number, planId: number, note?: string) => {
    const info = db.prepare(`
      INSERT INTO error_plan_links (error_id, plan_id, note) VALUES (?, ?, ?)
    `).run(errorId, planId, note ?? null);
    return { id: info.lastInsertRowid };
  };

  h['errorPlanLinks:unlink'] = (id: number) => {
    db.prepare(`DELETE FROM error_plan_links WHERE id = ?`).run(id);
    return { id };
  };

  // ---- Analytics: chart data ----

  // Attendance by week — last 8 weeks
  h['analytics:attendanceByWeek'] = () => {
    const rows = db.prepare(`
      SELECT
        strftime('%Y-W%W', s.session_date) AS week,
        SUM(CASE WHEN sr.attendance_status = 'present' THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN sr.attendance_status = 'absent'  THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN sr.attendance_status = 'late'    THEN 1 ELSE 0 END) AS late
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.session_date >= date('now', '-56 days')
      GROUP BY week ORDER BY week ASC
    `).all() as { week: string; present: number; absent: number; late: number }[];
    return rows;
  };

  // Ammo consumption by month — last 6 months
  h['analytics:ammoByMonth'] = () => {
    const rows = db.prepare(`
      SELECT
        strftime('%Y-%m', s.session_date) AS month,
        COALESCE(SUM(sr.live_ammo), 0) AS live_ammo
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.session_date >= date('now', '-180 days')
      GROUP BY month ORDER BY month ASC
    `).all() as { month: string; live_ammo: number }[];
    return rows;
  };

  // Ammo plan report: per-athlete usage split training vs competition.
  // Competition = session linked to schedule_events.event_type = 'competition'; else training.
  // Ammo type = primary session_equipment ammo line (or gun.ammo_resource_id fallback).
  h['ammoPlan:usage'] = (filter?: { year?: number; teamId?: number | null; from?: string | null; to?: string | null }) => {
    const year = filter?.year == null ? null : yearValue(filter.year);
    const teamId = filter?.teamId != null && Number(filter.teamId) > 0 ? Number(filter.teamId) : null;
    const yearStart = year == null ? null : `${year}-01-01`;
    const yearEnd = year == null ? null : `${year}-12-31`;
    const from = filter?.from && String(filter.from).trim() ? String(filter.from).trim() : yearStart;
    const to = filter?.to && String(filter.to).trim() ? String(filter.to).trim() : yearEnd;
    if (year != null && (!from || !to || from < yearStart! || to > yearEnd! || from > to)) {
      throw new Error('Khoảng ngày phải nằm trong năm đã chọn');
    }

    const where: string[] = [
      `(COALESCE(sr.live_ammo, 0) > 0)`,
      `sr.attendance_status != 'absent'`,
    ];
    const params: unknown[] = [];
    if (teamId != null) {
      where.push(`s.team_id = ?`);
      params.push(teamId);
    }
    if (from) {
      where.push(`s.session_date >= ?`);
      params.push(from);
    }
    if (to) {
      where.push(`s.session_date <= ?`);
      params.push(to);
    }

    const rows = db.prepare(`
      SELECT
        a.id AS athlete_id,
        a.full_name AS athlete_name,
        a.skill_group AS skill_group,
        s.team_id AS team_id,
        t.name AS team_name,
        CASE
          WHEN EXISTS (
            SELECT 1 FROM schedule_events se
            WHERE se.session_id = s.id AND se.event_type = 'competition'
          ) THEN 'competition'
          ELSE 'training'
        END AS purpose,
        COALESCE((
          SELECT ar.name
          FROM session_equipment se
          LEFT JOIN resources ar ON ar.id = COALESCE(se.ammo_resource_id, se.resource_id)
          WHERE se.session_id = s.id
            AND (
              se.line_kind = 'ammo'
              OR (se.line_kind = 'gun' AND se.ammo_resource_id IS NOT NULL)
            )
          ORDER BY CASE WHEN se.line_kind = 'ammo' THEN 0 ELSE 1 END, se.id
          LIMIT 1
        ), 'Chưa gắn loại đạn') AS ammo_name,
        COALESCE(SUM(sr.live_ammo), 0) AS live_ammo,
        COUNT(DISTINCT s.id) AS session_count
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      JOIN athletes a ON a.id = sr.athlete_id
      LEFT JOIN teams t ON t.id = s.team_id
      WHERE ${where.join(' AND ')}
      GROUP BY a.id, a.full_name, a.skill_group, s.team_id, t.name, purpose, ammo_name
      ORDER BY a.full_name COLLATE NOCASE ASC, purpose ASC, ammo_name ASC
    `).all(...params) as {
      athlete_id: number;
      athlete_name: string;
      skill_group: string | null;
      team_id: number | null;
      team_name: string | null;
      purpose: 'training' | 'competition';
      ammo_name: string;
      live_ammo: number;
      session_count: number;
    }[];

    const mapBucket = (purpose: 'training' | 'competition') => {
      const subset = rows.filter((r) => r.purpose === purpose);
      const byAthlete = new Map<number, {
        athlete_id: number;
        athlete_name: string;
        skill_group: string | null;
        team_id: number | null;
        team_name: string | null;
        live_ammo: number;
        session_count: number;
        ammo_lines: { ammo_name: string; live_ammo: number; session_count: number }[];
      }>();
      for (const r of subset) {
        let a = byAthlete.get(r.athlete_id);
        if (!a) {
          a = {
            athlete_id: r.athlete_id,
            athlete_name: r.athlete_name,
            skill_group: r.skill_group,
            team_id: r.team_id,
            team_name: r.team_name,
            live_ammo: 0,
            session_count: 0,
            ammo_lines: [],
          };
          byAthlete.set(r.athlete_id, a);
        }
        a.live_ammo += Number(r.live_ammo) || 0;
        a.session_count += Number(r.session_count) || 0;
        a.ammo_lines.push({
          ammo_name: r.ammo_name,
          live_ammo: Number(r.live_ammo) || 0,
          session_count: Number(r.session_count) || 0,
        });
      }
      const athletes = [...byAthlete.values()].sort((x, y) =>
        x.athlete_name.localeCompare(y.athlete_name, 'vi'));
      const total_live = athletes.reduce((s, a) => s + a.live_ammo, 0);
      return {
        purpose,
        athlete_count: athletes.length,
        total_live_ammo: total_live,
        athletes,
      };
    };

    const emptyIndividual = (): {
      purpose: 'individual_plan';
      athlete_count: number;
      total_live_ammo: number;
      athletes: never[];
    } => ({
      purpose: 'individual_plan',
      athlete_count: 0,
      total_live_ammo: 0,
      athletes: [],
    });

    const mapIndividualPlan = (
      planYear: number | null,
      planTeamId: number | null,
      planFrom: string | null,
      planTo: string | null,
    ) => {
      if (planYear == null || !planFrom || !planTo) return emptyIndividual();
      const yearRow = db.prepare(`SELECT id FROM training_years WHERE year = ?`).get(planYear) as { id: number } | undefined;
      if (!yearRow) return emptyIndividual();

      const where: string[] = [
        'pc.year_id = ?',
        'pc.skill_group = a.skill_group',
        'a.status = ?',
        'ps.start_date IS NOT NULL',
        'ps.end_date IS NOT NULL',
        'sch.start_date <= ps.end_date',
        'sch.end_date >= ps.start_date',
        'sch.start_date <= ?',
        'sch.end_date >= ?',
      ];
      const params: unknown[] = [yearRow.id, 'active', planTo, planFrom];
      if (planTeamId != null) {
        where.push(`EXISTS (SELECT 1 FROM team_members tm WHERE tm.athlete_id = a.id AND tm.team_id = ?)`);
        params.push(planTeamId);
      }

      const planRows = db.prepare(`
        SELECT
          a.id AS athlete_id,
          a.full_name AS athlete_name,
          a.skill_group AS skill_group,
          sch.id AS schedule_id,
          sch.name AS schedule_name,
          ps.name AS stage_name,
          sch.start_date,
          sch.end_date,
          sch.weekdays,
          l.resource_id AS resource_id,
          r.name AS ammo_name,
          l.quantity AS quantity
        FROM plan_stage_athlete_ammo_schedules sch
        JOIN plan_stages ps ON ps.id = sch.stage_id
        JOIN plan_competitions pc ON pc.id = ps.competition_id
        JOIN plan_stage_athlete_ammo_schedule_lines l ON l.schedule_id = sch.id
        JOIN resources r ON r.id = l.resource_id AND r.resource_type = 'ammo'
        JOIN athletes a ON a.id = sch.athlete_id
        WHERE ${where.join(' AND ')}
        ORDER BY a.full_name COLLATE NOCASE ASC, sch.start_date ASC, sch.id ASC, l.sort_order ASC, l.id ASC
      `).all(...params) as Array<{
        athlete_id: number;
        athlete_name: string;
        skill_group: string | null;
        schedule_id: number;
        schedule_name: string;
        stage_name: string;
        start_date: string;
        end_date: string;
        weekdays: string | null;
        resource_id: number;
        ammo_name: string;
        quantity: number;
      }>;

      type ScheduleAcc = {
        schedule_id: number;
        schedule_name: string;
        stage_name: string;
        start_date: string;
        end_date: string;
        total_qty: number;
        lines: Map<number, { resource_id: number; ammo_name: string; quantity: number }>;
      };

      const byAthlete = new Map<number, {
        athlete_id: number;
        athlete_name: string;
        skill_group: string | null;
        live_ammo: number;
        schedules: Map<number, ScheduleAcc>;
      }>();

      for (const row of planRows) {
        if (row.start_date > planTo || row.end_date < planFrom) continue;
        const multiplier = weekdayOccurrenceCount(
          parseWeekdays(row.weekdays),
          row.start_date > planFrom ? row.start_date : planFrom,
          row.end_date < planTo ? row.end_date : planTo,
        );
        if (multiplier < 1) continue;
        const qty = (Number(row.quantity) || 0) * multiplier;
        if (qty < 1) continue;

        let athlete = byAthlete.get(row.athlete_id);
        if (!athlete) {
          athlete = {
            athlete_id: row.athlete_id,
            athlete_name: row.athlete_name,
            skill_group: row.skill_group,
            live_ammo: 0,
            schedules: new Map(),
          };
          byAthlete.set(row.athlete_id, athlete);
        }

        let schedule = athlete.schedules.get(row.schedule_id);
        if (!schedule) {
          schedule = {
            schedule_id: row.schedule_id,
            schedule_name: row.schedule_name,
            stage_name: row.stage_name,
            start_date: row.start_date,
            end_date: row.end_date,
            total_qty: 0,
            lines: new Map(),
          };
          athlete.schedules.set(row.schedule_id, schedule);
        }

        athlete.live_ammo += qty;
        schedule.total_qty += qty;
        const existing = schedule.lines.get(row.resource_id);
        if (existing) existing.quantity += qty;
        else schedule.lines.set(row.resource_id, { resource_id: row.resource_id, ammo_name: row.ammo_name, quantity: qty });
      }

      const athletes = [...byAthlete.values()]
        .map((a) => {
          const plan_schedules = [...a.schedules.values()]
            .map((s) => ({
              schedule_id: s.schedule_id,
              schedule_name: s.schedule_name,
              stage_name: s.stage_name,
              start_date: s.start_date,
              end_date: s.end_date,
              total_qty: s.total_qty,
              lines: [...s.lines.values()]
                .map(({ ammo_name, quantity }) => ({ ammo_name, quantity }))
                .sort((x, y) => x.ammo_name.localeCompare(y.ammo_name, 'vi')),
            }))
            .sort((x, y) => x.start_date.localeCompare(y.start_date) || x.schedule_id - y.schedule_id);

          const ammoByResource = new Map<number, {
            ammo_name: string;
            live_ammo: number;
            schedule_ids: Set<number>;
          }>();
          for (const s of a.schedules.values()) {
            for (const line of s.lines.values()) {
              let agg = ammoByResource.get(line.resource_id);
              if (!agg) {
                agg = {
                  ammo_name: line.ammo_name,
                  live_ammo: 0,
                  schedule_ids: new Set(),
                };
                ammoByResource.set(line.resource_id, agg);
              }
              agg.live_ammo += line.quantity;
              agg.schedule_ids.add(s.schedule_id);
            }
          }

          return {
            athlete_id: a.athlete_id,
            athlete_name: a.athlete_name,
            skill_group: a.skill_group,
            team_id: null,
            team_name: null,
            live_ammo: a.live_ammo,
            session_count: plan_schedules.length,
            plan_schedules,
            ammo_lines: [...ammoByResource.values()]
              .map((line) => ({
                ammo_name: line.ammo_name,
                live_ammo: line.live_ammo,
                session_count: line.schedule_ids.size,
              }))
              .sort((x, y) => x.ammo_name.localeCompare(y.ammo_name, 'vi')),
          };
        })
        .filter((a) => a.session_count > 0 && a.live_ammo > 0)
        .sort((x, y) => x.athlete_name.localeCompare(y.athlete_name, 'vi'));

      return {
        purpose: 'individual_plan' as const,
        athlete_count: athletes.length,
        total_live_ammo: athletes.reduce((s, a) => s + a.live_ammo, 0),
        athletes,
      };
    };

    return {
      training: mapBucket('training'),
      competition: mapBucket('competition'),
      individual_plan: mapIndividualPlan(year, teamId, from, to),
      filter: { teamId, from, to },
    };
  };

  // Avg score per discipline — active disciplines only
  h['analytics:scoreByDiscipline'] = () => {
    const rows = db.prepare(`
      SELECT
        d.name  AS discipline_name,
        d.max_score,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        COUNT(DISTINCT sr.athlete_id)       AS athlete_count
      FROM session_records sr
      JOIN sessions s    ON s.id = sr.session_id
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE sr.performance_score IS NOT NULL AND d.is_active = 1
      GROUP BY d.id ORDER BY avg_score DESC
    `).all() as { discipline_name: string; max_score: number | null; avg_score: number; athlete_count: number }[];
    return rows;
  };

  // ---- Athletes: enriched list + full profile ----

  // List all athletes with derived stats for the roster table.
  h['athletes:listDetailed'] = () => {
    const rows = db.prepare(`
      WITH 
        stat AS (
          SELECT athlete_id,
            COUNT(*) AS total_records,
            SUM(CASE WHEN attendance_status IN ('present','late') THEN 1 ELSE 0 END) AS present,
            ROUND(AVG(performance_score), 1) AS avg_score,
            MAX(performance_score) AS best_score
          FROM session_records
          GROUP BY athlete_id
        ),
        main_disc AS (
          SELECT athlete_id, discipline_name FROM (
            SELECT sr.athlete_id, d.name AS discipline_name,
                   ROW_NUMBER() OVER(PARTITION BY sr.athlete_id ORDER BY COUNT(*) DESC) as rn
            FROM session_records sr
            JOIN sessions s ON s.id = sr.session_id
            JOIN disciplines d ON d.id = s.discipline_id
            GROUP BY sr.athlete_id, d.id
          ) WHERE rn = 1
        ),
        recent3 AS (
          SELECT athlete_id, performance_score AS score,
                 ROW_NUMBER() OVER(PARTITION BY athlete_id ORDER BY s.session_date DESC, s.id DESC) as rn
          FROM session_records sr
          JOIN sessions s ON s.id = sr.session_id
          WHERE sr.performance_score IS NOT NULL
        )
      SELECT a.*,
        GROUP_CONCAT(t.name, ', ') AS team_names,
        COALESCE(st.total_records, 0) AS total_records,
        st.present,
        st.avg_score,
        st.best_score,
        md.discipline_name AS main_discipline,
        (SELECT score FROM recent3 WHERE athlete_id = a.id AND rn = 1) AS r1,
        (SELECT score FROM recent3 WHERE athlete_id = a.id AND rn = 2) AS r2,
        (SELECT score FROM recent3 WHERE athlete_id = a.id AND rn = 3) AS r3
      FROM athletes a
      LEFT JOIN team_members tm ON tm.athlete_id = a.id
      LEFT JOIN teams t ON t.id = tm.team_id
      LEFT JOIN stat st ON st.athlete_id = a.id
      LEFT JOIN main_disc md ON md.athlete_id = a.id
      GROUP BY a.id
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all() as any[];

    return rows.map((r) => {
      const total = r.total_records || 0;
      const attendanceRate = total ? +(((r.present ?? 0) / total) * 100).toFixed(0) : 0;
      const declining = (r.r1 !== null && r.r2 !== null && r.r3 !== null) && 
                        (r.r1 < r.r2 && r.r2 < r.r3);
      
      const { 
        total_records, present, r1, r2, r3, 
        ...safeRow 
      } = r;

      return {
        ...safeRow,
        team_names: r.team_names ?? null,
        session_count: total,
        attendance_rate: attendanceRate,
        avg_score: r.avg_score ?? null,
        best_score: r.best_score ?? null,
        last_score: r.r1 ?? null,
        main_discipline: r.main_discipline ?? null,
        declining,
      };
    });
  };

  // Full profile aggregate for the detail header.
  h['athletes:profile'] = (athleteId: number) => {
    const athlete = db.prepare(`
      SELECT a.*,
        GROUP_CONCAT(t.name, ', ') AS team_names
      FROM athletes a
      LEFT JOIN team_members tm ON tm.athlete_id = a.id
      LEFT JOIN teams t ON t.id = tm.team_id
      WHERE a.id = ?
      GROUP BY a.id
    `).get(athleteId) as any;
    if (!athlete) return null;

    const stat = db.prepare(`
      SELECT
        COUNT(*) AS total_records,
        SUM(CASE WHEN attendance_status IN ('present','late') THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN attendance_status = 'absent' THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN attendance_status = 'late' THEN 1 ELSE 0 END) AS late,
        ROUND(AVG(performance_score), 1) AS avg_score,
        MAX(performance_score) AS best_score,
        COALESCE(SUM(live_ammo), 0) AS total_ammo
      FROM session_records WHERE athlete_id = ?
    `).get(athleteId) as {
      total_records: number; present: number | null; absent: number | null;
      late: number | null; avg_score: number | null; best_score: number | null; total_ammo: number;
    };

    // Per-discipline breakdown.
    const byDiscipline = db.prepare(`
      SELECT
        d.id AS discipline_id, d.name AS discipline_name, d.max_score,
        COUNT(*) AS session_count,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        MAX(sr.performance_score) AS best_score
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE sr.athlete_id = ? AND sr.performance_score IS NOT NULL
      GROUP BY d.id ORDER BY session_count DESC
    `).all(athleteId) as any[];

    const latestPsych = db.prepare(`
      SELECT * FROM athlete_psychology WHERE athlete_id = ? ORDER BY assessed_at DESC LIMIT 1
    `).get(athleteId) as any;

    const latestHealth = db.prepare(`
      SELECT * FROM athlete_health WHERE athlete_id = ? ORDER BY recorded_at DESC LIMIT 1
    `).get(athleteId) as any;

    const latestFitness = db.prepare(`
      SELECT * FROM athlete_fitness WHERE athlete_id = ? ORDER BY assessed_at DESC LIMIT 1
    `).get(athleteId) as any;

    // Selection exam history for this athlete
    const selectionExamRows = db.prepare(`
      SELECT
        sep.id AS participant_id,
        se.id AS exam_id, se.name AS exam_name, se.exam_date,
        sc.name AS content_name, sc.scoring_template,
        scomp.name AS competition_name,
        ss.year AS season_year, ss.gender AS season_gender,
        sep.attendance_status, sep.rank, sep.score_payload_json,
        sep.pass_override, sep.note AS participant_note
      FROM selection_exam_participants sep
      JOIN selection_exams se ON se.id = sep.exam_id
      LEFT JOIN selection_contents sc ON sc.id = se.content_id
      LEFT JOIN selection_competitions scomp ON scomp.id = sc.competition_id
      LEFT JOIN selection_seasons ss ON ss.id = scomp.season_id
      WHERE sep.athlete_id = ?
      ORDER BY se.exam_date DESC
    `).all(athleteId) as Array<Record<string, unknown>>;
    const selectionTags = loadTags('selection', selectionExamRows.map((row) => Number(row.participant_id)));
    const selectionExams = selectionExamRows.map(({ participant_id, ...row }) => ({
      ...row,
      tags: selectionTags.get(Number(participant_id)) ?? [],
    }));

    const guns = db.prepare(`
      SELECT * FROM athlete_guns
      WHERE athlete_id = ?
      ORDER BY sort_order ASC, id ASC
    `).all(athleteId);

    const total = stat.total_records || 0;
    const attendanceRate = total ? +(((stat.present ?? 0) / total) * 100).toFixed(0) : 0;

    return {
      athlete,
      stats: {
        session_count: total,
        present: stat.present ?? 0,
        absent: stat.absent ?? 0,
        late: stat.late ?? 0,
        attendance_rate: attendanceRate,
        avg_score: stat.avg_score ?? null,
        best_score: stat.best_score ?? null,
        total_ammo: stat.total_ammo,
      },
      byDiscipline,
      latestPsych: latestPsych ?? null,
      latestHealth: latestHealth ?? null,
      latestFitness: latestFitness ?? null,
      selectionExams: selectionExams ?? [],
      guns,
    };
  };

  h['athleteGuns:syncForAthlete'] = (athleteId: number, items: AthleteGunDraft[]) => {
    const aid = positiveId(athleteId, 'Mã VĐV');
    const athlete = db.prepare(`SELECT id FROM athletes WHERE id = ?`).get(aid);
    if (!athlete) throw new Error('Không tìm thấy VĐV');

    const normalized: Array<{ id: number | null; values: ReturnType<typeof athleteGunPayload>; sort_order: number }> = [];
    for (const raw of items ?? []) {
      const draft: AthleteGunDraft = {
        id: raw.id != null && Number(raw.id) > 0 ? Number(raw.id) : null,
        gun_kind: String(raw.gun_kind ?? ''),
        gun_serial: String(raw.gun_serial ?? ''),
        gun_caliber: String(raw.gun_caliber ?? ''),
        gun_model: String(raw.gun_model ?? ''),
        gun_manufacturer: String(raw.gun_manufacturer ?? ''),
        gun_origin: String(raw.gun_origin ?? ''),
        note: String(raw.note ?? ''),
      };
      if (isAthleteGunDraftEmpty(draft)) continue;
      const values = athleteGunPayload(draft);
      if (!athleteGunHasAnyField(values)) continue;
      normalized.push({
        id: draft.id,
        values,
        sort_order: normalized.length,
      });
    }

    const sync = db.transaction(() => {
      const existing = db.prepare(`SELECT id FROM athlete_guns WHERE athlete_id = ?`).all(aid) as { id: number }[];
      const keepIds = new Set(normalized.filter((n) => n.id != null).map((n) => n.id!));
      for (const row of existing) {
        if (!keepIds.has(row.id)) {
          db.prepare(`DELETE FROM athlete_guns WHERE id = ? AND athlete_id = ?`).run(row.id, aid);
        }
      }

      const now = new Date().toISOString();
      const updateStmt = db.prepare(`
        UPDATE athlete_guns
        SET gun_kind = ?, gun_serial = ?, gun_caliber = ?, gun_model = ?,
            gun_manufacturer = ?, gun_origin = ?, note = ?, sort_order = ?, updated_at = ?
        WHERE id = ? AND athlete_id = ?
      `);
      const insertStmt = db.prepare(`
        INSERT INTO athlete_guns (
          athlete_id, gun_kind, gun_serial, gun_caliber, gun_model,
          gun_manufacturer, gun_origin, note, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of normalized) {
        const v = item.values;
        if (item.id != null) {
          const owned = db.prepare(`SELECT id FROM athlete_guns WHERE id = ? AND athlete_id = ?`).get(item.id, aid);
          if (!owned) throw new Error('Súng không thuộc VĐV này');
          updateStmt.run(
            v.gun_kind, v.gun_serial, v.gun_caliber, v.gun_model,
            v.gun_manufacturer, v.gun_origin, v.note, item.sort_order, now,
            item.id, aid,
          );
        } else {
          insertStmt.run(
            aid, v.gun_kind, v.gun_serial, v.gun_caliber, v.gun_model,
            v.gun_manufacturer, v.gun_origin, v.note, item.sort_order,
          );
        }
        upsertGunFieldSuggestions(db, v);
      }
    });
    sync();

    return db.prepare(`
      SELECT * FROM athlete_guns
      WHERE athlete_id = ?
      ORDER BY sort_order ASC, id ASC
    `).all(aid);
  };

  // ---- Analytics ----
  h['analytics:progress'] = (athleteId: number, disciplineId: number) => {
    return db.prepare(`
      SELECT s.id AS session_id, s.session_date, sr.performance_score AS score
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE sr.athlete_id = ? AND s.discipline_id = ?
        AND sr.performance_score IS NOT NULL
      ORDER BY s.session_date ASC, s.id ASC
    `).all(athleteId, disciplineId);
  };

  h['analytics:trends'] = (disciplineId: number) => {
    const athletes = db.prepare(`
      SELECT DISTINCT a.id, a.full_name
      FROM athletes a
      JOIN session_records sr ON sr.athlete_id = a.id
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.discipline_id = ? AND sr.performance_score IS NOT NULL
    `).all(disciplineId) as { id: number; full_name: string }[];

    const disc = db.prepare(`SELECT name FROM disciplines WHERE id = ?`).get(disciplineId) as
      | { name: string } | undefined;

    return athletes.map((a) => {
      const points = db.prepare(`
        SELECT s.id AS session_id, s.session_date, sr.performance_score AS score
        FROM session_records sr
        JOIN sessions s ON s.id = sr.session_id
        WHERE sr.athlete_id = ? AND s.discipline_id = ?
          AND sr.performance_score IS NOT NULL
        ORDER BY s.session_date ASC, s.id ASC
      `).all(a.id, disciplineId) as { session_id: number; session_date: string; score: number }[];

      const scores = points.map((p) => p.score);
      const first = scores[0] ?? 0;
      const last = scores[scores.length - 1] ?? 0;
      const last10 = scores.slice(-10);
      const avg10 = last10.length ? last10.reduce((s, v) => s + v, 0) / last10.length : 0;

      let declining3 = false;
      if (scores.length >= 3) {
        const [a1, b1, c1] = scores.slice(-3);
        declining3 = a1 > b1 && b1 > c1;
      }

      return {
        athlete_id: a.id,
        full_name: a.full_name,
        discipline_id: disciplineId,
        discipline_name: disc?.name ?? '',
        first_score: first,
        last_score: last,
        delta: +(last - first).toFixed(2),
        avg_last10: +avg10.toFixed(2),
        points,
        declining3,
      };
    });
  };

  h['analytics:dashboard'] = () => {
    const athleteCount = (db.prepare(
      `SELECT COUNT(*) AS n FROM athletes WHERE status = 'active'`,
    ).get() as { n: number }).n;

    const sessionCount = (db.prepare(`SELECT COUNT(*) AS n FROM sessions`).get() as { n: number }).n;

    const att = db.prepare(`
      SELECT
        SUM(CASE WHEN attendance_status = 'present' OR attendance_status = 'late' THEN 1 ELSE 0 END) AS present,
        COUNT(*) AS total
      FROM session_records
    `).get() as { present: number | null; total: number };
    const attendanceRate = att.total ? +((att.present ?? 0) / att.total * 100).toFixed(1) : 0;

    const ammoRow = db.prepare(`
      SELECT COALESCE(SUM(live_ammo), 0) AS ammo
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE strftime('%Y-%m', s.session_date) = strftime('%Y-%m', 'now')
    `).get() as { ammo: number };

    const trendRows = db.prepare(`
      SELECT
        a.id AS athlete_id,
        a.full_name,
        d.id AS discipline_id,
        d.name AS discipline_name,
        sr.performance_score AS score,
        s.session_date
      FROM session_records sr
      JOIN athletes a ON a.id = sr.athlete_id
      JOIN sessions s ON s.id = sr.session_id
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE sr.performance_score IS NOT NULL AND d.is_active = 1
      ORDER BY a.id ASC, d.id ASC, s.session_date ASC, s.id ASC
    `).all() as {
      athlete_id: number; full_name: string; discipline_id: number; discipline_name: string;
      score: number; session_date: string;
    }[];

    const grouped = new Map<string, typeof trendRows>();
    for (const row of trendRows) {
      const key = `${row.athlete_id}:${row.discipline_id}`;
      const bucket = grouped.get(key);
      if (bucket) bucket.push(row);
      else grouped.set(key, [row]);
    }

    const allTrends: any[] = [];
    for (const pointsRows of grouped.values()) {
      if (pointsRows.length < 2) continue;
      const first = pointsRows[0];
      const scores = pointsRows.map((r) => r.score);
      const delta = +(scores[scores.length - 1] - scores[0]).toFixed(2);
      const last10 = scores.slice(-10);
      const avg10 = +(last10.reduce((s, v) => s + v, 0) / last10.length).toFixed(2);
      allTrends.push({
        athlete_id: first.athlete_id,
        full_name: first.full_name,
        discipline_id: first.discipline_id,
        discipline_name: first.discipline_name,
        first_score: scores[0],
        last_score: scores[scores.length - 1],
        delta,
        avg_last10: avg10,
        points: pointsRows.map((r) => ({ score: r.score, session_date: r.session_date })),
        declining3: false,
      });
    }
    const sorted = [...allTrends].sort((x, y) => y.delta - x.delta);
    const topImproved = sorted.filter((t) => t.delta > 0).slice(0, 5);
    const topDeclined = [...sorted].reverse().filter((t) => t.delta < 0).slice(0, 5);

    const lowStock = db.prepare(`
      SELECT * FROM resources WHERE current_qty <= min_qty AND min_qty > 0
    `).all();

    return {
      athleteCount, sessionCount, attendanceRate,
      ammoThisMonth: ammoRow.ammo,
      topImproved, topDeclined, lowStock,
    };
  };

  // Coach athlete analytics: normalized selection attempts and linked training data.
  type AnalyticsRow = {
    participant_id: number; exam_id: number; exam_name: string; exam_date: string;
    athlete_id: number; pass_override: number | null; score_payload_json: string | null;
    score_computed_json: string | null; content_id: number; content_name: string;
    scoring_template: string; config_json: string | null; legacy_event_id: number | null;
    discipline_id: number | null; competition_name: string; full_name: string;
    gender: string | null; skill_group: AnalyticsSkillGroup | null; status: string | null; avatar_path: string | null;
  };
  type Attempt = AnalyticsRow & ReturnType<typeof normalizeSelectionAttempt>;
  const ANALYTICS_GROUPS: AnalyticsSkillGroup[] = ['group_1', 'group_2', 'group_3', 'unclassified'];
  const roundAnalytics = (value: number | null): number | null => value == null || !Number.isFinite(value) ? null : Math.round(value * 10) / 10;
  const groupOf = (value: unknown): AnalyticsSkillGroup => ANALYTICS_GROUPS.includes(value as AnalyticsSkillGroup) ? value as AnalyticsSkillGroup : 'unclassified';
  const selectionAnalyticsRows = (): AnalyticsRow[] => db.prepare(`
    SELECT sep.id AS participant_id, sep.exam_id, se.name AS exam_name, se.exam_date,
      sep.athlete_id, sep.pass_override, sep.score_payload_json, sep.score_computed_json,
      sc.id AS content_id, sc.name AS content_name, sc.scoring_template, sc.config_json,
      sc.legacy_event_id, ce.discipline_id, a.full_name, a.gender, a.skill_group,
      a.status, a.avatar_path, scomp.name AS competition_name
    FROM selection_exam_participants sep
    JOIN selection_exams se ON se.id = sep.exam_id
    JOIN selection_contents sc ON sc.id = se.content_id
    JOIN selection_competitions scomp ON scomp.id = sc.competition_id
    JOIN athletes a ON a.id = sep.athlete_id
    LEFT JOIN competition_events ce ON ce.id = sc.legacy_event_id
  `).all() as AnalyticsRow[];
  const normalizedAttempts = () => selectionAnalyticsRows().flatMap((row) => {
    const attempt = normalizeSelectionAttempt(row);
    return attempt ? [{ ...row, ...attempt }] : [];
  });
  const athleteOption = (row: Pick<AnalyticsRow, 'athlete_id' | 'full_name' | 'gender' | 'skill_group' | 'avatar_path'>) => ({
    id: row.athlete_id, full_name: row.full_name, gender: row.gender, skill_group: groupOf(row.skill_group), avatar_path: row.avatar_path,
  });
  const ANALYTICS_DEFAULTS: Record<AnalyticsSkillGroup, AlertSettingsInput> = {
    group_1: { skill_group: 'group_1', decline_streak_count: 3, below_group_median_percentage: 10, attendance_threshold_percentage: 80 },
    group_2: { skill_group: 'group_2', decline_streak_count: 3, below_group_median_percentage: 10, attendance_threshold_percentage: 80 },
    group_3: { skill_group: 'group_3', decline_streak_count: 3, below_group_median_percentage: 10, attendance_threshold_percentage: 80 },
    unclassified: { skill_group: 'unclassified', decline_streak_count: 3, below_group_median_percentage: 10, attendance_threshold_percentage: 80 },
  };
  const analyticsGroupOrder = (group: string) => ANALYTICS_GROUPS.indexOf(group as AnalyticsSkillGroup);
  const getSettings = (): AlertSettingsInput[] => {
    const rows = db.prepare(`
      SELECT skill_group, decline_streak_count, below_group_median_percentage, attendance_threshold_percentage
      FROM analytics_alert_settings
    `).all() as AlertSettingsInput[];
    const byGroup = new Map(rows.map((row) => [row.skill_group, row]));
    return ANALYTICS_GROUPS.map((group) => ({ ...ANALYTICS_DEFAULTS[group], ...(byGroup.get(group) ?? {}) }));
  };
  const settingsWithUpdatedAt = () => {
    const rows = db.prepare(`
      SELECT skill_group, decline_streak_count, below_group_median_percentage, attendance_threshold_percentage, updated_at
      FROM analytics_alert_settings
    `).all() as Array<AlertSettingsInput & { updated_at: string }>;
    const byGroup = new Map(rows.map((row) => [row.skill_group, row]));
    return ANALYTICS_GROUPS.map((group) => ({ ...ANALYTICS_DEFAULTS[group], updated_at: byGroup.get(group)?.updated_at ?? '', ...(byGroup.get(group) ?? {}) }));
  };
  const attendanceFor = (athleteId: number, disciplineId: number | null) => {
    if (disciplineId == null) return null;
    const rows = db.prepare(`SELECT sr.attendance_status FROM session_records sr JOIN sessions s ON s.id = sr.session_id WHERE sr.athlete_id = ? AND s.discipline_id = ?`).all(athleteId, disciplineId) as { attendance_status: string }[];
    const counted = rows.filter((r) => ['present', 'late', 'absent', 'excused'].includes(r.attendance_status));
    return counted.length ? counted.filter((r) => ['present', 'late'].includes(r.attendance_status)).length / counted.length * 100 : null;
  };

  h['analytics:selectionDashboard'] = () => {
    const rows = normalizedAttempts();
    const passRate = rows.length ? rows.filter((r) => r.passed).length / rows.length * 100 : null;
    const average = rows.length ? rows.reduce((sum, r) => sum + r.percentage, 0) / rows.length : null;
    return {
      scored_exam_count: new Set(rows.map((r) => r.exam_id)).size,
      scored_attempt_count: rows.length,
      pass_rate: roundAnalytics(passRate),
      average_percentage: roundAnalytics(average),
    };
  };

  h['analytics:athleteOptions'] = (athleteId: number, contentId?: number) => {
    if (!Number.isInteger(athleteId) || athleteId <= 0) throw new Error('athlete_id không hợp lệ');
    const athlete = db.prepare(`SELECT id, full_name, gender, skill_group, avatar_path, status FROM athletes WHERE id = ?`).get(athleteId) as (Pick<AnalyticsRow, 'athlete_id' | 'full_name' | 'gender' | 'skill_group' | 'avatar_path'> & { id: number; status: string | null }) | undefined;
    if (!athlete) throw new Error('Không tìm thấy VĐV');
    const rows = normalizedAttempts();
    const own = rows.filter((r) => r.athlete_id === athleteId);
    const contents = [...new Set(own.map((r) => r.content_id))].map((id) => {
      const row = own.find((r) => r.content_id === id)!;
      return { id, name: row.content_name, scoring_template: row.template, valid_attempt_count: own.filter((r) => r.content_id === id).length };
    }).sort((a, b) => a.name.localeCompare(b.name, 'vi') || a.id - b.id);
    if (contentId != null && !contents.some((c) => c.id === contentId)) throw new Error('Nội dung không thuộc VĐV');
    const selectedContent = contentId ?? contents[0]?.id;
    const peers = selectedContent == null ? [] : [...new Map(rows.filter((r) => r.content_id === selectedContent && r.athlete_id !== athleteId && r.gender === athlete.gender && groupOf(r.skill_group) === groupOf(athlete.skill_group)).map((r) => [r.athlete_id, athleteOption(r)])).values()]
      .filter((peer) => (db.prepare(`SELECT status FROM athletes WHERE id = ?`).get(peer.id) as { status: string | null } | undefined)?.status === 'active')
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'vi') || a.id - b.id);
    return { athlete: athleteOption({ athlete_id: athlete.id, full_name: athlete.full_name, gender: athlete.gender, skill_group: athlete.skill_group, avatar_path: athlete.avatar_path }), contents, compare_athletes: peers };
  };

  h['analytics:alertSettings:get'] = settingsWithUpdatedAt;
  h['analytics:alertSettings:update'] = (raw: unknown) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray((raw as { settings?: unknown }).settings)) throw new Error('Payload cấu hình không hợp lệ');
    const settings = (raw as { settings: unknown[] }).settings;
    if (settings.length !== 4 || new Set(settings.map((x) => (x as AlertSettingsInput)?.skill_group)).size !== 4 || ANALYTICS_GROUPS.some((group) => !settings.some((x) => (x as AlertSettingsInput)?.skill_group === group))) throw new Error('Cấu hình phải gồm đúng bốn nhóm duy nhất');
    const entries = settings.map((value) => {
      const input = value as AlertSettingsInput;
      const numeric = (rawValue: unknown, label: string) => {
        if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) throw new Error(`${label} không hợp lệ`);
        return rawValue;
      };
      return validateAlertSettings({
        skill_group: input.skill_group,
        decline_streak_count: numeric(input.decline_streak_count, 'Số lượt sa sút'),
        below_group_median_percentage: numeric(input.below_group_median_percentage, 'Ngưỡng phần trăm'),
        attendance_threshold_percentage: numeric(input.attendance_threshold_percentage, 'Ngưỡng phần trăm'),
      });
    });
    db.transaction(() => {
      const statement = db.prepare(`INSERT INTO analytics_alert_settings (skill_group, decline_streak_count, below_group_median_percentage, attendance_threshold_percentage, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(skill_group) DO UPDATE SET decline_streak_count = excluded.decline_streak_count, below_group_median_percentage = excluded.below_group_median_percentage, attendance_threshold_percentage = excluded.attendance_threshold_percentage, updated_at = CURRENT_TIMESTAMP`);
      entries.forEach((entry) => statement.run(entry.skill_group, entry.decline_streak_count, entry.below_group_median_percentage, entry.attendance_threshold_percentage));
    })();
    return settingsWithUpdatedAt();
  };

  h['selectionTargets:get'] = () => ({
    assignments: assignmentMap(),
    displayNames: displayNameMap(),
    hiddenIds: hiddenIdList(),
  });

  h['selectionTargets:set'] = (assignmentKey: unknown, targetId: unknown) => {
    if (!isTargetAssignmentKey(assignmentKey)) {
      throw new Error('Template không hợp lệ');
    }
    assertTargetAssignable(String(targetId));
    db.prepare(`
      INSERT INTO selection_target_assignments (template, target_id, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(template) DO UPDATE SET target_id = excluded.target_id, updated_at = CURRENT_TIMESTAMP
    `).run(assignmentKey, String(targetId));
    cachedAssignment = null;
    return h['selectionTargets:get']();
  };

  h['selectionTargets:setDisplayName'] = (targetId: unknown, nameVi: unknown) => {
    const id = String(targetId ?? '').trim();
    if (!getSimulatedTarget(id)) throw new Error('Bia không tồn tại');
    const name = String(nameVi ?? '').trim();
    if (!name) throw new Error('Tên bia không được trống');
    if (name.length > 120) throw new Error('Tên bia tối đa 120 ký tự');
    db.prepare(`
      INSERT INTO selection_target_display_names (target_id, name_vi, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(target_id) DO UPDATE SET name_vi = excluded.name_vi, updated_at = CURRENT_TIMESTAMP
    `).run(id, name);
    cachedDisplayNames = null;
    return h['selectionTargets:get']();
  };

  h['selectionTargets:clearDisplayName'] = (targetId: unknown) => {
    const id = String(targetId ?? '').trim();
    if (!getSimulatedTarget(id)) throw new Error('Bia không tồn tại');
    db.prepare(`DELETE FROM selection_target_display_names WHERE target_id = ?`).run(id);
    cachedDisplayNames = null;
    return h['selectionTargets:get']();
  };

  h['selectionTargets:setHidden'] = (targetId: unknown, hidden: unknown, force?: unknown) => {
    const id = String(targetId ?? '').trim();
    if (!getSimulatedTarget(id)) throw new Error('Bia không tồn tại');
    const wantHidden = Boolean(hidden);
    if (!wantHidden) {
      db.prepare(`DELETE FROM selection_target_visibility WHERE target_id = ?`).run(id);
      cachedHiddenIds = null;
      return h['selectionTargets:get']();
    }
    const usages = usagesOfTarget(id);
    if (usages.length && !force) {
      throw new Error(
        `Bia đang được dùng: ${usages.join('; ')}. Xác nhận để gỡ gán về bia mặc định rồi ẩn.`,
      );
    }
    db.transaction(() => {
      if (usages.length) reassignTargetUsages(id);
      db.prepare(`
        INSERT INTO selection_target_visibility (target_id, hidden, updated_at)
        VALUES (?, 1, CURRENT_TIMESTAMP)
        ON CONFLICT(target_id) DO UPDATE SET hidden = 1, updated_at = CURRENT_TIMESTAMP
      `).run(id);
    })();
    cachedHiddenIds = null;
    cachedAssignment = null;
    return h['selectionTargets:get']();
  };

  // Per-content target override (bia riêng cho từng nội dung, độc lập toàn cục).
  h['selectionContents:setTarget'] = (contentId: unknown, assignmentKey: unknown, targetId: unknown) => {
    const id = positiveId(contentId, 'content_id');
    const row = db.prepare(`SELECT config_json FROM selection_contents WHERE id = ?`).get(id) as { config_json: string } | undefined;
    if (!row) throw new Error('Không tìm thấy nội dung');
    if (!isTargetAssignmentKey(assignmentKey)) throw new Error('Template không hợp lệ');
    assertTargetAssignable(String(targetId));
    let cfg: Record<string, unknown> = {};
    try { cfg = JSON.parse(row.config_json || '{}'); } catch { /* giữ {} */ }
    const targets = typeof cfg[SIM_TARGETS_CONFIG_KEY] === 'object' && cfg[SIM_TARGETS_CONFIG_KEY]
      ? { ...(cfg[SIM_TARGETS_CONFIG_KEY] as Record<string, unknown>) }
      : {};
    targets[assignmentKey] = String(targetId);
    cfg[SIM_TARGETS_CONFIG_KEY] = targets;
    db.prepare(`UPDATE selection_contents SET config_json = ? WHERE id = ?`).run(JSON.stringify(cfg), id);
    return h['selectionContents:getWithContext'](id);
  };

  // Form display names (tab "Form điểm" — đổi tên hiển thị template).
  h['selectionForms:get'] = () => ({ displayNames: formDisplayNameMap() });

  h['selectionForms:setDisplayName'] = (template: unknown, nameVi: unknown) => {
    const tpl = String(template ?? '').trim();
    if (!TEMPLATE_IDS.includes(tpl as ScoringTemplateId)) throw new Error('Template không hợp lệ');
    const name = String(nameVi ?? '').trim();
    if (!name) throw new Error('Tên form không được trống');
    if (name.length > 120) throw new Error('Tên form tối đa 120 ký tự');
    db.prepare(`
      INSERT INTO selection_form_display_names (template, name_vi, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(template) DO UPDATE SET name_vi = excluded.name_vi, updated_at = CURRENT_TIMESTAMP
    `).run(tpl, name);
    cachedFormDisplayNames = null;
    return h['selectionForms:get']();
  };

  h['selectionForms:clearDisplayName'] = (template: unknown) => {
    const tpl = String(template ?? '').trim();
    if (!TEMPLATE_IDS.includes(tpl as ScoringTemplateId)) throw new Error('Template không hợp lệ');
    db.prepare(`DELETE FROM selection_form_display_names WHERE template = ?`).run(tpl);
    cachedFormDisplayNames = null;
    return h['selectionForms:get']();
  };

  h['analytics:athleteProfile'] = (payload: { athlete_id: number; content_id: number; compare_athlete_ids?: number[] }) => {
    const athleteId = Number(payload?.athlete_id); const contentId = Number(payload?.content_id); const compareIds = payload?.compare_athlete_ids ?? [];
    if (!Number.isInteger(athleteId) || athleteId <= 0 || !Number.isInteger(contentId) || contentId <= 0) throw new Error('ID không hợp lệ');
    if (!Array.isArray(compareIds) || compareIds.some((id) => !Number.isInteger(id) || id <= 0)) throw new Error('ID VĐV đối chiếu không hợp lệ');
    if (compareIds.length > 5) throw new Error('Tối đa 5 VĐV đối chiếu');
    if (new Set(compareIds).size !== compareIds.length || compareIds.includes(athleteId)) throw new Error('Danh sách VĐV đối chiếu không hợp lệ');
    const rows = normalizedAttempts();
    const targetRows = rows.filter((r) => r.athlete_id === athleteId && r.content_id === contentId);
    if (!targetRows.length) throw new Error('VĐV chưa có dữ liệu hợp lệ cho nội dung');
    const target = targetRows[0];
    const athlete = db.prepare(`SELECT id, full_name, gender, skill_group, avatar_path, status FROM athletes WHERE id = ?`).get(athleteId) as Pick<AnalyticsRow, 'full_name' | 'gender' | 'skill_group' | 'avatar_path'> & { id: number; status: string | null };
    const peers = compareIds.map((id) => {
      const peer = db.prepare(`SELECT id, full_name, gender, skill_group, avatar_path, status FROM athletes WHERE id = ?`).get(id) as (Pick<AnalyticsRow, 'full_name' | 'gender' | 'skill_group' | 'avatar_path'> & { id: number; status: string | null }) | undefined;
      if (!peer || String(peer.status) !== 'active' || peer.gender !== athlete.gender || groupOf(peer.skill_group) !== groupOf(athlete.skill_group) || !rows.some((r) => r.athlete_id === id && r.content_id === contentId)) throw new Error('VĐV không đủ điều kiện đối chiếu');
      return peer;
    });
    const eligibleIds = [...new Set(rows.filter((r) => r.content_id === contentId && r.status === 'active' && r.gender === athlete.gender && groupOf(r.skill_group) === groupOf(athlete.skill_group)).map((r) => r.athlete_id))];
    const averages = eligibleIds.map((id) => { const attempts = rows.filter((r) => r.content_id === contentId && r.athlete_id === id); return attempts.reduce((sum, r) => sum + r.percentage, 0) / attempts.length; });
    const groupMedian = averages.length >= 2 ? median(averages) : null;
    const settings = getSettings().find((entry) => entry.skill_group === groupOf(athlete.skill_group))!;
    const training = target.discipline_id == null ? [] : db.prepare(`SELECT s.id AS session_id, s.session_date, sr.performance_score AS score, sr.attendance_status FROM session_records sr JOIN sessions s ON s.id = sr.session_id WHERE sr.athlete_id = ? AND s.discipline_id = ? ORDER BY s.session_date ASC, s.id ASC, sr.id ASC`).all(athleteId, target.discipline_id) as { session_id: number; session_date: string; score: number | null; attendance_status: string }[];
    const trainingScores = training.filter((r) => r.score != null && Number.isFinite(Number(r.score))).map((r) => Number(r.score));
    const attendanceRate = attendanceFor(athleteId, target.discipline_id);
    const orderedSelection = [...targetRows].sort((a, b) => a.exam_date.localeCompare(b.exam_date) || a.exam_id - b.exam_id || a.participant_id - b.participant_id);
    const selectionPercentages = orderedSelection.map((r) => r.percentage);
    const alerts = buildAnalyticsAlerts({ training_scores: trainingScores, selection_percentages: selectionPercentages, average_percentage: averages[eligibleIds.indexOf(athleteId)] ?? null, group_median_percentage: groupMedian, attendance_rate: attendanceRate, settings }).map((alert) => ({
      ...alert,
      actual: roundAnalytics(alert.actual),
      threshold: roundAnalytics(alert.threshold),
    }));
    const alertCount = alerts.length;
    const comparison = (id: number): any => {
      const attempts = rows.filter((r) => r.athlete_id === id && r.content_id === contentId).sort((a, b) => a.exam_date.localeCompare(b.exam_date) || a.exam_id - b.exam_id || a.participant_id - b.participant_id);
      const average = attempts.length ? attempts.reduce((sum, r) => sum + r.percentage, 0) / attempts.length : null;
      const comparisonAthlete = id === athleteId ? athlete : peers.find((peer) => peer.id === id)!;
      const ownAttendance = attendanceFor(id, target.discipline_id);
      const ownTraining = target.discipline_id == null ? [] : db.prepare(`SELECT sr.performance_score AS score FROM session_records sr JOIN sessions s ON s.id = sr.session_id WHERE sr.athlete_id = ? AND s.discipline_id = ? ORDER BY s.session_date ASC, s.id ASC, sr.id ASC`).all(id, target.discipline_id) as { score: number | null }[];
      const ownAlerts = buildAnalyticsAlerts({ training_scores: ownTraining.flatMap((r) => r.score != null && Number.isFinite(Number(r.score)) ? [Number(r.score)] : []), selection_percentages: attempts.map((r) => r.percentage), average_percentage: average, group_median_percentage: groupMedian, attendance_rate: ownAttendance, settings });
      return { athlete_id: id, full_name: comparisonAthlete.full_name, average_percentage: roundAnalytics(average), latest_raw_score: attempts.at(-1)?.score ?? null, latest_max_score: attempts.at(-1)?.max_score ?? null, trend: attempts.length < 2 ? 'none' : attempts.at(-1)!.percentage > attempts[0].percentage ? 'up' : attempts.at(-1)!.percentage < attempts[0].percentage ? 'down' : 'flat', attendance_rate: roundAnalytics(ownAttendance), active_alert_count: ownAlerts.length };
    };
    return {
      athlete: athleteOption({ athlete_id: athlete.id, full_name: athlete.full_name, gender: athlete.gender, skill_group: athlete.skill_group, avatar_path: athlete.avatar_path }),
      content: { id: target.content_id, name: target.content_name, scoring_template: target.template, valid_attempt_count: targetRows.length, competition_name: target.competition_name, legacy_event_id: target.legacy_event_id, discipline_id: target.discipline_id },
      metrics: { average_percentage: roundAnalytics(averages[eligibleIds.indexOf(athleteId)] ?? null), latest_raw_score: orderedSelection.at(-1)?.score ?? null, latest_max_score: orderedSelection.at(-1)?.max_score ?? null, pass_rate: roundAnalytics(targetRows.filter((r) => r.passed).length / targetRows.length * 100), attendance_rate: roundAnalytics(attendanceRate), active_alert_count: alertCount },
      training_trend: training.filter((r) => r.score != null && Number.isFinite(Number(r.score))).map((r) => ({ session_id: r.session_id, session_date: r.session_date, score: Number(r.score) })),
      selection_trend: orderedSelection.map((r) => ({ participant_id: r.participant_id, exam_id: r.exam_id, exam_name: r.exam_name, exam_date: r.exam_date, score: r.score, max_score: r.max_score, percentage: roundAnalytics(r.percentage)!, passed: r.passed })),
      group_median_percentage: roundAnalytics(groupMedian), group_size: eligibleIds.length, alerts,
      comparisons: [athleteId, ...compareIds].map(comparison), training_state: target.legacy_event_id == null || target.discipline_id == null ? 'unlinked_content' : training.length ? 'linked' : 'no_training_data',
    };
  };

  // Team-scoped dashboard (Quản lý đội → tab Thống kê)
  h['analytics:teamDashboard'] = (teamId: number) => {
    const memberCount = (db.prepare(
      `SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?`,
    ).get(teamId) as { n: number }).n;

    const sessionCount = (db.prepare(
      `SELECT COUNT(*) AS n FROM sessions WHERE team_id = ?`,
    ).get(teamId) as { n: number }).n;

    const disciplineCount = (db.prepare(
      `SELECT COUNT(*) AS n FROM disciplines WHERE team_id = ?`,
    ).get(teamId) as { n: number }).n;

    const att = db.prepare(`
      SELECT
        SUM(CASE WHEN sr.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) AS present,
        COUNT(*) AS total
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.team_id = ?
    `).get(teamId) as { present: number | null; total: number };
    const attendanceRate = att.total ? +(((att.present ?? 0) / att.total) * 100).toFixed(1) : 0;

    const ammoThisMonth = (db.prepare(`
      SELECT COALESCE(SUM(sr.live_ammo), 0) AS ammo
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.team_id = ?
        AND strftime('%Y-%m', s.session_date) = strftime('%Y-%m', 'now')
    `).get(teamId) as { ammo: number }).ammo;

    const attendanceByWeek = db.prepare(`
      SELECT
        strftime('%Y-W%W', s.session_date) AS week,
        SUM(CASE WHEN sr.attendance_status = 'present' THEN 1 ELSE 0 END) AS present,
        SUM(CASE WHEN sr.attendance_status = 'absent'  THEN 1 ELSE 0 END) AS absent,
        SUM(CASE WHEN sr.attendance_status = 'late'    THEN 1 ELSE 0 END) AS late
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.team_id = ? AND s.session_date >= date('now', '-56 days')
      GROUP BY week ORDER BY week ASC
    `).all(teamId) as { week: string; present: number; absent: number; late: number }[];

    const ammoByMonth = db.prepare(`
      SELECT
        strftime('%Y-%m', s.session_date) AS month,
        COALESCE(SUM(sr.live_ammo), 0) AS live_ammo
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      WHERE s.team_id = ? AND s.session_date >= date('now', '-180 days')
      GROUP BY month ORDER BY month ASC
    `).all(teamId) as { month: string; live_ammo: number }[];

    const scoreByDiscipline = db.prepare(`
      SELECT
        d.name AS discipline_name,
        d.max_score,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        COUNT(DISTINCT sr.athlete_id) AS athlete_count
      FROM session_records sr
      JOIN sessions s ON s.id = sr.session_id
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE s.team_id = ? AND sr.performance_score IS NOT NULL
      GROUP BY d.id ORDER BY avg_score DESC
    `).all(teamId) as { discipline_name: string; max_score: number | null; avg_score: number; athlete_count: number }[];

    const sessionsByMonth = db.prepare(`
      SELECT strftime('%Y-%m', session_date) AS month, COUNT(*) AS count
      FROM sessions
      WHERE team_id = ? AND session_date >= date('now', '-180 days')
      GROUP BY month ORDER BY month ASC
    `).all(teamId) as { month: string; count: number }[];

    const memberScores = db.prepare(`
      SELECT
        a.id AS athlete_id,
        a.full_name,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        MAX(sr.performance_score) AS best_score,
        COUNT(sr.id) AS session_count,
        CASE WHEN COUNT(sr.id) > 0
          THEN ROUND(100.0 * SUM(CASE WHEN sr.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) / COUNT(sr.id), 0)
          ELSE 0
        END AS attendance_rate
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      LEFT JOIN session_records sr ON sr.athlete_id = a.id
      LEFT JOIN sessions s ON s.id = sr.session_id AND s.team_id = tm.team_id
      WHERE tm.team_id = ?
      GROUP BY a.id
      ORDER BY avg_score IS NULL, avg_score DESC, a.full_name COLLATE NOCASE ASC
    `).all(teamId) as {
      athlete_id: number; full_name: string; avg_score: number | null;
      best_score: number | null; session_count: number; attendance_rate: number;
    }[];

    const trendRows = db.prepare(`
      SELECT
        a.id AS athlete_id,
        a.full_name,
        d.id AS discipline_id,
        d.name AS discipline_name,
        sr.performance_score AS score,
        s.session_date
      FROM session_records sr
      JOIN athletes a ON a.id = sr.athlete_id
      JOIN team_members tm ON tm.athlete_id = a.id AND tm.team_id = ?
      JOIN sessions s ON s.id = sr.session_id AND s.team_id = ?
      JOIN disciplines d ON d.id = s.discipline_id
      WHERE sr.performance_score IS NOT NULL
      ORDER BY a.id ASC, d.id ASC, s.session_date ASC, s.id ASC
    `).all(teamId, teamId) as {
      athlete_id: number; full_name: string; discipline_id: number; discipline_name: string;
      score: number; session_date: string;
    }[];

    const grouped = new Map<string, typeof trendRows>();
    for (const row of trendRows) {
      const key = `${row.athlete_id}:${row.discipline_id}`;
      const bucket = grouped.get(key);
      if (bucket) bucket.push(row);
      else grouped.set(key, [row]);
    }

    const allTrends: {
      athlete_id: number; full_name: string; discipline_id: number; discipline_name: string;
      first_score: number; last_score: number; delta: number; avg_last10: number;
      points: { session_id: number; session_date: string; score: number }[];
      declining3: boolean;
    }[] = [];
    for (const pointsRows of grouped.values()) {
      if (pointsRows.length < 2) continue;
      const first = pointsRows[0];
      const scores = pointsRows.map((r) => r.score);
      const delta = +(scores[scores.length - 1] - scores[0]).toFixed(2);
      const last10 = scores.slice(-10);
      const avg10 = +(last10.reduce((s, v) => s + v, 0) / last10.length).toFixed(2);
      allTrends.push({
        athlete_id: first.athlete_id,
        full_name: first.full_name,
        discipline_id: first.discipline_id,
        discipline_name: first.discipline_name,
        first_score: scores[0],
        last_score: scores[scores.length - 1],
        delta,
        avg_last10: avg10,
        points: pointsRows.map((r) => ({ session_id: 0, session_date: r.session_date, score: r.score })),
        declining3: scores.length >= 3 && scores.slice(-3)[0] > scores.slice(-3)[1] && scores.slice(-3)[1] > scores.slice(-3)[2],
      });
    }
    const sorted = [...allTrends].sort((x, y) => y.delta - x.delta);
    const topImproved = sorted.filter((t) => t.delta > 0).slice(0, 5);
    const topDeclined = [...sorted].reverse().filter((t) => t.delta < 0).slice(0, 5);

    return {
      memberCount,
      sessionCount,
      disciplineCount,
      attendanceRate,
      ammoThisMonth,
      attendanceByWeek,
      ammoByMonth,
      scoreByDiscipline,
      sessionsByMonth,
      memberScores,
      topImproved,
      topDeclined,
    };
  };

  // ---- Teams: create with full content (members, disciplines, sessions) ----
  h['teams:createWithContent'] = (payload: {
    name: string;
    description?: string | null;
    members: { athleteId: number; role?: string }[];
    disciplines: { name: string; distance_m?: number; series_count?: number; shots_per_series?: number; max_score?: number; scoring_type?: string }[];
    sessions: { disciplineName?: string; session_date: string; title?: string; location?: string }[];
  }) => {
    return db.transaction(() => {
      const teamId = (db.prepare(`INSERT INTO teams (name, description) VALUES (?, ?)`).run(payload.name, payload.description || null).lastInsertRowid as number);
      const captainId = payload.members.find((m) => m.role === 'captain')?.athleteId ?? null;
      const insMember = db.prepare(`INSERT OR IGNORE INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)`);
      for (const m of payload.members) {
        const role = captainId != null && m.athleteId === captainId ? 'captain' : 'member';
        insMember.run(teamId, m.athleteId, role);
      }
      const insDisc = db.prepare(`INSERT INTO disciplines (team_id, name, distance_m, series_count, shots_per_series, max_score, scoring_type) VALUES (?, ?, ?, ?, ?, ?, ?)`);
      for (const d of payload.disciplines) {
        insDisc.run(teamId, d.name, d.distance_m ?? null, d.series_count ?? null, d.shots_per_series ?? null, d.max_score ?? null, d.scoring_type ?? null);
      }
      const insSess = db.prepare(`INSERT INTO sessions (team_id, discipline_id, session_date, title, location) VALUES (?, (SELECT id FROM disciplines WHERE team_id = ? AND name = ? LIMIT 1), ?, ?, ?)`);
      for (const s of payload.sessions) {
        insSess.run(teamId, teamId, s.disciplineName ?? '', s.session_date, s.title || null, s.location || null);
      }
      return { id: teamId };
    })();
  };

  // ---- Teams: enriched list with member/session counts ----
  h['teams:listDetailed'] = () => {
    return db.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.team_id = t.id) AS session_count
      FROM teams t
      ORDER BY t.id DESC
    `).all();
  };

  // ---- Team detail (single) ----
  h['teams:getDetail'] = (teamId: number) => {
    return db.prepare(`
      SELECT t.*,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS member_count,
        (SELECT COUNT(*) FROM sessions s WHERE s.team_id = t.id) AS session_count
      FROM teams t
      WHERE t.id = ?
    `).get(teamId);
  };

  // ---- Team members ----
  h['teams:members'] = (teamId: number) => {
    return db.prepare(`
      SELECT tm.*, a.full_name, a.avatar_path, a.status, a.gender
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      WHERE tm.team_id = ?
      ORDER BY CASE WHEN tm.role = 'captain' THEN 0 ELSE 1 END, a.full_name COLLATE NOCASE ASC
    `).all(teamId);
  };

  h['teams:setCaptain'] = (teamId: number, athleteId: number) => {
    const member = db.prepare(`
      SELECT id FROM team_members WHERE team_id = ? AND athlete_id = ?
    `).get(teamId, athleteId) as { id: number } | undefined;
    if (!member) return null;
    db.prepare(`UPDATE team_members SET role = 'member' WHERE team_id = ? AND role = 'captain'`)
      .run(teamId);
    db.prepare(`UPDATE team_members SET role = 'captain' WHERE team_id = ? AND athlete_id = ?`)
      .run(teamId, athleteId);
    return { teamId, athleteId };
  };

  h['teams:addMember'] = (teamId: number, athleteId: number, role?: string) => {
    const desiredRole = role === 'captain' ? 'captain' : 'member';
    const existing = db.prepare(`
      SELECT id, role FROM team_members WHERE team_id = ? AND athlete_id = ?
    `).get(teamId, athleteId) as { id: number; role: string } | undefined;

    if (desiredRole === 'captain') {
      db.prepare(`UPDATE team_members SET role = 'member' WHERE team_id = ? AND role = 'captain'`)
        .run(teamId);
    }

    if (existing) {
      db.prepare(`UPDATE team_members SET role = ? WHERE team_id = ? AND athlete_id = ?`)
        .run(desiredRole, teamId, athleteId);
      return { id: existing.id };
    }

    const info = db.prepare(`
      INSERT INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)
    `).run(teamId, athleteId, desiredRole);
    return { id: info.lastInsertRowid };
  };

  h['teams:removeMember'] = (teamId: number, athleteId: number) => {
    db.prepare(`DELETE FROM team_members WHERE team_id = ? AND athlete_id = ?`)
      .run(teamId, athleteId);
    return { teamId, athleteId };
  };

  // ---- Team sessions (direct FK sessions.team_id) ----
  h['teams:sessions'] = (teamId: number) => {
    return db.prepare(`
      SELECT s.*, d.name AS discipline_name, tp.title AS plan_title,
        sev.start_datetime, sev.end_datetime, sev.color,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = s.team_id) AS member_count,
        (SELECT COUNT(*) FROM session_records sr WHERE sr.session_id = s.id) AS record_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = s.id AND sr.attendance_status = 'present') AS present_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = s.id AND sr.attendance_status = 'late') AS late_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = s.id AND sr.attendance_status = 'absent') AS absent_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = s.id AND sr.performance_score IS NOT NULL) AS scored_count,
        (SELECT COUNT(*) FROM session_equipment se
          WHERE se.session_id = s.id AND se.line_kind = 'gun') AS equipment_gun_count
      FROM sessions s
      LEFT JOIN disciplines d ON d.id = s.discipline_id
      LEFT JOIN training_plans tp ON tp.id = s.plan_id
      LEFT JOIN schedule_events sev ON sev.session_id = s.id
      WHERE s.team_id = ?
      ORDER BY s.session_date DESC
    `).all(teamId);
  };

  // Create a session directly inside a team
  h['teams:createSession'] = (teamId: number, payload: Record<string, any>) => {
    const startTime = payload.start_time || '08:00';
    const endTime = payload.end_time || '10:00';
    const startDt = `${payload.session_date}T${startTime}`;
    const endDt = endTime && payload.session_date ? `${payload.session_date}T${endTime}` : null;
    const eventType = payload.plan_id ? 'plan_training' : 'training';
    const eventColor = eventType === 'plan_training' ? '#8b5cf6' : '#2563eb';

    const sessInfo = db.prepare(`
      INSERT INTO sessions (team_id, discipline_id, plan_id, session_date, location, title, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      teamId,
      payload.discipline_id ?? null,
      payload.plan_id ?? null,
      payload.session_date,
      payload.location ?? null,
      payload.title ?? null,
      payload.note ?? null,
    );
    const sessionId = sessInfo.lastInsertRowid;

    // Also create a schedule_event so this session appears on the calendar.
    db.prepare(`
      INSERT INTO schedule_events (team_id, event_type, title, start_datetime, end_datetime, location, plan_id, discipline_id, session_id, color, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      teamId, eventType,
      payload.title || `Buổi tập ngày ${payload.session_date}`,
      startDt, endDt,
      payload.location ?? null,
      payload.plan_id ?? null,
      payload.discipline_id ?? null,
      sessionId,
      eventColor,
      payload.note ?? null,
    );

    return db.prepare(`SELECT s.*, ? AS start_datetime, ? AS end_datetime FROM sessions s WHERE s.id = ?`)
      .get(startDt, endDt, sessionId);
  };

  // Update session + sync linked schedule event
  h['teams:updateSession'] = (sessionId: number, payload: Record<string, any>) => {
    const existing = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(sessionId) as Record<string, any> | undefined;
    if (!existing) return null;

    const cols = [
      'title', 'session_date', 'discipline_id', 'plan_id', 'location', 'note', 'score_columns_json',
    ] as const;
    const setParts: string[] = [];
    const values: any[] = [];
    for (const c of cols) {
      if (c in payload) {
        setParts.push(`${c} = ?`);
        values.push(payload[c] ?? null);
      }
    }
    if (setParts.length) {
      db.prepare(`UPDATE sessions SET ${setParts.join(', ')} WHERE id = ?`).run(...values, sessionId);
    }

    const updated = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(sessionId) as Record<string, any>;
    const ev = db.prepare(`SELECT id, start_datetime, end_datetime FROM schedule_events WHERE session_id = ?`)
      .get(sessionId) as { id: number; start_datetime: string; end_datetime: string | null } | undefined;

    let startTime = payload.start_time as string | undefined;
    let endTime = payload.end_time as string | undefined;
    if (!startTime && (ev?.start_datetime?.length ?? 0) >= 16) {
      startTime = ev!.start_datetime.slice(11, 16);
    }
    if (!endTime && (ev?.end_datetime?.length ?? 0) >= 16) {
      endTime = ev!.end_datetime!.slice(11, 16);
    }
    startTime = startTime ?? '08:00';
    endTime = endTime ?? '10:00';
    const sessionDate = updated.session_date;
    const startDt = `${sessionDate}T${startTime}`;
    const endDt = endTime ? `${sessionDate}T${endTime}` : null;
    const eventType = updated.plan_id ? 'plan_training' : 'training';
    const eventColor = eventType === 'plan_training' ? '#8b5cf6' : '#2563eb';

    const shouldSyncSchedule = ev && (
      'start_time' in payload || 'end_time' in payload || 'session_date' in payload
      || 'title' in payload || 'plan_id' in payload || 'discipline_id' in payload
      || 'location' in payload || 'note' in payload
    );

    if (shouldSyncSchedule) {
      db.prepare(`
        UPDATE schedule_events SET
          team_id = ?, event_type = ?, title = ?, start_datetime = ?, end_datetime = ?,
          location = ?, plan_id = ?, discipline_id = ?, color = ?, note = ?
        WHERE session_id = ?
      `).run(
        updated.team_id, eventType,
        updated.title || `Buổi tập ngày ${sessionDate}`,
        startDt, endDt,
        updated.location ?? null,
        updated.plan_id ?? null,
        updated.discipline_id ?? null,
        eventColor,
        updated.note ?? null,
        sessionId,
      );
    }

    return db.prepare(`
      SELECT s.*, sev.start_datetime, sev.end_datetime
      FROM sessions s
      LEFT JOIN schedule_events sev ON sev.session_id = s.id
      WHERE s.id = ?
    `).get(sessionId);
  };

  // ---- Sessions enriched list (with team name) ----
  h['sessions:listDetailed'] = (filter?: Record<string, any>) => {
    let sql = `
      SELECT s.*, d.name AS discipline_name, t.name AS team_name, tp.title AS plan_title,
        sev.start_datetime, sev.end_datetime, sev.color,
        (SELECT COUNT(*) FROM session_equipment se
          WHERE se.session_id = s.id AND se.line_kind = 'gun') AS equipment_gun_count
      FROM sessions s
      LEFT JOIN disciplines d ON d.id = s.discipline_id
      LEFT JOIN teams t ON t.id = s.team_id
      LEFT JOIN training_plans tp ON tp.id = s.plan_id
      LEFT JOIN schedule_events sev ON sev.session_id = s.id
    `;
    const where: string[] = [];
    const params: any[] = [];
    if (filter?.team_id) {
      where.push(`s.team_id = ?`);
      params.push(filter.team_id);
    }
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`;
    sql += ` ORDER BY s.session_date DESC, s.id DESC`;
    return db.prepare(sql).all(...params);
  };

  // ---- Athletes not yet in a team (for the "add member" picker) ----
  h['teams:availableAthletes'] = (teamId: number) => {
    return db.prepare(`
      SELECT a.id, a.full_name, a.avatar_path
      FROM athletes a
      WHERE a.status = 'active'
        AND a.id NOT IN (SELECT athlete_id FROM team_members WHERE team_id = ?)
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all(teamId);
  };

  // ---- Team activity log ----
  function logTeamActivity(teamId: number, action: string, detail?: string | null, meta?: Record<string, unknown>) {
    db.prepare(`
      INSERT INTO team_activity_log (team_id, action, detail, meta_json) VALUES (?, ?, ?, ?)
    `).run(teamId, action, detail ?? null, meta ? JSON.stringify(meta) : null);
  }

  const baseTeamsUpdate = h['teams:update'];
  h['teams:update'] = (id: number, payload: Record<string, any>) => {
    const before = db.prepare(`SELECT name, description, status, season_goals, coach_notes FROM teams WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    const result = baseTeamsUpdate(id, payload);
    db.prepare(`UPDATE teams SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(id);
    const changes: string[] = [];
    for (const key of ['name', 'description', 'status', 'season_goals', 'coach_notes']) {
      if (key in payload && before && String(before[key] ?? '') !== String(payload[key] ?? '')) {
        if (key === 'name') changes.push('đổi tên');
        else if (key === 'description') changes.push('cập nhật mô tả');
        else if (key === 'status') changes.push(`trạng thái → ${payload.status}`);
        else if (key === 'season_goals') changes.push('cập nhật mục tiêu mùa giải');
        else if (key === 'coach_notes') changes.push('cập nhật ghi chú HLv');
      }
    }
    if (changes.length) logTeamActivity(id, 'updated', changes.join(', '));
    return result;
  };

  const baseSetCaptain = h['teams:setCaptain'];
  h['teams:setCaptain'] = (teamId: number, athleteId: number) => {
    const athlete = db.prepare(`SELECT full_name FROM athletes WHERE id = ?`).get(athleteId) as { full_name: string } | undefined;
    const result = baseSetCaptain(teamId, athleteId);
    if (result && athlete) logTeamActivity(teamId, 'captain_changed', `Đội trưởng: ${athlete.full_name}`, { athlete_id: athleteId });
    return result;
  };

  const baseAddMember = h['teams:addMember'];
  h['teams:addMember'] = (teamId: number, athleteId: number, role?: string) => {
    const athlete = db.prepare(`SELECT full_name FROM athletes WHERE id = ?`).get(athleteId) as { full_name: string } | undefined;
    const existed = db.prepare(`SELECT id FROM team_members WHERE team_id = ? AND athlete_id = ?`).get(teamId, athleteId);
    const result = baseAddMember(teamId, athleteId, role);
    if (athlete && !existed) logTeamActivity(teamId, 'member_added', `Thêm ${athlete.full_name}`, { athlete_id: athleteId });
    return result;
  };

  const baseRemoveMember = h['teams:removeMember'];
  h['teams:removeMember'] = (teamId: number, athleteId: number) => {
    const athlete = db.prepare(`SELECT full_name FROM athletes WHERE id = ?`).get(athleteId) as { full_name: string } | undefined;
    const result = baseRemoveMember(teamId, athleteId);
    if (athlete) logTeamActivity(teamId, 'member_removed', `Gỡ ${athlete.full_name}`, { athlete_id: athleteId });
    return result;
  };

  h['teams:activityLog'] = (teamId: number) => {
    return db.prepare(`
      SELECT * FROM team_activity_log WHERE team_id = ? ORDER BY created_at DESC, id DESC LIMIT 200
    `).all(teamId);
  };

  h['teams:scheduleEvents'] = (teamId: number) => {
    return db.prepare(`
      SELECT se.*,
        d.name AS discipline_name,
        tp.title AS plan_title,
        (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = se.team_id) AS member_count,
        (SELECT COUNT(*) FROM session_records sr WHERE sr.session_id = se.session_id) AS record_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = se.session_id AND sr.performance_score IS NOT NULL) AS scored_count,
        (SELECT COUNT(*) FROM session_records sr
          WHERE sr.session_id = se.session_id
            AND sr.coach_comment IS NOT NULL AND TRIM(sr.coach_comment) != '') AS commented_count,
        (SELECT COUNT(*) FROM session_records sr
          JOIN sessions s ON s.id = sr.session_id
          WHERE s.id = se.session_id AND sr.attendance_status IN ('present', 'late')) AS present_count,
        (SELECT COUNT(*) FROM session_records sr
          JOIN sessions s ON s.id = sr.session_id
          WHERE s.id = se.session_id) AS total_attendance
      FROM schedule_events se
      LEFT JOIN disciplines d ON d.id = se.discipline_id
      LEFT JOIN training_plans tp ON tp.id = se.plan_id
      WHERE se.team_id = ?
      ORDER BY se.start_datetime ASC
    `).all(teamId);
  };

  h['teams:alerts'] = (teamId: number) => {
    const alerts: { type: string; athlete_id: number; athlete_name: string; message: string; severity: string }[] = [];

    const inactive = db.prepare(`
      SELECT tm.athlete_id, a.full_name
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      WHERE tm.team_id = ? AND a.status IS NOT NULL AND a.status != 'active'
    `).all(teamId) as { athlete_id: number; full_name: string }[];
    for (const r of inactive) {
      alerts.push({
        type: 'inactive', athlete_id: r.athlete_id, athlete_name: r.full_name,
        message: 'VĐV đang ở trạng thái nghỉ / không hoạt động', severity: 'warning',
      });
    }

    const injuries = db.prepare(`
      SELECT tm.athlete_id, a.full_name, ah.injury_status
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      JOIN athlete_health ah ON ah.athlete_id = a.id
      WHERE tm.team_id = ?
        AND ah.id = (SELECT id FROM athlete_health WHERE athlete_id = a.id ORDER BY recorded_at DESC LIMIT 1)
        AND ah.injury_status IS NOT NULL AND ah.injury_status != '' AND ah.injury_status NOT IN ('none', 'healthy', 'ok', 'bình thường')
    `).all(teamId) as { athlete_id: number; full_name: string; injury_status: string }[];
    for (const r of injuries) {
      alerts.push({
        type: 'injury', athlete_id: r.athlete_id, athlete_name: r.full_name,
        message: `Chấn thương / sức khỏe: ${r.injury_status}`, severity: 'danger',
      });
    }

    const lowAtt = db.prepare(`
      SELECT a.id AS athlete_id, a.full_name,
        CASE WHEN COUNT(sr.id) > 0
          THEN ROUND(100.0 * SUM(CASE WHEN sr.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) / COUNT(sr.id), 0)
          ELSE 100 END AS rate
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      LEFT JOIN session_records sr ON sr.athlete_id = a.id
      LEFT JOIN sessions s ON s.id = sr.session_id AND s.team_id = tm.team_id AND s.session_date >= date('now', '-30 days')
      WHERE tm.team_id = ?
      GROUP BY a.id
      HAVING rate < 70 AND COUNT(sr.id) >= 2
    `).all(teamId) as { athlete_id: number; full_name: string; rate: number }[];
    for (const r of lowAtt) {
      alerts.push({
        type: 'low_attendance', athlete_id: r.athlete_id, athlete_name: r.full_name,
        message: `Điểm danh 30 ngày qua chỉ ${r.rate}%`, severity: 'warning',
      });
    }

    const absentStreak = db.prepare(`
      WITH recent AS (
        SELECT s.id AS session_id, s.session_date,
          ROW_NUMBER() OVER (ORDER BY s.session_date DESC, s.id DESC) AS rn
        FROM sessions s WHERE s.team_id = ? ORDER BY s.session_date DESC LIMIT 3
      ),
      last_two AS (SELECT session_id FROM recent WHERE rn <= 2)
      SELECT tm.athlete_id, a.full_name, COUNT(*) AS absent_count
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      JOIN session_records sr ON sr.athlete_id = tm.athlete_id
      JOIN last_two lt ON lt.session_id = sr.session_id
      WHERE tm.team_id = ? AND sr.attendance_status = 'absent'
      GROUP BY tm.athlete_id
      HAVING absent_count >= 2
    `).all(teamId, teamId) as { athlete_id: number; full_name: string }[];
    for (const r of absentStreak) {
      alerts.push({
        type: 'absent_streak', athlete_id: r.athlete_id, athlete_name: r.full_name,
        message: 'Vắng 2 buổi tập gần nhất', severity: 'danger',
      });
    }

    return alerts;
  };

  h['teams:compareAthletes'] = (teamId: number, athleteIds: number[]) => {
    if (!athleteIds.length) return [];
    const placeholders = athleteIds.map(() => '?').join(', ');
    return db.prepare(`
      SELECT
        tm.athlete_id, a.full_name, tm.role, a.status,
        ROUND(AVG(sr.performance_score), 1) AS avg_score,
        MAX(sr.performance_score) AS best_score,
        COUNT(DISTINCT s.id) AS session_count,
        CASE WHEN COUNT(sr.id) > 0
          THEN ROUND(100.0 * SUM(CASE WHEN sr.attendance_status IN ('present', 'late') THEN 1 ELSE 0 END) / COUNT(sr.id), 0)
          ELSE 0 END AS attendance_rate,
        (SELECT MAX(s2.session_date) FROM sessions s2
          JOIN session_records sr2 ON sr2.session_id = s2.id
          WHERE s2.team_id = tm.team_id AND sr2.athlete_id = tm.athlete_id) AS last_session_date,
        (SELECT ah.injury_status FROM athlete_health ah
          WHERE ah.athlete_id = tm.athlete_id ORDER BY ah.recorded_at DESC LIMIT 1) AS injury_status,
        (SELECT d.name FROM sessions s3
          JOIN disciplines d ON d.id = s3.discipline_id
          JOIN session_records sr3 ON sr3.session_id = s3.id
          WHERE s3.team_id = tm.team_id AND sr3.athlete_id = tm.athlete_id AND sr3.performance_score IS NOT NULL
          GROUP BY d.id ORDER BY AVG(sr3.performance_score) DESC LIMIT 1) AS main_discipline
      FROM team_members tm
      JOIN athletes a ON a.id = tm.athlete_id
      LEFT JOIN session_records sr ON sr.athlete_id = tm.athlete_id
      LEFT JOIN sessions s ON s.id = sr.session_id AND s.team_id = tm.team_id
      WHERE tm.team_id = ? AND tm.athlete_id IN (${placeholders})
      GROUP BY tm.athlete_id
      ORDER BY a.full_name COLLATE NOCASE ASC
    `).all(teamId, ...athleteIds);
  };

  h['teams:reportData'] = (teamId: number) => {
    const team = h['teams:getDetail'](teamId);
    if (!team) return null;
    const members = h['teams:members'](teamId);
    const dashboard = h['analytics:teamDashboard'](teamId);
    const sessions = h['teams:sessions'](teamId);
    const alerts = h['teams:alerts'](teamId);
    return { team, members, memberStats: dashboard.memberScores, sessions, alerts };
  };

  h['teams:duplicate'] = (teamId: number, payload: { name: string; copyMembers?: boolean }) => {
    return db.transaction(() => {
      const src = db.prepare(`SELECT * FROM teams WHERE id = ?`).get(teamId) as Record<string, any> | undefined;
      if (!src) throw new Error('Không tìm thấy đội');

      const info = db.prepare(`
        INSERT INTO teams (name, description, status, season_goals, coach_notes)
        VALUES (?, ?, ?, ?, ?)
      `).run(
        payload.name,
        `Sao chép từ: ${src.name}`,
        src.status ?? 'active',
        src.season_goals ?? null,
        src.coach_notes ?? null,
      );
      const newId = info.lastInsertRowid as number;
      const discMap = new Map<number, number>();

      const discs = db.prepare(`SELECT * FROM disciplines WHERE team_id = ?`).all(teamId) as Record<string, any>[];
      const insDisc = db.prepare(`
        INSERT INTO disciplines (team_id, name, distance_m, series_count, shots_per_series, max_score, scoring_type, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const d of discs) {
        const r = insDisc.run(newId, d.name, d.distance_m, d.series_count, d.shots_per_series, d.max_score, d.scoring_type, d.is_active ?? 1);
        discMap.set(d.id, r.lastInsertRowid as number);
      }

      const forms = db.prepare(`SELECT * FROM score_forms WHERE team_id = ?`).all(teamId) as { id: number; title: string; note: string | null }[];
      const formMap = new Map<number, number>();
      const insForm = db.prepare(`INSERT INTO score_forms (team_id, title, note) VALUES (?, ?, ?)`);
      const insCol = db.prepare(`
        INSERT INTO team_score_columns (form_id, team_id, name, max_score, display_order) VALUES (?, ?, ?, ?, ?)
      `);
      for (const f of forms) {
        const r = insForm.run(newId, f.title, f.note);
        const newFormId = r.lastInsertRowid as number;
        formMap.set(f.id, newFormId);
        const cols = db.prepare(`SELECT * FROM team_score_columns WHERE form_id = ? ORDER BY display_order, id`).all(f.id) as Record<string, any>[];
        for (const c of cols) {
          insCol.run(newFormId, newId, c.name, c.max_score, c.display_order ?? 0);
        }
      }

      const plans = db.prepare(`SELECT * FROM training_plans WHERE team_id = ?`).all(teamId) as Record<string, any>[];
      const insPlan = db.prepare(`
        INSERT INTO training_plans (team_id, title, content, discipline_id, tags) VALUES (?, ?, ?, ?, ?)
      `);
      for (const p of plans) {
        const newDiscId = p.discipline_id ? discMap.get(p.discipline_id) ?? null : null;
        insPlan.run(newId, p.title, p.content, newDiscId, p.tags);
      }

      const periods = db.prepare(`SELECT * FROM plans_period WHERE team_id = ?`).all(teamId) as Record<string, any>[];
      const insPeriod = db.prepare(`
        INSERT INTO plans_period (team_id, period_type, period_start, period_end, title, content) VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const p of periods) {
        insPeriod.run(newId, p.period_type, p.period_start, p.period_end, p.title, p.content);
      }

      if (payload.copyMembers) {
        const mems = db.prepare(`SELECT athlete_id, role FROM team_members WHERE team_id = ?`).all(teamId) as { athlete_id: number; role: string }[];
        const insMem = db.prepare(`INSERT INTO team_members (team_id, athlete_id, role) VALUES (?, ?, ?)`);
        for (const m of mems) {
          insMem.run(newId, m.athlete_id, m.role === 'captain' ? 'captain' : 'member');
        }
      }

      logTeamActivity(newId, 'created', `Sao chép từ đội "${src.name}"`, { source_team_id: teamId, copy_members: !!payload.copyMembers });
      return { id: newId };
    })();
  };

  return h;
}
