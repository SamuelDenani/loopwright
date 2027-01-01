import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TrackerError } from './errors.mjs';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TASK_FILE = /^tasks\/[a-z0-9][a-z0-9-]*\.md$/;
const MAX_SLUG = 50;
const isText = (v) => typeof v === 'string' && v !== '';
const isTexts = (v) => Array.isArray(v) && v.every(isText);

/** Lower case ASCII letters, digits and single dashes: nothing in it can leave docs/rfcs. */
export function slugOf(title, fallback = 'rfc') {
  const slug = String(title).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, MAX_SLUG).replace(/-+$/, '');
  return slug || fallback;
}

export function checkSlug(slug) {
  if (typeof slug === 'string' && slug.length <= MAX_SLUG && SLUG.test(slug)) return slug;
  throw new TrackerError(`The folder name must be lower case letters, digits and single dashes, up to ${MAX_SLUG} characters. Pass a valid one with --slug.`);
}

const rfcsDir = (root) => join(root, 'docs', 'rfcs');
const pathOf = (slug) => `docs/rfcs/${slug}/index.json`;

const FIELDS = { issues: /^[\w.-]+\/[\w.-]+$/, issue: /^[1-9]\d*$/, upstream: /^[\w.-]+\/[\w.-]+#[1-9]\d*$/ };
const wrongField = (o) => Object.keys(FIELDS).find((key) => o[key] !== undefined && !(typeof o[key] === 'string' && FIELDS[key].test(o[key])));

function checked(slug, index) {
  const bad = (what) => new TrackerError(`${pathOf(slug)} is damaged (${what}). Fix it by hand or restore it from git.`);
  const entry = (t) => t && isText(t.ref) && isText(t.title) && TASK_FILE.test(t.file) && isTexts(t.blockedBy) && isTexts(t.labels);
  if (!index || !isText(index.card) || !isText(index.title)) throw bad('it needs a card and a title');
  if (index.landing !== undefined && !isText(index.landing)) throw bad('the landing piece is not text');
  const own = wrongField(index);
  if (own) throw bad(`the "${own}" of the RFC is not in its expected shape`);
  for (const t of Array.isArray(index.tasks) ? index.tasks : []) {
    const field = t && typeof t === 'object' && wrongField(t);
    if (field) throw bad(`the "${field}" of ${t.ref} is not in its expected shape`);
  }
  if (!Array.isArray(index.tasks) || !index.tasks.every(entry)) throw bad('a task entry is wrong or names a file outside tasks/');
  return index;
}

/** The index of a folder, null when the folder has none (so it is not ours). */
function readIndex(root, slug) {
  const file = join(rfcsDir(root), slug, 'index.json');
  if (!existsSync(file)) return null;
  try {
    return checked(slug, JSON.parse(readFileSync(file, 'utf8')));
  } catch (error) {
    if (error instanceof TrackerError) throw error;
    throw new TrackerError(`${pathOf(slug)} cannot be read as JSON. Fix it by hand or restore it from git.`);
  }
}

// shortcut: a symlinked folder is skipped (Dirent.isDirectory is false for it), a hard-to-reach case that is safer to ignore.
function scan(root, holds) {
  if (!existsSync(rfcsDir(root))) return null;
  for (const dirent of readdirSync(rfcsDir(root), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!dirent.isDirectory() || !SLUG.test(dirent.name)) continue;
    const index = readIndex(root, dirent.name);
    const found = index && holds(index);
    if (found) return { slug: dirent.name, index, ...found };
  }
  return null;
}

export const findByCard = (root, ref) => scan(root, (index) => index.card === ref && {});

/** Finds the task entry of a piece; `task` is null for the landing piece, which has no file of its own. */
export const findByPiece = (root, ref) =>
  scan(root, (index) => {
    const task = index.tasks.find((t) => t.ref === ref);
    return task ? { task } : index.landing === ref && { task: null };
  });

/** Looks up an issue number: a folder that records `repo` (or no repo) wins over one that records another. */
export function findByIssue(root, number, repo) {
  const holds = (fits) => (index) => {
    const hit = (ref, issues) => fits(issues ?? repo) && { ref, issues: issues ?? null };
    for (const t of index.tasks) if (t.issue === number) return hit(t.ref, t.issues ?? index.issues);
    return index.issue === number && hit(index.card, index.issues);
  };
  return scan(root, holds((issues) => issues === repo)) ?? scan(root, holds(() => true));
}

const mirrorOf = (o) => Object.fromEntries(Object.keys(FIELDS).filter((key) => o[key] !== undefined).map((key) => [key, o[key]]));

function save(root, slug, index) {
  const { card, title, landing, tasks } = index;
  const ordered = { card, title, ...mirrorOf(index), ...(landing ? { landing } : {}), tasks };
  writeFileSync(join(rfcsDir(root), slug, 'index.json'), `${JSON.stringify(ordered, null, 2)}\n`);
}

function open(root, slug) {
  const index = readIndex(root, checkSlug(slug));
  if (index) return index;
  throw new TrackerError(`There is no RFC folder docs/rfcs/${slug} in this checkout. Check out the branch that carries the RFC.`, 1);
}

/** Writes the folder of an RFC. The folder of the card wins over the title and over `slug`. */
export function writeRfc(root, { card, title, slug, original, text }) {
  const known = findByCard(root, card);
  if (known && slug !== undefined && slug !== known.slug) {
    throw new TrackerError(`${card} already has the folder docs/rfcs/${known.slug}, and --slug ${JSON.stringify(slug)} would make a second one. Leave --slug out, or move that folder by hand first.`, 1);
  }
  const name = known?.slug ?? (slug === undefined ? slugOf(title) : checkSlug(slug));
  const dir = join(rfcsDir(root), name);
  if (!known && existsSync(dir)) {
    throw new TrackerError(`docs/rfcs/${name} already belongs to something else. Pass another folder name with --slug.`, 1);
  }
  mkdirSync(dir, { recursive: true });
  save(root, name, { ...known?.index, card, title, tasks: known?.index.tasks ?? [] });
  if (!existsSync(join(dir, 'original.md'))) writeFileSync(join(dir, 'original.md'), original);
  writeFileSync(join(dir, 'rfc.md'), text);
  return { slug: name };
}

/** Adds a task file and its entry; the same ref again rewrites both instead of adding a second. */
export function addTask(root, slug, { ref, title, text, blockedBy = [], labels = [] }) {
  const index = open(root, slug);
  const known = index.tasks.find((t) => t.ref === ref);
  const number = Math.max(0, ...index.tasks.map((t) => Number(/^tasks\/(\d+)-/.exec(t.file)?.[1] ?? 0))) + 1;
  const file = known?.file ?? `tasks/${String(number).padStart(2, '0')}-${slugOf(title, 'task')}.md`;
  const entry = { ref, ...(known && mirrorOf(known)), title, file, blockedBy, labels };
  mkdirSync(join(rfcsDir(root), slug, 'tasks'), { recursive: true });
  writeFileSync(join(rfcsDir(root), slug, file), text);
  save(root, slug, { ...index, tasks: known ? index.tasks.map((t) => (t === known ? entry : t)) : [...index.tasks, entry] });
  return { file };
}

export function setLanding(root, slug, ref) {
  save(root, slug, { ...open(root, slug), landing: ref });
}

/** Merges issues, issue and upstream into the RFC (`ref` null) or into the task with that ref. */
export function setMirror(root, slug, ref, fields) {
  const bad = wrongField(fields);
  if (bad) throw new TrackerError(`The "${bad}" is not in its expected shape.`, 2);
  const index = open(root, slug);
  if (ref === null) return save(root, slug, { ...index, ...mirrorOf(fields) });
  const known = index.tasks.find((t) => t.ref === ref);
  if (!known) throw new TrackerError(`${pathOf(slug)} has no task ${ref}.`, 1);
  const { title, file, blockedBy, labels } = known;
  const entry = { ref, ...mirrorOf({ ...known, ...mirrorOf(fields) }), title, file, blockedBy, labels };
  save(root, slug, { ...index, tasks: index.tasks.map((t) => (t === known ? entry : t)) });
}

/** The text lives with the RFC, on the branch that carries it. */
export const missing = (ref) =>
  new TrackerError(`The text of ${ref} is not in this checkout. It lives on the branch that carries the RFC: check that branch out and try again.`, 1);

/** The approved text of a card or a piece. The landing piece has no text of its own, so it reads as the RFC. */
export function readText(root, ref) {
  const hit = findByCard(root, ref) ?? findByPiece(root, ref);
  const file = hit && (hit.task?.file ?? 'rfc.md');
  const path = hit && join(rfcsDir(root), hit.slug, file);
  if (path && existsSync(path)) return readFileSync(path, 'utf8');
  throw missing(ref);
}
