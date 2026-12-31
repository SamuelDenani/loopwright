/**
 * `map.yml` as a document. It is committed and people edit it, so once it
 * exists it is the truth: a command reads it as it is, changes only the part
 * that its answer or its report owns, and writes it back, comments and keys
 * that nobody here knows included.
 */
import { existsSync, readFileSync } from 'node:fs';
import { Document, isMap, isSeq, parseDocument } from 'yaml';
import { writeText } from './files.mjs';
import { areaList, mapPath, readMap, sameList } from './map.mjs';

const AREA_ORDER = ['id', 'paths', 'names', 'does', 'stack', 'entry', 'rules', 'relations', 'test'];
const REPORT_FIELDS = AREA_ORDER.slice(AREA_ORDER.indexOf('does'));

const fresh = () => new Document({
  version: 1, product: '', coordinator: '', never: [], offLimits: [], replacing: [], shared: [], commands: {}, shortcuts: null, areas: [],
});

/** The document of map.yml, or a new one before there is a file. Throws, naming the file and the key, when a part is the wrong shape. */
export function openMap(root) {
  const path = mapPath(root);
  if (!existsSync(path) || readMap(root) === null) return fresh();
  const doc = parseDocument(readFileSync(path, 'utf8'));
  if (doc.errors.length > 0) throw new Error(`${path}: ${doc.errors[0].message}`);
  return doc;
}

/** A file keeps the line ending that it has, so that a PR shows no line that nobody changed. */
function withLineEnding(path, text) {
  const crlf = existsSync(path) && readFileSync(path, 'utf8').includes('\r\n');
  return crlf ? text.replace(/\n/g, '\r\n') : text;
}

export const writeMap = (root, doc) => writeText(mapPath(root), withLineEnding(mapPath(root), doc.toString({ lineWidth: 0, flowCollectionPadding: false })));

const areasOf = (doc) => {
  if (!doc.get('areas', true)?.items) doc.set('areas', doc.createNode([]));
  return doc.get('areas', true);
};
const areaNode = (doc, id) => areasOf(doc).items.find((node) => node.get('id') === id);

/** Sets a key of an area where the contract puts it, and leaves a key that nobody here knows where it was. */
function put(doc, node, key, value) {
  if (node.has(key)) return node.set(key, doc.createNode(value));
  const rank = AREA_ORDER.indexOf(key);
  const at = node.items.findIndex((pair) => AREA_ORDER.indexOf(pair.key.value) > rank);
  return node.items.splice(at === -1 ? node.items.length : at, 0, doc.createPair(key, value));
}

/** Takes a report off an area, and says so, since somebody has to map it again. */
function dropReport(node, why, notes) {
  if (node.get('does')) notes.push(`Dropped the report of ${node.get('id')}: ${why}. It has to be mapped again.`);
  for (const field of REPORT_FIELDS) node.delete(field);
}

function setAreas(doc, confirmed, { shared }) {
  const wanted = areaList(confirmed);
  const seq = areasOf(doc);
  const old = new Map(seq.items.map((node) => [node.get('id'), node]));
  const notes = [];
  const items = wanted.map(({ id, paths }) => {
    const node = old.get(id);
    if (!node) return doc.createNode({ id, paths });
    if (!sameList(node.get('paths')?.toJSON() ?? [], paths)) {
      notes.push(`Changed the paths of ${id}.`);
      dropReport(node, 'its paths changed', notes);
      node.set('paths', doc.createNode(paths));
    }
    return node;
  });
  for (const [id, node] of old) {
    if (wanted.some((area) => area.id === id)) continue;
    dropReport(node, 'the area is gone', notes);
    if (node.has('names')) notes.push(`Dropped the names of ${id}: the area is gone.`);
  }
  seq.items = items;
  // The survey adds what it finds and removes nothing: the list is also edited by hand.
  const known = doc.get('shared')?.toJSON() ?? [];
  doc.set('shared', doc.createNode([...known, ...shared.filter((file) => !known.includes(file))]));
  return notes;
}

/** The map says what the answer says: an area that the answer leaves out loses its names, and that is printed. */
function setNames(doc, { coordinator, areas }) {
  doc.set('coordinator', coordinator);
  const notes = [];
  for (const node of areasOf(doc).items) {
    const id = node.get('id');
    if (id in areas) put(doc, node, 'names', areas[id]);
    else if (node.has('names')) {
      node.delete('names');
      notes.push(`Dropped the names of ${id}: they are not in the answer.`);
    }
  }
  return notes;
}

const whole = (key) => (doc, value) => {
  doc.set(key, doc.createNode(value));
  return [];
};

const PARTS = {
  areas: setAreas,
  product: whole('product'),
  never: whole('never'),
  offLimits: whole('offLimits'),
  replacing: whole('replacing'),
  commands: whole('commands'),
  shortcuts: (doc, acts) => whole('shortcuts')(doc, Object.keys(acts).length > 0 ? { measured: false, acts } : null),
  names: setNames,
};

/** Puts the answer in the part of the map that it owns. Returns what it dropped, in words. `shared` is what the survey found. */
export const setAnswer = (doc, key, value, found = {}) => PARTS[key](doc, value, found);

/** Puts the report in its own area, and nowhere else. */
export function setReport(doc, id, fields) {
  const node = areaNode(doc, id);
  for (const field of REPORT_FIELDS) put(doc, node, field, fields[field]);
}

/**
 * Adds relations to an area and removes none, and touches only the entries that change: a comment in the
 * list, and every key of an entry that is not the evidence, stay. A relation of the same target and type
 * is the same one seen again, so its evidence (and the line seen there) is updated. Says what it did.
 */
export function addRelations(doc, id, relations) {
  const node = areaNode(doc, id);
  const list = node.get('relations', true);
  if (!isSeq(list)) {
    put(doc, node, 'relations', relations);
    return { added: relations.length, updated: [] };
  }
  if (list.items.length === 0) list.flow = false;
  const result = { added: 0, updated: [] };
  for (const one of relations) {
    const entry = list.items.find((item) => isMap(item) && item.get('to') === one.to && item.get('type') === one.type);
    if (entry === undefined) {
      list.add(doc.createNode(one));
      result.added += 1;
    } else if (entry.get('evidence') !== one.evidence) {
      result.updated.push(`${one.type} ${one.to}: ${entry.get('evidence')} -> ${one.evidence}`);
      entry.set('evidence', one.evidence);
      if (one.saw === undefined) entry.delete('saw');
      else entry.set('saw', one.saw);
    }
  }
  return result;
}
