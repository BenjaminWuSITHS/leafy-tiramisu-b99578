// (1.1.10) websing: copied from Cantora src/synth/diffsinger/onnx-scan.js
// Read-only scan of an ONNX model's protobuf bytes (no DOM, no dependencies): which operators and tensor
// element types the graph (and every Loop / If / Scan subgraph) uses. The model is never modified.
//
//   scanModel(bytes) -> { ops: Map<op, count>, nodes, opset, double: { casts, tensors, values, attrs }, error? }
//   needsDouble(scan) -> true when the graph computes in float64 (Cast to DOUBLE, double initializers, ...)
//
// Why: onnxruntime-web's WebGPU-EP bundles (ort.webgpu.min.mjs + the asyncify runtime, ort.jspi.min.mjs) are
// built without the float64 CPU kernels, so session creation of a model with a Cast(to=DOUBLE) node fails with
// "Could not find an implementation for Cast(13)" (measured with onnxruntime-web 1.30: the NSF sine
// generators of nsf_hifigan 2024.02, tgm_hifigan, titaniagan, meowcoder, and NamineRitsu's acoustic model).
// The plain WASM bundle and the JSEP bundle (ort.min.mjs) have them. ort.js uses this scan to place such a
// model on a build that can run it, before the session is created.
//
// Wire format (onnx.proto3): ModelProto.graph = 7; GraphProto: node = 1, initializer = 5, input = 11,
// output = 12, value_info = 13, sparse_initializer = 15; NodeProto: op_type = 4, attribute = 5;
// AttributeProto: name = 1, i = 3, t = 5, g = 6, tensors = 10, graphs = 11, type = 20; TensorProto:
// data_type = 2; ValueInfoProto.type = 2; TypeProto: tensor_type = 1, sequence_type = 4, map_type = 5,
// optional_type = 9, sparse_tensor_type = 8; TypeProto.Tensor.elem_type = 1; ModelProto.opset_import = 8
// (OperatorSetIdProto: domain = 1, version = 2).

/** TensorProto.DataType.DOUBLE */
export const ONNX_DOUBLE = 11;

/** Ops whose `dtype` / `to` attribute names an output element type. */
const TYPE_ATTRS = new Set(['to', 'dtype', 'output_dtype']);

class Reader {
  constructor(buf, start, end) {
    this.b = buf;
    this.p = start;
    this.end = end;
  }

  /** Unsigned varint as a Number (exact below 2^53; negative int64 values come out as huge numbers). */
  varint() {
    const b = this.b;
    let x = 0;
    let mul = 1;
    for (let n = 0; ; n++) {
      if (this.p >= this.end || n > 9) throw new Error('truncated varint');
      const c = b[this.p++];
      x += (c & 0x7f) * mul;
      if (!(c & 0x80)) return x;
      mul *= 128;
    }
  }

  /** Next field: { field, wire } or null at the end. */
  tag() {
    if (this.p >= this.end) return null;
    const t = this.varint();
    return { field: Math.floor(t / 8), wire: t & 7 };
  }

  /** Skip a field's value; returns [start, end) of a length-delimited value. */
  skip(wire) {
    switch (wire) {
      case 0:
        this.varint();
        return null;
      case 1:
        this.p += 8;
        return null;
      case 2: {
        const len = this.varint();
        const s = this.p;
        this.p += len;
        if (this.p > this.end) throw new Error('truncated field');
        return [s, this.p];
      }
      case 5:
        this.p += 4;
        return null;
      default:
        throw new Error(`unsupported wire type ${wire}`);
    }
  }
}

function newScan() {
  return { ops: new Map(), nodes: 0, opset: 0, graphs: 0, double: { casts: 0, tensors: 0, values: 0, attrs: 0 } };
}

/** TensorProto.data_type of a tensor message [s, e). */
function tensorType(buf, s, e) {
  const r = new Reader(buf, s, e);
  for (let t = r.tag(); t; t = r.tag()) {
    if (t.field === 2 && t.wire === 0) return r.varint();
    r.skip(t.wire);
  }
  return 0;
}

/** Element types inside a TypeProto [s, e) (tensor, sequence / map / optional of tensors). */
function typeProtoTypes(buf, s, e, out, depth = 0) {
  if (depth > 8) return;
  const r = new Reader(buf, s, e);
  for (let t = r.tag(); t; t = r.tag()) {
    const span = r.skip(t.wire);
    if (!span) continue;
    if (t.field === 1 || t.field === 8) {
      // Tensor / SparseTensor: elem_type = 1
      const q = new Reader(buf, span[0], span[1]);
      for (let u = q.tag(); u; u = q.tag()) {
        if (u.field === 1 && u.wire === 0) out.push(q.varint());
        else q.skip(u.wire);
      }
    } else if (t.field === 4 || t.field === 9) {
      // Sequence / Optional: elem_type (TypeProto) = 1
      const q = new Reader(buf, span[0], span[1]);
      for (let u = q.tag(); u; u = q.tag()) {
        const sp = q.skip(u.wire);
        if (sp && u.field === 1) typeProtoTypes(buf, sp[0], sp[1], out, depth + 1);
      }
    } else if (t.field === 5) {
      // Map: key_type = 1 (varint), value_type = 2 (TypeProto)
      const q = new Reader(buf, span[0], span[1]);
      for (let u = q.tag(); u; u = q.tag()) {
        if (u.field === 1 && u.wire === 0) out.push(q.varint());
        else {
          const sp = q.skip(u.wire);
          if (sp && u.field === 2) typeProtoTypes(buf, sp[0], sp[1], out, depth + 1);
        }
      }
    }
  }
}

/** ValueInfoProto [s, e): its element types. */
function valueInfoTypes(buf, s, e) {
  const out = [];
  const r = new Reader(buf, s, e);
  for (let t = r.tag(); t; t = r.tag()) {
    const span = r.skip(t.wire);
    if (span && t.field === 2) typeProtoTypes(buf, span[0], span[1], out);
  }
  return out;
}

function scanAttribute(buf, s, e, scan, depth) {
  const r = new Reader(buf, s, e);
  let name = '';
  let iVal = null;
  for (let t = r.tag(); t; t = r.tag()) {
    if (t.wire === 0) {
      const v = r.varint();
      if (t.field === 3) iVal = v;
      continue;
    }
    const span = r.skip(t.wire);
    if (!span) continue;
    if (t.field === 1) name = utf8(buf, span[0], span[1]);
    else if (t.field === 5 || t.field === 10) {
      if (tensorType(buf, span[0], span[1]) === ONNX_DOUBLE) scan.double.tensors++;
    } else if (t.field === 6 || t.field === 11) scanGraph(buf, span[0], span[1], scan, depth + 1);
  }
  return { name, i: iVal };
}

function scanNode(buf, s, e, scan, depth) {
  const r = new Reader(buf, s, e);
  let op = '';
  const attrs = [];
  for (let t = r.tag(); t; t = r.tag()) {
    const span = r.skip(t.wire);
    if (!span) continue;
    if (t.field === 4) op = utf8(buf, span[0], span[1]);
    else if (t.field === 5) attrs.push(scanAttribute(buf, span[0], span[1], scan, depth));
  }
  scan.nodes++;
  scan.ops.set(op, (scan.ops.get(op) || 0) + 1);
  for (const a of attrs) {
    if (a.i === ONNX_DOUBLE && TYPE_ATTRS.has(a.name)) {
      if (op === 'Cast' && a.name === 'to') scan.double.casts++;
      else scan.double.attrs++;
    }
  }
}

function scanGraph(buf, s, e, scan, depth = 0) {
  if (depth > 32) return;
  scan.graphs++;
  const r = new Reader(buf, s, e);
  for (let t = r.tag(); t; t = r.tag()) {
    const span = r.skip(t.wire);
    if (!span) continue;
    switch (t.field) {
      case 1:
        scanNode(buf, span[0], span[1], scan, depth);
        break;
      case 5:
        if (tensorType(buf, span[0], span[1]) === ONNX_DOUBLE) scan.double.tensors++;
        break;
      case 11:
      case 12:
      case 13:
        if (valueInfoTypes(buf, span[0], span[1]).includes(ONNX_DOUBLE)) scan.double.values++;
        break;
      default:
        break;
    }
  }
}

const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
function utf8(buf, s, e) {
  if (e - s > 256) return '';
  if (decoder) return decoder.decode(buf.subarray(s, e));
  let out = '';
  for (let i = s; i < e; i++) out += String.fromCharCode(buf[i]);
  return out;
}

/**
 * Scan ONNX model bytes. Never throws: a malformed or truncated model returns what was read plus `error`.
 * @param {ArrayBuffer|ArrayBufferView} bytes
 */
export function scanModel(bytes) {
  const scan = newScan();
  let buf;
  try {
    buf = bytes instanceof Uint8Array ? bytes : ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
  } catch (err) {
    scan.error = String(err?.message || err);
    return scan;
  }
  try {
    const r = new Reader(buf, 0, buf.length);
    for (let t = r.tag(); t; t = r.tag()) {
      const span = r.skip(t.wire);
      if (!span) continue;
      if (t.field === 7) scanGraph(buf, span[0], span[1], scan, 0);
      else if (t.field === 8) {
        // opset_import: the default ("" / ai.onnx) domain's version
        const q = new Reader(buf, span[0], span[1]);
        let domain = '';
        let version = 0;
        for (let u = q.tag(); u; u = q.tag()) {
          if (u.field === 2 && u.wire === 0) version = q.varint();
          else {
            const sp = q.skip(u.wire);
            if (sp && u.field === 1) domain = utf8(buf, sp[0], sp[1]);
          }
        }
        if (!domain || domain === 'ai.onnx') scan.opset = Math.max(scan.opset, version);
      }
    }
  } catch (err) {
    scan.error = String(err?.message || err);
  }
  return scan;
}

/** True when a scanned model computes in float64 anywhere (any double Cast, constant, value or dtype). */
export function needsDouble(scan) {
  if (!scan || !scan.double) return false;
  const d = scan.double;
  return d.casts + d.tensors + d.values + d.attrs > 0;
}

/** Short JSON-friendly summary of a scan (diagnostics). */
export function scanSummary(scan) {
  if (!scan) return null;
  return { nodes: scan.nodes, graphs: scan.graphs, opset: scan.opset, double: { ...scan.double }, error: scan.error || null };
}
