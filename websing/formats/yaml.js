// (1.1.10) websing: copied from Cantora src/formats/yaml.js
// Small YAML 1.2 subset parser + emitter, sufficient for OpenUtau USTX files (and most hand-written YAML).
//
// Parser: block mappings / sequences (indented and "indentless"), compact "- key: v" items, flow
// collections ({a: 1}, [1, 2]) spanning lines, plain / 'single' / "double" quoted scalars with escapes
// and line folding, literal (|) and folded (>) block scalars with chomping, comments, '---' / '...',
// BOM, core-schema typing (null / bool / int / float, everything else string), tags skipped,
// simple anchors (&a) and aliases (*a).
// Emitter: mirrors YamlDotNet's style used by OpenUtau (2-space indent, indentless sequences, flow style
// for values marked with flow(), minimal quoting).

export class YamlError extends Error {
  constructor(message, line) {
    super(line != null ? `YAML error on line ${line + 1}: ${message}` : `YAML error: ${message}`);
    this.name = 'YamlError';
    this.line = line;
  }
}

const FLOW = Symbol.for('cantora.yaml.flow');

/** Mark an object / array to be emitted in flow style ({a: 1} / [1, 2]). Returns the value. */
export function flow(value) {
  if (value && typeof value === 'object') {
    Object.defineProperty(value, FLOW, { value: true, enumerable: false, configurable: true });
  }
  return value;
}

/** A string that is always emitted quoted (e.g. ustx_version: '0.6'). */
export class Quoted {
  constructor(value) {
    this.value = String(value);
  }
  toString() {
    return this.value;
  }
}
export const quoted = (s) => new Quoted(s);

// ---------------------------------------------------------------- scalar typing (core schema)

const RE_INT = /^[-+]?[0-9]+$/;
const RE_OCT = /^0o[0-7]+$/;
const RE_HEX = /^0x[0-9a-fA-F]+$/;
const RE_FLOAT = /^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/;
const RE_INF = /^[-+]?\.(inf|Inf|INF)$/;
const RE_NAN = /^\.(nan|NaN|NAN)$/;

/** Resolve a plain (unquoted) scalar using the YAML 1.2 core schema. */
export function resolvePlain(s) {
  if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
  if (s === 'true' || s === 'True' || s === 'TRUE') return true;
  if (s === 'false' || s === 'False' || s === 'FALSE') return false;
  const c = s.charCodeAt(0);
  // fast path: only strings starting with a digit, sign or dot can be numbers
  if ((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 46) {
    if (RE_INT.test(s)) return Number(s);
    if (RE_OCT.test(s)) return parseInt(s.slice(2), 8);
    if (RE_HEX.test(s)) return parseInt(s.slice(2), 16);
    if (RE_FLOAT.test(s)) return Number(s);
    if (RE_INF.test(s)) return s[0] === '-' ? -Infinity : Infinity;
    if (RE_NAN.test(s)) return NaN;
  }
  return s;
}

// ---------------------------------------------------------------- parser

const isWs = (ch) => ch === ' ' || ch === '\t';
const isDashLine = (t) => t === '-' || (t[0] === '-' && isWs(t[1]));

function indentOf(line) {
  let n = 0;
  while (n < line.length && (line[n] === ' ' || line[n] === '\t')) n++;
  return n;
}

/** Strip a trailing " # comment" from a plain-scalar line (outside quotes). */
function stripComment(s) {
  for (let j = 0; j < s.length; j++) {
    if (s[j] === '#' && (j === 0 || isWs(s[j - 1]))) return s.slice(0, j);
  }
  return s;
}

/** Index just past a quoted scalar starting at s[start] on one line, or -1. */
function scanQuotedLine(s, start) {
  const q = s[start];
  for (let j = start + 1; j < s.length; j++) {
    if (q === '"' && s[j] === '\\') {
      j++;
      continue;
    }
    if (s[j] === q) {
      if (q === "'" && s[j + 1] === "'") {
        j++;
        continue;
      }
      return j + 1;
    }
  }
  return -1;
}

/** Index of the ':' that ends a block mapping key in t, or -1 when t is not a "key: value" line. */
function findMappingColon(t) {
  if (!t) return -1;
  const c0 = t[0];
  if (c0 === '"' || c0 === "'") {
    let j = scanQuotedLine(t, 0);
    if (j < 0) return -1;
    while (isWs(t[j])) j++;
    return t[j] === ':' && (j + 1 === t.length || isWs(t[j + 1])) ? j : -1;
  }
  if (c0 === '[' || c0 === '{' || c0 === '#' || c0 === '|' || c0 === '>') return -1;
  for (let j = 0; j < t.length; j++) {
    const ch = t[j];
    if (ch === ':' && (j + 1 === t.length || isWs(t[j + 1]))) return j;
    if (ch === '#' && j > 0 && isWs(t[j - 1])) return -1;
  }
  return -1;
}

const ESCAPES = { 0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\u0085', _: '\u00a0', L: '\u2028', P: '\u2029' };

class FlowReader {
  constructor(text, parser, line) {
    this.s = text;
    this.pos = 0;
    this.p = parser;
    this.line = line;
  }

  err(msg) {
    return new YamlError(msg, this.line);
  }

  skipWs() {
    const s = this.s;
    for (;;) {
      const ch = s[this.pos];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') this.pos++;
      else if (ch === '#' && (this.pos === 0 || /\s/.test(s[this.pos - 1]))) {
        while (this.pos < s.length && s[this.pos] !== '\n') this.pos++;
      } else return;
    }
  }

  value() {
    this.skipWs();
    const s = this.s;
    let ch = s[this.pos];
    let anchor = null;
    while (ch === '!' || ch === '&') {
      const m = /^[!&][^\s,[\]{}]*/.exec(s.slice(this.pos));
      if (ch === '&') anchor = m[0].slice(1);
      this.pos += m[0].length;
      this.skipWs();
      ch = s[this.pos];
    }
    let v;
    if (ch === '[') v = this.seq();
    else if (ch === '{') v = this.map();
    else if (ch === '"') v = this.dq();
    else if (ch === "'") v = this.sq();
    else if (ch === '*') {
      const m = /^\*([^\s,[\]{}]+)/.exec(s.slice(this.pos));
      if (!m) throw this.err('invalid alias');
      this.pos += m[0].length;
      v = this.p.alias(m[1], this.line);
    } else v = resolvePlain(this.plain(false));
    if (anchor) this.p.anchors.set(anchor, v);
    return v;
  }

  seq() {
    this.pos++;
    const arr = [];
    for (;;) {
      this.skipWs();
      const ch = this.s[this.pos];
      if (ch === undefined) throw this.err('unterminated flow sequence');
      if (ch === ']') {
        this.pos++;
        return arr;
      }
      let v = this.value();
      this.skipWs();
      if (this.s[this.pos] === ':' && /[\s,\]}]|$/.test(this.s[this.pos + 1] ?? '')) {
        // single-pair mapping inside a flow sequence: [a: 1]
        this.pos++;
        this.skipWs();
        const nx = this.s[this.pos];
        const val = nx === ',' || nx === ']' ? null : this.value();
        v = { [String(v)]: val };
        this.skipWs();
      }
      arr.push(v);
      const c = this.s[this.pos];
      if (c === ',') this.pos++;
      else if (c === ']') {
        this.pos++;
        return arr;
      } else throw this.err(`expected "," or "]" in flow sequence`);
    }
  }

  map() {
    this.pos++;
    const obj = {};
    for (;;) {
      this.skipWs();
      const ch = this.s[this.pos];
      if (ch === undefined) throw this.err('unterminated flow mapping');
      if (ch === '}') {
        this.pos++;
        return obj;
      }
      if (ch === ',') {
        this.pos++;
        continue;
      }
      let key;
      if (ch === '"') key = this.dq();
      else if (ch === "'") key = this.sq();
      else key = this.plain(true);
      this.skipWs();
      let val = null;
      if (this.s[this.pos] === ':') {
        this.pos++;
        this.skipWs();
        const nx = this.s[this.pos];
        if (nx !== ',' && nx !== '}') val = this.value();
      }
      obj[String(key)] = val;
      this.skipWs();
      const c = this.s[this.pos];
      if (c === ',') this.pos++;
      else if (c === '}') {
        this.pos++;
        return obj;
      } else throw this.err(`expected "," or "}" in flow mapping`);
    }
  }

  /** Plain scalar inside flow context. key=true stops at ':' too. */
  plain(key) {
    const s = this.s;
    const start = this.pos;
    for (;;) {
      const ch = s[this.pos];
      if (ch === undefined || ch === ',' || ch === ']' || ch === '}' || ch === '\n') break;
      if (ch === ':' && (key || /[\s,\]}]/.test(s[this.pos + 1] ?? ' '))) break;
      if (ch === '#' && this.pos > start && isWs(s[this.pos - 1])) break;
      this.pos++;
    }
    return s.slice(start, this.pos).trim();
  }

  dq() {
    const s = this.s;
    this.pos++;
    let out = '';
    while (this.pos < s.length) {
      const ch = s[this.pos];
      if (ch === '"') {
        this.pos++;
        return out;
      }
      if (ch === '\\') {
        const nx = s[this.pos + 1];
        if (nx === '\n' || nx === '\r') {
          this.pos += 2;
          while (isWs(s[this.pos]) || s[this.pos] === '\r') this.pos++;
          continue;
        }
        if (nx === 'x' || nx === 'u' || nx === 'U') {
          const len = nx === 'x' ? 2 : nx === 'u' ? 4 : 8;
          const hex = s.slice(this.pos + 2, this.pos + 2 + len);
          if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== len) throw this.err('invalid escape sequence');
          out += String.fromCodePoint(parseInt(hex, 16));
          this.pos += 2 + len;
          continue;
        }
        if (nx in ESCAPES) {
          out += ESCAPES[nx];
          this.pos += 2;
          continue;
        }
        throw this.err(`unknown escape "\\${nx}"`);
      }
      if (ch === '\n') {
        out = this.fold(out);
        continue;
      }
      out += ch;
      this.pos++;
    }
    throw this.err('unterminated double-quoted string');
  }

  sq() {
    const s = this.s;
    this.pos++;
    let out = '';
    while (this.pos < s.length) {
      const ch = s[this.pos];
      if (ch === "'") {
        if (s[this.pos + 1] === "'") {
          out += "'";
          this.pos += 2;
          continue;
        }
        this.pos++;
        return out;
      }
      if (ch === '\n') {
        out = this.fold(out);
        continue;
      }
      out += ch;
      this.pos++;
    }
    throw this.err('unterminated single-quoted string');
  }

  /** Line folding inside a multi-line quoted scalar: one break -> space, n blank lines -> n newlines. */
  fold(out) {
    const s = this.s;
    out = out.replace(/[ \t]+$/, '');
    let breaks = 0;
    while (this.pos < s.length && (s[this.pos] === '\n' || isWs(s[this.pos]) || s[this.pos] === '\r')) {
      if (s[this.pos] === '\n') breaks++;
      this.pos++;
    }
    return out + (breaks > 1 ? '\n'.repeat(breaks - 1) : ' ');
  }
}

/** Index just past a complete flow collection / quoted scalar at the start of text, or -1 if incomplete. */
function flowEnd(text) {
  const c0 = text[0];
  if (c0 === '"' || c0 === "'") {
    for (let j = 1; j < text.length; j++) {
      if (c0 === '"' && text[j] === '\\') {
        j++;
        continue;
      }
      if (text[j] === c0) {
        if (c0 === "'" && text[j + 1] === "'") {
          j++;
          continue;
        }
        return j + 1;
      }
    }
    return -1;
  }
  let depth = 0;
  let last = ''; // last significant char (to decide if a quote starts a quoted scalar)
  for (let j = 0; j < text.length; j++) {
    const ch = text[j];
    if (ch === '#' && (j === 0 || /\s/.test(text[j - 1]))) {
      while (j < text.length && text[j] !== '\n') j++;
      continue;
    }
    if ((ch === '"' || ch === "'") && (last === '' || '[{,:'.includes(last))) {
      const rest = flowEnd(text.slice(j));
      if (rest < 0) return -1;
      j += rest - 1;
      last = ch;
      continue;
    }
    if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') {
      depth--;
      if (depth === 0) return j + 1;
    }
    if (!/\s/.test(ch)) last = ch;
  }
  return -1;
}

class Parser {
  constructor(text) {
    this.lines = String(text).replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
    this.n = this.lines.length;
    this.i = 0;
    this.anchors = new Map();
  }

  err(msg, line = this.i) {
    return new YamlError(msg, line);
  }

  alias(name, line) {
    if (!this.anchors.has(name)) throw this.err(`unknown alias "*${name}"`, line);
    return this.anchors.get(name);
  }

  skippable(line) {
    const t = line.trim();
    if (t === '' || t[0] === '#') return true;
    if (line[0] === '%') return true; // directive
    if (/^(---|\.\.\.)(\s|$)/.test(line) && line.slice(3).trim().replace(/^#.*/, '') === '') return true;
    return false;
  }

  skip() {
    while (this.i < this.n && this.skippable(this.lines[this.i])) this.i++;
  }

  parseDocument() {
    this.skip();
    if (this.i >= this.n) return null;
    // "--- value" on the first line
    const first = this.lines[this.i];
    if (/^---\s+\S/.test(first)) this.lines[this.i] = `    ${first.slice(4)}`;
    const ind = indentOf(this.lines[this.i]);
    const v = this.nodeHere(ind, -1);
    this.skip();
    if (this.i < this.n) throw this.err('unexpected content (check indentation)');
    return v;
  }

  /** Node starting at the current line at column ind (owner indentation parentIndent). */
  nodeHere(ind, parentIndent) {
    const t = this.lines[this.i].slice(ind);
    if (isDashLine(t)) return this.seq(ind);
    if (t[0] === '!' || t[0] === '&') return this.valueAfter(t, ind, parentIndent, true);
    if (findMappingColon(t) >= 0) return this.map(ind);
    if (t[0] === '|' || t[0] === '>') return this.blockScalar(t, parentIndent);
    return this.inline(ind, parentIndent);
  }

  /** Block node on following lines indented deeper than parentIndent, or null. */
  node(parentIndent) {
    this.skip();
    if (this.i >= this.n) return null;
    const ind = indentOf(this.lines[this.i]);
    if (ind <= parentIndent) return null;
    return this.nodeHere(ind, parentIndent);
  }

  /** Value of "key:" with nothing after the colon: nested block (indentless sequences allowed). */
  child(keyIndent) {
    this.skip();
    if (this.i >= this.n) return null;
    const line = this.lines[this.i];
    const ind = indentOf(line);
    if (ind === keyIndent && isDashLine(line.slice(ind))) return this.seq(ind);
    if (ind > keyIndent) return this.nodeHere(ind, keyIndent);
    return null;
  }

  /**
   * Value following "key:" or "- " on the current line. rest = text after the indicator (trimmed start),
   * col = its column, owner = indentation of the key / dash, inSeq = value of a sequence entry.
   */
  valueAfter(rest, col, owner, inSeq) {
    let anchor = null;
    let tag = null;
    while (rest[0] === '!' || rest[0] === '&') {
      const m = /^(\S+)[ \t]*/.exec(rest);
      if (m[1][0] === '&') anchor = m[1].slice(1);
      else tag = m[1];
      rest = rest.slice(m[0].length);
      col += m[0].length;
    }
    let v;
    if (rest === '' || rest[0] === '#') {
      this.i++;
      v = inSeq ? this.node(owner) : this.child(owner);
    } else if (rest[0] === '*') {
      const m = /^\*(\S+)/.exec(rest);
      v = this.alias(m[1], this.i);
      this.i++;
    } else if (inSeq && isDashLine(rest)) {
      this.lines[this.i] = ' '.repeat(col) + rest;
      v = this.seq(col);
    } else if (inSeq && findMappingColon(rest) >= 0) {
      this.lines[this.i] = ' '.repeat(col) + rest;
      v = this.map(col);
    } else if (rest[0] === '|' || rest[0] === '>') {
      v = this.blockScalar(rest, owner);
    } else {
      this.lines[this.i] = ' '.repeat(col) + rest;
      v = this.inline(col, owner);
    }
    if (tag === '!!str' && v !== null && typeof v !== 'object') v = String(v);
    else if (tag === '!!str' && v === null) v = '';
    if (anchor) this.anchors.set(anchor, v);
    return v;
  }

  seq(ind) {
    const arr = [];
    for (;;) {
      this.skip();
      if (this.i >= this.n) break;
      const line = this.lines[this.i];
      const li = indentOf(line);
      const t = line.slice(li);
      if (li !== ind || !isDashLine(t)) {
        if (li > ind) throw this.err('bad indentation of a sequence entry');
        break;
      }
      const after = t.slice(1);
      const pad = after.length - after.trimStart().length;
      arr.push(this.valueAfter(after.trimStart(), ind + 1 + pad, ind, true));
    }
    return arr;
  }

  map(ind) {
    const obj = {};
    for (;;) {
      this.skip();
      if (this.i >= this.n) break;
      const line = this.lines[this.i];
      const li = indentOf(line);
      const t = line.slice(li);
      if (li !== ind) {
        if (li > ind) throw this.err('bad indentation of a mapping entry');
        break;
      }
      if (isDashLine(t)) break;
      const c = findMappingColon(t);
      if (c < 0) throw this.err('expected "key: value"');
      const rawKey = t.slice(0, c).trim();
      let key = rawKey;
      if (rawKey[0] === '"' || rawKey[0] === "'") key = new FlowReader(rawKey, this, this.i).value();
      const after = t.slice(c + 1);
      const pad = after.length - after.trimStart().length;
      obj[String(key)] = this.valueAfter(after.trimStart(), li + c + 1 + pad, ind, false);
    }
    return obj;
  }

  /** Inline value at (current line, col): flow collection, quoted or plain scalar (may span lines). */
  inline(col, owner) {
    const startLine = this.i;
    const s = this.lines[this.i].slice(col);
    const c0 = s[0];
    if (c0 === '[' || c0 === '{' || c0 === '"' || c0 === "'") {
      let text = s;
      let end = flowEnd(text);
      while (end < 0) {
        this.i++;
        if (this.i >= this.n) throw this.err(c0 === '"' || c0 === "'" ? 'unterminated quoted string' : 'unterminated flow collection', startLine);
        text += `\n${this.lines[this.i]}`;
        end = flowEnd(text);
      }
      const tail = text.slice(end).trim();
      if (tail && tail[0] !== '#') throw this.err(`unexpected text after value: "${tail.slice(0, 20)}"`, this.i);
      const v = new FlowReader(text.slice(0, end), this, startLine).value();
      this.i++;
      return v;
    }
    // plain scalar, possibly continued on more-indented lines
    let out = stripComment(s).trim();
    this.i++;
    for (;;) {
      let j = this.i;
      let blanks = 0;
      while (j < this.n && this.lines[j].trim() === '') {
        j++;
        blanks++;
      }
      if (j >= this.n) break;
      const l2 = this.lines[j];
      const ind2 = indentOf(l2);
      if (ind2 <= owner) break;
      const t2 = l2.slice(ind2);
      if (t2[0] === '#') break;
      out += (blanks ? '\n'.repeat(blanks) : ' ') + stripComment(t2).trim();
      this.i = j + 1;
    }
    return resolvePlain(out);
  }

  blockScalar(header, owner) {
    const m = /^([|>])([1-9]?)([+-]?)([1-9]?)[ \t]*(#.*)?$/.exec(header.trim());
    if (!m) throw this.err('invalid block scalar header');
    const folded = m[1] === '>';
    const chomp = m[3];
    const explicit = Number(m[2] || m[4] || 0);
    this.i++;
    let contentIndent = explicit ? Math.max(0, owner) + explicit : -1;
    const out = [];
    while (this.i < this.n) {
      const line = this.lines[this.i];
      if (line.trim() === '') {
        out.push('');
        this.i++;
        continue;
      }
      const ind = indentOf(line);
      if (contentIndent < 0) {
        if (ind <= owner) break;
        contentIndent = ind;
      }
      if (ind < contentIndent) break;
      out.push(line.slice(contentIndent));
      this.i++;
    }
    let trailing = 0;
    while (out.length && out[out.length - 1].trim() === '') {
      out.pop();
      trailing++;
    }
    let body = '';
    if (!folded) body = out.join('\n');
    else {
      let empty = 0;
      let prevMore = false;
      let first = true;
      for (const line of out) {
        if (line === '') {
          empty++;
          continue;
        }
        const more = isWs(line[0]);
        if (!first) {
          if (more || prevMore) body += '\n'.repeat(empty + 1);
          else body += empty ? '\n'.repeat(empty) : ' ';
        } else if (empty) body += '\n'.repeat(empty);
        body += line;
        empty = 0;
        prevMore = more;
        first = false;
      }
    }
    if (chomp === '-') return body;
    if (chomp === '+') return out.length ? `${body}\n${'\n'.repeat(trailing)}` : '\n'.repeat(trailing);
    return out.length ? `${body}\n` : '';
  }
}

/** Parse YAML text into plain JS values. Throws YamlError with a line number on malformed input. */
export function parseYaml(text) {
  return new Parser(text).parseDocument();
}

// ---------------------------------------------------------------- emitter

const RE_NEEDS_DQ = /[\x00-\x08\x0a-\x1f\x7f\u0085\u2028\u2029\ufeff]/;

function needsQuote(s, inFlow) {
  if (s === '') return true;
  if (typeof resolvePlain(s) !== 'string') return true;
  if (/^[\s]|[\s]$/.test(s)) return true;
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(s)) return true;
  if (/^(---|\.\.\.)/.test(s)) return true;
  if (s.includes(': ') || s.includes(' #') || s.endsWith(':') || s.includes(':\t')) return true;
  if (/[\x00-\x1f\x7f]/.test(s) || RE_NEEDS_DQ.test(s)) return true;
  if (inFlow && /[,[\]{}]/.test(s)) return true;
  return false;
}

function doubleQuote(s) {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\r') out += '\\r';
    else if (c === 0) out += '\\0';
    else if (c < 0x20 || c === 0x7f) out += `\\x${c.toString(16).padStart(2, '0')}`;
    else if (c === 0x85 || c === 0x2028 || c === 0x2029 || c === 0xfeff) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return `${out}"`;
}

function fmtString(s, inFlow, force = false) {
  if (!force && !needsQuote(s, inFlow)) return s;
  if (RE_NEEDS_DQ.test(s) || /\t/.test(s)) return doubleQuote(s);
  return `'${s.replace(/'/g, "''")}'`;
}

function fmtNumber(n) {
  if (Number.isNaN(n)) return '.nan';
  if (n === Infinity) return '.inf';
  if (n === -Infinity) return '-.inf';
  if (Object.is(n, -0)) return '0';
  return String(n);
}

const isFlowMarked = (v) => !!(v && typeof v === 'object' && v[FLOW]);
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Quoted) && !(v instanceof Date);

function isBlockCollection(v) {
  if (isFlowMarked(v)) return false;
  if (Array.isArray(v)) return v.length > 0;
  if (isPlainObject(v)) return Object.keys(v).some((k) => v[k] !== undefined);
  return false;
}

function scalar(v, inFlow) {
  if (v === null || v === undefined) return 'null';
  if (v instanceof Quoted) return fmtString(v.value, inFlow, true);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return fmtNumber(v);
  if (typeof v === 'bigint') return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string') return fmtString(v, inFlow);
  if (ArrayBuffer.isView(v)) return flowText(Array.from(v));
  if (Array.isArray(v) || isPlainObject(v)) return flowText(v);
  return fmtString(String(v), inFlow);
}

function flowText(v) {
  if (Array.isArray(v)) return `[${v.map((x) => scalar(x, true)).join(', ')}]`;
  const parts = [];
  for (const [k, x] of Object.entries(v)) {
    if (x === undefined) continue;
    parts.push(`${fmtString(String(k), true)}: ${scalar(x, true)}`);
  }
  return `{${parts.join(', ')}}`;
}

/**
 * Serialize plain JS data to YAML (YamlDotNet / OpenUtau style).
 * opts.omitNull: skip null-valued mapping entries. opts.indentSequences: indent block sequences under keys.
 */
export function stringifyYaml(value, opts = {}) {
  const out = [];
  const seqIndent = opts.indentSequences ? 2 : 0;

  const emitMap = (obj, indent) => {
    const pad = ' '.repeat(indent);
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined) continue;
      if (v === null && opts.omitNull) continue;
      const pre = `${pad}${fmtString(String(k), false)}:`;
      if (isBlockCollection(v)) {
        out.push(pre);
        if (Array.isArray(v)) emitSeq(v, indent + seqIndent);
        else emitMap(v, indent + 2);
      } else out.push(`${pre} ${scalar(v, false)}`);
    }
  };

  const emitSeq = (arr, indent) => {
    const pad = ' '.repeat(indent);
    for (const v of arr) {
      if (isBlockCollection(v)) {
        const start = out.length;
        if (Array.isArray(v)) emitSeq(v, indent + 2);
        else emitMap(v, indent + 2);
        if (out.length === start) out.push(`${pad}- {}`);
        else out[start] = `${pad}- ${out[start].slice(indent + 2)}`;
      } else out.push(`${pad}- ${scalar(v === undefined ? null : v, false)}`);
    }
  };

  if (isBlockCollection(value)) {
    if (Array.isArray(value)) emitSeq(value, 0);
    else emitMap(value, 0);
  } else out.push(scalar(value, false));
  return `${out.join('\n')}\n`;
}
