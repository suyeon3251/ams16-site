'use strict';
/*
 * AMS 16 사이트 서버 (토스페이먼츠 결제 연동)
 *
 * 결제 흐름
 *  1) 브라우저가 /api/orders 로 등록 정보를 보내면, 서버가 금액을 직접 계산하여 주문을 저장합니다.
 *  2) 브라우저가 토스 결제창을 띄웁니다. (클라이언트 키 사용)
 *  3) 결제 인증 후 successUrl 로 돌아오면, 브라우저가 /api/payments/confirm 을 호출합니다.
 *  4) 서버가 "저장해 둔 금액"과 비교한 뒤 토스 결제 승인 API(/v1/payments/confirm)를 호출합니다. (시크릿 키 사용)
 *  5) 승인되면 등록번호를 부여하고, SMTP 설정이 있으면 등록 완료 메일을 보냅니다.
 */
require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { sendConfirmation } = require('./mailer');

const PORT = Number(process.env.PORT) || 3000;
const CLIENT_KEY = (process.env.TOSS_CLIENT_KEY || '').trim();
const SECRET_KEY = (process.env.TOSS_SECRET_KEY || '').trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const TOSS_API = process.env.TOSS_API_BASE || 'https://api.tosspayments.com';
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data', 'db.json');
/* 등록 오픈(2026.12.1) 전에도 시험할 수 있도록 기본값은 테스트 모드입니다. 실제 일정대로 막으려면 REG_TEST_MODE=false */
const TEST_MODE = process.env.REG_TEST_MODE !== 'false';

/* 안전장치: 실제 결제(live) 키로는 시작하지 않습니다. */
if (/^live_/.test(CLIENT_KEY) || /^live_/.test(SECRET_KEY)) {
  console.error('[중단] live 키가 감지되었습니다. 이 프로젝트는 테스트 키(test_ck_ / test_sk_)로만 실행합니다.');
  process.exit(1);
}
if (!CLIENT_KEY || !SECRET_KEY || /여기에/.test(CLIENT_KEY + SECRET_KEY)) {
  console.warn('[주의] .env 에 토스 테스트 키가 설정되지 않았습니다. 결제는 동작하지 않습니다. (README 참고)');
}

/* ---------- 등록비 (AMS 16 등록안내 기준) ---------- */
const CATEGORIES = { general: '일반참가자', student: '학생', oneday: '1일 참가자', companion: '동반자' };
const PERIODS = { early: '사전등록', regular: '정규등록' };
const PERIOD_RANGE = { early: '2026년 12월 1일 ~ 2027년 5월 31일', regular: '2027년 6월 1일 이후' };
const FEE = {
  early:   { general: 800000,  student: 400000, oneday: 400000, companion: 400000 },
  regular: { general: 1000000, student: 500000, oneday: 500000, companion: 500000 }
};
const GALA = 120000;
const GALA_MAX = 5;
const OPEN_DATE = '2026-12-01';
const EARLY_DEADLINE = '2027-05-31';

function kstToday() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
function openStatus() {
  const d = kstToday();
  if (d < OPEN_DATE) return 'before';
  return d <= EARLY_DEADLINE ? 'early' : 'regular';
}
function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }

/* ---------- 저장소 (JSON 파일) ---------- */
function loadDb() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { return { orders: {} }; }
}
let db = loadDb();
if (!db.orders) db.orders = {};
function saveDb() {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
const confirming = new Set(); // 동시 승인 방지 (메모리)

function paidOrders() {
  return Object.values(db.orders).filter(function (o) { return o.status === 'PAID'; });
}
function receiptOf(o) {
  return {
    registrationNo: o.registrationNo, name: o.name, org: o.org, email: o.email, country: o.country,
    category: o.category, categoryLabel: CATEGORIES[o.category], period: o.period, periodLabel: PERIODS[o.period],
    day: o.day || null, companionOf: o.companionOf || '', galaQty: o.galaQty, amount: o.amount,
    method: o.method, approvedAt: o.approvedAt, receiptUrl: o.receiptUrl || null, mailSent: !!o.mailSent
  };
}

/* ---------- 앱 ---------- */
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/config', function (req, res) {
  res.json({
    clientKey: CLIENT_KEY, testMode: TEST_MODE, openStatus: openStatus(),
    categories: CATEGORIES, periods: PERIODS, periodRange: PERIOD_RANGE, fee: FEE, gala: GALA, galaMax: GALA_MAX,
    paidCount: paidOrders().length
  });
});

/* 1) 주문 생성: 금액은 서버가 계산합니다. */
app.post('/api/orders', function (req, res) {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const org = String(b.org || '').trim();
  const email = String(b.email || '').trim();
  const country = String(b.country || '').trim().slice(0, 60);
  if (!name || name.length > 100) return res.status(400).json({ message: '성명을 입력해 주세요.' });
  if (!org || org.length > 150) return res.status(400).json({ message: '소속을 입력해 주세요.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150) return res.status(400).json({ message: '이메일 형식을 확인해 주세요.' });
  if (typeof b.category !== 'string' || !has(CATEGORIES, b.category)) return res.status(400).json({ message: '등록 구분을 선택해 주세요.' });
  if (b.consent !== true) return res.status(400).json({ message: '개인정보 수집·이용에 동의해 주세요.' });

  /* 등록 시기: 실제 모드는 날짜로 자동 결정, 테스트 모드는 선택값을 허용합니다. */
  let period;
  if (TEST_MODE) {
    period = typeof b.period === 'string' && has(PERIODS, b.period) ? b.period : 'early';
  } else {
    const st = openStatus();
    if (st === 'before') return res.status(400).json({ message: '온라인 등록은 2026년 12월 1일부터 시작됩니다.' });
    period = st;
  }

  const galaQty = b.galaQty === undefined ? 0 : b.galaQty;
  if (!Number.isInteger(galaQty) || galaQty < 0 || galaQty > GALA_MAX) {
    return res.status(400).json({ message: '갈라디너 티켓은 0~' + GALA_MAX + '매까지 선택할 수 있습니다.' });
  }

  let day = null;
  if (b.category === 'oneday') {
    day = Number.isInteger(b.day) ? b.day : 0;
    if (day < 1 || day > 4) return res.status(400).json({ message: '참석일(Day 1~4)을 선택해 주세요.' });
  }
  const companionOf = b.category === 'companion' ? String(b.companionOf || '').trim().slice(0, 100) : '';

  const amount = FEE[period][b.category] + GALA * galaQty;
  const orderId = 'AMS16-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(4).toString('hex');
  db.orders[orderId] = {
    orderId: orderId, status: 'PENDING', name: name, org: org, email: email, country: country,
    category: b.category, period: period, day: day, companionOf: companionOf, galaQty: galaQty, amount: amount,
    customerKey: crypto.randomUUID(), idempotencyKey: crypto.randomUUID(), createdAt: new Date().toISOString()
  };
  saveDb();
  const o = db.orders[orderId];
  res.json({
    orderId: orderId, amount: amount, customerKey: o.customerKey,
    orderName: 'AMS 16 등록 (' + CATEGORIES[b.category] + ')', customerName: name, customerEmail: email
  });
});

/* 3) 결제 승인: 저장된 금액과 비교 후 토스 승인 API 호출 */
app.post('/api/payments/confirm', async function (req, res) {
  const b = req.body || {};
  if (typeof b.paymentKey !== 'string' || typeof b.orderId !== 'string') {
    return res.status(400).json({ ok: false, message: '결제 정보가 올바르지 않습니다.' });
  }
  const order = db.orders[b.orderId];
  if (!order) return res.status(404).json({ ok: false, message: '주문을 찾을 수 없습니다.' });
  if (order.status === 'PAID') return res.json({ ok: true, receipt: receiptOf(order) }); // 새로고침 대비
  if (Number(b.amount) !== order.amount) {
    return res.status(400).json({ ok: false, message: '결제 금액이 주문 금액과 일치하지 않습니다.' });
  }
  if (confirming.has(order.orderId)) return res.status(409).json({ ok: false, message: '결제 승인이 처리 중입니다. 잠시 후 다시 시도해 주세요.' });

  confirming.add(order.orderId);
  try {
    const auth = 'Basic ' + Buffer.from(SECRET_KEY + ':').toString('base64'); // 콜론 필수
    const r = await fetch(TOSS_API + '/v1/payments/confirm', {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json', 'Idempotency-Key': order.idempotencyKey },
      body: JSON.stringify({ paymentKey: b.paymentKey, orderId: order.orderId, amount: order.amount })
    });
    const data = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      return res.status(400).json({ ok: false, code: data.code, message: data.message || '결제 승인에 실패했습니다.' });
    }
    if (data.status !== 'DONE' || Number(data.totalAmount) !== order.amount) {
      return res.status(400).json({ ok: false, message: '승인 결과가 주문 정보와 일치하지 않습니다. 관리자에게 문의해 주세요.' });
    }
    const nextNo = paidOrders().reduce(function (m, o) {
      const n = parseInt(String(o.registrationNo).slice(-4), 10);
      return n > m ? n : m;
    }, 0) + 1; // 상태를 바꾸기 전에 계산해야 번호가 겹치거나 건너뛰지 않습니다.
    order.registrationNo = 'AMS16-' + String(nextNo).padStart(4, '0');
    order.status = 'PAID';
    order.paymentKey = b.paymentKey;
    order.method = data.method || '카드';
    order.approvedAt = data.approvedAt || new Date().toISOString();
    order.receiptUrl = (data.receipt && data.receipt.url) || null;
    saveDb();

    const mail = await sendConfirmation(receiptOf(order)); // 실패해도 등록은 완료 상태 유지
    order.mailSent = mail.sent;
    saveDb();
    return res.json({ ok: true, receipt: receiptOf(order) });
  } catch (e) {
    return res.status(502).json({ ok: false, message: '결제 서버와 통신하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  } finally {
    confirming.delete(order.orderId);
  }
});

/* ---------- 관리자 ---------- */
function adminOnly(req, res, next) {
  if (!ADMIN_PASSWORD) return res.status(403).json({ message: '관리자 비밀번호(ADMIN_PASSWORD)가 설정되지 않아 비활성화되어 있습니다.' });
  const given = Buffer.from(String(req.get('x-admin-password') || ''));
  const real = Buffer.from(ADMIN_PASSWORD);
  if (given.length !== real.length || !crypto.timingSafeEqual(given, real)) return res.status(401).json({ message: '비밀번호가 올바르지 않습니다.' });
  next();
}
function adminRows() {
  return paidOrders().sort(function (a, b) { return a.registrationNo < b.registrationNo ? -1 : 1; });
}
app.get('/api/admin/registrations', adminOnly, function (req, res) {
  const rows = adminRows().map(receiptOf);
  const sum = rows.reduce(function (s, r) { return s + r.amount; }, 0);
  const gala = rows.reduce(function (s, r) { return s + r.galaQty; }, 0);
  const pending = Object.values(db.orders).filter(function (o) { return o.status !== 'PAID'; }).length;
  res.json({ rows: rows, total: sum, gala: gala, pending: pending });
});
app.get('/api/admin/registrations.csv', adminOnly, function (req, res) {
  const head = ['등록번호', '성명', '소속', '국가', '이메일', '등록구분', '참석일', '동반 대상', '등록시기', '갈라디너(매)', '금액', '결제수단', '승인일시', '메일발송'];
  const q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
  const lines = [head.map(q).join(',')];
  adminRows().map(receiptOf).forEach(function (r) {
    lines.push([r.registrationNo, r.name, r.org, r.country, r.email, r.categoryLabel, r.day ? 'Day ' + r.day : '', r.companionOf, r.periodLabel, r.galaQty, r.amount, r.method, r.approvedAt, r.mailSent ? 'Y' : 'N'].map(q).join(','));
  });
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="ams16-registrations.csv"');
  res.send('﻿' + lines.join('\r\n')); // 엑셀 한글 깨짐 방지(BOM)
});

if (require.main === module) {
  app.listen(PORT, function () {
    console.log('AMS 16 사이트 실행 중: http://localhost:' + PORT + (TEST_MODE ? '  (등록 테스트 모드)' : ''));
  });
}
module.exports = app;
