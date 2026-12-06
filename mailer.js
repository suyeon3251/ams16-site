'use strict';
/*
 * 등록 완료 안내 메일 (STEP 03). SMTP 설정(.env)이 있을 때만 발송합니다.
 * 설정이 없거나 발송에 실패해도 결제·등록 처리는 그대로 완료됩니다.
 */
const nodemailer = require('nodemailer');

function createTransport() {
  if (process.env.SMTP_JSON === '1') return nodemailer.createTransport({ jsonTransport: true }); // 시험용(실제 발송 안 함)
  if (!process.env.SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined
  });
}

function won(n) { return Number(n).toLocaleString('ko-KR') + '원'; }

async function sendConfirmation(r) {
  const transport = createTransport();
  if (!transport) return { sent: false, reason: 'SMTP 미설정' };
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  if (!from) return { sent: false, reason: 'MAIL_FROM 미설정' };
  const lines = [
    r.name + ' 님, AMS 16 등록이 완료되었습니다.',
    'Dear ' + r.name + ', your registration for AMS 16 has been completed.',
    '',
    '등록번호 / Registration No.: ' + r.registrationNo,
    '참가 구분 / Category: ' + r.categoryLabel + (r.day ? ' (Day ' + r.day + ')' : ''),
    '등록 구분 / Period: ' + r.periodLabel,
    '갈라디너 티켓 / Gala Dinner: ' + r.galaQty + '매',
    '결제 금액 / Amount: ' + won(r.amount),
    '',
    '일시 / Date: 2027. 8. 17 (Tue) - 20 (Fri)',
    '장소 / Venue: 수원컨벤션센터 (Suwon Convention Center, Suwon, Korea)',
    '',
    '이 메일은 테스트용 시스템에서 발송되었습니다. / This message was sent by a test system.'
  ];
  try {
    await transport.sendMail({
      from: from, to: r.email,
      subject: '[AMS 16] 등록 완료 안내 / Registration Confirmation (' + r.registrationNo + ')',
      text: lines.join('\n')
    });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: '발송 실패' };
  }
}

module.exports = { sendConfirmation };
