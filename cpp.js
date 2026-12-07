// Mini C++ interpreter for CPE102 practice (subset: while/for/if, functions, 1D arrays, string, cin/cout, cmath)
(function (root) {
'use strict';
class CErr extends Error { constructor(kind, msg, line) { super(msg); this.kind = kind; this.line = line; } }
const cerr = (m, l) => new CErr('compile', m, l);
const rerr = (m, l) => new CErr('runtime', m, l);

// ---------------- Lexer ----------------
const OPS = ['<<=', '>>=', '::', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '->',
  '+', '-', '*', '/', '%', '<', '>', '=', '!', '&', '|', '^', '~', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}'];
function lex(src) {
  const T = []; let i = 0, line = 1; const n = src.length;
  const esc = (c) => ({ n: '\n', t: '\t', '0': '\0', '\\': '\\', "'": "'", '"': '"', r: '\r', a: '\x07' }[c] ?? c);
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } if (i >= n) throw cerr('comment /* ไม่ได้ปิดด้วย */', line); i += 2; continue; }
    if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
      let j = i; while (j < n && /[0-9.]/.test(src[j])) j++;
      if (src[j] === 'e' || src[j] === 'E') { j++; if (src[j] === '+' || src[j] === '-') j++; while (j < n && /[0-9]/.test(src[j])) j++; }
      const txt = src.slice(i, j); let k = j; while (k < n && /[uUlLfF]/.test(src[k])) k++;
      if (k < n && /[A-Za-z_]/.test(src[k])) throw cerr(`ตัวเลขไม่ถูกต้อง: ${src.slice(i, k + 1)}`, line);
      const isF = /[.eE]/.test(txt) || /[fF]/.test(src.slice(j, k));
      T.push({ k: 'num', v: Number(txt), f: isF, line }); i = k; continue;
    }
    if (/[A-Za-z_]/.test(c)) { let j = i; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++; T.push({ k: 'id', v: src.slice(i, j), line }); i = j; continue; }
    if (c === "'") {
      let j = i + 1, v;
      if (src[j] === '\\') { v = esc(src[j + 1]); j += 2; } else { v = src[j]; j++; }
      if (src[j] !== "'") throw cerr("char literal ต้องปิดด้วย ' และมีตัวอักษรเดียว", line);
      T.push({ k: 'char', v: v.charCodeAt(0), line }); i = j + 1; continue;
    }
    if (c === '"') {
      let j = i + 1, s = '';
      while (j < n && src[j] !== '"') { if (src[j] === '\n') throw cerr('string ไม่ได้ปิดด้วย "', line); if (src[j] === '\\') { s += esc(src[j + 1]); j += 2; } else s += src[j++]; }
      if (j >= n) throw cerr('string ไม่ได้ปิดด้วย "', line);
      T.push({ k: 'str', v: s, line }); i = j + 1; continue;
    }
    const op = OPS.find(o => src.startsWith(o, i));
    if (!op) throw cerr(`ตัวอักษรที่ไม่รู้จัก: ${c}`, line);
    T.push({ k: 'op', v: op, line }); i += op.length;
  }
  T.push({ k: 'eof', v: '<end>', line });
  return T;
}

// ---------------- Parser ----------------
const BASE_TYPES = new Set(['int', 'long', 'short', 'double', 'float', 'bool', 'char', 'string', 'void', 'unsigned', 'signed', 'auto', 'size_t']);
function parse(T) {
  let p = 0;
  const peek = (o = 0) => T[p + o];
  const is = (v, o = 0) => { const t = T[p + o]; return (t.k === 'op' || t.k === 'id') && t.v === v; };
  const next = () => T[p++];
  const expect = (v) => { if (!is(v)) { const t = peek(); const prev = T[p - 1]; const l = (v === ';' && prev) ? prev.line : t.line; throw cerr(`expected '${v}' ${v === ';' ? 'ท้ายคำสั่ง (ลืม ; ?)' : `แต่เจอ '${t.v}'`}`, l); } return next(); };
  const isTypeStart = (o = 0) => {
    const t = T[p + o]; if (t.k !== 'id') return false;
    if (t.v === 'const' || t.v === 'static') return true;
    if (t.v === 'std' && T[p + o + 1].v === '::' && T[p + o + 2].v === 'string') return true;
    return BASE_TYPES.has(t.v);
  };
  function parseType() {
    let line = peek().line; while (is('const') || is('static')) next();
    let words = [];
    while (true) {
      if (is('std') && T[p + 1].v === '::') { next(); next(); }
      const t = peek(); if (t.k === 'id' && BASE_TYPES.has(t.v)) { words.push(t.v); next(); } else break;
    }
    if (!words.length) throw cerr(`คาดว่าจะเป็นชนิดข้อมูล แต่เจอ '${peek().v}'`, line);
    let ty;
    if (words.includes('double') || words.includes('float')) ty = 'double';
    else if (words.includes('bool')) ty = 'bool';
    else if (words.includes('char')) ty = 'char';
    else if (words.includes('string')) ty = 'string';
    else if (words.includes('void')) ty = 'void';
    else if (words.includes('auto')) ty = 'auto';
    else if (words.filter(w => w === 'long').length >= 1 || words.includes('size_t')) ty = 'll';
    else ty = 'int';
    while (is('const')) next();
    return ty;
  }
  function program() {
    const funcs = {}, globals = [];
    while (peek().k !== 'eof') {
      if (is('using')) { next(); while (!is(';')) { if (peek().k === 'eof') throw cerr("expected ';'", peek().line); next(); } next(); continue; }
      if (is(';')) { next(); continue; }
      if (!isTypeStart()) throw cerr(`ไม่เข้าใจ '${peek().v}' นอก function`, peek().line);
      const save = p; const ty = parseType();
      const nameTok = next(); if (nameTok.k !== 'id') throw cerr(`คาดว่าจะเป็นชื่อ แต่เจอ '${nameTok.v}'`, nameTok.line);
      if (is('(')) {
        next(); const params = [];
        if (!is(')')) {
          if (is('void') && T[p + 1].v === ')') next();
          else while (true) {
            const pt = parseType(); let ref = false; if (is('&')) { next(); ref = true; }
            const pn = next(); if (pn.k !== 'id') throw cerr('ชื่อ parameter ไม่ถูกต้อง', pn.line);
            let arr = false; if (is('[')) { next(); while (!is(']')) next(); next(); arr = true; }
            params.push({ t: pt, name: pn.v, ref, arr });
            if (is(',')) { next(); continue; } break;
          }
        }
        expect(')');
        if (is(';')) { next(); if (!funcs[nameTok.v]) funcs[nameTok.v] = { proto: true, ret: ty, params, line: nameTok.line }; continue; }
        const body = block();
        if (funcs[nameTok.v] && !funcs[nameTok.v].proto) throw cerr(`function '${nameTok.v}' ถูกประกาศซ้ำ`, nameTok.line);
        funcs[nameTok.v] = { ret: ty, params, body, name: nameTok.v, line: nameTok.line };
      } else { p = save; globals.push(declStmt()); }
    }
    return { funcs, globals };
  }
  function block() {
    const l = expect('{').line; const body = [];
    while (!is('}')) { if (peek().k === 'eof') throw cerr("ขาด '}' ปิด block", l); body.push(stmt()); }
    next(); return { s: 'block', body, line: l };
  }
  function declStmt(noSemi) {
    const line = peek().line; const ty = parseType(); const decls = [];
    while (true) {
      let ref = false; if (is('&')) { next(); ref = true; }
      const nt = next(); if (nt.k !== 'id') throw cerr(`ชื่อตัวแปรไม่ถูกต้อง: '${nt.v}'`, nt.line);
      if (BASE_TYPES.has(nt.v) || ['if', 'while', 'for', 'return'].includes(nt.v)) throw cerr(`ใช้ '${nt.v}' เป็นชื่อตัวแปรไม่ได้`, nt.line);
      const d = { name: nt.v, ref, line: nt.line, size: null, init: null, list: null };
      if (is('[')) { next(); d.size = is(']') ? 'auto' : expr(); expect(']'); d.isArr = true; if (is('[')) throw cerr('ข้อสอบนี้ไม่ใช้ array 2 มิติ', nt.line); }
      if (is('=')) {
        next();
        if (is('{')) { next(); d.list = []; while (!is('}')) { d.list.push(assign()); if (is(',')) next(); else break; } expect('}'); }
        else d.init = assign();
      } else if (is('{') && !d.isArr) { next(); if (!is('}')) d.init = assign(); expect('}'); }
      else if (is('(') && ty === 'string') { next(); d.init = assign(); expect(')'); }
      if (d.isArr && d.size === 'auto') { if (!d.list) throw cerr(`array '${d.name}' ต้องระบุขนาด`, nt.line); }
      decls.push(d);
      if (is(',')) { next(); continue; } break;
    }
    if (!noSemi) expect(';');
    return { s: 'decl', t: ty, decls, line };
  }
  function stmt() {
    const t = peek(); const line = t.line;
    if (is('{')) return block();
    if (is(';')) { next(); return { s: 'empty', line }; }
    if (is('if')) { next(); expect('('); const c = expr(); expect(')'); const th = stmt(); let el = null; if (is('else')) { next(); el = stmt(); } return { s: 'if', c, th, el, line }; }
    if (is('while')) { next(); expect('('); const c = expr(); expect(')'); const b = stmt(); return { s: 'while', c, b, line }; }
    if (is('do')) { next(); const b = stmt(); expect('while'); expect('('); const c = expr(); expect(')'); expect(';'); return { s: 'do', c, b, line }; }
    if (is('for')) {
      next(); expect('('); let init = null, c = null, inc = null;
      if (!is(';')) init = isTypeStart() ? declStmt(true) : { s: 'expr', e: expr(), line };
      expect(';'); if (!is(';')) c = expr(); expect(';'); if (!is(')')) inc = expr(); expect(')');
      const b = stmt(); return { s: 'for', init, c, inc, b, line };
    }
    if (is('break')) { next(); expect(';'); return { s: 'break', line }; }
    if (is('continue')) { next(); expect(';'); return { s: 'continue', line }; }
    if (is('return')) { next(); let e = null; if (!is(';')) e = expr(); expect(';'); return { s: 'return', e, line }; }
    if (is('switch')) throw cerr('ข้อสอบนี้ยังไม่ใช้ switch ให้ใช้ if-else แทน', line);
    if (isTypeStart() && !(peek(1).v === '(' && !BASE_TYPES.has(peek().v))) {
      if (!(peek().v === 'string' && peek(1).v === '::')) return declStmt();
    }
    const e = expr(); expect(';'); return { s: 'expr', e, line };
  }
  // expressions
  function expr() { let e = assign(); while (is(',')) { const l = next().line; e = { e: 'comma', a: e, b: assign(), line: l }; } return e; }
  const AOPS = ['=', '+=', '-=', '*=', '/=', '%='];
  function assign() {
    const l = cond();
    if (peek().k === 'op' && AOPS.includes(peek().v)) { const op = next(); const r = assign(); return { e: 'assign', op: op.v, l, r, line: op.line }; }
    return l;
  }
  function cond() { const c = bin(0); if (is('?')) { const l = next().line; const a = assign(); expect(':'); const b = assign(); return { e: 'cond', c, a, b, line: l }; } return c; }
  const PREC = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  function bin(lv) {
    if (lv >= PREC.length) return unary();
    let a = bin(lv + 1);
    while (peek().k === 'op' && PREC[lv].includes(peek().v)) { const op = next(); const b = bin(lv + 1); a = { e: 'bin', op: op.v, a, b, line: op.line }; }
    return a;
  }
  function unary() {
    const t = peek();
    if (t.k === 'op' && ['!', '-', '+', '++', '--', '~'].includes(t.v)) { next(); const a = unary(); return { e: 'un', op: t.v, a, line: t.line }; }
    if (is('(') && T[p + 1].k === 'id' && BASE_TYPES.has(T[p + 1].v)) { // cast
      next(); const ty = parseType(); expect(')'); const a = unary(); return { e: 'cast', t: ty, a, line: t.line };
    }
    if (is('static_cast')) { next(); expect('<'); const ty = parseType(); expect('>'); expect('('); const a = expr(); expect(')'); return postfix({ e: 'cast', t: ty, a, line: t.line }); }
    return postfix(primary());
  }
  function postfix(a) {
    while (true) {
      const t = peek();
      if (is('[')) { next(); const i = expr(); expect(']'); a = { e: 'idx', a, i, line: t.line }; }
      else if (is('(')) {
        next(); const args = []; if (!is(')')) while (true) { args.push(assign()); if (is(',')) { next(); continue; } break; }
        expect(')'); a = { e: 'call', f: a, args, line: t.line };
      }
      else if (is('.')) { next(); const m = next(); if (m.k !== 'id') throw cerr('ชื่อ member ไม่ถูกต้อง', m.line); a = { e: 'mem', a, m: m.v, line: m.line }; }
      else if (is('++') || is('--')) { next(); a = { e: 'post', op: t.v, a, line: t.line }; }
      else return a;
    }
  }
  function primary() {
    const t = next();
    if (t.k === 'num') return { e: 'lit', v: t.f ? { t: 'double', v: t.v } : { t: Math.abs(t.v) > 2147483647 ? 'll' : 'int', v: t.v }, line: t.line };
    if (t.k === 'char') return { e: 'lit', v: { t: 'char', v: t.v }, line: t.line };
    if (t.k === 'str') { let s = t.v; while (peek().k === 'str') s += next().v; return { e: 'lit', v: { t: 'string', v: s }, line: t.line }; }
    if (t.k === 'id') {
      if (t.v === 'true' || t.v === 'false') return { e: 'lit', v: { t: 'bool', v: t.v === 'true' ? 1 : 0 }, line: t.line };
      if (t.v === 'std' && is('::')) { next(); return primary(); }
      if (t.v === 'string' && is('::')) { next(); const m = next(); if (m.v === 'npos') return { e: 'lit', v: { t: 'll', v: -1 }, line: t.line }; throw cerr('ไม่รู้จัก string::' + m.v, t.line); }
      if (BASE_TYPES.has(t.v) && is('(')) { next(); const a = expr(); expect(')'); return { e: 'cast', t: t.v === 'float' ? 'double' : (t.v === 'long' ? 'll' : t.v), a, line: t.line }; }
      if (['if', 'while', 'for', 'return', 'else', 'do', 'break', 'continue'].includes(t.v)) throw cerr(`ไม่คาดว่าจะเจอ '${t.v}' ตรงนี้`, t.line);
      return { e: 'var', name: t.v, line: t.line };
    }
    if (t.k === 'op' && t.v === '(') { const e = expr(); expect(')'); return e; }
    if (t.k === 'eof') throw cerr('โค้ดจบก่อนกำหนด (ขาด } หรือ ; ?)', t.line);
    throw cerr(`ไม่คาดว่าจะเจอ '${t.v}' ตรงนี้`, t.line);
  }
  return program();
}

// ---------------- Static check (undeclared names) ----------------
const BUILTINS = new Set(['cin', 'cout', 'endl', 'getline', 'abs', 'fabs', 'sqrt', 'pow', 'floor', 'ceil', 'round', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'exp', 'log', 'log10', 'log2', 'hypot', 'fmod', 'trunc', 'max', 'min', 'swap',
  'tolower', 'toupper', 'isdigit', 'isalpha', 'isupper', 'islower', 'isspace', 'isalnum', 'M_PI', 'INT_MAX', 'INT_MIN', 'to_string', 'stoi', 'exit', 'printf', 'scanf', 'puts']);
function check(prog) {
  const funcs = prog.funcs; if (!funcs.main || funcs.main.proto) throw cerr("ไม่พบ function 'int main()'", 1);
  for (const f of Object.values(funcs)) if (f.proto && !f.body) {
    // prototype without definition: only error if called (checked below)
  }
  const scopes = [new Set()];
  const declare = (n) => scopes[scopes.length - 1].add(n);
  const known = (n) => scopes.some(s => s.has(n)) || BUILTINS.has(n) || (funcs[n]);
  function ex(e) {
    if (!e) return;
    switch (e.e) {
      case 'var': if (!known(e.name)) throw cerr(e.name.startsWith('__') || /^_+$/.test(e.name) ? `ยังมีช่องว่าง ${e.name} ที่ยังไม่ได้เติม` : `'${e.name}' was not declared in this scope (ยังไม่ได้ประกาศตัวแปร/สะกดผิด)`, e.line); break;
      case 'call': if (e.f.e === 'var' && funcs[e.f.name] && !funcs[e.f.name].body) throw cerr(`function '${e.f.name}' ประกาศแต่ยังไม่ได้เขียนตัว function`, e.line);
        if (e.f.e === 'var' && ['printf', 'scanf', 'puts'].includes(e.f.name)) throw cerr(`ข้อสอบนี้ใช้ cin/cout ไม่ใช้ ${e.f.name}`, e.line);
        ex(e.f); e.args.forEach(ex); break;
      case 'mem': ex(e.a); break;
      default: for (const k of ['a', 'b', 'c', 'i', 'l', 'r']) if (e[k] && typeof e[k] === 'object' && e[k].e) ex(e[k]);
    }
  }
  function st(s) {
    if (!s) return;
    switch (s.s) {
      case 'block': scopes.push(new Set()); s.body.forEach(st); scopes.pop(); break;
      case 'decl': for (const d of s.decls) { if (d.size && d.size !== 'auto') ex(d.size); ex(d.init); (d.list || []).forEach(ex); if (scopes[scopes.length - 1].has(d.name)) throw cerr(`ตัวแปร '${d.name}' ถูกประกาศซ้ำใน scope เดียวกัน`, d.line); declare(d.name); } break;
      case 'if': ex(s.c); scopes.push(new Set()); st(s.th); scopes.pop(); scopes.push(new Set()); st(s.el); scopes.pop(); break;
      case 'while': case 'do': ex(s.c); scopes.push(new Set()); st(s.b); scopes.pop(); break;
      case 'for': scopes.push(new Set()); st(s.init); ex(s.c); ex(s.inc); st(s.b); scopes.pop(); break;
      case 'expr': ex(s.e); break;
      case 'return': ex(s.e); break;
    }
  }
  for (const g of prog.globals) st(g);
  for (const g of prog.globals) for (const d of g.decls) scopes[0].add(d.name);
  for (const f of Object.values(funcs)) { if (!f.body) continue; scopes.push(new Set(f.params.map(q => q.name))); st(f.body); scopes.pop(); }
}

// ---------------- Runtime ----------------
const I32 = (x) => x | 0;
function fmtD(x) {
  if (Number.isNaN(x)) return 'nan'; if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  const ex = Math.floor(Math.log10(Math.abs(Number(x.toPrecision(6)))));
  if (ex < -4 || ex >= 6) { let [m, e] = x.toExponential(5).split('e'); m = m.replace(/\.?0+$/, ''); const en = Number(e); return m + 'e' + (en < 0 ? '-' : '+') + String(Math.abs(en)).padStart(2, '0'); }
  let s = x.toFixed(Math.max(0, 5 - ex)); if (s.includes('.')) s = s.replace(/\.?0+$/, ''); return s;
}
const BRK = { b: 1 }, CNT = { c: 1 };
class Ret { constructor(v) { this.v = v; } }
function conv(v, t, line) {
  if (t === 'auto') return { ...v };
  if (t === 'string') { if (v.t === 'string') return { t, v: v.v }; if (v.t === 'char') return { t, v: String.fromCharCode(v.v) }; throw rerr('กำหนดค่าที่ไม่ใช่ข้อความให้ตัวแปร string', line); }
  if (v.t === 'string') throw cerr(`ใช้ข้อความ (string) กับตัวแปรชนิด ${t} ไม่ได้`, line);
  if (t === 'double') return { t, v: Number(v.v) };
  if (t === 'bool') return { t, v: v.v ? 1 : 0 };
  if (t === 'char') { let x = Math.trunc(v.v) & 255; if (x > 127) x -= 256; return { t, v: x < 0 ? x + 256 : x }; }
  if (t === 'll') return { t, v: Math.trunc(v.v) };
  if (t === 'void') return { t, v: 0 };
  let x = Math.trunc(v.v); if (!Number.isFinite(x)) x = -2147483648; return { t: 'int', v: I32(x) };
}
const numT = (t) => t === 'int' || t === 'char' || t === 'bool' || t === 'll';
function run(src, input, opts = {}) {
  const maxSteps = opts.maxSteps || 3e7; let steps = 0; let out = ''; const OUTMAX = 200000;
  const T = lex(src); const prog = parse(T); check(prog);
  // input stream
  let ip = 0; let fail = false;
  const skipWs = () => { while (ip < input.length && /\s/.test(input[ip])) ip++; };
  const COUT = { t: 'ostream' }, CIN = { t: 'istream' }, ENDL = { t: 'endl' };
  const env = [new Map()];
  const lookup = (name, line) => { for (let i = env.length - 1; i >= 0; i--) { const v = env[i].get(name); if (v) return v; } throw rerr(`ไม่รู้จัก '${name}'`, line); };
  function tick(line) { if (++steps > maxSteps) throw new CErr('tle', 'ใช้เวลานานเกินไป (loop ไม่จบ?)', line); }
  function newVar(t, d, line) {
    if (d.isArr) {
      let size = d.size === 'auto' ? d.list.length : val(d.size).v;
      if (size < 0 || !Number.isFinite(size)) throw rerr(`ขนาด array '${d.name}' ไม่ถูกต้อง (${size})`, line);
      if (size > 2000000) throw rerr('array ใหญ่เกินไป', line);
      const data = new Array(size); const def = t === 'string' ? '' : 0;
      for (let i = 0; i < size; i++) data[i] = { t, v: def };
      if (d.list) { if (d.list.length > size) throw cerr(`ค่าเริ่มต้นมากกว่าขนาด array '${d.name}'`, line); d.list.forEach((e, i) => { data[i] = conv(val(e), t, line); }); }
      return { arr: true, t, data, name: d.name };
    }
    let v = d.init ? conv(val(d.init), t === 'auto' ? val(d.init).t : t, line) : { t: t === 'auto' ? 'int' : t, v: t === 'string' ? '' : 0 };
    if (d.list) v = d.list.length ? conv(val(d.list[0]), t, line) : { t, v: t === 'string' ? '' : 0 };
    return { cell: v };
  }
  // lvalue: returns {get, set, t}
  function lval(e) {
    if (e.e === 'var') {
      const slot = lookup(e.name, e.line);
      if (slot.arr) throw rerr(`ใช้ array '${e.name}' ทั้งก้อนแบบนี้ไม่ได้`, e.line);
      return { get: () => slot.cell, set: (v) => { slot.cell = conv(v, slot.cell.t, e.line); }, t: slot.cell.t };
    }
    if (e.e === 'idx') {
      if (e.a.e === 'var') {
        const slot = lookup(e.a.name, e.line);
        const i = val(e.i); if (i.t === 'double' || i.t === 'string') throw cerr('index ของ array ต้องเป็นจำนวนเต็ม', e.line);
        if (slot.arr) {
          const k = i.v; if (k < 0 || k >= slot.data.length) throw rerr(`index ${k} อยู่นอกขอบเขต array '${e.a.name}' (ขนาด ${slot.data.length})`, e.line);
          return { get: () => slot.data[k], set: (v) => { slot.data[k] = conv(v, slot.t, e.line); }, t: slot.t };
        }
        if (slot.cell.t === 'string') {
          const k = i.v; const s = slot.cell.v; if (k < 0 || k > s.length) throw rerr(`index ${k} อยู่นอกขอบเขตของ string (ยาว ${s.length})`, e.line);
          return { get: () => ({ t: 'char', v: k < slot.cell.v.length ? slot.cell.v.charCodeAt(k) : 0 }), set: (v) => { const c = conv(v, 'char', e.line); const s2 = slot.cell.v; if (k >= s2.length) throw rerr('เขียนเกินความยาว string', e.line); slot.cell = { t: 'string', v: s2.slice(0, k) + String.fromCharCode(c.v) + s2.slice(k + 1) }; }, t: 'char' };
        }
        throw rerr(`'${e.a.name}' ไม่ใช่ array`, e.line);
      }
      throw rerr('ใช้ [] กับนิพจน์นี้ไม่ได้', e.line);
    }
    throw cerr('ด้านซ้ายของ = ต้องเป็นตัวแปร', e.line);
  }
  function write(v, line) {
    let s;
    if (v === ENDL) s = '\n';
    else if (v.t === 'string') s = v.v; else if (v.t === 'char') s = String.fromCharCode(v.v);
    else if (v.t === 'double') s = fmtD(v.v); else if (v.t === 'bool') s = v.v ? '1' : '0';
    else if (v.t === 'ostream' || v.t === 'istream') throw cerr('ใช้ cout/cin ผิดรูปแบบ', line);
    else s = String(v.v);
    out += s; if (out.length > OUTMAX) throw rerr('แสดงผลมากเกินไป (loop ไม่จบ?)', line);
  }
  function readInto(lv, line) {
    const t = lv.t; if (fail) return;
    skipWs();
    if (t === 'string') { let j = ip; while (j < input.length && !/\s/.test(input[j])) j++; if (j === ip) { fail = true; return; } lv.set({ t: 'string', v: input.slice(ip, j) }); ip = j; return; }
    if (t === 'char') { if (ip >= input.length) { fail = true; return; } lv.set({ t: 'char', v: input.charCodeAt(ip++) }); return; }
    const m = (t === 'double' ? /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/ : /^[+-]?\d+/).exec(input.slice(ip, ip + 400));
    if (!m) { fail = true; if (t !== 'bool') lv.set({ t: 'int', v: 0 }); return; }
    ip += m[0].length; let x = Number(m[0]);
    if (t === 'int' && (x > 2147483647 || x < -2147483648)) { fail = true; x = x > 0 ? 2147483647 : -2147483648; }
    lv.set({ t: t === 'double' ? 'double' : 'll', v: x });
  }
  function arith(op, a, b, line) {
    if (a.t === 'string' || b.t === 'string') {
      const sa = a.t === 'char' ? String.fromCharCode(a.v) : a.v, sb = b.t === 'char' ? String.fromCharCode(b.v) : b.v;
      if (op === '+' && (a.t === 'string' || a.t === 'char') && (b.t === 'string' || b.t === 'char')) return { t: 'string', v: sa + sb };
      if (a.t === 'string' && b.t === 'string') {
        switch (op) { case '==': return B(sa === sb); case '!=': return B(sa !== sb); case '<': return B(sa < sb); case '>': return B(sa > sb); case '<=': return B(sa <= sb); case '>=': return B(sa >= sb); }
      }
      throw cerr(`ใช้ตัวดำเนินการ '${op}' ระหว่าง string กับตัวเลขไม่ได้${op === '==' ? ' (ถ้าเทียบตัวอักษรต้องใช้ \'a\' ไม่ใช่ "a")' : ''}`, line);
    }
    const isD = a.t === 'double' || b.t === 'double';
    const rt = isD ? 'double' : (a.t === 'll' || b.t === 'll') ? 'll' : 'int';
    const x = a.v, y = b.v;
    switch (op) {
      case '+': return fix(rt, x + y); case '-': return fix(rt, x - y);
      case '*': return rt === 'int' ? { t: 'int', v: Math.imul(x, y) } : fix(rt, x * y);
      case '/': if (!isD && y === 0) throw rerr('หารด้วยศูนย์ (division by zero)', line); return isD ? { t: 'double', v: x / y } : fix(rt, Math.trunc(x / y));
      case '%': if (isD) throw cerr("ใช้ % กับ double ไม่ได้ (ใช้ได้กับจำนวนเต็มเท่านั้น)", line); if (y === 0) throw rerr('หารเอาเศษด้วยศูนย์ (modulo by zero)', line); return fix(rt, x % y);
      case '<': return B(x < y); case '>': return B(x > y); case '<=': return B(x <= y); case '>=': return B(x >= y); case '==': return B(x === y); case '!=': return B(x !== y);
      case '&': return { t: 'int', v: x & y }; case '|': return { t: 'int', v: x | y }; case '^': return { t: 'int', v: x ^ y };
      case '<<': return { t: 'int', v: x << y }; case '>>': return { t: 'int', v: x >> y };
    }
    throw rerr('ตัวดำเนินการไม่รองรับ ' + op, line);
  }
  const B = (b) => ({ t: 'bool', v: b ? 1 : 0 });
  const fix = (t, v) => t === 'int' ? { t, v: I32(v) } : { t, v };
  function val(e) {
    switch (e.e) {
      case 'lit': return e.v;
      case 'var': {
        if (e.name === 'cout') return COUT; if (e.name === 'cin') return CIN; if (e.name === 'endl') return ENDL;
        if (e.name === 'M_PI') return { t: 'double', v: Math.PI }; if (e.name === 'INT_MAX') return { t: 'int', v: 2147483647 }; if (e.name === 'INT_MIN') return { t: 'int', v: -2147483648 };
        const slot = lookup(e.name, e.line); if (slot.arr) return { t: 'array', slot }; return slot.cell;
      }
      case 'idx': return lval(e).get();
      case 'assign': {
        const lv = lval(e.l); const r = val(e.r);
        if (e.op === '=') { lv.set(r); return lv.get(); }
        const op = e.op[0]; lv.set(arith(op, lv.get(), r, e.line)); return lv.get();
      }
      case 'cond': return truthy(val(e.c), e.line) ? val(e.a) : val(e.b);
      case 'comma': val(e.a); return val(e.b);
      case 'un': {
        if (e.op === '++' || e.op === '--') { const lv = lval(e.a); const c = lv.get(); if (c.t === 'string') throw cerr('ใช้ ++/-- กับ string ไม่ได้', e.line); lv.set({ t: c.t, v: c.v + (e.op === '++' ? 1 : -1) }); return lv.get(); }
        const a = val(e.a);
        if (e.op === '!') return B(!truthy(a, e.line));
        if (a.t === 'string') throw cerr(`ใช้ '${e.op}' กับ string ไม่ได้`, e.line);
        if (e.op === '-') return a.t === 'double' ? { t: 'double', v: -a.v } : fix(a.t === 'll' ? 'll' : 'int', -a.v);
        if (e.op === '+') return a.t === 'double' ? a : { t: a.t === 'll' ? 'll' : 'int', v: a.v };
        if (e.op === '~') return { t: 'int', v: ~a.v };
        break;
      }
      case 'post': { const lv = lval(e.a); const c = lv.get(); if (c.t === 'string') throw cerr('ใช้ ++/-- กับ string ไม่ได้', e.line); lv.set({ t: c.t, v: c.v + (e.op === '++' ? 1 : -1) }); return c; }
      case 'cast': return conv(val(e.a), e.t, e.line);
      case 'bin': {
        if (e.op === '&&') { return B(truthy(val(e.a), e.line) && truthy(val(e.b), e.line)); }
        if (e.op === '||') { return B(truthy(val(e.a), e.line) || truthy(val(e.b), e.line)); }
        if (e.op === '<<' || e.op === '>>') {
          const a = val(e.a);
          if (a === COUT) { if (e.op === '>>') throw cerr('cout ต้องใช้ << (ไม่ใช่ >>)', e.line); write(val(e.b), e.line); return COUT; }
          if (a === CIN) { if (e.op === '<<') throw cerr('cin ต้องใช้ >> (ไม่ใช่ <<)', e.line); if (e.b.e === 'var' && e.b.name === 'endl') throw cerr('ใช้ endl กับ cin ไม่ได้', e.line); readInto(lval(e.b), e.line); return CIN; }
          return arith(e.op, a, val(e.b), e.line);
        }
        const a = val(e.a), b = val(e.b);
        if (a === COUT || b === COUT || a === CIN || b === CIN) throw cerr('ใช้ cin/cout ผิดรูปแบบ', e.line);
        if (a === ENDL || b === ENDL) throw cerr('ใช้ endl ได้กับ cout << เท่านั้น', e.line);
        return arith(e.op, a, b, e.line);
      }
      case 'mem': throw cerr(`'.${e.m}' ต้องเรียกแบบ function เช่น .${e.m}()`, e.line);
      case 'call': return call(e);
    }
    throw rerr('นิพจน์ไม่รองรับ', e.line);
  }
  function truthy(v, line) { if (v === CIN) return !fail; if (v.t === 'string') throw cerr('ใช้ string เป็นเงื่อนไขไม่ได้', line); return v.v !== 0; }
  const num = (v, line) => { if (v.t === 'string') throw cerr('function นี้ต้องการตัวเลข ไม่ใช่ string', line); return v.v; };
  const D = (x) => ({ t: 'double', v: x });
  function call(e) {
    if (e.f.e === 'mem') {
      const lv = e.f.a.e === 'var' || e.f.a.e === 'idx' ? lval(e.f.a) : null; const obj = lv ? lv.get() : val(e.f.a);
      if (obj === CIN && e.f.m === 'ignore') { if (ip < input.length) { const n = e.args.length ? val(e.args[0]).v : 1; const d = e.args.length > 1 ? String.fromCharCode(val(e.args[1]).v) : null; let k = 0; while (ip < input.length && k < n) { const ch = input[ip++]; k++; if (d !== null && ch === d) break; } } return CIN; }
      if (obj === CIN && e.f.m === 'fail') return B(fail);
      if (obj.t !== 'string') throw cerr(`'.${e.f.m}()' ใช้ได้กับ string เท่านั้น`, e.line);
      const s = obj.v; const a = e.args.map(val);
      switch (e.f.m) {
        case 'size': case 'length': return { t: 'll', v: s.length };
        case 'empty': return B(s.length === 0);
        case 'substr': { const pos = a[0] ? a[0].v : 0; if (pos > s.length) throw rerr('substr: ตำแหน่งเริ่มเกินความยาว string', e.line); const len = a[1] ? a[1].v : s.length; return { t: 'string', v: s.substr(pos, len) }; }
        case 'at': { const k = a[0].v; if (k < 0 || k >= s.length) throw rerr(`at(${k}) อยู่นอกขอบเขต string`, e.line); return { t: 'char', v: s.charCodeAt(k) }; }
        case 'find': { const q = a[0].t === 'char' ? String.fromCharCode(a[0].v) : a[0].v; return { t: 'll', v: s.indexOf(q, a[1] ? a[1].v : 0) }; }
        case 'push_back': if (!lv) throw rerr('push_back ต้องใช้กับตัวแปร', e.line); lv.set({ t: 'string', v: s + String.fromCharCode(a[0].v) }); return { t: 'void', v: 0 };
        case 'pop_back': if (!lv) throw rerr('pop_back ต้องใช้กับตัวแปร', e.line); if (!s.length) throw rerr('pop_back กับ string ว่าง', e.line); lv.set({ t: 'string', v: s.slice(0, -1) }); return { t: 'void', v: 0 };
        case 'back': if (!s.length) throw rerr('back() กับ string ว่าง', e.line); return { t: 'char', v: s.charCodeAt(s.length - 1) };
        case 'front': if (!s.length) throw rerr('front() กับ string ว่าง', e.line); return { t: 'char', v: s.charCodeAt(0) };
        case 'append': if (!lv) throw rerr('append ต้องใช้กับตัวแปร', e.line); lv.set({ t: 'string', v: s + (a[0].t === 'char' ? String.fromCharCode(a[0].v) : a[0].v) }); return lv.get();
      }
      throw cerr(`string ไม่มี function '.${e.f.m}()' ในข้อสอบนี้`, e.line);
    }
    if (e.f.e !== 'var') throw cerr('เรียก function ผิดรูปแบบ', e.line);
    const name = e.f.name; tick(e.line);
    const uf = prog.funcs[name];
    if (uf && uf.body) {
      if (e.args.length !== uf.params.length) throw cerr(`function '${name}' ต้องการ ${uf.params.length} ค่า แต่ส่งมา ${e.args.length} ค่า`, e.line);
      const frame = new Map();
      uf.params.forEach((q, i) => {
        const ae = e.args[i];
        if (q.arr) { if (ae.e !== 'var') throw cerr(`parameter '${q.name}' ต้องรับ array`, e.line); const s = lookup(ae.name, e.line); if (!s.arr) throw cerr(`'${ae.name}' ไม่ใช่ array`, e.line); frame.set(q.name, s); }
        else if (q.ref) { const lv = lval(ae); frame.set(q.name, { get cell() { return lv.get(); }, set cell(v) { lv.set(v); } }); }
        else { const v = val(ae); if (v.t === 'array') throw cerr(`ส่ง array ให้ parameter '${q.name}' ที่ไม่ได้รับ array`, e.line); frame.set(q.name, { cell: conv(v, q.t, e.line) }); }
      });
      if (env.length > 3000) throw rerr('เรียก function ซ้อนกันลึกเกินไป (recursion ไม่จบ?)', e.line);
      const saved = env.splice(1); env.push(frame);
      let ret = { t: uf.ret, v: uf.ret === 'string' ? '' : 0 };
      try { exec(uf.body); } catch (x) { if (x instanceof Ret) { if (x.v) ret = uf.ret === 'void' ? ret : conv(x.v, uf.ret, e.line); } else throw x; } finally { env.splice(1); env.push(...saved); }
      return ret;
    }
    const a = e.args.map(val);
    const n0 = () => num(a[0], e.line);
    switch (name) {
      case 'getline': { if (a[0] !== CIN) throw cerr('getline ต้องใช้ getline(cin, ตัวแปร)', e.line); const lv = lval(e.args[1]); if (lv.t !== 'string') throw cerr('getline ต้องอ่านลงตัวแปร string', e.line); if (ip >= input.length) { fail = true; return CIN; } let j = input.indexOf('\n', ip); if (j < 0) j = input.length; lv.set({ t: 'string', v: input.slice(ip, j).replace(/\r$/, '') }); ip = j + 1; return CIN; }
      case 'abs': return a[0].t === 'double' ? D(Math.abs(n0())) : { t: a[0].t === 'll' ? 'll' : 'int', v: Math.abs(n0()) };
      case 'fabs': return D(Math.abs(n0())); case 'sqrt': return D(Math.sqrt(n0())); case 'pow': return D(Math.pow(n0(), num(a[1], e.line)));
      case 'floor': return D(Math.floor(n0())); case 'ceil': return D(Math.ceil(n0())); case 'round': return D(Math.sign(n0()) * Math.round(Math.abs(n0()))); case 'trunc': return D(Math.trunc(n0()));
      case 'sin': return D(Math.sin(n0())); case 'cos': return D(Math.cos(n0())); case 'tan': return D(Math.tan(n0()));
      case 'asin': return D(Math.asin(n0())); case 'acos': return D(Math.acos(n0())); case 'atan': return D(Math.atan(n0())); case 'atan2': return D(Math.atan2(n0(), num(a[1], e.line)));
      case 'exp': return D(Math.exp(n0())); case 'log': return D(Math.log(n0())); case 'log10': return D(Math.log10(n0())); case 'log2': return D(Math.log2(n0()));
      case 'hypot': return D(Math.hypot(n0(), num(a[1], e.line))); case 'fmod': return D(n0() % num(a[1], e.line));
      case 'max': case 'min': { const x = a[0], y = a[1]; if (x.t === 'string' || y.t === 'string') throw cerr(name + ' ใช้กับตัวเลข', e.line); const r = name === 'max' ? (x.v >= y.v ? x : y) : (x.v <= y.v ? x : y); return (x.t === 'double' || y.t === 'double') ? D(r.v) : r; }
      case 'swap': { const l1 = lval(e.args[0]), l2 = lval(e.args[1]); const t1 = l1.get(); l1.set(l2.get()); l2.set(t1); return { t: 'void', v: 0 }; }
      case 'tolower': { const c = n0(); return { t: 'int', v: c >= 65 && c <= 90 ? c + 32 : c }; }
      case 'toupper': { const c = n0(); return { t: 'int', v: c >= 97 && c <= 122 ? c - 32 : c }; }
      case 'isdigit': return { t: 'int', v: n0() >= 48 && n0() <= 57 ? 1 : 0 };
      case 'isalpha': { const c = n0(); return { t: 'int', v: (c >= 65 && c <= 90) || (c >= 97 && c <= 122) ? 1 : 0 }; }
      case 'isalnum': { const c = n0(); return { t: 'int', v: (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) ? 1 : 0 }; }
      case 'isupper': return { t: 'int', v: n0() >= 65 && n0() <= 90 ? 1 : 0 };
      case 'islower': return { t: 'int', v: n0() >= 97 && n0() <= 122 ? 1 : 0 };
      case 'isspace': return { t: 'int', v: [32, 9, 10, 13, 11, 12].includes(n0()) ? 1 : 0 };
      case 'to_string': return { t: 'string', v: a[0].t === 'double' ? a[0].v.toFixed(6) : String(a[0].v) };
      case 'stoi': { const m = /^\s*[+-]?\d+/.exec(a[0].v); if (!m) throw rerr('stoi: แปลงเป็นตัวเลขไม่ได้', e.line); return { t: 'int', v: Number(m[0]) }; }
      case 'exit': throw new Ret(null);
    }
    throw cerr(`ไม่รู้จัก function '${name}'`, e.line);
  }
  function exec(s) {
    switch (s.s) {
      case 'block': env.push(new Map()); try { for (const x of s.body) exec(x); } finally { env.pop(); } return;
      case 'decl': for (const d of s.decls) { if (d.ref) throw cerr('ตัวแปรอ้างอิง (&) ใช้ได้เฉพาะ parameter ในข้อสอบนี้', d.line); if (s.t === 'void') throw cerr('ประกาศตัวแปรชนิด void ไม่ได้', d.line); env[env.length - 1].set(d.name, newVar(s.t, d, d.line)); } return;
      case 'expr': val(s.e); return;
      case 'empty': return;
      case 'if': tick(s.line); if (truthy(val(s.c), s.line)) scoped(s.th); else if (s.el) scoped(s.el); return;
      case 'while': while (truthy(val(s.c), s.line)) { tick(s.line); try { scoped(s.b); } catch (x) { if (x === BRK) break; if (x === CNT) continue; throw x; } } return;
      case 'do': do { tick(s.line); try { scoped(s.b); } catch (x) { if (x === BRK) break; if (x === CNT) continue; throw x; } } while (truthy(val(s.c), s.line)); return;
      case 'for': env.push(new Map()); try { if (s.init) exec(s.init); while (!s.c || truthy(val(s.c), s.line)) { tick(s.line); try { scoped(s.b); } catch (x) { if (x === BRK) break; if (x !== CNT) throw x; } if (s.inc) val(s.inc); } } finally { env.pop(); } return;
      case 'break': throw BRK; case 'continue': throw CNT;
      case 'return': throw new Ret(s.e ? val(s.e) : null);
    }
  }
  function scoped(st) { if (st.s === 'block') return exec(st); env.push(new Map()); try { exec(st); } finally { env.pop(); } }
  for (const g of prog.globals) exec(g);
  try { const m = prog.funcs.main; env.push(new Map()); exec(m.body); }
  catch (x) { if (!(x instanceof Ret)) { if (x === BRK || x === CNT) throw cerr('break/continue อยู่นอก loop', 0); x.output = out; throw x; } }
  return out;
}
function judge(src, tests) {
  // returns {status:'AC'|'WA'|'CE'|'RE'|'TLE', msg, line, passed, total}
  const norm = (s) => s.replace(/\r/g, '').split('\n').map(l => l.replace(/[ \t]+$/, '')).join('\n').replace(/\n+$/, '');
  try { const T = lex(src); const prog = parse(T); check(prog); } catch (x) { if (x instanceof CErr) return { status: 'CE', msg: x.message, line: x.line, passed: 0, total: tests.length }; return { status: 'CE', msg: String(x), passed: 0, total: tests.length }; }
  let passed = 0, first = null;
  for (const t of tests) {
    try { const o = run(src, t.input); if (norm(o) === norm(t.expected)) passed++; else if (!first) first = { status: 'WA' }; }
    catch (x) { if (x instanceof CErr) { if (x.kind === 'compile') return { status: 'CE', msg: x.message, line: x.line, passed: 0, total: tests.length }; if (!first) first = { status: x.kind === 'tle' ? 'TLE' : 'RE', msg: x.message, line: x.line }; } else if (!first) first = { status: 'RE', msg: String(x && x.message || x) }; }
  }
  if (passed === tests.length) return { status: 'AC', passed, total: tests.length };
  return { ...first, passed, total: tests.length };
}
root.MiniCpp = { run, judge, lex, parse, check, fmtD, CErr };
if (typeof module !== 'undefined') module.exports = root.MiniCpp;
})(typeof window !== 'undefined' ? window : globalThis);
